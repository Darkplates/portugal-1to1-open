import { montePoint, monteStair, runway, runwayPoint } from '../landmarks/ilhas/madeira-survey.js';
import { MONTE_STAIR_DEPTH, monteStairRows } from '../landmarks/ilhas/monte-stair.js';

function bounds(points) {
  return {
    west: Math.min(...points.map(p => p[0])), east: Math.max(...points.map(p => p[0])),
    south: Math.min(...points.map(p => p[1])), north: Math.max(...points.map(p => p[1])),
  };
}

const runwayBounds = bounds([[-2, -105], [-2, 160], [runway.length + 36, -105], [runway.length + 36, 160]]
  .map(([x, z]) => runwayPoint(x, z)));
const azimuth = runway.rotationDeg * Math.PI / 180;
const east = Math.cos(azimuth), north = -Math.sin(azimuth);
const [runwayE, runwayN] = runwayPoint(0, 0);

function intersects(tile, size, { west, east, south, north }) {
  return tile.originX <= east && tile.originX + size >= west &&
    tile.originY <= north && tile.originY + size >= south;
}

function ease(value) {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
}

/** Reconstruct the visible ground underneath the superstructure in the DEM. */
export function runwaySubgrade(tile, size, n, heights) {
  if (!intersects(tile, size, runwayBounds)) return heights;
  const step = size / (n - 1), e = tile.originX - runwayE, y = tile.originY - runwayN;
  const along0 = e * east + y * north, across0 = e * north - y * east;
  const alongStep = step * east, acrossStep = step * north;
  const firstJ = Math.max(0, Math.ceil((runwayBounds.south - tile.originY) / step));
  const lastJ = Math.min(n - 1, Math.floor((runwayBounds.north - tile.originY) / step));
  const firstI = Math.max(0, Math.ceil((runwayBounds.west - tile.originX) / step));
  const lastI = Math.min(n - 1, Math.floor((runwayBounds.east - tile.originX) / step));
  let lowered;
  for (let j = firstJ; j <= lastJ; j++) {
    let along = along0 + j * acrossStep + firstI * alongStep;
    let across = across0 - j * alongStep + firstI * acrossStep;
    for (let i = firstI; i <= lastI; i++, along += alongStep, across += acrossStep) {
      if (along <= 0 || along >= runway.length + 36 || across <= -105 || across >= 160) continue;
      // The coast under the seaward edge is a low beach. The slope rises
      // towards the hillside on the opposite side of the platform.
      const beach = 1.2 + 37 * Math.max(0, Math.min(1, (116 - across) / 187)) ** 1.30;
      const index = j * n + i, height = heights[index];
      if (!(height > beach)) continue;
      const weight = ease(along / 70) * ease((runway.length + 36 - along) / 58) *
        ease((across + 105) / 48) * ease((160 - across) / 25);
      lowered ??= heights.slice();
      lowered[index] = height + (beach - height) * weight;
    }
  }
  return lowered ?? heights;
}

/** Cap the cliff profiles that still refer to the uncorrected runway DSM. */
export function capRunwayShore(tile, positions, surface) {
  const e = tile.originX - runwayE, n = tile.originY - runwayN;
  const along0 = e * east + n * north, across0 = e * north - n * east;
  let adjusted;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = -positions[i + 2], h = positions[i + 1];
    if (h < 2) continue;
    const along = along0 + x * east + y * north;
    const across = across0 + x * north - y * east;
    if (along <= 30 || along >= runway.length + 20 || across <= 54 || across >= 160) continue;
    const cap = surface(x, y) + .06;
    if (!(h > cap)) continue;
    const weight = ease((along - 30) / 40) * ease((runway.length + 20 - along) / 48) *
      ease((across - 54) / 26) * ease((160 - across) / 14);
    adjusted ??= positions.slice();
    adjusted[i + 1] = h + (cap - h) * weight;
  }
  return adjusted ?? positions;
}

const stairCuts = (() => {
  const point = ([x, , z]) => montePoint(x, z);
  const rows = monteStairRows(0).reverse();
  const cuts = [];
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = rows[i - 1], [c, d] = rows[i];
    if (Math.abs(a[2] - c[2]) < 1e-5) continue;
    cuts.push({
      ring: [a, b, d, c].map(point),
      ceiling: monteStair.anchorM + a[1] - MONTE_STAIR_DEPTH - .015,
    });
  }
  return cuts;
})();

export function monteStairCuts(tile) {
  return stairCuts.map(({ ring, ceiling }) => ({
    ring: ring.map(([e, n]) => [e - tile.originX, n - tile.originY]), ceiling,
  }));
}
