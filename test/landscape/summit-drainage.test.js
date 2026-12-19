import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { COVER } from '../../client/landscape/biomes.js';
import { build } from '../../client/landscape/build.js';
import { visitContours } from '../../client/landscape/fields.js';
import { summitDrainage } from '../../client/landscape/summit-drainage.js';
import { decodeTile } from '../../shared/tilecodec.js';

const tileFile = (x, y) => new URL(`../../data/tiles-v10/1/0/${x}/${y}.bin.gz`, import.meta.url);

function channelAt({ pixels, side }, size, x, y) {
  const u = x / size * (side - 1), v = y / size * (side - 1);
  const col = Math.min(Math.floor(u), side - 2), row = Math.min(Math.floor(v), side - 2);
  const dx = u - col, dy = v - row;
  const offset = row * side + col;
  const south = pixels[offset] * (1 - dx) + pixels[offset + 1] * dx;
  const north = pixels[offset + side] * (1 - dx) + pixels[offset + side + 1] * dx;
  return (south * (1 - dy) + north * dy) / 255;
}

test('summit drainage follows a sloped valley, merges inflows and fades at shared edges', () => {
  const n = 65, size = 512;
  const plane = Float32Array.from({ length: n * n }, (_, i) => 1470 + 5 * Math.floor(i / n));
  const valley = plane.map((height, i) => height + 0.020 * (i % n - 32) ** 2 * 64);
  const flat = summitDrainage({ n, heights: plane }, size), drainage = summitDrainage({ n, heights: valley }, size);
  assert.ok(channelAt(flat, size, 256, 64) < 0.10);
  assert.ok(channelAt(drainage, size, 256, 64) > 0.65);
  assert.ok(channelAt(drainage, size, 256, 64) > channelAt(drainage, size, 256, 496));
  assert.ok(channelAt(drainage, size, 176, 64) < 0.25);
  for (let i = 0; i <= size; i += 4) {
    assert.equal(channelAt(drainage, size, i, 0), 0);
    assert.equal(channelAt(drainage, size, size, i), 0);
    assert.equal(channelAt(drainage, size, 0, i), 0);
    assert.equal(channelAt(drainage, size, i, size), 0);
  }
});

function contours(tile) {
  const elevations = new Map();
  const key = ([x, y]) => `${Math.round(x * 1e4)}/${Math.round(y * 1e4)}`;
  visitContours(tile, () => true, (ax, ay, bx, by, height) => {
    if (height < 1490 || height > 1760) return;
    const graph = elevations.get(height) ?? new Map();
    elevations.set(height, graph);
    const endpoints = [[ax, ay], [bx, by]];
    const nodes = endpoints.map(point => {
      const id = key(point);
      if (!graph.has(id)) graph.set(id, { point, neighbours: [] });
      return graph.get(id);
    });
    nodes[0].neighbours.push(nodes[1]);
    nodes[1].neighbours.push(nodes[0]);
  }, 7, { orient: false });
  const lines = [];
  for (const graph of elevations.values()) {
    for (const node of [...graph.values()].sort((a, b) => a.neighbours.length - b.neighbours.length)) {
      if (node.visited) continue;
      const line = [];
      for (let p = node; p; p = p.neighbours.find(next => !next.visited)) {
        p.visited = true;
        line.push(p.point);
      }
      lines.push(line);
    }
  }
  return lines;
}

test('Arieiro v10 drainage crosses contours with irregular spacing', {
  skip: !existsSync(tileFile(-24, -25)) && 'v10 Pico do Arieiro tiles are unavailable',
}, t => {
  const gapsInMeanUnits = [];
  let totalLines = 0;
  for (const [tx, ty] of [[-25, -25], [-24, -25], [-25, -26], [-24, -26], [-25, -24], [-24, -24]]) {
    const tile = decodeTile(gunzipSync(readFileSync(tileFile(tx, ty))));
    const { data: { drainage, mask, side } } = build(tile, { quality: 'high' });
    assert.ok(drainage && drainage.side === 65);
    for (const line of contours(tile)) {
      const centres = [];
      let walked = 0, peak = 0, peakAt;
      for (let j = 1; j < line.length; j++) {
        const [ax, ay] = line[j - 1], [bx, by] = line[j];
        const length = Math.hypot(bx - ax, by - ay);
        for (let offset = Math.ceil(walked) - walked; offset < length; offset++) {
          const x = ax + (bx - ax) * offset / length, y = ay + (by - ay) * offset / length;
          const kind = mask[4 * (Math.floor(y / tile.size * side) * side + Math.floor(x / tile.size * side)) + 1];
          const strength = [COVER.GRASS, COVER.SCRUB, COVER.ROCK].includes(kind)
            ? channelAt(drainage, tile.size, x, y) : 0;
          if (strength > 0.24) {
            if (strength > peak) {
              peak = strength;
              peakAt = walked + offset;
            }
          } else if (peak) {
            centres.push(peakAt);
            peak = 0;
          }
        }
        walked += length;
      }
      if (centres.length < 4) continue;
      const gaps = centres.slice(1).map((current, i) => current - centres[i]);
      const mean = (centres.at(-1) - centres[0]) / gaps.length;
      gapsInMeanUnits.push(...gaps.map(gap => gap / mean));
      totalLines++;
    }
  }
  const cv = Math.sqrt(gapsInMeanUnits.reduce((sum, gap) => sum + (gap - 1) ** 2, 0) / gapsInMeanUnits.length);
  // Pool variation within each contour. A regular spacing with minor
  // perturbations fails when its standard deviation is below 30% of its mean.
  t.diagnostic(`${gapsInMeanUnits.length} gaps on ${totalLines} contours, spacing CV ${cv.toFixed(3)}`);
  assert.ok(totalLines >= 10 && gapsInMeanUnits.length >= 30 && cv > 0.30);
});
