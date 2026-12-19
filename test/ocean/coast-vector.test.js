import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { LC } from '../../shared/enums.js';
import { COASTLINE } from '../../client/ground/coastline-data.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { build, SEA } from '../../client/ocean/build.js';
import { sampleVectorShore, vectorShore } from '../../client/ocean/coast-vector.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const n = 128, size = 512;

test('a diagonal coast stays smooth and continuous at the same-level atlas page edge', () => {
  const left = vectorShore({ zone: 0, originX: -512, originY: 0, coastlines: [[-64, 32, 576, 336]] }, size, n);
  const right = vectorShore({ zone: 0, originX: 0, originY: 0, coastlines: [[-576, 32, 64, 336]] }, size, n);
  const shoreY = 32 + 576 * 304 / 640;
  for (let dy = -20; dy <= 20; dy += 0.25) {
    const v = (shoreY + dy) / size;
    const a = sampleVectorShore(left, n, 1, v), b = sampleVectorShore(right, n, 0, v);
    assert.equal(a, b);
    assert.ok(Math.abs(a + dy / Math.hypot(1, 304 / 640)) < 0.20);
  }
});

function nearbyEdges(lon, lat) {
  const [x, y] = project(0, lon, lat);
  const result = [];
  for (const chain of COASTLINE[0]) {
    let e = chain[0], north = chain[1];
    for (let i = 2; i < chain.length; i += 2) {
      const dx = chain[i], dy = chain[i + 1], length = Math.hypot(dx, dy);
      const mx = e + dx / 2, my = north + dy / 2;
      if (length > 0 && Math.hypot(mx - x, my - y) < 1500) result.push([e, north, dx, dy, length]);
      e += dx;
      north += dy;
    }
  }
  return result;
}

for (const [site, lon, lat] of [['Praia da Marinha', -8.411, 37.088], ['Cape St Vincent', -8.9956054, 37.0232864]]) {
  test(`${site} v8 vector fringe tracks the coastline in zone metres`, {
    skip: !existsSync('data/tiles-v8/manifest.json') && 'No v8 national bake',
  }, t => {
    const pages = new Map();
    function sample(e, north) {
      const x = Math.floor(e / size), y = Math.floor(north / size), key = `${x}/${y}`;
      if (!pages.has(key)) {
        const file = `data/tiles-v8/0/0/${key}.bin.gz`;
        pages.set(key, existsSync(file) ? build(decodeTile(gunzipSync(readFileSync(file)))).data.shore : undefined);
      }
      const field = pages.get(key);
      return field && sampleVectorShore(field, n, e / size - x, north / size - y);
    }
    let checked = 0, maximum = 0;
    const [east, north] = project(0, lon, lat);
    for (const [e, n, dx, dy, length] of nearbyEdges(lon, lat)) {
      const x = e + dx / 2, y = n + dy / 2, nx = dy / length, ny = -dx / length;
      if (length < 6 || Math.hypot(x - east, y - north) >= 650) continue;
      let a = -4, b = 4;
      if (!(sample(x + nx * a, y + ny * a) < 0 && sample(x + nx * b, y + ny * b) > 0)) continue;
      for (let step = 0; step < 12; step++) {
        const m = (a + b) / 2;
        if (sample(x + nx * m, y + ny * m) < 0) a = m;
        else b = m;
      }
      checked++;
      maximum = Math.max(maximum, Math.abs((a + b) / 2));
    }
    assert.ok(checked >= 12);
    assert.ok(maximum < 2.85, `${maximum.toFixed(3)} m`);
    t.diagnostic(`${checked} mapped segment centres checked, maximum ${maximum.toFixed(3)} m`);
  });
}

class Texture {
  addLayerUpdate() {}
  dispose() {}
}
const atlasTypes = { DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } };

test('a known vector land side stays dry beyond the offshore override band at both near LODs', () => {
  for (const level of [0, 1]) {
    const size = 512 * 4 ** level, x = -1, y = 0;
    const tile = { zone: 0, level, x, y, size, originX: x * size, originY: 0,
      coastlines: [[128, size + 8, 128, -8]], landcover: { n, cls: new Uint8Array(n ** 2).fill(LC.SEA) } };
    const data = build(tile).data;
    const atlas = createCoastAtlas(atlasTypes);
    atlas.set(`0/${level}/${x}/${y}`, { ...tile, plugins: { ocean: data } });
    atlas.update(tile.zone, tile.originX + size / 2, size / 2);
    for (const offset of [26, 48, 120, 200]) {
      assert.equal(atlas.sample(tile.originX + 128 + offset, size / 2).wet, false);
    }
    assert.equal(atlas.sample(tile.originX + 100, size / 2).wet, true);
    atlas.dispose();
  }
});

