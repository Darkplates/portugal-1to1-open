import { gapEntries, gapParts } from '../../client/landmarks/centro/w344-r12-data.js';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { LANDMARKS as NATIONAL } from '../../client/landmarks/registry.js';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { FOOTPRINTS } from '../../client/landmarks/centro/footprints.js';
import plugin from '../../client/landmarks/centro/plugin.js';
import { indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { tileKey } from '../../client/engine/lod.js';
import { readFeatures } from '../../client/landmarks/centro/survey.mjs';
import { WAVE4_SURVEY } from '../../client/landmarks/centro/wave4-index.js';
import { WAVE7_SURVEY } from '../../client/landmarks/centro/wave7-survey-data.js';
import { WAVE8_SURVEY } from '../../client/landmarks/centro/wave8-survey-data.js';
import { W237_SURVEY } from '../../client/landmarks/centro/w237-data.js';
import { W265_SURVEY } from '../../client/landmarks/centro/w265-data.js';
import { W273_SURVEY } from '../../client/landmarks/centro/w273-data.js';
import { W288_SURVEY } from '../../client/landmarks/centro/w288-data.js';
import { loadDependencies, matchLandmark } from '../../pipeline/bake/inputs.js';
import { project, tileOf } from '../../shared/geo.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';

const local = process.env.PT1TO1_TEST_THREE;
const THREE = local ? await import(pathToFileURL(local).href) : HEADLESS_THREE;
const quality = ['low', 'medium', 'high', 'ultra'];

function measure(model) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const materials = new Set();
  let triangles = 0, draws = 0;
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    materials.add(mesh.material);
    draws++;
    const position = mesh.geometry.attributes.position;
    for (const attr of Object.values(mesh.geometry.attributes)) {
      assert.equal(attr.count, position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    if (mesh.material.vertexColors) assert.equal(mesh.geometry.attributes.color.count, position.count);
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    const verticesPerInstance = mesh.geometry.index?.count ?? position.count;
    assert.equal(verticesPerInstance % 3, 0);
    triangles += count * verticesPerInstance / 3;
    mesh.updateMatrix();
    for (let i = 0; i < count; i++) {
      const m = mesh.isInstancedMesh ? mesh.instanceMatrix.array.subarray(i * 16, i * 16 + 16) : mesh.matrix.elements;
      assert.ok(m.every(Number.isFinite));
      for (let j = 0; j < position.array.length; j += 3) {
        const [x, y, z] = position.array.subarray(j, j + 3);
        for (let axis = 0; axis < 3; axis++) {
          const value = m[axis] * x + m[axis + 4] * y + m[axis + 8] * z + m[axis + 12];
          min[axis] = Math.min(min[axis], value);
          max[axis] = Math.max(max[axis], value);
        }
      }
    }
  });
  return { triangles, draws, materials, min, max, height: max[1] - min[1] };
}

const wave4 = new Set(WAVE4_SURVEY.map(record => record.id));
const later = new Set([...WAVE7_SURVEY, ...WAVE8_SURVEY].map(record => record.id));
const additions = Object.keys(W265_SURVEY).filter(id => !wave4.has(id));
const dams = Object.keys(W273_SURVEY);
const w288 = Object.keys(W288_SURVEY);

