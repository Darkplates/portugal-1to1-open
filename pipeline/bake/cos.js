import { LANDCOVER_N, LC, TILE_SIZE } from '../../shared/enums.js';
import { cellKey } from './inputs.js';

const SIZE = TILE_SIZE[2];
const STEP = SIZE / LANDCOVER_N;
const NO_OVERRIDE = 255;
const classes = new Set(Object.values(LC));

export function readCosGrid(bytes) {
  if (bytes.length !== LANDCOVER_N ** 2) throw new Error('Expected a 128 × 128 COS grid');
  for (const value of bytes) {
    if (value !== NO_OVERRIDE && !classes.has(value)) throw new Error(`Unknown COS class ${value}`);
  }
  return bytes;
}

export function cosCoverage(zone, grids) {
  if (![...grids.values()].some(Boolean)) return undefined;
  let lastX, lastY, lastGrid;
  function sample(x, y) {
    const bx = Math.floor(x / SIZE), by = Math.floor(y / SIZE);
    if (bx !== lastX || by !== lastY) {
      lastX = bx;
      lastY = by;
      lastGrid = grids.get(cellKey(zone, bx, by));
    }
    if (!lastGrid) return LC.DEFAULT;
    const i = Math.floor((x - bx * SIZE) / STEP);
    const j = Math.floor((y - by * SIZE) / STEP);
    const value = lastGrid[j * LANDCOVER_N + i];
    return value === LC.SEA || value === NO_OVERRIDE ? LC.DEFAULT : value;
  }
  return {
    sample,
    seed({ x, y, n, step }, out) {
      const start = x + step / 2;
      for (let j = 0; j < n; j++) {
        const cy = y + (j + 0.5) * step;
        for (let i = 0; i < n;) {
          const cx = start + i * step;
          const east = (Math.floor(cx / STEP) + 1) * STEP;
          const end = Math.min(n, Math.ceil((east - start) / step));
          const value = sample(cx, cy);
          if (value) out.fill(value, j * n + i, j * n + end);
          i = end;
        }
      }
    },
  };
}
