import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildingColliders, sampleTerrain } from '../../client/engine/collision.js';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { build, prepare } from '../../client/ocean/build.js';
import { createMarinaLights } from '../../client/ocean/marina-lights.js';
import { createMarinaSight } from '../../client/ocean/marina-sight.js';
import { marinaCpuPoses, promenadeRoute } from '../../client/ocean/tools/marina-cpu.mjs';
import { fixtureGroup, tilesAvailable } from '../../client/ocean/tools/marina-eye-probe.mjs';
import { visualTide } from '../../client/ocean/waves.js';
import { buildProps } from '../../client/props/build.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

test('a courtyard stays open but a building shell and upstairs room block sightlines', () => {
  const sight = createMarinaSight({ sample: () => ({ wet: false }) });
  const outer = Float32Array.of(10, 10, 40, 10, 40, 40, 10, 40);
  const court = Float32Array.of(15, 15, 15, 35, 35, 35, 35, 15);
  const body = { ring: outer, holes: [court], bounds: { minX: 10, maxX: 40, minY: 10, maxY: 40 }, baseZ: 4, topZ: 9 };
  sight.add('body', { zone: 0, level: 0, originX: 0, originY: 0, size: 512, colliders: [body] }, {});
  const clear = (a, b) => sight.clear(0, ...a, ...b, 0, 0, 1);
  assert.ok(clear([22, 6, -23], [32, 6, -23]));
  assert.equal(clear([22, 6, -23], [41, 6, -23]), false);
  assert.equal(clear([0, 6, -23], [52, 6, -23]), false);
  assert.ok(clear([0, 2, -23], [52, 2, -23]));
  assert.equal(clear([12, 12, -23], [12, 2, -23]), false);
  assert.ok(sight.remove('body'));
  assert.ok(clear([0, 6, -23], [52, 6, -23]));
});

test('200 Ponta Delgada promenade updates bypass merged-building casts and pointwise world queries',
  { skip: !tilesAvailable && 'Requires the local v10 tile bake' }, async () => {
    let casts = 0, groundQueries = 0, builtTriangles = 0;
    class Raycaster {
      layers = {};
      set() {}
      intersectObject() { casts++; }
    }
    class Vector3 {
      set() { return this; }
      length() { return 100; }
      normalize() { return this; }
    }
    class Texture { addLayerUpdate() {} }
    const atlas = createCoastAtlas({ DataTexture: Texture, DataArrayTexture: Texture, Vector2: Vector3 });
    const lights = createMarinaLights(atlas, { Raycaster, Vector3 }, {
      sampleGround() { groundQueries++; return 0; },
    });
    const pose = marinaCpuPoses.delgada, { zone } = pose;
    const [east, north] = project(zone, pose.lon, pose.lat);
    const tiles = [], byKey = new Map(), yaw = pose.yaw, pitch = pose.pitch;
    for (const node of tileLeaves(selectTiles(zone, east, north, 'high'))) {
      const path = new URL(`../../data/tiles-v10/${node.key}.bin.gz`, import.meta.url);
      if (!existsSync(path)) {
        atlas.set(node.key, { ...node, size: TILE_SIZE[node.level], sea: true });
        continue;
      }
      const tile = decodeTile(gunzipSync(readFileSync(path)));
      await prepare(tile);
      const plugins = { ocean: build(tile).data };
      atlas.set(node.key, { ...tile, plugins });
      if (tile.level > 0) continue;
      tiles.push(tile);
      byKey.set(node.key, tile);
      const instances = buildProps(tile, { detail: 1, quality: 'high', yards: false }).instances;
      const group = fixtureGroup(tile, instances, east, north, pose.h);
      for (const mesh of buildBuildings(tile, { detail: 1, quality: 'high' })) {
        group.children.push({ isMesh: true, visible: true, userData: { meshKey: mesh.key },
          geometry: { boundingBox: {} }, material: { visible: true } });
        builtTriangles += mesh.indices.length / 3;
      }
      lights.set(node.key, { ...tile, colliders: buildingColliders(tile), plugins, instances }, group);
    }
    assert.ok(builtTriangles > 30_000);
    const ground = (e, n) => {
      const tile = byKey.get(`${zone}/0/${Math.floor(e / 512)}/${Math.floor(n / 512)}`);
      return sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
    };
    const offset = pose.h - ground(east, north);
    const targetE = east - 380 * Math.sin(yaw), targetN = north + 380 * Math.cos(yaw);
    const tide = visualTide(new Date(pose.date)), focal = 1 / Math.tan(67 * Math.PI / 360);
    let totalColumns = 0;
    for (const [e, n] of promenadeRoute(tiles, pose.ways, east, north).slice(1)) {
      const angle = Math.atan2(e - targetE, targetN - n), sy = Math.sin(angle), cy = Math.cos(angle);
      const sp = Math.sin(pitch), cp = Math.cos(pitch);
      const camera = {
        position: { x: e - east, z: north - n, y: ground(e, n) + offset },
        matrixWorld: { elements: [cy, 0, -sy, 0, sy * sp, cp, cy * sp, 0, sy * cp, -sp, cy * cp, 0] },
        projectionMatrix: { elements: [focal * 9 / 16, 0, 0, 0, 0, focal] },
      };
      atlas.update(zone, e, n);
      lights.update(zone, east, north, camera, tide, 1);
      totalColumns += lights.uniforms.oMarinaLightCount.value;
    }
    assert.ok(totalColumns >= 200 * 12, 'The path exercises live columns');
    assert.equal(casts, 0, 'Merged render batches must not enter the raycaster');
    assert.equal(groundQueries, 0, 'Indexed terrain must avoid world lookups on every 2 m sample');
  });
