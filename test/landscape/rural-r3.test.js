import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL as M, STRIDE, TILE_INSTANCE_LIMIT, ROW } from '../../client/landscape/build.js';
import { COVER as C, seasonState } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { landscapeTerrainUniforms, patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { standardShader } from '../../client/render/program-audit.mjs';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w357-r3.json', import.meta.url)));
const catalogue = [...modelData(), vineyardModel()];
// Measured in the R2 worker before changing the shader. Model counts include
// other species that share the same geometry in the decoded tile.
const controls = new Map([
  ['vinho-verde', [C.TRELLIS, M.TRELLIS, 571, 4608]],
  ['bairrada', [C.VINE, M.VINE, 2514, 4608]],
  ['alentejo-vineyard', [C.VINE, M.VINE, 2186, 4179]],
  ['montado', [C.MONTADO, M.OAK, 190, 1432]],
  ['eucalyptus', [C.EUCALYPTUS, M.EUCALYPTUS, 650, 3848]],
  ['ribatejo-rice', [C.RICE, M.CROP, 4608, 4608]],
  ['sado-rice', [C.RICE, M.CROP, 3497, 4608]],
  ['aveiro-salt', [C.SALT, M.SALT_MOUND, 25, 36]],
  ['figueira-salt', [C.SALT, M.SALT_MOUND, 73, 227]],
  ['castro-marim-salt', [C.SALT, M.SALT_MOUND, 55, 106]],
  ['algarve-orange', [C.ORANGE, M.ORCHARD, 1385, 4608]],
]);

test('R3 covers every target and shares the opaque reflection only on wet cells', () => {
  assert.deepEqual(cameras.map(c => c.name), [...controls.keys()]);
  const shader = standardShader();
  patchLandscapeTerrain(shader, landscapeTerrainUniforms());
  assert.match(shader.fragmentShader, /\(lsDetailCover.x == C_RICE \|\| lsDetailCover.x == C_SALT\) && lsMoisture > 0.0/);
  assert.doesNotMatch(shader.fragmentShader, /lsTreeDisc/);
  assert.equal(seasonState(0.85).riceFlood, 0);
  assert.equal(seasonState(0.45).riceFlood, 1);
});

for (const { name, lat, lon, yaw, eye, focusM } of cameras) {
  const [e, n] = project(0, lon, lat);
  const x = e - focusM * Math.sin(yaw), y = n + focusM * Math.cos(yaw);
  const [tx, ty] = tileOf(0, x, y);
  const file = 'data/tiles-v10/0/0/' + tx + '/' + ty + '.bin.gz';
  test('R3 ' + name + ' keeps the target, placements and High draw budgets', {
    skip: !existsSync(file) && 'v10 fixture unavailable'
  }, () => {
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const data = build(tile).data;
    const { groups, mask, side } = data;
    const [kind, model, amount, total] = controls.get(name);
    const cell = tile.size / side;
    const u = x - tile.originX, v = y - tile.originY;
    const index = Math.floor(v / cell) * side + Math.floor(u / cell);
    assert.equal(mask[index * 4 + 1], kind);
    const values = groups.find(g => g.model === model).values;
    // R4 trades cereal clusters one for one for trees beside mapped ditches.
    const bankTrees = name === 'ribatejo-rice' ? groups.reduce((n, g) =>
      n + (g.model === M.CYPRESS || g.model === M.TALL_TREE ? g.values.length / STRIDE : 0), 0) : 0;
    const sheds = kind === C.SALT ? groups.find(g => g.model === M.GREENHOUSE).values : [];
    if (kind === C.SALT) assert.equal(sheds[7], C.SALT);
    assert.equal((values.length + sheds.length) / STRIDE + bankTrees, amount);
    assert.equal(groups.reduce((sum, g) => sum + g.values.length / STRIDE, 0), total);
    assert.ok(total <= TILE_INSTANCE_LIMIT);
    const repeat = build(tile).data;
    assert.deepEqual(groups, repeat.groups);
    assert.deepEqual(mask, repeat.mask);
    if (kind === C.EUCALYPTUS) {
      // No planted stem may sit in a cleared inter-row lane.
      const spacing = ROW[kind][1];
      const direction = mask[index * 4 + 2] * Math.PI / 255;
      const focusRow = (y * Math.cos(direction) - x * Math.sin(direction)) / spacing - mask[index * 4 + 3] / 255;
      const lane = (focusRow - 0.5) / 12;
      assert.ok(Math.abs(lane - Math.round(lane)) * 12 * spacing < 0.01);
      let stems = 0;
      for (let i = 0; i < values.length; i += STRIDE) {
        if (values[i + 7] !== kind) continue;
        const east = tile.originX + values[i], north = tile.originY - values[i + 2];
        const at = Math.floor(-values[i + 2] / cell) * side + Math.floor(values[i] / cell);
        const angle = mask[4 * at + 2] * Math.PI / 255;
        const row = (north * Math.cos(angle) - east * Math.sin(angle)) / spacing - mask[4 * at + 3] / 255;
        const offset = (row - 0.5) / 12;
        assert.ok(Math.abs(offset - Math.round(offset)) * 12 * spacing > 2);
        stems++;
      }
      assert.ok(stems > 0);
    }
    const heightAt = terrainSampler(tile);
    for (const range of [eye, 10, 50, 200]) {
      const east = range === eye ? e : x, north = range === eye ? n : y;
      const h = heightAt(east - tile.originX, north - tile.originY) + range;
      const plan = planScatter([data], { zone: 0, e: east, n: north, h }, 'high', catalogue);
      assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
      assert.equal(plan.triangles, plan.groups.reduce((sum, g, i) => sum + g.length * catalogue[i].tris, 0));
    }
  });
}
