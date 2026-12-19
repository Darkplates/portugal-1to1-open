import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { buildBuildings } from '../../client/buildings/build.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { measurePairedRound, percentile, total, withArchivedRevision } from '../shared/paired-timing.mjs';
import { sizes } from './fixture.js';
import { readTile } from './infill-audit.mjs';
import { readUrbanTile } from './urban-audit.mjs';

const v8Only = process.argv[2] === '--v8-only';
const root = v8Only ? 'data/tiles-v8' : process.argv[2] ?? 'data/tiles-v10';
const revision = process.argv[3] ?? 'ffcd59d';
const sites = [
  ['Comércio', 38.7075, -9.1365], ['Rossio', 38.7139, -9.1394],
  ['Giraldo and adjacent Alentejo arcade', 38.57084972, -7.90907355],
  ['Ribeira', 41.14081976, -8.61125968], ['Guimarães', 41.44311499, -8.29285640],
  ['Coimbra', 40.208, -8.43], ['Batalha', 39.659, -8.825],
];

function window(lat, lon) {
  const [x, y] = tileOf(0, ...project(0, lon, lat));
  const tiles = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => readTile(x + dx, y + dy, root))).filter(Boolean);
  assert.ok(tiles.length, 'Missing fixture at ' + [lat, lon]);
  return { tiles, center: tiles.find(tile => tile.x === x && tile.y === y) };
}

function compareGeometry(build, tile, opts) {
  const ranges = new Map(), plans = new Map();
  const meshes = build(tile, { ...opts,
    onArcades: (building, plan) => plans.set(building.id, plan),
    onGeometry(building, key, start, end) {
      if (!ranges.has(building.id)) ranges.set(building.id, { building, ranges: [] });
      ranges.get(building.id).ranges.push({ key, start, end });
    },
  });
  const byKey = new Map(meshes.map(mesh => [mesh.key, mesh]));
  const hashes = new Map();
  for (const [id, record] of ranges) {
    const hash = createHash('sha256');
    const paint = createHash('sha256');
    for (const { key, start, end } of record.ranges) {
      const { indices, positions, normals, colors, uvs, attrs } = byKey.get(key);
      const selection = indices.subarray(start, end);
      let first = Infinity, last = -Infinity;
      for (const index of selection) {
        first = Math.min(first, index); last = Math.max(last, index);
      }
      hash.update(key);
      hashArray(hash, selection.map(index => index - first));
      for (const [array, stride] of [[positions, 3], [normals, 3], [uvs, 2]]) {
        if (array) hashArray(hash, array.subarray(first * stride, (last + 1) * stride));
      }
      if (colors) hashArray(paint, colors.subarray(first * 3, (last + 1) * 3));
      for (const { array, itemSize } of Object.values(attrs ?? {})) {
        hashArray(hash, array.subarray(first * itemSize, (last + 1) * itemSize));
      }
    }
    hashes.set(id, { geometry: hash.digest('hex'), paint: paint.digest('hex'), explicit: record.building.roofColor >= 0 });
  }
  return { hashes, plans };
}

const bytes = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength);

function hashArray(hash, array) {
  hash.update(bytes(array));
}

async function buildWithOriginalRoofPaint() {
  const builder = new URL('../../client/buildings/build.js?original-roof-paint', import.meta.url);
  const paint = new URL('../../client/buildings/paint.js', import.meta.url);
  const passthrough = 'data:text/javascript,' + encodeURIComponent(`
    export * from ${JSON.stringify(paint.href)};
    export const roofPaint = color => color;
  `);
  const hook = registerHooks({ resolve(specifier, context, next) {
    return specifier === './paint.js' && context.parentURL === builder.href
      ? { url: passthrough, shortCircuit: true } : next(specifier, context);
  } });
  try {
    return (await import(builder.href)).buildBuildings;
  } finally {
    hook.deregister();
  }
}

