import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pointInPolygon, SpatialIndex } from '../bake/geometry.js';
import { openGeoTiff } from '../dem/geotiff.js';
import { joinBuildings } from './io.js';

const MAX_OPEN_IMAGES = 8;
const MAX_BLOCK_BYTES = 64 * 1024 * 1024;
const ALIGNMENT_TOLERANCE = 1e-5;

async function* tiffs(path) {
  if ((await stat(path)).isFile()) {
    if (!/\.tiff?$/i.test(path)) throw new Error(`Expected an extracted GeoTIFF: ${path}`);
    yield path;
    return;
  }
  const entries = await readdir(path, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    if (entry.isDirectory() || (entry.isFile() && /\.tiff?$/i.test(entry.name))) yield* tiffs(join(path, entry.name));
  }
}

function alignedOffset(offset) {
  const rounded = Math.round(offset);
  if (Math.abs(offset - rounded) > ALIGNMENT_TOLERANCE) {
    throw new Error('DSM and DTM need one co-registered pixel-centre lattice');
  }
  return rounded;
}

async function rasterIndex(paths, lattice, crsOverride) {
  const items = [];
  for (const input of paths) {
    for await (const path of tiffs(input)) {
      const image = openGeoTiff(path);
      try {
        const { geo, width, height, keys, samples, tags } = image;
        const crs = crsOverride ?? keys.get(3072);
        if (crs !== 3763 || !geo || samples !== 1) {
          throw new Error(`Expected single-band, axis-aligned EPSG:3763 GeoTIFF: ${path}`);
        }
        if (geo.dx < 0.1 || geo.dy < 0.1 || geo.dx > 10 || geo.dy > 10) {
          throw new Error(`Expected LiDAR pixel sizes in metres: ${path}`);
        }
        if (lattice.x === undefined) Object.assign(lattice, { x: geo.x, y: geo.y, dx: geo.dx, dy: geo.dy });
        if (Math.abs(geo.dx - lattice.dx) > 1e-8 || Math.abs(geo.dy - lattice.dy) > 1e-8) {
          throw new Error(`DSM and DTM pixel sizes differ: ${path}`);
        }
        const i = alignedOffset((geo.x - lattice.x) / lattice.dx);
        const j = alignedOffset((geo.y - lattice.y) / lattice.dy);
        const rawNodata = tags.get(42113);
        const nodata = rawNodata == null ? NaN : Number(rawNodata);
        items.push({ path, nodata, i, j, box: { minX: i, maxX: i + width - 1, minY: j - height + 1, maxY: j } });
      } finally {
        image.close();
      }
    }
  }
  if (!items.length) throw new Error('No GeoTIFFs found in ' + paths.join(', '));
  items.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  items.forEach((item, index) => { item.priority = index; });
  return new SpatialIndex(items, Math.ceil(1000 / Math.min(lattice.dx, lattice.dy)));
}

class RasterCache {
  #images = new Map();
  #blocks = new Map();
  #bytes = 0;

  sample(item, i, j) {
    let image = this.#images.get(item.path);
    if (!image) image = openGeoTiff(item.path);
    this.#images.delete(item.path);
    this.#images.set(item.path, image);
    if (this.#images.size > MAX_OPEN_IMAGES) {
      const [old, handle] = this.#images.entries().next().value;
      this.#images.delete(old);
      handle.close();
    }
    const col = i - item.i, row = item.j - j;
    const bx = Math.floor(col / image.blockWidth), by = Math.floor(row / image.blockHeight);
    const blockIndex = by * image.blocksX + bx;
    if (!image.counts[blockIndex]) return NaN;
    const key = `${item.path}|${blockIndex}`;
    let block = this.#blocks.get(key);
    if (block) {
      this.#blocks.delete(key);
      this.#blocks.set(key, block);
    } else {
      block = image.readBlock(bx, by);
      if (block.byteLength <= MAX_BLOCK_BYTES) {
        while (this.#bytes + block.byteLength > MAX_BLOCK_BYTES) {
          const [old, data] = this.#blocks.entries().next().value;
          this.#blocks.delete(old);
          this.#bytes -= data.byteLength;
        }
        this.#blocks.set(key, block);
        this.#bytes += block.byteLength;
      }
    }
    const value = block[(row % image.blockHeight) * image.blockWidth + col % image.blockWidth];
    return value === item.nodata || (image.format === 3 && value === Math.fround(item.nodata)) ? NaN : value;
  }

  close() {
    for (const image of this.#images.values()) image.close();
    this.#images.clear();
    this.#blocks.clear();
    this.#bytes = 0;
  }
}

function sample(cache, candidates, i, j) {
  for (const item of candidates) {
    const { minX, minY, maxX, maxY } = item.box;
    if (i < minX || i > maxX || j < minY || j > maxY) continue;
    const height = cache.sample(item, i, j);
    if (Number.isFinite(height)) return height;
  }
  return NaN;
}

export function measureHeight(shells, { lattice, dsm, dtm, cache, minSamples = 3, minCoverage = 0.6 }) {
  const { x, y, dx, dy } = lattice;
  const candidates = shells.flatMap(({ box, rings }) => {
    const gridBox = { minX: Math.ceil((box.minX - x) / dx), maxX: Math.floor((box.maxX - x) / dx),
      minY: Math.ceil((box.minY - y) / dy), maxY: Math.floor((box.maxY - y) / dy) };
    if (gridBox.minX > gridBox.maxX || gridBox.minY > gridBox.maxY) return [];
    const surface = dsm.search(gridBox).sort((a, b) => a.priority - b.priority);
    const ground = dtm.search(gridBox).sort((a, b) => a.priority - b.priority);
    return [{ rings, gridBox, surface, ground }];
  });
  if (!candidates.some(({ surface, ground }) => surface.length && ground.length)) return null;
  const values = [];
  let total = 0;
  const priorShells = [];
  for (const { rings, gridBox, surface, ground } of candidates) {
    for (let j = gridBox.minY; j <= gridBox.maxY; j++) {
      const north = y + j * dy;
      for (let i = gridBox.minX; i <= gridBox.maxX; i++) {
        const east = x + i * dx;
        if (!pointInPolygon(rings, east, north) || priorShells.some(shell => pointInPolygon(shell, east, north))) continue;
        total++;
        const delta = sample(cache, surface, i, j) - sample(cache, ground, i, j);
        if (Number.isFinite(delta)) values.push(delta);
      }
    }
    priorShells.push(rings);
  }
  if (values.length < minSamples || values.length / total < minCoverage) return null;
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  const median = values.length % 2 ? values[middle] : values[middle - 1] / 2 + values[middle] / 2;
  return { height: Math.round(median * 100) / 100, samples: values.length,
    coverage: Math.round(values.length / total * 10000) / 10000 };
}

export async function joinLidar(options) {
  if (options.zone !== undefined && options.zone !== 0) throw new Error('DGT LiDAR nDSM covers zone 0 only');
  const lattice = {};
  const dsm = await rasterIndex(options.dsm, lattice, options.crs);
  const dtm = await rasterIndex(options.dtm, lattice, options.crs);
  const cache = new RasterCache();
  try {
    return await joinBuildings({ kind: 'lidar', ...options, zone: 0 }, (_, shells) =>
      measureHeight(shells, { ...options, lattice, dsm, dtm, cache }));
  } finally {
    cache.close();
  }
}
