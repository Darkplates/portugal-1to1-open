import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { loadLandmarkSources, indexLandmarks } from '../../client/engine/landmarks.js';
import { loadDependencies, matchLandmark } from '../../pipeline/bake/inputs.js';
import { countTriangles, createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { foundations } from '../../client/landmarks/sul/wall-foundation-data.js';
import plugin from '../../client/landmarks/sul/plugin.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { layouts as wave7Layouts } from '../../client/landmarks/sul/wave7-survey.js';
import { entries as wave8Entries, layouts as wave8Layouts } from '../../client/landmarks/sul/wave8-survey.js';
import { wave9Layouts } from '../../client/landmarks/sul/wave9-survey.js';
import { layouts as wave30Layouts } from '../../client/landmarks/sul/w234-plans.js';
import { plans as w240Plans } from '../../client/landmarks/sul/w240-plans.js';
import { plans as w263Plans } from '../../client/landmarks/sul/w263-plans.js';
import { plans as w287Plans } from '../../client/landmarks/sul/w287-plans.js';
import { plans as w345Plans } from '../../client/landmarks/sul/w345-plans.js';
import { featurePoints, readNearby } from '../../client/landmarks/sul/survey.mjs';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { bridgeForLine, bridgeGradeProfile, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { build as buildDeckGround } from '../../client/landmarks/norte/build.js';

class Color extends HEADLESS_THREE.Color {
  constructor(value) { super(); this.setHex(value); }
  setHex(value) { this.value = value; return this; }
}
class StandardMaterial extends HEADLESS_THREE.MeshStandardMaterial {
  constructor(options) {
    super(options);
    this.isMeshStandardMaterial = true;
    this.color = new Color(options.color);
    this.emissive = new Color(0);
  }
}
class Shape extends HEADLESS_THREE.Shape {
  constructor(points) { super(points); this.holes = []; }
}
const path = process.env.PT1TO1_TEST_THREE;
const THREE = path ? await import(pathToFileURL(path).href) : {
  ...HEADLESS_THREE, Color, MeshStandardMaterial: StandardMaterial, Shape, Path: HEADLESS_THREE.Shape, DoubleSide: 2,
};
const presets = ['low', 'medium', 'high', 'ultra'];

test('Tavira stone deck meshes and boarding heights meet both baked approaches', t => {
  const file = new URL('../../data/tiles-v8/0/0/83/-551.bin.gz', import.meta.url);
  if (!existsSync(file)) return t.skip('Tavira L0 absent');
  const tile = decodeTile(gunzipSync(readFileSync(file)));
  const id = 'ponte-antiga-de-tavira', profile = bridgeGradeProfile(id);
  const { axis } = bridgeForLine(0, 171894084);
  const south = tile.roads.find(({ id }) => id === 171894073);
  const north = tile.roads.find(({ id }) => id === 171894077);
  const model = createLandmark(id, { THREE, settings: { quality: 'high' } });
  try {
    let paving;
    model.traverse(mesh => { if (mesh.material?.name === 'landmarks-sul.bridgePaving') paving = mesh; });
    assert.ok(paving);
    const xyz = paving.geometry.attributes.position.array;
    const { decks } = buildDeckGround(tile).data;
    for (const [station, height, road, index] of [
      [...profile[0], south, 1], [...profile.at(-1), north, north.z.length - 1],
    ]) {
      assert.ok(Math.abs(height - road.z[index]) < .3);
      assert.ok(xyz.some((x, i) => i % 3 === 0 && Math.abs(x - station) < .001 && Math.abs(xyz[i + 1] - height) < .001));
      const candidates = decks.flatMap(deck => Array.from(deck.z).filter((_, i) =>
        Math.abs(bridgeStation(axis, tile.originX + deck.pts[2 * i], tile.originY + deck.pts[2 * i + 1]) - station) < .04));
      assert.ok(candidates.some(h => Math.abs(h - height) < .12), String([station, height, candidates]));
    }
    assert.ok(Math.max(...Array.from(xyz).filter((_, i) => i % 3 === 1)) > profile[0][1] + 1);
  } finally { disposeLandmark(model); }
});

function bounds(root) {
  let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], meshes = 0;
  const materials = new Set();
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { geometry, material } = mesh;
    const { position, normal, uv } = geometry.attributes;
    for (const attr of [position, normal, uv]) {
      if (attr) assert.ok(attr.array.every(Number.isFinite), 'Non-finite vertex attribute');
    }
    meshes++;
    materials.add(material);
    mesh.updateMatrix();
    const copies = mesh.isInstancedMesh ? mesh.count : 1;
    for (let instance = 0; instance < copies; instance++) {
      const m = mesh.isInstancedMesh
        ? mesh.instanceMatrix.array.subarray(instance * 16, (instance + 1) * 16) : mesh.matrix.elements;
      assert.ok(m.every(Number.isFinite), 'Non-finite matrix');
      const values = position.array;
      for (let i = 0; i < values.length; i += 3) {
        let [x, y, z] = [values[i], values[i + 1], values[i + 2]];
        if (!path && mesh.rotation.x) {
          [y, z] = [y * Math.cos(mesh.rotation.x) - z * Math.sin(mesh.rotation.x),
            y * Math.sin(mesh.rotation.x) + z * Math.cos(mesh.rotation.x)];
        }
        const point = [m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
        min = min.map((v, k) => Math.min(v, point[k]));
        max = max.map((v, k) => Math.max(v, point[k]));
      }
    }
  });
  return { min, max, meshes, materials };
}

