import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildTerrain, terrainFacetSampler } from '../../client/ground/terrain.js';
import { alcantaraBays } from '../../client/landmarks/alcantara-aqueduct.js';
import { bearingDifference, lineCentre, longAxis } from '../../client/landmarks/audit/geometry.mjs';
import * as centro from '../../client/landmarks/centro/index.js';
import { ROSARY_THRESHOLD } from '../../client/landmarks/fatima-sanctuary.js';
import { createLandmark, disposeLandmark, prepareLandmarkLevels } from '../../client/landmarks/models.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { aqueductAxis, aqueductSupports, fatimaPlan } from '../../client/landmarks/w231-plans.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { adapter, meshStats, measurePlan, partsFor } from './elevations.mjs';
import { regionalModels } from './w231-evidence.mjs';
import { aqueduct, belem, fatima, frame, readSurvey, surveySource, terrainReader, wayNodes } from './w231-survey.mjs';

const fixtures = ['data/features-v4/0/-12_-14.ndjson.gz', 'data/features-v4/0/-6_-1.ndjson.gz',
  'data/tiles-v10/0/0', 'data/terrain-v7/0'];
const skip = fixtures.some(path => !existsSync(path)) && 'The W231 national survey fixtures are absent';
let data;
const survey = () => data ??= readSurvey();
const model = (id, THREE = adapter, groundZ) => createLandmark(id, { THREE, groundZ, settings: { quality: 'high' } });
const planRings = feature => feature.rings.map(ring => ring.map(([x, z]) => [x, -z]));

function assertPlan(parts, reference, iou) {
  const rings = planRings(reference);
  const score = measurePlan(parts, rings);
  assert.ok(score.centroidErrorM < 3, JSON.stringify(score));
  assert.ok(score.iou >= iou, JSON.stringify(score));
  const main = longAxis(rings[0]);
  const built = longAxis(parts.flatMap(part => part.points.map(([x, , z]) => [x, -z])));
  assert.ok(Math.abs(bearingDifference(main.bearing, built.bearing)) < 2);
  return score;
}

test('W231 survey data reproduces the local OSM and terrain controls', { skip }, async () => {
  const url = new URL('../../client/landmarks/w231-plans.js', import.meta.url);
  assert.equal(await readFile(url, 'utf8'), await surveySource());
});

test('Belém geometry preserves the waterline, open lightwell, seven river bays and the two turret tiers',
  { skip }, async t => {
    const root = model(belem);
    try {
      const { belemPlan } = await survey();
      const parts = partsFor(root);
      const plinth = parts.filter(part => part.name === 'Tidal masonry plinth');
      const score = assertPlan(plinth, belemPlan.lower, .98);
      const bastion = assertPlan(parts.filter(part => part.name === 'Bastion'), belemPlan.bastion, .98);
      const lightwell = belemPlan.lightwell.rings[1].map(([x, z]) => [x, -z]);
      const aboveCasemate = parts.filter(part => part.points.every(([, y]) => y >= 7.30));
      assert.ok(measurePlan(aboveCasemate, [lightwell], { open: true }).openFraction > .94);
      assert.equal(LANDMARKS.find(record => record.id === belem).heightRef, 'sea');
      const y = plinth.flatMap(part => part.points.map(point => point[1]));
      assert.ok(Math.min(...y) < 0 && Math.max(...y) > 1.5);
      const domes = parts.find(part => part.name === 'Ribbed sentry cupolas');
      assert.equal(domes.triangles.length, 10 * 24 * 5 * 2);
      assert.ok(parts.some(part => part.name === 'Royal armillary spheres'));
      const loggia = parts.filter(part => part.material !== 'landmark.dark' &&
        part.points.every(([, y, z]) => y >= 13.2 && y < 16.3 && z > -7.19));
      const pierX = i => -.38 + (i - 3.5) * 1.67;
      const solid = (x, y) => loggia.some(part => part.triangles?.some(triangle =>
        pointInPolygon([triangle.map(([x, y]) => [x, y])], x, y)));
      for (let i = 0; i < 7; i++) {
        assert.ok(!solid(pierX(i) + .835, 14.64), `Opening ${i + 1}`);
        assert.ok(solid(pierX(i), 14.64), `Pier ${i + 1}`);
      }
      assert.ok(parts.some(part => part.points.every(([x, y, z]) =>
        x > -7.55 && x < -5.36 && y > 21.8 && y < 23 && z < -21.15 && z > -21.85)),
      'North-west rhinoceros corbel');
      t.diagnostic(`Plinth IoU ${score.iou.toFixed(5)}, centroid ${score.centroidErrorM.toFixed(3)} m; bastion IoU ${bastion.iou.toFixed(5)}`);
    } finally {
      disposeLandmark(root);
    }
  });

