import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, MAT, ROOF } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { NIGHT_CURTAIN, nightBayCount } from '../../client/buildings/night-windows.js';
import { building } from './fixture.js';

test('compact walls preserve the seed, width and window bay identity of a detailed facade', () => {
  for (const material of [MAT.PLASTER, MAT.GLASS]) {
    const tile = { buildings: [building({ material, roofShape: ROOF.NONE })] };
    const near = buildBuildings(tile, { detail: 1 })[0];
    const far = buildBuildings(tile, { detail: 0 })[0];
    const { aBldLightGrid: { array: grid }, aBldLightMetres: { array: metres } } = far.attrs;
    const { aSeedGrade, aFloorH, aGroundFloorH, aBayW, aWallW } = near.attrs;
    assert.deepEqual(far.positions, near.positions);
    for (let i = 0; i < near.positions.length / 3; i++) {
      const m = i * 3, g = i * 4, u = i * 2;
      assert.equal(grid[g], aSeedGrade.array[m]);
      assert.equal(metres[m], near.uvs[u]);
      assert.ok(Math.abs(metres[m + 1] - near.uvs[u + 1]) < 0.001);
      assert.equal(metres[m + 2], aWallW.array[i]);
      assert.equal(grid[g + 1] % NIGHT_CURTAIN,
        nightBayCount(aWallW.array[i], aBayW.array[i], false, material === MAT.GLASS));
      assert.equal(grid[g + 1] >= NIGHT_CURTAIN, material === MAT.GLASS);
      assert.ok(Math.abs((grid[g + 3] & 255) * 0.1 - aFloorH.array[i]) <= 0.051);
      assert.ok(Math.abs((grid[g + 3] >> 8) * 0.1 - aGroundFloorH.array[i]) <= 0.051);
    }
  }
});

test('compact ruin walls and narrow returns have no night windows', () => {
  const ruin = building({ archetype: ARCH.RUIN });
  const narrow = building({ id: 2, roofShape: ROOF.NONE,
    ring: Float32Array.of(0, 0, 1, 0, 1, 12, 0, 12) });
  for (const [record, lit] of [[ruin, false], [narrow, true]]) {
    const [far] = buildBuildings({ buildings: [record] }, { detail: 0 });
    const { aBldLightGrid: { array: grid }, aBldLightMetres: { array: metres } } = far.attrs;
    for (let i = 0; i < far.positions.length / 3; i++) {
      assert.equal(grid[i * 4 + 1] > 0, lit && metres[i * 3 + 2] >= 1.15);
    }
  }
});

test('compact roof-only canopies keep zero emissive bays for opaque and glazed fascia', () => {
  for (const material of [MAT.PLASTER, MAT.GLASS]) {
    const tile = { buildings: [building({ archetype: ARCH.ROOF_ONLY, material, roofShape: ROOF.FLAT,
      minHeight: 4.98, height: 5.2, roofHeight: 0 })] };
    const far = buildBuildings(tile, { detail: 0 }).find(mesh => mesh.key === 'bld.facade.far');
    assert.ok(far);
    const grid = far.attrs.aBldLightGrid.array;
    for (let i = 1; i < grid.length; i += 4) assert.equal(grid[i], 0);
  }
});
