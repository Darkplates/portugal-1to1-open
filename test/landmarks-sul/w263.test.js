import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { BF } from '../../shared/enums.js';
import { l2CellOf, project, tileOf } from '../../shared/geo.js';
import { loadDependencies, matchLandmark } from '../../pipeline/bake/inputs.js';
import { buildAreas } from '../../client/ground/areas.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildingInput } from '../../client/engine/building-input.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { clipPavingSurface } from '../../client/landmarks/paving-surface.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { plans } from '../../client/landmarks/sul/w263-plans.js';
import { addCivicPaving, civicPavingMipmaps, usesNativeCivicPaving } from '../../client/landmarks/sul/w263-paving.js';
import { collectSurvey, surveySites } from '../../client/landmarks/sul/w263-survey.mjs';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { adapter, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { frame, measureView, readTile, surfaceHeight, tiles, views } from './w263-cameras.mjs';

const ctx = { THREE: adapter, settings: { quality: 'high' } };
const features = new URL('../../data/features-v4/', import.meta.url);
const hasTiles = existsSync(new URL('manifest.json', tiles));
const cellFor = (e, n) => l2CellOf(e, n).join('/');

test('W263 survey reproduces and national audit resolves all seven anchors', async t => {
  if (!hasTiles || !existsSync(features)) return t.skip('features-v4 or tiles-v10 absent');
  const directory = fileURLToPath(features);
  assert.deepEqual(await collectSurvey(directory), plans);
  const controls = await collectSurveyControls(surveySites, directory);
  let max = 0;
  for (const { control: [id, zone, east, north] } of controls) {
    assert.equal(zone, 0);
    const [e, n] = frame(id);
    max = Math.max(max, Math.hypot(e - east, n - north));
  }
  assert.ok(max < .012);
  const [e, n] = frame('estatua-de-gil-eanes');
  const [pe, pn] = frame('praca-gil-eanes', ...plans['praca-gil-eanes'].parts.sebastiao.center);
  assert.ok(Math.hypot(e - pe, n - pn) > 470);
  t.diagnostic(`Seven OSM anchors, max error ${(max * 1000).toFixed(2)} mm`);
});

test('W263 the five explicit building claims suppress only their decoded L0 counterparts after rebake', async t => {
  if (!hasTiles) return t.skip('tiles-v10 absent');
  const opts = { detail: 0, infillPlan: [] };
  const { landmarkIndex } = await loadDependencies({ terrain: 'none' });
  const cells = new Set();
  const claimed = Object.entries(plans).filter(([, plan]) => plan.osmIds.length > 0);
  assert.equal(claimed.length, 5);
  for (const [id, { osmIds: [osmId] }] of claimed) {
    const [e, n] = frame(id);
    const tile = readTile(0, ...tileOf(0, e, n));
    const building = tile.buildings.find(b => b.id === osmId);
    assert.ok(building, `${id}: missing decoded building ${osmId}`);
    cells.add(cellFor(e, n));
    const props = { centroid: [e, n], tags: { name: building.name }, id: osmId };
    assert.equal(matchLandmark(landmarkIndex, 0, props), id);
    assert.equal(matchLandmark(landmarkIndex, 0, { ...props, id: -9876543210 }), '');
    const replacement = { ...building, landmark: id, flags: building.flags | BF.LANDMARK };
    const probe = { ...tile, buildings: [replacement] };
    const render = (landmarkIds, level) => buildBuildings(buildingInput({ ...probe, level }, opts, { landmarkIds }).ruralTile, opts);
    assert.equal(render([id], 0).length, 0);
    assert.ok(render([], 0).length > 0, id + ' is still visible to older clients');
    assert.ok(render([id], 1).length > 0, id + ' retains its L1 fallback');
  }
  assert.deepEqual([...cells].sort(), ['-6/-35', '2/-23', '2/-36', '5/-35']);
});

function depthAt(parts, x, y) {
  let front = -Infinity;
  for (const { triangles } of parts) for (const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] of triangles ?? []) {
    const ux = bx - ax, uy = by - ay, vx = cx - ax, vy = cy - ay, area = ux * vy - uy * vx;
    if (Math.abs(area) < 1e-8) continue;
    const u = ((x - ax) * vy - (y - ay) * vx) / area, v = (ux * (y - ay) - uy * (x - ax)) / area;
    if (u >= -1e-7 && v >= -1e-7 && u + v <= 1 + 1e-7) front = Math.max(front, az + u * (bz - az) + v * (cz - az));
  }
  return front;
}

