import assert from 'node:assert/strict';
import { W342_SURVEY } from '../../client/landmarks/lisboa/w342-survey.js';
import { existsSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { LANDMARKS as WORKER_REGISTRY } from '../../client/landmarks/lisboa/registry.js';
import plugin from '../../client/landmarks/lisboa/plugin.js';
import { CATALOG } from '../../client/landmarks/lisboa/catalog.js';
import { SURVEY } from '../../client/landmarks/lisboa/survey-data.js';
import { WAVE4_CATALOG } from '../../client/landmarks/lisboa/wave4-catalog.js';
import { WAVE7_SURVEY } from '../../client/landmarks/lisboa/wave7-survey-data.js';
import { WAVE8_SURVEY } from '../../client/landmarks/lisboa/wave8-survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { W233_SURVEY } from '../../client/landmarks/lisboa/w233-data.js';
import { collectSurvey, collectWave4Survey } from '../../client/landmarks/lisboa/generate-survey.mjs';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { tileKey } from '../../client/engine/lod.js';
import { regionalMaterials } from '../../client/landmarks/lisboa/materials.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';

const realThree = process.env.PT1TO1_TEST_THREE;
const THREE = realThree ? await import(pathToFileURL(realThree).href) : HEADLESS_THREE;
const qualities = ['low', 'medium', 'high', 'ultra'];

function measure(root) {
  const materials = new Set(), meshes = [], geometries = new Set();
  let triangles = 0, bottom = Infinity, top = -Infinity;
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    meshes.push(mesh);
    const { geometry, material } = mesh;
    geometries.add(geometry);
    assert.ok(material?.isMaterial ?? Boolean(material), 'A procedural material is missing');
    materials.add(material);
    for (const attr of Object.values(geometry.attributes)) {
      assert.ok(attr.array.every(Number.isFinite), geometry.type + ': non-finite attribute');
    }
    const vertices = geometry.attributes.position.array;
    const vertexCount = geometry.index?.count ?? vertices.length / 3;
    assert.equal(vertexCount % 3, 0);
    const instances = mesh.isInstancedMesh ? mesh.count : 1;
    triangles += instances * vertexCount / 3;
    mesh.updateMatrix();
    for (let j = 0; j < instances; j++) {
      const m = mesh.isInstancedMesh ? mesh.instanceMatrix.array.subarray(j * 16, j * 16 + 16) : mesh.matrix.elements;
      assert.ok(m.every(Number.isFinite), 'Non-finite instance transform');
      for (let i = 0; i < vertices.length; i += 3) {
        const height = m[1] * vertices[i] + m[5] * vertices[i + 1] + m[9] * vertices[i + 2] + m[13];
        bottom = Math.min(bottom, height);
        top = Math.max(top, height);
      }
    }
  });
  return { triangles, height: top - bottom, bottom, top, meshes, materials, geometries };
}

test('registry covers the required sites and additional regional landmarks', () => {
  assert.equal(LANDMARKS, WORKER_REGISTRY);
  assert.equal(LANDMARKS.length, 153);
  assert.equal(Object.keys(SURVEY).length, 50);
  assert.equal(Object.keys(WAVE4_SURVEY).length, 42);
  const seaLevel = new Set(['farol-do-bugio', 'telecabine-lisboa', 'boca-do-inferno', 'elevador-da-boca-do-vento']);
  const replacements = new Map(), ids = new Set();
  for (const record of LANDMARKS) {
    const { id, name, lat, lon, radius, rotationDeg, mode, heightM, match, footprint, heightRef, osmIds } = record;
    assert.ok(Object.isFrozen(record));
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!ids.has(id));
    ids.add(id);
    assert.equal(zoneForLonLat(lon, lat), 0);
    assert.ok(lat > 38.4 && lat < 39 && lon > -9.5 && lon < -8.85);
    assert.ok(radius >= 12 && radius < (id === 'telecabine-lisboa' ? 650 : 300));
    assert.ok(Number.isFinite(rotationDeg) && Math.abs(rotationDeg) <= 180);
    assert.ok(Number.isFinite(heightM) && heightM > 0);
    assert.ok(match.names.includes(name));
    assert.ok(Object.isFrozen(osmIds));
    assert.equal(mode, osmIds.length ? 'replace' : 'structure');
    assert.equal(heightRef, seaLevel.has(id) ? 'sea' : 'ground');
    assert.ok(footprint.width > 0 && footprint.depth > 0);
    for (const osmId of osmIds) {
      assert.ok(Number.isSafeInteger(osmId) && osmId !== 0);
      assert.ok(!replacements.has(osmId), osmId + ': shared replacement ID');
      replacements.set(osmId, id);
    }
  }
  assert.deepEqual([...ids], [...Object.keys(CATALOG), ...Object.keys(WAVE4_CATALOG),
    ...[...WAVE7_SURVEY, ...WAVE8_SURVEY].map(record => record.id),
    ...Object.keys(W233_SURVEY).filter(id => !(id in CATALOG)),
    ...W342_SURVEY.map(record => record.id)]);
});

