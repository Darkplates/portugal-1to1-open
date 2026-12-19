import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildRoads } from '../../client/ground/roads.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { createLandmark as national, disposeLandmark as disposeNational } from '../../client/landmarks/models.js';
import { LANDMARKS as nationalRegistry } from '../../client/landmarks/registry.js';
import { build } from '../../client/landmarks/norte/build.js';
import { DAM_SITES, damSection } from '../../client/landmarks/norte/dam-sites.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import plugin from '../../client/landmarks/norte/plugin.js';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { surveyFrame } from '../../client/landmarks/norte/w249-survey.mjs';
import { createCorridorMask } from '../../client/landmarks/norte/w286-corridors.js';
import { W286_PLANS } from '../../client/landmarks/norte/w286-plans.js';
import { aroucaDeckPoint, funicularGrade, funicularUpperEnd } from '../../client/landmarks/norte/w286-structures.js';
import { collectSurvey, surveySites } from '../../client/landmarks/norte/w286-survey.mjs';
import { BF } from '../../shared/enums.js';
import { project, unproject } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { adapter, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { landmarkCameraScene, modelParts, newLandmarkCameras } from './w286-cameras.mjs';
import { highestGround } from './w286-dam-cameras.mjs';
import { cameraLocal } from './w274-cameras.mjs';
import { rasterDamView } from './w274-rays.mjs';
import { damScene, surfaceHeight } from './w274-scene.mjs';

const funicular = 'elevador-do-bom-jesus', bridge = 'ponte-516-arouca', monastery = 'mosteiro-de-arouca';
const ctx = { THREE: adapter, settings: { quality: 'high' } };
const haveTiles = existsSync('data/tiles-v10/manifest.json');
const haveOsm = existsSync('data/features-v4/0/-3_25.ndjson.gz');
const tiles = tileReader();
const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
class IndexAttribute {
  constructor(array, itemSize) { Object.assign(this, { array, itemSize }); }
}

test('new Norte sites reproduce their three exact OSM controls and axes', {
  skip: !(haveTiles && haveOsm) && 'v10 tiles or features-v4 are unavailable',
}, async () => {
  const generated = collectSurvey();
  assert.deepEqual(generated, W286_PLANS);
  const controls = await collectSurveyControls(surveySites, 'data/features-v4');
  for (const { site: { id }, centre, control } of controls) {
    const plan = W286_PLANS[id];
    const [e, n] = project(0, plan.lon, plan.lat);
    assert.ok(Math.hypot(e - centre[0], n - centre[1]) < .02, String(control));
  }
  const rail = W286_PLANS[funicular], deck = W286_PLANS[bridge], house = W286_PLANS[monastery];
  for (const [a, b] of [
    ...rail.tracks.map(track => [track[0], track.at(-1)]),
    deck.ends.map(([x, , z]) => [x, z]),
    [house.body.rings[0][9], house.body.rings[0][8]],
  ]) assert.ok(Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) < 2 * Math.PI / 180);
  assert.ok(Math.abs(deck.ends[1][0] - deck.ends[0][0] - 516) < 1);
});

for (const id of [funicular, bridge, monastery]) {
  test(`${id} builds three tiers within the Norte envelope`, t => {
    const site = W286_PLANS[id];
    const counts = [0, 1, 2].map(tier => {
      const root = createLandmark(id, { ...ctx, groundZ: site.groundM }, tier);
      try {
        const stats = meshStats(root), bounds = bounds3(partsFor(root));
        assert.ok(Object.values(bounds).every(Number.isFinite));
        const height = id === funicular ? funicularGrade(site, funicularUpperEnd(site) - 3.55) + 2.2 : site.heightM;
        assert.ok(Math.abs(bounds.top - height) < 1.0);
        assert.ok(stats.draws <= 16);
        return stats;
      } finally { disposeLandmark(root); }
    });
    t.diagnostic(JSON.stringify(counts));
    assert.ok(counts[0].triangles <= (id === bridge ? 8_000 : 20_000));
    assert.ok(counts[1].triangles < counts[0].triangles * .72);
    assert.ok(counts[2].triangles < counts[1].triangles * .75);
  });
}