test('registry covers the legacy and current surveyed sites', async () => {
  assert.equal(Object.keys(WAVE4_SURVEY).length, 40);
  assert.equal(Object.keys(wave7Layouts).length, 12);
  assert.equal(wave8Entries.length, 13);
  const newLayouts = Object.fromEntries(wave8Entries.map(({ id }) => [id, wave8Layouts[id]]));
  assert.equal(Object.keys(wave30Layouts).length, 9);
  const surveys = { ...SURVEY, ...WAVE4_SURVEY, ...wave7Layouts, ...newLayouts, ...wave9Layouts,
    ...wave30Layouts, ...w240Plans, ...w263Plans, ...w287Plans, ...w345Plans };
  assert.equal(LANDMARKS.length, 154);
  const neighbours = await Promise.all(['.', 'lisboa', 'centro', 'norte', 'ilhas'].map(
    region => import('../../client/landmarks/' + region + '/registry.js'),
  ));
  const otherIds = new Set(neighbours.flatMap(({ LANDMARKS }) => LANDMARKS.map(row => row.id)));
  // The tier-1 survey also records two national models shown in the gallery.
  assert.equal(Object.keys(SURVEY).filter(id => !otherIds.has(id)).length, 36);
  assert.equal(Object.keys(surveys).filter(id => !otherIds.has(id)).length, 154);
  const otherBuildings = new Set(neighbours.flatMap(({ LANDMARKS }) => LANDMARKS.flatMap(
    row => row.lon > -12 ? row.osmIds ?? [] : [],
  )));
  const seen = new Set(), buildings = new Set();
  for (const row of LANDMARKS) {
    const location = surveys[row.id];
    assert.ok(location, 'Missing survey for ' + row.id);
    assert.match(row.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!seen.has(row.id), row.id);
    assert.ok(!otherIds.has(row.id), 'Duplicate landmark ID: ' + row.id);
    seen.add(row.id);
    assert.ok(row.lat >= 36.97 && row.lat <= 39.43, row.id);
    assert.ok(row.lon >= -9.0 && row.lon <= -7.05, row.id);
    assert.ok(Number.isFinite(row.radius) && row.radius > 0, row.id);
    assert.ok(Math.abs(row.rotationDeg) <= 180, row.id);
    assert.ok(row.heightM > 0 && row.notes && row.match.names.includes(row.name), row.id);
    assert.ok(['sea', 'ground'].includes(row.heightRef), row.id);
    assert.equal(row.mode, row.osmIds.length ? 'replace' : 'structure', row.id);
    for (const id of row.osmIds) {
      assert.ok(Number.isSafeInteger(id) && id && !buildings.has(id), String(id));
      buildings.add(id);
      assert.ok(Object.values(location.parts).some(part => part.osm[0] === 'b' && part.osm[1] === id) ||
        row.reviewedBuildingIds?.includes(id),
        row.id + ' has no surveyed building ' + id);
      if (!SURVEY[row.id]) assert.ok(!otherBuildings.has(id), 'Duplicate building replacement: ' + id);
    }
  }
});

