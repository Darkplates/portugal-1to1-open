import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { project } from '../../shared/geo.js';
import { openGeoTiff } from './geotiff.js';
import { CELL_SIZE } from './terrain-store.js';

const SOURCE_NAME = /^(.+)_(DEM|WBM)\.tif$/i;
const BLOCK_CACHE_BYTES = 96 * 1024 * 1024;
const VOID_RADIUS = 16;
const EDGE_EPSILON = 1e-10;
const COVERAGE_CHUNK = 64;
const ZONE_LONGITUDES = [
  [-12, 180], [-20, -12], [-180, -30], [-30, -26.5], [-26.5, -20],
];

function pairPaths(dir) {
  const sources = new Map();
  for (const name of readdirSync(dir).sort()) {
    const match = SOURCE_NAME.exec(name);
    if (!match) continue;
    const [, base, kind] = match;
    const key = base.toLowerCase();
    let pair = sources.get(key);
    if (!pair) {
      pair = {};
      sources.set(key, pair);
    }
    const field = kind.toLowerCase();
    if (pair[field]) throw new Error('Duplicate Copernicus raster for ' + base);
    pair[field] = join(dir, name);
  }
  if (!sources.size) throw new Error('No Copernicus DEM/WBM pairs found in ' + dir);
  for (const [key, pair] of sources) {
    if (!pair.dem || !pair.wbm) throw new Error('Missing DEM or WBM raster for ' + key);
  }
  return sources.values();
}

function checkRaster(image, format, bits) {
  if (!image.geo || image.keys.get(1024) !== 2 || image.keys.get(2048) !== 4326 ||
      image.samples !== 1 || image.format !== format || image.bits !== bits) {
    throw new Error('Expected a single-band geographic WGS84 raster with Copernicus sample types');
  }
}

function sameGrid(a, b) {
  return a.width === b.width && a.height === b.height &&
    ['x', 'y', 'dx', 'dy'].every(key => Math.abs(a.geo[key] - b.geo[key]) < 1e-10);
}

function degreeKey(lon, lat) {
  return (Math.floor(lat) + 90) * 360 + Math.floor(lon) + 180;
}

function sourceHeight(value, noData) {
  return Number.isFinite(value) && value !== -32767 && value !== noData ? value : NaN;
}