test('the funicular has two separated end cars, a widened bypass and no national mesh intersection', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, () => {
  const site = W286_PLANS[funicular];
  const { local } = surveyFrame(site);
  for (let tier = 0; tier < 3; tier++) {
    const p = modelParts(funicular, tier), all = bounds3(p);
    const trim = p.filter(v => v.material.endsWith('.carRed'));
    const [first, last] = [trim.filter(v => v.points[0][0] < 0), trim.filter(v => v.points[0][0] > 0)].map(bounds3);
    assert.ok(first.minX < -87 && first.maxX < -80);
    assert.ok(last.minX > 148 && last.maxX <= funicularUpperEnd(site));
    assert.ok(p.some(v => v.material.endsWith('.carCream')));
    const station = (site.railbed[0][0] + site.railbed.at(-1)[0]) / 2;
    const path = p.filter(v => v.material.endsWith('.iron')).flatMap(v => v.points)
      .filter(([x, y]) => Math.abs(x - station) < 5 && Math.abs(y - funicularGrade(site, x)) < .07);
    const offsets = path.map(p => p[2]);
    assert.ok(Math.min(...offsets) < -.93 && Math.max(...offsets) > 4.23, 'both bypass lanes widen');
    for (const id of ['bom-jesus-do-monte', 'basilica-do-bom-jesus']) {
      const record = nationalRegistry.find(item => item.id === id);
      const xy = project(0, record.lon, record.lat), [x, z] = local(...xy);
      const groundZ = tiles.ground(...xy);
      const object = national(id, { ...ctx, groundZ });
      try {
        object.position.set(x, groundZ - site.groundM, z);
        object.rotation.y = (site.rotationDeg - record.rotationDeg) * Math.PI / 180;
        const other = bounds3(partsFor(object, false));
        assert.ok(other.minY - all.maxY > 8 || other.minX - all.maxX > 40,
          `${id} overlaps the funicular envelope`);
      } finally { disposeNational(object); }
    }
  }
});

test('the upper funicular station stays within 3 m of v10 ground and the tracks stop before the plaza', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, t => {
  const site = W286_PLANS[funicular], { world } = surveyFrame(site), end = funicularUpperEnd(site);
  const stationZ = site.tracks.reduce((sum, track) => sum + track.at(-1)[1] / 2, 0);
  const rise = ([x, y, z]) => y + site.groundM - tiles.ground(...world(x, z));
  for (const tier of [0, 1, 2]) {
    const parts = modelParts(funicular, tier);
    const approach = parts.flatMap(part => part.points).filter(([x, , z]) => Math.hypot(x - end, z - stationZ) < 20);
    assert.ok(approach.length > 40);
    const maxRise = Math.max(...approach.map(rise));
    assert.ok(maxRise <= 3, `tier ${tier}: ${maxRise.toFixed(2)} m above v10 terrain`);
    assert.ok(approach.every(([x]) => x < site.railbed.at(-1)[0] - 3.9));
    assert.ok(funicularGrade(site, end) - funicularGrade(site, end - 20) > 4);
    const positions = Float32Array.from(parts.flatMap(part => part.triangles).flat(2));
    const indices = Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
    for (let x = end - 19; x <= end + .5; x++) for (let z = -3; z <= 7; z++) {
      if (Math.hypot(x - end, z - stationZ) > 20) continue;
      assert.ok(rise([x, surfaceHeight({ positions, indices }, x, z), z]) <= 3, `tier ${tier}: surface at ${x}, ${z}`);
    }
    t.diagnostic(`tier ${tier}: ${maxRise.toFixed(3)} m max above local ground`);
  }
});

test('the bridge has two inverted-A pylons, the sagged deck and separated anchors', () => {
  const site = W286_PLANS[bridge];
  const [a, b] = [aroucaDeckPoint(site, 0), aroucaDeckPoint(site, 1)];
  assert.ok(Math.abs((a[1] + b[1]) / 2 - aroucaDeckPoint(site, .5)[1] - 23.4) < 1e-8);
  for (const tier of [0, 1, 2]) {
    const parts = modelParts(bridge, tier);
    const concrete = parts.filter(p => p.material.endsWith('.concrete'));
    for (const [x, y] of site.ends) {
      const frame = bounds3(concrete.filter(p => p.points.every(q => Math.abs(q[0] - x) < 3)));
      assert.ok(Math.abs(frame.top - y - 35.5) < .07);
      assert.ok(frame.maxY - frame.minY > 35);
      assert.equal(concrete.filter(p => p.points.every(q => Math.abs(Math.abs(q[0] - x) - 28) < 3)).length, 2);
    }
    const mid = aroucaDeckPoint(site, .5)[1];
    const floor = parts.flatMap(part => part.points)
      .filter(([x, y, z]) => Math.abs(x) < 17 && Math.abs(z) <= .63 && Math.abs(y - mid) < .43);
    assert.ok(floor.length > 10, 'deck grate in the sagged span');
  }
});

