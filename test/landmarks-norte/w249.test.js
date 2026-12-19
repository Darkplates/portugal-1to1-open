import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/norte/index.js';
import { LIMA_ARCHES } from '../../client/landmarks/norte/bridges.js';
import { W249_PLANS } from '../../client/landmarks/norte/w249-plans.js';
import { collectSurvey, surveyFrame, surveySites } from '../../client/landmarks/norte/w249-survey.mjs';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { bridgeDeckHeight, bridgeForLine, bridgeGradeProfile } from '../../client/landmarks/bridge-decks.js';
import { terrainFacetSampler } from '../../client/ground/terrain.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { polygonMetrics } from '../../pipeline/bake/geometry.js';
import { project } from '../../shared/geo.js';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { checkedCameras, heightAt, output } from './w249-evidence.mjs';

const peneda = 'santuario-da-peneda', tibaes = 'mosteiro-de-tibaes', lima = 'ponte-de-lima';
const records = new Map(LANDMARKS.map(row => [row.id, row]));
const dataReady = existsSync('data/features-v4/0/-1_31.ndjson.gz') && existsSync('data/tiles-v10/manifest.json');
const withTiles = { skip: !dataReady && 'features-v4 or tiles-v10 are absent' };
const maxAt = (faces, x, z) => faces.reduce((best, face) => Math.max(best, heightAt(x, z, face)), -Infinity);

function inspect(id, tier, run) {
  const root = createLandmark(id, { THREE }, tier);
  try { return run(partsFor(root), meshStats(root)); }
  finally { disposeLandmark(root); }
}

test('Peneda and Tibães agree with the source centroid, facade axis and signed building claims', withTiles, async () => {
  const fresh = collectSurvey();
  const index = indexLandmarkRegistries([LANDMARKS]);
  for (const [id, site] of Object.entries(W249_PLANS)) {
    assert.deepEqual(site, fresh[id]);
    const record = records.get(id);
    const { world } = surveyFrame(site);
    const primary = site.parts.convent ?? site.parts.church;
    const measure = polygonMetrics(primary.rings);
    assert.ok(Math.hypot(...measure.centroid) < 3, id);
    assert.ok(Math.hypot(...world(...measure.centroid).map((value, i) =>
      value - project(0, record.lon, record.lat)[i])) < 3, id);
    const [a, b] = id === peneda ? [site.parts.westTower.at, site.parts.eastTower.at] :
      site.parts.church.rings[0].slice(1, 3);
    const error = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI);
    assert.ok(error < 2, id);
    assert.equal(record.rotationDeg, site.rotationDeg, id);
    const parts = Object.values(site.parts);
    assert.deepEqual(record.buildingIds, parts.filter(p => p.type === 'b').map(p => p.id));
    for (const { id: osm, type } of parts) {
      assert.equal(matchLandmark(index, 0, { id: osm, centroid: [0, 0], tags: {} }), type === 'b' ? id : '');
    }
  }
  const [control] = await collectSurveyControls(surveySites, 'data/features-v4');
  assert.deepEqual(control.control, [peneda, 0, -7460.68, 256113.87]);
});