test('Fátima resolves the basilica, both curved wings and the two regional landmarks by exact OSM IDs', { skip }, async t => {
  const root = model(fatima);
  let campus;
  try {
    const { fatimaPlan: surveyed } = await survey();
    const parts = partsFor(root);
    const names = ['Rosary bell tower footprint', 'nave', 'choir', 'apse', 'rearNorth', 'rearSouth',
      'chapelNorth', 'chapelSouth', 'frontNorth', 'frontSouth'];
    const scores = [assertPlan(parts.filter(part => names.includes(part.name)), surveyed.basilica, .96)];
    for (const [prefix, site] of [['North', 'left'], ['South', 'right']]) {
      scores.push(assertPlan(parts.filter(part => part.name === prefix + ' colonnade curved entablature'),
        surveyed[site + 'Gallery'], .98));
    }
    const highest = parts.flatMap(part => part.points).reduce((a, b) => a[1] > b[1] ? a : b);
    assert.ok(Math.abs(highest[1] - ROSARY_THRESHOLD - 65) < .02);
    assert.ok(Math.hypot(highest[0] + .30, highest[2] - 29.8) < .7);
    const bronze = parts.filter(part => part.material === 'landmark.gold' && part.points.every(([, y]) => y > 56));
    assert.equal(bronze.length, 27);
    assert.ok(parts.some(part => part.material === 'landmark.glass' && part.points.every(([, y]) => y > 61)));
    const index = indexLandmarkRegistries([LANDMARKS, centro.LANDMARKS]);
    for (const feature of Object.values(surveyed).filter(f => f.t === 'b')) {
      const actual = matchLandmark(index, 0, feature);
      const expected = [159968550, 1258380904].includes(feature.id) ? 'capelinha-das-aparicoes'
        : feature.id === 159968551 ? 'basilica-da-santissima-trindade' : fatima;
      assert.equal(actual, expected, String(feature.id));
    }
    assert.equal(index.explicit.get('0/-13774232'), fatima);
    assert.equal(index.explicit.get('0/358718757'), undefined, 'Outdoor altar stays in its own tile representation');
    campus = await regionalModels();
    const canopy = partsFor(campus.children[0]), trinity = partsFor(campus.children[1]);
    // The concrete floor and chapel details now share a material batch.
    // Select the surveyed base by face, independent of how meshes are merged.
    const below = ([, y]) => y < -12.8;
    const base = canopy.flatMap(part => {
      if (part.points.every(below)) return [part];
      const triangles = part.triangles?.filter(face => face.every(below));
      return triangles?.length ? [{ points: triangles.flat(), triangles }] : [];
    });
    assertPlan(base, surveyed.canopy, .90);
    const roof = parts.filter(part => part.name === 'Trinity circular roof');
    const roundMass = measurePlan(roof, planRings(surveyed.trinity));
    assert.ok(roundMass.iou > .98 && roundMass.centroidErrorM < 3, JSON.stringify(roundMass));
    assert.ok(measurePlan([...trinity, ...roof], planRings(surveyed.trinity)).iou > .95);
    t.diagnostic(scores.map(s => `IoU ${s.iou.toFixed(4)}; centroid ${s.centroidErrorM.toFixed(3)} m`).join(' | '));
  } finally {
    disposeLandmark(root);
    for (const child of campus?.children ?? []) disposeLandmark(child);
  }
});

