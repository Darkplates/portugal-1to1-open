import test from 'node:test';
import assert from 'node:assert/strict';
import { AREA, BF, RF, ROAD, STYLE } from '../../shared/enums.js';
import { build, findFacade, PRESETS } from '../../client/heritage/build.js';
import { demoTile } from '../../client/heritage/demo.js';
import { approach } from '../../client/heritage/approach.js';
import { Batch } from '../../client/heritage/geometry.js';
import { frame, paletteAt, roadIndex } from '../../client/heritage/site.js';

const palette = paletteAt({}, 0, 0, 1, STYLE.MINHO_GRANITE);
function entrance(tile) {
  const b = new Batch();
  approach(b, tile, { ...frame(10, 10, 1, 0), width: 7 }, 0, 2, palette);
  return b;
}

test('adro inlay respects mapped boundaries, holes and terrain', () => {
  const plaza = [7, 6, 13, 6, 13, 11, 7, 11];
  const mapped = (rings, cls = AREA.PLAZA) => ({ areas: [{ cls, rings }] });
  const a = entrance(mapped([plaza]));
  assert.equal(a.triangles, 10);
  assert.ok(a.normals.every((v, i) => i % 3 !== 1 || v > .99));
  assert.equal(entrance(mapped([plaza], AREA.PARK)).triangles, 0);
  assert.equal(entrance(mapped([plaza, [9,8,10,8,10,9,9,9]])).triangles, 0);
  assert.equal(entrance(mapped([[7,6,9,6,9,9,10,9,10,6,13,6,13,11,7,11]])).triangles, 0);
  const terrain = { n: 2, heights: [2,2,2,2] };
  assert.equal(entrance({ ...mapped([plaza]), terrain }).triangles, 0);
});

test('only the aligned surface stair gets paired end stones, independent of way direction', () => {
  const steps = { cls: ROAD.STEPS, width: 3, z: [0,-1], pts: [10,8,10,4] };
  const stones = change => entrance({ roads: [{ ...steps, ...change }] });
  assert.equal(stones().triangles, 48);
  assert.deepEqual(stones(), stones({ z: [-1,0], pts: [10,4,10,8] }));
  for (const change of [{ layer: 1 }, { flags: RF.TUNNEL }, { flags: RF.BRIDGE },
    { cls: ROAD.PATH }, { pts: [10,8,12,8] }, { z: [3,0] }, { width: 1 }])
    assert.equal(stones(change).triangles, 0);
});

test('regional changes use mapped archetypes and never infer fortification from a name', () => {
  const { buildings } = demoTile();
  const colors = new Set();
  for (const style of [STYLE.MINHO_GRANITE, STYLE.BEIRA_SCHIST, STYLE.ALENTEJO_WHITE,
    STYLE.MADEIRA, STYLE.AZORES]) {
    const b = { ...buildings[0], style, name: '', flags: 0 };
    const tile = { zone: 0, mock: true, buildings: [b] };
    const result = build(tile);
    assert.deepEqual(result, build({ ...tile, buildings: [{ ...b, name: 'fortaleza' }] }));
    colors.add(result.meshes[0].colors.join(','));
    assert.equal(build({ ...tile, buildings: [{ ...b, flags: BF.LANDMARK }] }).meshes, undefined);
    for (const [quality, preset] of Object.entries(PRESETS))
      assert.ok(build(tile, { quality }).data.triangles.church <= preset.limit);
  }
  assert.equal(colors.size, 5);
});

test('plaza dressing is integrated at High and absent from the silhouette', () => {
  const tile = { mock: true, zone: 0, buildings: [demoTile().buildings[1]] };
  const f = findFacade(tile.buildings[0].ring, roadIndex([]));
  const ring = [-5, -5, 5, -5, 5, 5, -5, 5].map((p,i) => p + (i % 2 ? f.y : f.x));
  const mapped = { ...tile, areas: [{ cls: AREA.PLAZA, rings: [ring] }] };
  assert.equal(build(mapped).data.triangles.chapel, build(tile).data.triangles.chapel + 10);
  assert.deepEqual(build(mapped, { level: 1 }), build(tile, { level: 1 }));
});

test('the four canvas panels have volume, matching backs and stay within the rotor disc', () => {
  const tile = demoTile();
  const result = build(tile);
  const rotor = result.meshes.find(m => m.attrs.aHeritagePivot);
  const { positions, indices, colors, attrs } = rotor;
  const pivot = attrs.aHeritagePivot.array, axis = attrs.aHeritageAxis.array;
  const cloth = [];
  for (let i = 0; i < indices.length; i += 3) {
    const j = indices[i];
    if (colors[3*j] < 120 || colors[3*j+1] < 100) continue;
    const offsets = [];
    for (const k of indices.subarray(i, i+3)) {
      const dx = positions[3*k] - pivot[4*k], dy = positions[3*k+1] - pivot[4*k+1];
      const dz = positions[3*k+2] - pivot[4*k+2];
      const depth = dx * axis[2*k] + dz * axis[2*k+1];
      assert.ok(Math.hypot(dx,dy,dz) < 4.2);
      offsets.push(depth);
    }
    assert.ok(Math.max(...offsets) > .19 && Math.min(...offsets) < .001);
    cloth.push(colors[j*3]);
  }
  assert.equal(cloth.length, 4 * 3 * 2);
  assert.equal(new Set(cloth).size, 3);
  assert.deepEqual(result, build(tile));
});
