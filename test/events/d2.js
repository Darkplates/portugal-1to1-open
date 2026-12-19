import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { build, ROW } from '../../client/events/build.js';
import { eventsOnDay } from '../../client/events/calendar.js';
import { SANTOS } from '../../client/events/sites.js';

const TILES = 'data/tiles-v11';
const BRAGA_MASTER_SPANS = 101;
const BRAGA_MASTER_CENTRE_SPANS = 34;
const BRAGA_CAMERA = { lat: 41.550685, lon: -8.425078, yaw: -1.431 };

async function loadGrid(zone, x0, y0, radius = 1) {
  const tiles = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    try {
      tiles.push(decodeTile(gunzipSync(await readFile(join(TILES, String(zone), '0', String(x0 + dx), y0 + dy + '.bin.gz')))));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return tiles;
}

function spanRows(data) {
  const rows = [];
  for (let i = 0; data.spans && i < data.spans.length; i += ROW.spans) {
    rows.push(Array.from(data.spans.subarray(i, i + ROW.spans)));
  }
  return rows;
}

function insideRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if ((ring[i + 1] > y) !== (ring[j + 1] > y) &&
        x < (ring[j] - ring[i]) * (y - ring[i + 1]) / (ring[j + 1] - ring[i + 1]) + ring[i]) inside = !inside;
  }
  return inside;
}

test('Braga Sao Joao anchors keep at least the master garland spans and the camera sightline', async () => {
  const site = SANTOS.find(s => s.mask === 2 && s.radius === 510);
  const [x0, y0] = tileOf(0, site.e, site.n);
  const tiles = await loadGrid(site.zone, x0, y0);
  assert.ok(tiles.length >= 8, 'Braga L0 tile grid available');
  const dayMask = eventsOnDay('2026-06-23');
  const [camE, camN] = project(0, BRAGA_CAMERA.lon, BRAGA_CAMERA.lat);
  const [camX, camY] = tileOf(0, camE, camN);
  const fx = -Math.sin(BRAGA_CAMERA.yaw), fy = Math.cos(BRAGA_CAMERA.yaw);
  let total = 0, centre = 0, nearest = Infinity;
  for (const tile of tiles) {
    const { data } = build(tile, { quality: 'high' });
    if (!data) continue;
    for (const row of spanRows(data)) {
      if (!(row[0] & dayMask)) continue;
      total++;
      if (tile.x === x0 && tile.y === y0) centre++;
      if (tile.x === camX && tile.y === camY) {
        const mx = tile.originX + (row[2] + row[5]) / 2;
        const my = tile.originY + (row[3] + row[6]) / 2;
        const rx = mx - camE, ry = my - camN, d = Math.hypot(rx, ry);
        const forward = rx * fx + ry * fy;
        const angle = Math.atan2(rx * fy - ry * fx, forward);
        if (forward > 0 && Math.abs(angle) < 0.3 && d < nearest) nearest = d;
      }
    }
  }
  assert.ok(total >= BRAGA_MASTER_SPANS, `Braga garland spans ${total} < master ${BRAGA_MASTER_SPANS}`);
  assert.ok(centre >= BRAGA_MASTER_CENTRE_SPANS, `Braga centre tile spans ${centre} < master ${BRAGA_MASTER_CENTRE_SPANS}`);
  assert.ok(nearest <= 10, `Braga camera nearest garland span ${nearest.toFixed(1)} m is too far`);
});

test('deepseek-events-d1 cameras stand on the street axis and frame garlands', async () => {
  const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/deepseek-events-d1.json', import.meta.url)));
  assert.equal(cameras.length, 6);
  for (const camera of cameras) {
    assert.ok(['lat', 'lon', 'yaw', 'time'].every(key => Number.isFinite(camera[key])), `${camera.name} fields`);
    assert.match(camera.date, /^2026-06-(12|23)$/, `${camera.name} date`);
    const [e, n] = project(0, camera.lon, camera.lat);
    const [x0, y0] = tileOf(0, e, n);
    const tiles = await loadGrid(0, x0, y0);
    const owner = tiles.find(t => t.x === x0 && t.y === y0);
    assert.ok(owner, `${camera.name} owner tile`);
    let inside = false, wall = Infinity, roadDistance = Infinity, roadAngle = Infinity;
    const fx = -Math.sin(camera.yaw), fy = Math.cos(camera.yaw);
    for (const tile of tiles) {
      for (const building of tile.buildings) {
        const ring = building.ring;
        if (insideRing(ring, e - tile.originX, n - tile.originY)) inside = true;
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
          const ax = ring[j] + tile.originX, ay = ring[j + 1] + tile.originY;
          const bx = ring[i] + tile.originX, by = ring[i + 1] + tile.originY;
          const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
          const t = L2 ? Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / L2)) : 0;
          wall = Math.min(wall, Math.hypot(ax + t * dx - e, ay + t * dy - n));
        }
      }
      for (const road of tile.roads) {
        const p = road.pts;
        for (let i = 0; i + 3 < p.length; i += 2) {
          const ax = tile.originX + p[i], ay = tile.originY + p[i + 1];
          const bx = tile.originX + p[i + 2], by = tile.originY + p[i + 3];
          const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
          if (!L2) continue;
          const t = Math.max(0, Math.min(1, ((e - ax) * dx + (n - ay) * dy) / L2));
          const d = Math.hypot(ax + t * dx - e, ay + t * dy - n);
          if (d < roadDistance) {
            roadDistance = d;
            const length = Math.sqrt(L2);
            roadAngle = Math.acos(Math.min(1, Math.abs((fx * dx + fy * dy) / length)));
          }
        }
      }
    }
    assert.equal(inside, false, `${camera.name} inside a building`);
    assert.ok(wall >= 1.2, `${camera.name} too close to a wall (${wall.toFixed(2)} m)`);
    assert.ok(roadDistance <= 0.5, `${camera.name} off the road centreline (${roadDistance.toFixed(2)} m)`);
    assert.ok(roadAngle <= 0.35, `${camera.name} not parallel to the street axis (${roadAngle.toFixed(2)} rad)`);

    const dayMask = eventsOnDay(camera.date);
    let forwardSpans = 0;
    for (const tile of tiles) {
      const { data } = build(tile, { quality: 'high' });
      if (!data) continue;
      for (const row of spanRows(data)) {
        if (!(row[0] & dayMask)) continue;
        const mx = tile.originX + (row[2] + row[5]) / 2;
        const my = tile.originY + (row[3] + row[6]) / 2;
        const rx = mx - e, ry = my - n, d = Math.hypot(rx, ry);
        const forward = rx * fx + ry * fy;
        const angle = Math.atan2(rx * fy - ry * fx, forward);
        if (forward > 0 && d <= 80 && Math.abs(angle) <= 0.35) forwardSpans++;
      }
    }
    assert.ok(forwardSpans >= 2, `${camera.name} frames only ${forwardSpans} garland spans`);
  }
});
