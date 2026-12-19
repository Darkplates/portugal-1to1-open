import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import test from 'node:test';
import { onlyWithHistory } from '../bake.mjs';
import assert from 'node:assert/strict';
import { plantVineyard, vineyardModel } from '../../client/landscape/vineyard.js';
import { makePreviewTile } from '../../client/landscape/preview-fixture.js';
import { COVER, seasonState } from '../../client/landscape/biomes.js';
import { MODEL, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { replay } from './vineyard-fixture.mjs';

test('trained walls join along an entire contour and stop at gaps', () => {
  const edges = Array.from({ length: 64 }, (_, i) => [i * 2, 8, i * 2 + 2, 8, 120, 0.41]);
  edges.splice(31, 2);
  const rows = [], walls = [];
  plantVineyard(edges.reverse(), 20, x => x <= 62 || x >= 66,
    (id, ...args) => (id === MODEL.VINE ? rows : walls).push(args), MODEL);
  assert.ok(rows.length > 2 && rows.length <= 20);
  assert.equal(rows.length, walls.length);
  const intervals = rows.map(([x, y, z, angle, width, height, depth, kind]) => {
    assert.equal(kind, COVER.TERRACE);
    assert.ok(y < 8 && y > 7 && z > 121 && height >= 1 && height <= 1.5);
    assert.equal(angle, 0);
    return [x - width / 2, x + width / 2];
  }).sort((a, b) => a[0] - b[0]);
  for (let x = 0; x <= 128; x += 0.125) {
    assert.equal(intervals.some(([a, b]) => a <= x && x <= b), x <= 62 || x >= 66);
  }
});

test('winter retains cordons, summer has full foliage and November has autumn pigment', () => {
  const model = vineyardModel();
  assert.equal(model.tris, 6);
  assert.equal(model.parts.filter(part => part === 0).length, 6);
  assert.equal(model.parts.filter(part => part > 0).length, 12);
  for (const month of [5, 8, 9, 10, 11]) {
    const { leaves, autumn } = seasonState((Date.UTC(2026, month, 15) - Date.UTC(2026, 0)) / 31536000000);
    if (month < 9) assert.ok(leaves === 1 && autumn < 0.1);
    else if (month < 11) assert.ok(leaves > 0.1 && autumn > 0.45);
    else assert.equal(leaves, 0);
  }
});

onlyWithHistory('Douro worker and scatter replay respect budgets and preserve island groups', async t => {
  const { before, after } = await replay();
  for (const biome of ['MADEIRA', 'AZORES']) {
    const tile = makePreviewTile(biome);
    const current = after.build(tile, { biome }), original = before.build(tile, { biome });
    if (biome === 'AZORES') {
      // W357 replaces some flowering hedge slots with windbreaks. Match each
      // old slot once by position and bearing. All other records stay exact.
      const slots = new Set();
      for (const result of [original, current]) {
        for (const group of result.data.groups) {
          if (group.model !== MODEL.SCRUB && group.model !== MODEL.CRYPTOMERIA) continue;
          const v = group.values, keep = [];
          for (let i = 0; i < v.length; i += STRIDE) {
            const key = [v[i], v[i + 2], v[i + 3]].join('/');
            if (result === original && group.model === MODEL.SCRUB && v[i + 7] === 3) {
              assert.ok(!slots.has(key));
              slots.add(key);
            } else if (result === current && slots.delete(key)) {
              assert.equal(v[i + 7], group.model === MODEL.SCRUB ? 3 : 0);
            } else keep.push(...v.subarray(i, i + STRIDE));
          }
          group.values = Float32Array.from(keep);
        }
      }
      assert.equal(slots.size, 0);
    }
    assert.deepEqual(current, original);
  }
  const tile = makePreviewTile('DOURO');
  const { data } = after.build(tile, { biome: 'DOURO' });
  assert.ok(data.groups.reduce((n, g) => n + g.values.length / STRIDE, 0) <= TILE_INSTANCE_LIMIT);
  const observer = { zone: 0, e: tile.originX + 256, n: tile.originY + 256, h: tile.terrain.heights[8320] + 40 };
  const catalogue = after.modelData();
  for (const quality of Object.keys(after.QUALITY)) {
    const plan = after.planScatter([data], observer, quality, catalogue);
    const rows = plan.groups.at(-1);
    assert.ok(rows.length > 0);
    assert.ok(plan.triangles <= after.QUALITY[quality].budget);
    assert.equal(plan.triangles, plan.groups.reduce((n, g, i) => n + catalogue[i].tris * g.length, 0));
    t.diagnostic(`${quality}: ${rows.length} rows, ${plan.triangles} triangles in ${plan.draws} draws`);
  }
});

for (const [site, lat, lon, kind] of [
  ['Estreito latadas', 32.67071441, -17.00569882, COVER.MADEIRA_VINE_POIO],
  ['Pico currais', 38.519, -28.5385, COVER.CURRAL],
]) {
  const zone = zoneForLonLat(lon, lat);
  const [x, y] = tileOf(0, ...project(zone, lon, lat));
  const path = 'data/tiles-v10/' + [zone, 0, x, y].join('/') + '.bin.gz';
  test(site + ' v10 retains identical masks and scatter', { skip: !existsSync(path) && 'v10 tile unavailable' }, async t => {
    const { before, after } = await replay();
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const original = before.build(tile).data;
    const count = original.mask.filter((v, i) => i % 4 === 1 && v === kind).length;
    t.diagnostic(path + ' target cells: ' + count);
    assert.ok(count > 0);
    assert.deepEqual(after.build(tile).data, original);
  });
}
