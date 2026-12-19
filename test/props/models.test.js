import assert from 'node:assert/strict';
import test from 'node:test';
import { pointPropModel } from '../../client/heritage/point-claims.js';
import { CAR_MODELS, LAMP_MODELS, POINT_MODELS, STREET_MODELS, TREE_MODELS, linearRGB } from '../../client/props/catalog.js';
import { MAX_CROWN_CARDS, WOODLAND_CARDS } from '../../client/props/crown-foliage.js';
import { buildCrownLeafAtlas, CROWN_ATLAS_SIDE, WOODLAND_ATLAS_SIDE } from '../../client/props/crown-leaf-atlas.js';
import { LISBON_TREE_MIX } from '../../client/props/lisbon-trees.js';
import { createPropModels } from '../../client/props/models.js';
import { HERITAGE_MODELS } from '../../client/props/heritage-models.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES } from '../../client/props/trees.js';
import { FIELD_MODELS } from '../../client/props/field-layout.js';
import { TEA_MODEL } from '../../client/props/field-canopies.js';
import { HORTA_DEPTH, HORTA_MODELS, HORTA_WIDTH } from '../../client/props/hortas.js';
import { MONTADO_FAR, MONTADO_MODELS } from '../../client/props/montado.js';
import { YARD_MODELS } from '../../client/props/yards.js';
import { EVENT, eventsOnDay } from '../../client/events/calendar.js';
import { floweringMaterial, isJacarandaBatch } from '../../client/events/plugin.js';

class BufferGeometry {
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  setIndex(indices) { this.index = new Float32BufferAttribute(indices, 1); }
  computeBoundingBox() { this.computedBox = true; }
  computeBoundingSphere() { this.computedSphere = true; }
}
class Float32BufferAttribute {
  constructor(values, itemSize) {
    this.array = Float32Array.from(values);
    this.itemSize = itemSize;
    this.count = values.length / itemSize;
  }
}
class MeshStandardMaterial {
  constructor(options) { this.options = options; }
  clone() { return new MeshStandardMaterial(this.options); }
  customProgramCacheKey() { return this.onBeforeCompile?.toString() ?? ''; }
}
const THREE = { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial };
const corners = geometry => geometry.index?.array ??
  Array.from({ length: geometry.attributes.position.count }, (_, i) => i);

test('street geometry spends upper-tier headroom without changing lower tiers or far batches', t => {
  // The feather palm has its own budget in palm-fronds.test.js.
  globalThis.PORTUGAL_PALM_FRONDS = 0;
  t.after(() => { delete globalThis.PORTUGAL_PALM_FRONDS; });
  const settings = { quality: 'low' };
  const models = createPropModels({ THREE, settings });
  const legacy = createPropModels({ THREE });
  const keys = ['plane', 'jacaranda', 'oak', 'palm', 'bench', 'bollard', 'tree-planter',
    'waste-basket', 'bus-shelter', 'bus-stcp', 'bus-regional', 'lamp-modern'];
  assert.deepEqual(Object.keys(models), Object.keys(legacy));
  for (const key of keys) {
    settings.quality = 'low';
    const base = models[key].geometry, far = models[key + '@far'].geometry;
    assert.deepEqual(base, legacy[key].geometry, key);
    assert.deepEqual(far, legacy[key + '@far'].geometry, key);
    settings.quality = 'medium';
    assert.equal(models[key].geometry, base, key);
    settings.quality = 'high';
    const high = models[key].geometry;
    settings.quality = 'ultra';
    const ultra = models[key].geometry;
    assert.equal(models[key + '@far'].geometry, far, key);
    assert.ok(corners(high).length > corners(base).length, key);
    assert.ok(corners(ultra).length >= corners(high).length, key);
    assert.ok(corners(high).length <= 2 * corners(base).length, key);
    assert.ok(corners(ultra).length <= 4 * corners(base).length, key);
    for (const geometry of [high, ultra]) {
      assert.deepEqual(Object.keys(geometry.attributes), Object.keys(base.attributes), key);
      assert.ok(geometry.attributes.position.array.every(Number.isFinite), key);
    }
    settings.quality = 'high';
    assert.equal(models[key].geometry, high, key);
    settings.quality = 'low';
    assert.equal(models[key].geometry, base, key);
  }
});

