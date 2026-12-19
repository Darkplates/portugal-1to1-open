import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { profileRows, ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { inPolygon } from '../../client/engine/collision.js';
import { classifyBuilding } from '../../shared/archetypes.js';
import { RF, ROAD, STYLE } from '../../shared/enums.js';
import { l2CellOf, project, tileOf, unproject, zoneForLonLat } from '../../shared/geo.js';
import { STYLE_VARIANTS } from '../../shared/style-data.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { measurePairedRound, percentile, total } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const sampleSites = [
  ['monsaraz', 38.443, -7.381],
  ['monsaraz-plain', 38.4355, -7.379],
  ['alte', 37.236, -8.175],
  ['tavira', 37.1265, -7.6505],
  ['montalegre', 41.825, -7.790],
  ['praia-da-vitoria', 38.733, -27.065],
  ['angra-imperios', 38.660, -27.215],
  ['ribeira-grande', 37.821, -25.523],
  ['ribeira-farms', 37.814, -25.513],
  ['santana', 32.8054, -16.8826],
  ['funchal', 32.644, -16.925],
  ['ponte-de-lima', 41.77, -8.58],
  ['olhao', 37.0265, -7.8425],
];

const rows = new Map(Object.entries(STYLE_VARIANTS).map(([id, profile]) => [profileRows.get(profile), id]));
const tiles = new Map(), buckets = new Map();
const count = (object, key) => { object[key] = (object[key] ?? 0) + 1; };

function readTile(zone, x, y) {
  const key = `${zone}/0/${x}/${y}`;
  if (!tiles.has(key)) {
    const url = new URL(`data/tiles-v10/${key}.bin.gz`, root);
    tiles.set(key, existsSync(url) ? decodeTile(gunzipSync(readFileSync(url))) : null);
  }
  return tiles.get(key);
}

function frame(lat, lon) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const [x, y] = tileOf(0, e, n);
  const neighbourhood = [-1, 0, 1].flatMap(dx => [-1, 0, 1].map(dy => readTile(zone, x + dx, y + dy))).filter(Boolean);
  return { zone, e, n, tile: readTile(zone, x, y), neighbourhood };
}

function sources(tile) {
  const key = `${tile.zone}/${l2CellOf(tile.originX, tile.originY).join('_')}`;
  if (!buckets.has(key)) {
    const url = new URL(`data/features-v4/${key}.ndjson.gz`, root);
    const features = existsSync(url) ? gunzipSync(readFileSync(url)).toString().trim().split('\n')
      .map(line => JSON.parse(line)).filter(f => f.t === 'b') : [];
    buckets.set(key, new Map(features.map(feature => [feature.id, feature])));
  }
  return buckets.get(key);
}

function beforeBuilder(baseline) {
  const paths = ['client/buildings/build.js', 'client/buildings/appearance.js', 'client/buildings/roofs.js',
    'client/buildings/historic-centres.js', 'shared/style-data.js', 'shared/archetypes.js', 'shared/regions.js'];
  const pinned = new Map(paths.map(path => [new URL(path, root).href, path]));
  const tag = '?w242-before';
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      return context.parentURL?.endsWith(tag) && pinned.has(result.url)
        ? { ...result, url: result.url + tag } : result;
    },
    load(url, context, next) {
      const path = url.endsWith(tag) && pinned.get(url.slice(0, -tag.length));
      if (!path) return next(url, context);
      return { format: 'module', source: execFileSync('git', ['show', `${baseline}:${path}`],
        { cwd: root, encoding: 'utf8' }), shortCircuit: true };
    },
  });
  return import(new URL(paths[0] + tag, root)).then(module => module.buildBuildings).finally(() => hook.deregister());
}

