// Data side of the grass blades: a 0.5 m raster of where mapped grass is
// visible in the painted ground, as run-length spans. grass-worker.js builds
// it on demand for the tiles around the eye, off the tile build path.
//
// The raster follows the same paint order as the ground bitmap (texture.js),
// so blades grow exactly where the lawn is painted green: later paths,
// sidewalks, plazas and roads clear it, and building footprints and water
// are cleared afterwards. Each cell holds a kind: 1 = mown lawn (parks,
// gardens), 2 = rough grass (verges, medians), 3 = sports turf.
import { AREA, BF, LC } from '../../shared/enums.js';
import { groundPaintLayers } from './texture.js';
import { tileSize } from './terrain.js';
import { islandInterior } from './roadside.js';
import { managedPitch } from './turf.js';

// Raster cell in metres. Park paths are 2 to 4 m wide: half a metre keeps
// their edges where the bitmap paints them.
export const GRASS_CELL = 0.5;
export const GRASS_KIND = Object.freeze({ NONE: 0, LAWN: 1, ROUGH: 2, PITCH: 3 });

/** `bed(area, zone)` marks planted beds that get soil instead of grass. */
export function grassKind(area, zone, bed) {
  if (bed?.(area, zone)) return GRASS_KIND.NONE;
  if (area.cls === AREA.PARK || area.cls === AREA.GARDEN) return GRASS_KIND.LAWN;
  if (area.cls === AREA.GRASS) return GRASS_KIND.ROUGH;
  if (area.cls === AREA.PITCH && managedPitch(area)) return GRASS_KIND.PITCH;
  return GRASS_KIND.NONE;
}

// Scanline scratch reused across calls: the worker rasterises thousands of
// paint polygons per tile, and per-row arrays dominated its allocation.
let rowCounts = new Int32Array(1024);
let crossings = new Float64Array(4096);
const quad = new Float64Array(8);
const quadRings = [quad];

function usableRing(ring) {
  if (!ring || ring.length < 6 || ring.length % 2) return false;
  for (let i = 0; i < ring.length; i++) if (!Number.isFinite(ring[i])) return false;
  return true;
}

/**
 * Even-odd fill of `rings` into `raster` at cell centres, like
 * urban-cover.js rasterRings (same cells, same skipped rings) without its
 * per-row allocations. With `clip` ([i0, j0, i1, j1], inclusive cells) only
 * that box is written. Returns false when nothing could be written.
 */