test('all procedural models have finite geometry, unit normals and a cheaper far variant', context => {
  const models = createPropModels({ THREE });
  const names = new Set([...Object.values(TREE_MODELS), ...Object.values(POINT_MODELS),
    ...LISBON_TREE_MIX, ...CAR_MODELS, ...LAMP_MODELS, ...STREET_MODELS, ...Object.values(FIELD_MODELS), TEA_MODEL, ...YARD_MODELS, 'orange-laden',
    ...Object.values(HORTA_MODELS).flat(), ...Object.keys(HERITAGE_MODELS)]);
  const owner = 'chafariz-praca-da-rainha';
  const aliases = ['fountain', 'fountain-wall', 'fountain-wall-limestone']
    .flatMap(name => [name, name + '@far']);
  for (const name of aliases) assert.equal(models[pointPropModel(owner, name)], models[name]);
  assert.equal(Object.keys(models).length, (names.size + MONTADO_MODELS.length) * 2 + 1 + aliases.length);
  assert.equal(new Set(Object.values(models).map(model => model.material)).size, 10);
  let minTris = Infinity;
  let maxTris = 0;
  let farMin = Infinity;
  let farMax = 0;
  for (const name of names) {
    const full = models[name];
    const far = models[name + '@far'];
    assert.equal(full.material, far.material);
    assert.ok(full.material.options.vertexColors);
    const fullTris = corners(full.geometry).length / 3;
    const farTris = corners(far.geometry).length / 3;
    assert.ok(farTris > 0 && farTris < fullTris, name + ' far detail');
    const usualMax = name === 'orange-laden' ? 810 : name === 'lemon' ? 700 : name.startsWith('horta-') ? 850 : 500;
    const max = usualMax + (full.geometry.attributes.aCrownLeaf ? 2 * MAX_CROWN_CARDS : 0);
    assert.ok(fullTris <= max, name + ' triangle count: ' + fullTris);
    minTris = Math.min(minTris, fullTris);
    maxTris = Math.max(maxTris, fullTris);
    farMin = Math.min(farMin, farTris);
    farMax = Math.max(farMax, farTris);
    for (const { geometry } of [full, far]) {
      assert.ok(geometry.computedBox && geometry.computedSphere);
      const { position, normal, color, aPaint, aLampGlass } = geometry.attributes;
      assert.equal(position.count, normal.count);
      assert.equal(position.count, color.count);
      assert.equal(corners(geometry).length % 3, 0);
      assert.ok(position.array.every(Number.isFinite), name);
      assert.ok(color.array.every(channel => channel >= 0 && channel <= 1), name);
      for (let i = 0; i < normal.array.length; i += 3) {
        const [nx, ny, nz] = normal.array.subarray(i, i + 3);
        assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-6, name);
      }
      if (CAR_MODELS.includes(name)) {
        assert.equal(aPaint.count, position.count);
        assert.ok(aPaint.array.includes(0) && aPaint.array.includes(1));
      } else {
        assert.equal(aPaint, undefined);
      }
      if (LAMP_MODELS.includes(name)) {
        assert.equal(aLampGlass.count, position.count);
        assert.ok(aLampGlass.array.includes(0) && aLampGlass.array.includes(1));
      } else {
        assert.equal(aLampGlass, undefined);
      }
    }
  }
  context.diagnostic(`${names.size} models, full LOD ${minTris}–${maxTris} triangles, `
    + `far LOD ${farMin}–${farMax} triangles`);
});

