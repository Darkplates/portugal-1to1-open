import { terrainGrid, terrainSampler } from '../ground/terrain.js';
import { graniteSeat } from './granite-seat.js';
import { LC } from '../../shared/enums.js';
import { COVER } from './biomes.js';

// Mainland projected coordinates in metres. Only reuse previously admitted
// dry anchors, preserving clearances, transfer size and the local tree count.
export function mountainEntry(data, M, stride, terrain) {
  if (data.zone !== 0 || data.level !== 0) return data;
  const { originX, originY, mask, side, size } = data;
  const x = originX / 512, y = originY / 512;
  const estrela = x >= 60 && x <= 110 && y >= 120 && y <= 174;
  const geres = x >= -24 && x <= 28 && y >= 430 && y <= 487;
  const heath = x >= 26 && x <= 51 && y >= 330 && y <= 368 ||
    x >= 3 && x <= 29 && y >= 264 && y <= 301;
  if (!estrela && !geres && !heath) return data;

  function shoreline(col, row) {
    for (let j = Math.max(0, row - 3); j <= Math.min(side - 1, row + 3); j++) {
      for (let i = Math.max(0, col - 3); i <= Math.min(side - 1, col + 3); i++) {
        if (mask[4 * (j * side + i)] === LC.WATER) return true;
      }
    }
    return false;
  }

  const groups = [], rocks = [], tilts = [], oaks = [];
  let sample, gridStep;
  for (const group of data.groups) {
    const { model, values } = group;
    if (group.roadside || group.garden || group.backshore ||
        !(geres ? model === M.BOULDER || model === M.TALL_TREE || model === M.CANOPY : model === M.SCRUB)) {
      groups.push(group);
      continue;
    }
    const out = values.slice();
    let end = 0;
    for (let i = 0; i < out.length; i += stride) {
      const u = out[i], v = -out[i + 2], h = out[i + 1], seed = out[i + 8];
      const col = Math.floor(u * side / size), row = Math.floor(v * side / size);
      const cover = mask[4 * (row * side + col) + 1];
      // Match the broad oak silhouette when the stem group hands off
      // to the coarser canopy clusters. Leave the pine clusters intact.
      if (model === M.CANOPY && cover === COVER.HUMID_FOREST && h > 420 &&
          out[i + 7] === 0 && seed < 0.26) {
        out[i + 4] *= 1.10;
        out[i + 5] *= 0.85;
        out[i + 6] *= 1.08;
      }
      if (geres && model === M.TALL_TREE && cover === COVER.HUMID_FOREST &&
          out[i + 7] === cover && h > 420 && seed < 0.26) {
        // Short broad crowns below the existing pine overstorey.
        out[i + 4] *= 1.17;
        out[i + 5] *= 0.79;
        out[i + 6] *= 1.12;
        oaks.push(...out.subarray(i, i + stride));
        continue;
      }
      const shore = estrela && h > 1350 && cover === COVER.SCRUB && shoreline(col, row);
      if (terrain && (shore || geres && model === M.BOULDER && h > 750 && cover === COVER.ROCK && seed < 0.48)) {
        if (!sample) {
          const tile = { ...data, terrain };
          sample = terrainSampler(tile);
          gridStep = size / (terrainGrid(tile).n - 1);
        }
        const span = shore ? 3.2 + seed * 3.8 : 3.4 + seed * 8;
        const height = span * (0.50 + seed * 0.17);
        const seat = graniteSeat(sample, gridStep, u, v, span, span * 0.83, height * 0.22);
        out[i + 1] = seat.h;
        out.set([span, height, span * 0.83, 0], i + 4);
        tilts.push(seat.east, seat.north);
        rocks.push(...out.subarray(i, i + stride));
        continue;
      }
      if (!geres && cover === COVER.SCRUB && out[i + 7] !== 3 &&
          (estrela ? h > 1500 : h > 780)) {
        const patch = Math.sin((originX + u) / 17) + Math.cos((originY + v) / 23);
        const width = 2.3 + 1.55 * seed + 0.36 * patch;
        out[i + 1] -= 0.07;
        out.set([width, width * (estrela ? 0.26 : 0.36), width * 0.79,
          estrela ? 8 : patch + seed > 0.55 ? 9 : 10], i + 4);
      }
      if (end !== i) out.copyWithin(end, i, i + stride);
      end += stride;
    }
    if (end) groups.push({ ...group, values: out.subarray(0, end) });
  }
  if (rocks.length) groups.push({ model: M.GRANITE_BOULDER, values: Float32Array.from(rocks), tilts: Float32Array.from(tilts) });
  if (oaks.length) groups.push({ model: M.OAK, values: Float32Array.from(oaks) });
  return { ...data, groups };
}
