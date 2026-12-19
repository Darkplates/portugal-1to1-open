import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePng } from '../../tools/qa/png.mjs';
import { makeClientProbe } from './civic-client.mjs';
import { LINEAR_THREE } from './civic-matrix.mjs';
import { layerFor } from './civic-scene.mjs';
import views from './vehicle-near-views.json' with { type: 'json' };
import trafficViews from '../../tools/qa/cameras/polish-w358-r5.json' with { type: 'json' };

const root = new URL('../../', import.meta.url);
const target = (view, e, n) => Math.hypot(view.vehicle.e - e, view.vehicle.n - n) < .12;
const rounded = value => +value.toFixed(3);

function cost(models, control) {
  const result = { draws: 0, instances: 0, colour: 0, mixed: 0, clipped: 0, shadowDraws: 0, shadowPerCascade: 0 };
  for (const batch of models.batches.values()) {
    if (!batch.used || (!batch.vehicleFade && !batch.baseGeometry)) continue;
    const { mesh, used } = batch;
    result.draws++;
    result.instances += used;
    result.colour += used * (control ? batch.baseTriangles ?? batch.triangles : batch.triangles);
    if (!control && batch.closeCount > 0 && batch.closeCount < used && mesh.geometry.vehicleShadow) {
      result.mixed++;
      result.clipped += batch.closeCount * batch.baseTriangles + (used - batch.closeCount) * (batch.triangles - batch.baseTriangles);
    }
    if (!mesh.castShadow) continue;
    result.shadowDraws++;
    const geometry = control ? batch.baseGeometry ?? mesh.geometry : mesh.geometry;
    if (!control) mesh.onBeforeShadow?.();
    const indices = geometry.drawRange?.count ?? Infinity;
    result.shadowPerCascade += used * Math.min(indices, (geometry.index ?? geometry.attributes.position).count) / 3;
    if (!control) mesh.onAfterShadow?.();
  }
  return result;
}

async function trafficCost() {
  const view = trafficViews.find(view => view.name === 'marques-de-pombal');
  const probe = await makeClientProbe(root, LINEAR_THREE);
  return probe(view, false, ({ life }) => {
    const { camera, origin, world, player, settings } = life.ctx;
    assert.equal(settings.quality, 'high');
    const report = offset => {
      const control = cost(life.models, true), current = cost(life.models, false);
      assert.equal(control.draws, current.draws);
      assert.equal(control.shadowDraws, current.shadowDraws);
      assert.equal(control.shadowPerCascade, current.shadowPerCascade);
      console.log(JSON.stringify({ view: view.name, offset, h: camera.position.y, quality: 'high',
        simulatedRoadVehicles: life.simulation.vehicles.length, control, current,
        submittedColourEntries: current.colour * 3, clippedColourEntries: current.clipped * 3,
        mixedShare: current.clipped / current.colour }));
    };
    report(null);
    // Keep the loaded tiles, scene clock and simulation poses fixed. Reuse
    // the same camera and update only the eye and the normal Life culling.
    for (const [de,dn] of [[0,0],[-12,0],[11,4],[0,-14],[14,-14]]) {
      const e = player.e + de, n = player.n + dn;
      const ground = world.sampleGround(e,n);
      assert.ok(Number.isFinite(ground), 'Missing Pombal street surface');
      camera.position.set(...origin.local(e,n,ground+1.65));
      camera.rotation.set(-.08,view.yaw,0,'YXZ');
      camera.updateMatrixWorld();
      life.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      life.frustum.setFromProjectionMatrix(life.projection);
      life.updateModels(0);
      report([de,dn]);
    }
  });
}

export async function vehicleViews({
  before = false, quality = 'high', raster = true, save = false, selected = views, report = () => {},
} = {}) {
  const probe = await makeClientProbe(root, LINEAR_THREE, {
    beforeFrame(ctx) { ctx.settings.quality = quality; },
    frameLayer(view, furniture) {
      return Object.assign(layerFor(view, furniture), { range: 95, threshold: 1, ruralLabels: true, vehicleLighting: true });
    },
  });
  for (const view of selected) {
    let evidence;
    const frame = await probe(view, raster, ({ life }) => {
      const { models, ctx: { origin, player } } = life;
      const batch = models.batches.get(view.vehicle.model);
      assert.ok(batch?.parked, view.name + ' did not submit the mapped parked vehicle');
      const { mesh, parked } = batch;
      let found;
      for (let i = 0; i < parked; i++) {
        const offsets = mesh.instanceMatrix.array.subarray(i * 16 + 12, i * 16 + 15);
        const [e, n, h] = origin.absolute(...offsets);
        if (!target(view, e, n)) continue;
        const distance = Math.sqrt(models.vehicleDistance2({ e, n, h }));
        assert.ok(distance >= 2 && distance <= 5, view.name + ' camera distance ' + distance);
        assert.equal(batch.vehicleNear.array[i],1,view.name + ' mapped parked instance uses base colour geometry');
        found = { e: rounded(e), n: rounded(n), h: rounded(h), distance: rounded(distance),
          paint: [...mesh.instanceColor.array.subarray(i*3,i*3+3)].map(rounded) };
      }
      assert.ok(found, view.name + ' parked instance is missing');
      const control = cost(models, true), current = cost(models, false);
      assert.equal(control.draws, current.draws, view.name);
      assert.equal(control.shadowDraws, current.shadowDraws, view.name);
      assert.equal(control.shadowPerCascade, current.shadowPerCascade, view.name);
      assert.ok(mesh.geometry.vehicleShadow, view.name + ' missing near colour or base shadow geometry');
      const activeTriangles = mesh.geometry.vehicleShadow.start / 3;
      assert.ok(quality === 'ultra' ? activeTriangles >= 8000 && activeTriangles <= 12000 :
        activeTriangles >= 4000 && activeTriangles <= 6000, view.name + ' violates the close mesh budget');
      evidence = { name: view.name, model: view.vehicle.model, ...found,
        triangles: [batch.baseTriangles, activeTriangles], control, current };
      if (before) for (const active of models.batches.values()) {
        if (!active.baseGeometry) continue;
        active.mesh.geometry = active.baseGeometry;
        active.mesh.material = active.baseMaterial;
        active.triangles = active.baseTriangles;
      }
    });
    if (raster) {
      const model = frame.subjects.find(r => r.name === view.vehicle.model && r.parked && target(view, r.e, r.n));
      evidence.pixels = model?.pixels ?? 0;
      assert.ok(evidence.pixels > 15_000, view.name + ' parked subject is obscured');
      if (save) {
        const folder = new URL('vehicle-near-v2/', import.meta.url);
        mkdirSync(folder, { recursive: true });
        const name = view.name + (before ? '-before' : '-' + quality);
        writeFileSync(new URL(name + '.png', folder), encodePng({ width: 1280, height: 720, rgba: frame.rgba }));
      }
    }
    report(evidence);
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const names = args.filter(arg => !arg.startsWith('--'));
  const selected = views.filter(view => !names.length || names.includes(view.name));
  if (args.includes('--traffic')) await trafficCost();
  else {
    assert.ok(selected.length, 'No matching parked vehicle view');
    await vehicleViews({
      before: args.includes('--before'), quality: args.includes('--ultra') ? 'ultra' : 'high',
      selected, save: true, report: row => console.log(JSON.stringify(row)),
    });
  }
}