for (const record of LANDMARKS) {
  test(record.id + ' has finite geometry, valid resources and an in-budget height in all presets', t => {
    const uNight = { value: 0 };
    const results = [];
    for (const quality of qualities) {
      const started = performance.now();
      const root = createLandmark(record.id, { THREE, settings: { quality }, uniforms: { uNight } });
      const buildMs = performance.now() - started;
      assert.equal(root.userData.landmark, record.id);
      assert.equal(root.rotation.y, 0);
      assert.deepEqual(root.position.toArray(), [0, 0, 0]);
      const info = measure(root);
      assert.ok(info.triangles > 0 && info.triangles <= 60_000, 'Triangles: ' + info.triangles);
      assert.ok(info.materials.size > 0 && info.materials.size <= (record.id === 'farol-do-cabo-da-roca' ? 5 : 4));
      assert.ok(Math.abs(info.height / record.heightM - 1) <= 0.10,
        quality + ': ' + info.height + ' m outside 10% of ' + record.heightM + ' m');
      for (const material of info.materials) {
        const shader = { uniforms: {}, fragmentShader: '#include <emissivemap_fragment>' };
        material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.uLandmarkNight, uNight);
        assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= clamp\(uLandmarkNight/);
        uNight.value = 1;
        assert.equal(shader.uniforms.uLandmarkNight.value, 1);
        uNight.value = 0;
      }
      disposeLandmark(root);
      if (!realThree) {
        assert.ok([...info.materials].every(m => m.disposed));
        assert.ok([...info.geometries].every(g => g.disposed));
        assert.ok(info.meshes.filter(m => m.isInstancedMesh).every(m => m.disposed));
      }
      results.push({ q: quality, tris: info.triangles, height: +info.height.toFixed(2), mats: info.materials.size,
        renderObjects: info.meshes.length, buildMs: +buildMs.toFixed(2) });
    }
    t.diagnostic(JSON.stringify(results));
  });
}

test('survey reconstruction resolves every OSM feature, ring and replacement ID', {
  skip: !existsSync('data/features/0') && 'The national OSM feature buckets are absent',
}, async t => {
  const found = await collectSurvey();
  assert.deepEqual(found, SURVEY);
  const unique = new Set(Object.values(found).flatMap(entry => entry[3].map(p => p.type + ':' + p.id)));
  t.diagnostic(unique.size + ' OSM features, ' + LANDMARKS.slice(0, 50).reduce((n, r) => n + r.osmIds.length, 0) + ' building IDs');
});

test('Wave 4 reconstructs all surveyed geometries and replaces exact v2 building IDs', {
  skip: !existsSync('data/features-v2/0') && 'The v2 national feature buckets are absent',
}, async t => {
  const survey = await collectWave4Survey();
  assert.deepEqual(survey, WAVE4_SURVEY);
  const indexed = indexLandmarkRegistries([WORKER_REGISTRY]);
  const controls = new Set();
  let buildings = 0;
  for (const [id, [, , , parts]] of Object.entries(survey)) {
    const record = LANDMARKS.find(entry => entry.id === id);
    const [x, y] = project(0, record.lon, record.lat);
    assert.ok(parts.filter(p => p.type === 'b').every(part => record.osmIds.includes(part.id)), id);
    for (const part of parts) {
      controls.add(part.type + ':' + part.id);
      if (part.type !== 'b') continue;
      assert.equal(matchLandmark(indexed, 0, { id: part.id, centroid: [x, y], tags: {} }), id);
      buildings++;
    }
    assert.equal(matchLandmark(indexed, 0, { id: 0, centroid: [x, y], tags: { name: record.name } }), '');
  }
  t.diagnostic(controls.size + ' v2 features, ' + buildings + ' exact building replacements');
});