export function fillRings(rings, raster, side, step, value, clip) {
  if (!usableRing(rings?.[0])) return false;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const ring of rings) {
    if (!usableRing(ring)) continue;
    for (let i = 0; i < ring.length; i += 2) {
      const x = ring[i], y = ring[i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const c0 = clip ? clip[0] : 0, c1 = clip ? clip[2] : side - 1;
  const j0 = Math.max(clip ? clip[1] : 0, Math.ceil(minY / step - 0.5));
  const j1 = Math.min(clip ? clip[3] : side - 1, Math.floor(maxY / step - 0.5));
  if (j1 < j0 || Math.floor(maxX / step - 0.5) < c0 || Math.ceil(minX / step - 0.5) > c1) return false;
  const rows = j1 - j0 + 1;
  if (rowCounts.length < rows + 1) rowCounts = new Int32Array(Math.max(rows + 1, rowCounts.length * 2));
  rowCounts.fill(0, 0, rows + 1);
  // Count the crossings per row, then place them; y in [low, high) of an edge
  // crosses, matching (ay > y) !== (by > y).
  for (let pass = 0; pass < 2; pass++) {
    for (const ring of rings) {
      if (!usableRing(ring)) continue;
      for (let i = 0, k = ring.length - 2; i < ring.length; k = i, i += 2) {
        const ay = ring[k + 1], by = ring[i + 1];
        if (ay === by) continue;
        const low = Math.min(ay, by), high = Math.max(ay, by);
        const first = Math.max(j0, Math.ceil(low / step - 0.5));
        const last = Math.min(j1, Math.ceil(high / step - 0.5) - 1);
        for (let j = first; j <= last; j++) {
          const y = (j + 0.5) * step;
          if ((ay > y) === (by > y)) continue;
          if (pass === 0) rowCounts[j - j0 + 1]++;
          else crossings[rowCounts[j - j0]++] = ring[k] + (ring[i] - ring[k]) * (y - ay) / (by - ay);
        }
      }
    }
    if (pass === 0) {
      for (let r = 1; r <= rows; r++) rowCounts[r] += rowCounts[r - 1];
      if (crossings.length < rowCounts[rows]) crossings = new Float64Array(Math.max(rowCounts[rows], crossings.length * 2));
    }
  }
  // After placing, rowCounts[r] is the end of row r and rowCounts[r - 1] its start.
  for (let r = 0; r < rows; r++) {
    const start = r ? rowCounts[r - 1] : 0, end = rowCounts[r];
    for (let a = start + 1; a < end; a++) {
      const x = crossings[a];
      let b = a - 1;
      while (b >= start && crossings[b] > x) { crossings[b + 1] = crossings[b]; b--; }
      crossings[b + 1] = x;
    }
    const row = (r + j0) * side;
    for (let a = start + 1; a < end; a += 2) {
      const first = Math.max(c0, Math.ceil(crossings[a - 1] / step - 0.5));
      const last = Math.min(c1 + 1, Math.ceil(crossings[a] / step - 0.5));
      // Most spans are a few cells of a road or path: a loop beats fill().
      if (last - first > 48) raster.fill(value, row + first, row + last);
      else for (let c = row + first, e = row + last; c < e; c++) raster[c] = value;
    }
  }
  return true;
}

function growBox(box, rings, side, step) {
  for (const ring of rings) {
    if (!usableRing(ring)) continue;
    for (let i = 0; i < ring.length; i += 2) {
      const ci = Math.floor(ring[i] / step), cj = Math.floor(ring[i + 1] / step);
      box[0] = Math.max(0, Math.min(box[0], ci));
      box[1] = Math.max(0, Math.min(box[1], cj));
      box[2] = Math.min(side - 1, Math.max(box[2], ci));
      box[3] = Math.min(side - 1, Math.max(box[3], cj));
    }
  }
}

/**
 * Raster of grass kinds (0 = none) over the tile, `side` cells per edge, row
 * j covering northings [j, j + 1) * cell. Returns undefined when the tile has
 * no grass.
 */
export function grassKindRaster(tile, { cell = GRASS_CELL, bed } = {}) {
  const size = tileSize(tile);
  const side = Math.round(size / cell);
  const step = size / side;
  const kinds = new Map();
  for (const area of tile.areas ?? []) {
    const kind = grassKind(area, tile.zone, bed);
    // Roundabout islands are raised planted beds (roadside.js), not lawn at ground level.
    if (kind && area.rings?.[0] && !islandInterior(area, tile.roads ?? [])) kinds.set(area.rings[0], kind);
  }
  if (!kinds.size) return undefined;
  const raster = new Uint8Array(side * side);
  // Cell box of the grass painted so far. Layers below the first lawn and
  // layers outside the box cannot change the raster.
  const box = Int32Array.of(side, side, -1, -1);
  let any = false;
  for (const layer of groundPaintLayers(tile)) {
    if (layer.rings) {
      const kind = kinds.get(layer.rings[0]);
      if (kind) {
        if (fillRings(layer.rings, raster, side, step, kind)) {
          growBox(box, layer.rings, side, step);
          any = true;
        }
      } else if (any) fillRings(layer.rings, raster, side, step, 0, box);
      continue;
    }
    if (!any) continue;
    const quads = layer.quads;
    for (let i = 0; i + 7 < quads.length; i += 8) {
      for (let c = 0; c < 8; c++) quad[c] = quads[i + c];
      fillRings(quadRings, raster, side, step, 0, box);
    }
  }
  if (!any) return undefined;
  for (const building of tile.buildings ?? []) {
    if (!building.ring || building.ring.length < 6 || building.flags & BF.UNDERGROUND) continue;
    quadRings[0] = building.ring;
    fillRings(quadRings, raster, side, step, 0, box);
    quadRings[0] = quad;
  }
  const landcover = tile.landcover;
  if (landcover?.cls?.length) {
    // Water landcover cells clear whole blocks of raster cells.
    const { n, cls } = landcover;
    const scale = n / side;
    for (let b = Math.floor(box[1] * scale); b <= Math.floor(box[3] * scale); b++) {
      for (let a = Math.floor(box[0] * scale); a <= Math.floor(box[2] * scale); a++) {
        const lc = cls[b * n + a];
        if (lc !== LC.WATER && lc !== LC.SEA) continue;
        const j0 = Math.ceil(b / scale), j1 = Math.min(side, Math.ceil((b + 1) / scale));
        const i0 = Math.ceil(a / scale), i1 = Math.min(side, Math.ceil((a + 1) / scale));
        for (let j = j0; j < j1; j++) raster.fill(0, j * side + i0, j * side + i1);
      }
    }
  }
  for (let j = box[1]; j <= box[3]; j++) {
    for (let i = j * side + box[0], end = j * side + box[2]; i <= end; i++) {
      if (raster[i]) return { side, step, raster };
    }
  }
  return undefined;
}

/** Run-length spans [row, first, end, kind] (Uint16) of the raster. */
export function encodeGrassSpans(raster, side) {
  let spans = new Uint16Array(4096), count = 0;
  for (let j = 0; j < side; j++) {
    const row = j * side;
    let i = 0;
    while (i < side) {
      const kind = raster[row + i];
      let end = i + 1;
      while (end < side && raster[row + end] === kind) end++;
      if (kind) {
        if (count + 4 > spans.length) {
          const grown = new Uint16Array(spans.length * 2);
          grown.set(spans);
          spans = grown;
        }
        spans[count++] = j; spans[count++] = i; spans[count++] = end; spans[count++] = kind;
      }
      i = end;
    }
  }
  return spans.slice(0, count);
}

/** Spans of a tile's grass raster, or undefined when it has no grass. */
export function grassFieldSpans(tile, options) {
  const field = grassKindRaster(tile, options);
  return field && encodeGrassSpans(field.raster, field.side);
}
