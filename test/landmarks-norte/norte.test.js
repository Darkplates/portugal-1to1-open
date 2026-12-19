import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { l2CellOf, project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { BF } from '../../shared/enums.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { LANDMARKS as NATIONAL } from '../../client/landmarks/registry.js';
import { featureCenter, readNearby } from '../../client/landmarks/norte/inspect-osm.mjs';
import { PLACEMENTS } from '../../client/landmarks/norte/placements.js';
import { REMEDIOS_ID, remediosStations } from '../../client/landmarks/norte/sets.js';
import { WAVE4_PLACEMENTS } from '../../client/landmarks/norte/placements-wave4.js';
import { WAVE8_PLACEMENTS } from '../../client/landmarks/norte/placements-wave8.js';
import plugin from '../../client/landmarks/norte/plugin.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { bridgeGradeProfile } from '../../client/landmarks/bridge-decks.js';
import { aroucaDeckPoint } from '../../client/landmarks/norte/w286-structures.js';
import { LANDMARKS as LISBOA } from '../../client/landmarks/lisboa/registry.js';
import { LANDMARKS as CENTRO } from '../../client/landmarks/centro/registry.js';
import { LANDMARKS as SUL } from '../../client/landmarks/sul/registry.js';
import { LANDMARKS as ILHAS } from '../../client/landmarks/ilhas/registry.js';
import { bounds } from '../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../pipeline/bake/features.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { measureNorteLandmark, partsFor, adapter } from '../landmarks/elevations.mjs';
import { W236_PLANS } from '../../client/landmarks/norte/w236-plans.js';
import { W249_PLANS } from '../../client/landmarks/norte/w249-plans.js';
import { W264_PLANS } from '../../client/landmarks/norte/w264-plans.js';
import { W274_PLANS } from '../../client/landmarks/norte/w274-plans.js';
import { R19_PLANS } from '../../client/landmarks/norte/w343-r19-plans.js';
import { R20_PLANS } from '../../client/landmarks/norte/w343-r20-plans.js';
import { R21_PLANS } from '../../client/landmarks/norte/w343-r21-plans.js';
import { R22_PLANS } from '../../client/landmarks/norte/w343-r22-plans.js';
import { R18_PLANS } from '../../client/landmarks/norte/w343-r18-plans.js';
import { W343_PLANS } from '../../client/landmarks/norte/w343-plans.js';
import { W286_PLANS } from '../../client/landmarks/norte/w286-plans.js';

const threePath = process.env.PT1TO1_TEST_THREE;
const THREE = threePath ? await import(pathToFileURL(threePath).href) : HEADLESS_THREE;
const byId = new Map(LANDMARKS.map(row => [row.id, row]));
const data = fileURLToPath(new URL('../../data/features/', import.meta.url));
const dataV2 = fileURLToPath(new URL('../../data/features-v2/', import.meta.url));
const dataV4 = fileURLToPath(new URL('../../data/features-v4/', import.meta.url));
const placements = { ...PLACEMENTS, ...WAVE4_PLACEMENTS, ...WAVE8_PLACEMENTS };
const wave4 = LANDMARKS.filter(({ id }) => WAVE4_PLACEMENTS[id]);
const wave8 = LANDMARKS.filter(({ id }) => WAVE8_PLACEMENTS[id]);

function measure(model) {
  const materials = new Set();
  let triangles = 0, draws = 0, minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { geometry } = mesh;
    const { position, normal, uv } = geometry.attributes;
    for (const attr of [position, normal, uv]) {
      if (attr) assert.ok(attr.array.every(Number.isFinite), 'Non-finite vertex attribute');
    }
    assert.ok(mesh.material, 'Missing draw material');
    materials.add(mesh.material);
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    const vertices = geometry.index?.count ?? position.count;
    assert.equal(vertices % 3, 0, 'Triangle list is incomplete');
    triangles += count * vertices / 3;
    draws++;
    mesh.updateMatrix();
    for (let i = 0; i < count; i++) {
      const m = mesh.isInstancedMesh ? mesh.instanceMatrix.array.subarray(i * 16, (i + 1) * 16) : mesh.matrix.elements;
      assert.ok(m.every(Number.isFinite), 'Non-finite transform');
      const offsetX = mesh.isInstancedMesh ? mesh.position.x : 0;
      const offsetY = mesh.isInstancedMesh ? mesh.position.y : 0;
      for (let j = 0; j < position.array.length; j += 3) {
        const [x, y, z] = position.array.subarray(j, j + 3);
        const wx = m[0] * x + m[4] * y + m[8] * z + m[12] + offsetX;
        const wy = m[1] * x + m[5] * y + m[9] * z + m[13] + offsetY;
        minX = Math.min(minX, wx);
        maxX = Math.max(maxX, wx);
        minY = Math.min(minY, wy);
        maxY = Math.max(maxY, wy);
      }
    }
  });
  return { triangles, draws, height: maxY - minY, width: maxX - minX, minY, maxY, materials };
}

