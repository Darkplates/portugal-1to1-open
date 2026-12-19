import test from 'node:test';
import assert from 'node:assert/strict';
import { THREE } from './three.mjs';
import { LifeModels } from '../../client/life/models.js';
import { streetCarGeometry, bodyScale } from '../../client/life/street-cars.js';
import { createVehicleGeometry } from '../../client/props/vehicle-geometry.js';
import { CAR_BODIES } from '../../client/props/vehicle-fleet.js';
import { linearRGB } from '../../client/props/catalog.js';
import { WalkerLod, WALKER_NEAR } from '../../client/life/walker-lod.js';

const types = ['hatchback', 'saloon', 'estate', 'crossover', 'van', 'taxiGreen', 'taxiBeige'];
// Pin the original pre-W350 counts even if the Props fallback evolves.
const original = { hatchback: 406, saloon: 406, estate: 406, crossover: 406, van: 430, taxiGreen: 418, taxiBeige: 418 };
function scene() {
  const player = { e: 0, n: 0, h: .8 };
  const models = new LifeModels({ THREE, player, scene: new THREE.Group(),
    origin: { local: (e, n, h) => [e, h, -n] }, uniforms: { uNight: { value: 1 } } });
  models.begin();
  return models;
}

test('seven street profiles have distinct proportions, grounded tyres and bounded deterministic meshes', t => {
  const ratios = new Set();
  for (const model of types) {
    const geometry = streetCarGeometry(THREE, model);
    const { position, aVehicleSurface } = geometry.attributes;
    const baseline = original[model] * 3;
    t.diagnostic(model + ' ' + baseline / 3 + ' -> ' + position.count / 3);
    assert.ok(position.count <= 1.30 * baseline);
    assert.deepEqual(geometry.attributes, streetCarGeometry(THREE, model).attributes);
    geometry.computeVertexNormals();
    for (const surface of [1, 2, 3]) assert.ok(aVehicleSurface.array.includes(surface));
    for (const lod of [1, 2]) assert.deepEqual(streetCarGeometry(THREE, model, lod).attributes,
      createVehicleGeometry(THREE, model, lod).attributes);
    if (model.startsWith('taxi')) continue;
    for (const seed of bodyScale(model, 0) ? [0, 1] : [0]) {
      const scale = bodyScale(model, seed) ?? [1, 1, 1];
      const [width, height, length] = scale.map((factor, axis) => {
        const values = position.array.filter((_, i) => i % 3 === axis);
        if (axis === 1) assert.equal(Math.min(...values), 0);
        return factor * (Math.max(...values) - Math.min(...values));
      });
      ratios.add([length / width, height / width].map(v => v.toFixed(2)).join('/'));
    }
  }
  assert.equal(ratios.size, 7);
});

function vertices(model) {
  const { position, normal, color, aVehicleSurface, aPaint } = streetCarGeometry(THREE, model).attributes;
  return Array.from({ length: position.count }, (_, i) => {
    const [x, y, z] = position.array.subarray(i * 3, i * 3 + 3);
    const [nx, ny, nz] = normal.array.subarray(i * 3, i * 3 + 3);
    return { x, y, z, nx, ny, nz, tag: aVehicleSurface.array[i], paint: aPaint.array[i],
      rgb: [...color.array.subarray(i * 3, i * 3 + 3)] };
  });
}

test('raked glass meets a rising bonnet, curved crown and differentiated hatch and boot', t => {
  const rear = {};
  for (const model of Object.keys(CAR_BODIES)) {
    const { width, length, roof } = CAR_BODIES[model];
    const points = vertices(model);
    const wind = points.find(p => p.tag === 1 && p.nz < -.35 && p.ny > .45);
    const angle = Math.atan2(-wind.nz, wind.ny) * 180 / Math.PI;
    t.diagnostic(model + ' windscreen ' + angle.toFixed(2) + ' degrees');
    if (model === 'hatchback' || model === 'saloon') {
      for (const scale of [0, 1].map(seed => bodyScale(model, seed) ?? [1, 1, 1])) {
        const rake = Math.atan2(-wind.nz * scale[1], wind.ny * scale[2]) * 180 / Math.PI;
        assert.ok(rake >= 25 && rake <= 30);
      }
    }
    const hood = points.filter(p => p.paint && Math.abs(p.x) < .001 && p.z < -.25 * length)
      .sort((a, b) => a.z - b.z);
    assert.ok(hood.at(-1).y - hood[0].y > .19);
    assert.ok(hood.every((p, i) => !i || p.y >= hood[i - 1].y));
    const bows = points.filter(p => p.paint && p.y > roof - .15 && p.ny > .7);
    assert.ok(new Set(bows.map(p => p.z)).size >= 5);
    assert.ok(Math.max(...bows.map(p => Math.abs(p.x))) < width * .43);
    assert.ok(Math.abs(Math.max(...bows.map(p => p.y)) - roof) < .001);
    if (model !== 'van') {
      const pane = points.filter(p => p.tag === 1 && p.nz > .35);
      rear[model] = { slope: pane[0].nz / pane[0].ny, deck: length / 2 - Math.max(...pane.map(p => p.z)) };
    }
  }
  assert.ok(rear.saloon.deck > .8 && rear.hatchback.deck < .5);
  assert.ok(rear.hatchback.slope > 1.4 * rear.saloon.slope);
});

