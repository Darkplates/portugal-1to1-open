// Run from the repository root with node test/ground/platform-sand-audit.mjs [tile-root] [baseline-ref].
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, TILE_SIZE } from '../../shared/enums.js';
import { REGIONAL_CELL_SIZE } from '../../shared/regional-data.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { coastBox, coastForTile, coastlineChains, prepareCoast, VECTOR_RANGE } from '../../client/ground/coast-source.js';
import { COAST_SEA } from '../../client/ground/coastline.js';
import { buildCoastalPlatforms } from '../../client/ground/platforms.js';
import { MAX_SEAWARD_EROSION } from '../../client/ground/platform-rock.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';

const [root = 'data/tiles-v10', baseline = 'HEAD'] = process.argv.slice(2);
const catalogue = JSON.parse(readFileSync('client/regional/coast/index.json'));
const moduleUrl = new URL('../../client/ground/platforms.js', import.meta.url);
const baselineUrl = moduleUrl.href + '?national-sand-baseline';
const hook = registerHooks({
  load(url, context, next) {
    if (url !== baselineUrl) return next(url, context);
    const source = execFileSync('git', ['show', baseline + ':client/ground/platforms.js'], { encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
let previous;
try { previous = (await import(baselineUrl)).buildCoastalPlatforms; }
finally { hook.deregister(); }

function shoreAddresses(zone) {
  const keys = [new Set(), new Set()];
  const add = chain => {
    for (let i = 2; i < chain.length; i += 2) {
      const minX = Math.min(chain[i - 2], chain[i]) - VECTOR_RANGE - 32;
      const maxX = Math.max(chain[i - 2], chain[i]) + VECTOR_RANGE + 32;
      const minY = Math.min(chain[i - 1], chain[i + 1]) - VECTOR_RANGE - 32;
      const maxY = Math.max(chain[i - 1], chain[i + 1]) + VECTOR_RANGE + 32;
      for (const [level, destinations] of keys.entries()) {
        const size = TILE_SIZE[level];
        for (let y = Math.floor(minY / size); y <= Math.floor(maxY / size); y++)
          for (let x = Math.floor(minX / size); x <= Math.floor(maxX / size); x++) destinations.add(x + '/' + y);
      }
    }
  };
  for (const chain of coastlineChains(zone)) add(chain);
  const files = new Set(Object.entries(catalogue.zones[zone]).flatMap(([key, value]) => value === true ? [key] : value));
  for (const file of files) {
    const [x, y] = file.split('_').map(Number);
    const { chains } = JSON.parse(readFileSync('client/regional/coast/' + zone + '/' + file + '.json'));
    for (const chain of chains) {
      let e = 0, n = 0;
      add(chain.map((value, i) => i % 2 ? y * REGIONAL_CELL_SIZE + (n += value) / 100 :
        x * REGIONAL_CELL_SIZE + (e += value) / 100));
    }
  }
  return keys;
}

function totals() {
  return { sandTriangles: 0, sandSquareMetres: 0, rockTrianglesPastErosion: 0, rockSquareMetresPastErosion: 0,
    features: new Map(), rockFeatures: new Map(), rockSites: new Map(), rockDigest: createHash('sha256'), tiles: [] };
}

function inspect(tile, mesh, totals, precise) {
  if (!mesh) return;
  const { indices, positions, attrs } = mesh;
  const { n, cls } = tile.landcover;
  const step = tile.size / n;
  const mapped = tile.areas.filter(area => area.cls === AREA.BEACH || area.cls === AREA.SAND || area.cls === AREA.ROCK)
    .flatMap(area => {
      const bounds = ringBounds(area.rings);
      return bounds ? [{ ...bounds, ...area }] : [];
    });
  const sand = mapped.filter(area => area.cls !== AREA.ROCK);
  const rock = mapped.filter(area => area.cls === AREA.ROCK);
  const coast = coastForTile(tile, { raw: true });
  const tileKey = [tile.zone, tile.level, tile.originX / tile.size, tile.originY / tile.size].join('/');
  const rockCoords = new Float32Array(indices.length * 3);
  let rockVertices = 0;
  const erosion = MAX_SEAWARD_EROSION + 0.02;
  let hits = 0;
  for (let k = 0; k < indices.length; k += 3) {
    const a = 3 * indices[k], b = 3 * indices[k + 1], c = 3 * indices[k + 2];
    const x = (positions[a] + positions[b] + positions[c]) / 3;
    const y = -(positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3;
    const rockStyle = attrs.aGroundStyle.array[indices[k]] !== 1;
    if (rockStyle) {
      for (const vertex of [a, b, c]) {
        rockCoords.set(positions.subarray(vertex, vertex + 3), rockVertices);
        rockVertices += 3;
      }
    }
    const i = Math.floor(x / step), j = Math.floor(y / step);
    if (cls[j * n + i] !== LC.SEA) continue;
    const area = 0.5 * Math.abs((positions[b] - positions[a]) * (positions[c + 2] - positions[a + 2]) -
      (positions[c] - positions[a]) * (positions[b + 2] - positions[a + 2]));
    if (area < 0.0001) continue;
    if (rockStyle) {
      const e = coast.ox + x, f = coast.oy + y;
      // Intertidal rock erosion can cross the source coast slightly.
      if (coast.index.side(e, f) === COAST_SEA && !coast.index.edges(coastBox(e, f, 0, erosion)).size) {
        totals.rockTrianglesPastErosion++;
        totals.rockSquareMetresPastErosion += area;
        const site = totals.rockSites.get(tileKey) ?? { triangles: 0, area: 0, nearestMax: 0 };
        site.triangles++;
        site.area += area;
        let distance = VECTOR_RANGE;
        for (const edge of coast.index.edges(coastBox(e, f, 0, VECTOR_RANGE))) {
          const dx = edge.bx - edge.x, dy = edge.by - edge.y;
          const t = Math.max(0, Math.min(1, ((e - edge.x) * dx + (f - edge.y) * dy) / (dx * dx + dy * dy)));
          distance = Math.min(distance, Math.hypot(e - edge.x - t * dx, f - edge.y - t * dy));
        }
        site.nearestMax = Math.max(site.nearestMax, distance);
        totals.rockSites.set(tileKey, site);
        for (const shape of rock) if (contains(shape, x, y)) {
          totals.rockFeatures.set(tile.zone + '/' + shape.id, shape.name);
        }
      }
      continue;
    }
    hits++;
    totals.sandTriangles++;
    totals.sandSquareMetres += area;
    for (const shape of sand) {
      if (!contains(shape, x, y)) continue;
      const key = tile.zone + '/' + shape.id;
      if (!totals.features.has(key)) totals.features.set(key, { name: shape.name, triangles: 0, squareMetres: 0 });
      const result = totals.features.get(key);
      result.triangles++;
      result.squareMetres += area;
    }
  }
  if (rockVertices) {
    totals.rockDigest.update(tileKey);
    totals.rockDigest.update(Buffer.from(rockCoords.buffer, 0, rockVertices * 4));
  }
  if (hits) totals.tiles.push({ zone: tile.zone, level: tile.level, x: tile.originX / tile.size,
    y: tile.originY / tile.size, precise, hits });
}

const before = totals(), after = totals();
for (const zone of Object.keys(catalogue.zones).map(Number)) {
  const counters = { candidates: 0, decoded: 0, eligible: 0, precise: 0, beforeSand: 0, afterSand: 0 };
  for (const [level, addresses] of shoreAddresses(zone).entries()) {
    for (const address of addresses) {
      counters.candidates++;
      let tile;
      try { tile = decodeTile(gunzipSync(readFileSync(root + '/' + zone + '/' + level + '/' + address + '.bin.gz'))); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
        continue;
      }
      counters.decoded++;
      if (!tile.landcover.cls.includes(LC.SEA) || !tile.terrain.heights.some(h => h <= 0.02)) continue;
      counters.eligible++;
      await prepareCoast(tile);
      const precise = Boolean(coastForTile(tile, { raw: true })?.precise);
      counters.precise += Number(precise);
      const args = [tile, tile.size, tile.terrain.n - 1, terrainSampler(tile)];
      const a = before.sandTriangles, b = after.sandTriangles;
      const [old] = previous(...args);
      inspect(tile, old, before, precise);
      inspect(tile, buildCoastalPlatforms(...args)[0], after, precise);
      counters.beforeSand += before.sandTriangles - a;
      counters.afterSand += after.sandTriangles - b;
    }
  }
  console.error(JSON.stringify({ zone, ...counters }));
}
const summarize = Object.fromEntries(Object.entries({ before, after }).map(([side, stats]) => [
  side, { ...stats, features: [...stats.features], rockSites: [...stats.rockSites],
    rockFeatures: [...stats.rockFeatures], rockDigest: stats.rockDigest.digest('hex') },
]));
console.log(JSON.stringify(summarize, null, 2));
