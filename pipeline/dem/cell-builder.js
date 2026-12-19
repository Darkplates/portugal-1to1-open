import { unproject } from '../../shared/geo.js';
import { OPENING_RADIUS, openHeights } from './opening.js';
import { CELL_SIZE, N, STEP } from './terrain-store.js';

const PAD = OPENING_RADIUS * 2;
const SIDE = N + 2 * PAD;

/** Sample a cell and its DSM halo, or return null if every stored sample is ocean. */
export function buildCell(mosaic, zone, bx, by) {
  const originX = bx * CELL_SIZE;
  const originY = by * CELL_SIZE;
  const padded = new Float32Array(SIDE * SIDE);
  const water = new Uint8Array(N * N);
  const sample = { dsm: 0, water: 1 };
  let nonOcean = false;
  for (let j = 0; j < SIDE; j++) {
    const y = originY + (j - PAD) * STEP;
    for (let i = 0; i < SIDE; i++) {
      const x = originX + (i - PAD) * STEP;
      const [lon, lat] = unproject(zone, x, y);
      mosaic.sample(lon, lat, sample);
      padded[j * SIDE + i] = sample.dsm;
      if (j >= PAD && j < SIDE - PAD && i >= PAD && i < SIDE - PAD) {
        water[(j - PAD) * N + i - PAD] = sample.water;
        nonOcean ||= sample.water !== 1;
      }
    }
  }
  if (!nonOcean) return null;
  const opened = openHeights(padded, SIDE, SIDE);
  const dsm = new Float32Array(N * N);
  const open = new Float32Array(N * N);
  let minDsm = Infinity;
  let maxDsm = -Infinity;
  let minOpen = Infinity;
  let maxOpen = -Infinity;
  for (let j = 0; j < N; j++) {
    const start = (j + PAD) * SIDE + PAD;
    dsm.set(padded.subarray(start, start + N), j * N);
    open.set(opened.subarray(start, start + N), j * N);
    for (let i = start; i < start + N; i++) {
      minDsm = Math.min(minDsm, padded[i]);
      maxDsm = Math.max(maxDsm, padded[i]);
      minOpen = Math.min(minOpen, opened[i]);
      maxOpen = Math.max(maxOpen, opened[i]);
    }
  }
  return { dsm, open, water, minDsm, maxDsm, minOpen, maxOpen };
}
