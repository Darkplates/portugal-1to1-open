import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { ARCH } from '../../shared/enums.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL as M, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { COVER as C } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { threshingCourt } from '../../client/landscape/rural-culture.js';
import { landscapeTerrainUniforms, patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { standardShader } from '../../client/render/program-audit.mjs';

const cameras = suffix => JSON.parse(readFileSync(new URL(
  '../../tools/qa/cameras/polish-w357' + suffix + '.json', import.meta.url)));
const views = cameras('-r2');
const catalogue = [...modelData(), vineyardModel()];
// Counts from v10 using 388fd29's worker, the approved first-round build.
// Check the target within a metre of the focus, not just anywhere in the tile.
const controls = new Map([
  ['alcaide-orchard', [4608, null, C.PEAR]],
  ['poco-fundo-citrus', [4608, null, C.ORANGE]],
  ['sao-miguel-pastures', [167, null, C.GRASS]],
  ['sao-miguel-hydrangea', [586, M.SCRUB, 3]],
  ['sao-miguel-windbreak', [1012, M.CRYPTOMERIA, 0]],
  ['sao-miguel-basalt', [586, M.WALL, 2]],
  ['madeira-risers', [4238, M.POIO, C.MADEIRA_BANANA_POIO]],
  ['minho-granite', [4608, M.WALL, 0]],
  ['minho-ramada', [4608, M.TRELLIS, C.TRELLIS]],
  ['alentejo-schist', [4608, M.WALL, 3]],
  ['alentejo-eira', [4608, M.EIRA, 1]],
  ['barrocal-almond', [4608, M.ORCHARD, C.ALMOND]],
  ['barrocal-carob', [3598, M.OAK, C.CAROB]],
  ['barrocal-olive', [2417, M.ORCHARD, C.OLIVE]],
]);

test('the original São Miguel pose is retained and orchard ground has no tree discs', () => {
  const pasture = item => item.name === 'sao-miguel-pastures';
  assert.deepEqual(views.find(pasture), cameras('').find(pasture));
  assert.deepEqual(views.map(view => view.name), [...controls.keys()]);
  const shader = standardShader();
  patchLandscapeTerrain(shader, landscapeTerrainUniforms());
  assert.doesNotMatch(shader.fragmentShader, /lsTreeDisc|along \/ stride/);
  assert.match(shader.fragmentShader, /kind == C_ALMOND \|\| kind == C_CAROB \|\| kind == C_OLIVE/);
});

test('the ramada has two transverse supports and the poio has a raised stone lip', () => {
  const trellis = catalogue[M.TRELLIS], poio = catalogue[M.POIO];
  assert.equal(trellis.tris, 90);
  assert.ok(trellis.parts.some((p, i) => p === 0 && Math.abs(trellis.positions[3 * i + 2]) > 0.5));
  assert.equal(poio.tris, 14);
  assert.ok(poio.parts.some((p, i) => p === 0 && poio.positions[3 * i + 1] > 1.06));
  for (const mesh of [trellis, poio]) assert.ok(mesh.positions.every(Number.isFinite));
});

test('threshing needs a farm, wheat, a level shoulder and clearance', () => {
  const farm = { archetype: ARCH.AGRICULTURAL, ring: [138, 95, 148, 95, 148, 105, 138, 105] };
  const crops = [100, 25, -100, 0, 5, 1, 1, C.WHEAT, 0.1, 0];
  const find = (buildings, open, sample, occupied) => threshingCourt(
    { size: 512, buildings }, crops, STRIDE, C.WHEAT, open, sample, occupied);
  const yes = () => true, no = () => false, level = () => 25;
  assert.equal(find([farm], yes, level, no).h, 25.15);
  assert.equal(find([], yes, level, no), undefined);
  assert.equal(find([farm], no, level, no), undefined);
  assert.equal(find([farm], yes, x => x, no), undefined);
  assert.equal(find([farm], yes, level, yes), undefined);
  assert.equal(find([farm], yes, () => NaN, no), undefined);
});

for (const { name, lat, lon, yaw, eye, focusM = 9 } of views) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const east = e - focusM * Math.sin(yaw), north = n + focusM * Math.cos(yaw);
  const [tx, ty] = tileOf(0, east, north);
  const file = 'data/tiles-v10/' + [zone, 0, tx, ty].join('/') + '.bin.gz';
  test('R2 ' + name + ' keeps placement count and High budgets', {
    skip: !existsSync(file) && 'v10 fixture unavailable'
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const data = build(tile).data;
    const [count, model, variant] = controls.get(name);
    const x = east - tile.originX, y = north - tile.originY;
    assert.equal(data.groups.reduce((n, group) => n + group.values.length / STRIDE, 0), count);
    assert.ok(count <= TILE_INSTANCE_LIMIT);
    assert.deepEqual(data.groups, build(tile).data.groups);
    if (name === 'alentejo-eira') {
      // The former court in this grass clearing has no qualifying farmyard.
      assert.ok(!data.groups.some(g => g.model === M.EIRA));
    } else if (model === null) {
      const { side, mask } = data;
      assert.equal(mask[4 * (Math.floor(y * side / tile.size) * side + Math.floor(x * side / tile.size)) + 1], variant);
    } else {
      assert.ok(data.groups.some(group => {
        if (group.model !== model) return false;
        const v = group.values;
        for (let i = 0; i < v.length; i += STRIDE) {
          if (v[i + 7] === variant && Math.hypot(x - v[i], y + v[i + 2]) < 1) return true;
        }
        return false;
      }));
    }
    const base = terrainSampler(tile)(x, y);
    for (const range of [eye, 10, 50, 200]) {
      const plan = planScatter([data], { zone, e: east, n: north, h: base + range }, 'high', catalogue);
      assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
      assert.equal(plan.triangles, plan.groups.reduce((sum, group, id) => sum + group.length * catalogue[id].tris, 0));
    }
  });
}