test('Peneda retains two belfries, eight hostel envelopes, twenty chapel roofs and both stair sections', () => {
  const { parts, groundM } = W249_PLANS[peneda];
  const all = Object.entries(parts);
  assert.equal(groundM, 687.815);
  const roofs = all.filter(([role]) => role.startsWith('chapel'));
  assert.equal(roofs.length, 20);
  assert.deepEqual([...new Set(roofs.map(([, p]) => p.rings[0].length))].sort(), [4, 6]);
  const hostels = all.filter(([role]) => role.startsWith('hostel'));
  assert.equal(hostels.length, 8);
  const lower = all.filter(([role, part]) => role.startsWith('via') && part.steps);
  const upper = all.filter(([role, part]) => role.startsWith('upper') && part.steps);
  assert.ok(lower.length >= 10 && upper.length >= 12);
  assert.ok(parts.via231465989.trace[1][1] > 460);
  inspect(peneda, 0, meshes => {
    const named = phrase => meshes.filter(p => p.name.includes(phrase)).flatMap(p => p.triangles);
    const church = meshes.flatMap(p => p.triangles), chapels = named('twenty Via Sacra'), hostel = named('pilgrim hostels');
    const stair = named('Escadório das Virtudes');
    for (const p of [parts.westTower, parts.eastTower]) assert.ok(maxAt(church, ...p.at) > 22);
    for (const [, p] of roofs) assert.ok(maxAt(chapels, ...p.at) > p.grade + 2.5);
    for (const [, p] of hostels) assert.ok(maxAt(hostel, ...p.at) > p.grade + 7);
    for (const [, p] of [...lower, ...upper]) {
      const [x, z, left, right] = p.profile[Math.floor(p.profile.length / 2)];
      assert.ok(maxAt(stair, x, z) > (left + right) / 2 - .1, String(p.id));
    }
  });
});

test('Tibães has four open courts and granitic arcades on the two cloister walks', () => {
  const { parts, front: [x, z] } = W249_PLANS[tibaes];
  inspect(tibaes, 0, meshes => {
    const roof = meshes.filter(p => p.name.includes('courtyard gallery roofs')).flatMap(p => p.triangles);
    assert.equal(parts.convent.rings.length, 5);
    for (const ring of parts.convent.rings.slice(1)) assert.equal(maxAt(roof, ...polygonMetrics([ring]).centroid), -Infinity);
    const arcade = meshes.filter(p => p.name.includes('Cemetery and Refectory'));
    assert.ok(arcade.some(p => p.points.length > 200));
    const facade = meshes.flatMap(p => p.triangles);
    for (const side of [-1, 1]) assert.ok(maxAt(facade, x + side * 8, z - 3) > 25);
  });
});

test('Peneda stair treads stay above the baked terrain at all surveyed flight midpoints', withTiles, t => {
  const site = W249_PLANS[peneda], { world } = surveyFrame(site);
  const { tile } = tileReader();
  const samplers = new Map(), offsets = [];
  inspect(peneda, 0, meshes => {
    const stair = meshes.filter(p => p.name.startsWith('Peneda Escad')).flatMap(p => p.triangles);
    for (const { profile } of Object.values(site.parts).filter(p => p.steps)) {
      for (let i = 1; i < profile.length; i++) {
        const [x, z] = profile[i - 1].slice(0, 2).map((value, axis) => (value + profile[i][axis]) / 2);
        const [e, n] = world(x, z), data = tile(e, n);
        if (!samplers.has(data)) samplers.set(data, terrainFacetSampler(data));
        const terrain = samplers.get(data)(e - data.originX, n - data.originY, [0, 0]);
        offsets.push(maxAt(stair, x, z) + site.groundM - terrain);
      }
    }
  });
  assert.equal(offsets.length, 175);
  const minimum = Math.min(...offsets);
  assert.ok(minimum > .06);
  t.diagnostic('minimum centreline clearance ' + minimum.toFixed(3) + ' m');
});