function withEvents(node) {
  const events = new Map();
  node.addEventListener = (name, callback) => {
    if (!events.has(name)) events.set(name, new Set());
    events.get(name).add(callback);
  };
  node.removeEventListener = (name, callback) => events.get(name)?.delete(callback);
  node.emit = (name, event = {}) => {
    for (const callback of [...events.get(name) ?? []]) callback(event);
  };
  return node;
}

async function pavingTiles() {
  const { global } = frame(fatima);
  const points = fatimaPlan.recinto[0].map(point => global(...point));
  const x = points.map(p => p[0]), y = points.map(p => p[1]);
  const a = tileOf(0, Math.min(...x), Math.min(...y)), b = tileOf(0, Math.max(...x), Math.max(...y));
  const tiles = [];
  for (let i = a[0]; i <= b[0]; i++) for (let j = a[1]; j <= b[1]; j++) {
    const key = `0/0/${i}/${j}`;
    const decoded = decodeTile(gunzipSync(await readFile(`data/tiles-v10/${key}.bin.gz`)));
    const [ground] = buildTerrain(decoded, { level: 0, detail: 1, quality: 'high' }).meshes;
    const node = withEvents(new adapter.Group());
    node.userData = { tileKey: key, tileLevel: 0 };
    const geometry = new adapter.BufferGeometry();
    geometry.setAttribute('position', new adapter.Float32BufferAttribute(ground.positions, 3));
    geometry.setIndex(ground.indices);
    const mesh = new adapter.Mesh(geometry);
    mesh.userData.meshKey = ground.key;
    node.add(mesh);
    tiles.push({ decoded, node, sample: terrainFacetSampler(decoded) });
  }
  return tiles;
}

test('the Recinto pavement follows mounted L0 facets and retains the mapped centre island across tile arrivals',
  { skip }, async t => {
    const tiles = await pavingTiles();
    const localFrame = frame(fatima), en = localFrame.global(0, 0), h = await terrainReader()(...en);
    const anchorKey = `0/0/${tileOf(0, ...en).join('/')}`;
    const anchor = tiles.find(tile => tile.node.userData.tileKey === anchorKey);
    const record = LANDMARKS.find(entry => entry.id === fatima);
    const THREE = { ...adapter, LOD: class extends adapter.LOD { constructor() { super(); withEvents(this); } } };
    const root = model(fatima, THREE, h);
    try {
      const scene = withEvents(new adapter.Group());
      const mesh = root.children.at(-1).children[0];
      assert.equal(mesh.geometry.attributes.position.count, 0);
      root.position.set(en[0] - anchor.decoded.originX, h, anchor.decoded.originY - en[1]);
      root.rotation.y = -record.rotationDeg * Math.PI / 180;
      anchor.node.add(root);
      root.emit('added');
      const initial = mesh.geometry.attributes.position.count;
      scene.add(anchor.node);
      anchor.node.emit('added');
      const start = performance.now();
      for (const other of tiles.filter(tile => tile !== anchor)) {
        scene.add(other.node);
        scene.emit('childadded', { child: other.node });
      }
      const elapsed = performance.now() - start;
      const { array, count } = mesh.geometry.attributes.position;
      assert.ok(count > initial && count > 900);
      let totalArea = 0, countByTile = new Set(), largestError = 0;
      const gradient = [0, 0];
      for (let i = 0; i < array.length; i += 9) {
        const [x, y, z] = [0, 1, 2].map(j => (array[i + j] + array[i + j + 3] + array[i + j + 6]) / 3);
        const [e, n] = localFrame.global(x, z);
        assert.ok(pointInPolygon(fatimaPlan.recinto, x, z));
        const key = `0/0/${tileOf(0, e, n).join('/')}`;
        const tile = tiles.find(tile => tile.node.userData.tileKey === key);
        const ground = tile.sample(e - tile.decoded.originX, n - tile.decoded.originY, gradient);
        largestError = Math.max(largestError, Math.abs(y + h - ground - .015));
        countByTile.add(key);
        const twice = (array[i + 3] - array[i]) * (array[i + 8] - array[i + 2]) -
          (array[i + 6] - array[i]) * (array[i + 5] - array[i + 2]);
        assert.ok(twice < 0);
        totalArea -= twice / 2;
      }
      assert.ok(totalArea > 21_000 && totalArea < 29_000, totalArea);
      assert.ok(countByTile.size >= 2 && largestError < .018, largestError);
      for (const other of tiles.filter(tile => tile !== anchor)) {
        scene.remove(other.node);
        scene.emit('childremoved', { child: other.node });
      }
      assert.equal(mesh.geometry.attributes.position.count, initial);
      t.diagnostic(`${(count / 3).toLocaleString('en')} facets, ${Math.round(totalArea)} m² in ${countByTile.size} tiles; ` +
        `height residual ${largestError.toFixed(5)} m; tile arrivals ${elapsed.toFixed(2)} ms`);
    } finally {
      disposeLandmark(root);
    }
  });

