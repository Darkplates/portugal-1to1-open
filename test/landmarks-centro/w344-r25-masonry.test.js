import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { createLandmark, disposeLandmark } from '../../client/landmarks/centro/index.js';
import { fortificationFinish } from '../../client/landmarks/centro/w344-round25-masonry.js';
import { patchMaterial } from '../../client/sky/chunks.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';

const targets = [
  'arco-de-almedina', 'castelo-da-lousa', 'castelo-de-abrantes', 'castelo-de-almourol',
  'castelo-de-castelo-novo', 'castelo-de-linhares-da-beira', 'castelo-de-longroiva', 'castelo-de-marialva',
  'castelo-de-monsanto', 'castelo-de-ourem', 'castelo-de-penela', 'castelo-de-pinhel', 'castelo-de-pombal',
  'castelo-de-porto-de-mos', 'castelo-de-rodao', 'castelo-de-sortelha', 'castelo-de-torres-novas',
  'castelo-de-torres-vedras', 'castelo-do-sabugal', 'castelo-mendo', 'castelo-rodrigo', 'conimbriga',
  'fortaleza-de-peniche', 'forte-de-santa-catarina-figueira', 'forte-de-sao-miguel-arcanjo',
  'forte-sao-joao-baptista-berlenga', 'muralhas-e-portas-de-trancoso', 'paco-dos-condes-de-ourem',
  'porta-romana-de-idanha-a-velha', 'portas-do-sol-santarem', 'torre-de-anto', 'torre-de-dornes',
  'torre-de-menagem-da-guarda',
];
const protectedSites = [
  'castelo-e-muralhas-de-obidos', 'castelo-de-montemor-o-velho', 'castelo-de-leiria',
  'castelo-de-belmonte', 'fortaleza-de-almeida', 'se-da-guarda', 'se-de-viseu', 'se-velha-de-coimbra',
  'mosteiro-de-alcobaca', 'igreja-sao-joao-baptista-tomar', 'catedral-de-idanha-a-velha',
  'torre-de-centum-cellas', 'torre-das-cabacas', 'torre-do-relogio-de-almeida', 'torre-sineira-da-se-de-leiria',
];
const THREE = {
  ...HEADLESS_THREE,
  MeshStandardMaterial: class extends HEADLESS_THREE.MeshStandardMaterial {
    isMeshStandardMaterial = true;
    customProgramCacheKey() { return 'upstream-fixture'; }
  },
  DataTexture: class {
    constructor(data, width, height) { this.image = { data, width, height }; }
    disposals = 0;
    dispose() { this.disposals++; }
  },
};

function context(three = THREE, quality = 'high') {
  const ctx = { THREE: three, settings: { quality }, uniforms: { uNight: { value: 0.6 } } };
  ctx.services = { sky: { patchMaterial: material => patchMaterial(material, ctx) } };
  return ctx;
}

function shaderFor(material, library) {
  const shader = {
    uniforms: {},
    vertexShader: library?.vertexShader ?? '#include <common>\n#include <project_vertex>\n#include <worldpos_vertex>',
    fragmentShader: library?.fragmentShader ?? '#include <common>\n#include <map_fragment>\n#include <emissivemap_fragment>',
  };
  material.onBeforeCompile(shader);
  return shader;
}

function snapshot(root) {
  const hash = createHash('sha256');
  const geometryIds = new Map(), materials = new Set();
  let triangles = 0, draws = 0;
  root.traverse(node => {
    if (!node.isMesh) return;
    const { geometry, material, count, instanceMatrix } = node;
    materials.add(material);
    if (!geometryIds.has(geometry)) geometryIds.set(geometry, geometryIds.size);
    const vertices = geometry.index?.count ?? geometry.attributes.position.count;
    hash.update(JSON.stringify([geometryIds.get(geometry), node.position.toArray(), node.rotation.y,
      node.visible, vertices, material.name, count]));
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      hash.update(name);
      hash.update(attribute.array);
    }
    if (geometry.index?.array) hash.update(geometry.index.array);
    if (instanceMatrix) hash.update(instanceMatrix.array);
    triangles += vertices / 3 * (count ?? 1);
    if (vertices) draws++;
  });
  return { digest: hash.digest('hex'), triangles, draws, materials };
}

function appearance(materials, id) {
  let covered = 0;
  for (const material of materials) {
    const finish = fortificationFinish(id, material.name);
    const key = material.customProgramCacheKey();
    assert.equal(key.includes('/centro-coursed-stone-r170-v1'), Boolean(finish), `${id} ${material.name}`);
    if (!finish) continue;
    const shader = shaderFor(material);
    assert.ok(shader.uniforms.uCentroStoneMap.value.mipmaps.length > 1);
    assert.notEqual(shader.uniforms.uCentroStoneMap.value, material.map);
    assert.ok(shader.uniforms.uLandmarkNight.value > 0);
    covered++;
  }
  return covered;
}