test('registry has the complete required set and valid W10 records', () => {
  // W236 (wave 32) adds three surveyed records; Livraria Lello was already registered.
  const w236 = Object.keys(W236_PLANS).filter(id => id !== 'livraria-lello');
  assert.equal(w236.length, 3);
  const w264 = Object.values(W264_PLANS).filter(site => site.name);
  assert.equal(w264.length, 4);
  assert.equal(Object.keys(W274_PLANS).length, 8);
  assert.equal(LANDMARKS.length - wave4.length - wave8.length - w236.length - w264.length -
    Object.keys(W286_PLANS).length - Object.keys(W343_PLANS).length - Object.keys(R18_PLANS).length - Object.keys(R19_PLANS).length - Object.keys(R20_PLANS).length - Object.keys(R21_PLANS).length - Object.keys(R22_PLANS).length - 8 - 1, 45);
  assert.ok(byId.has('santuario-da-peneda'));
  assert.equal(wave4.length, 46);
  assert.equal(wave8.length, 25);
  assert.equal(byId.size, LANDMARKS.length);
  for (const entry of LANDMARKS) {
    const { id, name, lat, lon, radius, rotationDeg, mode, heightRef, heightM, match, osmIds, buildingIds } = entry;
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    // Santa Maria da Feira (W236) lies at 40.92° N, inside the Norte NUTS II region.
    assert.ok(lat >= 40.90 && lat <= 42.17 && lon >= -8.95 && lon <= -6.17, id);
    assert.ok(Number.isFinite(rotationDeg) && Math.abs(rotationDeg) <= 180, id);
    assert.ok(Number.isFinite(radius) && radius > 0, id);
    // W236 records carry no legacy placement bounds; their own tests check the radius against the plan.
    if ((!W236_PLANS[id] && !W249_PLANS[id] && !W264_PLANS[id] && !W274_PLANS[id] && !R22_PLANS[id] && !R21_PLANS[id] && !R20_PLANS[id] && !R19_PLANS[id] && !R18_PLANS[id] && !W343_PLANS[id] && !W286_PLANS[id]) ||
        id === 'livraria-lello') {
      assert.ok(radius >= Math.hypot(...placements[id].bounds.slice(0, 2)), id);
    }
    assert.ok(Number.isFinite(heightM) && heightM > 0, id);
    assert.ok(match.names.includes(name), id);
    assert.ok(osmIds.length && osmIds.every(Number.isSafeInteger) && new Set(osmIds).size === osmIds.length, id);
    assert.ok(buildingIds.every(osmId => osmIds.includes(osmId)), id);
    assert.equal(mode, buildingIds.length ? 'replace' : 'structure', id);
    assert.ok(heightRef === 'sea' || heightRef === 'ground', id);
  }
  assert.equal(byId.get('espigueiros-de-lindoso').buildingIds.length, 53);
  assert.equal(byId.get('sao-bento').buildingIds.length, 8);
  assert.equal(byId.get('caves-de-gaia').buildingIds.length, 10);
  assert.equal(byId.get('espigueiros-de-soajo').buildingIds.length, 21);
  assert.equal(LANDMARKS.filter(({ id }) => id === 'ponte-de-trajano').length, 1);
  assert.ok(NATIONAL.every(({ id }) => !byId.has(id)));
});

const terrainSets = new Set([
  'muralhas-fernandinas', 'aqueduto-santa-clara-vila-do-conde', 'fortaleza-de-valenca', 'paco-dos-condes-barcelos',
]);
const heightAboveAnchor = new Set([
  'farolim-de-felgueiras',
  'alfandega-do-porto', 'palacio-de-cristal-porto', 'mosteiro-santa-clara-vila-do-conde', 'forte-santiago-da-barra',
]);

function assertHeight(record, metrics) {
  if (record.id === REMEDIOS_ID) {
    const patio = remediosStations.find(station => station.ornament === 'kings');
    assert.ok(Math.abs(metrics.maxY + PLACEMENTS[record.id].groundM - patio.h - 22) < .02);
    assert.ok(Math.abs(metrics.height - record.heightM) < 15);
    return;
  }
  const dam = W274_PLANS[record.id];
  if (dam) {
    assert.ok(Math.abs(metrics.minY + dam.groundM - dam.crest + dam.heightM) < .02, record.id);
    return;
  }
  if (record.id === 'palacio-da-bolsa') {
    // The survey's height refers to the court lantern. The clock stands above it.
    assert.ok(Math.abs(metrics.maxY - 33.5) <= .01);
    return;
  }
  if (record.id === 'sao-francisco-porto' || record.id === 'se-de-braga') {
    assert.ok(Math.abs(metrics.maxY - record.heightM) <= .01);
    return;
  }
  if ((W236_PLANS[record.id] || W249_PLANS[record.id] || W264_PLANS[record.id] || R22_PLANS[record.id] || R21_PLANS[record.id] || R20_PLANS[record.id] || R19_PLANS[record.id] || R18_PLANS[record.id] || W343_PLANS[record.id] || W286_PLANS[record.id]) &&
      record.id !== 'livraria-lello') {
    // Surveyed models sit on a structure datum; their bounds include the slope below it.
    assert.ok(Math.abs(metrics.maxY / record.heightM - 1) <= .1,
      `${record.id}: ${metrics.maxY.toFixed(2)} m above datum, reference ${record.heightM} m ±10%`);
    return;
  }
  if (WAVE8_PLACEMENTS[record.id]) {
    assert.ok(Math.abs(metrics.maxY / record.heightM - 1) <= .15,
      `${record.id}: ${metrics.maxY.toFixed(2)} m above anchor, reference ${record.heightM} m ±15%`);
    return;
  }
  if (terrainSets.has(record.id)) {
    const elevations = placements[record.id].parts.flatMap(part => part.profile?.map(p => p[2]) ?? []);
    const relief = Math.max(...elevations) - Math.min(...elevations);
    assert.ok(metrics.height >= record.heightM * .9 && metrics.height >= relief * .85, record.id);
    assert.ok(metrics.height <= relief + record.heightM * 1.65 + 1, record.id);
    return;
  }
  const measured = heightAboveAnchor.has(record.id) ? metrics.maxY : metrics.height;
  assert.ok(Math.abs(measured / record.heightM - 1) <= .1,
    `${measured.toFixed(2)} m, reference ${record.heightM} m ±10%`);
}

