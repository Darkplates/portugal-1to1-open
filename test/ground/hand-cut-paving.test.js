import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAreas, buildRoads } from '../../client/ground/build.js';
import { createGroundMaterials } from '../../client/ground/materials.js';
import { hasLimestoneFan, patchIslandPaving } from '../../client/ground/paving.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { AREA, RF, ROAD, SURF, ZONE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';

const residents = id => ({ id, cls: ROAD.RESIDENTIAL, width: 5, flags: RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT,
  surface: SURF.ASPHALT, pts: new Float32Array([0, 100, 256, 100, 512, 100]), z: new Float32Array(3) });

test('ordinary limestone ribbons retain a stable fan decision per feature and side', () => {
  const id = Array.from({ length: 64 }, (_, n) => n + 1)
    .find(n => hasLimestoneFan(n, 1) !== hasLimestoneFan(n, -1));
  assert.ok(id);
  const tile = emptyTile(ZONE.MAINLAND, 0, -170, -206);
  tile.roads = [residents(id)];
  const roadMesh = quality => buildRoads(tile, { quality }).find(mesh => mesh.key === 'gnd.calcada');
  for (const tier of ['low', 'medium']) assert.equal(roadMesh(tier).attrs.aPavingFan, undefined);
  for (const tier of ['high', 'ultra']) {
    const mesh = roadMesh(tier);
    const { array } = mesh.attrs.aPavingFan;
    assert.ok(array.includes(0) && array.includes(1));
    for (let i = 0; i < array.length; i++) {
      const side = -mesh.positions[i * 3 + 2] > 100 ? 1 : -1;
      assert.equal(array[i], Number(hasLimestoneFan(id, side)));
    }
    for (let i = 0; i < mesh.indices.length; i += 3)
      assert.equal(new Set(mesh.indices.subarray(i, i + 3).map(vertex => array[vertex])).size, 1);
  }
});

test('mapped pedestrian polygons carry their own fan decision without changing their faces', () => {
  const id = Array.from({ length: 64 }, (_, n) => n + 1).find(n => hasLimestoneFan(n));
  const tile = emptyTile(ZONE.MAINLAND, 0, -170, -206);
  tile.areas = [{ id, cls: AREA.FOOTWAY_AREA, surface: SURF.CALCADA,
    rings: [new Float32Array([20, 20, 40, 20, 40, 40, 20, 40])] }];
  const areaMesh = quality => buildAreas(tile, { quality }).find(mesh => mesh.key === 'gnd.calcada');
  const high = areaMesh('high'), medium = areaMesh('medium');
  assert.ok(high.attrs.aPavingFan.array.every(value => value === 1));
  assert.equal(medium.attrs.aPavingFan, undefined);
  assert.deepEqual(high.indices, medium.indices);
  assert.deepEqual(high.positions, medium.positions);
});

test('the production calçada program filters relief and sheen with the hand-cut stone fade', () => {
  const player = { zone: ZONE.MAINLAND };
  const material = patchIslandPaving(createGroundMaterials({ THREE: auditThree, player })['gnd.calcada'], player);
  const shader = standardShader();
  material.onBeforeCompile(shader);
  assert.deepEqual(material.defaultAttributeValues.aPavingFan, [0]);
  assert.match(shader.vertexShader, /flat varying float vPavingFan/);
  assert.match(shader.fragmentShader, /cut\.y \* \(0\.12 \+ 0\.32 \* polish\)/);
  assert.match(shader.fragmentShader, /dFdx\(groundStoneSurface\.x\)/);
  assert.match(shader.fragmentShader, /top \* fade/);
  assert.match(shader.fragmentShader, /smoothstep\(225\.0, 625\.0, range2\)/);
});
