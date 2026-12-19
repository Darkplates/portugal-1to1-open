import { LC } from '../../shared/enums.js';
import { groundSurface } from '../ground/ground-surface.js';
import { contains } from './fields.js';

export const GREENERY_CLEARANCE = .5;
export const HARD_COVER = new Set([LC.SEA, LC.WATER, LC.SAND, LC.ROCK, LC.WETLAND, LC.SALT_PAN,
  LC.ROAD_SURFACE, LC.PLAZA, LC.RAILWAY, LC.AIRPORT, LC.SPORTS, LC.INDUSTRIAL, LC.QUARRY]);

// The Ground worker submits mesh footprints even when a plaza, platform or
// turn pocket has no separate landcover class in the decoded tile.
export const HARD_GROUND_MESHES = new Set(['gnd.asphalt', 'gnd.calcada', 'gnd.concrete', 'gnd.sett',
  'gnd.kerb', 'gnd.platform', 'gnd.dirt', 'gnd.rail', 'gnd.sand', 'gnd.solar']);

// Use the same frontage coverage, repaired shore and rendered cover that
// Ground paints. Keep only the exclusion bit for Landscape's L0 payload.
export function greeneryGroundMask(tile) {
  const { landcover } = tile;
  if (!landcover?.cls?.length) return;
  // Some Ground shoreline repairs write into their working raster. Preserve
  // the decoded cover for the other worker passes and repeat builds.
  const working = { ...tile, landcover: { ...landcover, cls: new Uint8Array(landcover.cls) } };
  const { cover, surface } = groundSurface(working, true);
  const { n, cls } = cover ?? landcover, paving = surface?.paving;
  const hard = new Uint8Array(Math.ceil(n * n / 8));
  const frontage = paving ? new Uint8Array(hard.length) : undefined;
  let active = false;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const at = j * n + i;
    const paved = paving && paving.pixels[
      ((paving.side - 1 - Math.floor(j * paving.side / n)) * paving.side + Math.floor(i * paving.side / n)) * 4
    ];
    // Preserve native sand and bare rock where the bitmap repairs small gaps.
    if (paved) {
      frontage[at >> 3] |= 1 << (at & 7);
      active = true;
    }
    if (HARD_COVER.has(cls[at]) || HARD_COVER.has(landcover.cls[at])) {
      hard[at >> 3] |= 1 << (at & 7);
      active = true;
    }
  }
  if (active) return { side: n, hard, ...(frontage && { frontage }) };
}

function segmentDistance2(x, y, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
  const t = length2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2)) : 0;
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
}

export function hardPolygonNear(rings, x, y, radius) {
  if (contains(rings, x, y)) return true;
  const limit = radius * radius;
  for (const ring of rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if (segmentDistance2(x, y, ring[j], ring[j + 1], ring[i], ring[i + 1]) <= limit) return true;
  }
  return false;
}

export function hardRasterNear(size, grid, land, x, y, radius) {
  const side = grid?.side ?? land?.n;
  if (!(side > 0)) return false;
  const step = size / side, limit = radius * radius;
  // Frontage is bilinearly filtered. Its visible support can extend half a
  // cell beyond the texel's own rectangle when mixed with neighbouring texels.
  const pad = grid?.frontage ? step / 2 : 0;
  const maxCol = Math.min(side - 1, Math.floor((x + radius + pad) / step));
  const maxRow = Math.min(side - 1, Math.floor((y + radius + pad) / step));
  for (let row = Math.max(0, Math.floor((y - radius - pad) / step)); row <= maxRow; row++) {
    const dy = Math.max(0, row * step - y, y - (row + 1) * step);
    for (let col = Math.max(0, Math.floor((x - radius - pad) / step)); col <= maxCol; col++) {
      const at = row * side + col;
      const bit = 1 << (at & 7);
      const hard = grid ? grid.hard[at >> 3] & bit : HARD_COVER.has(land.cls[at]);
      const frontage = grid?.frontage && grid.frontage[at >> 3] & bit;
      if (!hard && !frontage) continue;
      const dx = Math.max(0, col * step - x, x - (col + 1) * step);
      if (hard && dx * dx + dy * dy <= limit) return true;
      if (frontage && Math.max(0, dx - pad) ** 2 + Math.max(0, dy - pad) ** 2 <= limit) return true;
    }
  }
  return false;
}

function triangleNear(p, x, y, radius) {
  const [ax, ay, bx, by, cx, cy] = p;
  const ab = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  const bc = (cx - bx) * (y - by) - (cy - by) * (x - bx);
  const ca = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
  if (ab >= 0 && bc >= 0 && ca >= 0 || ab <= 0 && bc <= 0 && ca <= 0) return true;
  const limit = radius * radius;
  return segmentDistance2(x, y, ax, ay, bx, by) <= limit ||
    segmentDistance2(x, y, bx, by, cx, cy) <= limit || segmentDistance2(x, y, cx, cy, ax, ay) <= limit;
}

// Bin triangle footprints without expanding them into a fine tile bitmap.
// Build lazily so distant streamed tiles do not pay an admission cost.
export function hardMeshQuery(meshes, size) {
  const hard = (meshes ?? []).filter(({ key }) => HARD_GROUND_MESHES.has(key));
  if (!hard.length) return () => false;
  const step = 8, side = Math.ceil(size / step);
  const bin = v => Math.max(0, Math.min(side - 1, Math.floor(v / step)));
  let bins;
  function index() {
    bins = new Array(side * side);
    for (const { positions, indices } of hard) {
      for (let i = 0; i + 2 < (indices?.length ?? 0); i += 3) {
        const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
        const ax = positions[a], ay = -positions[a + 2], bx = positions[b], by = -positions[b + 2],
          cx = positions[c], cy = -positions[c + 2];
        if (Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) < 1e-8) continue;
        const shape = [ax, ay, bx, by, cx, cy];
        const maxY = bin(Math.max(ay, by, cy)), maxX = bin(Math.max(ax, bx, cx));
        const minX = bin(Math.min(ax, bx, cx));
        for (let row = bin(Math.min(ay, by, cy)); row <= maxY; row++) {
          for (let col = minX; col <= maxX; col++) (bins[row * side + col] ??= []).push(shape);
        }
      }
    }
  }
  return (x, y, radius) => {
    if (!bins) index();
    const maxY = bin(y + radius), maxX = bin(x + radius), minX = bin(x - radius);
    for (let row = bin(y - radius); row <= maxY; row++) for (let col = minX; col <= maxX; col++) {
      for (const triangle of bins[row * side + col] ?? []) if (triangleNear(triangle, x, y, radius)) return true;
    }
    return false;
  };
}