test('rockers widen into a raised crease and arch lips, with extra crossover clearance', () => {
  const clearance = {};
  for (const [model, { width, length, tyre }] of Object.entries(CAR_BODIES)) {
    const points = vertices(model);
    // Sample the sill just behind the front arch, excluding the tyre.
    const station = -length * .305 + tyre + .092;
    const waist = points.filter(p => p.x > width * .43 && Math.abs(p.z - station) < .0001 &&
      p.nx > .5 && Math.abs(p.nz) < .1).sort((a, b) => a.y - b.y);
    const widths = [...new Set(waist.map(p => Number(p.x.toFixed(3))))];
    assert.ok(widths[0] < widths[1] && widths[1] < widths[2] && widths[2] > widths[3], model);
    clearance[model] = Math.min(...waist.map(p => p.y));
    for (const s of [-1, 1]) for (const end of [-1, 1]) {
      assert.ok(points.some(p => p.paint && p.x * s > width / 2 + .025 &&
        p.z * end > length / 4 && Math.abs(p.y - 2 * tyre - .067) < .001));
    }
  }
  assert.ok(clearance.crossover > clearance.saloon + .1);
});

test('both bumpers have outward-facing white plates and a narrow blue band on the left', () => {
  const matches = hex => {
    const rgb = new Float32Array(linearRGB(hex));
    return p => p.rgb.every((v, i) => v === rgb[i]);
  };
  for (const model of types) for (const end of [-1, 1]) {
    const face = vertices(model).filter(p => p.nz * end > .99 && p.z * end > 1.9);
    const white = face.filter(matches(0xf1f1e9)), blue = face.filter(matches(0x164697));
    assert.equal(white.length, 6);
    assert.equal(blue.length, 6);
    assert.ok(blue.every(p => p.x * end < -.21 && p.z * end > white[0].z * end));
    assert.ok(Math.abs(Math.max(...white.map(p => p.x)) - .26) < .001);
  }
});

test('parked and moving variants share draws, night emission and paint finish', () => {
  const models = scene();
  const matrix = Float32Array.of(1,0,0,0, 0,1,0,0, 0,0,1,0, 5,0,0,1);
  for (const model of types) {
    for (let seed = 0; seed < 8; seed++) {
      models.putVehicle(model, { e: 5, n: 0, h: 0 }, 0, 0, seed);
      if (!model.startsWith('taxi')) models.putParked(model, 25, matrix, 0, [1,1,1], 0, 0);
    }
  }
  models.end();
  assert.equal(models.stats().instances, 96);
  assert.equal(models.stats().draws, 7);
  const shader = { uniforms: {}, vertexShader: '#include <color_vertex>',
    fragmentShader: '#include <roughnessmap_fragment>\n#include <emissivemap_fragment>' };
  models.vehicleMaterial.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uVehicleNight.value, 1);
  assert.match(shader.fragmentShader, /totalEmissiveRadiance \+= diffuseColor.rgb \* uVehicleNight/);
  assert.match(shader.fragmentShader, /roughnessFactor \*= 0.66/);
  models.dispose();
});

test('sliding door and quarter glazing select the same body across fades and origin rebases', () => {
  const models = scene();
  for (const [model, tag] of [['van', -2], ['hatchback', -3]]) {
    const variants = new Set();
    const paint = new Float32Array(linearRGB(0x566367));
    for (let i = 0; i < 16; i++) {
      const size = i % 2 ? .95 : 1.05;
      const matrix = Float32Array.of(size,0,0,0, 0,size,0,0, 0,0,size,0, i,0,-12,1);
      models.putParked(model, 900, matrix, 0, paint, 0, 0);
      models.putParked(model, 900, matrix, 0, paint, -500, 300);
      const near = models.batch(model).mesh;
      const mid = models.batch(model + '@mid').mesh;
      const start = i * 32;
      const m = near.instanceMatrix.array;
      assert.deepEqual(m.slice(start, start + 12), m.slice(start + 16, start + 28));
      assert.deepEqual(m.slice(start, start + 12), mid.instanceMatrix.array.slice(start, start + 12));
      variants.add(model === 'van' ? m[start + 10] > 1 : m[start + 10] < m[start]);
      assert.deepEqual(near.instanceColor.array.slice(i * 6, i * 6 + 3), new Float32Array(linearRGB(0x204538)));
    }
    assert.equal(variants.size, 2);
    assert.equal(models.batch(model).mesh.geometry.attributes.aVehicleSurface.array.filter(x => x === tag).length, 12);
  }
  models.dispose();
});

test('daypack walkers keep articulated feet and stay within the wet budget', () => {
  const models = scene();
  for (const phase of [0, Math.PI / 2]) models.put('walkerNear', { e: 2, n: 0, h: 0 }, 0, 0, 7, phase, 1);
  const batch = models.batch('walkerNear');
  assert.ok(batch.triangles <= 3000);
  assert.ok(batch.mesh.geometry.attributes.lifePartData.array.includes(19));
  assert.notDeepEqual(batch.feet.array.slice(0, 4), batch.feet.array.slice(4, 8));
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '' };
  models.walkMaterial.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /tint == 19.0/);
  assert.match(shader.vertexShader, /transformed.yz \+= foot/);
  models.dispose();
});

test('telephoto projection cannot promote distant walkers past 60 metres', () => {
  const lod = new WalkerLod();
  lod.begin({ e: 0, n: 0 }, { projectionMatrix: { slopeY: .05 } }, 'high', false);
  for (const e of [59, 61]) lod.add({ e, n: 0, h: 0 }, e ** 2, 0, e, 0, 1);
  const poses = lod.select({ near: 3000, mid: 801, far: 190, shadow: 761 });
  assert.equal(poses.find(p => p.e === 59).level, WALKER_NEAR);
  assert.notEqual(poses.find(p => p.e === 61).level, WALKER_NEAR);
});
