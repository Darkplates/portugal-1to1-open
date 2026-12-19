import { AREA, LC, ZONE } from '../../shared/enums.js';
import { coastShelterForTile, HARBOUR_WATER_IDS, PORT_BASINS } from '../ocean/regions.js';
import { COAST_LAND, COAST_SEA } from './coastline.js';
import { coastBox, coastForTile, VECTOR_RANGE } from './coast-source.js';
import { hasNonSandSource } from './beach-materials.js';
import { groundNoise, smoothstep } from './noise.js';
import { contains, ringBounds } from './water-footprint.js';
import { coastalSurveyAt } from './waterfront.js';

const profiles = new WeakMap();
const SHORE_REACH = 44;
const CONTINUATION_REACH = 384;
const SWASH_REACH = 28;
const PROTECTION_BLEND = 8;
const MIN_REPAIR_AREA = 12 ** 2;
const PROFILE_HEIGHT = 1.65;
const protectedAreas = new Set([AREA.PIER, AREA.MARINA, AREA.INDUSTRIAL_YARD, AREA.ROAD_AREA,
  AREA.FOOTWAY_AREA, AREA.PLAZA, AREA.PARKING, AREA.WATER, AREA.WETLAND, AREA.ROCK, AREA.SWIMMING_POOL]);

function shapes(areas) {
  return areas.flatMap(rings => {
    const bounds = ringBounds(rings);
    return bounds ? [{ ...bounds, rings }] : [];
  });
}

function squaredDistance(edge, x, y) {
  const { x: ax, y: ay, dx, dy, length } = edge;
  const u = x - ax, v = y - ay;
  const t = Math.max(0, Math.min(1, (u * dx + v * dy) / length));
  return (u - t * dx) ** 2 + (v - t * dy) ** 2;
}

function supportedBeach(shape, shore, east, north, size) {
  const box = { minX: east + shape.west, minY: north + shape.south,
    maxX: east + shape.east, maxY: north + shape.north };
  for (const edge of shore.edges(box)) {
    const x = edge.x - east, y = edge.y - north, bx = edge.bx - east, by = edge.by - north;
    if (contains(shape, x, y) || contains(shape, bx, by)) return true;
    const dx = bx - x, dy = by - y;
    for (const ring of shape.rings) for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
      const px = ring[a] - x, py = ring[a + 1] - y, qx = ring[b] - ring[a], qy = ring[b + 1] - ring[a + 1];
      const cross = dx * qy - dy * qx;
      if (Math.abs(cross) < 1e-8) continue;
      const t = (px * qy - py * qx) / cross, u = (px * dy - py * dx) / cross;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
    }
  }
  // PTT1 clips a beach outline independently in each tile. A continuation
  // can therefore have the marine raster conflict without containing its
  // own coastline segment. Exact shore evidence must still be close.
  if (shape.west > 0 && shape.south > 0 && shape.east < size && shape.north < size) return false;
  return shore.edges({ minX: box.minX - CONTINUATION_REACH, minY: box.minY - CONTINUATION_REACH,
    maxX: box.maxX + CONTINUATION_REACH, maxY: box.maxY + CONTINUATION_REACH }).size > 0;
}

function shoreHasVectorPage(tile, coast) {
  const { originX, originY, size, landcover } = tile;
  return coast.index.edges(coastBox(originX, originY, size, VECTOR_RANGE + size / landcover.n)).size > 0;
}

