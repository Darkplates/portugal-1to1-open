import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { AREA } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { renderedTerrainInput, terrainBreaklines } from '../../client/ground/terrain-breaks.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';

export const tiles = 'data/tiles-v10';
export const cases = [
  { tile: '0/0/-21/-560', id: 170192994, name: 'algarve-levante' },
  { tile: '0/0/-121/108', id: 436738569, name: 'pool-436738569' },
  { tile: '0/0/-77/430', id: 1465823501, name: 'pool-1465823501' },
];

export function readTile(key, source = tiles) {
  return decodeTile(gunzipSync(readFileSync(join(source, key + '.bin.gz'))));
}

export function* poolProbes(area, spacing = 1, verticesOnly = false) {
  for (const [x, y] of edgeProbes(area, verticesOnly ? Infinity : spacing)) yield [x, y];
  const bounds = { ...ringBounds(area.rings), rings: area.rings };
  for (let y = Math.ceil(bounds.south); y < bounds.north; y += spacing) {
    for (let x = Math.ceil(bounds.west); x < bounds.east; x += spacing) {
      if (contains(bounds, x, y)) yield [x, y];
    }
  }
}

function* edgeProbes(area, spacing, size) {
  for (const ring of area.rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const x = ring[j], y = ring[j + 1], dx = ring[i] - x, dy = ring[i + 1] - y;
      const border = dx === 0 && (x === 0 || x === size) || dy === 0 && (y === 0 || y === size);
      const length = Math.hypot(dx, dy), count = Math.max(1, Math.ceil(length / spacing));
      for (let k = 0; k < count; k++) yield [x + dx * k / count, y + dy * k / count,
        border, x + dx * (k + 0.5) / count, y + dy * (k + 0.5) / count, length / count];
    }
  }
}

export function poolOpenEdge(area, pool, sample, size) {
  let length = 0;
  for (const [, , border, x, y, span] of edgeProbes(area, 1, size)) {
    if (border || pool.level - sample(x, y) <= 0.1) continue;
    const covered = pool.rim.some(({ a, b, border }) => {
      if (border) return false;
      const dx = b[0] - a[0], dy = b[1] - a[1], px = x - a[0], py = y - a[1];
      if (Math.abs(dx * py - dy * px) > 1e-5) return false;
      const t = (dx * px + dy * py) / (dx * dx + dy * dy);
      return t >= -1e-6 && t <= 1 + 1e-6 && a[2] + t * (b[2] - a[2]) <= sample(x, y) + 0.021;
    });
    if (!covered) length += span;
  }
  return length;
}

function bilinear(tile) {
  const { n, heights } = tile.terrain, scale = (n - 1) / tile.size;
  return (x, y) => {
    const u = x * scale, v = y * scale, i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v));
    const s = u - i, t = v - j, p = j * n + i;
    return (heights[p] * (1 - s) + heights[p + 1] * s) * (1 - t) +
      (heights[p + n] * (1 - s) + heights[p + n + 1] * s) * t;
  };
}

// Inspect the PTT1 area section before decoding the terrain of a pool-free tile.
function hasPool(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = 34 + 10 * view.getUint16(32, true);
  for (let i = 34; i < end; i += 10) {
    if (view.getUint16(i, true) !== 6) continue;
    let p = view.getUint32(i + 2, true);
    const count = view.getUint32(p, true);
    p += 4;
    for (let area = 0; area < count; area++) {
      if (view.getUint8(p + 14) === AREA.SWIMMING_POOL) return true;
      const rings = view.getUint32(p + 16, true);
      p += 20;
      for (let ring = 0; ring < rings; ring++) p += 4 + 8 * view.getUint32(p, true);
    }
    return false;
  }
  return false;
}

function poolLevels(tile) {
  const before = bilinear(tile), raw = terrainSampler(tile), opts = {};
  const after = terrainBreaklines(tile, opts, tile.terrain.n, tile.size, raw)?.heightAt ?? raw;
  return { before, raw, after, pools: renderedTerrainInput(tile, opts).pools };
}

function* borderSpans(area, size) {
  for (const ring of area.rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const x = ring[i], y = ring[i + 1], ax = ring[j], ay = ring[j + 1];
      if (x === ax && (x === 0 || x === size) && y !== ay) {
        yield { dx: x === 0 ? -1 : 1, dy: 0, from: Math.min(y, ay), to: Math.max(y, ay) };
      } else if (y === ay && (y === 0 || y === size) && x !== ax) {
        yield { dx: 0, dy: y === 0 ? -1 : 1, from: Math.min(x, ax), to: Math.max(x, ax) };
      }
    }
  }
}

