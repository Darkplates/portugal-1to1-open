import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { PRESETS } from '../../client/decor/batches.js';
import { build } from '../../client/decor/build.js';
import { fitDecor } from '../../client/decor/placement.js';
import { GREENERY_COLORS, WINDOW_BOX } from '../../client/decor/plantings.js';
import { makeSites } from '../../client/decor/sites.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';

const ALFAMA = { lat: 38.7115, lon: -9.1300 };
const QUALITY = 'high';

const needsBake = existsSync('data/tiles-v10') ? {} : { skip: 'The v10 bake is unavailable' };

function loadAlfamaTile() {
  const zone = zoneForLonLat(ALFAMA.lon, ALFAMA.lat);
  const [tx, ty] = tileOf(0, ...project(zone, ALFAMA.lon, ALFAMA.lat));
  const path = `data/tiles-v10/${zone}/0/${tx}/${ty}.bin.gz`;
  assert.ok(existsSync(path), `missing real tile ${path}`);
  return { tile: decodeTile(gunzipSync(readFileSync(path))), zone, tx, ty };
}

// The same entry point the client's tile worker calls: buildTilePayload runs
// the decor builder and hands its payload to the main thread, where the decor
// plugin turns the batches into InstancedMeshes (fitDecor below).
async function clientDecorPayload({ tile, zone, tx, ty }) {
  const payload = await buildTilePayload(
    { x: tx, y: ty, zone, level: 0, key: 'alfama-q1', quality: QUALITY },
    tile, { plugins: { decor: build } });
  assert.ok(payload.plugins?.decor?.draws, 'worker must emit a decor payload');
  return payload.plugins.decor;
}

function wallSegments(tile) {
  const walls = [];
  for (const model of makeSites(tile).buildings) {
    for (const wall of model.walls ?? []) walls.push(wall);
  }
  return walls;
}

function wallDistance(walls, x, y) {
  let best = Infinity;
  for (const wall of walls) {
    const t = Math.max(0, Math.min(wall.length, (x - wall.x) * wall.dx + (y - wall.y) * wall.dy));
    const d = Math.hypot(x - (wall.x + wall.dx * t), y - (wall.y + wall.dy * t));
    if (d < best) best = d;
  }
  return best;
}

// Instances of the greenery batches, recognised by the exact part colours the
// planting models use (the shared primitive batches carry no feature name).
function greeneryInstances(batches, palette = GREENERY_COLORS) {
  const colors = new Set(palette);
  const rows = [];
  for (const batch of batches) {
    const count = batch.matrices.length / 16;
    assert.equal(batch.colors.length, count * 3);
    for (let i = 0; i < count; i++) {
      const rgb = batch.colors[i * 3] << 16 | batch.colors[i * 3 + 1] << 8 | batch.colors[i * 3 + 2];
      if (!colors.has(rgb)) continue;
      const m = batch.matrices.subarray(i * 16, (i + 1) * 16);
      rows.push({ model: batch.model, rgb, x: m[12], h: m[13], y: -m[14] });
    }
  }
  return rows;
}

test('real Alfama tile: >20 plantings reach the drawn batches, all on a facade and above the street', needsBake, async () => {
  const loaded = loadAlfamaTile();
  const raw = await clientDecorPayload(loaded);
  const fitted = fitDecor(raw, undefined, () => true, []);
  const walls = wallSegments(loaded.tile);
  const sites = makeSites(loaded.tile);
  const green = greeneryInstances(fitted.batches);
  assert.ok(green.length > 20, `expected more than 20 planting instances, got ${green.length}`);
  for (const row of green) {
    assert.ok(row.x >= 0 && row.x <= TILE_SIZE[0] && row.y >= 0 && row.y <= TILE_SIZE[0],
      `${row.model} outside the tile at ${row.x},${row.y}`);
    const wall = wallDistance(walls, row.x, row.y);
    assert.ok(wall <= .6, `${row.model} at ${row.x.toFixed(1)},${row.y.toFixed(1)} is ${wall.toFixed(2)} m from a facade`);
    const ground = sites.ground(row.x, row.y, row.h);
    assert.ok(row.h >= ground - .05, `${row.model} at ${row.x.toFixed(1)},${row.y.toFixed(1)} is under the street`);
    assert.ok(row.h <= ground + 25, `${row.model} at ${row.x.toFixed(1)},${row.y.toFixed(1)} floats ${(row.h - ground).toFixed(1)} m up`);
  }
  // Every planting shares the existing box/cylinder/leaves batches, so the
  // tile stays within two draws of its eleven-batch baseline plus text.
  assert.ok(raw.draws <= 13, `expected at most 2 extra draws, got ${raw.draws}`);
  for (const batch of raw.batches) {
    assert.ok(['box', 'cylinder', 'leaves', 'cone', 'cloth', 'dish', 'pennant', 'fish', 'lamp'].includes(batch.model));
  }
  // Existing decor survives the rebalanced admission.
  for (const kind of ['streetPlate', 'shutter', 'curtain', 'railing', 'terrace', 'houseNumber']) {
    assert.ok((fitted.counts[kind] ?? 0) > 0, `existing decor ${kind} must survive, got ${fitted.counts[kind] ?? 0}`);
  }
  // The named street must actually show greenery: Rua de São Miguel is the
  // street through 38.7115 N, -9.1300 W.
  const zone = loaded.zone;
  const [wx, wy] = project(zone, ALFAMA.lon, ALFAMA.lat);
  const px = wx - loaded.tx * TILE_SIZE[0], py = wy - loaded.ty * TILE_SIZE[0];
  const boxes = greeneryInstances(fitted.batches, WINDOW_BOX);
  const near = boxes.filter(b => Math.hypot(b.x - px, b.y - py) <= 15);
  assert.ok(near.length >= 3, `expected several window boxes within 15 m of ${px.toFixed(0)},${py.toFixed(0)}, got ${near.length}`);
});

test('real Alfama tile thins plantings proportionally on low without dropping them', needsBake, async () => {
  const loaded = loadAlfamaTile();
  const counts = {};
  for (const quality of ['low', 'medium', 'high']) {
    const payload = await buildTilePayload(
      { x: loaded.tx, y: loaded.ty, zone: loaded.zone, level: 0, key: `alfama-${quality}`, quality },
      loaded.tile, { plugins: { decor: build } });
    const data = payload.plugins?.decor;
    assert.ok(data?.draws, `${quality} build must produce a decor payload`);
    const fitted = fitDecor(data, undefined, () => true, []);
    counts[quality] = greeneryInstances(fitted.batches).length;
    assert.ok(fitted.triangles <= PRESETS[quality].triangles,
      `${quality}: expected triangles within the preset, got ${fitted.triangles}`);
  }
  assert.ok(counts.low > 0, `low must keep some plantings, got ${counts.low}`);
  assert.ok(counts.low <= counts.medium && counts.medium <= counts.high,
    `expected low<=medium<=high, got ${JSON.stringify(counts)}`);
});