class BoundedGeometry extends adapter.BufferGeometry {
  computeBoundingBox() {
    const { array, count } = this.attributes.position;
    const bounds = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count * 3; i++) {
      const axis = i % 3;
      bounds[axis] = Math.min(bounds[axis], array[i]);
      bounds[axis + 3] = Math.max(bounds[axis + 3], array[i]);
    }
    this.boundingBox = { min: new adapter.Vector3(...bounds.slice(0, 3)), max: new adapter.Vector3(...bounds.slice(3)) };
  }

  computeBoundingSphere() {
    const { min, max } = this.boundingBox;
    const centre = [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2];
    const { array } = this.attributes.position;
    let radius = 0;
    for (let i = 0; i < array.length; i += 3) {
      radius = Math.max(radius, Math.hypot(array[i] - centre[0], array[i + 1] - centre[1], array[i + 2] - centre[2]));
    }
    this.boundingSphere = { centre, radius };
  }
}

test('Arouca deck geometry and culling bounds contain both surveyed anchors in every tier', () => {
  const site = W286_PLANS[bridge], THREE = { ...adapter, BufferGeometry: BoundedGeometry };
  for (const tier of [0, 1, 2]) {
    const root = createLandmark(bridge, { ...ctx, THREE, groundZ: site.groundM - 37 }, tier);
    try {
      const parts = partsFor(root);
      for (const mesh of root.children.filter(child => child.name?.startsWith('Arouca 516 '))) {
        const { boundingBox: box, boundingSphere: sphere } = mesh.geometry;
        assert.ok(box.min.x <= site.ends[0][0] + .00005 && box.max.x >= site.ends[1][0] - .00005, mesh.name);
        assert.ok(sphere.radius >= 257 && sphere.radius < 270, mesh.name);
        for (const t of [0, 1]) {
          const point = mesh.name === 'Arouca 516 rigging' ? site.ends[t].map((v, i) => i === 1 ? v + 35.5 : v)
            : aroucaDeckPoint(site, t);
          assert.ok(point.every((v, i) => v >= box.min[['x', 'y', 'z'][i]] - .00005 && v <= box.max[['x', 'y', 'z'][i]] + .00005));
        }
      }
      const floor = parts.find(part => part.name === 'Arouca 516 grating');
      for (const t of [0, 1]) {
        const [x, y, z] = aroucaDeckPoint(site, t);
        assert.ok(floor.points.some(([px, py, pz]) => Math.abs(px - x) < .001 && Math.abs(py - y - 37) < .001 && Math.abs(pz - z) < .51));
      }
    } finally { disposeLandmark(root); }
  }
});

function bridgeAt(camera) {
  const site = W286_PLANS[bridge], [e, n] = project(0, site.lon, site.lat);
  const [originX, originY] = project(0, camera.lon, camera.lat);
  const eye = new adapter.Object3D();
  eye.position.set(0, camera.h, 0);
  eye.updateMatrixWorld(true);
  const groundZ = tiles.ground(e, n);
  const root = createLandmark(bridge, { ...ctx, origin: { e: originX, n: originY }, e, n, groundZ, camera: eye });
  root.position.set(e - originX, groundZ, originY - n);
  root.rotation.y = -site.rotationDeg * Math.PI / 180;
  root.updateMatrixWorld(true);
  root.update(eye);
  try {
    const meshes = partsFor(root).map(({ name, material, triangles }) => ({
      name, positions: Float32Array.from(triangles.flat(2)), originX, originY,
      kind: name === 'Arouca 516 deck' || name === 'Arouca 516 grating' ? 3 : name === 'Arouca 516 rigging' ? 4 : 5,
      doubleSide: material.endsWith('.bridgeGrate'),
    }));
    return { meshes, tier: root.getCurrentLevel() };
  } finally { disposeLandmark(root); }
}