/** Open aligned DSM/mask pairs. Sample in longitude/latitude using adjacent files at seams. */
export function openCopernicus(dir) {
  const pairs = [];
  const files = [];
  const byDegree = new Map();
  const cache = new Map();
  let cacheBytes = 0;
  let primary;
  const hot = [null, null];

  function close() {
    for (const file of files) file.close();
    cache.clear();
    hot.fill(null);
  }

  try {
    for (const paths of pairPaths(dir)) {
      const dem = openGeoTiff(paths.dem);
      files.push(dem);
      const wbm = openGeoTiff(paths.wbm);
      files.push(wbm);
      checkRaster(dem, 3, 32);
      checkRaster(wbm, 1, 8);
      if (!sameGrid(dem, wbm)) throw new Error('DSM and WBM grids are misaligned: ' + paths.dem);
      const pair = { id: pairs.length, dem, wbm, geo: dem.geo, noData: Number(dem.tags.get(42113)) };
      pairs.push(pair);
      const { west, east, north, south } = pair.geo;
      for (let lat = Math.floor(south); lat <= Math.floor(north); lat++) {
        for (let lon = Math.floor(west); lon <= Math.floor(east); lon++) {
          const key = degreeKey(lon, lat);
          if (!byDegree.has(key)) byDegree.set(key, []);
          byDegree.get(key).push(pair);
        }
      }
    }
  } catch (error) {
    close();
    throw error;
  }

  function contains(pair, lon, lat) {
    const { west, east, south, north } = pair.geo;
    return lon >= west && lon < east && lat > south && lat <= north;
  }

  function find(lon, lat) {
    if (primary) {
      const { west, east, south, north } = primary.geo;
      // Use the stable directory order at seams, even when floating-point bounds overlap.
      if (lon > west + EDGE_EPSILON && lon < east - EDGE_EPSILON &&
          lat > south + EDGE_EPSILON && lat < north - EDGE_EPSILON) return primary;
    }
    const candidates = byDegree.get(degreeKey(lon, lat));
    if (candidates) {
      for (const pair of candidates) {
        if (contains(pair, lon, lat)) return pair;
      }
    }
    return null;
  }

  function pixel(pair, field, col, row) {
    const image = field === 0 ? pair.dem : pair.wbm;
    const bx = Math.floor(col / image.blockWidth);
    const by = Math.floor(row / image.blockHeight);
    const key = pair.id * 4294967296 + by * image.blocksX + bx;
    let block = hot[field];
    if (block?.key !== key) {
      const cacheKey = key * 2 + field;
      const cached = cache.get(cacheKey);
      if (cached) {
        block = cached;
        cache.delete(cacheKey);
      } else {
        block = { key, values: image.readBlock(bx, by) };
        cacheBytes += block.values.byteLength;
      }
      cache.set(cacheKey, block);
      hot[field] = block;
      while (cacheBytes > BLOCK_CACHE_BYTES && cache.size > 1) {
        const [oldKey, old] = cache.entries().next().value;
        cacheBytes -= old.values.byteLength;
        cache.delete(oldKey);
        for (let i = 0; i < hot.length; i++) {
          if (hot[i] === old) hot[i] = null;
        }
      }
    }
    return block.values[(row - by * image.blockHeight) * image.blockWidth + col - bx * image.blockWidth];
  }

  function heightAt(pair, col, row) {
    if (col >= 0 && col < pair.dem.width && row >= 0 && row < pair.dem.height) {
      return sourceHeight(pixel(pair, 0, col, row), pair.noData);
    }
    const lon = pair.geo.x + col * pair.geo.dx;
    const lat = pair.geo.y - row * pair.geo.dy;
    const adjacent = find(lon, lat);
    if (!adjacent) return NaN;
    const c = Math.round((lon - adjacent.geo.x) / adjacent.geo.dx);
    const r = Math.round((adjacent.geo.y - lat) / adjacent.geo.dy);
    return sourceHeight(pixel(adjacent, 0, c, r), adjacent.noData);
  }

  function fillVoid(pair, u, v) {
    const col = Math.round(u);
    const row = Math.round(v);
    for (let radius = 1; radius <= VOID_RADIUS; radius++) {
      let weighted = 0;
      let weights = 0;
      for (let y = -radius; y <= radius; y++) {
        const step = Math.abs(y) === radius ? 1 : radius * 2;
        for (let x = -radius; x <= radius; x += step) {
          const height = heightAt(pair, col + x, row + y);
          if (!Number.isFinite(height)) continue;
          const weight = 1 / ((col + x - u) ** 2 + (row + y - v) ** 2);
          weighted += height * weight;
          weights += weight;
        }
      }
      if (weights > 0) return weighted / weights;
    }
    return 0;
  }

  function bilinear(pair, u, v) {
    const col = Math.floor(u);
    const row = Math.floor(v);
    const x = u - col;
    const y = v - row;
    const nw = heightAt(pair, col, row);
    const ne = heightAt(pair, col + 1, row);
    const sw = heightAt(pair, col, row + 1);
    const se = heightAt(pair, col + 1, row + 1);
    const top = 1 - y;
    const left = 1 - x;
    if (Number.isFinite(nw) && Number.isFinite(ne) && Number.isFinite(sw) && Number.isFinite(se)) {
      return (nw * left + ne * x) * top + (sw * left + se * x) * y;
    }
    let value = 0;
    let weight = 0;
    if (Number.isFinite(nw)) { const w = left * top; value += nw * w; weight += w; }
    if (Number.isFinite(ne)) { const w = x * top; value += ne * w; weight += w; }
    if (Number.isFinite(sw)) { const w = left * y; value += sw * w; weight += w; }
    if (Number.isFinite(se)) { const w = x * y; value += se * w; weight += w; }
    return weight > 0 ? value / weight : fillVoid(pair, u, v);
  }

  function sample(lon, lat, target) {
    const pair = find(lon, lat);
    primary = pair;
    if (!pair) {
      target.dsm = 0;
      target.water = 1;
      return;
    }
    const { x, y, dx, dy } = pair.geo;
    const col = (lon - x) / dx;
    const row = (y - lat) / dy;
    const nearestCol = Math.max(0, Math.min(pair.wbm.width - 1, Math.round(col)));
    const nearestRow = Math.max(0, Math.min(pair.wbm.height - 1, Math.round(row)));
    const water = pixel(pair, 1, nearestCol, nearestRow);
    if (water > 3) throw new Error('Unsupported Copernicus WBM value: ' + water);
    target.water = water;
    target.dsm = bilinear(pair, col, row);
  }

  return { pairs, sample, close };
}