function traceLegacyBuild(build, tile) {
  const ranges = new Map(), plans = new Map();
  const meshes = build(tile, { detail: 1, quality: 'high',
    onArcades: (building, plan) => plans.set(building.id, plan),
    onGeometry({ id, roofColor }, key, start, end) {
      if (!ranges.has(key)) ranges.set(key, []);
      ranges.get(key).push({ id, roofColor, start, end });
    },
  });
  return { meshes, ranges, plans };
}

function meshBytes({ positions, normals, indices, uvs, attrs, colors, ...metadata }) {
  return { ...metadata, positions: bytes(positions), normals: bytes(normals), indices: bytes(indices),
    uvs: uvs && bytes(uvs), attrs: attrs && Object.fromEntries(Object.entries(attrs).map(([name, { array, itemSize }]) =>
      [name, { itemSize, bytes: bytes(array) }])) };
}

function mapColorChanges(mesh, oldColors, ranges, mapped) {
  const { key, colors, indices } = mesh;
  assert.equal(colors?.byteLength, oldColors?.byteLength, key);
  if (!colors || bytes(colors).equals(bytes(oldColors))) return [];
  assert.ok(key.startsWith('bld.roof.'), `Colour changed outside a roof or eave batch: ${key}`);

  const delta = new Uint8Array(colors.length / 3);
  let unmatchedBytes = 0;
  for (let i = 0; i < colors.length; i++) {
    if (colors[i] === oldColors[i]) continue;
    delta[Math.floor(i / 3)]++;
    unmatchedBytes++;
  }
  const changes = [];
  for (const { id, roofColor, start, end } of ranges) {
    let colorBytes = 0, vertices = 0;
    for (let i = start; i < end; i++) {
      const vertex = indices[i];
      if (!delta[vertex]) continue;
      colorBytes += delta[vertex];
      vertices++;
      delta[vertex] = 0;
    }
    if (!colorBytes) continue;
    assert.ok(roofColor >= 0 && roofColor === mapped.get(id)?.roofColor, `Missing explicit roof:colour for ${id}`);
    unmatchedBytes -= colorBytes;
    changes.push({ id, key, vertices, colorBytes });
  }
  assert.equal(unmatchedBytes, 0, `Unattributed colour bytes in ${key}`);
  return changes;
}

async function verifyLegacyRoofPaint(reference) {
  const originalRoofPaint = await buildWithOriginalRoofPaint();
  const legacy = [
    ['Baixa', 0, -172, -207], ['Boavista', 0, -83, 323], ['Coimbra', 0, -50, 116],
    ['Funchal Sé', 1, -20, -44], ['Funchal Avenida Arriaga', 1, -21, -44],
  ];
  for (const [fixture, zone, x, y] of legacy) {
    const tile = styleRuralBuildings(readUrbanTile('data/tiles-v8', zone, x, y));
    const before = traceLegacyBuild(reference, tile), after = traceLegacyBuild(buildBuildings, tile);
    const original = traceLegacyBuild(originalRoofPaint, tile);
    assert.deepEqual(original, before, `Changes remain with the roof paint guard bypassed at ${fixture}`);
    assert.deepEqual(after.plans, before.plans, `${fixture} arcade plans`);
    assert.deepEqual(after.ranges, before.ranges, `${fixture} geometry ranges`);
    assert.deepEqual(after.meshes.map(meshBytes), before.meshes.map(meshBytes), `${fixture} non-colour bytes`);
    const mapped = new Map(tile.buildings.map(building => [building.id, building]));
    const paintChanges = after.meshes.flatMap((mesh, i) =>
      mapColorChanges(mesh, before.meshes[i].colors, after.ranges.get(mesh.key), mapped));
    const positionBytes = total(after.meshes.map(mesh => mesh.positions.byteLength));
    const indexBytes = total(after.meshes.map(mesh => mesh.indices.byteLength));
    console.log(JSON.stringify({ fixture, legacy: 'v8', positionBytes, indexBytes, paintChanges }));
  }
}