for (const record of LANDMARKS) {
  test(record.id + ' builds in budget at the reference height', t => {
    const uNight = { value: 0 }, uWetness = { value: 0 };
    const started = performance.now();
    const model = createLandmark(record.id, { THREE, uniforms: { uNight, uWetness } });
    const buildMs = performance.now() - started;
    try {
      assert.equal(model.userData.landmark, record.id);
      assert.equal(model.rotation.y, 0);
      const metrics = measure(model);
      const max = ['bridge', 'set'].includes(record.kind) ? 120_000 : 60_000;
      assert.ok(metrics.triangles > 0 && metrics.triangles <= max, String(metrics.triangles));
      // The A Juventude fountain has a limestone figure and bronze masks
      // alongside the avenue's granite, water and iron furniture.
      const materials = W264_PLANS[record.id] || W286_PLANS[record.id] ? 8 : record.id === 'avenida-aliados' ? 5 : 4;
      assert.ok(metrics.materials.size > 0 && metrics.materials.size <= materials, String(metrics.materials.size));
      const profile = bridgeGradeProfile(record.id);
      if (profile && record.id === 'ponte-516-arouca') {
        // The grade follows the grating. The overall height includes the
        // much higher pylons and is still measured against the W286 survey.
        const survey = W286_PLANS[record.id];
        const [[start], [end]] = survey.ends;
        assert.ok(Math.abs(profile[0][0] - start) < .01);
        assert.ok(Math.abs(profile.at(-1)[0] - end) < .01);
        for (const [station, height] of profile) {
          const [, localHeight] = aroucaDeckPoint(survey, (station - start) / (end - start));
          assert.ok(Math.abs(height - (survey.groundM + localHeight)) < .01);
        }
        assertHeight(record, metrics);
      } else if (profile) {
        const height = Math.max(...profile.map(([, z]) => z)) - PLACEMENTS[record.id].datumM;
        const trim = {
          'ponte-de-trajano': 2.7,
          'ponte-sao-goncalo': .78,
          'ponte-metalica-da-regua': 4.2,
        }[record.id] ?? .65;
        assert.ok(Math.abs(metrics.maxY - height - trim) < .25, String(metrics.maxY));
      } else assertHeight(record, metrics);
      if (record.kind === 'bridge' && !W286_PLANS[record.id]) {
        const length = profile ? profile.at(-1)[0] - profile[0][0] : PLACEMENTS[record.id].bounds[2] * 2;
        assert.ok(Math.abs(metrics.width - length) < .3, String(metrics.width));
      }
      for (const material of metrics.materials) {
        const shader = { uniforms: {}, fragmentShader: '#include <roughnessmap_fragment>\n#include <emissivemap_fragment>' };
        material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.uLandmarkNight, uNight);
        if (!material.name.endsWith('turf')) assert.equal(shader.uniforms.uLandmarkWetness, uWetness);
        assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= clamp\(uLandmarkNight/);
      }
      t.diagnostic(`${metrics.triangles} tris, ${metrics.materials.size} mats, ${metrics.draws} draws, ${metrics.height.toFixed(2)} m, ${buildMs.toFixed(2)} ms`);
    } finally {
      disposeLandmark(model);
    }
  });
}

test('quality presets preserve axes and height while scaling the stadium and bridge surface detail', () => {
  for (const id of ['estadio-do-dragao', 'ponte-do-infante', 'ponte-maria-pia', 'escadario-dos-remedios']) {
    const measures = ['low', 'medium', 'high', 'ultra'].map(quality => {
      const model = createLandmark(id, { THREE, settings: { quality } });
      try { return measure(model); } finally { disposeLandmark(model); }
    });
    assert.ok(measures[0].triangles < measures[3].triangles, id);
    for (const result of measures) {
      assertHeight(byId.get(id), result);
      assert.ok(result.triangles <= (byId.get(id).kind === 'building' ? 60_000 : 120_000), id);
    }
  }
});

const w219 = {
  'sao-francisco-porto': { ids: [210681249, 1038770627, 1499793856], cell: [-5, 19], yaw: 93.08,
    distances: [180, 520], budgets: [20_000, 6_000, 1_500], height: 25 },
  'palacio-da-bolsa': { ids: [-5424595, 364841377, 226919392], cell: [-5, 19], yaw: -86.92,
    distances: [200, 600], budgets: [30_000, 9_000, 2_500], height: 33.5 },
  'se-de-braga': { ids: [22746378, 953084306], cell: [-3, 25], yaw: 77.77,
    distances: [200, 600], budgets: [30_000, 9_000, 2_500], height: 31 },
};