test('Arouca deck fills the exact on-deck view and reads from the boardwalk, aerial and 1 km', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, t => {
  const site = W286_PLANS[bridge], { world } = surveyFrame(site), [e, n] = world(0, 0);
  const samples = read('./w286-cameras.json').filter(camera => camera.name.startsWith(bridge));
  const [fromE, fromN] = world(0, -1000), [lon, lat] = unproject(0, fromE, fromN);
  const deckHeight = site.groundM + aroucaDeckPoint(site, .5)[1];
  const h = tiles.ground(fromE, fromN) + 75;
  const distant = { name: bridge + '-1km', lon, lat, h,
    yaw: Math.atan2(fromE - e, n - fromN), pitch: Math.atan2(deckHeight - h, 1000) };
  const closeCells = [[-8, 280], [-8, 281], [-7, 280], [-7, 281], [-6, 280], [-6, 281]]
    .map(([x, y]) => tiles.tile(x * 512 + 256, y * 512 + 256));
  const distantCells = Array.from({ length: 9 }, (_, i) => tiles.tile(...world(0, -125 * i)));
  const terrain = [...new Set([...closeCells, ...distantCells])].flatMap(tile => {
    return buildTerrain(tile, { detail: 1 }).meshes.filter(mesh => mesh.key === 'gnd.terrain')
      .map(mesh => ({ ...mesh, originX: tile.originX, originY: tile.originY, kind: 1 }));
  });
  const count = (hits, kind) => hits.reduce((n, hit) => n + (hit === kind ? 1 : 0), 0);
  for (const [camera, minPixels, expectedTier] of [
    [samples.find(p => p.name.endsWith('-paiva-boardwalk')), 400, 2],
    [samples.find(p => p.name.endsWith('-aerial')), 500, 1],
    [samples.find(p => p.name.endsWith('-on-deck')), 5_000, 0],
    [distant, 320, 2],
  ]) {
    const { meshes, tier } = bridgeAt(camera);
    assert.equal(tier, expectedTier, camera.name);
    const far = camera === distant, width = 1280, height = 720;
    const { hits } = rasterDamView(camera, [...terrain, ...meshes], width, height);
    const deck = count(hits, 3), cables = count(hits, 4), towers = count(hits, 5);
    t.diagnostic(`${camera.name}: tier ${tier}, ${deck} deck, ${cables} rigging, ${towers} concrete pixels`);
    assert.ok(deck >= minPixels, `${camera.name}: ${deck} deck pixels`);
    if (expectedTier) assert.ok(cables >= 70 && towers >= 40, camera.name);
    if (far) {
      const mountVisible = tileLeaves(selectTiles(0, fromE, fromN, 'high')).some(tile => tile.key === '0/0/-7/281');
      assert.ok(mountVisible, 'the high quality tile tree keeps the bridge mounted at 1 km');
      const deckOnly = rasterDamView(camera, meshes.filter(mesh => mesh.kind === 3), width * 2, height * 2).hits;
      let centralBand = 0;
      for (let y = 0; y < height * 2; y++) for (let x = width - 40; x < width + 40; x++) {
        centralBand += deckOnly[y * width * 2 + x] === 3 ? 1 : 0;
      }
      t.diagnostic(`1 km: ${(centralBand / 160).toFixed(2)} px average central deck thickness at 720p`);
      assert.ok(centralBand / 160 >= 1.5, 'the far deck projects at least 1.5 px thick at 720p');
    }
  }
});