function sourceProfile(tile) {
  const { originX: east, originY: north, size, landcover, terrain } = tile;
  const { n, cls } = landcover ?? {};
  if (tile.level > 1 || !cls?.includes(LC.SEA) || !terrain?.heights?.length ||
      !tile.areas?.some(area => area.cls === AREA.BEACH)) return;
  const basinRings = (PORT_BASINS[tile.zone] ?? []).map(ring => [ring.map((value, i) => value - (i % 2 ? north : east))]);
  const mappedBasins = tile.areas.filter(area => area.cls === AREA.MARINA ||
    area.cls === AREA.WATER && HARBOUR_WATER_IDS.has(area.id)).map(area => area.rings);
  // Classified harbour tiles use raster occupancy for the whole tile.
  // Adjoining pieces of the same beach must agree with that mixed tile.
  const basins = shapes([...basinRings, ...mappedBasins]);
  const nearBasin = basins.some(shape => shape.west <= size * 2 && shape.south <= size * 2 &&
    shape.east >= -size && shape.north >= -size);
  const coast = coastForTile(tile, { raw: true });
  if (!coast?.precise) return;
  // The independent discontinuity also occurs where a wide beach fragment
  // extends beyond the vector atlas. Its interior otherwise falls back to
  // the old marine raster, just like the adjacent strips in mixed port tiles.
  if (!nearBasin && shoreHasVectorPage(tile, coast)) return;
  const step = size / n, box = coastBox(east, north, size, SHORE_REACH);
  const shore = coast.index;
  const edges = Array.from(shore.edges(box), ({ x, y, bx, by }) => {
    const dx = bx - x, dy = by - y;
    return { x: x - east, y: y - north, dx, dy, length: dx * dx + dy * dy };
  }).filter(edge => edge.length);
  const beaches = tile.areas.filter(area => area.cls === AREA.BEACH && !hasNonSandSource(tile.zone, area.id)).flatMap(area => {
    const bounds = ringBounds(area.rings);
    return bounds ? [{ ...area, ...bounds }] : [];
  }).filter(shape => supportedBeach(shape, shore, east, north, size));
  if (!beaches.length) return;
  const protectedShapes = shapes([
    ...tile.areas.filter(area => protectedAreas.has(area.cls)).map(area => area.rings),
    ...(tile.buildings ?? []).map(({ ring, holes }) => [ring, ...holes ?? []]),
  ]).concat(basins);
  const shelter = tile.zone === ZONE.MAINLAND ? coastShelterForTile(east, north, size) : undefined;
  let survey;
  const active = new Set();
  function unprotected(x, y) {
    return !shelter?.(east + x, north + y, true) &&
      !protectedShapes.some(shape => contains(shape, x, y)) &&
      (survey ??= coastalSurveyAt(tile))(x, y) !== 'engineered';
  }
  function eligible(x, y) {
    // Tile-clipped rings have a half-open edge. Test membership a fraction
    // of a coordinate unit inside the tile and evaluate the shore height at
    // the original shared vertex. Both sides then apply the same profile.
    const px = Math.max(0.001, Math.min(size - 0.001, x));
    const py = Math.max(0.001, Math.min(size - 0.001, y));
    return beaches.some(shape => active.has(shape.id) && contains(shape, px, py)) && unprotected(px, py);
  }

  // Restrict repair to broad natural beaches with a demonstrated stretch of
  // sea raster on the land side of the independent, more precise coastline.
  const renderCoast = coastForTile(tile, { swash: false });
  const sides = renderCoast.raster?.(n) ?? renderCoast.index.raster(coastBox(east, north, size), n);
  const sideAt = index => typeof sides === 'number' ? sides : sides[index];
  if (sides === COAST_SEA) return;
  // Ignore isolated wet cells and unrelated neighbouring pocket beaches
  // when a large mapped beach confirms a correction in the same tile.
  const dryArea = new Map();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (cls[k] !== LC.SEA || sideAt(k) !== COAST_LAND) continue;
    const x = (i + 0.5) * step, y = (j + 0.5) * step;
    const beach = beaches.find(shape => contains(shape, x, y));
    if (!beach || active.has(beach.id) || !unprotected(x, y) || bankDistance(x, y) < SWASH_REACH) continue;
    const area = (dryArea.get(beach.id) ?? 0) + step ** 2;
    if (area >= MIN_REPAIR_AREA) active.add(beach.id);
    else dryArea.set(beach.id, area);
  }
  if (!active.size) return;

  let cells, waves;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, type = cls[k];
    if (type !== LC.SEA && type !== LC.SAND || sideAt(k) !== COAST_LAND) continue;
    const x = (i + 0.5) * step, y = (j + 0.5) * step;
    if (!eligible(x, y)) continue;
    // Leave room for the visible water to meet the sloped sand at each
    // tide. The depth test sets the waterline inside this continuous strip.
    const cover = bankDistance(x, y) < SWASH_REACH ? LC.SEA : LC.SAND;
    if (cover === LC.SEA) (waves ??= new Uint8Array(cls.length))[k] = 1;
    if (cover === type) continue;
    (cells ??= new Uint8Array(cls.length))[k] = cover;
  }

  function bankDistance(x, y) {
    let distance = SHORE_REACH ** 2;
    for (const edge of edges) {
      if (x + SHORE_REACH < Math.min(edge.x, edge.x + edge.dx) ||
          x - SHORE_REACH > Math.max(edge.x, edge.x + edge.dx) ||
          y + SHORE_REACH < Math.min(edge.y, edge.y + edge.dy) ||
          y - SHORE_REACH > Math.max(edge.y, edge.y + edge.dy)) continue;
      distance = Math.min(distance, squaredDistance(edge, x, y));
    }
    return Math.sqrt(distance);
  }

  function shoreProtection(x, y) {
    let distance = PROTECTION_BLEND ** 2;
    for (const shape of protectedShapes) {
      if (x + PROTECTION_BLEND < shape.west || x - PROTECTION_BLEND > shape.east ||
          y + PROTECTION_BLEND < shape.south || y - PROTECTION_BLEND > shape.north) continue;
      for (const ring of shape.rings) for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
        const ax = ring[a], ay = ring[a + 1], dx = ring[b] - ax, dy = ring[b + 1] - ay;
        const length = dx * dx + dy * dy;
        if (length) distance = Math.min(distance, squaredDistance({ x: ax, y: ay, dx, dy, length }, x, y));
      }
    }
    return smoothstep(0, PROTECTION_BLEND, Math.sqrt(distance));
  }

  function height(x, y, source) {
    if (source >= PROFILE_HEIGHT || !eligible(x, y)) return source;
    const sign = shore.side(east + x, north + y);
    const bank = bankDistance(x, y), natural = groundNoise((east + x) * 0.048, (north + y) * 0.048);
    if (sign === COAST_LAND) {
      const floor = PROFILE_HEIGHT * smoothstep(0, SHORE_REACH - 4 * natural, bank);
      return source + Math.max(0, floor - source) * shoreProtection(x, y);
    }
    if (sign === COAST_SEA) {
      const bed = -PROFILE_HEIGHT * smoothstep(0, SHORE_REACH, bank);
      return source + Math.min(0, bed - source) * shoreProtection(x, y);
    }
    return source;
  }
  return { cells, waves, height, mode: nearBasin ? 'basin-transition' : 'open-fallback', rendered: undefined };
}