test('W263 three LODs preserve Beja and Tavira arch openings against their actual frontage', t => {
  for (const [id, role, count, recession] of [['misericordia-de-beja', 'church', 3, 5], ['praca-da-republica-tavira', 'hall', 9, 2.8]]) {
    const [a, b] = plans[id].parts[role].front;
    const bay = (b[0] - a[0]) / count;
    for (let tier = 0; tier < 3; tier++) {
      const model = createLandmark(id, ctx, tier);
      try {
        const parts = partsFor(model);
        for (let i = 0; i < count; i++) {
          const x = a[0] + (i + .5) * bay, h = a[2] + (b[2] - a[2]) * (i + .5) / count + 1.15;
          assert.ok(depthAt(parts, x, h) <= a[1] - recession, `${id} L${tier} opening ${i}`);
          assert.ok(depthAt(parts, x + bay * .43, h) >= a[1] - .15, `${id} L${tier} pier ${i}`);
        }
      } finally { disposeLandmark(model); }
    }
    t.diagnostic(`${id}: ${count} arch openings across ${Math.abs(b[0] - a[0]).toFixed(2)} m`);
  }
});

test('W263 the Elvas belfry and Faro garden front face their public approaches', () => {
  for (const id of ['se-de-elvas', 'arco-da-vila']) for (let tier = 0; tier < 3; tier++) {
    const model = createLandmark(id, ctx, tier);
    try {
      const parts = partsFor(model);
      const points = parts.flatMap(part => part.points);
      if (id === 'se-de-elvas') {
        const bellCenters = parts.filter(part => part.material === 'landmark.dark' &&
          part.points.every(([x, y]) => x < -27 && y > 13.85 && y < 16));
        assert.equal(bellCenters.length, 2);
        const roof = points.filter(([x, y]) => x < -27 && y > 16.8);
        assert.ok(Math.max(...roof.map(p => p[1])) > 20.5);
        assert.ok(Math.max(...roof.map(p => p[2])) - Math.min(...roof.map(p => p[2])) >= 14);
      } else {
        const clock = parts.find(part => part.material === 'landmark.dark');
        assert.ok(clock.points.every(([, , z]) => z < -6.9));
        assert.ok(points.some(([, y, z]) => y >= 14 && z < -4));
      }
    } finally { disposeLandmark(model); }
  }
});

test('W263 each civic model has bounded, decreasing LOD costs and retains its silhouette', t => {
  const ids = [...Object.keys(plans), 'arco-da-vila', 'praca-da-republica-elvas', 'se-de-elvas'];
  for (const id of ids) {
    const row = LANDMARKS.find(record => record.id === id);
    const stats = [], envelope = [];
    const root = createLandmark(id, ctx);
    try {
      assert.equal(root.levels.length, 3);
      for (let tier = 0; tier < 3; tier++) {
        const model = createLandmark(id, ctx, tier);
        try {
          const parts = partsFor(model);
          const points = parts.flatMap(part => part.points);
          stats.push(meshStats(model));
          envelope.push(Math.max(...points.map(point => point[1])));
          assert.ok(points.every(p => p.every(Number.isFinite)));
          assert.ok(new Set(parts.map(p => p.material)).size <= 4);
          assert.ok(stats[tier].triangles < 18_000 && stats[tier].draws <= 28);
        } finally { disposeLandmark(model); }
      }
      assert.ok(stats[0].triangles > stats[1].triangles && stats[1].triangles > stats[2].triangles, id);
      assert.ok(Math.max(...envelope) - Math.min(...envelope) < .75, id + ' silhouette height across tiers');
      if (plans[id]) assert.ok(Math.abs(envelope[0] - row.heightM) < 1.55, id + ' height');
      t.diagnostic(`${id}: ${stats.map(({ triangles, draws }) => `${triangles} tris / ${draws} draws`).join(', ')}`);
    } finally { disposeLandmark(root); }
  }
});