test('Arouca deck trays share their full end sections and follow the surveyed slope in all tiers', t => {
  const site = W286_PLANS[bridge], [start, end] = site.ends;
  const expectedYaw = Math.atan2(end[2] - start[2], end[0] - start[0]);
  const yawTolerance = .00002;
  for (const [tier, count] of [127, 64, 32].entries()) {
    const root = createLandmark(bridge, { ...ctx, groundZ: site.groundM }, tier);
    try {
      const { geometry } = root.children.find(child => child.name === 'Arouca 516 deck');
      const positions = geometry.attributes.position.array, indices = geometry.index.array;
      const vertex = i => positions.subarray(3 * i, 3 * i + 3);
      const section = (i, j) => vertex(indices[i * 6 + j]);
      const horizontal = (a, b) => Math.hypot(b[0] - a[0], b[2] - a[2]);
      const centre = (a, b) => a.map((v, axis) => (v + b[axis]) / 2);
      const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      let before, maxGap = 0, minPitch = Infinity, maxPitch = -Infinity, transitions = 0;
      for (let i = 0; i < count; i++) {
        const leftStart = section(i, 0), rightStart = section(count + i, 1);
        const leftEnd = section(i, 5), rightEnd = section(count + i, 2);
        const front = centre(leftStart, rightStart), back = centre(leftEnd, rightEnd);
        const a = aroucaDeckPoint(site, i / count), b = aroucaDeckPoint(site, (i + 1) / count);
        assert.ok(gap(a, front) < .00004 && gap(b, back) < .00004, 'tray bounds track the survey station');
        for (const [l, r] of [[leftStart, rightStart], [leftEnd, rightEnd]]) {
          assert.ok(Math.abs(horizontal(l, r) - 1.2) < .00005);
          assert.ok(Math.abs(l[1] - r[1]) < .00002, 'section is level across the deck');
          assert.ok(Math.abs(Math.atan2(r[0] - l[0], r[2] - l[2]) + expectedYaw) < yawTolerance,
            'joint is square across the bridge axis');
        }
        const pitch = Math.atan2(back[1] - front[1], horizontal(front, back));
        assert.ok(Math.abs(pitch - Math.atan2(b[1] - a[1], horizontal(a, b))) < .00002);
        assert.ok(Math.abs(Math.atan2(back[2] - front[2], back[0] - front[0]) - expectedYaw) < yawTolerance);
        if (before) {
          maxGap = Math.max(maxGap, gap(leftStart, before.left), gap(rightStart, before.right));
          assert.equal(indices[i * 6], indices[(i - 1) * 6 + 5], 'left joint uses the same vertex');
          assert.equal(indices[(count + i) * 6 + 1], indices[(count + i - 1) * 6 + 2], 'right joint uses the same vertex');
          if (before.pitch < 0 && pitch >= 0) transitions++;
        }
        minPitch = Math.min(minPitch, pitch);
        maxPitch = Math.max(maxPitch, pitch);
        before = { left: leftEnd, right: rightEnd, pitch };
      }
      assert.ok(maxGap < .02);
      assert.ok(minPitch < 0 && maxPitch > 0 && transitions === 1);
      t.diagnostic(`tier ${tier}: ${count} trays, ${(maxGap * 1000).toFixed(3)} mm max seam, ` +
        `pitch ${(minPitch * 180 / Math.PI).toFixed(2)}° to ${(maxPitch * 180 / Math.PI).toFixed(2)}°`);
    } finally { disposeLandmark(root); }
  }
});

test('the monastery encloses three courts and has one bell tower above the Baroque nave', () => {
  const site = W286_PLANS[monastery];
  for (const tier of [0, 1, 2]) {
    const parts = modelParts(monastery, tier);
    const top = parts.flatMap(part => part.points).filter(p => p[1] > 21);
    assert.ok(top.length && top.every(([x, , z]) => x > 60 && x < 72 && z > -41 && z < -28));
    const roof = parts.filter(p => p.material.endsWith('.tile')).flatMap(p => p.triangles ?? []);
    assert.ok(roof.length > 80);
    for (const ring of site.body.rings.slice(1)) {
      const [x, z] = [0, 1].map(axis => ring.reduce((sum, p) => sum + p[axis], 0) / ring.length);
      const positions = Float32Array.from(roof.flat(2));
      assert.equal(surfaceHeight({ positions, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) }, x, z),
        -Infinity, 'the court remains open to the sky');
    }
  }
});