for (const row of LANDMARKS) {
  test(row.id + ' builds in budget at the reference height for all four presets', t => {
    const uNight = { value: 0 };
    const counts = [];
    for (const quality of presets) {
      const start = performance.now();
      const root = createLandmark(row.id, { THREE, settings: { quality }, uniforms: { uNight } });
      const elapsed = performance.now() - start;
      const measured = bounds(root);
      // Wave 8 replacement heights use the surveyed ground datum. On sloping
      // sites the foundation extends down to the local terrain at the toe.
      let height = (wave8Layouts[row.id] || w345Plans[row.id] || row.id === 'se-de-evora' || row.id === 'paco-ducal-vila-vicosa') && row.heightRef === 'ground'
        ? measured.max[1] : measured.max[1] - measured.min[1];
      if (foundations[row.id] || ['forte-da-ponta-da-bandeira', 'castelo-de-loule'].includes(row.id)) {
        // The reference height predates the surveyed foundations. Test the
        // registered envelope in that datum and check the rendered crest.
        // The R24 audit separately fits the production toes to v10 terrain.
        const survey = createLandmark(row.id, { THREE, settings: { quality }, rawFoundations: true });
        try {
          const previous = bounds(survey);
          assert.ok(Math.abs(previous.max[1] - measured.max[1]) <= 1.3, row.id + ' crest');
          height = (wave8Layouts[row.id] || w345Plans[row.id]) && row.heightRef === 'ground'
            ? previous.max[1] : previous.max[1] - previous.min[1];
        } finally { disposeLandmark(survey); }
      }
      const count = countTriangles(root);
      assert.equal(root.userData.landmark, row.id);
      assert.equal(root.userData.detail, presets.indexOf(quality));
      assert.equal(root.rotation.y, 0);
      assert.ok(count > 0 && count <= 60_000, quality + ' triangle count ' + count);
      const materialLimit = ['capela-de-nossa-senhora-da-rocha', 'loios-e-palacio-cadaval',
        'forte-de-santo-antonio-de-belixe', 'santuario-do-senhor-jesus-da-piedade'].includes(row.id) ? 5 : 4;
      assert.ok(measured.materials.size > 0 && measured.materials.size <= materialLimit, quality + ' material count');
      if (!wave30Layouts[row.id] && !w240Plans[row.id] && !w263Plans[row.id] && !w287Plans[row.id]) {
        assert.ok(Math.abs(height / row.heightM - 1) <= 0.1,
          quality + ' measured height ' + height.toFixed(2) + ' m, expected ' + row.heightM + ' m ±10%');
      }
      if (quality === 'high') {
        t.diagnostic(count + ' triangles, ' + measured.meshes + ' batches, ' + measured.materials.size +
          ' materials, ' + height.toFixed(2) + ' m, ' + elapsed.toFixed(2) + ' ms build');
      }
      if (row.id === 'ponte-internacional-do-guadiana') assert.equal(measured.max[0] - measured.min[0], 666);
      if (row.id === 'ponte-antiga-de-tavira') assert.ok(Math.abs(measured.max[0] - measured.min[0] - 92.94) < 0.1);
      for (const material of measured.materials) {
        assert.ok(material);
        const shader = {
          uniforms: {},
          vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
          fragmentShader: '#include <common>\n#include <color_fragment>\n#include <emissivemap_fragment>',
        };
        material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.uLandmarkNight, uNight);
        assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= clamp\(uLandmarkNight/);
        if (material.name === 'landmarks-sul.rocha-cliff') {
          assert.match(shader.vertexShader, /vLsCliff = vec3\(uv\.x, position\.y, uv\.y\)/);
          assert.match(shader.fragmentShader, /diffuseColor\.rgb \*= lsCliffTone\(vLsCliff\)/);
        }
      }
      const night = { value: 1 };
      Object.assign(uNight, night);
      disposeLandmark(root);
      counts.push(count);
    }
    assert.ok(counts[0] <= counts[2] && counts[2] <= counts[3], 'Quality scale regressed');
  });
}