test('three Norte landmarks switch distance tiers with hysteresis and preserve height across presets', () => {
  for (const [id, control] of Object.entries(w219)) {
    let extents;
    for (const [quality, scale] of Object.entries({ low: .60, medium: .80, high: 1, ultra: 1.10 })) {
      const root = createLandmark(id, { THREE, settings: { quality } });
      try {
        assert.ok(root.isLOD, id);
        assert.equal(root.levels.length, 3, id);
        assert.equal(root.rotation.y, 0, id);
        const [middle, far] = control.distances.map(distance => distance * scale);
        assert.deepEqual(root.levels.map(({ distance, hysteresis }) => [distance, hysteresis]),
          [[0, 0], [middle, .1], [far, .1]], id);
        const camera = new THREE.Object3D();
        camera.zoom = 1;
        const checks = [[middle - 1, 0], [middle + 1, 1], [middle * .95, 1], [middle * .89, 0],
          [far - 1, 1], [far + 1, 2], [far * .95, 2], [far * .89, 1]];
        root.updateMatrixWorld(true);
        for (const [distance, level] of checks) {
          camera.position.set(distance, 0, 0);
          camera.updateMatrixWorld(true);
          root.update(camera);
          assert.equal(root.getCurrentLevel(), level, id);
          assert.deepEqual(root.levels.map(({ object }) => object.visible), [0, 1, 2].map(i => i === level), id);
        }
        const levels = root.levels.map(({ object }) => measure(object));
        for (const [i, level] of levels.entries()) {
          assert.ok(level.triangles > 0 && level.triangles <= control.budgets[i], id);
          assert.ok(level.draws <= 32, id);
          assert.ok(level.materials.size <= 4, id);
          assert.ok([...level.materials].every(material => levels[0].materials.has(material)), id);
          assert.ok(Math.abs(level.maxY - control.height) < .02, id);
        }
        const shape = levels.map(({ minX, maxX, maxY }) => [minX, maxX, maxY]);
        if (extents) assert.deepEqual(shape, extents, id);
        extents = shape;
      } finally {
        disposeLandmark(root);
      }
    }
  }
  const control = createLandmark('avenida-aliados', { THREE });
  try { assert.ok(!control.isLOD); } finally { disposeLandmark(control); }
});

test('Norte model parts follow their survey and keep the dome, belfries and facade on axis', () => {
  for (const [id, { yaw }] of Object.entries(w219)) {
    assert.equal(byId.get(id).rotationDeg, yaw);
    const root = createLandmark(id, { THREE: adapter });
    try {
      const rings = PLACEMENTS[id].parts.map(part => part.rings);
      const m = measureNorteLandmark(id, partsFor(root), rings);
      if (id === 'sao-francisco-porto') {
        assert.ok(m.chevet.iou >= .85);
        assert.ok(m.annex.iou >= .95);
        assert.ok(m.bellTower.centroidErrorM < 1);
        assert.ok(m.front.axisOffsetM < 1);
        assert.deepEqual(Object.keys(m.front.components).sort(), ['west gable', 'west portal', 'west rose']);
        for (const { z } of Object.values(m.front.components)) assert.ok(Math.abs(z - 25.2) < 1);
        assert.ok(m.front.setbackM < 1);
      } else if (id === 'palacio-da-bolsa') {
        assert.ok(m.outline.iou >= .90);
        assert.ok(m.openCourtBelowDome.openFraction >= .995);
        assert.equal(m.dome.sides, 8);
        assert.equal(m.dome.verticesWithinCourt, 8);
        assert.ok(m.dome.edgeInsetM < .5);
        assert.ok(m.dome.crownM > m.dome.roofRidgeM);
        assert.ok(m.clock.axisOffsetM < 1 && m.clock.crownM > m.dome.crownM);
        assert.equal(m.portico.columns.length, 4);
        for (const [x, z] of m.portico.columns) assert.ok(z > 32.95 && Math.abs(x - .28) < 6);
      } else {
        assert.ok(m.body.iou >= .85);
        assert.ok(m.chapel.iou >= .95);
        assert.ok(m.porch.iou > .95);
        assert.ok(Math.abs(m.porch.minX - -8.17) < .5 && Math.abs(m.porch.maxX - 12.6) < .5);
        assert.ok(Math.abs(m.porch.minY - 25.91) < .5 && Math.abs(m.porch.maxY - 35.53) < .5);
        assert.ok(m.facadeAxisOffsetM < 1 && m.towerAsymmetryM < .3 && m.towerZOffsetM < .3);
        assert.ok(m.towers.length === 2 && m.towers.every(tower => tower.insideFootprint));
      }
    } finally {
      disposeLandmark(root);
    }
  }
});

test('surveyed Norte replacement parts are exclusive across every catalogue', () => {
  const registries = [NATIONAL, LISBOA, LANDMARKS, CENTRO, SUL, ILHAS];
  const index = indexLandmarkRegistries(registries);
  for (const [id, control] of Object.entries(w219)) {
    assert.deepEqual(byId.get(id).osmIds, control.ids);
    assert.deepEqual(byId.get(id).buildingIds, control.ids);
    for (const sourceId of control.ids) {
      const claims = registries.flat().filter(record =>
        record.buildingIds?.includes(sourceId) || record.reviewedBuildingIds?.includes(sourceId));
      assert.deepEqual(claims.map(record => record.id), [id], String(sourceId));
      assert.equal(matchLandmark(index, 0, { id: sourceId }), id);
    }
  }
  assert.ok(!index.explicit.has('0/1038770625'));
});