function stats(build, neighbourhood, probe) {
  const counts = {}, observed = [];
  let triangles = 0, draws = 0;
  for (const tile of neighbourhood) {
    const trace = [];
    const meshes = build(styleRuralBuildings(tile), { detail: 1, quality: 'high', neighbours: neighbourhood,
      onGeometry: probe ? (building, key, start, end) => trace.push({ building, key, start, end }) : undefined });
    const byKey = new Map(meshes.map(mesh => [mesh.key, mesh]));
    triangles += meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
    draws += meshes.length;
    for (const { building, key, start, end } of trace) {
      const mesh = byKey.get(key);
      const [x, y] = buildingCentre(building, tile);
      if (key === 'bld.facade') {
        const row = mesh.attrs.aAppearance.array[4 * mesh.indices[start]];
        const variant = rows.get(row);
        if (variant) {
          count(counts, variant);
          if (Object.hasOwn(STYLE_VARIANTS, variant)) observed.push([variant, building.id, ...unproject(tile.zone, x, y)]);
        }
      } else if (key === 'bld.roof.tile') {
        const flags = mesh.attrs.aRoofDetail.array;
        const first = flags[mesh.indices[start]];
        if (first & ROOF_SURFACE.slate) count(counts, 'slate');
        if (first & ROOF_SURFACE.canal && building.style === STYLE.ALGARVE) count(counts, 'tesoura');
        if (Array.from(mesh.indices.subarray(start, end)).some(index => flags[index] & ROOF_SURFACE.stack)) {
          count(counts, 'pitched-with-detail');
        }
      }
    }
  }
  return { triangles, draws, counts, examples: Object.fromEntries([...new Set(observed.map(item => item[0]))]
    .map(variant => [variant, observed.filter(item => item[0] === variant).slice(0, 4).map(item => item.slice(1))])) };
}

function buildingCentre(building, tile) {
  let x = 0, y = 0;
  for (let i = 0; i < building.ring.length; i += 2) {
    x += building.ring[i]; y += building.ring[i + 1];
  }
  return [x * 2 / building.ring.length + tile.originX, y * 2 / building.ring.length + tile.originY];
}

function rawCoverage(neighbourhood) {
  const centres = neighbourhood.flatMap(tile => tile.buildings.map(building => ({
    tile, building, centre: buildingCentre(building, tile),
  })));
  const counts = {}, claimed = {}, examples = {};
  for (const { tile, building, centre: [x, y] } of centres) {
    const feature = sources(tile).get(building.id);
    if (!feature) continue;
    const [lon, lat] = unproject(tile.zone, x, y);
    const density = centres.filter(record => record.building !== building &&
      (record.centre[0] - x) ** 2 + (record.centre[1] - y) ** 2 <= 100 ** 2).length;
    const { n, cls } = tile.landcover;
    const i = Math.floor((x - tile.originX) * n / tile.size), j = Math.floor((y - tile.originY) * n / tile.size);
    const ctx = { zone: tile.zone, lat, lon, density, landcover: cls[j * n + i] };
    if (building.landmark) {
      const { appearanceVariant } = classifyBuilding(feature, ctx);
      if (appearanceVariant) count(claimed, appearanceVariant);
      continue;
    }
    const { appearanceVariant: variant } = classifyBuilding(feature, ctx);
    if (variant) {
      count(counts, variant);
      (examples[variant] ??= []).push([building.id, lon, lat, building.name]);
    }
  }
  return { counts, claimed, examples: Object.fromEntries(Object.entries(examples).map(([key, value]) => [key, value.slice(0, 4)])) };
}

function buildingDigests(build, tile, opts) {
  const ranges = new Map();
  const meshes = build(tile, { ...opts, onGeometry(building, key, start, end) {
    if (!ranges.has(building.id)) ranges.set(building.id, { building, ranges: [] });
    ranges.get(building.id).ranges.push({ key, start, end });
  } });
  const byKey = new Map(meshes.map(mesh => [mesh.key, mesh]));
  for (const record of ranges.values()) {
    const components = createHash('sha256');
    let triangles = 0;
    for (const { key, start, end } of record.ranges) {
      const mesh = byKey.get(key);
      components.update(key);
      triangles += (end - start) / 3;
      const fields = [[mesh.positions, 3], [mesh.colors, 3], [mesh.normals, 3],
        ...Object.values(mesh.attrs ?? {}).map(({ array, itemSize }) => [array, itemSize])];
      for (let i = start; i < end; i++) {
        const index = mesh.indices[i];
        for (const [array, stride] of fields) if (array) {
          components.update(Buffer.from(array.buffer, array.byteOffset + index * stride * array.BYTES_PER_ELEMENT,
            stride * array.BYTES_PER_ELEMENT));
        }
      }
    }
    record.hash = components.digest('hex');
    record.triangles = triangles;
  }
  return ranges;
}