await withArchivedRevision(revision, 'portugal-w217-', async archive => {
  const { buildBuildings: reference } = await import(new URL('client/buildings/build.js', archive));
  if (v8Only) return verifyLegacyRoofPaint(reference);
  for (const [name, lat, lon] of sites) {
    const { tiles } = window(lat, lon);
    const counts = { fixture: name, tiles: tiles.length, buildings: 0, explicitChanges: 0, terreiroChanges: 0, controls: {} };
    for (const tile of tiles) {
      const opts = { detail: 2, quality: 'high', infillPlan: [], neighbours: tiles.filter(other => other !== tile) };
      const a = compareGeometry(reference, tile, opts), b = compareGeometry(buildBuildings, tile, opts);
      assert.equal(a.hashes.size, b.hashes.size);
      counts.buildings += a.hashes.size;
      for (const [id, plan] of a.plans) {
        assert.deepEqual(b.plans.get(id), plan);
        for (const { kind } of plan.fronts) counts.controls[kind] = (counts.controls[kind] ?? 0) + 1;
      }
      for (const [id, after] of b.hashes) {
        assert.ok(a.hashes.has(id), 'Missing baseline geometry for ' + id);
        const before = a.hashes.get(id);
        if (before.geometry === after.geometry && before.paint === after.paint) continue;
        if (b.plans.get(id)?.fronts.some(front => front.kind === 'terreiro')) counts.terreiroChanges++;
        else {
          assert.equal(after.geometry, before.geometry, 'Geometry changed for ' + id + ' at ' + name);
          assert.ok(!a.plans.has(id), 'Control arcade changed for ' + id + ' at ' + name);
          assert.ok(after.explicit, 'Unexpected geometry digest change for ' + id + ' at ' + name);
          counts.explicitChanges++;
        }
      }
    }
    console.log(JSON.stringify(counts));
  }
  await verifyLegacyRoofPaint(reference);
  const { tiles, center: tile } = window(...sites[0].slice(1));
  const opts = { detail: 1, quality: 'high', neighbours: tiles.filter(other => other !== tile) };
  const plans = [];
  buildBuildings(tile, { ...opts, onArcades: (building, plan) => plans.push({ id: building.id, ...plan }) });
  const fronts = plans.flatMap(plan => plan.fronts);
  const wings = {};
  for (const front of fronts) {
    const wing = wings[front.wing] ??= { fronts: 0, bays: 0, metres: 0 };
    wing.fronts++; wing.bays += front.bays; wing.metres += front.len;
  }
  const pitches = fronts.flatMap(front => front.openings.map(({ start, end }) => end - start));
  const piers = fronts.flatMap(front => front.piers.slice(1, -1).map(([a, b]) => b - a));
  const north = fronts.find(front => front.wing === 'north' && front.len > 55);
  const [lon, lat] = unproject(0, tile.originX + north.a[0] + north.ux * 6 - north.uy * 3.5,
    tile.originY + north.a[1] + north.uy * 6 + north.ux * 3.5);
  console.log(JSON.stringify({ wings, pitchMin: Math.min(...pitches), pitchMedian: percentile(pitches, .5),
    pitchMax: Math.max(...pitches), pierMedian: percentile(piers, .5), northArrival: { lat, lon } }));

  const runs = [reference, buildBuildings].map(build => ({ freshTile: () => tile, run: tile => build(tile, opts) }));
  for (let i = 0; i < 45; i++) for (const run of runs) run.run(tile);
  const samples = runs.map(() => ({ wall: [], cpu: [] }));
  await measurePairedRound(runs, samples, { batchSize: 12, pairCount: 20 });
  const timing = runs.map((run, i) => {
    const { wall, cpu } = samples[i];
    return { ...sizes(run.run(tile)), wallP50: percentile(wall, .5), wallP95: percentile(wall, .95),
      cpuMean: total(cpu) / cpu.length, cpuP95: percentile(cpu, .95) };
  });
  console.log(JSON.stringify({ timing, wallRatio: timing[1].wallP50 / timing[0].wallP50,
    cpuRatio: timing[1].cpuMean / timing[0].cpuMean }));
});