test('local building replacements and extracted survey features resolve in OSM buckets', async t => {
  const directory = 'data/features';
  try { await access(directory + '/0'); } catch (error) {
    if (error.code === 'ENOENT') return t.skip('Local OSM feature buckets are absent');
    throw error;
  }
  const expected = new Set(), found = new Set();
  for (const [id, location] of Object.entries(SURVEY)) {
    const radius = Math.max(100, Math.hypot(location.width, location.depth) / 2 + 20);
    const parts = Object.values(location.parts).filter(part => part.osm[0] !== 'w').map(part => part.osm.join(':'));
    const missing = new Set(parts.filter(key => !found.has(key)));
    parts.forEach(key => expected.add(key));
    if (!missing.size) continue;
    for await (const feature of readNearby(directory, ...project(0, location.lon, location.lat), radius)) {
      const key = feature.t + ':' + feature.id;
      if (!missing.delete(key)) continue;
      found.add(key);
      if (!missing.size) break;
    }
    assert.equal(missing.size, 0, id + ' is missing OSM features: ' + [...missing]);
  }
  assert.deepEqual(found, expected);
  t.diagnostic(found.size + ' extracted OSM feature references, including ' +
    LANDMARKS.filter(row => SURVEY[row.id]).reduce((n, row) => n + row.osmIds.length, 0) +
    ' tier-1 building replacements');
});

test('tier-2 survey vertices round-trip to the original national v2 OSM features', async t => {
  const directory = 'data/features-v2';
  try { await access(directory + '/0'); } catch (error) {
    if (error.code === 'ENOENT') return t.skip('Local v2 OSM feature buckets are absent');
    throw error;
  }
  let count = 0, vertices = 0, maxError = 0;
  for (const [id, location] of Object.entries(WAVE4_SURVEY)) {
    const [e, n] = project(0, location.lon, location.lat);
    const angle = location.yaw * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const expected = new Map(Object.values(location.parts).map(part => [part.osm.join(':'), part]));
    for await (const feature of readNearby(directory, e, n, location.radius + 100)) {
      const key = feature.t + ':' + feature.id;
      const part = expected.get(key);
      if (!part) continue;
      const originalRings = feature.rings ?? [featurePoints(feature)];
      assert.equal(part.rings.length, originalRings.length, id);
      for (const [index, points] of part.rings.entries()) {
        assert.equal(points.length, originalRings[index].length, id);
        for (const [i, [x, z, y]] of points.entries()) {
          const [originalE, originalN] = originalRings[index][i];
          const error = Math.hypot(e + x * c - z * s - originalE, n - x * s - z * c - originalN);
          maxError = Math.max(maxError, error);
          assert.ok(error < 0.013 && Number.isFinite(y), `${id} ${key}: ${error} m`);
          vertices++;
        }
      }
      expected.delete(key);
      count++;
      if (!expected.size) break;
    }
    assert.equal(expected.size, 0, id + ' is missing OSM features: ' + [...expected.keys()]);
  }
  t.diagnostic(`${count} OSM references, ${vertices} vertices, ${maxError.toFixed(4)} m maximum plan error`);
});

test('baker imports every tier-2 anchor and matches each signed replacement ID', async t => {
  const { landmarks, landmarkIndex } = await loadDependencies({ terrain: 'none' });
  let count = 0;
  for (const row of LANDMARKS.filter(row => WAVE4_SURVEY[row.id])) {
    const entry = landmarks.find(landmark => landmark.id === row.id);
    assert.ok(entry, row.id);
    const center = project(0, row.lon, row.lat);
    assert.deepEqual([entry.x, entry.y], center);
    for (const id of row.osmIds) {
      assert.equal(matchLandmark(landmarkIndex, 0, { id, centroid: [0, 0], tags: {} }), row.id);
      count++;
    }
    if (row.mode === 'structure') {
      assert.equal(matchLandmark(landmarkIndex, 0, { id: 0, centroid: center, tags: { name: row.name } }), '');
    }
  }
  t.diagnostic(`${count} signed replacement IDs matched through the baker’s registry loader`);
});