test('Águas Livres keeps both bearings and the 35-bay arcade over the measured valley', { skip }, async t => {
  const { crossing } = await survey();
  const centre = lineCentre(aqueductAxis);
  const reference = lineCentre(crossing.line);
  assert.ok(Math.hypot(centre[0] - reference[0], centre[1] - reference[1]) < .02);
  const root = model(aqueduct);
  try {
    const parts = partsFor(root);
    const gallery = parts.find(part => part.name === 'Kinked gallery and patrol walks');
    for (const [i, source] of crossing.line.entries()) {
      const measured = gallery.points.find(([x, y, z]) => y > 101 && Math.hypot(x - source[0], z - source[1]) < .02);
      assert.ok(measured, String(wayNodes[i][0]));
      if (i === 0) continue;
      const a = longAxis(crossing.line.slice(i - 1, i + 1)), b = longAxis(aqueductAxis.slice(i - 1, i + 1));
      assert.ok(Math.abs(bearingDifference(a.bearing, b.bearing)) < .02);
    }
    const bays = alcantaraBays();
    assert.equal(bays.length, 35);
    assert.equal(bays.filter(bay => bay.pointed).length, 14);
    assert.ok(bays[14].pointed && Math.abs(bays[14].end - bays[14].start - 29) < .001);
    const valley = crossing.valley.reduce((a, b) => a[1] < b[1] ? a : b);
    assert.ok(valley[0] > bays[14].start && valley[0] < bays[14].end);
    const arch = parts.find(part => part.name === '35 arches and spandrels');
    const intrados = arch.points.filter(([x, y]) => x > 78 && x < 84 && y < 99)
      .reduce((top, [, y]) => Math.max(top, y), -Infinity);
    assert.ok(Math.abs(intrados - valley[1] - 65) < .5, `${intrados} / ${valley[1]}`);
    for (const [i, { support, foot }] of crossing.profile.entries()) {
      assert.ok(Math.abs(aqueductSupports[i][2] - foot) <= .005001);
      assert.ok(support[0] - aqueductSupports[i][2] >= .64);
    }
    t.diagnostic(`OSM length ${crossing.stations.at(-1).toFixed(2)} m; Arco Grande ${(intrados - valley[1]).toFixed(2)} m above v10 terrain`);
  } finally {
    disposeLandmark(root);
  }
});

for (const [id, distances, limits, draws] of [
  [belem, [180, 520], [27_000, 10_000, 5_000], 33],
  [fatima, [240, 680], [34_000, 21_000, 6_000], 48],
  [aqueduct, [580, 930], [9_000, 4_000, 2_500], 6],
]) test(`${id} meets its three-level mesh budget`, t => {
  const root = model(id);
  try {
    assert.deepEqual(root.levels.map(level => level.distance), [0, ...distances]);
    prepareLandmarkLevels(root);
    const stats = root.levels.map(level => meshStats(level.object));
    for (const [i, { triangles, draws: calls }] of stats.entries()) {
      assert.ok(triangles <= limits[i] && calls <= draws, JSON.stringify(stats));
      if (i) assert.ok(triangles < stats[i - 1].triangles);
    }
    t.diagnostic(JSON.stringify(stats));
  } finally {
    disposeLandmark(root);
  }
});