test('Norte anchors, part centroids and L2 owners agree with the source OSM boxes',
  { skip: !existsSync(dataV4) && 'Local OSM v4 buckets absent' }, () => {
    const cache = new Map();
    for (const [id, control] of Object.entries(w219)) {
      const { lat, lon, rotationDeg, parts } = PLACEMENTS[id];
      const anchor = project(0, lon, lat);
      const yaw = rotationDeg * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
      const hits = readNearby(dataV4, ...anchor, 100, cache);
      for (const part of parts) {
        const source = hits.find(row => row.t === 'b' && row.id === part.id);
        assert.ok(source, String(part.id));
        assert.deepEqual(ownerOfBuilding({ box: bounds(source.rings[0]) }, 2), control.cell);
        const [e, n] = featureCenter(source).map((value, i) => value - anchor[i]);
        assert.ok(Math.hypot(e * c - n * s - part.at[0], -e * s - n * c - part.at[2]) < .02);
      }
      assert.deepEqual(parts[0].at, [0, 0, 0]);
    }
  });

test('published v10 suppresses the retained tower parts and leaves the separate canopy alone',
  { skip: !existsSync('data/tiles-v10/0/0/-80/319.bin.gz') && 'Published Porto tile absent' }, () => {
    const { buildings } = decodeTile(gunzipSync(readFileSync('data/tiles-v10/0/0/-80/319.bin.gz')));
    for (const id of [1038770627, 1499793856]) {
      const building = buildings.find(part => part.id === id);
      assert.ok(['palacio-da-bolsa', 'sao-francisco-porto'].includes(building.landmark));
      assert.ok(building.flags & BF.LANDMARK);
    }
    const canopy = buildings.find(part => part.id === 1038770625);
    assert.equal(canopy.landmark, '');
    assert.ok(!(canopy.flags & BF.LANDMARK));
  });

test('Norte foundations reach below the v10 ground along the mapped exterior edges',
  { skip: !existsSync('data/tiles-v10/manifest.json') && 'Published tiles absent' }, () => {
    const models = {
      'sao-francisco-porto': ['church body', 'chevet'],
      'palacio-da-bolsa': ['palace outline'],
      'se-de-braga': ['cathedral body'],
    };
    const cache = new Map();
    function ground(e, n) {
      const [x, y] = tileOf(0, e, n);
      const key = x + '/' + y;
      if (!cache.has(key)) {
        cache.set(key, decodeTile(gunzipSync(readFileSync('data/tiles-v10/0/0/' + key + '.bin.gz'))));
      }
      const tile = cache.get(key);
      return sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
    }
    for (const [id, names] of Object.entries(models)) {
      const { lat, lon, rotationDeg } = PLACEMENTS[id];
      const [e, n] = project(0, lon, lat);
      const y = ground(e, n), a = rotationDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
      const worldGround = (x, z) => ground(e + x * c - z * s, n - x * s - z * c);
      const root = createLandmark(id, { THREE: adapter }, 0);
      try {
        for (const part of partsFor(root).filter(part => names.includes(part.name)
          && part.material.endsWith('.granite'))) {
          const low = Math.min(...part.points.map(point => point[1]));
          for (const [x, h, z] of part.points) {
            if (h === low) assert.ok(y + h < worldGround(x, z) - .10, id);
          }
        }
      } finally {
        disposeLandmark(root);
      }
    }
  });

const expectedWave8 = {
  'forte-de-sao-joao-da-foz': [-20304825, 447032344, 447032345, -20305057],
  'terminal-de-cruzeiros-de-leixoes': [972835112, 972835113],
  'museu-de-serralves': [167487344, 1217051184, 167487543],
  'igreja-de-santa-clara-porto': [238893532],
  'casa-do-infante': [-2880925],
  'igreja-da-trindade-porto': [286005374, 1064101827, 1064101829, 286005561],
  'igreja-de-sao-nicolau-porto': [210565199],
  'paco-episcopal-do-porto': [-2880744],
  'capela-do-senhor-da-pedra': [339864969, 339864971],
  'convento-de-corpus-christi': [338314235, 338314232, 338314236, 701396869, 701396872],
  'mosteiro-de-grijo': [238198229, 538798328, 538798346],
  'igreja-de-santa-marinha-gaia': [241192408],
  'capela-de-sao-frutuoso': [159104082],
  'mosteiro-de-rendufe': [294397476],
  'torre-de-lapela': [187312468],
  'palacio-da-brejoeira': [330935678],
  'igreja-dos-santos-passos': [166138931],
  'convento-de-sao-francisco-guimaraes': [-2836771],
  'misericordia-de-viana': [240020227, 1097110686, 1097110685],
  'castelo-de-lamego': [1395744357, 1395744358, 1395746883],
  'se-de-lamego': [-12186187],
  'igreja-de-castro-de-avelas': [492846956],
  'basilica-de-torre-de-moncorvo': [108279912],
  'castelo-de-mogadouro': [1353295173],
  'mosteiro-de-salzedas': [1124879681, -15048064, 1124879682, 1124879683, 1124879687, 1124879686, 1124879703],
};