function areaOf(points) {
  return Math.abs(points.reduce((sum, [x, z], i) => {
    const [ex, ez] = points[(i + 1) % points.length];
    return sum + x * ez - z * ex;
  }, 0)) / 2;
}

test('W263 streamed paving keeps bordered area faces and reconciles adjoining tiles on mount and eviction', () => {
  class Group extends adapter.Group {
    events = new Map();
    addEventListener(type, fn) { this.events.set(type, [...(this.events.get(type) ?? []), fn]); }
    removeEventListener(type, fn) { this.events.set(type, (this.events.get(type) ?? []).filter(listener => listener !== fn)); }
    dispatch(event) { for (const listener of this.events.get(event.type) ?? []) listener(event); }
    add(child) { super.add(child); child.dispatch?.({ type: 'added' }); this.dispatch({ type: 'childadded', child }); }
    evict(child) {
      this.children.splice(this.children.indexOf(child), 1);
      child.parent = null;
      child.dispatch?.({ type: 'removed' });
      this.dispatch({ type: 'childremoved', child });
    }
  }
  const THREE = { ...adapter, Group }, scene = new Group(), root = new Group();
  function tile(x, left, right) {
    const node = new Group(), geometry = new THREE.BufferGeometry();
    node.userData = { tileKey: `0/0/${x}/0`, tileLevel: 0 };
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      left, 1, -6, left, 1, -4, right, 1, -4, left, 1, -6, right, 1, -4, right, 1, -6,
    ], 3));
    geometry.setAttribute('aPavingEdges', new THREE.Float32BufferAttribute(new Float32Array(12).fill(1), 2));
    geometry.setAttribute('aPavingPool', new THREE.Float32BufferAttribute(new Float32Array(6).fill(.25), 1));
    const child = new THREE.Mesh(geometry, null);
    child.userData.meshKey = 'gnd.calcada';
    node.add(child);
    return node;
  }
  const anchor = tile(0, 508, 512), neighbour = tile(1, 0, 4);
  root.position.set(511, 1, -5);
  addCivicPaving({ THREE, e: 511 }, root, 'praca-gil-eanes', { rings: [[[-2, -1, 0], [3, -1, 0], [3, 1, 0], [-2, 1, 0]]] });
  const { geometry } = root.children[0];
  const area = () => {
    const p = geometry.attributes.position.array;
    let total = 0;
    for (let i = 0; i < p.length; i += 9) total += areaOf([[p[i], p[i + 2]], [p[i + 3], p[i + 5]], [p[i + 6], p[i + 8]]]);
    return total;
  };
  scene.add(anchor);
  anchor.add(root);
  assert.equal(area(), 6);
  scene.add(neighbour);
  assert.equal(area(), 10);
  assert.ok(geometry.attributes.aPavingPool.array.every(value => value === .25));
  scene.evict(neighbour);
  assert.equal(area(), 6);
  anchor.evict(root);
  assert.ok([...scene.events.values()].every(listeners => listeners.length === 0));
});

