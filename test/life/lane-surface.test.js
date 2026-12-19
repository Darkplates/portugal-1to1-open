import assert from 'node:assert/strict';
import test from 'node:test';
import * as ground from '../../client/ground/build.js';
import { CollisionWorld } from '../../client/engine/collision.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { build } from '../../client/life/build.js';
import { crowdFeet } from '../../client/life/crowd-gait.js';
import { SHOE_SIDE, SOLE_HEIGHT, SOLE_OFFSET } from '../../client/life/crowd-geometry.js';
import { sampleLane } from '../../client/life/graph.js';
import { LifeRuntime } from '../../client/life/plugin.js';
import { WalkerSpace } from '../../client/life/walker-space.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { RF } from '../../shared/enums.js';
import { laneFixture, meshHeight, shots } from '../ground/lane-fixtures.mjs';
import { THREE } from './three.mjs';

for (const name of ['linhares-da-beira-eye', 'ervedosa-do-douro-eye']) {
  const shot = shots.find(shot => shot.name === name), fixture = laneFixture(shot);
  test(`${name} walkers and moving cars contact the transferred pavement`,
    { skip: !fixture.present && 'The v8 camera tile is unavailable' }, async t => {
      const tile = fixture.load();
      const request = { zone: tile.zone, level: tile.level, x: tile.x, y: tile.y, key: fixture.key, quality: 'high', time: 11 };
      const modules = { ground, plugins: { life: build } };
      // Reproduce base and extension support without mounting a browser.
      const payload = structuredClone(await buildTilePayload({ ...request, baseOnly: true }, tile, modules));
      const extension = await buildTilePayload({ ...request, extension: true }, tile, modules);
      assert.ok(payload.meshes.some(mesh => mesh.laneSurface));
      const buffers = transferables(payload);
      assert.ok(payload.meshes.every(mesh => !mesh.laneSurface || buffers.includes(mesh.laneSurface.buffer)));
      payload.plugins = { ...payload.plugins, ...extension.plugins };
      const collision = new CollisionWorld();
      collision.add({ ...payload, key: fixture.key });
      const { e, n } = fixture;
      const ctx = { THREE, player: { zone: tile.zone, e, n, h: shot.h }, scene: new THREE.Group(),
        origin: new FloatingOrigin(e, n), services: {}, uniforms: {},
        world: { sampleGround: (e, n) => collision.ground(tile.zone, e, n)?.h },
        settings: { quality: 'high', date: new Date('2026-06-21T10:00:00Z') } };
      const life = new LifeRuntime(ctx, []);
      ctx.services.life = life;
      life.onTileAdded(fixture.key, payload);
      const network = life.simulation.graph.tiles.get(fixture.key);
      const pave = payload.meshes.filter(mesh => mesh.laneSurface).map(mesh => {
        const indices = [];
        for (let r = 0; r < mesh.laneSurface.length; r += 2) {
          indices.push(...mesh.indices.subarray(mesh.laneSurface[r], mesh.laneSurface[r + 1]));
        }
        return { ...mesh, indices };
      });
      const terrainMeshes = payload.meshes.filter(mesh => mesh.key === 'gnd.terrain');
      let legacy = 0, probeCount = 0, worst = 0, carCount = 0, carWorst = 0;
      const drawn = (e, n) => {
        const x = e - tile.originX, y = n - tile.originY;
        return Math.max(meshHeight(pave, x, y), meshHeight(terrainMeshes, x, y));
      };
      // Replay every nearby walking lane in both directions, including the
      // actual offsets and bends. Compare with the pre-W170 centreline pose.
      for (const lane of [...network.walking, ...network.driving]) {
        if (lane.path.flags & RF.BRIDGE) assert.equal(lane.path.surface, undefined);
        if (!lane.path.surface) continue;
        const oldLane = { ...lane, path: { ...lane.path, surface: undefined } };
        for (let s = .25; s < lane.path.length; s += 3) {
          const at = sampleLane(lane, s);
          if (Math.hypot(at.e - e, at.n - n) > 70) continue;
          const expected = drawn(at.e, at.n);
          if (lane.vehicle) {
            carCount++;
            carWorst = Math.max(carWorst, Math.abs(at.h - expected));
          } else {
            probeCount++;
            worst = Math.max(worst, Math.abs(at.h + .022 - expected));
            const old = sampleLane(oldLane, s);
            if (old.h + .022 < expected - .1) legacy++;
          }
        }
      }
      assert.ok(probeCount > 75 && legacy > 20);
      assert.ok(carCount > 20 && carWorst <= .1, `maximum car base gap ${carWorst}`);
      // Let crowd avoidance move the actual submitted instances laterally.
      let renders = 0, shifted = 0, stance = 0, shoeWorst = 0, recordShoes;
      const base = life.models.put.bind(life.models), flatFeet = new Float64Array(4);
      life.models.put = (model, at, yaw, grade, seed, gait, speed, ...rest) => {
        base(model, at, yaw, grade, seed, gait, speed, ...rest);
        if (!recordShoes || !model.startsWith('walker') || Math.hypot(at.e - e, at.n - n) > 70) return;
        const batch = life.models.batches.get(model);
        const { x: width, y: stature } = life.models.temp.scale;
        if (speed > 0) crowdFeet(gait, width, flatFeet);
        else flatFeet.fill(0);
        const east = Math.cos(yaw), north = Math.sin(yaw);
        const offset = (batch.used - 1) * 4;
        for (let foot = 0; foot < 4; foot += 2) {
          if (flatFeet[foot] > 0) continue; // Each swing shoe is lifted intentionally.
          const x = (foot - 1) * SHOE_SIDE * width;
          const z = (batch.feet.array[offset + foot + 1] + SOLE_OFFSET) * width;
          const h = batch.mesh.positions[batch.used - 1][1] + (SOLE_HEIGHT + batch.feet.array[offset + foot]) * stature;
          const expected = drawn(at.e + x * east + z * north, at.n + x * north - z * east);
          shoeWorst = Math.max(shoeWorst, Math.abs(h - expected));
          stance++;
        }
      };
      for (let frame = 0; frame < 60; frame++) {
        recordShoes = frame % 6 === 0;
        life.update(1 / 12);
        if (frame % 6) continue;
        shifted += life.walkerSpace.history[0].size;
        for (const [model, { used, mesh }] of life.models.batches) {
          if (!model.startsWith('walker')) continue;
          for (let i = 0; i < used; i++) {
            const [dx, h, z] = mesh.positions[i];
            if (Math.hypot(dx, z) > 70) continue;
            worst = Math.max(worst, Math.abs(h - drawn(e + dx, n - z)));
            renders++;
          }
        }
      }
      assert.ok(renders > 50);
      assert.ok(worst <= .1, `maximum foot gap ${worst}`);
      assert.ok(stance > 50 && shoeWorst <= .1, `maximum stance shoe gap ${shoeWorst}`);
      t.diagnostic(`${legacy} buried legacy poses of ${probeCount}; ${renders} submitted poses, ${shifted} crowd shifts, max root gap ${worst.toFixed(3)} m; ${stance} stance soles, max gap ${shoeWorst.toFixed(3)} m; ${carCount} car poses max base gap ${carWorst.toFixed(3)} m`);
      life.onTileRemoved(fixture.key);
      assert.equal(life.simulation.graph.tiles.size, 0);
      life.dispose();
    });
}

test('crowd separation evaluates the floor and collision at the final lateral offset', () => {
  const space = new WalkerSpace();
  const at = { e: 20, n: 10, h: 5 };
  const surface = (e, n) => 5 + (e - at.e) * .45;
  space.canOccupy = (e, n, h) => h === surface(e, n);
  space.place(at, 0, 100, 0, surface);
  const shifted = space.place(at, 0, 101, 0, surface);
  assert.ok(shifted.e > at.e + .49);
  assert.equal(shifted.h, surface(shifted.e, shifted.n));
});