function parity(before) {
  const location = [[0, -27, 384], [0, -27, 385], [1, -20, -44], [1, -21, -44]];
  const neighbours = [-27, -28].flatMap(x => [384, 385].map(y => readTile(0, x, y)));
  for (const [zone, x, y] of location) {
    const source = zone ? new URL(`data/tiles-v8/${zone}/0/${x}/${y}.bin.gz`, root) : null;
    const tile = source ? styleRuralBuildings(decodeTile(gunzipSync(readFileSync(source)))) : readTile(zone, x, y);
    const opts = { detail: 1, quality: 'high', ...(zone ? {} : { neighbours, infillPlan: [] }) };
    const a = buildingDigests(before, tile, opts), b = buildingDigests(buildBuildings, tile, opts);
    const changed = [...b.values()].filter(row => a.get(row.building.id)?.hash !== row.hash).map(row => {
      const { id, name, archetype } = row.building;
      return { id, name, archetype, triangles: [a.get(id)?.triangles, row.triangles] };
    });
    console.log(JSON.stringify({ tile: [zone, x, y], count: changed.length,
      alteredTriangles: changed.filter(row => row.triangles[0] !== row.triangles[1]),
      changed: changed.slice(0, 12) }));
  }
}

function openAt(zone, e, n, neighbourhood) {
  for (const tile of neighbourhood) {
    const x = e - tile.originX, y = n - tile.originY;
    if (tile.zone === zone && tile.buildings.some(b => inPolygon(b.ring, b.holes, x, y))) return false;
  }
  return true;
}

function camera(name, lat, lon, aimLat, aimLon, aerial) {
  const { zone, e, n, tile, neighbourhood } = frame(lat, lon);
  if (!tile) throw new Error(`No v10 tile for ${name}`);
  const [aimE, aimN] = project(zone, aimLon, aimLat);
  const terrain = terrainSampler(tile);
  const x = e - tile.originX, y = n - tile.originY;
  const ground = terrain(x, y);
  const open = [[0, 0], [.45, 0], [-.45, 0], [0, .45], [0, -.45]]
    .every(([dx, dy]) => openAt(zone, e + dx, n + dy, neighbourhood));
  const maxRise = Math.max(...[[0, -2], [0, 2], [-2, 0], [2, 0]]
    .map(([dx, dy]) => Math.abs(ground - terrain(x + dx, y + dy))));
  const h = ground + (aerial ? 60 : 1.7);
  const yaw = -Math.atan2(aimE - e, aimN - n);
  const pitch = aerial ? -Math.atan2(56, Math.max(26, Math.hypot(aimE - e, aimN - n))) : .11;
  return { name, lat, lon, h: Number(h.toFixed(3)), yaw: Number(yaw.toFixed(4)), pitch: Number(pitch.toFixed(4)), time: 15,
    wait: 35, mode: 'fly', date: '2026-06-21', weather: 'clear', ground, open, maxRise };
}

function streetCandidates(lat, lon) {
  const { zone, e, n, tile, neighbourhood } = frame(lat, lon);
  const candidates = [];
  for (const source of neighbourhood) {
    const terrain = terrainSampler(source);
    for (const road of source.roads) {
      if (road.cls < ROAD.TERTIARY || road.cls > ROAD.TRACK || road.flags & (RF.BRIDGE | RF.TUNNEL)) continue;
      for (let i = 2; i < road.pts.length; i += 2) {
        const x = (road.pts[i - 2] + road.pts[i]) * .5, y = (road.pts[i - 1] + road.pts[i + 1]) * .5;
        const ex = x + source.originX, ny = y + source.originY;
        const distance = Math.hypot(ex - e, ny - n);
        if (distance > 160 || !openAt(zone, ex, ny, neighbourhood)) continue;
        const grade = terrain(x, y);
        const slope = Math.max(...[[0, -2], [0, 2], [-2, 0], [2, 0]]
          .map(([dx, dy]) => Math.abs(grade - terrain(x + dx, y + dy))));
        if (slope >= 1.1) continue;
        const [u, v] = unproject(zone, ex, ny);
        candidates.push({ lat: v, lon: u, distance, slope, street: road.name });
      }
    }
  }
  return { tile: tile && [zone, tile.x, tile.y], candidates: candidates.sort((a, b) => a.distance - b.distance).slice(0, 8) };
}