test('the funicular removes railway shoulders and its own platform while preserving adjacent kerbs', () => {
  const mask = createCorridorMask([{ suspended:false, pts:[0,0,10,0], z:[20,20], half:1.07 }]);
  const positions=[], indices=[], styles=[];
  for (const [offset,style] of [[2.3,26],[4.4,33],[2.3,0],[4.4,26],[4.4,34],[4.6,33]]) {
    for (const x of [3,4,5]) {
      positions.push(x,20,-offset + (x===4 ? .04 : 0));
      indices.push(indices.length);
      styles.push(style);
    }
  }
  const input = Uint32Array.from(indices);
  assert.deepEqual(mask('gnd.kerb',positions,input,undefined,styles),input.slice(6));
  assert.equal(mask('gnd.kerb',positions,input),input);
  assert.equal(mask('gnd.dirt',positions,input,undefined,styles),input);
});

test('rail shoulders follow gauge and leave adjacent ordinary kerbs intact in the complete Bom Jesus tile', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, () => {
  const tile = tiles.tile(-41 * 512 + 1, 409 * 512 + 1);
  const mask = createCorridorMask(build(tile).data.corridors);
  const {key, positions, indices, attrs} = buildRoads(tile, {detail:1, quality:'high'}).find(m=>m.key==='gnd.kerb');
  const styles = attrs.aGroundStyle.array;
  const kept = mask(key,positions,indices,undefined,styles);
  const plain = mask(key,positions,indices);
  const shoulder = i=>styles[i]>=26 && styles[i]<=28;
  assert.ok(plain.some(shoulder));
  assert.ok(!kept.some(shoulder));
  assert.ok(kept.length>0);
  assert.deepEqual(kept,plain.filter(i=>!shoulder(i)));
  const p = [1,20,-2.62, 2,20,-2.65, 2,20,-2.6], tri = Uint32Array.of(0,1,2);
  const run = half=>createCorridorMask([{suspended:false,pts:[0,0,10,0],z:[20,20],half}])
    (key,p,tri,undefined,[26,26,26]);
  assert.equal(run(1.07),tri);
  assert.equal(run(1.47).length,0);
});

test('the live Norte index hook masks all generic bridge and funicular triangles and restores their buffers', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, () => {
  const ids = new Set([funicular, bridge].flatMap(id => W286_PLANS[id].lineIds));
  const keys = [[-41,409], [-40,409], [-8,280], [-7,280], [-7,281]];
  for (const [x, y] of keys) {
    const decoded = tiles.tile(x * 512 + 1, y * 512 + 1);
    const tile = { ...decoded, roads: decoded.roads.filter(road => ids.has(road.id)) };
    const result = build(tile).data;
    assert.ok(result?.corridors.length);
    const key = `0/0/${x}/${y}`;
    const source = buildRoads(tile, { detail: 1, quality: 'high' });
    const unrelated = { ...source[0], key: 'gnd.terrain' };
    const children = [...source, unrelated].map(({ key, positions, indices, attrs }) => {
      const geometry = {
        getAttribute: name => name === 'position' ? new IndexAttribute(positions, 3) : attrs?.[name],
        index: new IndexAttribute(indices, 1),
        setIndex(value) { this.index = value; },
      };
      return { geometry, userData: { meshKey: key } };
    });
    plugin.init({ THREE: { ...adapter, BufferAttribute: IndexAttribute }, services: {} });
    try {
      const payload = { ...tile, plugins: { 'landmarks-norte': result } };
      plugin.onTileAdded(key, { children }, payload);
      for (const child of children.slice(0, -1)) assert.equal(child.geometry.index.array.length, 0, key);
      assert.equal(children.at(-1).geometry.index.array, unrelated.indices);
      plugin.onTileRemoved(key);
      children.forEach(({ geometry }, i) => assert.equal(geometry.index.array, (source[i] ?? unrelated).indices));
    } finally { plugin.dispose(); }
  }
});

test('the two new replacement claims survive the v10 codec and suppress the old extrusions', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, () => {
  for (const [id, part] of [[funicular, W286_PLANS[funicular].station], [monastery, W286_PLANS[monastery].body]]) {
    const [e, n] = project(0, W286_PLANS[id].lon, W286_PLANS[id].lat);
    const tile = tiles.tile(e, n);
    const row = tile.buildings.find(b => b.id === part.id);
    assert.ok(row, id);
    assert.ok(LANDMARKS.find(record => record.id === id).buildingIds.includes(row.id));
    // The published tile may already carry the claim; rebuild the generic row from it.
    const generic = { ...row, flags: row.flags & ~BF.LANDMARK, landmark: undefined };
    const before = { ...tile, buildings: [generic] };
    const replacement = { ...generic, flags: generic.flags | BF.LANDMARK, landmark: id };
    const after = decodeTile(encodeTile({ ...before, buildings: [replacement] }));
    const opts = { detail: 1, infillPlan: [] };
    assert.ok(buildBuildings(before, opts).length > 0);
    assert.deepEqual(buildBuildings(after, opts), []);
  }
});

