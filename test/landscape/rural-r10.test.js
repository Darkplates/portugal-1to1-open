import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { LC } from '../../shared/enums.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL as M, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { COVER as C } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { vineyardModel } from '../../client/landscape/vineyard.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { mountainEntry } from '../../client/landscape/rural-mountain.js';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w357-r10.json', import.meta.url)));
const catalogue = [...modelData(), vineyardModel()];
const totals = [36, 227, 106, 1041, 712, 1322, 3122, 1333, 1293, 4608, 4608];
const heights = [19, 19, 19, 18, 14, 30, 32, 12, 15, 300, 1000];
const count = groups => groups.reduce((s, g) => s + g.values.length / STRIDE, 0);
const file = (x, y) => 'data/tiles-v10/0/0/' + x + '/' + y + '.bin.gz';
const read = path => decodeTile(gunzipSync(readFileSync(path)));

test('R10 alpine scrub needs an open mainland site above 1500 m', () => {
  const values = Float32Array.of(2, 1500, -2, 0, 1, 1, 1, 5, .42, 0);
  const site = { zone: 0, level: 0, size: 512, side: 1, originX: 88 * 512, originY: 142 * 512,
    mask: Uint8Array.of(LC.SCRUB, C.SCRUB, 0, 0), groups: [{ model: M.SCRUB, values }] };
  const kind = data => mountainEntry(data, M, STRIDE).groups[0].values[7];
  assert.equal(kind(site), 5);
  values[1]++;
  assert.equal(kind(site), 8);
  assert.equal(kind({ ...site, zone: 1 }), 5);
  assert.equal(kind({ ...site, level: 1 }), 5);
  assert.equal(kind({ ...site, originY: 0 }), 5);
  assert.equal(kind({ ...site, groups: [{ model: M.SCRUB, values, garden: true }] }), 5);
  assert.equal(kind({ ...site, mask: Uint8Array.of(LC.WATER, C.NONE, 0, 0) }), 5);
});

for (const [j, { name, lat, lon, focusM, yaw, h }] of cameras.entries()) {
  const [e, n] = project(0, lon, lat);
  const x = e - focusM * Math.sin(yaw), y = n + focusM * Math.cos(yaw);
  const target = file(...tileOf(0, x, y)), camera = file(...tileOf(0, e, n));
  test('R10 ' + name + ' preserves dry roots, absolute pose and High limits', {
    skip: (!existsSync(target) || !existsSync(camera)) && 'v10 fixture unavailable',
  }, () => {
    const tile = read(target), eye = read(camera);
    assert.ok(Math.abs(h - terrainSampler(eye)(e - eye.originX, n - eye.originY) - heights[j]) < .001);
    const raw = build(tile).data, entry = mountainEntry(raw, M, STRIDE, tile.terrain);
    const repeat = build(tile).data;
    assert.deepEqual(raw.groups, repeat.groups);
    assert.deepEqual(entry.groups, mountainEntry(repeat, M, STRIDE, tile.terrain).groups);
    assert.equal(count(entry.groups), totals[j]);
    assert.ok(count(entry.groups) <= TILE_INSTANCE_LIMIT);
    const high = planScatter([entry], { zone: 0, e, n, h }, 'high', catalogue);
    const by = id => entry.groups.filter(g => g.model === id);
    const has = k => by(M.SCRUB).some(g => g.values.some((v, i) => i % STRIDE === 7 && v === k));
    if (name.includes('salt')) {
      const pads = high.groups[M.WALL].filter(g => g.values[g.i + 7] === 51);
      assert.equal(pads.length, high.groups[M.SALT_MOUND].length);
      assert.equal(high.groups[M.GREENHOUSE].length, 1);
      for (const root of [...high.groups[M.GREENHOUSE], ...high.groups[M.SALT_MOUND]]) {
        assert.ok(pads.some(p => {
          const a = p.values[3], dx = root.x - p.x, dn = root.n - p.n;
          return Math.abs(p.h + p.values[5] - root.h) < 1e-5 &&
            Math.abs(dx * Math.cos(a) + dn * Math.sin(a)) + root.values[4] * (root.model === M.GREENHOUSE ? .5 : .63) <= p.values[4] / 2 &&
            Math.abs(dx * Math.sin(a) - dn * Math.cos(a)) + root.values[6] * (root.model === M.GREENHOUSE ? .5 : .66) <= p.values[6] * .36;
        }));
      }
    } else if (name.startsWith('lagoa')) {
      const shore = by(M.GRANITE_BOULDER).at(-1).values;
      assert.equal(shore.length / STRIDE, 28);
      for (let i = 0; i < shore.length; i += STRIDE) {
        const col = Math.floor(shore[i] / 4), row = Math.floor(-shore[i + 2] / 4);
        const cell = (u, v) => entry.mask[4 * (v * entry.side + u)];
        assert.notEqual(cell(col, row), LC.WATER);
        assert.ok(shore[i + 1] < terrainSampler(tile)(shore[i], -shore[i + 2]));
        assert.ok(Array.from({ length: 49 }, (_, k) => cell(col + k % 7 - 3, row + Math.floor(k / 7) - 3)).includes(LC.WATER));
      }
    } else if (name.startsWith('estrela')) assert.ok(has(8) && by(M.GRANITE_BOULDER).length);
    else if (name.startsWith('geres')) assert.equal(count(by(M.GRANITE_BOULDER)), 400);
    else if (name.startsWith('mata')) assert.ok(count(by(M.PINE)) > 300 && count(by(M.OAK)) > 300);
    else if (heights[j] < 300) assert.ok(has(9) && has(10));
    else assert.ok(high.groups[M.TERRACE].length > 1000 && high.groups.at(-1).length > 1000);
    const base = terrainSampler(tile)(x - tile.originX, y - tile.originY);
    for (const plan of [high, ...[10, 50, 200].map(z =>
      planScatter([entry], { zone: 0, e: x, n: y, h: base + z }, 'high', catalogue))]) {
      assert.ok(plan.draws <= 25 && plan.triangles <= QUALITY.high.budget);
    }
  });
}
