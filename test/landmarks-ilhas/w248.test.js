import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { onlyWithHistory } from '../bake.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { build } from '../../client/landmarks/ilhas/build.js';
import plugin from '../../client/landmarks/ilhas/plugin.js';
import { layouts } from '../../client/landmarks/ilhas/w248-layouts.js';
import { teaRows } from '../../client/landmarks/ilhas/w248-gardens.js';
import { collectW248Survey, surveySites, tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { bearingDifference, longAxis } from '../../client/landmarks/audit/geometry.mjs';
import { insideRing } from '../../client/landmarks/ilhas/mesh.js';
import { project } from '../../shared/geo.js';
import { BF } from '../../shared/enums.js';
import { adapter, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { THREE as islandFixture } from './three-fixture.mjs';
import { baselineIslands } from './w248-timing.mjs';

const village = 'caldeiras-das-furnas';
const lagoon = 'caldeiras-da-lagoa-das-furnas';
const pools = 'piscinas-naturais-dos-biscoitos';
const bay = 'baia-de-machico';
const chapel = 'capela-dos-milagres-machico';
const fort = 'forte-de-nossa-senhora-do-amparo';
const palace = 'monte-palace';
const tea = 'fabrica-de-cha-gorreana';
const THREE = { ...adapter, ShaderMaterial: islandFixture.ShaderMaterial };
const context = { THREE, settings: { quality: 'high' }, uniforms: { uTime: { value: 3 } } };
const find = (root, predicate) => {
  const found = [];
  root.traverse(child => { if (predicate(child)) found.push(child); });
  return found;
};

test('W248 survey regenerates, lands at measured centres and preserves the OSM axes', {
  skip: !existsSync('data/features-v4/4/0_2.ndjson.gz') || !existsSync('data/tiles-v10/manifest.json'),
}, async t => {
  const { registry, layouts: measured } = await collectW248Survey();
  assert.deepEqual(layouts, measured);
  const controls = await collectSurveyControls(surveySites, 'data/features-v4');
  let maxOffset = 0, maxAxis = 0;
  for (const { id, zone, lon, lat, rotationDeg, osmIds, rebakeCells } of registry) {
    const data = controls.find(({ site }) => site.id === id);
    const [e, n] = project(zone, lon, lat);
    const offset = Math.hypot(e - data.centre[0], n - data.centre[1]);
    const [part] = Object.values(layouts[id].parts);
    const axis = longAxis(part.rings[0].map(([x, z]) => [x, -z]));
    const mismatch = Math.abs(bearingDifference(data.osmAxis.bearing, axis.bearing + rotationDeg));
    maxOffset = Math.max(maxOffset, offset);
    maxAxis = Math.max(maxAxis, mismatch);
    assert.ok(offset <= 3 && mismatch <= 2, id);
    if (osmIds.length) assert.deepEqual(rebakeCells, data.buildingCells.get(osmIds[0]));
  }
  for (const [id, role] of [[palace, 'palace'], [tea, 'factory']]) {
    const ring = layouts[id].parts[role].rings[0];
    assert.ok(insideRing(0, 0, ring));
    const { rotationDeg } = LANDMARKS.find(entry => entry.id === id);
    for (const error of [bearingDifference(layouts[id].axis,
      longAxis(ring.map(([x, z]) => [x, -z])).bearing + rotationDeg)]) {
      assert.ok(Math.abs(error) <= 2, id);
    }
  }
  t.diagnostic(`Five new controls: largest anchor error ${(maxOffset * 1000).toFixed(3)} mm, largest axis error ${maxAxis.toFixed(5)}°`);
});

const features = {
  [village]: ['Animated boiling pools', 'Sulphur and grey sinter'],
  [lagoon]: ['Animated boiling pools', 'Sulphur and grey sinter', 'Stone-lined cozido holes'],
  [pools]: ['Biscoitos concrete paths', 'Biscoitos sheltered tidal pools', 'Biscoitos lava ledges'],
  [bay]: ['Banda d’Além golden dry sand', 'Machico basalt armour', 'Machico mapped breakwater crests'],
  [chapel]: ['West gable and basalt doorway', 'Recessed doorway', 'Round glazed oculus'],
  [fort]: ['Triangular fort walls', 'Fort terreplein', 'Yellow wall coping', 'Landward arms gate'],
  [palace]: ['Central lake', 'Oriental gate', 'Lake retaining edge'],
  [tea]: ['Clipped Camellia hedge skirts', 'Clipped Camellia hedge crowns'],
};

for (const [id, names] of Object.entries(features)) {
  test(`W248 ${id}: feature names, finite buffers and three decreasing tiers`, t => {
    const root = createLandmark(id, context);
    try {
      assert.equal(root.levels.length, 3);
      let prev = Infinity;
      const tiers = [];
      for (const { object } of root.levels) {
        const stats = meshStats(object);
        assert.ok(stats.triangles < prev && stats.triangles <= 21_000 && stats.draws <= 24, JSON.stringify(stats));
        prev = stats.triangles;
        const missing = names.filter(name => !find(object, child => child.name === name).length);
        assert.deepEqual(missing, []);
        for (const mesh of find(object, child => child.isMesh)) {
          assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
          assert.ok(mesh.geometry.attributes.normal?.array.every(Number.isFinite) ?? true);
        }
        tiers.push(`${stats.triangles}/${stats.draws}`);
      }
      if (id === lagoon || id === village) {
        for (const { object } of root.levels) {
          const [steam] = find(object, child => child.userData.furnasSteam);
          assert.equal(steam.material.uniforms.uTime, context.uniforms.uTime);
          assert.equal(steam.castShadow, false);
          assert.doesNotMatch(steam.material.fragmentShader, /sampler\w+/);
        }
      }
      t.diagnostic(tiers.join(' → '));
    } finally {
      disposeLandmark(root);
    }
  });
}

test('W248 tea cross sections stay in their parcels and grow above the terrain lattice', () => {
  const { westField, smallField, eastField, grid } = layouts[tea].parts;
  for (const [part, angle] of [[westField, -.82], [smallField, -.36], [eastField, .37]]) {
    const rows = teaRows(part, grid, angle, 0);
    assert.ok(rows.length >= 8);
    assert.ok(rows.flat().every(({ left, right, y, height }) =>
      Number.isFinite(y) && height >= .6 && height < .85 &&
      insideRing(...left, part.rings[0]) && insideRing(...right, part.rings[0])));
  }
});

test('W248 building meshes match the axes and surveyed wall control vertices', () => {
  for (const [id, role, name] of [[chapel, 'chapel', 'Surveyed chapel walls'],
    [fort, 'fort', 'Triangular fort walls'], [palace, 'palace', 'Surveyed palace walls'],
    [tea, 'factory', 'Surveyed factory walls']]) {
    const root = createLandmark(id, context, 0);
    try {
      const { points } = partsFor(root).find(part => part.name === name);
      const plan = points.map(([x, , z]) => [x, -z]);
      const source = layouts[id].parts[role].rings[0].map(([x, z]) => [x, -z]);
      for (const [x, y] of source) {
        assert.ok(plan.some(([u, v]) => Math.hypot(u - x, v - y) < .002), id);
      }
      assert.ok(Math.abs(bearingDifference(longAxis(source).bearing, longAxis(plan).bearing)) <= 2, id);
    } finally {
      disposeLandmark(root);
    }
  }
});

onlyWithHistory('The W232 bay, market and Monte models retain their buffers and transforms', async () => {
  const baseline = await baselineIslands();
  function digest(factory, id) {
    const model = factory(id, context), hash = createHash('sha256');
    try {
      model.traverse(mesh => {
        mesh.updateMatrix();
        hash.update(new Float64Array(mesh.matrix.elements));
        if (!mesh.isMesh) return;
        hash.update(mesh.material.name);
        for (const attribute of Object.values(mesh.geometry.attributes)) hash.update(attribute.array);
        if (mesh.geometry.index?.array) hash.update(mesh.geometry.index.array);
        if (mesh.isInstancedMesh) hash.update(mesh.instanceMatrix.array);
      });
      return hash.digest('hex');
    } finally {
      disposeLandmark(model);
    }
  }
  for (const id of ['baia-de-camara-de-lobos', 'mercado-dos-lavradores', 'igreja-do-monte']) {
    assert.equal(digest(createLandmark, id), digest(baseline.createLandmark, id), id);
  }
});

test('W248 Machico switches each model only after the tile supplies its matching claim', {
  skip: !existsSync('data/tiles-v10/1/0/6/-29.bin.gz'),
}, async () => {
  const ctx = { ...context, services: {} };
  const tile = await tileReader()(1, 3300, -14600);
  const group = new THREE.Group();
  const make = id => createLandmark(id, { ...ctx, e: 3300, groundZ: 7 });
  plugin.init(ctx);
  const roots = [make(chapel), make(fort)];
  group.add(...roots);
  try {
    assert.ok(roots.every(root => !root.visible));
    // Cell 1/0/-2 was rebaked for W248: strip both claims to replay a pre-rebake tile.
    const base = { ...tile, buildings: tile.buildings.map(row => row.landmark === chapel || row.landmark === fort
      ? { ...row, flags: row.flags & ~BF.LANDMARK, landmark: undefined } : row) };
    const old = build(base).data;
    assert.deepEqual(old.claims, []);
    plugin.onTileAdded('test', group, { ...tile, plugins: { 'landmarks-ilhas': old } });
    assert.ok(roots.every(root => !root.visible));
    const rebaked = { ...base, buildings: base.buildings.map(row => row.id === 491718842
      ? { ...row, flags: row.flags | BF.LANDMARK, landmark: chapel } : row) };
    const updated = build(rebaked).data;
    assert.deepEqual(updated.claims, [chapel]);
    plugin.onTileAdded('test', group, { ...tile, plugins: { 'landmarks-ilhas': updated } });
    assert.equal(roots[0].visible, true);
    assert.equal(roots[1].visible, false);
  } finally {
    plugin.dispose();
    roots.forEach(disposeLandmark);
  }
});

test('W248 mounting leaves the far model visible until the desired tier is ready', t => {
  const callbacks = new Map();
  let token = 0;
  const idle = globalThis.requestIdleCallback, cancel = globalThis.cancelIdleCallback;
  globalThis.requestIdleCallback = run => { callbacks.set(++token, run); return token; };
  globalThis.cancelIdleCallback = id => callbacks.delete(id);
  t.after(() => {
    globalThis.requestIdleCallback = idle;
    globalThis.cancelIdleCallback = cancel;
  });
  const camera = new THREE.Object3D();
  const prepared = [];
  class BoundsGeometry extends THREE.BufferGeometry {
    computeBoundingBox() {
      this.boundingBox = { min: { x: -20, y: -1, z: -22 }, max: { x: 17, y: 6, z: 27 } };
    }
  }
  const ctx = { ...context, THREE: { ...THREE, BufferGeometry: BoundsGeometry }, e: 10, n: 20, world: {},
    services: { render: { prepareTile: level => prepared.push(level) } } };
  const root = createLandmark(tea, ctx);
  const flush = remaining => {
    const [handle, run] = callbacks.entries().next().value;
    callbacks.delete(handle);
    run({ didTimeout: false, timeRemaining: () => remaining });
  };
  assert.equal(root.getCurrentLevel(), 2);
  assert.deepEqual(root.levels.map(({ object }) => object.children.length), [0, 0, 1]);
  const [bootstrap] = find(root, child => child.name === 'Surveyed factory walls');
  const { grid } = layouts[tea].parts;
  assert.ok(bootstrap.geometry.boundingBox.min.z <= grid.z);
  assert.ok(bootstrap.geometry.boundingBox.max.x >= grid.x + grid.step * (grid.w - 1));
  root.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  root.update(camera);
  assert.equal(root.getCurrentLevel(), 2);
  flush(1);
  assert.equal(prepared.length, 0);
  flush(8);
  root.update(camera);
  assert.equal(root.getCurrentLevel(), 0);
  assert.equal(prepared.length, 1);
  camera.position.x = 300;
  camera.updateMatrixWorld(true);
  root.update(camera);
  assert.equal(callbacks.size, 1);
  disposeLandmark(root);
  assert.equal(callbacks.size, 0);
});