async function budget(before, only) {
  const sites = [['Ribeira', -79, 319], ['Ribeira das Naus', -171, -208], ['Cais do Sodre', -172, -208],
    ['Gaia', -79, 318], ['Aveiro', -87, 211]];
  for (const [site, x, y] of sites) {
    if (only && site !== only) continue;
    const tile = readTile(0, x, y);
    if (!tile) continue;
    const [lon, lat] = unproject(0, tile.originX + 256, tile.originY + 256);
    const { neighbourhood: neighbours } = frame(lat, lon);
    const variants = [before, buildBuildings].map(build => ({
      freshTile: () => tile, run: t => build(t, { detail: 1, quality: 'high', infillPlan: [], neighbours }),
    }));
    for (let i = 0; i < 24; i++) for (const variant of variants) variant.run(tile);
    const samples = variants.map(() => ({ cpu: [], wall: [] }));
    await measurePairedRound(variants, samples, { batchSize: 8, pairCount: 20 });
    const measurements = samples.map(({ cpu, wall }) => ({
      cpuMean: total(cpu) / cpu.length, wallP50: percentile(wall, .5), wallP95: percentile(wall, .95),
    }));
    const [reference, candidate] = measurements;
    console.log(JSON.stringify({ site, measurements, cpuRatio: candidate.cpuMean / reference.cpuMean,
      wallRatio: candidate.wallP50 / reference.wallP50 }));
  }
}

async function main() {
  const file = process.argv[3] === '-' ? 0 : process.argv[3];
  if (process.argv[2] === '--streets') {
    for (const [site, lat, lon] of JSON.parse(readFileSync(file, 'utf8'))) {
      console.log(JSON.stringify({ site, ...streetCandidates(lat, lon) }));
    }
    return;
  }
  if (process.argv[2] === '--street') {
    console.log(JSON.stringify(streetCandidates(Number(process.argv[3]), Number(process.argv[4]))));
    return;
  }
  if (process.argv[2] === '--cameras') {
    const records = JSON.parse(readFileSync(file, 'utf8'));
    for (const record of records) console.log(JSON.stringify(camera(...record)));
    return;
  }
  const baseline = process.env.W242_BASELINE;
  const before = baseline ? await beforeBuilder(baseline) : undefined;
  if (!before && ['--budget','--parity'].includes(process.argv[2])) {
    console.log('Historical replay skipped (missing W242_BASELINE).');
    return;
  }
  if (process.argv[2] === '--budget') {
    await budget(before, process.argv[3]);
    return;
  }
  if (process.argv[2] === '--pose-stats') {
    for (const { name, lat, lon } of JSON.parse(readFileSync(file, 'utf8'))) {
      const { neighbourhood } = frame(lat, lon);
      console.log(JSON.stringify({ name, baseline: before ? stats(before, neighbourhood) : undefined, after: stats(buildBuildings, neighbourhood, true) }));
    }
    return;
  }
  if (process.argv[2] === '--parity') {
    parity(before);
    return;
  }
  for (const [site, lat, lon] of sampleSites) {
    const { tile, neighbourhood } = frame(lat, lon);
    if (!tile) continue;
    const reference = before ? stats(before, neighbourhood) : undefined, after = stats(buildBuildings, neighbourhood, true);
    console.log(JSON.stringify({ site, tiles: neighbourhood.length, baseline: reference, after,
      raw: process.argv.includes('--source') ? rawCoverage(neighbourhood) : undefined }));
  }
}

if (!process.env.NODE_TEST_CONTEXT) await main();