test('citrus crowns carry six-sided fruit within 12 cm at the largest tree scale, with none in far LOD', () => {
  const models = createPropModels({ THREE });
  for (const [model, hex, count, faces] of [
    ['orange', 0xe89335, 8, 12], ['orange-laden', 0xe89335, 24, 24], ['lemon', 0xe5c940, 24, 24],
  ]) {
    const rgb = linearRGB(hex).map(Math.fround);
    for (const suffix of ['', '@far']) {
      const { color, position } = models[model + suffix].geometry.attributes;
      const fruit = [];
      for (let i = 0; i < color.array.length; i += 3) {
        if (rgb.every((channel, k) => color.array[i + k] === channel)) fruit.push(...position.array.subarray(i, i + 3));
      }
      const floatsPerFruit = faces * 9;
      assert.equal(fruit.length, suffix ? 0 : count * floatsPerFruit);
      for (let i = 0; i < fruit.length; i += floatsPerFruit) {
        const vertices = new Map();
        for (let j = i; j < i + floatsPerFruit; j += 3) {
          const point = fruit.slice(j, j + 3);
          vertices.set(point.join(), point);
        }
        assert.equal(vertices.size, faces === 24 ? 14 : 8, 'hexagonal sections and two poles');
        for (const a of vertices.values()) for (const b of vertices.values()) {
          assert.ok(Math.hypot(...a.map((value, k) => value - b[k])) * 1.26 <= .12, model);
        }
      }
    }
  }
});

test('hortas fit their clearance box with raised rows, greens and optional taller cane frames', () => {
  const models = createPropModels({ THREE });
  for (const [open, framed] of Object.values(HORTA_MODELS)) for (const name of [open, framed]) {
    const near = models[name].geometry.attributes.position.array;
    assert.ok(near.every((v, i) => i % 3 === 1 ||
      Math.abs(v) <= (i % 3 === 0 ? HORTA_WIDTH : HORTA_DEPTH) / 2));
    const heights = near.filter((_, i) => i % 3 === 1);
    assert.ok(heights.includes(Math.fround(.13)));
    assert.ok(heights.some(y => y > .68 && y < 1.2));
    assert.equal(heights.some(y => y > 1.5), name === framed);
  }
});

test('yard fig crowns stay broader than their scaled height at both LODs, within their clearance', () => {
  const models = createPropModels({ THREE });
  for (const name of ['fig', 'fig@far']) {
    const points = models[name].geometry.attributes.position.array;
    const xs = points.filter((_, i) => i % 3 === 0);
    const ys = points.filter((_, i) => i % 3 === 1);
    assert.ok(Math.max(...xs) - Math.min(...xs) > Math.max(...ys) * 1.20);
    assert.ok(points.every((value, i) => i % 3 === 1 || Math.abs(value) < 2.25));
  }
});

test('montado shares its closed canopy proxy and keeps harvested cork as a separate near mesh', () => {
  const models = createPropModels({ THREE });
  const proxy = models[MONTADO_FAR + '@far'];
  const mid = models[MONTADO_MODELS[0] + '@far'];
  assert.equal(proxy.geometry.attributes.position.count / 3, 12);
  assert.equal(mid.geometry.attributes.position.count / 3, 18);
  for (const name of MONTADO_MODELS) {
    assert.equal(models[name + '@far'], mid);
    assert.equal(models[name].material, proxy.material);
    assert.ok(models[name].geometry.attributes.position.count / 3 <= 252);
  }
  const surfaces = name => models[name].geometry.attributes.aTreeSurface.array;
  const cork = models['montado-cork'].geometry.attributes.color.array;
  const stripped = models['montado-cork-stripped'].geometry.attributes.color.array;
  assert.notDeepEqual(cork.slice(0, 3), stripped.slice(0, 3));
  assert.equal(surfaces('montado-cork')[0], -1);
  assert.equal(surfaces('montado-cork-stripped')[0], -1);
});

