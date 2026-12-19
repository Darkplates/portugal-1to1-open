import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { ARCH, AREA, LC, PT } from '../../shared/enums.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL as M, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { COVER as C } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { threshingCourt } from '../../client/landscape/rural-culture.js';
import { CHERRY, POPLAR, WILLOW, valleyCover } from '../../client/landscape/rural-fabric.js';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w357-r4.json', import.meta.url)));
const catalogue = [...modelData(), vineyardModel()];
// Reference counts measured with the reconstructed R3 worker at the focus.
const controls = new Map([
  ['lordelo', [1471]], ['pacos-de-ferreira', [5]], ['former-eira', [4608]],
  ['monte-eira', [2606, M.EIRA, 1]], ['sousa-ramada', [1471, M.TRELLIS, C.TRELLIS]],
  ['douro-hedge', [4608, M.SCRUB, 0]], ['tras-os-montes-wall', [3855, M.WALL, 0]],
  ['souto', [3855, M.ORCHARD, C.CHESTNUT]], ['fundao-cherry', [4608, M.ORCHARD, CHERRY]],
  ['beira-olive', [4608, M.ORCHARD, C.OLIVE]], ['leziria-ditch', [4608, M.TALL_TREE, WILLOW]],
  ['oeste-rocha', [4608, M.ORCHARD, C.PEAR]], ['oeste-greenhouses', [4608, M.GREENHOUSE, C.GREENHOUSE]],
  ['estrela-pasture', [2405, M.WALL, 0]],
]);

test('Norte fills gaps but leaves obstacles and explicit surfaces intact', () => {
  const tile = { size: 32, originX: 0, originY: 0, areas: [
    { cls: AREA.CONSTRUCTION, rings: [[0, 0, 8, 0, 8, 8, 0, 8]] }
  ] };
  const mask = new Uint8Array(4 * 16), blocked = new Uint8Array(16);
  for (let i = 0; i < 16; i++) mask[i * 4] = LC.RESIDENTIAL;
  blocked[1] = 1;
  mask[8] = LC.INDUSTRIAL;
  mask[12] = LC.QUARRY;
  mask[13] = C.QUARRY;
  mask[16] = LC.ROAD_SURFACE;
  mask[20] = LC.WATER;
  const before = mask.slice(0, 24);
  assert.ok(valleyCover(tile, mask, 4, blocked));
  assert.deepEqual(mask.slice(0, 24), before);
  assert.equal(mask[25], C.GRASS);
});

test('a lone house and mapped tree crowns exclude threshing courts', () => {
  const farm = { archetype: ARCH.AGRICULTURAL, ring: [138, 95, 148, 95, 148, 105, 138, 105] };
  const crops = [100, 25, -100, 0, 5, 1, 1, C.WHEAT, 0.1, 0];
  const find = (b, points) => threshingCourt({ size: 512, buildings: [b], points }, crops, STRIDE,
    C.WHEAT, () => true, () => 25, () => false);
  assert.equal(find({ ...farm, archetype: ARCH.RURAL_HOUSE }, []), undefined);
  const trees = [[143, 84], [143, 116], [127, 100], [159, 100]].map(([x, y]) => ({ x, y, kind: PT.TREE }));
  assert.equal(find(farm, trees), undefined);
  assert.equal(find(farm, []).h, 25.15);
  const mesh = catalogue[M.EIRA];
  assert.ok(mesh.parts.some((p, i) => p === 2 && mesh.positions[3 * i + 1] > 0.1));
  assert.ok(mesh.tris <= 134);
  assert.deepEqual(cameras.map(c => c.name), [...controls.keys()]);
});

for (const camera of cameras) {
  const { name, lat, lon, h, focusM, yaw } = camera;
  const [e, n] = project(0, lon, lat);
  const x = e - focusM * Math.sin(yaw), y = n + focusM * Math.cos(yaw);
  const [tx, ty] = tileOf(0, x, y);
  const file = 'data/tiles-v10/0/0/' + tx + '/' + ty + '.bin.gz';
  test('R4 ' + name + ' preserves worker totals, determinism and High caps', {
    skip: !existsSync(file) && 'v10 fixture unavailable'
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const data = build(tile).data, { mask, groups, side } = data;
    const [total, model, variant] = controls.get(name);
    assert.ok(Number.isFinite(h) && camera.eye == null);
    assert.equal(groups.reduce((sum, g) => sum + g.values.length / STRIDE, 0), total);
    assert.ok(total <= TILE_INSTANCE_LIMIT);
    const repeat = build(tile).data;
    assert.deepEqual(mask, repeat.mask);
    assert.deepEqual(groups, repeat.groups);
    const u = x - tile.originX, v = y - tile.originY;
    const heightAt = terrainSampler(tile);
    const records = [];
    for (const g of groups) for (let i = 0; i < g.values.length; i += STRIDE) {
      records.push([g.model, ...g.values.subarray(i, i + STRIDE)]);
    }
    if (model != null) {
      assert.ok(records.some(([id, a, , z, , , , , k]) =>
        id === model && variant === k && Math.hypot(u - a, v + z) < 1));
    } else if (name === 'former-eira') {
      assert.ok(!records.some(([id]) => id === M.EIRA));
    } else {
      assert.ok(Math.abs(h - heightAt(e - tile.originX, n - tile.originY) - 300) < 0.01);
      const phases = new Set();
      let grass = 0;
      for (let i = 0; i < mask.length; i += 4) {
        if (mask[i + 1] === C.GRASS) { grass++; phases.add(mask[i + 3]); }
      }
      assert.ok(grass > side * side * 0.40 && phases.size >= 12);
    }
    if (name === 'leziria-ditch') assert.ok(records.filter(r => r[8] === POPLAR).length >= 10);
    if (name === 'monte-eira') {
      assert.ok(tile.buildings.some(b => b.archetype === ARCH.AGRICULTURAL &&
        b.ring.some((a, i) => i % 2 === 0 && Math.hypot(u - a, v - b.ring[i + 1]) < 30)));
      for (const [id, a, , z, , sx, , sz] of records) {
        if (id !== M.EIRA) assert.ok(Math.hypot(a - u, z + v) >= 6.2 + 0.82 * Math.max(sx, sz));
      }
    }
    for (const range of [null, 10, 50, 200]) {
      const pose = range == null ? { zone: 0, e, n, h } : { zone: 0, e: x, n: y, h: heightAt(u, v) + range };
      const plan = planScatter([data], pose, 'high', catalogue);
      assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
      assert.equal(plan.triangles, plan.groups.reduce((sum, g, i) => sum + g.length * catalogue[i].tris, 0));
    }
  });
}
