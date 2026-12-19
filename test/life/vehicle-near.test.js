import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { LifeModels } from '../../client/life/models.js';
import { detailedWheel, withVehicleShadow } from '../../client/life/vehicle-detail.js';
import { THREE } from './three.mjs';
import { render } from './transport-raster.mjs';
import { vehicleViews } from './vehicle-near-proof.mjs';

const types = ['hatchback', 'saloon', 'estate', 'crossover', 'van', 'taxiGreen', 'taxiBeige', 'patrol',
  'bus', 'busStcp', 'expressBus', 'regionalBus', 'tukTuk', 'compactTuk', 'tram', 'portoTram',
  'articulatedCab', 'articulatedCoach', 'metroPortoCab', 'metroPortoCoach'];
const fleet = new Set(types.slice(0,8));

test('street, road transit and tram batches keep their calls and base shadow geometry at each tier', () => {
  const player = { e: 0, n: 0, h: 1.65 };
  const settings = { quality: 'low' };
  const models = new LifeModels({ THREE, player, settings, scene: new THREE.Group(),
    origin: { local: (e,n,h) => [e,h,-n] } });
  const raw = Float32Array.of(1,0,0,0, 0,1,0,0, 0,0,1,0, 4,0,0,1);
  const counts = new Map(), meshes = new Map();
  for (const [quality, multiplier] of [['low',1], ['medium',1], ['high',2], ['ultra',4]]) {
    settings.quality = quality;
    models.begin();
    models.putParked('van', 16, raw, 0, [1,1,1], 0, 0);
    for (const model of types) models.put(model, { e: 4, n: 2, h: 0 }, 0, 0, 37);
    models.end();
    const stats = models.stats();
    assert.equal(stats.draws, types.length);
    assert.equal(stats.instances, types.length + 1);
    for (const model of types) {
      const { mesh, baseGeometry, baseTriangles, triangles } = models.batches.get(model);
      const geometry = mesh.geometry;
      if (quality === 'low') {
        counts.set(model, triangles);
        meshes.set(model, mesh);
      }
      assert.equal(mesh, meshes.get(model), model);
      assert.equal(baseTriangles, counts.get(model), model);
      if (multiplier === 1) {
        assert.equal(geometry, baseGeometry, model);
        assert.equal(triangles, baseTriangles, model);
        continue;
      }
      const minimum = (fleet.has(model) || model.toLowerCase().includes('tuk') ? 2000 : 2700) * multiplier;
      const maximum = (fleet.has(model) ? 3000 : 4500) * multiplier;
      assert.ok(triangles >= minimum && triangles <= maximum, model + ' triangle count ' + triangles);
      const normals = geometry.attributes.normal.array.subarray(0, triangles * 9);
      let curved = 0;
      for (let i = 0; i < normals.length; i += 9) {
        const n = normals.subarray(i, i + 6);
        if (Math.hypot(n[0] - n[3], n[1] - n[4], n[2] - n[5]) > .025) curved++;
      }
      assert.ok(curved > 15, model + ' has no smooth patch');
      assert.deepEqual(geometry.drawRange, { start: 0, count: triangles * 3 });
      if (!mesh.castShadow) {
        assert.equal(mesh.onBeforeShadow, undefined, model);
        continue;
      }
      const shadow = geometry.vehicleShadow;
      assert.deepEqual(geometry.drawRange, { start: 0, count: triangles * 3 });
      assert.deepEqual(geometry.attributes.position.array.slice(shadow.start * 3), baseGeometry.attributes.position.array);
      mesh.onBeforeShadow();
      assert.deepEqual(geometry.drawRange, { start: shadow.start, count: baseTriangles * 3 });
      mesh.onAfterShadow();
      assert.deepEqual(geometry.drawRange, { start: 0, count: triangles * 3 });
    }
    assert.equal(models.batches.get('van').parked, 1);
  }
  models.begin();
  for (let i = 0; i < 40; i++) models.putParked('van', 16, raw, 0, [1,1,1], 0, 0);
  models.end();
  const grown = models.batches.get('van');
  assert.equal(grown.mesh.count, 40);
  assert.equal(grown.baseGeometry.attributes.aVehicleFade, grown.vehicleFade);
  assert.equal(grown.mesh.geometry.attributes.aVehicleFade, grown.vehicleFade);
  assert.ok([...grown.closeGeometry.values()].every(row => row.geometry.attributes.aVehicleFade === grown.vehicleFade));
  assert.equal(grown.mesh.geometry.attributes.aVehicleNear, grown.vehicleNear);
  models.begin();
  models.put('van', { e: 29, n: 0, h: 0 }, 0, 0, 37);
  models.put('bus', { e: 30, n: 0, h: 0 }, 0, 0, 37);
  models.end();
  for (const type of ['van', 'bus']) {
    const batch = models.batches.get(type);
    assert.equal(batch.mesh.geometry, batch.baseGeometry, type + ' stayed detailed out of range');
  }
  models.dispose();
});

