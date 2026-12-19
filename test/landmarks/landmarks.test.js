import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/models.js';
import { multiplyMatrices } from '../../client/landmarks/audit/geometry.mjs';
import { ROSARY_THRESHOLD } from '../../client/landmarks/fatima-sanctuary.js';
import { HEADLESS_THREE } from './headless-three.js';

const localThree = process.env.PT1TO1_TEST_THREE;
const THREE = localThree ? await import(pathToFileURL(localThree).href) : HEADLESS_THREE;
const bridgeIds = new Set(['ponte-25-de-abril', 'ponte-vasco-da-gama', 'ponte-dom-luis-i', 'ponte-da-arrabida']);

function stats(root) {
  let triangles = 0, draws = 0, minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
  const materials = new Set();
  root.updateMatrixWorld(true);
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const { geometry, material } = mesh;
    const { position, normal, uv } = geometry.attributes;
    for (const attr of [position, normal, uv]) {
      if (attr) assert.ok(attr.array.every(Number.isFinite), 'Non-finite vertex attribute');
    }
    assert.ok(material?.isMaterial ?? material !== undefined, 'Missing material');
    materials.add(material);
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    const vertexCount = geometry.index?.count ?? position.count;
    assert.equal(vertexCount % 3, 0, 'Triangle list is incomplete');
    triangles += count * vertexCount / 3;
    draws++;
    for (let instance = 0; instance < count; instance++) {
      const matrix = mesh.isInstancedMesh
        ? multiplyMatrices(mesh.matrixWorld.elements, mesh.instanceMatrix.array.subarray(instance * 16, (instance + 1) * 16))
        : mesh.matrixWorld.elements;
      assert.ok(matrix.every(Number.isFinite), 'Non-finite transform');
      const vertices = position.array;
      for (let i = 0; i < vertices.length; i += 3) {
        const [x, y, z] = [vertices[i], vertices[i + 1], vertices[i + 2]];
        const wx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
        const wy = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
        minX = Math.min(minX, wx);
        maxX = Math.max(maxX, wx);
        minY = Math.min(minY, wy);
        maxY = Math.max(maxY, wy);
      }
    }
  });
  return { triangles, draws, height: maxY - minY, minY, maxY, width: maxX - minX, materialCount: materials.size };
}

test('registry has 29 unique and valid mainland locations', () => {
  assert.equal(LANDMARKS.length, 29);
  const seen = new Set();
  for (const entry of LANDMARKS) {
    const { id, name, lat, lon, radius, rotationDeg, mode, heightRef, heightM, match, notes } = entry;
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(!seen.has(id), id);
    seen.add(id);
    assert.ok(Number.isFinite(lat) && lat >= 36.95 && lat <= 42.16, id);
    assert.ok(Number.isFinite(lon) && lon >= -9.56 && lon <= -6.18, id);
    assert.ok(Number.isFinite(radius) && radius > 0, id);
    assert.ok(Number.isFinite(rotationDeg) && Math.abs(rotationDeg) <= 180, id);
    assert.ok(Number.isFinite(heightM) && heightM > 0, id);
    assert.ok(notes.length > 35 && match.names.includes(name), id);
    assert.ok(match.names.every(alias => typeof alias === 'string' && alias.length), id);
    assert.ok(mode === 'replace' || mode === 'structure', id);
    assert.ok(heightRef === 'sea' || heightRef === 'ground', id);
    if (bridgeIds.has(id)) {
      assert.equal(heightRef, 'sea');
      assert.equal(mode, entry.osmIds?.length ? 'replace' : 'structure');
      assert.ok(entry.deckLineIds.length);
      assert.ok(entry.deckLineIds.every(id => !entry.osmIds?.includes(id)));
    }
  }
  assert.equal(LANDMARKS.find(record => record.id === 'monumento-a-luis-de-camoes').mode, 'structure');
});

for (const record of LANDMARKS) {
  test(record.id + ' builds in budget at the reference height', t => {
    const uNight = { value: 0 };
    const start = performance.now();
    const model = createLandmark(record.id, { THREE, uniforms: { uNight } });
    const buildMs = performance.now() - start;
    assert.equal(model.userData.landmark, record.id);
    assert.equal(model.rotation.y, 0);
    const measured = stats(model);
    const triangleBudget = bridgeIds.has(record.id) ? 120_000 : 60_000;
    assert.ok(measured.triangles > 0 && measured.triangles <= triangleBudget, 'Triangle budget exceeded');
    assert.ok(measured.materialCount > 0 && measured.materialCount <= 4, 'Material budget exceeded');
    const height = record.id === 'convento-de-cristo' ? measured.maxY
      : record.id === 'basilica-de-fatima' ? measured.maxY - ROSARY_THRESHOLD : measured.height;
    assert.ok(Math.abs(height / record.heightM - 1) <= 0.15,
      'Measured height ' + height + ' m, expected ' + record.heightM + ' m ±15%');
    if (record.id === 'ponte-25-de-abril') assert.ok(Math.abs(measured.width - 2277) < 0.5);

    let material;
    model.traverse(object => { if (object.isMesh) material = object.material; });
    const shader = { uniforms: {}, fragmentShader: '#include <emissivemap_fragment>' };
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uLandmarkNight, uNight);
    uNight.value = 1;
    assert.equal(shader.uniforms.uLandmarkNight.value, 1);
    assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= clamp\(uLandmarkNight/);
    disposeLandmark(model);

    t.diagnostic(measured.triangles + ' tris, ' + measured.materialCount + ' materials, ' +
      measured.draws + ' meshes, ' + measured.height.toFixed(2) + ' m, build ' + buildMs.toFixed(2) +
      ' ms (' + (localThree ? 'three.js r' + THREE.REVISION : 'headless test double') + ')');
  });
}