test('car material applies instance colour to the paint mask only', () => {
  const models = createPropModels({ THREE });
  const shader = { vertexShader: 'void main() {\n#include <color_vertex>\n}' };
  models.hatchback.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /attribute float aPaint/);
  assert.match(shader.vertexShader, /#include <color_vertex>/);
  assert.match(shader.vertexShader, /#ifdef USE_INSTANCING_COLOR\s*vColor.xyz = mix\(color.xyz, vColor.xyz, aPaint\)/);
  assert.equal(models.bench.material.onBeforeCompile, undefined);
});

test('both W26 jacaranda batches mark only their green canopy for W48 bloom', () => {
  const models = createPropModels({ THREE });
  for (const name of ['jacaranda', 'jacaranda@far']) {
    const { geometry } = models[name];
    assert.ok(isJacarandaBatch({ isInstancedMesh: true, userData: { meshKey: `prop.${name}` } }));
    const { aJacarandaFoliage: mask, aCrownLight: light, position, color } = geometry.attributes;
    assert.equal(mask.itemSize, 1);
    assert.equal(mask.count, position.count);
    assert.deepEqual(new Set(mask.array), new Set([0, 1]));
    for (let i = 0; i < mask.count; i++) {
      const [r, g, b] = color.array.subarray(i * 3, i * 3 + 3);
      assert.equal(mask.array[i], g > r && g > b ? 1 : 0, `${name} vertex ${i}`);
      assert.equal(mask.array[i], Number(light.array[i] > 0));
    }
    const indices = corners(geometry);
    for (let i = 0; i < indices.length; i += 3) {
      assert.equal(mask.array[indices[i]], mask.array[indices[i + 1]], 'all face corners share the mask');
      assert.equal(mask.array[indices[i]], mask.array[indices[i + 2]], 'all face corners share the mask');
    }
  }
  assert.equal(models.olive.geometry.attributes.aJacarandaFoliage, undefined);
});

test('indexed near crowns preserve every corner attribute, including the winter branches', () => {
  for (const [name, leafOut] of [['plane', 0.3], ['holm-oak', 0]]) {
    const mesh = new Mesh();
    TREES[name](mesh, false);
    const indexed = mesh.toGeometry(THREE, 'aCrownLight', leafOut);
    mesh.indexSmoothVertices = false;
    const expanded = mesh.toGeometry(THREE, 'aCrownLight', leafOut);
    assert.ok(indexed.attributes.position.count < expanded.attributes.position.count / 2);
    for (const [key, { array, itemSize }] of Object.entries(indexed.attributes)) {
      for (const [i, index] of indexed.index.array.entries()) {
        assert.deepEqual(array.subarray(index * itemSize, (index + 1) * itemSize),
          expanded.attributes[key].array.subarray(i * itemSize, (i + 1) * itemSize), key);
      }
    }
  }
});

function dot(a, b) {
  return a.reduce((sum, component, axis) => sum + component * b[axis], 0);
}

function faceNormal(a, b, c) {
  const [x, y, z] = b.map((value, axis) => value - a[axis]);
  const [u, v, w] = c.map((value, axis) => value - a[axis]);
  const cross = [y * w - z * v, z * u - x * w, x * v - y * u];
  const length = Math.hypot(...cross);
  assert.ok(length > 0, 'crown triangles should have nonzero area');
  return cross.map(component => component / length);
}

test('crown surfaces share outward normals and have bounded facet angles in both LODs', context => {
  const models = createPropModels({ THREE });
  const maximumAngles = [0, 0];
  const streetAngles = {};
  for (const [name, { geometry }] of Object.entries(models)) {
    const { position, normal, aCrownLight, aCrownLeaf } = geometry.attributes;
    if (name.startsWith('montado-')) continue; // The montado aliases and canopy proxies have a dedicated check.
    const key = name.replace(/@far$/, '');
    const isTree = LISBON_TREE_MIX.includes(key) || Object.values(TREE_MODELS).includes(key) || YARD_MODELS.includes(key) || key === 'orange-laden';
    if (!isTree || name.startsWith('palm')) {
      assert.equal(aCrownLight, undefined, name);
      continue;
    }
    assert.equal(aCrownLight.count, position.count, name);
    const vertices = new Map(), edges = new Map();
    const far = Number(name.endsWith('@far'));
    let minLight = 1, maxLight = 0, minY = Infinity, maxY = -Infinity;
    const indices = corners(geometry);
    for (let i = 0; i < indices.length; i += 3) {
      if (aCrownLeaf?.array[4 * indices[i] + 3] === 2) continue;
      if (!aCrownLight.array[indices[i]]) continue;
      const points = [indices[i], indices[i + 1], indices[i + 2]].map(j => [...position.array.subarray(j * 3, j * 3 + 3)]);
      const face = faceNormal(...points);
      const keys = points.map(point => point.join(','));
      for (let corner = 0; corner < 3; corner++) {
        const index = indices[i + corner];
        const shade = aCrownLight.array[index];
        const vertexNormal = [...normal.array.subarray(index * 3, index * 3 + 3)];
        assert.ok(shade > 0 && shade <= 1, name);
        assert.ok(dot(vertexNormal, face) > 0, name + ' outward normal');
        const prev = vertices.get(keys[corner]);
        if (prev) assert.deepEqual(vertexNormal, prev, name + ' shared normal');
        vertices.set(keys[corner], vertexNormal);
        const edge = [keys[corner], keys[(corner + 1) % 3]].sort().join('/');
        if (!edges.has(edge)) edges.set(edge, []);
        edges.get(edge).push(face);
        const y = points[corner][1];
        if (y < minY) { minY = y; minLight = shade; }
        if (y > maxY) { maxY = y; maxLight = shade; }
      }
    }
    assert.ok(vertices.size >= 12, name);
    assert.ok(maxLight > minLight * 1.4, name + ' shaded crown base');
    let maxAngle = 0;
    for (const adjacent of edges.values()) {
      assert.equal(adjacent.length, 2, name + ' closed lobe');
      const cosine = Math.max(-1, Math.min(1, dot(...adjacent)));
      maxAngle = Math.max(maxAngle, Math.acos(cosine) * 180 / Math.PI);
    }
    const streetTree = name === 'plane' || name === 'jacaranda';
    const limit = streetTree ? 61 : far ? 95 : 83;
    assert.ok(maxAngle < limit, `${name}: adjacent facets turn ${maxAngle.toFixed(2)}°`);
    if (streetTree) streetAngles[name] = Number(maxAngle.toFixed(2));
    maximumAngles[far] = Math.max(maximumAngles[far], maxAngle);
  }
  context.diagnostic(`Maximum adjacent face angles: ${maximumAngles.map(angle => angle.toFixed(2)).join('° near, ')}° far`);
  context.diagnostic(`Near city-tree maximum adjacent face angles: ${JSON.stringify(streetAngles)}°`);
});

test('jacaranda, plane and poplar crown proportions stay distinct through LOD swaps', context => {
  const models = createPropModels({ THREE });
  for (const [name, min, max] of [['jacaranda', 1.7, 2.8], ['plane', 0.85, 1.45], ['poplar', 0.18, 0.42]]) {
    const ratios = [];
    for (const suffix of ['', '@far']) {
      const { position, aCrownLight } = models[name + suffix].geometry.attributes;
      const bounds = [0, 1, 2].map(axis => {
        const coordinates = position.array.filter((_, i) => i % 3 === axis && aCrownLight.array[Math.floor(i / 3)] > 0);
        return Math.max(...coordinates) - Math.min(...coordinates);
      });
      const ratio = Math.max(bounds[0], bounds[2]) / bounds[1];
      assert.ok(ratio > min && ratio < max, `${name + suffix}: ${ratio.toFixed(2)}`);
      ratios.push(ratio.toFixed(2));
    }
    context.diagnostic(`${name} crown width:height: ${ratios.join(' near, ')} far`);
  }
});

function treeShader() {
  return {
    vertexShader: 'void main() {\n#include <color_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
    fragmentShader: 'void main() {\n#include <color_fragment>\n#include <normal_fragment_maps>\n}',
  };
}

test('the foliage shader composes with the W48 bloom window without tinting wood', () => {
  const { jacaranda, plane } = createPropModels({ THREE });
  assert.notEqual(jacaranda.material, plane.material);
  assert.ok(eventsOnDay('2026-06-21') & EVENT.bloom);
  assert.equal(eventsOnDay('2026-12-04') & EVENT.bloom, 0);
  const dormant = treeShader(), flowering = treeShader();
  jacaranda.material.onBeforeCompile(dormant);
  floweringMaterial(jacaranda.material, true).onBeforeCompile(flowering);
  assert.match(dormant.vertexShader, /uniform float uJacarandaBloom/);
  assert.equal(dormant.uniforms.uJacarandaBloom.value, 0);
  assert.match(flowering.vertexShader, /float foliage = aJacarandaFoliage;/);
  assert.match(flowering.vertexShader, /mix\(vColor.rgb, flowers, foliage\)[\s\S]*mix\(color.rgb, lilac, petals\)/);
  assert.match(flowering.vertexShader, /vPropCrownLight = aCrownLight \+ aCrownPositionDelta.w \* propCrownBase;/);
  assert.equal(flowering.fragmentShader, dormant.fragmentShader);
  assert.match(dormant.fragmentShader, /fwidth\(treePosition\)[\s\S]*if \(vPropCrownLight > 0.0\)/);
});

test('the cutout fringe is restricted to near broadleaf foliage', () => {
  const models = createPropModels({ THREE });
  for (const [name, fringe, bark] of [
    ['jacaranda', 1, -1], ['plane', 1, -2], ['oak', 1, -1],
    ['jacaranda@far', 0, -1], ['plane@far', 0, -2], ['conifer@far', 0, 0], ['orange', 1, -1],
  ]) {
    const { aTreeSurface, aCrownLight, position } = models[name].geometry.attributes;
    assert.equal(aTreeSurface.count, position.count);
    assert.equal(aTreeSurface.itemSize, 1);
    const kinds = new Set();
    const indices = corners(models[name].geometry);
    for (let i = 0; i < indices.length; i += 3) {
      const kind = aTreeSurface.array[indices[i]];
      assert.equal(Math.floor(aTreeSurface.array[indices[i + 1]]), Math.floor(kind), name);
      assert.equal(Math.floor(aTreeSurface.array[indices[i + 2]]), Math.floor(kind), name);
      if (aCrownLight.array[indices[i]] > 0) assert.equal(Math.floor(kind), fringe, name);
      else assert.ok(kind === bark || (name === 'orange' && kind === 0), name);
      kinds.add(Math.floor(kind));
    }
    assert.ok(kinds.has(fringe) && kinds.has(bark), name);
    if (name === 'orange') assert.ok(kinds.has(0), 'fruit keeps its unmarked surface');
  }
});

test('street leaf cards stay within the shared mesh budget, including the bloom variant', () => {
  const models = createPropModels({ THREE });
  for (const name of ['plane', 'jacaranda', 'broadleaf', 'oak', 'holm-oak', 'cork-oak', 'chestnut',
    'palm', 'cypress', 'orange']) {
    for (const far of [false, true]) {
      const mesh = new Mesh();
      TREES[name](mesh, far);
      const model = models[far ? name + '@far' : name].geometry;
      const count = (corners(model).length - mesh.paint.length) / 6;
      const leaf = model.attributes.aCrownLeaf;
      const broadleaf = ['plane', 'jacaranda', 'broadleaf', 'oak', 'holm-oak', 'cork-oak', 'chestnut'].includes(name);
      assert.equal(Boolean(leaf), broadleaf && !far, name);
      if (leaf) {
        assert.ok(Number.isInteger(count) && count > 180 && count <= MAX_CROWN_CARDS, name);
        assert.equal(leaf.array.filter((value, i) => i % 4 === 3 && value === 2).length, 4 * count, name);
        assert.ok(leaf.array.some((value, i) => i % 4 === 3 && value === -1), name);
        assert.equal(models[name].material, models[name + '@far'].material, name);
      } else {
        assert.equal(count, 0, name);
      }
      const fixedAttributeCount = name === 'palm' ? 3 : name === 'jacaranda' ? 10 :
        ['plane', 'broadleaf', 'oak', 'chestnut'].includes(name) ? 9 : 7;
      assert.equal(Object.keys(model.attributes).length, fixedAttributeCount + Number(Boolean(leaf)), name);
      assert.ok(Object.keys(model.attributes).length + 4 <= 16, name);
    }
  }
});

test('woodland trees share the 60 m card transition and keep capped, round near models', t => {
  const models = createPropModels({ THREE });
  for (const [name, profile] of Object.entries(WOODLAND_CARDS)) {
    const { geometry, material } = models[name];
    const { position, aTreeSurface, aCrownLeaf, aCrownNormalDelta } = geometry.attributes;
    const far = models[name + '@far'];
    const faces = corners(geometry);
    const cards = faces.filter(index => aCrownLeaf.array[index * 4 + 3] === 2).length / 6;
    assert.ok(Number.isInteger(cards) && cards >= 24 && cards <= profile.limit, name);
    assert.equal(far.geometry.attributes.aCrownLeaf, undefined, name);
    assert.equal(far.material, material, name + ' retains live tile LOD swaps');
    const base = new Set();
    for (let i = 0; i < position.count; i++) {
      if (aTreeSurface.array[i] < 0 && Math.abs(position.array[3 * i + 1]) < 0.1) {
        base.add(position.array.slice(3 * i, 3 * i + 3).join(','));
      }
      if (profile.atlas !== undefined && aCrownLeaf.array[i * 4 + 3] === 2) {
        assert.equal(aCrownNormalDelta.array[i * 4 + 1] > 0.5, profile.atlas === 2, name);
      }
    }
    assert.ok(base.size >= 8, `${name} trunk has ${base.size} rim vertices`);
    const shader = treeShader();
    shader.uniforms = {};
    material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /1\.0 - smoothstep\(1024\.0, 3600\.0, propCrownDistance2\)/);
    if (profile.atlas !== undefined) assert.match(shader.fragmentShader, /bool peeling = type < -3\.5/);
    assert.ok(Object.keys(geometry.attributes).length + 4 <= 16, name);
    const bytes = Object.values(geometry.attributes).reduce((sum, { array }) => sum + array.byteLength,
      (geometry.index?.count ?? 0) * 2);
    t.diagnostic(`${name}: ${cards} cards, ${faces.length / 3} triangles, ${bytes} model bytes, ${base.size} trunk rim vertices`);
  }
  const atlas = buildCrownLeafAtlas(true);
  assert.equal(atlas.length, WOODLAND_ATLAS_SIDE ** 2 * 4);
  assert.deepEqual(atlas, buildCrownLeafAtlas(true));
  assert.ok(atlas.some((value, i) => i % 4 === 3 && value === 255));
});