test('downstream cameras keep a five-metre margin within 25 m and both new river views see the structures', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, async t => {
  for (const camera of read('./w274-cameras.json').filter(p => p.name.endsWith('-downstream'))) {
    const site = DAM_SITES[camera.name.slice(0, -'-downstream'.length)];
    const scene = damScene(site);
    const p = project(0, camera.lon, camera.lat);
    const { terrain, solid } = await scene.clearance(...p, 25);
    assert.ok(camera.h - solid >= 5, camera.name);
    if (camera.eye) {
      const expected = Math.max(tiles.ground(...p) + camera.eye, highestGround(...p, camera.clear) + camera.clearMargin);
      assert.ok(Math.abs(camera.h - expected) < .013, camera.name);
    }
    if (!/carrapatelo|valeira/.test(site.id)) continue;
    const [x, , z] = cameraLocal(site, camera);
    const f = damSection(site, site.gates.reduce((a, b) => a + b) / site.gates.length);
    const run = (x - f.x) * f.nx + (z - f.z) * f.nz;
    assert.ok(run >= 250 && run <= 400 && Math.abs(terrain - site.tail) < .1 && solid - terrain < 1);
    const { after, background, dam } = await scene.camerasTerrain(camera);
    const [width, height] = [320, 180];
    const frame = rasterDamView(camera, [...after, ...background, dam], width, height);
    let subject = 0, all = 0;
    // Measure both the full screenshot and the horizontal band centred on the
    // gates' target level. The latter is the structural inspection window.
    const halfWindow = 18;
    for (const [i, kind] of frame.hits.entries()) {
      if (kind !== 3) continue;
      all++;
      if (Math.abs(Math.floor(i / width) + .5 - height / 2) <= halfWindow) subject++;
    }
    assert.ok(subject / (2 * halfWindow * width) >= .15, camera.name);
    t.diagnostic(`${camera.name}: ${run.toFixed(2)} m, ${(camera.h - solid).toFixed(2)} m clearance, ` +
      `${subject} structural-window rays and ${all}/${width * height} full-frame dam rays`);
  }
});

test('all seven new landmark cameras clear v10 terrain and the structures at the requested height', {
  skip: !haveTiles && 'v10 tiles are unavailable',
}, async t => {
  const cameras = read('./w286-cameras.json');
  assert.deepEqual(cameras, newLandmarkCameras());
  validateCameras(cameras, { complete: true });
  for (const camera of cameras) {
    const id = Object.keys(W286_PLANS).find(key => camera.name.startsWith(key + '-'));
    const site = W286_PLANS[id], p = project(0, camera.lon, camera.lat);
    const { terrain, solid } = await landmarkCameraScene(id).clearance(...p, .24);
    if (camera.name.endsWith('-on-deck')) {
      const [x, z] = surveyFrame(site).local(...p);
      const deck = aroucaDeckPoint(site, .48);
      assert.ok(Math.hypot(deck[0] - x, deck[2] - z) < .005);
      assert.ok(Math.abs(camera.h - (site.groundM + deck[1] + 1.7)) < .002);
      const triangles = Float32Array.from(modelParts(id, 0).flatMap(part => part.triangles).flat(2));
      const indices = Uint32Array.from({ length: triangles.length / 3 }, (_, i) => i);
      const top = surfaceHeight({ positions: triangles, indices }, x, z);
      assert.ok(Math.abs(camera.h - (top + site.groundM) - 1.7) < .02 && camera.h - terrain > 130);
    } else {
      assert.ok(camera.h > solid + .15, camera.name);
      if (camera.name.endsWith('-eye')) assert.ok(Math.abs(camera.h - terrain - 1.7) < .04, camera.name);
    }
    t.diagnostic(`${camera.name}: ${camera.h.toFixed(2)} m ASL, ${(camera.h - terrain).toFixed(2)} m above terrain`);
  }
});