test('Ponte de Lima keeps both model-surface ways, the shared grade and twenty clear arch openings', withTiles, () => {
  const site = collectSurvey()[lima];
  const { medieval, roman } = site.parts;
  assert.deepEqual(records.get(lima).deckLineIds, [medieval.id, roman.id]);
  const profile = bridgeGradeProfile(lima);
  const domain = [profile[0][0], profile.at(-1)[0]];
  assert.ok(Math.abs((domain[0] + domain[1]) / 2) < 3);
  for (const way of [medieval, roman]) {
    assert.ok(bridgeForLine(0, way.id).modelSurface);
    const axis = way.trace.filter(([x]) => x >= domain[0] - 1 && x <= domain[1] + 1);
    const [a, b] = [axis[0], axis.at(-1)];
    assert.ok(Math.atan2(Math.abs(b[1] - a[1]), Math.abs(b[0] - a[0])) * 180 / Math.PI < 2);
  }
  assert.equal(LIMA_ARCHES.filter(a => a.pointed).length, 15);
  assert.equal(LIMA_ARCHES.filter(a => !a.pointed).length, 5);
  inspect(lima, 0, meshes => {
    const deck = meshes.filter(p => p.name.includes('graded granite deck')).flatMap(p => p.triangles);
    for (let i = 1; i < profile.length; i++) {
      const x = (profile[i - 1][0] + profile[i][0]) / 2;
      assert.ok(Math.abs(maxAt(deck, x, 0) + site.groundM - bridgeDeckHeight(profile, x)) < .001);
    }
    const elevation = meshes.flatMap(p => p.triangles.map(tri => tri.map(([x, y, z]) => [x, z, y])));
    for (const { x } of LIMA_ARCHES) {
      assert.equal(maxAt(elevation, x, 1.05), -Infinity, 'arch blocked at station ' + x);
      assert.ok(maxAt(elevation, x, bridgeDeckHeight(profile, x) - site.groundM - .28) >= 2.4);
    }
  });
});

test('W249 LODs preserve silhouettes and stay within the surveyed landmark budgets', t => {
  const budgets = { [peneda]: [10_000, 6_000, 3_000], [tibaes]: [8_000, 5_000, 2_000], [lima]: [5_000, 3_000, 1_600] };
  for (const [id, limits] of Object.entries(budgets)) {
    let previous = Infinity;
    const stats = limits.map((budget, tier) => inspect(id, tier, (parts, stats) => {
      assert.ok(stats.triangles < previous && stats.triangles <= budget, id);
      assert.ok(stats.draws <= 28, id);
      assert.ok(parts.every(part => part.points.every(point => point.every(Number.isFinite))), id);
      assert.ok(Math.abs(bounds3(parts).top - (id === lima ? 12.26 : records.get(id).heightM)) < .025);
      previous = stats.triangles;
      return stats.triangles + '/' + stats.draws;
    }));
    t.diagnostic(id + ' triangles/draws ' + stats.join(', '));
  }
});

test('streamed Peneda prepares only the selected tier and builds another tier on selection', () => {
  const record = records.get(peneda);
  const [e, n] = project(0, record.lon, record.lat);
  const groundZ = W249_PLANS[peneda].groundM - 2;
  const camera = new THREE.Object3D();
  camera.zoom = 1;
  camera.position.set(0, groundZ, 680);
  const prepared = [];
  const model = createLandmark(peneda, { THREE, e, n, groundZ, origin: { e, n }, camera,
    services: { render: { prepareTile: level => prepared.push(level) } } });
  try {
    model.updateMatrixWorld(true);
    assert.deepEqual(model.children.map(slot => slot.children.length), [0, 0, 1]);
    assert.deepEqual(model.children.map(slot => slot.position.y), [2, 2, 2]);
    camera.position.set(0, 0, 100);
    camera.updateMatrixWorld(true);
    model.update(camera);
    assert.deepEqual(model.children.map(slot => slot.children.length), [1, 0, 1]);
    assert.deepEqual(model.children.map(slot => slot.visible), [true, false, false]);
    assert.equal(prepared.length, 1);
    const [near] = prepared;
    near.traverse(mesh => { if (mesh.isMesh) assert.equal(mesh.userData.meshKey, 'landmark'); });
  } finally { disposeLandmark(model); }
});

test('six architect camera poses clear rendered v10 terrain and the nearby footprints', withTiles, () => {
  const expected = JSON.parse(readFileSync(new URL('cameras.json', output), 'utf8'));
  assert.deepEqual(checkedCameras(collectSurvey()), expected);
});
