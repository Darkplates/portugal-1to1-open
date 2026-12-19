import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { coastBox, coastForTile, coastlineChains, prepareCoast } from '../../client/ground/coast-source.js';
import { COAST_LAND, COAST_SEA, indexCoastline } from '../../client/ground/coastline.js';
import { sampleVectorShore, vectorShore, VECTOR_RANGE } from '../../client/ocean/coast-vector.js';
import { matchingRows, readFeatureBuckets } from '../../pipeline/dem/feature-buckets.js';
import { project, tileOf, l2CellOf } from '../../shared/geo.js';

const source = 'data/features-v4';
const sites = [['Espichel', -9.2222, 38.415], ['Piedade', -8.66740613, 37.07839825]];
const size = 512;

function descriptor(x, y) {
  return { zone: 0, level: 0, originX: x * size, originY: y * size, size };
}

function distance(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

test('unprepared tile coast and raster are identical to the coarse snapshot', () => {
  const tile = descriptor(-186, -271);
  const actual = coastForTile(tile);
  assert.equal(actual.precise, undefined);
  const reference = indexCoastline(coastlineChains(tile.zone));
  const box = coastBox(tile.originX, tile.originY, size);
  assert.deepEqual(actual.index.raster(box, 128), reference.raster(box, 128));
  assert.deepEqual(actual.index.edges(box), reference.edges(box));
});

for (const [site, lon, lat] of sites) {
  test(`${site}: precise regional segments follow local source OSM within 3 m`, {
    skip: !existsSync(source) && 'No features-v4 extraction',
  }, async t => {
    const [e, n] = project(0, lon, lat), [bx, by] = l2CellOf(e, n);
    const [tx, ty] = tileOf(0, e, n);
    const ways = new Map(), precise = new Set();
    const scope = 450;
    for await (const { rows } of readFeatureBuckets(source, (z, x, y) => z === 0 &&
      Math.abs(x - bx) <= 1 && Math.abs(y - by) <= 1)) {
      for (const { t, id, tags, pts } of matchingRows(rows, /"natural"\s*:\s*"coastline"/g)) {
        if (t === 'l' && tags.natural === 'coastline') ways.set(id, pts);
      }
    }
    for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
      const tile = descriptor(x, y);
      assert.equal(await prepareCoast(tile), true);
      const coast = coastForTile(tile);
      if (!coast.precise) continue;
      for (const edge of coast.index.edges(coastBox(tile.originX, tile.originY, size))) precise.add(edge);
    }
    assert.ok(precise.size > 20);
    let longest = 0, error = 0, checked = 0;
    for (const edge of precise) longest = Math.max(longest, Math.hypot(edge.bx - edge.x, edge.by - edge.y));
    for (const pts of ways.values()) for (let i = 1; i < pts.length; i++) {
      const [x, y] = pts[i - 1], [u, v] = pts[i];
      const count = Math.ceil(Math.hypot(u - x, v - y) / 4);
      for (let j = 0; j <= count && count; j++) {
        const px = x + j / count * (u - x), py = y + j / count * (v - y);
        if (Math.hypot(px - e, py - n) > scope) continue;
        let nearest = Infinity;
        for (const edge of precise) nearest = Math.min(nearest, distance(px, py, edge.x, edge.y, edge.bx, edge.by));
        checked++;
        error = Math.max(error, nearest);
      }
    }
    assert.ok(checked > 100);
    assert.ok(error < 3, `${error} m`);
    assert.ok(longest <= 25, `${longest} m`);
    t.diagnostic(`${checked} OSM samples, ${precise.size} edges, maximum ${error.toFixed(3)} m offset; ${longest.toFixed(3)} m edge`);

    const tile = descriptor(tx, ty), coast = coastForTile(tile);
    const field = vectorShore(tile, size, 128);
    assert.ok(field);
    const edges = coast.index.edges(coastBox(tile.originX, tile.originY, size, VECTOR_RANGE + 4));
    for (let y = 2; y < size; y += 24) for (let x = 2; x < size; x += 24) {
      const e = tile.originX + x, n = tile.originY + y;
      const value = sampleVectorShore(field, 128, x / size, y / size);
      if (value === undefined) continue;
      let nearest = VECTOR_RANGE;
      for (const edge of edges) nearest = Math.min(nearest, distance(e, n, edge.x, edge.y, edge.bx, edge.by));
      const side = coast.index.side(e, n);
      const exact = side === COAST_SEA ? nearest : -nearest;
      assert.ok(Math.abs(value - exact) < 1.55, `${e}, ${n}: ${value} vs ${exact}`);
    }
  });
}

test('clipped coast shards keep winding and signed distance across a regional cell seam', async () => {
  // The mapped Atlantic coast crosses the north border of the Espichel cell.
  const a = descriptor(-184, -265), b = descriptor(-184, -264);
  await Promise.all([prepareCoast(a), prepareCoast(b)]);
  const near = coastForTile(a), next = coastForTile(b);
  assert.ok(near.precise && next.precise);
  const pa = vectorShore(a, size, 128), pb = vectorShore(b, size, 128);
  assert.ok(pa && pb);
  let ocean = 0, land = 0;
  for (let x = 2; x < size; x += 4) {
    const east = a.originX + x, y = b.originY;
    const side = near.index.side(east, y);
    assert.equal(side, next.index.side(east, y));
    ocean += Number(side === COAST_SEA);
    land += Number(side === COAST_LAND);
    assert.equal(sampleVectorShore(pa, 128, x / size, 1), sampleVectorShore(pb, 128, x / size, 0));
  }
  assert.ok(ocean > 0 && land > 0);
});