test('registry is worker-safe, immutable and disjoint from the other regions', async () => {
  const { LANDMARKS: registry } = await import('../../client/landmarks/centro/registry.js');
  assert.equal(registry, LANDMARKS);
  assert.ok(Object.isFrozen(registry));
  assert.equal(registry.length, 148);
  assert.equal(registry.length - gapEntries.length - wave4.size - later.size - additions.length - dams.length - w288.length, 39);
  const legacy=registry.slice(0,-gapEntries.length);
  assert.deepEqual(registry.slice(legacy.length).map(r=>r.id),gapEntries.map(r=>r.id));
  assert.deepEqual(legacy.slice(-25, -10).map(record => record.id), WAVE8_SURVEY.map(record => record.id));
  assert.deepEqual(legacy.slice(-10, -7).map(record => record.id), additions);
  assert.deepEqual(legacy.slice(-7, -4).map(record => record.id), dams);
  assert.deepEqual(legacy.slice(-4).map(record => record.id), w288);
  assert.ok(wave4.size >= 40);
  assert.deepEqual(plugin.selftest(), { ok: true, count: registry.length });
  const seen = new Set(NATIONAL.map(entry => entry.id));
  const buildings = new Set(NATIONAL.flatMap(entry => entry.osmIds ?? []));
  for (const region of ['lisboa', 'norte', 'sul', 'ilhas']) {
    const { LANDMARKS: regional } = await import(`../../client/landmarks/${region}/registry.js`);
    for (const entry of regional) {
      seen.add(entry.id);
      if (entry.zone === 0 || entry.zone === undefined) {
        for (const id of entry.osmIds ?? []) buildings.add(id);
      }
    }
  }
  for (const record of registry) {
    const { id, name, lat, lon, radius, heightM, rotationDeg, osmIds, sourceIds, mode } = record;
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!seen.has(id), id);
    seen.add(id);
    assert.ok(record.match.names.includes(name));
    assert.ok(lat > 39 && lat < 41 && lon > -9.6 && lon < -6.8, id);
    assert.ok([heightM, radius].every(value => Number.isFinite(value) && value > 0), id);
    assert.ok(Number.isFinite(rotationDeg) && Math.abs(rotationDeg) <= 180, id);
    assert.equal(mode, osmIds.length ? 'replace' : 'structure', id);
    assert.deepEqual(osmIds, [...sourceIds.filter(([type]) => type === 'b').map(([, id]) => id),
      ...(record.reviewedBuildingIds ?? [])]);
    assert.ok(Object.isFrozen(osmIds));
    for (const id of osmIds) {
      assert.ok(Number.isSafeInteger(id) && id !== 0 && !buildings.has(id));
      buildings.add(id);
    }
  }
  assert.ok(NATIONAL.find(record => record.id === 'torre-da-universidade-de-coimbra').osmIds.includes(115574903));
  assert.throws(() => createLandmark('unknown', { THREE }), RangeError);
  assert.equal(getLandmarkParts('constructor'), undefined);
});

for (const record of LANDMARKS.filter(record => !Object.hasOwn(W237_SURVEY, record.id) &&
  !Object.hasOwn(W265_SURVEY, record.id) && !dams.includes(record.id) && !w288.includes(record.id))) {
  test(record.id + ' builds in budget across presets', t => {
    let high;
    let previous = 0;
    const triangleCounts = [];
    const night = { value: 0 };
    for (const preset of quality) {
      const start = performance.now();
      const model = createLandmark(record.id, { THREE, settings: { quality: preset }, uniforms: { uNight: night } });
      const elapsed = performance.now() - start;
      const metrics = measure(model);
      const budget = record.kind === 'building' ? 60_000 : 120_000;
      assert.ok(metrics.triangles > 0 && metrics.triangles <= budget, preset + ' triangle budget');
      assert.ok(metrics.materials.size > 0 && metrics.materials.size <= 4, preset + ' material budget');
      assert.ok(metrics.triangles >= previous, preset + ' detail decreased');
      // Surveyed foundations descend below the anchor on sloping terrain.
      const aboveGrade=metrics.height-(gapParts.get(record.id)?.[0].foundation??0);
      assert.ok(Math.abs(aboveGrade / record.heightM - 1) <= 0.1,
        preset + ' height ' + metrics.height.toFixed(2) + ' m vs ' + record.heightM + ' m');
      assert.equal(model.userData.landmark, record.id);
      for (const material of metrics.materials) {
        const shader = { uniforms: {}, fragmentShader: '#include <emissivemap_fragment>' };
        material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.uLandmarkNight, night);
        assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= clamp\(uLandmarkNight/);
      }
      if (preset === 'high') high = { ...metrics, elapsed };
      triangleCounts.push(metrics.triangles);
      previous = metrics.triangles;
      disposeLandmark(model);
    }
    t.diagnostic(high.triangles + ' tris, ' + high.draws + ' meshes, ' + high.materials.size +
      ' materials, ' + high.height.toFixed(2) + ' m, ' + high.elapsed.toFixed(2) + ' ms build');
    if (wave4.has(record.id)) t.diagnostic(`triangle counts by preset ${triangleCounts.join(' / ')}`);
  });
}

