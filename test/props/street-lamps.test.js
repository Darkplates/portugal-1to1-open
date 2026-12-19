import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, BF, LC, PT, RF, ROAD, STYLE, SURF } from '../../shared/enums.js';
import { buildProps } from '../../client/props/build.js';
import { streetLampProfile } from '../../client/props/street-light-profile.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { buildRoads } from '../../client/ground/roads.js';

function road(id, cls, y, width, flags = 0, x = 20, end = 260) {
  return { id, cls, width, flags, pts: new Float32Array([x, y, end, y]), z: new Float32Array([12, 12]) };
}

function tile(roads, buildings = [], points = [], cover = LC.BUILTUP) {
  return { zone: 0, level: 0, x: -180, y: -205, size: 512, originX: -180 * 512, originY: -205 * 512,
    roads, buildings, points, landcover: { n: 16, cls: new Uint8Array(16 ** 2).fill(cover) } };
}

test('narrow historic frontage uses attached lanterns and an avenue uses 30 m pole spacing', () => {
  const narrow = road(10, ROAD.LIVING_STREET, 100, 4);
  const wide = road(12, ROAD.SECONDARY, 200, 16);
  const frontage = { id: 8, style: STYLE.LISBOA_ALFAMA_MOURARIA, flags: BF.HISTORIC,
    baseZ: 12, groundZ: 12, height: 7, ring: new Float32Array([5, 103, 270, 103, 270, 111, 5, 111]) };
  const fixture = tile([narrow, wide], [frontage]);
  const { lamps } = planStreetLamps(fixture);
  const walls = lamps.filter(lamp => lamp.model === 'lamp-wall');
  const poles = lamps.filter(lamp => lamp.model === 'lamp-modern');
  assert.equal(walls.length, 8);
  assert.equal(poles.length, 8);
  for (const list of [walls, poles]) {
    assert.ok(list.slice(1).every((lamp, i) => lamp.x - list[i].x === 30));
  }
  assert.ok(walls.every(lamp => lamp.y > 102.9 && lamp.y < 103 && lamp.headY < lamp.y && lamp.z === 12));
  assert.ok(poles.every(lamp => Math.abs(lamp.y - 200) > 8 && Math.abs(lamp.headY - 200) < Math.abs(lamp.y - 200)));
  assert.ok(poles.every(lamp => Math.abs(lamp.poolY - 200) < 6));
  const drawn = buildProps(fixture).instances.filter(batch => batch.model.startsWith('lamp-'));
  assert.deepEqual(drawn.map(batch => batch.matrices.length / 16), [8, 8]);
});

test('mapped fixtures suppress nearby inferred lights while rural motorways and tunnels stay dark', () => {
  const motorway = road(1, ROAD.MOTORWAY, 100, 18);
  const tunnel = road(2, ROAD.SECONDARY, 200, 7, RF.LIT | RF.TUNNEL);
  const rural = tile([motorway, tunnel], [], [], LC.FARMLAND);
  assert.deepEqual(planStreetLamps(rural).lamps, []);
  assert.ok(buildRoads(rural).every(mesh => !mesh.attrs?.aStreetPools));

  const mapped = { kind: PT.STREET_LAMP, x: 35, y: 297, z: 12, dir: 0 };
  const local = road(3, ROAD.RESIDENTIAL, 300, 6);
  const town = tile([local], [], [mapped]);
  const { lamps } = planStreetLamps(town);
  assert.equal(lamps.length, 8);
  assert.equal(lamps.filter(lamp => Math.hypot(lamp.x - 35, lamp.y - 297) < 12).length, 1);
  assert.equal(lamps[0].x, 35);
});

test('pavement triangles carry constant nearby lamp positions in decimetres', () => {
  const fixture = tile([road(9, ROAD.RESIDENTIAL, 100, 8)]);
  const { lamps } = planStreetLamps(fixture);
  const profiles = new Map(lamps.map(lamp => [
    [Math.round(lamp.poolX * 10), Math.round(lamp.poolY * 10)].join(),
    streetLampProfile(lamp.model).id,
  ]));
  const meshes = buildRoads(fixture);
  for (const material of ['gnd.asphalt', 'gnd.calcada']) {
    const mesh = meshes.find(mesh => mesh.key === material);
    const { array, itemSize } = mesh.attrs.aStreetPools;
    const models = mesh.attrs.aStreetProfiles;
    assert.ok(array instanceof Int16Array);
    assert.equal(itemSize, 4);
    assert.ok(models.array instanceof Uint8Array);
    assert.equal(models.itemSize, 2);
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const a = mesh.indices[i] * 4, b = mesh.indices[i + 1] * 4, c = mesh.indices[i + 2] * 4;
      assert.deepEqual(array.subarray(a, a + 4), array.subarray(b, b + 4));
      assert.deepEqual(array.subarray(a, a + 4), array.subarray(c, c + 4));
      for (const vertex of [a, b, c]) {
        for (const slot of [0, 1]) {
          const offset = vertex + slot * 2;
          const expected = array[offset] === -32768 ? 0 : profiles.get(array.subarray(offset, offset + 2).join());
          assert.equal(models.array[vertex / 2 + slot], expected);
        }
      }
    }
  }
});

