import { coastalAppearance } from '../landmarks/sul/coastal-finish.js';
import { MARINHA_BEACHES, MARINHA_CLIFFS, MARINHA_COAST, MARINHA_STACKS } from './marinha-survey.js';
import { loftSeaStack, triangleNormal, unitNormal } from './rock-geometry.js';

export const BEACH_HEIGHT = 0.62;
export const MARINHA_FACE_GRADE = 0.7;
const ROCK_REACH = 44;
const CLIFF_REACH = 18;

function bounds(points) {
  const east = points.map(p => p[0]), north = points.map(p => p[1]);
  return [Math.min(...east), Math.min(...north), Math.max(...east), Math.max(...north)];
}

function segments(points, closed = false) {
  const edges = [];
  for (let i = 0; i < points.length - Number(!closed); i++) {
    const [x, y] = points[i], [u, v] = points[(i + 1) % points.length];
    const dx = u - x, dy = v - y, length2 = dx * dx + dy * dy;
    if (length2) edges.push({ x, y, dx, dy, length2 });
  }
  return edges;
}

const coast = segments(MARINHA_COAST);
const cliffs = MARINHA_CLIFFS.flatMap(line => segments(line));
export const beachShape = rings => ({
  bounds: bounds(rings[0]), edges: rings.flatMap(ring => segments(ring, true)),
});
const beaches = MARINHA_BEACHES.map(([, rings]) => beachShape(rings));
const stacks = MARINHA_STACKS.map(([, height, points]) => {
  const [west, south, east, north] = bounds(points);
  return { height, points, e: (west + east) / 2, n: (south + north) / 2 };
});

const reachesTile = ([west, south, east, north], { originX, originY, size }, reach) =>
  originX <= east + reach && originX + size >= west - reach &&
  originY <= north + reach && originY + size >= south - reach;
const extent = bounds([...MARINHA_COAST, ...MARINHA_CLIFFS.flat(),
  ...MARINHA_BEACHES.flatMap(([, rings]) => rings[0]), ...MARINHA_STACKS.flatMap(([, , ring]) => ring)]);

export function hasMarinhaSurvey(tile) {
  return tile.zone === 0 && tile.level === 0 && reachesTile(extent, tile, ROCK_REACH);
}

function distanceSquared({ x, y, dx, dy, length2 }, e, n) {
  const u = e - x, v = n - y;
  const t = Math.max(0, Math.min(1, (u * dx + v * dy) / length2));
  return (u - t * dx) ** 2 + (v - t * dy) ** 2;
}

function inRange(edge, e, n, reach) {
  const { x, y, dx, dy } = edge;
  return e >= Math.min(x, x + dx) - reach && e <= Math.max(x, x + dx) + reach &&
    n >= Math.min(y, y + dy) - reach && n <= Math.max(y, y + dy) + reach;
}

export function beachSurface(tile, shapes) {
  const nearbyBeaches = shapes.filter(beach => reachesTile(beach.bounds, tile, ROCK_REACH));
  return (e, n, padding = 0) => {
    for (const { bounds: [west, south, east, north], edges } of nearbyBeaches) {
      if (e < west - padding || e > east + padding || n < south - padding || n > north + padding) continue;
      let inside = false;
      for (const edge of edges) {
        const { x, y, dx, dy } = edge;
        if ((y > n) !== (y + dy > n) && e < x + (n - y) * dx / dy) inside = !inside;
        if (inRange(edge, e, n, padding) && distanceSquared(edge, e, n) <= padding * padding) return true;
      }
      if (inside) return true;
    }
    return false;
  };
}

export function marinhaSurface(tile) {
  if (!hasMarinhaSurvey(tile)) return undefined;
  const nearbyCoast = coast.filter(({ x, y, dx, dy }) => reachesTile(bounds([[x, y], [x + dx, y + dy]]), tile, ROCK_REACH));
  const nearbyCliffs = cliffs.filter(({ x, y, dx, dy }) => reachesTile(bounds([[x, y], [x + dx, y + dy]]), tile, CLIFF_REACH));
  const { originX, originY, size } = tile;

  return {
    beachAt: beachSurface(tile, beaches),
    rockAt(e, n) {
      return nearbyCoast.some(edge => inRange(edge, e, n, ROCK_REACH) && distanceSquared(edge, e, n) <= ROCK_REACH ** 2) ||
        nearbyCliffs.some(edge => inRange(edge, e, n, CLIFF_REACH) && distanceSquared(edge, e, n) <= CLIFF_REACH ** 2);
    },
    stacks: stacks.filter(({ e, n }) => e >= originX && e < originX + size && n >= originY && n < originY + size),
  };
}

/** Level the existing clipped sand mesh over the same ground cut. No extra draw. */
export function buildBeachPatch(mesh, tile, surface = marinhaSurface(tile)) {
  if (!surface) return undefined;
  let positions;
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const x = mesh.positions[i], z = mesh.positions[i + 2];
    // The centimetre tile encoding can displace an edge relative to the survey.
    if (!surface.beachAt(tile.originX + x, tile.originY - z, 0.06)) continue;
    positions ??= mesh.positions.slice();
    positions[i + 1] = BEACH_HEIGHT;
  }
  return positions;
}

/** Append a bedded, tapering sea stack with a submerged skirt. */
export function addSeaStack(stack, tile, quality, face, uv, colors, appearance = coastalAppearance, normals) {
  const mesh = loftSeaStack(stack, tile, quality);
  if (!mesh) return;
  const { indices, positions, normals: smooth } = mesh;
  for (let j = 0; j < indices.length; j += 3) {
    const a = indices[j] * 3, b = indices[j + 1] * 3, c = indices[j + 2] * 3;
    const facet = normals && unitNormal(...triangleNormal(positions, a, positions, b, positions, c));
    for (const i of [a, b, c]) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      face.push(x, y, z);
      appearance(tile.originX + x, y, z - tile.originY, uv, colors);
      const wet = y < -1 ? 1 : .68 + .32 * Math.min(1, Math.max(0, (y - .25) / 1.45));
      for (let k = colors.length - 3; k < colors.length; k++) colors[k] *= wet;
      if (normals) normals.push(...unitNormal(facet[0] + .23 * smooth[i],
        facet[1] + .23 * smooth[i + 1], facet[2] + .23 * smooth[i + 2]));
    }
  }
}