function insideRing([x, y], ring) {
  let contained = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ex, ny] = ring[i], [px, py] = ring[j];
    if ((ny > y) !== (py > y) && x < (px - ex) * (y - ny) / (py - ny) + ex) contained = !contained;
  }
  return contained;
}

function assertInside(point, rings, label) {
  assert.ok(insideRing(point, rings[0]), `${label}: outside the outer ring`);
  assert.ok(!rings.slice(1).some(ring => insideRing(point, ring)), `${label}: inside a hole`);
}

test('Wave 8 catalogue has exactly the new entries and every signed replacement is exclusive', () => {
  assert.deepEqual(Object.fromEntries(wave8.map(({ id, buildingIds }) => [id, buildingIds])), expectedWave8);
  const index = indexLandmarkRegistries([NATIONAL, LANDMARKS]);
  const baselineIds = new Set([...NATIONAL, ...LANDMARKS.filter(entry => !WAVE8_PLACEMENTS[entry.id])]
    .flatMap(entry => [...(entry.buildingIds ?? []), ...(entry.reviewedBuildingIds ?? [])]));
  for (const { id, buildingIds, mode } of wave8) {
    assert.equal(mode, 'replace', id);
    assertInside([0, 0], WAVE8_PLACEMENTS[id].parts[0].rings, id);
    for (const osmId of buildingIds) {
      assert.ok(!baselineIds.has(osmId), `${id}: already registered building ${osmId}`);
      assert.equal(matchLandmark(index, 0, { id: osmId }), id);
      assert.equal(matchLandmark(index, 1, { id: osmId, centroid: [0, 0], tags: {} }), '');
    }
  }
  const ruin = byId.get('castelo-de-mogadouro');
  assert.deepEqual(ruin.lineIds, [1136467446, 1293392698]);
  for (const line of ruin.lineIds) assert.equal(index.lines.get(`0/${line}`), ruin.id);
});

test('Wave 8 fits the features-v4 footprints, rebake cells and control lines',
  { skip: !existsSync(new URL('../../data/features-v4/0/', import.meta.url)) && 'Local OSM v4 buckets absent' }, t => {
    const cache = new Map(), cells = new Set();
    let features = 0, vertices = 0;
    for (const entry of wave8) {
      if (W264_PLANS[entry.id]) continue; // Its current survey is checked in w264.test.js.
      const { id, lon, lat, rotationDeg, radius } = entry;
      const origin = project(0, lon, lat), [e, n] = origin;
      const angle = rotationDeg * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
      const hits = readNearby(dataV4, ...origin, radius + 30, cache);
      for (const [i, part] of WAVE8_PLACEMENTS[id].parts.entries()) {
        const source = hits.find(row => row.t === part.type && row.id === part.id);
        assert.ok(source, `${id} ${part.id}`);
        features++;
        if (i === 0) assertInside(origin, source.rings, id);
        const local = part.rings ?? [part.line], world = source.rings ?? [source.pts];
        assert.equal(local.length, world.length, id);
        for (let ring = 0; ring < local.length; ring++) {
          assert.equal(local[ring].length, world[ring].length, id);
          for (let j = 0; j < local[ring].length; j++) {
            const [x, z] = local[ring][j], [ex, ny] = world[ring][j];
            assert.ok(Math.hypot(e + x * c - z * s - ex, n - x * s - z * c - ny) <= .04,
              `${id} ${part.id}: vertex ${j}`);
            vertices++;
          }
        }
        if (source.rings) {
          const x = world[0].map(p => p[0]), y = world[0].map(p => p[1]);
          const owner = l2CellOf((Math.min(...x) + Math.max(...x)) / 2, (Math.min(...y) + Math.max(...y)) / 2);
          assert.deepEqual(part.cell, owner, id);
          cells.add(owner.join('_'));
        }
      }
    }
    t.diagnostic(`${features} controls, ${vertices} vertices, ${cells.size} owning L2 cells`);
  });

test('Wave 8 fits the height and triangle budgets at every quality', t => {
  const measuredReferences = {
    'forte-de-sao-joao-da-foz': 14, // Former church in OSM, above the 6 m rampart.
    'terminal-de-cruzeiros-de-leixoes': 40, // APDL project, reported opening dimension.
    'torre-de-lapela': 35, // Turismo de Portugal, Fortalezas da Raia.
    'castelo-de-lamego': 20, // OSM height on the surviving keep.
    'igreja-de-castro-de-avelas': 6, // OSM banded apse and nave footprint.
    'mosteiro-de-salzedas': 19, // Published structural survey of the church.
  };
  let highest = { triangles: 0 };
  for (const record of wave8) {
    if (W264_PLANS[record.id]) continue;
    for (const quality of ['low', 'medium', 'high', 'ultra']) {
      const model = createLandmark(record.id, { THREE, settings: { quality } });
      try {
        const metrics = measure(model);
        const limit = record.kind === 'set' ? 120_000 : 60_000;
        assert.ok(metrics.triangles > 0 && metrics.triangles <= limit, record.id);
        assert.ok(metrics.materials.size > 0 && metrics.materials.size <= 4, record.id);
        assert.ok(metrics.draws <= 32, `${record.id}: ${metrics.draws} draws`);
        assertHeight(record, metrics);
        const reference = measuredReferences[record.id];
        if (reference) assert.ok(Math.abs(metrics.maxY / reference - 1) <= .15, record.id);
        if (metrics.triangles > highest.triangles) highest = { id: record.id, quality, triangles: metrics.triangles };
      } finally { disposeLandmark(model); }
    }
  }
  t.diagnostic(`Peak ${highest.triangles} triangles for ${highest.id} (${highest.quality})`);
});

