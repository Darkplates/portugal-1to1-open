import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { sources } from '../../client/landmarks/audit/sources.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import norte from '../../client/landmarks/norte/plugin.js';
import { DAM_SITES, damFoot, damSection, damWorld, fitDamSurface } from '../../client/landmarks/norte/dam-sites.js';
import { W274_PLANS } from '../../client/landmarks/norte/w274-plans.js';
import { supplementalControls, surveySites } from '../../client/landmarks/norte/w274-survey.mjs';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { BF } from '../../shared/enums.js';
import { l2CellOf, tileOf } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { adapter, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { cameraLocal, cameraSet, closeCamera, readDamSurfaces } from './w274-cameras.mjs';
import { damScene } from './w274-scene.mjs';
import { rasterDamView } from './w274-rays.mjs';
import { fitDamNormals } from '../../client/landmarks/norte/dam-normals.js';

const ctx = { THREE: adapter, settings: { quality: 'high' } };
const sites = Object.values(DAM_SITES);
const haveTiles = existsSync('data/tiles-v10/manifest.json');
const cameras = JSON.parse(readFileSync(new URL('./w274-cameras.json', import.meta.url), 'utf8'));
const raisedDownstream = new Set(['barragem-da-canicada', 'barragem-da-regua', 'barragem-do-carrapatelo']);

const structural = {
  'barragem-de-crestuma-lever': [65, 470, 8],
  'barragem-do-carrapatelo': [57, 400, 6],
  'barragem-da-regua': [41, 350, 5],
  'barragem-da-valeira': [48, 380, 5],
  'barragem-do-pocinho': [49, 430, 4],
  'barragem-do-alto-lindoso': [110, 297, 0],
  'barragem-da-canicada': [76, 246, 0],
  'barragem-do-alto-rabagao': [94, 1970, 0],
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function frontHit(site, parts, from, to) {
  const start = [from[0], from[1] - site.groundM, from[2]], ray = sub(to, from);
  let first = 1, hit;
  for (const part of parts) {
    for (const [a, b, c] of part.triangles ?? []) {
      const u = sub(b, a), v = sub(c, a), w = cross(ray, v), det = dot(u, w);
      if (det <= 1e-8) continue;
      const p = sub(start, a), s = dot(p, w) / det;
      if (s < -1e-6 || s > 1 + 1e-6) continue;
      const q = cross(p, u), t = dot(q, ray) / det;
      if (t < -1e-6 || s + t > 1 + 1e-6) continue;
      const along = dot(q, v) / det;
      if (along <= 0 || along >= first) continue;
      first = along;
      hit = { part, point: mix(from, to, along) };
    }
  }
  return hit;
}

function targets(site) {
  if (!site.gates) {
    const { x, z } = damSection(site, site.valley);
    return [{ name: 'arch', to: [x, site.tail + (site.crest - site.tail) * .37, z] }];
  }
  const targets = site.gates.map((station, i) => {
    const { x, z, nx, nz } = damSection(site, station);
    const top = Math.min(site.crest - 2.2, Math.max(site.upstream + 1.2, site.gateBottom + 12.5));
    const h = Math.max(site.tail + 2.5, (site.gateBottom + top) / 2);
    return { name: `gate ${i + 1}`, to: [x - nx * 2.5, h, z - nz * 2.5] };
  });
  const { x, z, dx, dz, span } = site.lock;
  const v = -span / 2 + 1;
  const h = site.tail + Math.min(12, site.lockFall * .66);
  targets.push({ name: 'lock', to: [x + dx * v + dz * 1.6, h, z + dz * v - dx * 1.6] });
  return targets;
}

test('eight mapped dams supply exclusive survey and bake claims', {
  skip: !existsSync('data/features-v4/0') && 'The OSM survey extract is unavailable',
}, async t => {
  const measured = await collectSurveyControls(surveySites, 'data/features-v4');
  const controls = [...measured.map(({ control }) => control), ...supplementalControls(W274_PLANS)];
  assert.equal(controls.length, 8);
  const index = indexLandmarkRegistries(Object.values(sources).map(source => source.LANDMARKS));
  for (const row of controls) {
    const [id, zone, e, n, de = 0, dn = 0] = row;
    const site = DAM_SITES[id], record = LANDMARKS.find(entry => entry.id === id);
    assert.ok(site && record && zone === 0);
    assert.ok(Math.hypot(site.e - e - de, site.n - n - dn) < .02, id);
    assert.deepEqual(record.buildingIds, site.plant.id ? [site.plant.id] : []);
    assert.deepEqual(record.lineIds, site.road);
    for (const line of record.lineIds) assert.equal(index.lines.get(`0/${line}`), id);
    for (const building of record.buildingIds) {
      assert.equal(matchLandmark(index, 0, { id: building }), id);
      assert.equal(matchLandmark(index, 1, { id: building, centroid: [0, 0], tags: {} }), '');
    }
    t.diagnostic(JSON.stringify(row));
  }
});

for (const site of sites) {
  test(`${site.id} retains its crest, exposed faces and navigation works at all three LODs`, t => {
    const [height, length, gates] = structural[site.id];
    assert.equal(site.heightM, height);
    assert.ok(Math.abs(site.length - length) < 3, site.length);
    assert.equal(site.gates?.length ?? 0, gates);
    assert.equal(damFoot(site, site.valley), site.crest - height);
    const from = cameraLocal(site, closeCamera(site));
    let last = Infinity;
    for (const [tier, budget] of [12000, 6400, 3250].entries()) {
      const root = createLandmark(site.id, ctx, tier);
      try {
        const { triangles, draws } = meshStats(root);
        assert.ok(triangles > 0 && triangles <= budget && triangles < last, JSON.stringify({ tier, triangles }));
        assert.ok(draws <= 8);
        last = triangles;
        const parts = partsFor(root);
        assert.ok(parts.every(part => part.points.every(point => point.every(Number.isFinite))));
        const crest = parts.find(part => part.material === 'landmark.dark');
        assert.ok(crest?.points.every(([, height]) => Math.abs(height + site.groundM - site.crest) < .001));
        const arch = parts.find(part => part.name === 'Downstream arch');
        if (arch) {
          assert.ok(!site.gates);
          assert.ok(Math.abs(Math.min(...arch.points.map(([, h]) => h)) + site.groundM - site.base) < .002);
        }
        const hits = targets(site).map(({ name, to }) => ({ name, hit: frontHit(site, parts, from, to) }));
        if (gates) {
          const visible = hits.slice(0, -1).filter(({ hit }) => hit?.part.material === 'landmark.norte.damGate');
          assert.equal(visible.length, gates, JSON.stringify(hits.map(({ name, hit }) =>
            [name, hit?.part.name, hit?.part.material])));
          assert.equal(hits.at(-1).hit?.part.material, 'landmark.norte.damGate', 'downstream lock gate');
        } else {
          assert.equal(hits[0].hit?.part.name, 'Downstream arch');
        }
        t.diagnostic(`tier ${tier}: ${triangles} triangles / ${draws} draws`);
      } finally {
        disposeLandmark(root);
      }
    }
  });

  test(`${site.id} approaches and downstream camera clear the decoded v10 meshes`, {
    skip: !haveTiles && 'The local v10 tile bake is unavailable',
  }, async t => {
    const world = readDamSurfaces(site);
    const eye = cameraLocal(site, closeCamera(site));
    assert.ok(eye[1] - await world.at(eye, true) >= .9, 'downstream camera intersects ground or water');
    const root = createLandmark(site.id, ctx, 1);
    try {
      const parts = partsFor(root);
      let blockedBefore = 0, blockedAfter = 0, clearTargets = 0;
      for (const { name, to } of targets(site)) {
        const hit = frontHit(site, parts, eye, to);
        if (!hit || (site.gates && hit.part.material !== 'landmark.norte.damGate')) continue;
        let visible = true;
        for (let i = 1; i < 36; i++) {
          const point = mix(eye, hit.point, i / 36);
          if (await world.at(point, false) > point[1]) blockedBefore++;
          const height = await world.at(point, true);
          if (height > point[1]) {
            blockedAfter++;
            visible = false;
            t.diagnostic(`${name} blocked by ${(height - point[1]).toFixed(2)} m at sample ${i} ` +
              JSON.stringify(await Promise.all(['gnd.terrain', 'gnd.water', 'gnd.kerb', 'gnd.asphalt']
                .map(key => world.at(point, true, value => key === value)))));
          }
        }
        if (name === 'lock') assert.ok(visible, 'lock face is obscured by Ground');
        clearTargets += Number(visible);
      }
      assert.equal(clearTargets, site.gates ? site.gates.length + 1 : 1,
        JSON.stringify({ clearTargets, blockedBefore, blockedAfter, ...world.stats }));
      t.diagnostic(`blocked ray samples ${blockedBefore} → ${blockedAfter}; ${clearTargets} clear targets; ` +
        JSON.stringify(world.stats));
    } finally { disposeLandmark(root); }
  });
}

for (const site of sites) {
  test(`${site.id} renders unit normals and closed terrain at all three capture poses`, {
    skip: !haveTiles && 'The local v10 tile bake is unavailable',
  }, async t => {
    const scene = damScene(site);
    const poses = cameras.filter(camera => camera.name.startsWith(site.id + '-'));
    assert.deepEqual(poses, await cameraSet(site, scene));
    const checked = new Set();
    let terrainVertices = 0, packedVertices = 0, terrainTiles = 0;
    for (const camera of poses) {
      const [x, h, z] = cameraLocal(site, camera), [e, n] = damWorld(site, x, z);
      const { terrain, solid } = await scene.clearance(e, n);
      assert.ok(h - terrain >= 2 && h - solid >= 3, JSON.stringify({ camera, terrain, solid }));
      if (camera.name.endsWith('-downstream')) {
        if (raisedDownstream.has(site.id)) {
          const foreground = await scene.clearance(e, n, 18);
          assert.ok(h - terrain >= 29.99 && h - foreground.solid >= 9.99,
            `${camera.name} needs headroom over the foreground terrain and crowns`);
        }
        const focus = damSection(site, site.gates ? site.gates.reduce((a, b) => a + b) / site.gates.length : site.valley);
        const run = (x - focus.x) * focus.nx + (z - focus.z) * focus.nz;
        assert.ok(run >= 300 && run <= 500, String(run));
      }
      const { before, after, background, active, dam } = await scene.camerasTerrain(camera);
      for (const { payload, fitted } of active) {
        if (checked.has(payload.key)) continue;
        checked.add(payload.key);
        for (const [i, source] of payload.meshes.entries()) {
          const edited = fitted[i];
          if (source.positions === edited.positions || source.key === 'gnd.water') continue;
          assert.equal(edited.indices, source.indices);
          const packed = source.normals instanceof Int8Array;
          const scale = packed ? 127 : 1;
          assert.equal(edited.normals.constructor, source.normals.constructor);
          assert.equal(edited.normalized, packed);
          for (let j = 0; j < edited.normals.length; j += 3) {
            const length = Math.hypot(edited.normals[j], edited.normals[j + 1], edited.normals[j + 2]) / scale;
            assert.ok(Number.isFinite(length) && length > .5, `${payload.key} ${source.key} vertex ${j / 3}`);
            if (source.key.endsWith('.terrain')) terrainVertices++;
            if (packed) packedVertices++;
          }
          if (source.key.endsWith('.terrain')) terrainTiles++;
        }
      }

      const local = rasterDamView(camera, [...after, dam]);
      const original = rasterDamView(camera, before.filter(mesh => mesh.kind === 1));
      const distant = rasterDamView(camera, background);
      let escaped = 0, holes = 0, hits = 0;
      for (let i = 0; i < local.hits.length; i++) {
        if (local.hits[i] === 3 && local.depth[i] <= distant.depth[i]) hits++;
        if (local.hits[i] || !local.belowHorizon(i)) continue;
        if (original.hits[i]) holes++;
        if (!distant.hits[i]) escaped++;
      }
      assert.equal(holes, 0, `${camera.name} lost local terrain coverage`);
      assert.equal(escaped, 0, `${camera.name} let rays escape below the horizon`);
      assert.ok(hits > 80, `${camera.name} missed the dam (${hits} pixels)`);
      if (camera.name === 'barragem-da-canicada-crest') {
        const [tx, ty] = tileOf(0, e, n);
        const incomplete = after.filter(mesh => mesh.originX !== 512 * tx || mesh.originY !== 512 * ty);
        const missing = rasterDamView(camera, incomplete);
        assert.ok(original.hits.some((kind, i) => kind && !missing.hits[i] && !distant.hits[i] && missing.belowHorizon(i)),
          'Removing an edited L0 tile must let a ray escape');
      }
      t.diagnostic(`${camera.name}: ${local.hits.length} rays, ${hits} dam hits, ${holes} local holes, ${escaped} escaped, ` +
        `${(h - terrain).toFixed(2)} m above ground, ${(h - solid).toFixed(2)} m above nearby geometry`);
    }
    assert.ok(terrainTiles >= 1 && terrainVertices >= 10000, site.id);
    t.diagnostic(`${terrainTiles} edited terrain meshes, ${terrainVertices} terrain normals, ${packedVertices} packed normals`);
  });
}

test('all eight dam sites have a downstream, crest and aerial camera', () => {
  assert.equal(cameras.length, 24);
  for (const site of sites) assert.deepEqual(cameras.filter(({ name }) => name.startsWith(site.id + '-'))
    .map(({ name }) => name.slice(site.id.length + 1)), ['downstream', 'crest', 'aerial']);
});

test('normal fitting repacks normalized values and repairs unused vertices without changing the source', () => {
  const before = new Float32Array([0, 0, 0, 8, 0, 0, 0, 0, -8, 8, -8, -8, 70, 0, -70]);
  const after = before.slice();
  after[1] = -22;
  after[10] = -14;
  const indices = new Uint16Array([0, 1, 2]);
  for (const [Type, unit] of [[Int8Array, 127], [Float32Array, 1]]) {
    const source = new Type([0, unit, 0, 0, unit, 0, 0, unit, 0, 0, 0, 0, unit, 0, 0]);
    const snapshot = source.slice();
    const result = fitDamNormals(before, after, indices, source);
    assert.deepEqual(source, snapshot);
    assert.ok(result instanceof Type);
    assert.ok(Math.abs(Math.hypot(...result.subarray(0, 3)) / unit - 1) <= .01);
    assert.ok(result[0] < -unit * .5 && result[2] > unit * .5 && result[1] > 0);
    assert.deepEqual(result.subarray(3), new Type([0, unit, 0, 0, unit, 0, 0, unit, 0, unit, 0, 0]));
  }
});

const oldEditions = [5, 6, 7].map(version => `data/tiles-v${version}`);
test('all dam anchors retain the model datum and accept terrain from the v5–v7 tile codec', {
  skip: !oldEditions.every(dir => existsSync(`${dir}/manifest.json`)) && 'The legacy editions are unavailable',
}, () => {
  for (const edition of oldEditions) {
    const { tile, ground } = tileReader(edition);
    for (const site of sites) {
      const { x, z, nx, nz } = damSection(site, site.valley);
      const [e, n] = damWorld(site, x + nx * 18, z + nz * 18);
      const decoded = tile(e, n);
      const positions = new Float32Array([e - decoded.originX, ground(e, n), decoded.originY - n]);
      assert.ok(fitDamSurface(site, decoded, positions, 'terrain').every(Number.isFinite));
      const groundZ = ground(site.e, site.n);
      const root = createLandmark(site.id, { ...ctx, groundZ }, 2);
      try {
        const road = partsFor(root).find(part => part.material === 'landmark.dark');
        assert.ok(road?.points.every(([, height]) => Math.abs(height + groundZ - site.crest) <= .002));
      } finally { disposeLandmark(root); }
    }
  }
});

test('dam terrain hook restores local geometry on remount, eviction and dispose', () => {
  const site = DAM_SITES['barragem-do-alto-lindoso'], { x, z, nx, nz } = damSection(site, site.valley);
  const [e, n] = damWorld(site, x + nx * 28, z + nz * 28);
  const size = 512, originX = Math.floor(e / size) * size, originY = Math.floor(n / size) * size;
  const payload = { zone: 0, level: 0, originX, originY, size };
  class BufferAttribute {
    constructor(array, itemSize) { Object.assign(this, { array, itemSize }); }
  }
  const localX = e - originX, localZ = originY - n;
  const original = new BufferAttribute(new Float32Array([localX, 323, localZ, localX, 305, localZ]), 3);
  const normal = new BufferAttribute(new Float32Array([0, 1, 0, 0, 0, 1]), 3);
  const geometry = {
    attributes: { position: original, normal },
    index: new BufferAttribute(new Uint16Array(), 1),
    getAttribute(name) { return this.attributes[name]; },
    setAttribute(name, value) { this.attributes[name] = value; },
  };
  const group = { children: [{ geometry, userData: { meshKey: 'gnd.terrain' } }] };
  const key = 'dam-test';
  norte.init({ THREE: { BufferAttribute }, services: {} });
  try {
    norte.onTileAdded(key, group, { ...payload, level: 1 });
    assert.equal(geometry.attributes.position, original);
    norte.onTileAdded(key, group, payload);
    const height = geometry.attributes.position.array[1];
    assert.ok(height < 260 && height > 250);
    assert.equal(height - geometry.attributes.position.array[4], 18, 'The edit preserves terrain skirt depth');
    norte.onTileAdded(key, group, payload);
    assert.equal(geometry.attributes.position.array[1], height);
    norte.onTileRemoved(key);
    assert.equal(geometry.attributes.position, original);
    assert.equal(geometry.attributes.normal, normal);
    norte.onTileAdded(key, group, payload);
  } finally { norte.dispose(); }
  assert.equal(geometry.attributes.position, original);
});

test('the explicit claims round-trip through PTT1 without suppressing adjacent buildings', {
  skip: !haveTiles && 'The local v10 tile bake is unavailable',
}, t => {
  const { tile } = tileReader();
  const options = { detail: 0, infillPlan: [] };
  for (const site of sites) {
    const { id, cell, ring } = site.plant;
    const x = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
    const z = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
    const decoded = tile(...damWorld(site, x, z));
    const record = LANDMARKS.find(entry => entry.id === site.id);
    if (!id) {
      assert.deepEqual(record.buildingIds, []);
      assert.ok(decoded.buildings.every(row => row.landmark !== site.id));
      t.diagnostic(`${site.id}: structure-only in ${site.bakeCells.join(', ')}`);
      continue;
    }
    assert.deepEqual(l2CellOf(decoded.originX, decoded.originY), cell, site.id);
    const building = decoded.buildings.find(b => b.id === id);
    assert.ok(building, String(id));
    const published = Boolean(building.landmark || (building.flags & BF.LANDMARK));
    if (published) {
      assert.equal(building.landmark, site.id);
      assert.ok(building.flags & BF.LANDMARK);
    }
    // The rebaked tile already suppresses the generic powerhouse. Clear
    // both fields to replay the equivalent original on either bake.
    const original = { ...building, landmark: '', flags: building.flags & ~BF.LANDMARK };
    const unclaimed = { ...decoded, buildings: [original] };
    assert.ok(buildBuildings(unclaimed, options).length > 0, site.id);
    const claim = { ...original, landmark: site.id, flags: original.flags | BF.LANDMARK };
    const claimed = decodeTile(encodeTile({ ...decoded,
      buildings: decoded.buildings.map(row => row.id === id ? claim : row),
    }));
    const roundTripped = claimed.buildings.find(row => row.id === id);
    assert.equal(roundTripped?.landmark, site.id);
    assert.equal(roundTripped.flags, claim.flags, site.id);
    const neighbours = decoded.buildings.filter(row => row.id !== id);
    assert.deepEqual(buildBuildings(claimed, options), buildBuildings({ ...decoded, buildings: neighbours }, options));
    t.diagnostic(`${site.id}: ${id} in ${site.bakeCells.join(', ')}, ` +
      `${published ? 'rebaked' : 'legacy'} source, ${neighbours.length} neighbouring records retained`);
  }
});
