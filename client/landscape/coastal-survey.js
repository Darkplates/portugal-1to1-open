import * as regional from '../../shared/regional-data.js';
import { cliffAppearance } from './cliff-lithology.js';
import { visitCoastalProfiles } from './coastal-profiles.js';
import { addSeaStack, beachShape, beachSurface } from './marinha.js';
import { triangleNormal, unitNormal } from './rock-geometry.js';

export const COASTAL_DATASET = 'coastal-survey';
const decoded = new WeakMap();
const noBeach = () => false;

export function decodeCoastalShard(data) {
  if (decoded.has(data)) return decoded.get(data);
  const profiles = [];
  if (!Array.isArray(data.profiles) || data.profiles.length !== 7) throw new TypeError('Invalid coastal profile columns');
  visitCoastalProfiles(data.profiles, (px, py, ux, uy, crest, toe, flags) => {
    const x = px / 8, y = py / 8, dx = ux / 8, dy = uy / 8, a = crest / 10, toeA = toe / 10;
    const span = Math.hypot(dx, dy);
    if (span < 0.05) return;
    profiles.push({ id: 'coastal', rock: flags & 7, x, y, ux: dx / span, uy: dy / span,
      span, a, b: a, toeA, toeB: toeA, shelf: Boolean(flags & 8) });
  });
  const sand = data.beaches.map(beachShape);
  const formations = data.formations.map(([id, e, n, width, height, bearing, rock, arch, ring]) =>
    ({ id, e, n, width, height, angle: bearing / 1000, rock, arch: Boolean(arch), ring }));
  const shard = { profiles, sand, formations };
  decoded.set(data, shard);
  return shard;
}

function coastalBounds({ originX, originY, size }) {
  if (![originX, originY, size].every(Number.isFinite) || !(size > 0)) return undefined;
  return { minX: originX, minY: originY, maxX: originX + size, maxY: originY + size };
}

export function prepareCoastalSurvey(tile, signal, loader = regional) {
  signal?.throwIfAborted();
  const bbox = coastalBounds(tile);
  return bbox && !tile.sea && tile.level <= 1 ? loader.prepare(COASTAL_DATASET, tile.zone, bbox, signal) : false;
}

/** Undefined means the complete survey is unavailable; an empty array is known empty coverage. */
export function coastalShards(tile, loader = regional) {
  const { zone } = tile, bbox = coastalBounds(tile);
  if (!bbox || tile.sea || tile.level > 1 || !Number.isInteger(zone) || zone < 0 || zone > 4) return undefined;
  if (!loader.isPrepared(COASTAL_DATASET, zone, bbox) && !loader.prepareSync?.(COASTAL_DATASET, zone, bbox)) return undefined;
  try {
    return loader.cells(COASTAL_DATASET, zone, bbox).map(({ data }) => decodeCoastalShard(data));
  } catch {
    return undefined;
  }
}

export function coastalFeatures(tile, shards = coastalShards(tile)) {
  const { originX, originY, size } = tile;
  const sand = shards?.flatMap(shard => shard.sand);
  return {
    beachAt: sand?.length ? beachSurface(tile, sand) : noBeach,
    formations: shards?.flatMap(shard => shard.formations.filter(({ e, n }) =>
      e >= originX && e < originX + size && n >= originY && n < originY + size)) ?? [],
  };
}

/** Place a tagged isolated formation at its OSM anchor. Its section is inferred. */
export function addCoastalFormation(feature, tile, quality, batch) {
  const { e, n, height, width, angle, rock, arch } = feature;
  const appearance = (x, y, z, uv, rgb) => cliffAppearance(rock, x, y, z, uv, rgb);
  const u = Math.cos(angle), v = Math.sin(angle);
  const point = (along, cross) => [e + along * u - cross * v, n + along * v + cross * u];
  if (!arch) {
    const points = feature.ring ?? Array.from({ length: 7 }, (_, i) => {
      const bearing = i * 2 * Math.PI / 7;
      const radius = (0.46 + 0.09 * Math.sin(i * 3.9 + e)) * width;
      return point(Math.cos(bearing) * radius, Math.sin(bearing) * radius * 0.72);
    });
    addSeaStack({ e, n, height, points }, tile, quality, batch.positions, batch.uv, batch.colors, appearance, batch.normals);
    return;
  }
  // An open arch section. The bottom contour forms two separate feet and
  // the top of the opening is below the rock cap.
  const outer = [[-0.64, -0.15], [-0.57, 0.62], [-0.36, 0.93], [0.11, 1],
    [0.49, 0.86], [0.60, 0.54], [0.65, -0.15]];
  const inner = [[-0.28, -0.15], [-0.28, 0.32], [-0.21, 0.59], [0.01, 0.71],
    [0.21, 0.56], [0.30, 0.29], [0.32, -0.15]];
  const section = (profile, depth) => profile.map(([along, rise], i) => {
    // Preserve the two submerged feet. Recess the intrados into each
    // weathered lip and offset the joint planes across the thickness.
    const wall = profile === inner;
    const joint = rise < 0 ? 0 : Math.sin(i * 3.83 + depth * 6 + e * .2);
    const inset = wall && rise > 0 ? .065 : 0;
    const [x, y] = point((along + .034 * joint) * width, width *
      (depth - Math.sign(depth) * inset + .034 * Math.sin(2.4 * i + e) + .035 * joint));
    return [x - tile.originX, Math.max(-1.6, rise * height), tile.originY - y];
  });
  const frontOuter = section(outer, -0.19), backOuter = section(outer, 0.21);
  const frontInner = section(inner, -0.19), backInner = section(inner, 0.21);
  let occlusion = 1;
  const triangle = (a, b, c) => {
    const normal = unitNormal(...triangleNormal(a, 0, b, 0, c, 0));
    for (const [x, y, z] of [a, b, c]) {
      batch.positions.push(x, y, z);
      appearance(tile.originX + Math.fround(x), y, Math.fround(z) - tile.originY, batch.uv, batch.colors);
      for (let k = batch.colors.length - 3; k < batch.colors.length; k++) batch.colors[k] *= occlusion;
      batch.normals?.push(...normal);
    }
  };
  const quad = (a, b, c, d) => {
    triangle(a, b, c);
    triangle(a, c, d);
  };
  for (let i = 1; i < outer.length; i++) {
    quad(frontOuter[i - 1], frontInner[i - 1], frontInner[i], frontOuter[i]);
    quad(backOuter[i], backInner[i], backInner[i - 1], backOuter[i - 1]);
    quad(frontOuter[i], backOuter[i], backOuter[i - 1], frontOuter[i - 1]);
    occlusion = i === 3 || i === 4 ? .38 : .61;
    quad(frontInner[i - 1], backInner[i - 1], backInner[i], frontInner[i]);
    occlusion = 1;
  }
}