test('a plaza without road lines gets separated poles, avoiding courtyards and mapped fixtures', () => {
  const mapped = { kind: PT.STREET_LAMP, x: 42, y: 58, z: 12, dir: 0 };
  const fixture = tile([], [], [mapped]);
  fixture.terrain = { n: 2, heights: new Float32Array(4).fill(12) };
  fixture.areas = [{ cls: AREA.PLAZA, rings: [
    new Float32Array([20, 20, 105, 20, 105, 105, 20, 105]),
    new Float32Array([65, 65, 65, 85, 85, 85, 85, 65]),
  ] }];
  const { lamps } = planStreetLamps(fixture);
  assert.equal(lamps[0].x, 42);
  assert.ok(lamps.length >= 5);
  for (const [i, lamp] of lamps.entries()) {
    assert.ok(!(lamp.x > 65 && lamp.x < 85 && lamp.y > 65 && lamp.y < 85));
    assert.ok(lamps.slice(0, i).every(other => Math.hypot(lamp.poolX - other.poolX, lamp.poolY - other.poolY) >= 22));
  }
});

test('the shared plan rejects open-water poles and seats pier lamps on the raised deck', () => {
  const pier = { ...road(32, ROAD.FOOTWAY, 100, 1.8, RF.LIT, 66, 96), surface: SURF.WOOD };
  const bridge = road(33, ROAD.SECONDARY, 165, 6, RF.BRIDGE | RF.LIT, 51, 111);
  bridge.z.fill(15);
  const mapped = { kind: PT.STREET_LAMP, x: 82, y: 130, z: 12, dir: 0 };
  const fixture = tile([pier, bridge], [], [mapped]);
  fixture.terrain = { n: 2, heights: new Float32Array(4).fill(12) };
  fixture.areas = [{ cls: AREA.WATER, z: 12.2, rings: [[40, 65, 120, 65, 120, 200, 40, 200]] }];
  const plan = planStreetLamps(fixture);
  assert.deepEqual(plan.waterPlacement, { droppedLamps: 1, movedLamps: 1 });
  const pierLamp = plan.lamps.find(lamp => lamp.y < 120);
  assert.ok(Math.abs(pierLamp.y - 100) < 0.9);
  assert.ok(Math.abs(pierLamp.z - 12.7) < 0.001);
  assert.ok(plan.lamps.some(lamp => lamp.y > 150 && lamp.z > 15));
  assert.ok(!plan.nearest(82, 130, 12, 4)[0]);
  const drawn = buildProps(fixture).instances.filter(batch => batch.model.startsWith('lamp-'));
  assert.equal(drawn.reduce((sum, batch) => sum + batch.matrices.length / 16, 0), plan.lamps.length);
});

test('a bad inland polygon keeps lamps on both stacked bridges at their baked heights', () => {
  const low = { ...road(32, ROAD.FOOTWAY, 100, 2, RF.BRIDGE | RF.LIT, 66, 96), z: [12, 12] };
  const high = { ...low, id: 33, flags: low.flags | RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT,
    pts: [75, 85, 75, 115], z: [18, 18] };
  const mapped = { kind: PT.STREET_LAMP, x: 75, y: 100, z: 12.05, dir: 0 };
  const open = { ...mapped, x: 98, y: 130 };
  const fixture = tile([low, high], [], [mapped, open]);
  fixture.areas = [{ cls: AREA.WATER, z: 16, rings: [[40, 65, 120, 65, 120, 200, 40, 200]] }];
  const plan = planStreetLamps(fixture);
  assert.ok(plan.lamps.some(lamp => lamp.z === mapped.z && lamp.x === mapped.x && lamp.y === mapped.y));
  assert.ok(plan.lamps.some(lamp => lamp.z > 18));
  assert.ok(!plan.lamps.some(lamp => lamp.x === open.x && lamp.y === open.y));
});