function seamAudit(source) {
  const neighbours = new Map(), seams = new Map();
  function adjacent(x, y) {
    const key = `0/0/${x}/${y}`;
    if (!neighbours.has(key)) {
      const file = join(source, key + '.bin.gz');
      if (!existsSync(file)) neighbours.set(key, []);
      else {
        const tile = readTile(key, source), { pools } = poolLevels(tile);
        const fragments = tile.areas.filter(area => area.cls === AREA.SWIMMING_POOL).map(area => ({
          id: area.id, level: pools?.get(area)?.level ?? area.z, spans: [...borderSpans(area, tile.size)],
        }));
        neighbours.set(key, fragments);
      }
    }
    return neighbours.get(key);
  }
  return {
    add(tile, area, level) {
      for (const { dx, dy, from, to } of borderSpans(area, tile.size)) {
        const x = tile.x + dx, y = tile.y + dy;
        for (const other of adjacent(x, y)) {
          if (other.id !== area.id || !other.spans.some(span => span.dx === -dx && span.dy === -dy &&
            Math.min(to, span.to) - Math.max(from, span.from) > 0.001)) continue;
          const key = `${area.id}/${Math.min(x, tile.x)}/${Math.min(y, tile.y)}/${dx ? 'x' : 'y'}`;
          const gap = Math.abs(level - other.level);
          if (gap > (seams.get(key)?.gap ?? -1)) seams.set(key, { id: area.id, gap });
        }
      }
    },
    summary() {
      const joined = [...seams.values()], stepped = joined.filter(({ gap }) => gap > 0.001);
      return {
        matchedSeams: joined.length, matchedPools: new Set(joined.map(({ id }) => id)).size,
        stepsOver1mm: stepped.length, poolsWithStepsOver1mm: new Set(stepped.map(({ id }) => id)).size,
        stepsOver5cm: stepped.filter(({ gap }) => gap > 0.05).length,
        largestStep: Math.max(0, ...joined.map(({ gap }) => gap)),
      };
    },
  };
}

function poolMetrics(tile, counts, seams) {
  const { before, raw, after, pools } = poolLevels(tile);
  for (const area of tile.areas) {
    if (area.cls !== AREA.SWIMMING_POOL) continue;
    const pool = pools?.get(area);
    counts.pools++;
    let low = Infinity, high = -Infinity, buried = -Infinity;
    for (const [x, y] of poolProbes(area, 1, true)) {
      const h = before(x, y);
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
    counts.beforeBuried05m += Number(high - area.z > 0.5);
    counts.beforeBuried1m += Number(high - area.z > 1);
    counts.beforeFloating1m += Number(area.z - low > 1);
    counts.beforeBuried005m += Number(high - area.z > 0.05);
    counts.beforeFloating01m += Number(area.z - low > 0.1);
    for (const [, , border, x, y] of edgeProbes(area, 1, tile.size)) {
      if (border || area.z - before(x, y) <= 0.1) continue;
      counts.beforeOpen01m++;
      break;
    }
    if (!pool) counts.degenerate++;
    else if (pool.roof) {
      counts.roof++;
      counts.roofBuried005m += Number(high - area.z > 0.05);
    } else {
      for (const [x, y] of poolProbes(area)) buried = Math.max(buried, after(x, y) - pool.level);
      counts.afterBuried005m += Number(buried > 0.05);
      if (buried > 0.05 && counts.examples.length < 15) counts.examples.push([tile.x, tile.y, area.id, buried]);
      counts.afterOpen01m += Number(poolOpenEdge(area, pool, raw, tile.size) > 0);
      if ([...borderSpans(area, tile.size)].length) {
        counts.tileClipped++;
        seams.add(tile, area, pool.level);
      }
      if (pool.max - pool.min < 0.30) {
        counts.flat++;
        if (Math.abs(pool.level - area.z) > 0.05) counts.flatBeyondTolerance++;
      }
    }
  }
}

export function scanPools(source = tiles, stride = 10) {
  if (!Number.isSafeInteger(stride) || stride < 1) throw new RangeError('Pool audit stride must be a positive integer');
  const started = performance.now(), root = join(source, '0', '0');
  const seams = seamAudit(source);
  const counts = { tiles: 0, sampled: 0, pools: 0, roof: 0, roofBuried005m: 0, degenerate: 0, tileClipped: 0,
    flat: 0, flatBeyondTolerance: 0, beforeBuried05m: 0, beforeBuried1m: 0, beforeFloating1m: 0,
    beforeBuried005m: 0, beforeFloating01m: 0, beforeOpen01m: 0, afterBuried005m: 0, afterOpen01m: 0, examples: [] };
  for (const x of readdirSync(root).sort()) {
    const column = join(root, x);
    for (const file of readdirSync(column).sort()) {
      if (!file.endsWith('.bin.gz') || counts.tiles++ % stride) continue;
      counts.sampled++;
      const bytes = gunzipSync(readFileSync(join(column, file)));
      if (hasPool(bytes)) poolMetrics(decodeTile(bytes), counts, seams);
    }
  }
  return { ...counts, ...seams.summary(), seconds: (performance.now() - started) / 1000 };
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) {
  console.log(JSON.stringify(scanPools(process.argv[2] ?? tiles, Number(process.argv[3] ?? 10)), null, 2));
}