test('all audited places preserve geometry, instances, material names and draws at every tier', () => {
  const plain = { ...THREE, DataTexture: undefined };
  for (const id of targets) {
    for (const tier of [undefined, 0, 1, 2]) {
      const old = createLandmark(id, context(plain), tier);
      const next = createLandmark(id, context(), tier);
      try {
        assert.equal(next.userData.landmark, id);
        const { materials, ...candidate } = snapshot(next);
        const { materials: oldMaterials, ...baseline } = snapshot(old);
        assert.deepEqual(candidate, baseline, `${id}, tier ${tier}`);
        assert.equal(materials.size, oldMaterials.size);
        assert.ok(appearance(materials, id) > 0, `Missing wall finish at ${id}`);
      } finally {
        disposeLandmark(old);
        disposeLandmark(next);
      }
    }
  }
});

test('existing masonry, protected sites and independent civic towers keep their shaders', () => {
  for (const id of protectedSites) {
    const model = createLandmark(id, context(), 0);
    try { assert.equal(appearance(snapshot(model).materials, id), 0); }
    finally { disposeLandmark(model); }
  }
  assert.equal(fortificationFinish('mosteiro-da-batalha', 'landmark.lioz'), undefined);
  assert.equal(fortificationFinish('convento-de-cristo', 'landmark.lioz'), undefined);
});

test('regional stone follows the main masonry and preserves other materials', () => {
  const observed = [
    ['castelo-mendo', 'landmark.granite', 'granite'],
    ['castelo-de-longroiva', 'landmark.sandstone', 'granite'],
    ['castelo-de-almourol', 'landmark.granite', 'limestone'],
    ['castelo-de-almourol', 'landmark.mourosGranite', undefined],
    ['forte-sao-joao-baptista-berlenga', 'landmarks-centro.pinkGranite', 'pinkGranite'],
    ['forte-sao-joao-baptista-berlenga', 'landmark.granite', 'granite'],
    ['castelo-da-lousa', 'landmark.granite', 'schist'],
    ['castelo-da-lousa', 'landmark.lioz', 'limestone'],
    ['torre-de-dornes', 'landmarks-centro.schist', 'schist'],
    ['torre-de-dornes', 'landmarks-centro.whitewash', undefined],
    ['castelo-de-rodao', 'landmarks-centro.schist', 'quartzite'],
    ['castelo-de-rodao', 'landmark.granite', 'granite'],
    ['castelo-de-porto-de-mos', 'landmarks-centro.glazedGreen', undefined],
    ['paco-dos-condes-de-ourem', 'landmarks-centro.brick', undefined],
    ['forte-de-sao-miguel-arcanjo', 'landmark.glass', undefined],
  ];
  for (const [id, material, finish] of observed) assert.equal(fortificationFinish(id, material), finish);
});

test('masonry chains the sky and floodlight hooks and releases the final texture lease', async () => {
  const threePath = process.env.PT1TO1_TEST_THREE;
  const three = threePath ? await import(pathToFileURL(threePath).href) : THREE;
  const standard = three.ShaderLib?.standard;
  const first = createLandmark('castelo-de-rodao', context(three, 'medium'), 0);
  const second = createLandmark('castelo-da-lousa', context(three, 'medium'), 0);
  let firstDisposed = false, secondDisposed = false;
  try {
    const material = [...snapshot(first).materials].find(m => m.name === 'landmarks-centro.schist');
    const existingMap = material.map;
    const shader = shaderFor(material, standard);
    assert.match(material.customProgramCacheKey(), /\|portugal-sky-1\/centro-coursed-stone-r170-v1$/);
    assert.match(shader.vertexShader, /instanceMatrix \* centroCoursePosition/);
    assert.match(shader.vertexShader, /mat3\(modelMatrix\) \* centroCoursePosition.xyz/);
    assert.match(shader.fragmentShader, /textureGrad\(uCentroStoneMap, centroUV, centroGradX, centroGradY\)/);
    assert.match(shader.fragmentShader, /1\.0 - smoothstep\(0\.48, 0\.66, centroUpright\)/);
    assert.match(shader.fragmentShader, /mix\(diffuseColor.rgb, centroStone, centroWall\)/);
    assert.match(shader.fragmentShader, /#include <map_fragment>/);
    assert.match(shader.fragmentShader, /portugalFogDensity/);
    assert.match(shader.fragmentShader, /uLandmarkNight/);
    assert.equal(shader.uniforms.uCentroStonePattern.value[2], 1);
    const map = shader.uniforms.uCentroStoneMap.value;
    assert.equal(material.map, existingMap);

    const wall = [...snapshot(second).materials].find(m => m.name === 'landmark.granite');
    const ctx = context(three, 'medium');
    patchMaterial(wall, ctx);
    const other = shaderFor(wall, standard);
    assert.match(wall.customProgramCacheKey(), /\/centro-coursed-stone-r170-v1\|portugal-sky-1$/);
    assert.equal(other.uniforms.uCentroStoneMap.value, map);
    assert.equal(other.uniforms.uCentroStonePattern.value[1], 1.16);
    assert.match(other.fragmentShader, /portugalFogDensity/);

    let releases = 0;
    map.addEventListener?.('dispose', () => { releases++; });
    const disposed = () => map.disposals ?? releases;
    disposeLandmark(first);
    firstDisposed = true;
    assert.equal(disposed(), 0);
    disposeLandmark(second);
    secondDisposed = true;
    assert.equal(disposed(), 1);
  } finally {
    if (!firstDisposed) disposeLandmark(first);
    if (!secondDisposed) disposeLandmark(second);
  }
});