test('near crowns use the leaf atlas cutout and keep the shaded core closed', () => {
  const { plane } = createPropModels({ THREE });
  const shader = treeShader();
  plane.material.onBeforeCompile(shader);
  const source = shader.fragmentShader;
  assert.match(source, /vPropTreeSurface > 0.5 && treeWidth < 0.072/);
  assert.match(source, /facing = dot\(normal, towardEye\)/);
  assert.match(source, /rim = \(1.0 - smoothstep\(0.07, 0.25, facing\)\) \*\s*\(1.0 - smoothstep\(0.024, 0.072, treeWidth\)\)/);
  assert.match(source, /if \(rim > 0.0 && propRimGap\(treePosition\) < rim\) discard;/);
  assert.match(source, /vPropLeafCore < 0.998 && vPropTreeSurface > 0.5/);
  assert.match(source, /vec4 leaf = textureGrad\(tPropLeafClusters, vPropLeafCard.xy, dx, dy\);/);
  assert.match(source, /if \(coverage <= dither\) discard;/);
  assert.match(source, /leafShade \* mix\(1.0, 0.47, vPropLeafCore\)/);
  assert.doesNotMatch(source, /propLeafPocket|propLeafOpening/);
});

test('the leaf atlas has distinct, padded stamps with filtered alpha edges', () => {
  const rgba = buildCrownLeafAtlas(), size = CROWN_ATLAS_SIDE;
  assert.equal(rgba.length, 4 * size * size);
  const counts = [];
  for (let tile = 0; tile < 16; tile++) {
    let filled = 0, soft = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const alpha = rgba[4 * (((tile >> 2) * 64 + y) * size + (tile % 4) * 64 + x) + 3];
      if (x < 4 || y < 4 || x >= 60 || y >= 60) assert.equal(alpha, 0);
      if (alpha >= 128) filled++;
      if (alpha > 0 && alpha < 255) soft++;
    }
    assert.ok(filled > 800 && filled < 2100 && soft > 180, tile);
    counts.push(filled);
  }
  assert.ok(new Set(counts).size >= 12);
});