test('W26 discovers the module and assigns every landmark to its unique anchor tile', async () => {
  assert.equal(plugin.id, 'landmarks-lisboa');
  assert.equal(plugin.order, 70);
  const sources = await loadLandmarkSources();
  const newIds = new Set(Object.keys(WAVE4_CATALOG));
  const newOsmIds = new Set(LANDMARKS.filter(item => newIds.has(item.id)).flatMap(item => item.osmIds));
  for (const source of sources) {
    if (!source || source.createLandmark === createLandmark) continue;
    for (const landmark of source.LANDMARKS) {
      assert.ok(!newIds.has(landmark.id), landmark.id + ': duplicate registry ID');
      if (zoneForLonLat(landmark.lon, landmark.lat) !== 0) continue;
      for (const osmId of landmark.buildingIds ?? landmark.osmIds ?? []) {
        assert.ok(!newOsmIds.has(osmId), osmId + ': a neighbouring landmark replaces the same building');
      }
    }
  }
  const { entries, byTile } = indexLandmarks(sources);
  for (const r of LANDMARKS) {
    const [e, n] = project(0, r.lon, r.lat);
    const key = tileKey(0, 0, ...tileOf(0, e, n));
    assert.equal(entries.get(r.id)?.create, createLandmark);
    assert.equal(byTile.get(key).filter(item => item.id === r.id).length, 1);
  }
});

test('the cableway spans both terminals and the Almada lift keeps its upper walkway', () => {
  const [, , , parts] = WAVE4_SURVEY['telecabine-lisboa'];
  assert.equal(parts.filter(p => p.role === 'pylon').length, 9);
  const cableway = LANDMARKS.find(r => r.id === 'telecabine-lisboa');
  assert.ok(cableway.footprint.width >= 1230 && cableway.footprint.width < 1260);
  const lift = createLandmark('elevador-da-boca-do-vento', { THREE, groundZ: 0 });
  try {
    const info = measure(lift);
    assert.ok(Math.abs(info.bottom - 1.6) < 1e-4);
    assert.ok(Math.abs(info.top - 51.6) < 1e-4);
  } finally {
    disposeLandmark(lift);
  }
});

test('surveyed coastal and hillside models use separate site grades in world mode', () => {
  for (const [id, depth] of [
    ['ericeira-igreja-e-arriba', 25],
    ['castelo-de-sesimbra', 23],
    ['santuario-da-peninha', 14],
    ['miradouro-de-santa-luzia', 3],
  ]) {
    const root = createLandmark(id, { THREE, settings: { quality: 'high' }, groundZ: 68 });
    try {
      const { bottom, top } = measure(root);
      assert.ok(Number.isFinite(bottom) && bottom <= -depth, id + ' is missing site relief');
      assert.ok(Number.isFinite(top) && top > 0, id + ' has an invalid skyline');
    } finally {
      disposeLandmark(root);
    }
  }
});

test('the Regaleira gallery models a 27 m well and world placement uses the surveyed elevations', () => {
  const survey = W233_SURVEY['quinta-da-regaleira'];
  const gallery = createLandmark('quinta-da-regaleira', { THREE });
  const world = createLandmark('quinta-da-regaleira', { THREE, groundZ: survey.groundM });
  try {
    assert.ok(Math.abs(measure(gallery).bottom + 27) < 1e-5);
    assert.ok(Math.abs(measure(world).bottom - survey.parts[0].foot) < 1e-5);
    assert.ok(Math.abs(measure(world).top - survey.parts.find(part => part.role === 'well').rim) < .02);
  } finally {
    disposeLandmark(gallery);
    disposeLandmark(world);
  }
});

test('unknown landmark IDs throw before model allocation', () => {
  assert.throws(() => createLandmark('missing', { THREE }), /Unknown regional landmark/);
});

test('procedural materials paint and dispose their own canvas textures', () => {
  const paints = [];
  const paintContext = {
    fillRect: () => paints.push('rect'), strokeRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
    closePath() {}, fill: () => paints.push('path'), ellipse() {}, quadraticCurveTo() {},
    arc() {}, stroke() {}, save() {}, restore() {}, rotate() {}, translate() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: pixels => {
      assert.equal(pixels.data[3], 255);
      paints.push('stone');
    },
  };
  class CanvasTexture {
    constructor(canvas) { this.canvas = canvas; }
    dispose() { this.disposed = true; }
  }
  const savedDocument = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => paintContext }) };
  try {
    const palette = ['lioz', 'azulejo', 'tile', 'ceramic'];
    const materials = regionalMaterials({ ...THREE, CanvasTexture }, palette, { value: 0 });
    const meshes = palette.map(key => ({ isMesh: true, material: materials[key], geometry: { dispose() {} } }));
    assert.ok(meshes.every(mesh => mesh.material.map instanceof CanvasTexture));
    assert.ok(paints.includes('stone') && paints.includes('rect') && paints.includes('path'));
    disposeLandmark({ traverse: fn => meshes.forEach(fn) });
    assert.ok(meshes.every(mesh => mesh.material.map.disposed));
  } finally {
    if (savedDocument === undefined) delete globalThis.document;
    else globalThis.document = savedDocument;
  }
});
