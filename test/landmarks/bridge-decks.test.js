import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { RF, ROAD, SURF } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { createLandmarkBridgeService, indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { Player } from '../../client/engine/player.js';
import { bridgeForLandmark, bridgeForLine, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { buildRoads } from '../../client/ground/roads.js';
import { build as buildDeckGround } from '../../client/landmarks/norte/build.js';
import nortePlugin from '../../client/landmarks/norte/plugin.js';
import routes from '../../client/life/routes.generated.js';
import { decodePath } from '../../client/life/transit.js';
import { mergeTileMeshes } from '../../client/workers/merge.js';

const luis = bridgeForLandmark('ponte-dom-luis-i');
const island = bridgeForLandmark('ponte-dos-oito-arcos');
const tileMeta = { zone: 0, level: 0, originX: 0, originY: 0, size: 512 };
const group = (...children) => ({ children });
const model = landmark => ({ userData: { landmark }, visible: true });
const mesh = (attrs, visible = true) => ({ visible, geometry: { attributes: attrs } });
const line = (id, flags = RF.BRIDGE) => ({ id, flags, cls: ROAD.SECONDARY, width: 7, surface: SURF.ASPHALT,
  pts: Float32Array.of(10, 10, 10, 120), z: Float32Array.of(7, 7) });

test('bridge masks follow actual mount and unmount across owner and neighbouring tiles', () => {
  const service = createLandmarkBridgeService();
  const before = mesh({ [luis.attribute]: {} });
  const after = mesh({ [luis.attribute]: {} });
  const hidden = mesh({ [luis.attribute]: {} }, false);
  const unrelated = mesh({});
  service.onTileAdded('before', group(before, hidden, unrelated), tileMeta);
  assert.equal(before.visible, true);
  assert.deepEqual(service.maskedLineIds(0), new Set());

  service.onTileAdded('bridge', group(model(luis.landmark)), tileMeta);
  service.onTileAdded('after', group(after), tileMeta);
  assert.deepEqual(service.maskedLineIds(0), new Set(luis.ids));
  assert.equal(before.visible, false);
  assert.equal(after.visible, false);
  assert.equal(unrelated.visible, true);

  service.onTileAdded('duplicate', group(model(luis.landmark)), tileMeta);
  service.onTileRemoved('bridge');
  assert.equal(before.visible, false);
  service.onTileRemoved('duplicate');
  assert.equal(before.visible, true);
  assert.equal(after.visible, true);
  assert.equal(hidden.visible, false);
  assert.deepEqual(service.maskedLineIds(0), new Set());
});

test('zone, LOD and valid visible landmark identity govern masking', () => {
  const service = createLandmarkBridgeService();
  service.onTileAdded('other zone', group(model(luis.landmark)), { ...tileMeta, zone: 4 });
  service.onTileAdded('parent', group(model(luis.landmark)), { ...tileMeta, level: 1 });
  service.onTileAdded('unknown', group(model('missing')), tileMeta);
  service.onTileAdded('invisible', group({ ...model(luis.landmark), visible: false }), tileMeta);
  assert.deepEqual(service.maskedLineIds(0), new Set());
  assert.deepEqual(service.maskedLineIds(4), new Set());
  service.onTileAdded('island', group(model(island.landmark)), { ...tileMeta, zone: 4 });
  assert.deepEqual(service.maskedLineIds(4), new Set([51301544]));
  assert.equal(bridgeForLine(0, 51301544), undefined);
  assert.equal(bridgeForLine(4, -51301544), undefined);
  service.dispose();
  assert.deepEqual(service.maskedLineIds(4), new Set());
});

test('an explicit signed road mask omits all geometry and leaves input routes intact', () => {
  const signed = line(-7), positive = line(7), tunnel = line(9, RF.BRIDGE | RF.TUNNEL);
  const tile = { ...tileMeta, roads: [signed, positive, tunnel] };
  const snapshot = structuredClone(tile.roads);
  assert.deepEqual(buildRoads(tile, { maskedLineIds: new Set([-7, 123]) }), buildRoads({ ...tile, roads: [positive] }));
  assert.deepEqual(buildRoads(tile, { maskedLineIds: new Set([-7, 7]) }), []);
  assert.deepEqual(tile.roads, snapshot);
});

test('partial coverage splits a long way and preserves the approach and material after worker merge', () => {
  const deck = bridgeForLine(0, 22286596);
  const { axis } = deck;
  const positions = [-1400, 0, 1400].flatMap(s => [s * axis.de, s * axis.dn]);
  const road = { ...line(22286596), pts: Float32Array.from(positions), z: Float32Array.of(28, 35, 40) };
  const buffers = mergeTileMeshes(buildRoads({ ...tileMeta, originX: axis.e, originY: axis.n, roads: [road] }));
  const structure = buffers.find(m => m.attrs?.[deck.bridge.attribute]);
  const generic = buffers.find(m => m.key === 'gnd.kerb' && !m.attrs?.[deck.bridge.attribute]);
  assert.equal(structure.key, 'gnd.kerb');
  assert.ok(generic.indices.length > 0);
  assert.ok(structure.indices.length > 0);
  const stations = Array.from(structure.positions).filter((_, i) => i % 3 === 0).map((x, i) =>
    x * axis.de - structure.positions[3 * i + 2] * axis.dn);
  assert.ok(Math.max(...stations) < 1138.51 && Math.min(...stations) > -1138.51);
});

test('the bridge plugin supplies walkable ground without moving a player under another deck', () => {
  const terrain = { h: 2, water: true };
  const world = { zone: 0, ground: () => terrain, collideCircle: (e, n) => ({ e, n, hit: false }) };
  const player = new Player();
  player.spawning = false;
  player.e = 10;
  player.n = 11;
  player.h = 62.55;
  const services = {};
  nortePlugin.init({ world, player, services });
  try {
    const upper = { ...line(98835981), cls: ROAD.PEDESTRIAN };
    const lower = line(165660759);
    const { data } = buildDeckGround({ ...tileMeta, roads: [upper, lower] });
    nortePlugin.onTileAdded('decks', group(), { ...tileMeta, plugins: { 'landmarks-norte': data } });
    player.keys.add('KeyW');
    for (let i = 0; i < 180; i++) player.update(1 / 60, world);
    assert.ok(player.n > 15);
    assert.ok(Math.abs(player.h - 62.55) < 1e-5);
    player.h = 10.55;
    assert.ok(Math.abs(world.ground(10, 12).h - 10.55) < 1e-5);
    player.h = 2;
    assert.deepEqual(world.ground(10, 12), terrain);
    nortePlugin.onTileRemoved('decks');
    player.h = 62.55;
    assert.deepEqual(world.ground(10, 12), terrain);
  } finally { nortePlugin.dispose(); }
  assert.equal(services.landmarks, undefined);
  assert.equal(world.ground(), terrain);
});

test('both directions of Porto Metro Line D share the upper Luiz I deck datum', () => {
  const { axis, height } = bridgeForLine(0, 31572985);
  const paths = routes.find(route => route.id === 'Porto-D').paths;
  assert.equal(paths.length, 2);
  for (const route of paths) {
    const { points } = decodePath(route);
    let checks = 0;
    for (let i = 0; i < points.length; i += 3) {
      const e = points[i], n = points[i + 1];
      if (Math.abs(bridgeStation(axis, e, n)) > 185 || Math.hypot(e - axis.e, n - axis.n) > 185) continue;
      assert.equal(points[i + 2], height);
      checks++;
    }
    assert.ok(checks > 0);
  }
});

for (const version of ['v3', 'v4']) {
  const base = new URL(`../../data/tiles-${version}/`, import.meta.url);
  test(`real ${version} Luiz I keeps its guide IDs and builds both model and fallback surfaces`,
    { skip: !existsSync(base) && 'National bake is absent' }, async t => {
      const { entries } = indexLandmarks(await loadLandmarkSources());
      const { e, n, zone, deckLineIds } = entries.get(luis.landmark);
      const [x, y] = tileOf(0, e, n);
      const actual = new Set();
      let batches = 0, triangles = 0;
      for (let ty = y - 1; ty <= y + 1; ty++) {
        const path = new URL(`${zone}/0/${x}/${ty}.bin.gz`, base);
        if (!existsSync(path)) continue;
        const tile = decodeTile(gunzipSync(readFileSync(path)));
        for (const road of tile.roads) if (deckLineIds.includes(road.id)) actual.add(road.id);
        const meshes = buildRoads(tile);
        for (const mesh of meshes) {
          if (!mesh.attrs?.[luis.attribute]) continue;
          batches++;
          triangles += mesh.indices.length / 3;
        }
        assert.ok(buildRoads(tile, { maskedLineIds: new Set(deckLineIds) }).every(m => !m.attrs?.[luis.attribute]));
        const upper = tile.roads.find(road => road.id === 98835981);
        if (upper) {
          const service = createLandmarkBridgeService();
          const { data } = buildDeckGround({ ...tile, roads: [upper] });
          const { originX, originY, size } = tile;
          service.onTileAdded('real', group(), { zone, level: 0, originX, originY, size, plugins: { 'landmarks-norte': data } });
          const player = new Player();
          const { pts } = upper;
          const start = [pts[0], pts[1]], end = [pts.at(-2), pts.at(-1)];
          const de = end[0] - start[0], dn = end[1] - start[1];
          const length = Math.hypot(de, dn);
          Object.assign(player, { e: originX + start[0] + de / length, n: originY + start[1] + dn / length,
            h: 62.55, yaw: Math.atan2(-de, dn), spawning: false });
          const world = {
            ground: (e, n) => service.deckGround(zone, e, n, player.h, { h: 0, water: true }, 'walk'),
            collideCircle: (e, n) => ({ e, n, hit: false }),
          };
          player.keys.add('KeyW');
          player.keys.add('ShiftLeft');
          const distance = length - 2;
          for (let travelled = 0; travelled < distance;) {
            const step = Math.min(1, distance - travelled);
            travelled += step;
            player.update(step / 6, world);
          }
          assert.ok(Math.hypot(player.e - originX - end[0], player.n - originY - end[1]) < 1.01);
          t.diagnostic(`Walked ${distance.toFixed(2)} m on the decoded upper footway`);
        }
      }
      assert.deepEqual(actual, new Set(deckLineIds));
      assert.ok(batches > 0);
      t.diagnostic(`${actual.size} deck IDs, ${batches} fallback batches, ${triangles} fallback triangles`);
    });
}