test('plane and jacaranda wood uses bark-range albedos and continuous trunk normals', context => {
  const models = createPropModels({ THREE });
  const tones = [];
  for (const name of ['plane', 'plane@far', 'jacaranda', 'jacaranda@far']) {
    const { aTreeSurface, position, normal, color } = models[name].geometry.attributes;
    const trunkNormals = new Map();
    for (let i = 0; i < position.count; i++) {
      if (aTreeSurface.array[i] >= 0) continue;
      const rgb = color.array.subarray(i * 3, i * 3 + 3);
      assert.ok(rgb.every(value => value >= 0.04 && value <= 0.22), name);
      const point = position.array.subarray(i * 3, i * 3 + 3);
      if (point[1] >= 0.1) continue;
      const key = point.join();
      const value = normal.array.subarray(i * 3, i * 3 + 3);
      if (trunkNormals.has(key)) assert.deepEqual(trunkNormals.get(key), value, name);
      trunkNormals.set(key, value);
    }
    assert.ok(trunkNormals.size >= 4, name);
    tones.push(`${name}: ${[...color.array.subarray(0, 3)].map(value => value.toFixed(3)).join('/')}`);
  }
  const shader = treeShader();
  models.plane.material.onBeforeCompile(shader);
  const mottling = shader.fragmentShader.split('vec3 mottled = ')[1].split('return mix(base, mottled')[0];
  const anchors = [...mottling.matchAll(/vec3\(([^)]+)\)/g)].map(([, rgb]) => rgb.split(',').map(Number));
  assert.equal(anchors.length, 2);
  assert.ok(anchors.flat().every(value => value > 0.08 && value < 0.45));
  assert.ok(anchors[0][1] > anchors[0][0] && anchors[1][0] > anchors[1][1], 'olive and cream plate albedos');
  context.diagnostic(`Trunk linear RGB: ${tones.join(', ')}; plane mottling endpoints ${JSON.stringify(anchors)}`);
});

test('seasonal beach equipment shares one live material, independent from year-round quays',()=>{
  const settings={date:new Date('2026-04-30T22:59:00Z')};
  const models=createPropModels({THREE,settings});
  const material=models['beach-flag'].material;
  assert.equal(new Set(Object.values(models).map(v=>v.material)).size,11);
  for(const name of ['beach-flag','beach-ramp','beach-bin','beach-shower','beach-rinse']){
    assert.equal(models[name].material,material);
    assert.equal(models[name+'@far'].material,material);
  }
  for(const name of ['dock-bollard','dock-cleat','dock-fuel','life-ring'])
    assert.equal(models[name].material,models.bench.material);
  assert.equal(material.visible,false);
  settings.date.setTime(Date.parse('2026-04-30T23:00:00Z'));
  assert.equal(material.visible,true);
  settings.date=new Date('2026-09-30T22:59:00Z');
  assert.equal(material.visible,true);
  material.visible=false;
  assert.equal(material.visible,false);
  material.visible=true;
  settings.date.setMinutes(settings.date.getMinutes()+1);
  assert.equal(material.visible,false);
});