for (const version of [5, 6]) {
  const tiles = new URL(`../../data/tiles-v${version}/0/0/`, import.meta.url);
  test(`Wave 8 anchor tiles load in the v${version} bake`,
    { skip: !existsSync(tiles) && `Local tiles-v${version} absent` }, () => {
      const cache = new Map();
      for (const { id, lon, lat } of wave8) {
        const [x, y] = tileOf(0, ...project(0, lon, lat));
        const key = `${x}/${y}.bin.gz`;
        if (!cache.has(key)) cache.set(key, decodeTile(gunzipSync(readFileSync(new URL(key, tiles)))));
        const tile = cache.get(key);
        assert.equal(tile.zone, 0, id);
        assert.equal(tile.level, 0, id);
        assert.equal(tile.x, x, id);
        assert.equal(tile.y, y, id);
        assert.ok(tile.terrain.heights.every(Number.isFinite), id);
      }
    });
}

test('a bridge with an inland datum retains its on-site elevation through the engine anchor', () => {
  const id = 'ponte-sao-goncalo', models = [
    createLandmark(id, { THREE }), createLandmark(id, { THREE, groundZ: 0 }),
  ];
  try {
    const [standalone, placed] = models.map(measure);
    assert.equal(placed.minY - standalone.minY, 60);
    assert.ok(Math.abs(placed.height - standalone.height) < .00001);
  } finally { models.forEach(disposeLandmark); }
});

test('unknown roots fail early and the regional plugin exposes a geometry self-test', () => {
  assert.throws(() => createLandmark('not-a-landmark', { THREE }), RangeError);
  assert.equal(plugin.id, 'landmarks-norte');
  assert.equal(plugin.order, 70);
  assert.deepEqual(plugin.selftest({ THREE, settings: { quality: 'low' } }), { built: LANDMARKS.length, ok: true });
});

test('Wave 4 keeps the required places reachable through the shared registry and bake matcher', () => {
  const required = [
    'igreja-da-lapa-porto', 'igreja-dos-grilos', 'teatro-nacional-sao-joao', 'coliseu-do-porto',
    'estacao-de-campanha', 'alfandega-do-porto', 'mercado-ferreira-borges', 'palacio-de-cristal-porto',
    'reitoria-universidade-porto', 'hospital-de-santo-antonio', 'muralhas-fernandinas', 'funicular-dos-guindais',
    'edificio-transparente', 'she-changes', 'piscina-das-mares', 'casa-de-cha-da-boa-nova',
    'mosteiro-santa-clara-vila-do-conde', 'aqueduto-santa-clara-vila-do-conde', 'casino-da-povoa', 'gil-eannes',
    'forte-santiago-da-barra', 'torre-do-relogio-caminha', 'fortaleza-de-valenca', 'largo-da-oliveira',
    'santuario-da-penha', 'arco-da-porta-nova-braga', 'paco-arquiepiscopal-braga', 'jardim-de-santa-barbara',
    'torre-da-porta-nova-barcelos', 'paco-dos-condes-barcelos', 'torre-de-menagem-chaves',
    'ponte-de-trajano', 'se-de-miranda-do-douro', 'espigueiros-de-soajo',
  ];
  assert.ok(required.every(id => byId.has(id)));
  const index = indexLandmarkRegistries([NATIONAL, LANDMARKS]);
  const allBuildingIds = LANDMARKS.flatMap(entry => entry.buildingIds);
  assert.equal(allBuildingIds.length, new Set(allBuildingIds).size);
  for (const entry of wave4) {
    for (const part of placements[entry.id].parts.filter(part => part.type === 'b')) {
      assert.equal(matchLandmark(index, 0, { id: part.id }), entry.id);
    }
    for (const part of placements[entry.id].parts.filter(part => part.type !== 'b')) {
      assert.ok(!entry.buildingIds.includes(part.id));
    }
  }
});

test('Wave 4 models respect their triangle, material and height budgets at every preset', () => {
  const scalable = new Set([
    'palacio-de-cristal-porto', 'she-changes', 'aqueduto-santa-clara-vila-do-conde', 'fortaleza-de-valenca',
  ]);
  for (const record of wave4) {
    if (W264_PLANS[record.id]) continue;
    let lowTriangles;
    for (const quality of ['low', 'medium', 'high', 'ultra']) {
      const object = createLandmark(record.id, { THREE, settings: { quality } });
      try {
        const metrics = measure(object);
        const budget = record.kind === 'set' ? 120_000 : 60_000;
        assert.ok(metrics.triangles > 0 && metrics.triangles <= budget, record.id);
        assert.ok(metrics.materials.size > 0 && metrics.materials.size <= 4, record.id);
        assertHeight(record, metrics);
        if (quality === 'low') lowTriangles = metrics.triangles;
        if (quality === 'ultra' && scalable.has(record.id)) assert.ok(metrics.triangles > lowTriangles, record.id);
      } finally { disposeLandmark(object); }
    }
  }
});