test('the bridge uses the surveyed offset crossing and scale', () => {
  const parts = FOOTPRINTS['ponte-pedro-e-ines'];
  assert.equal(parts[0].path.length, 4);
  const model = createLandmark('ponte-pedro-e-ines', { THREE });
  const { min, max } = measure(model);
  assert.ok(Math.abs(max[0] - min[0] - 274.5) < 4);
  disposeLandmark(model);
});

test('the fort follows the ground datum and the surveyed lantern fits on the terrace', () => {
  const id = 'forte-de-sao-miguel-arcanjo';
  assert.equal(LANDMARKS.find(r => r.id === id).heightRef, 'ground');
  const [fort, light] = getLandmarkParts(id);
  const ring = fort.rings[0];
  for (const x of [light.x - 1.67, light.x, light.x + 1.67]) {
    for (const z of [light.z - 1.67, light.z, light.z + 1.67]) {
      let inside = false;
      for (let i = 0; i < ring.length; i++) {
        const [a,b] = ring[i], [u,v] = ring[(i+1) % ring.length];
        if ((b > z) !== (v > z) && x < a + (u-a)*(z-b)/(v-b)) inside = !inside;
      }
      assert.ok(inside);
    }
  }
  const model = createLandmark(id, { THREE, groundZ: 0 });
  assert.equal(model.position.y, 0);
  assert.ok(measure(model).max[1] <= 13.01);
  disposeLandmark(model);
});

function auditExtract(featureRoot, records, checkPlacement) {
  test(`landmark sources and replacement IDs exist in ${featureRoot}`,
    { skip: !existsSync(featureRoot + '/0') && 'National feature extract unavailable' }, async t => {
    let checked = 0, vertices = 0, maxError = 0;
    for (const record of records) {
      const [x, y] = project(0, record.lon, record.lat);
      const radians = record.rotationDeg * Math.PI / 180;
      const c = Math.cos(radians), s = Math.sin(radians);
      const extent = record.radius + 3;
      const bounds = [x - extent, y - extent, x + extent, y + extent];
      const sourceKeys = new Map(record.sourceIds.map(([type, id], i) => [`${type}:${id}`, getLandmarkParts(record.id)[i]]));
      const checkVertex = ([u, v], [e, n]) => {
        const error = Math.hypot(x + u * c - v * s - e, y - u * s - v * c - n);
        assert.ok(error < 0.02, `${record.id} vertex error ${error.toFixed(5)} m`);
        maxError = Math.max(maxError, error);
        vertices++;
      };
      for await (const feature of readFeatures(bounds, featureRoot)) {
        const key = `${feature.t}:${feature.id}`;
        if (!sourceKeys.has(key)) continue;
        const part = sourceKeys.get(key);
        sourceKeys.delete(key);
        checked++;
        if (checkPlacement && part.rings) {
          assert.equal(part.rings.length, feature.rings.length);
          part.rings.forEach((ring, i) => {
            assert.equal(ring.length, feature.rings[i].length);
            ring.forEach((point, j) => checkVertex(point, feature.rings[i][j]));
          });
        }
        if (checkPlacement && feature.pts) {
          assert.equal(part.path.length, feature.pts.length);
          part.path.forEach(([u, , v], i) => checkVertex([u, v], feature.pts[i]));
        }
        if (checkPlacement && feature.t === 'p') checkVertex([part.x, part.z], [feature.x, feature.y]);
        if (!sourceKeys.size) break;
      }
      assert.equal(sourceKeys.size, 0, record.id + ': ' + [...sourceKeys.keys()].join(', '));
    }
    t.diagnostic(checked + ' source features verified');
    if (checkPlacement) t.diagnostic(`${vertices} surveyed vertices, ${(maxError * 100).toFixed(2)} cm maximum placement error`);
  });
}