export function beachProfile(tile) {
  if (profiles.has(tile)) return profiles.get(tile);
  const profile = sourceProfile(tile);
  profiles.set(tile, profile);
  return profile;
}

export function beachTerrain(tile) {
  const profile = beachProfile(tile);
  if (!profile) return tile;
  if (profile.rendered) return profile.rendered;
  const { n, heights } = tile.terrain, step = tile.size / (n - 1);
  let output = heights;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const next = profile.height(i * step, j * step, heights[k]);
    if (next === heights[k]) continue;
    if (output === heights) output = heights.slice();
    output[k] = next;
  }
  return profile.rendered = output === heights ? tile : { ...tile, terrain: { n, heights: output } };
}

export function beachLandcover(tile, cover) {
  const profile = beachProfile(tile);
  if (!profile) return cover;
  const cls = cover.cls.slice();
  for (let i = 0; i < cls.length; i++) {
    if (profile.cells[i] && (cls[i] === LC.SEA || cls[i] === LC.SAND)) cls[i] = profile.cells[i];
  }
  return { n: cover.n, cls };
}

/** Give both the exposed and mixed coast atlas a wet strip over the same
 * sloping intertidal terrain. The unmodified source index remains available. */
export function beachCoast(tile, coast) {
  if (tile.areas?.some(area => area.cls === AREA.PIER)) return coast;
  const waves = beachProfile(tile)?.waves;
  if (!waves) return coast;
  const { n } = tile.landcover;
  const { index, ox, oy } = coast, cellSize = tile.size / n;
  const cell = value => Math.max(0, Math.min(n - 1, Math.floor(value / cellSize)));
  const reach = 2 * cellSize;
  function covers(east, north) {
    const x = east - ox, y = north - oy;
    return x >= -reach && y >= -reach && x <= tile.size + reach && y <= tile.size + reach &&
      waves[cell(y) * n + cell(x)];
  }
  return {
    ...coast,
    raster: undefined,
    index: {
      ...index,
      side(east, north) {
        const value = index.side(east, north);
        return value === COAST_LAND && covers(east, north) ? COAST_SEA : value;
      },
      raster(box, samples) {
        const sides = index.raster(box, samples);
        if (sides === COAST_SEA) return sides;
        const output = typeof sides === 'number' ? new Uint8Array(samples ** 2).fill(sides) : sides;
        const step = box.size / samples;
        for (let j = 0; j < samples; j++) for (let i = 0; i < samples; i++) {
          const k = j * samples + i;
          if (output[k] === COAST_LAND && covers(box.minX + (i + 0.5) * step, box.minY + (j + 0.5) * step)) {
            output[k] = COAST_SEA;
          }
        }
        return output;
      },
    },
  };
}