test('W263 plaza materials are mipped and their surfaces follow decoded v10 paving facets', t => {
  if (!hasTiles) return t.skip('tiles-v10 absent');
  for (const id of ['praca-gil-eanes', 'praca-da-republica-elvas']) {
    const { square } = (plans[id] ?? WAVE4_SURVEY[id]).parts;
    const [e, n] = frame(id);
    const [ue, un] = frame(id, 1, 0);
    const cos = ue - e, sin = n - un;
    const tile = readTile(0, ...tileOf(0, e, n));
    const foot = sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
    const rings = square.rings.map(ring => ring.map(([x, z]) => [x, z]));
    const paving = buildAreas(tile, { detail: 2, quality: 'high' }).find(mesh => mesh.key === 'gnd.calcada');
    const overlay = clipPavingSurface(rings, [{
      ...paving,
      local(x, y, z) {
        const dx = x + tile.originX - e, dz = z - tile.originY + n;
        return [dx * cos + dz * sin, y - foot, dz * cos - dx * sin];
      },
    }]);
    let area = 0, minLift = Infinity, maxLift = -Infinity;
    for (let i = 0; i < overlay.length; i += 9) {
      const points = [0, 3, 6].map(j => [overlay[i + j], overlay[i + j + 2]]);
      area += areaOf(points);
      const x = (overlay[i] + overlay[i + 3] + overlay[i + 6]) / 3;
      const y = (overlay[i + 1] + overlay[i + 4] + overlay[i + 7]) / 3;
      const z = (overlay[i + 2] + overlay[i + 5] + overlay[i + 8]) / 3;
      const [xE, zN] = frame(id, x, z);
      const h = surfaceHeight(paving, xE - tile.originX, tile.originY - zN);
      assert.ok(Number.isFinite(h));
      minLift = Math.min(minLift, y + foot - h);
      maxLift = Math.max(maxLift, y + foot - h);
    }
    const footprint = areaOf(rings[0]) - rings.slice(1).reduce((sum, ring) => sum + areaOf(ring), 0);
    assert.ok(area / footprint > .96 && area / footprint < 1.03, `${id}: ${area} / ${footprint} m²`);
    assert.ok(maxLift <= .0151 && minLift > -.024);
    const mips = civicPavingMipmaps(id);
    assert.equal(mips.at(-1).data.length, 4);
    assert.ok(mips[0].data.some(value => value < 85));
    assert.ok(mips[0].data.some(value => value > 205));
    assert.ok(mips.length >= 8);
    const native = usesNativeCivicPaving(id, paving.attrs?.aGroundStyle?.array);
    t.diagnostic(`${id}${native ? ' (legacy fallback)' : ''}: ${area.toFixed(1)} / ${footprint.toFixed(1)} m², ${overlay.length / 9} triangles, ` +
      `${(minLift * 100).toFixed(2)} to ${(maxLift * 100).toFixed(2)} cm vs top paving`);
  }
});

test('W263 corrected poses clear v10 ground and surrounding mapped buildings', t => {
  if (!hasTiles) return t.skip('tiles-v10 absent');
  for (const view of views) {
    const { shot, groundM, clearance, targetDistance, landing, origin } = measureView(view);
    assert.ok(shot.h - groundM >= 1.7 && clearance >= 3, shot.name);
    assert.deepEqual([landing.e, landing.n, landing.h], origin, shot.name);
    if (!shot.name.endsWith('air')) assert.ok(targetDistance <= 60, shot.name);
    t.diagnostic(`${shot.name}: ${clearance.toFixed(2)} m from mapped buildings, ${targetDistance.toFixed(2)} m to target`);
  }
});

test('W263 quay walls are exposed on both sides of the Gilão cut with the bridge approaches clear', t => {
  if (!hasTiles) return t.skip('tiles-v10 absent');
  const id = 'jardim-do-coreto-tavira';
  const { quays, groundM, parts } = plans[id];
  const bridge = parts.bridge.rings[0];
  const ends = [bridge[0], bridge.at(-1)];
  const meshes = new Map();
  let total = 0, minClear = Infinity, visible = 0, samples = 0;
  assert.equal(quays.length, 4);
  for (const bank of quays) for (let i = 1; i < bank.length; i++) {
    const [x, z, h] = bank[i - 1], [bx, bz, bh] = bank[i];
    for (const [ex, ez] of ends) minClear = Math.min(minClear, Math.hypot(x - ex, z - ez), Math.hypot(bx - ex, bz - ez));
    total += Math.hypot(bx - x, bz - z);
    const [e, n] = frame(id, (x + bx) / 2, (z + bz) / 2);
    const tile = readTile(0, ...tileOf(0, e, n));
    if (!meshes.has(tile)) meshes.set(tile, buildTerrain(tile, { detail: 2, quality: 'high' }).meshes.find(mesh => mesh.key === 'gnd.terrain'));
    const ground = surfaceHeight(meshes.get(tile), e - tile.originX, tile.originY - n);
    visible += +(groundM + (h + bh) / 2 - ground > .60);
    samples++;
  }
  assert.ok(total > 420 && total < 450);
  assert.ok(minClear >= 3);
  assert.ok(visible / samples > .95);
  t.diagnostic(`${total.toFixed(2)} m, ${visible}/${samples} exposed segments, nearest wall end ${minClear.toFixed(2)} m from a bridge end`);
});
