import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { onlyWithHistory } from '../bake.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { build } from '../../client/landmarks/ilhas/build.js';
import plugin from '../../client/landmarks/ilhas/plugin.js';
import { entries } from '../../client/landmarks/ilhas/w289-registry.js';
import { layouts } from '../../client/landmarks/ilhas/w289-layouts.js';
import { collectW289Survey, surveySites } from '../../client/landmarks/ilhas/w289-survey.mjs';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { bearingDifference, longAxis } from '../../client/landmarks/audit/geometry.mjs';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { BF } from '../../shared/enums.js';
import { measurePlan, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { claimedTile, ctx, frame, hit, unclaimedTile } from './w289-fixture.mjs';

const [chapel, hall, matriz, igreja] = entries.map(({ id }) => id);
const hasTiles = existsSync('data/tiles-v10/manifest.json');

test('W289 survey regenerates four exact OSM footprints, origins, axes and bake owners', {
  skip: !hasTiles || !existsSync('data/features-v4/4/0_2.ndjson.gz'),
}, async t => {
  assert.deepEqual(await collectW289Survey(), { registry: entries, layouts });
  const controls = await collectSurveyControls(surveySites, 'data/features-v4');
  for (const entry of entries) {
    const { id, rotationDeg, osmIds: [osmId], rebakeCells } = entry;
    const { e, n } = frame(entry), data = controls.find(({ site }) => site.id === id);
    const originError = Math.hypot(e - data.centre[0], n - data.centre[1]);
    const localAxis = longAxis(layouts[id].rings[0].map(([x, z]) => [x, -z])).bearing;
    const axisError = Math.abs(bearingDifference(data.osmAxis.bearing, localAxis + rotationDeg));
    assert.ok(originError <= 3 && axisError <= 2, id);
    assert.deepEqual(rebakeCells, data.buildingCells.get(osmId));
    t.diagnostic(`${id}: ${originError.toFixed(5)} m, ${axisError.toFixed(5)}°, ${rebakeCells.join(', ')}`);
  }
});

const elevations = {
  [chapel](parts) {
    const roof = parts.filter(part => part.material.endsWith('.iron'));
    assert.ok(roof.flatMap(part => part.points).some(([, h]) => h > 23.1 && h < 23.25), 'tapered spire');
    // At the nave wall the opening exists below the apex, while the basalt
    // wall survives outside the pointed head and above it.
    const pane = parts.find(part => part.name === 'W289 dark masonry');
    assert.ok(pane.points.some(([, y]) => Math.abs(y - 4.65) < .001));
    assert.ok(pane.points.filter(([, y]) => Math.abs(y - 4.65) < .001).length >= 4);
  },
  [hall](parts) {
    const face = parts.find(part => part.name === 'W289 white masonry');
    assert.ok(face.points.some(([x, y, z]) => x > 8 && y > 14 && z > 6.5), 'clock dial in tower frontage');
    assert.ok(parts.some(part => part.points.some(([x, y, z]) => x < 0 && z > 8 && Math.abs(y - 3.04) < .001)), 'landing');
    const triangles = parts.flatMap(part => part.triangles ?? []);
    assert.ok(!triangles.some(tri => hit([4.4, 2.45, 7.7], [4.4, 2.45, -8], tri) < Infinity), 'open bridge passage');
    assert.ok(triangles.some(tri => hit([4.4, 5.85, 7.7], [4.4, 5.85, -8], tri) < Infinity), 'bridge crown above passage');
  },
  [matriz](parts) {
    assert.ok(parts.some(part => part.points.some(([x, y]) => x > 11 && y > 26.9)), 'right-hand tower cross');
    const masonry = parts.find(part => part.name === 'W289 basalt masonry');
    const tread = masonry.triangles.filter(tri => tri.every(([, y, z]) => z > 25 && y < -3));
    assert.ok(tread.some(tri => tri.some(([x]) => x < -13) && tri.some(([x]) => x > 13)), 'full-width stairs');
    assert.ok(new Set(tread.flat().map(([, y]) => y.toFixed(3))).size >= 9, 'stairs retain separate risers');
  },
  [igreja](parts) {
    const doors = parts.find(part => part.name === 'W289 dark masonry').triangles;
    assert.ok(doors.some(tri => tri.every(([x, y, z]) => x < 4 && y < 2.5 && z > 5.5)));
    assert.ok(doors.some(tri => tri.every(([x, y, z]) => x > 4 && y < 2.5 && z > 4.6)));
  },
};

for (const { id, heightM } of entries) test(`W289 ${id}: tier budgets and architectural features`, t => {
  const tiers = [], root = createLandmark(id, ctx);
  try {
    assert.equal(root.levels.length, 3);
    const survey = layouts[id].rings.map(ring => ring.map(([x, z]) => [x, -z]));
    const surveyAxis = longAxis(survey[0]).bearing;
    let previous = Infinity;
    for (const { object } of root.levels) {
      const { triangles, draws } = meshStats(object);
      assert.ok(triangles > 0 && triangles <= 5000 && triangles < previous && draws <= 12, `${triangles}/${draws}`);
      tiers.push(`${triangles}/${draws}`);
      previous = triangles;
      const parts = partsFor(object, false);
      const points = parts.flatMap(part => part.points);
      assert.ok(points.length && points.every(point => point.every(Number.isFinite)));
      assert.ok(Math.abs(Math.max(...points.map(([, y]) => y)) - heightM) < .06, heightM);
      const { centroidErrorM } = measurePlan(parts, survey);
      const measuredAxis = longAxis(points.map(([x, , z]) => [x, -z])).bearing;
      const axisError = Math.abs(bearingDifference(surveyAxis, measuredAxis));
      assert.ok(centroidErrorM <= 3 && axisError <= 2, `Visible outline: ${centroidErrorM} m, ${axisError}°`);
      elevations[id](parts);
      t.diagnostic(`Plan including stairs: ${centroidErrorM.toFixed(3)} m, ${axisError.toFixed(3)}°`);
    }
    t.diagnostic(tiers.join(' → '));
  } finally {
    disposeLandmark(root);
  }
});

test('W289 published v10 remains generic until an exact, encoded claim reaches the mounted tile', {
  skip: !hasTiles,
}, async () => {
  const at = tileReader(), services = {};
  plugin.init({ ...ctx, services });
  const groups = new Map();
  try {
    for (const entry of entries) {
      const { e, n } = frame(entry), tile = await at(entry.zone, e, n);
      const rows = tile.buildings.filter(row => entry.osmIds.includes(row.id));
      assert.equal(rows.length, 1);
      assert.equal(rows[0].landmark, rows[0].flags & BF.LANDMARK ? entry.id : '');
      let group = groups.get(tile);
      if (!group) groups.set(tile, group = new ctx.THREE.Group());
      const root = createLandmark(entry.id, { ...ctx, services, e, n, groundZ: entry.groundM, world: {} });
      assert.equal(root.visible, false);
      group.add(root);
    }
    for (const [tile, group] of groups) {
      const key = `${tile.zone}/0/${tile.x}/${tile.y}`;
      const claims = tile => build(tile).data?.claims;
      const stale = unclaimedTile(tile);
      assert.deepEqual(claims(stale), []);
      const next = claimedTile(tile);
      const ids = group.children.map(root => root.userData.landmark).sort();
      const mismatched = { ...next, buildings: next.buildings.map(row => ids.includes(row.landmark)
        ? { ...row, landmark: 'unrelated-landmark' } : row) };
      assert.deepEqual(claims(mismatched), []);
      plugin.onTileAdded(key, group, { ...stale, plugins: { 'landmarks-ilhas': { claims: claims(stale) } } });
      assert.ok(group.children.every(root => !root.visible));
      assert.deepEqual(claims(next).sort(), ids);
      plugin.onTileAdded(key, group, { ...next, plugins: { 'landmarks-ilhas': { claims: claims(next) } } });
      assert.ok(group.children.every(root => root.visible));
    }
  } finally {
    for (const group of groups.values()) for (const root of group.children) disposeLandmark(root);
    plugin.dispose();
  }
});

test('W289 streams a compact mount and prepares the requested tier after admission', t => {
  const callbacks = new Map(), prepared = [];
  let token = 0;
  const idle = globalThis.requestIdleCallback, cancel = globalThis.cancelIdleCallback;
  globalThis.requestIdleCallback = run => { callbacks.set(++token, run); return token; };
  globalThis.cancelIdleCallback = id => callbacks.delete(id);
  t.after(() => {
    globalThis.requestIdleCallback = idle;
    globalThis.cancelIdleCallback = cancel;
  });
  const camera = new ctx.THREE.Object3D();
  camera.updateMatrixWorld(true);
  const root = createLandmark(matriz, { ...ctx, world: {}, e: 0, n: 0,
    services: { render: { prepareTile: level => prepared.push(level) } } });
  try {
    assert.equal(root.getCurrentLevel(), 2);
    assert.equal(meshStats(root.levels[2].object).triangles, 36);
    root.updateMatrixWorld(true);
    root.update(camera);
    const [[handle, run]] = callbacks.entries();
    callbacks.delete(handle);
    run({ didTimeout: false, timeRemaining: () => 10 });
    root.update(camera);
    assert.equal(root.getCurrentLevel(), 0);
    assert.equal(prepared.length, 1);
    assert.ok(meshStats(root.levels[0].object).triangles > 4400);
    camera.position.x = 280;
    camera.updateMatrixWorld(true);
    root.update(camera);
    assert.equal(callbacks.size, 1);
  } finally {
    disposeLandmark(root);
  }
  assert.equal(callbacks.size, 0);
});

onlyWithHistory('W289 leaves the two W248 Furnas sites byte-identical across all tiers', async () => {
  const path = 'client/landmarks/ilhas/index.js', url = new URL('../../' + path, import.meta.url);
  const text = execFileSync('git', ['show', `24b1834:${path}`], { encoding: 'utf8' });
  const source = text.replace(/from '(\.{1,2}\/[^']+)'/g, (_, ref) => `from ${JSON.stringify(new URL(ref, url).href)}`);
  const previous = await import('data:text/javascript,' + encodeURIComponent(source));
  function digest(factory, id) {
    const root = factory(id, ctx), hash = createHash('sha256');
    try {
      root.traverse(object => {
        object.updateMatrix();
        hash.update(new Float64Array(object.matrix.elements));
        if (!object.isMesh) return;
        hash.update(object.material.name);
        for (const attribute of Object.values(object.geometry.attributes)) hash.update(attribute.array);
        if (object.geometry.index?.array) hash.update(object.geometry.index.array);
        if (object.isInstancedMesh) hash.update(object.instanceMatrix.array);
      });
      return hash.digest('hex');
    } finally {
      disposeLandmark(root);
    }
  }
  for (const id of ['caldeiras-das-furnas', 'caldeiras-da-lagoa-das-furnas']) {
    assert.equal(digest(createLandmark, id), digest(previous.createLandmark, id));
    assert.ok(LANDMARKS.find(entry => entry.id === id).osmIds.every(osmId =>
      entries.every(entry => !entry.osmIds.includes(osmId))));
  }
});