test('pictorial azulejos draw to a disposable procedural canvas at each texture scale', () => {
  const previous = globalThis.OffscreenCanvas;
  const operations = [];
  const canvasContext = new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (key === 'createLinearGradient') return () => ({ addColorStop() {} });
      return () => operations.push(key);
    },
  });
  globalThis.OffscreenCanvas = class {
    getContext() { return canvasContext; }
  };
  class CanvasTexture {
    constructor(canvas) { this.image = canvas; }
    dispose() { this.disposed = true; }
  }
  const adapter = { ...THREE, CanvasTexture };
  try {
    for (const [quality, size] of [['low', 256], ['high', 512]]) {
      const object = createLandmark('sao-bento', { THREE: adapter, settings: { quality } });
      let texture;
      object.traverse(mesh => {
        if (mesh.material?.name === 'landmark.azulejo') texture = mesh.material.map;
      });
      try {
        assert.equal(texture.name, 'landmark.norte.azulejo.sao-bento');
        assert.equal(texture.image.height, size);
        assert.ok(operations.includes('quadraticCurveTo') && operations.includes('strokeRect'));
      } finally { disposeLandmark(object); }
      assert.equal(texture.disposed, true);
    }
  } finally {
    if (previous === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = previous;
  }
});

test('all mapped IDs resolve in the local OSM feature buckets and preserve their coordinates',
  { skip: !existsSync(new URL('../../data/features/0/', import.meta.url)) && 'Local OSM feature buckets absent' }, t => {
    const cache = new Map();
    let checked = 0;
    for (const entry of LANDMARKS.filter(({ id }) => PLACEMENTS[id] && !W249_PLANS[id])) {
      const [e, n] = project(0, entry.lon, entry.lat);
      const hits = readNearby(data, e, n, Math.max(entry.radius, 375), cache);
      const angle = entry.rotationDeg * Math.PI / 180;
      for (const part of PLACEMENTS[entry.id].parts) {
        const source = hits.find(f => f.t === part.type && f.id === part.id);
        assert.ok(source, `${entry.id} OSM ${part.type}/${part.id}`);
        checked++;
        if (!source.rings) continue;
        assert.equal(part.rings.length, source.rings.length);
        for (let ring = 0; ring < source.rings.length; ring++) {
          assert.equal(part.rings[ring].length, source.rings[ring].length);
          for (let i = 0; i < source.rings[ring].length; i++) {
            const [px, pz] = part.rings[ring][i], [ex, ny] = source.rings[ring][i];
            const reconstructedE = e + px * Math.cos(angle) - pz * Math.sin(angle);
            const reconstructedN = n - px * Math.sin(angle) - pz * Math.cos(angle);
            assert.ok(Math.hypot(reconstructedE - ex, reconstructedN - ny) <= .04,
              `${entry.id} ${part.id} vertex ${i} must fit the input footprint within 4 cm`);
          }
        }
      }
    }
    t.diagnostic(`${checked} OSM references resolved across ${cache.size} source cells`);
  });

test('Wave 4 OSM v2 controls resolve and reconstruct mapped rings and lines within four centimetres',
  { skip: !existsSync(new URL('../../data/features-v2/0/', import.meta.url)) && 'Local OSM v2 feature buckets absent' }, t => {
    const cache = new Map();
    let checked = 0, rings = 0, lines = 0;
    for (const entry of wave4) {
      if (W264_PLANS[entry.id]) continue;
      const angle = entry.rotationDeg * Math.PI / 180;
      const [e, n] = project(0, entry.lon, entry.lat);
      const hits = readNearby(dataV2, e, n, Math.max(entry.radius, 375), cache);
      function checkVertices(local, source, id) {
        assert.equal(local.length, source.length, id);
        for (let i = 0; i < source.length; i++) {
          const [x, z] = local[i], [ex, ny] = source[i];
          const a = e + x * Math.cos(angle) - z * Math.sin(angle);
          const b = n - x * Math.sin(angle) - z * Math.cos(angle);
          assert.ok(Math.hypot(a - ex, b - ny) <= .04, `${id} vertex ${i}`);
        }
      }
      for (const part of placements[entry.id].parts) {
        const source = hits.find(f => f.t === part.type && f.id === part.id);
        assert.ok(source, `${entry.id} OSM ${part.type}/${part.id}`);
        assert.equal(entry.buildingIds.includes(part.id), part.type === 'b', entry.id);
        checked++;
        if (source.rings) {
          assert.equal(part.rings.length, source.rings.length);
          for (let i = 0; i < part.rings.length; i++) checkVertices(part.rings[i], source.rings[i], part.id);
          rings += part.rings.length;
        }
        if (source.pts) {
          checkVertices(part.line, source.pts, part.id);
          if (part.profile) {
            assert.deepEqual(part.profile[0].slice(0, 2), part.line[0]);
            assert.deepEqual(part.profile.at(-1).slice(0, 2), part.line.at(-1));
            assert.ok(part.profile.every(point => point.every(Number.isFinite)), entry.id);
          }
          lines++;
        }
      }
    }
    t.diagnostic(`${checked} source IDs, ${rings} rings and ${lines} lines across ${cache.size} v2 cells`);
  });