auditExtract('data/features', LANDMARKS.filter(record => !wave4.has(record.id) && !later.has(record.id) && !gapParts.has(record.id) &&
  !Object.hasOwn(W237_SURVEY, record.id) && !dams.includes(record.id)), false);
auditExtract('data/features-v2', LANDMARKS.filter(record => wave4.has(record.id) || gapParts.has(record.id)), true);

test('Alcobaça includes the church, west front, cloister and separately surveyed kitchen chimney', () => {
  const id = 'mosteiro-de-alcobaca';
  const parts = getLandmarkParts(id);
  const church = parts.find(part => part.role === 'alcobaca-church');
  assert.ok(Math.abs(church.d - 106) < 4, 'nave and chancel run more than 100 m');
  assert.equal(parts.filter(part => part.role === 'alcobaca-front').length, 2);
  assert.ok(parts.some(part => part.role === 'cloister'));
  const kitchen = parts.find(part => part.role === 'kitchen');
  const chimney = parts.find(part => part.role === 'chimney');
  assert.ok(Math.hypot(kitchen.x - chimney.x, kitchen.z - chimney.z) < 8);
  assert.ok(chimney.y + chimney.h > kitchen.y + kitchen.h);
});

test('engine anchors and the bake resolve every Wave 4 and W344 addition and signed replacement ID', async t => {
  const { entries, byTile } = indexLandmarks(await loadLandmarkSources());
  const { landmarkIndex } = await loadDependencies({ terrain: 'none' });
  const tileRoot = 'data/tiles-v2/0/0';
  let replacements = 0, tiles = 0;
  for (const id of [...wave4,...gapParts.keys()]) {
    const mounted = entries.get(id);
    assert.ok(mounted, id);
    const [tx, ty] = tileOf(0, mounted.e, mounted.n);
    assert.ok(byTile.get(tileKey(0, 0, tx, ty))?.includes(mounted), id);
    if (existsSync(tileRoot)) {
      assert.ok(existsSync(`${tileRoot}/${tx}/${ty}.bin.gz`), `${id} has an L0 anchor tile`);
      tiles++;
    }
    for (const osmId of mounted.osmIds) {
      assert.equal(matchLandmark(landmarkIndex, 0, { id: osmId, centroid: [mounted.e, mounted.n], tags: {} }), id);
      replacements++;
    }
  }
  t.diagnostic(`${wave4.size+gapParts.size} engine entries, ${tiles} v2 anchor tiles, ${replacements} bake replacements`);
});

test('Berlenga crossing follows the surveyed chain to the higher island steps', () => {
  const record = LANDMARKS.find(entry => entry.id === 'forte-sao-joao-baptista-berlenga');
  assert.equal(record.heightRef, 'sea');
  const parts = getLandmarkParts(record.id);
  assert.equal(parts.filter(part => part.role === 'berlenga-arch').length, 4);
  const finalFlight = parts.find(part => part.id === 441500447);
  assert.ok(finalFlight.path.some(([, y]) => y > 40));
  const links = parts.filter(part => part.path).map(part => part.path);
  const remaining = links.slice(1);
  const reachable = [...links[0]];
  while (remaining.length) {
    const index = remaining.findIndex(path => path.some(point => reachable.some(other =>
      Math.hypot(point[0] - other[0], point[2] - other[2]) < 0.05)));
    assert.ok(index >= 0, 'disconnected approach feature');
    reachable.push(...remaining.splice(index, 1)[0]);
  }
});

test('Fórum railings track the baked deck grades above the canal', () => {
  const parts = getLandmarkParts('pontes-do-forum-aveiro');
  assert.equal(parts.length, 4);
  for (const part of parts) {
    assert.ok(part.deckPath.length > part.path.length);
    const top = Math.max(...part.deckPath.map(([, y]) => y));
    assert.ok(top - Math.max(...part.path.map(([, y]) => y)) > 2.8);
  }
});