test('mixed road and rail batches select each instance at 25 m with the old fade and caster', () => {
  const scene = new THREE.Group();
  const models = new LifeModels({ THREE, player: { e: 0, n: 0, h: .8 }, settings: { quality: 'high' }, scene,
    origin: { local:(e,n,h) => [e,h,-n] } });
  const submit = distances => {
    models.begin();
    for (const type of ['van','bus','tram']) for (const e of distances) models.put(type,{ e,n:0,h:0 },0,0);
    models.end();
  };
  submit([24.98,25.02]);
  assert.equal(models.stats().draws,4);
  const far = models.batches.get('van@mid');
  assert.equal(far.used,1);
  for (const type of ['van','bus','tram']) {
    const batch = models.batches.get(type);
    const { mesh, vehicleNear, baseTriangles } = batch;
    const geometry = mesh.geometry, range = { ...geometry.drawRange };
    assert.equal(mesh.count,2);
    assert.notEqual(mesh.material,batch.baseMaterial);
    assert.deepEqual(Array.from(vehicleNear.array.slice(0,2)),[1,0]);
    assert.equal(range.count, geometry.vehicleShadow.start + baseTriangles*3);
    assert.equal(batch.triangles*3,range.count);
    const shader = { uniforms:{}, vertexShader:'#include <common>\n#include <color_vertex>\n#include <beginnormal_vertex>\n#include <project_vertex>', fragmentShader:'' };
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /aVehicleSection - aVehicleNear[\s\S]*return;[\s\S]*beginnormal_vertex/);
    if (mesh.castShadow) {
      mesh.onBeforeShadow();
      assert.deepEqual(geometry.drawRange,geometry.vehicleShadow);
      mesh.onAfterShadow();
      assert.deepEqual(geometry.drawRange,range);
    }
  }
  models.ctx.settings.quality = 'medium';
  submit([24.98,25.02]);
  assert.equal(models.stats().draws,4);
  for (const type of ['van','bus','tram']) {
    const { mesh, baseGeometry } = models.batches.get(type);
    assert.equal(mesh.geometry,baseGeometry);
  }
  models.ctx.settings.quality = 'high';
  submit([24]);
  assert.equal(models.stats().draws,3);
  for (const type of ['van','bus','tram']) {
    const { mesh, baseMaterial } = models.batches.get(type);
    assert.equal(mesh.material,baseMaterial);
    assert.equal(mesh.geometry.drawRange.count,mesh.geometry.vehicleShadow.start);
  }
  models.dispose();
});

test('tyres have 24 or 32 tread segments and retain an exact ground tangent', () => {
  for (const [detail, segments] of [[1,24],[2,32]]) {
    const angles = new Set(), centres = [], centre = [1,.32,-1];
    detailedWheel(points => {
      for (const [x,y,z] of points) {
        if (Math.abs(Math.hypot(y-centre[1],z-centre[2])-.32) > 1e-8) continue;
        angles.add(Math.round(Math.atan2(z-centre[2],centre[1]-y)*segments/(2*Math.PI)+segments)%segments);
        if (Math.abs(y) < 1e-9) centres.push(x);
      }
    },centre,1,.32,.19,detail);
    assert.equal(angles.size,segments);
    assert.ok(new Set(centres).size >= 2);
  }
});

test('the depth raster submits only the selected triangle range', () => {
  const figure = colour => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, -1,1,0], 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute([...colour,...colour,...colour], 3));
    return geometry;
  };
  const solid = figure([1,0,0]), caster = figure([0,1,0]);
  // Give the caster its own screen region so an accidental overdraw is detectable.
  for (let i = 0; i < 9; i += 3) caster.attributes.position.array[i] += 3;
  const geometry = withVehicleShadow(THREE, solid, caster);
  const projector = (positions, i) => [positions[i], positions[i+1], 5];
  const main = render({ geometry }, 5, 0, projector);
  assert.ok(main.includes(0x1ff0000) && !main.includes(0x100ff00));
  geometry.setDrawRange(0,6);
  for (const [vehicleNear,wanted,hidden] of [[1,0x1ff0000,0x100ff00],[0,0x100ff00,0x1ff0000]]) {
    const pixels = render({ geometry },5,0,projector,undefined,{ vehicleNear });
    assert.ok(pixels.includes(wanted) && !pixels.includes(hidden));
  }
  geometry.setDrawRange(3,3);
  const shadow = render({ geometry }, 5, 0, projector);
  assert.ok(shadow.includes(0x100ff00) && !shadow.includes(0x1ff0000));
});

test('three mapped parked vehicles publish detailed colour while retaining their previous shadow budgets', {
  skip: !existsSync('data/tiles-v10/places.json'),
}, async t => {
  await vehicleViews({ report: row => t.diagnostic(JSON.stringify(row)) });
  await vehicleViews({ quality: 'ultra', report: row => t.diagnostic(JSON.stringify(row)) });
});