test('W26 discovers the landmark plugin and indexes the surveyed anchor tiles', async () => {
  assert.equal(plugin.id, 'landmarks-sul');
  assert.equal(plugin.order, 70);
  assert.ok(plugin.selftest({ THREE }).ok);
  const sources = await loadLandmarkSources(async (id, file) => {
    if (id !== plugin.id) return null;
    return import('../../client/landmarks/sul/' + file);
  });
  const { entries, byTile } = indexLandmarks(sources);
  assert.ok(entries.has('templo-romano-de-evora') && entries.has('farol-do-cabo-de-sao-vicente'));
  for (const { id } of LANDMARKS) assert.equal(entries.get(id)?.create, createLandmark, id);
  assert.ok(byTile.size >= 24);
  assert.throws(() => createLandmark('unregistered', { THREE }), RangeError);
});

test('Almendres places 95 individual granite monoliths reproducibly', () => {
  const first = createLandmark('cromeleque-dos-almendres', { THREE });
  const second = createLandmark('cromeleque-dos-almendres', { THREE });
  try {
    // Each irregular stone is now a connected surface in shared
    // batches. Count disjoint vertex sets across the two materials.
    for(const [tier,{object}] of first.levels.entries()){
      const parents=new Map();
      function find(v){
        if(!parents.has(v))parents.set(v,v);
        if(parents.get(v)!==v)parents.set(v,find(parents.get(v)));
        return parents.get(v);
      }
      for(const [j,mesh] of object.children.entries()){
        const p=mesh.geometry.attributes.position.array;
        assert.deepEqual(p,second.levels[tier].object.children[j].geometry.attributes.position.array);
        const key=i=>p[i]+','+p[i+1]+','+p[i+2];
        for(let i=0;i<p.length;i+=9){
          const a=find(key(i));
          for(const k of [3,6])parents.set(find(key(i+k)),a);
        }
      }
      assert.equal(new Set([...parents.keys()].map(find)).size,95);
    }
  } finally {
    disposeLandmark(first);
    disposeLandmark(second);
  }
});

test('Serpa caps the surveyed wall without filling its central open area', () => {
  const root = createLandmark('muralhas-e-aqueduto-de-serpa', { THREE });
  try {
    const stone = root.levels[0].object.children.find(node => !node.isInstancedMesh && node.material?.name === 'landmark.sandstone');
    const triangles = stone.geometry.attributes.position.array;
    let upward = 0;
    for (let i = 0; i < triangles.length; i += 9) {
      const [ax, , az, bx, , bz, cx, , cz] = triangles.subarray(i, i + 9);
      const area = (cz - az) * (bx - ax) - (bz - az) * (cx - ax);
      if (Math.abs(area) < 1e-5) continue;
      const u = (bx * cz - bz * cx) / area;
      const v = (cx * az - cz * ax) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) assert.fail('Capped city centre instead of its walls');
      upward += area < 0 ? 1 : 0;
    }
    assert.ok(upward > 100, 'Wall end caps are missing');
  } finally {
    disposeLandmark(root);
  }
});

test('Benagil has an open skylight through its geometric ceiling', () => {
  const root = createLandmark('algar-de-benagil', { THREE });
  try {
    const rock = root.children.find(node => node.name === 'Benagil chamber and skylight');
    const points = rock.geometry.attributes.position.array;
    function crosses(x, z) {
      for (let i = 0; i < points.length; i += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = points.subarray(i, i + 9);
        const determinant = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (Math.abs(determinant) < 1e-8) continue;
        const a = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / determinant;
        const b = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / determinant;
        const c = 1 - a - b;
        if (Math.min(a, b, c) >= 0 && a * ay + b * by + c * cy >= 16) return true;
      }
      return false;
    }
    assert.equal(crosses(0, 0), false);
    assert.equal(crosses(14, 0), true);
  } finally {
    disposeLandmark(root);
  }
});
