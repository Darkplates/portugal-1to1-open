import { AREA, TILE_SIZE } from '../../shared/enums.js';
import { createRegionalData } from '../../shared/regional-data.js';
import { SOLAR_CELLS } from './solar-data/coverage.js';
import { isFloatingSolar, isSolarArea } from './solar-tags.js';

const DATASET = 'solar';
const regional = createRegionalData({
  root: new URL('./solar-data/', import.meta.url),
  readSync: globalThis.process?.getBuiltinModule
    ? url => globalThis.process.getBuiltinModule('node:fs').readFileSync(url, 'utf8') : undefined,
  maxEntries: 40,
  maxBytes: 2 * 1024 * 1024,
});
const decoded = new WeakMap();
const plans = new WeakMap();
const NONE = { sites: [], suppressed: new Set() };

function tileBox(tile) {
  const { level = 0, size = TILE_SIZE[level], originX, originY } = tile;
  if (tile.sea || level >= 3 || !(size > 0) || !Number.isFinite(originX + originY)) return;
  return { minX: originX, minY: originY, maxX: originX + size, maxY: originY + size };
}

function surveyBox(tile) {
  const cells = SOLAR_CELLS[tile.zone];
  if (!cells) return;
  const box = tileBox(tile);
  if (!box) return;
  const side = TILE_SIZE[2];
  for (let x = Math.floor(box.minX / side); x < Math.ceil(box.maxX / side); x++) {
    for (let y = Math.floor(box.minY / side); y < Math.ceil(box.maxY / side); y++) {
      if (cells.has(`${x}_${y}`)) return box;
    }
  }
}

export function prepareSolar(tile, signal) {
  const box = surveyBox(tile);
  if (box) return regional.prepare(DATASET, tile.zone, box, signal);
}

function surveyRows({ data }) {
  if (!decoded.has(data)) {
    const sites = [];
    for (const [id, part, flags, bounds, paths] of data) {
      const rings = paths.map(path => {
        let x = 0, y = 0;
        const ring = new Float64Array(path.length);
        for (let i = 0; i < path.length; i += 2) {
          x += path[i];
          y += path[i + 1];
          ring[i] = x / 100;
          ring[i + 1] = y / 100;
        }
        return ring;
      });
      sites.push({ id, part, flags, bounds, rings });
    }
    decoded.set(data, sites);
  }
  return decoded.get(data);
}

export function solarTilePlan(tile) {
  if (plans.has(tile)) return plans.get(tile);
  const size = tile.size ?? TILE_SIZE[tile.level ?? 0];
  if (tile.sea || (tile.level ?? 0) >= 3 || !(size > 0)) return NONE;
  const zone = tile.zone, box = surveyBox(tile);
  let sites, suppressed, tagged, floatOutlines;
  for (const area of tile.areas ?? []) {
    if (!isSolarArea(area.tags)) continue;
    const bounds = sourceBounds(area.rings);
    if (!bounds) continue;
    const floating = isFloatingSolar(area.tags);
    (sites ??= []).push({ ...bounds, rings: area.rings, id: area.id, anchor: bounds.south,
      eastAnchor: bounds.west, floating, generator: area.tags.power === 'generator' });
    if (floating && area.rings.length === 1) (floatOutlines ??= []).push(area.rings[0]);
    (tagged ??= new Set()).add(area.id);
    (suppressed ??= new Set()).add(area);
  }
  if (box) {
    if (globalThis.process?.getBuiltinModule && !regional.isPrepared(DATASET, zone, box)) {
      regional.prepareSync(DATASET, zone, box);
    }
    const seen = new Set();
    const byId = new Map();
    for (const shard of regional.cells(DATASET, zone, box)) for (const row of surveyRows(shard)) {
      const [west, south, east, north] = row.bounds;
      if (west >= box.maxX || east <= box.minX || south >= box.maxY || north <= box.minY || tagged?.has(row.id)) continue;
      const key = `${row.id}/${row.part}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const rings = row.rings.map(ring => ring.map((v, i) => v - (i % 2 ? box.minY : box.minX)));
      const site = { id: row.id, rings, floating: Boolean(row.flags & 1), generator: Boolean(row.flags & 2),
        anchor: south - box.minY, eastAnchor: west - box.minX,
        west: west - box.minX, south: south - box.minY, east: east - box.minX, north: north - box.minY };
      (sites ??= []).push(site);
      byId.set(row.id, site);
    }
    for (const area of tile.areas ?? []) {
      if (!byId.get(area.id)?.floating) continue;
      (suppressed ??= new Set()).add(area);
      if (area.rings?.length === 1) (floatOutlines ??= []).push(area.rings[0]);
    }
  }
  // Only a floating PV footprint may replace a near-identical pier.
  // Compare both boundaries so narrower docks and adjacent gangways survive.
  if (floatOutlines?.length) {
    for (const area of tile.areas ?? []) {
      if (area.cls !== AREA.PIER || area.rings?.length !== 1) continue;
      if (floatOutlines.some(ring => sameOutline(ring, area.rings[0], size))) suppressed.add(area);
    }
  }
  const plan = sites ? { sites, suppressed: suppressed ?? NONE.suppressed } : NONE;
  if (!box || regional.isPrepared(DATASET, zone, box)) plans.set(tile, plan);
  return plan;
}

function sourceBounds(rings) {
  if (!rings?.length || !rings.every(ring => ring?.length >= 6 && ring.length % 2 === 0 && ring.every(Number.isFinite))) return;
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  const outer = rings[0];
  for (let i = 0; i < outer.length; i += 2) {
    west = Math.min(west, outer[i]);
    east = Math.max(east, outer[i]);
    south = Math.min(south, outer[i + 1]);
    north = Math.max(north, outer[i + 1]);
  }
  if (west < east && south < north) return { west, south, east, north };
}

function boundaryWithin(vertices, outline, size) {
  const tolerance2 = 0.25 ** 2;
  for (let i = 0; i < vertices.length; i += 2) {
    const x = vertices[i], y = vertices[i + 1];
    // Two close, oblique boundaries can intersect the tile edge several
    // metres apart. The clipped endpoints do not describe the source edge.
    if (x === 0 || y === 0 || x === size || y === size) continue;
    let nearest = Infinity;
    for (let j = 0, k = outline.length - 2; j < outline.length; k = j, j += 2) {
      const ax = outline[k], ay = outline[k + 1], dx = outline[j] - ax, dy = outline[j + 1] - ay;
      const length2 = dx * dx + dy * dy;
      const t = length2 ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / length2)) : 0;
      nearest = Math.min(nearest, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
    }
    if (!(nearest <= tolerance2)) return false;
  }
  return true;
}

function outlineArea(ring) {
  let twice = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    twice += ring[j] * ring[i + 1] - ring[j + 1] * ring[i];
  }
  return Math.abs(twice) * 0.5;
}

function sameOutline(a, b, size) {
  const areaA = outlineArea(a), areaB = outlineArea(b);
  return Math.min(areaA, areaB) > 0 && Math.min(areaA, areaB) >= 0.85 * Math.max(areaA, areaB) &&
    boundaryWithin(a, b, size) && boundaryWithin(b, a, size);
}