test('vector water in a dry raster cell has a finite CPU shore distance', () => {
  const tile = { zone: 0, level: 0, x: -1, y: 0, size, originX: -size, originY: 0,
    coastlines: [[128, 520, 128, -8]], landcover: { n, cls: new Uint8Array(n ** 2).fill(LC.ROCK) } };
  const atlas = createCoastAtlas(atlasTypes);
  atlas.set('0/0/-1/0', { ...tile, plugins: { ocean: build(tile).data } });
  atlas.update(0, -256, 256);
  const cell = atlas.sample(-size + 112, 256, false);
  assert.equal(cell.wet, true);
  assert.ok(Number.isFinite(cell.shore));
  atlas.dispose();
});

for (const [site, lon, lat] of [
  ['Espichel', -9.2222, 38.415],
  ['north of Espichel', -9.2136, 38.4364],
  ['Arrábida', -8.9796, 38.4722],
]) {
  test(`${site} v8 surf uses the mapped vector distance across the former atlas blend`, {
    skip: !existsSync('data/tiles-v8/manifest.json') && 'No v8 national bake',
  }, t => {
    const [east, north] = project(0, lon, lat);
    const atlas = createCoastAtlas(atlasTypes), raster = createCoastAtlas(atlasTypes);
    const tx = Math.floor(east / size), ty = Math.floor(north / size), fields = new Map();
    for (let x = tx - 2; x <= tx + 2; x++) for (let y = ty - 2; y <= ty + 2; y++) {
      const key = `0/0/${x}/${y}`, file = `data/tiles-v8/${key}.bin.gz`;
      const sea = !existsSync(file);
      const ocean = sea ? undefined : build(decodeTile(gunzipSync(readFileSync(file)))).data;
      fields.set(key, ocean);
      const entry = { zone: 0, level: 0, x, y, sea };
      atlas.set(key, { ...entry, plugins: { ocean } });
      raster.set(key, { ...entry, plugins: { ocean: sea ? { kind: SEA } : { ...ocean, shore: undefined } } });
    }
    atlas.update(0, east, north);
    raster.update(0, east, north);
    const edges = nearbyEdges(lon, lat);
    function exactDistance(e, n) {
      let nearest = Infinity;
      for (const [x, y, dx, dy, length] of edges) {
        const u = e - x, v = n - y;
        const f = Math.max(0, Math.min(1, (u * dx + v * dy) / (length * length)));
        nearest = Math.min(nearest, Math.hypot(u - f * dx, v - f * dy));
      }
      return nearest;
    }
    let maximum = 0, oldMaximum = 0, count = 0, offshore = 0;
    for (const [x, y, dx, dy, length] of edges) {
      if (length < 6 || Math.hypot(x - east, y - north) > 400) continue;
      for (let offset = 32; offset <= 136; offset += 4) {
        const e = x + dx / 2 + offset * dy / length;
        const n = y + dy / 2 - offset * dx / length;
        const d = exactDistance(e, n);
        const value = atlas.sampleSurface(e, n).shore;
        if (d < 32 || value < 0 || !raster.sample(e, n).wet) continue;
        const amount = Math.max(0, Math.min(1, (d - 30) / 16));
        const old = d + (raster.sampleSurface(e, n).shore - d) * amount ** 2 * (3 - 2 * amount);
        oldMaximum = Math.max(oldMaximum, Math.abs(old - d));
        maximum = Math.max(maximum, Math.abs(value - d));
        if (!fields.get(`0/0/${Math.floor(e / size)}/${Math.floor(n / size)}`)) offshore++;
        count++;
      }
    }
    assert.ok(count >= 25);
    assert.ok(maximum < 3.2, `${maximum.toFixed(2)} m`);
    if (site === 'Espichel') {
      assert.ok(oldMaximum > 40);
      assert.ok(offshore > 0);
    }
    t.diagnostic(`${count} exposed surf probes, ${offshore} in absent sea tiles; maximum error ${oldMaximum.toFixed(2)} → ${maximum.toFixed(2)} m`);
    atlas.dispose();
    raster.dispose();
  });
}