function addChunk(cells, geo, left, top, width, height, zones) {
  const west = geo.x + (left - 0.5) * geo.dx;
  const east = west + width * geo.dx;
  const north = geo.y - (top - 0.5) * geo.dy;
  const south = north - height * geo.dy;
  for (const zone of zones) {
    const [minLon, maxLon] = ZONE_LONGITUDES[zone];
    const a = Math.max(minLon, west);
    const b = Math.min(maxLon, east);
    if (a > b) continue;
    const corners = [
      project(zone, a, south), project(zone, a, north),
      project(zone, b, south), project(zone, b, north),
    ];
    // A real chunk is at most 2 km wide. The 32 m guard covers the curvature between its corners.
    const minX = Math.floor((Math.min(...corners.map(p => p[0])) - 32) / CELL_SIZE);
    const maxX = Math.floor((Math.max(...corners.map(p => p[0])) + 32) / CELL_SIZE);
    const minY = Math.floor((Math.min(...corners.map(p => p[1])) - 32) / CELL_SIZE);
    const maxY = Math.floor((Math.max(...corners.map(p => p[1])) + 32) / CELL_SIZE);
    for (let by = minY; by <= maxY; by++) {
      for (let bx = minX; bx <= maxX; bx++) {
        const key = zone + '/' + bx + '/' + by;
        if (!cells.has(key)) cells.set(key, { zone, bx, by });
      }
    }
  }
}

/** Find all cells that could contain a non-ocean grid sample. */
export function planCells(mosaic, zones) {
  const cells = new Map();
  for (const { wbm, geo } of mosaic.pairs) {
    for (let by = 0; by < wbm.blocksY; by++) {
      const top = by * wbm.blockHeight;
      const rows = Math.min(wbm.blockHeight, wbm.height - top);
      for (let bx = 0; bx < wbm.blocksX; bx++) {
        const left = bx * wbm.blockWidth;
        const cols = Math.min(wbm.blockWidth, wbm.width - left);
        const block = wbm.readBlock(bx, by);
        for (let y = 0; y < rows; y += COVERAGE_CHUNK) {
          const height = Math.min(COVERAGE_CHUNK, rows - y);
          for (let x = 0; x < cols; x += COVERAGE_CHUNK) {
            const width = Math.min(COVERAGE_CHUNK, cols - x);
            let nonOcean = false;
            scan: for (let row = y; row < y + height; row++) {
              const offset = row * wbm.blockWidth + x;
              for (let i = offset; i < offset + width; i++) {
                if (block[i] !== 1) {
                  nonOcean = true;
                  break scan;
                }
              }
            }
            if (nonOcean) addChunk(cells, geo, left + x, top + y, width, height, zones);
          }
        }
      }
    }
  }
  return [...cells.values()].sort((a, b) => a.zone - b.zone || a.by - b.by || a.bx - b.bx);
}