test('unknown landmark ids fail before allocating geometry', () => {
  assert.throws(() => createLandmark('missing', { THREE }), /Unknown landmark/);
});

// Heights are above the modelled site datum. Pena and Charola use the
// photographic envelope estimates documented in the landmark NOTES.
const iconControls = [
  ['palacio-da-pena', 35, 350, 950, 38_500, 7_000],
  ['convento-de-cristo-charola', 25.5, 180, 520, 13_000, 6_000],
  ['mosteiro-da-batalha', 36, 250, 700, 60_000, 4_000, 16_000, 40],
  ['convento-de-cristo', 24, 250, 700, 45_000, 3_000, 12_000],
  ['basilica-do-bom-jesus', 38, 220, 650, 25_000, 2_000, 7_000],
  ['torre-da-universidade-de-coimbra', 33.5, 160, 460, 9_000, 2_500],
  ['farol-do-cabo-de-sao-vicente', 28, 180, 580, 7_000, 3_000],
  ['mosteiro-dos-jeronimos', 50, 300, 800, 60_000, 4_000, 16_000, 48],
  ['cristo-rei', 110, 400, 1500, 12_000, 1_200, 4_000, Infinity, 3],
  ['castelo-dos-mouros', 16.4, 250, 700, 30_000, 2_500, 9_000],
];

for (const [id, height, middle, far, nearBudget, farBudget, middleBudget = Infinity,
  nearDrawBudget = Infinity, paletteSize = 4] of iconControls) {
  test(id + ' switches detail in world space while preserving silhouette and floodlights', t => {
    const uNight = { value: 0 };
    const model = createLandmark(id, { THREE, settings: { quality: 'high' }, uniforms: { uNight } });
    const camera = new THREE.Object3D();
    camera.zoom = 1;
    const tile = new THREE.Group();
    tile.position.set(-1800, 0, 2600);
    model.position.set(125, 480, -119);
    model.rotation.y = -0.65;
    tile.add(model);
    tile.updateMatrixWorld(true);
    const [e, h, z] = model.matrixWorld.elements.slice(12, 15);
    const move = distance => {
      camera.position.set(e + distance, h, z);
      camera.updateMatrixWorld(true);
      model.update(camera);
      assert.equal(model.levels.filter(level => level.object.visible).length, 1);
      return model.getCurrentLevel();
    };

    assert.deepEqual(model.levels.map(level => level.distance), [0, middle, far]);
    assert.equal(move(middle - 1), 0);
    const close = stats(model);
    assert.equal(move(middle + 1), 1);
    const medium = stats(model);
    assert.equal(move(middle - 1), 1);
    assert.equal(move(middle * .89), 0);
    assert.equal(move(far + 1), 2);
    const distant = stats(model);
    assert.ok(close.triangles <= nearBudget, 'Near triangle budget exceeded');
    assert.ok(close.draws <= nearDrawBudget, 'Near draw budget exceeded');
    assert.ok(medium.triangles <= middleBudget, 'Middle triangle budget exceeded');
    assert.ok(distant.triangles <= farBudget, 'Far triangle budget exceeded');
    assert.ok(close.triangles > medium.triangles && medium.triangles > distant.triangles);
    for (const tier of [close, medium, distant]) {
      assert.ok(Math.abs((tier.maxY - h) / height - 1) <= .15, 'Height above the site datum');
      assert.ok(Math.abs(tier.minY - close.minY) < .02, 'Foundation moved between LOD levels');
      assert.ok(Math.abs(tier.maxY - close.maxY) <= (id === 'castelo-dos-mouros' ? 1.30 : .15),
        'Crown moved between LOD levels');
      assert.ok(Math.abs(tier.width - close.width) < 1, 'Footprint width changed between LOD levels');
    }

    const materials = new Set();
    const instancedMeshes = [];
    const disposed = [];
    model.traverse(mesh => {
      if (!mesh.isMesh) return;
      const { material } = mesh;
      materials.add(material);
      if (mesh.isInstancedMesh) {
        instancedMeshes.push(mesh);
        const dispose = mesh.dispose.bind(mesh);
        mesh.dispose = () => { disposed.push(mesh); dispose(); };
      }
      const shader = {
        uniforms: {},
        vertexShader: '#include <project_vertex>',
        fragmentShader: '#include <emissivemap_fragment>',
      };
      material.onBeforeCompile(shader);
      mesh.onBeforeRender();
      assert.equal(shader.uniforms.uLandmarkBase.value, h);
      assert.equal(shader.uniforms.uLandmarkNight, uNight);
      assert.match(shader.vertexShader, /instanceMatrix \* landmarkPosition/);
      assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= clamp\(uLandmarkNight/);
    });
    assert.equal(materials.size, paletteSize, 'All levels share the same palette');
    uNight.value = 1;

    const low = createLandmark(id, { THREE, settings: { quality: 'low' } });
    assert.deepEqual(low.levels.map(level => level.distance), [0, middle * .6, far * .6]);
    disposeLandmark(low);
    disposeLandmark(model);
    assert.deepEqual(disposed, instancedMeshes, 'Disposal covers instancing in all tiers');
    t.diagnostic([close, medium, distant].map(tier =>
      `${tier.triangles} tris / ${tier.draws} meshes / ${(tier.maxY - h).toFixed(2)} m above datum`).join(' | '));
  });
}
