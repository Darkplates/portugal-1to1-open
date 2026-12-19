import { LC, PT, RF, ROAD } from '../../shared/enums.js';
import { hasSidewalk, roadWidth } from './styles.js';
import { rasterRings } from './urban-cover.js';
import { SIDEWALK_WIDTH } from './water-footprint.js';

const WALL_REACH = 34;
const STREET_REACH = 22;
const detailedTiles = new WeakSet();

export function enableUrbanCourtDetail(tile, quality) {
  if (quality === 'high' || quality === 'ultra') detailedTiles.add(tile);
  else detailedTiles.delete(tile);
}

function courtSeed(id, ring, tile, hole) {
  if (Number.isSafeInteger(id) && id !== 0 && !hole) {
    const hash = Math.imul(id | 0, 0x9e3779b1);
    return 1 + ((hash ^ (hash >>> 16)) >>> 0) % 255;
  }
  let x = Infinity, y = Infinity;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    if (ring[i] > x || (ring[i] === x && ring[i + 1] >= y)) continue;
    x = ring[i];
    y = ring[i + 1];
  }
  const hash = Math.imul((id ?? 0) | 0, 0x9e3779b1) ^
    Math.imul(Math.round(tile.originX + x), 0x85ebca6b) ^ Math.imul(Math.round(tile.originY + y), 0xc2b2ae35);
  return 1 + ((hash ^ (hash >>> 16)) >>> 0) % 255;
}

const courtOwner = (detail, k) => detail.holes[k] || detail.seeds[k] || 1;

function grainContinuity(detail, seed, k, i, j, n) {
  for (let reach = 1; reach <= 2; reach++) {
    if (i < reach || j < reach || i + reach >= n || j + reach >= n ||
        courtOwner(detail, k - reach) !== seed || courtOwner(detail, k + reach) !== seed ||
        courtOwner(detail, k - reach * n) !== seed || courtOwner(detail, k + reach * n) !== seed)
      return reach === 1 ? 0 : 0.55;
  }
  return 1;
}

function rasterDistance(grid, n, step, pts, closed, reach, halfWidth = 0, wallDetail) {
  const radius = reach + halfWidth;
  const size = n * step;
  let outward = 0;
  if (wallDetail) {
    for (let b = 0, a = pts.length - 2; b < pts.length; a = b, b += 2)
      outward += pts[a] * pts[b + 1] - pts[b] * pts[a + 1];
    outward = (outward > 0) === wallDetail.hole ? -1 : 1;
  }
  for (let b = 0, a = pts.length - 2; b < pts.length; a = b, b += 2) {
    if (!closed && b === 0) continue;
    const ax = pts[a], ay = pts[a + 1], bx = pts[b], by = pts[b + 1];
    const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
    if (!(length2 > 0) || !Number.isFinite(length2)) continue;
    // A cross-tile road is clipped at the border, not a cul-de-sac.
    // Continue its last tangent for the width of the inferred road verge.
    const extension = 8 / Math.sqrt(length2);
    const north = wallDetail ? Math.max(0, -outward * dx / Math.sqrt(length2)) : 0;
    const lo = !closed && a === 0 && Math.min(ax, ay, size - ax, size - ay) <= 0.02 ? -extension : 0;
    const hi = !closed && b === pts.length - 2 && Math.min(bx, by, size - bx, size - by) <= 0.02 ? 1 + extension : 1;
    const x0 = Math.max(0, Math.ceil((Math.min(ax + lo * dx, ax + hi * dx) - radius) / step - 0.5));
    const y0 = Math.max(0, Math.ceil((Math.min(ay + lo * dy, ay + hi * dy) - radius) / step - 0.5));
    const x1 = Math.min(n, Math.floor((Math.max(ax + lo * dx, ax + hi * dx) + radius) / step + 0.5));
    const y1 = Math.min(n, Math.floor((Math.max(ay + lo * dy, ay + hi * dy) + radius) / step + 0.5));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const x = (i + 0.5) * step - ax, y = (j + 0.5) * step - ay;
      const t = Math.max(lo, Math.min(hi, (x * dx + y * dy) / length2));
      const k = j * n + i;
      const d2 = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (d2 >= (grid[k] + halfWidth) ** 2) continue;
      grid[k] = Math.max(0, Math.sqrt(d2) - halfWidth);
      if (wallDetail) {
        wallDetail.seeds[k] = wallDetail.seed;
        const distance = grid[k];
        wallDetail.shade[k] = Math.round(255 * north * Math.max(0, 1 - distance / 9));
      }
    }
  }
}

function courtyardLinks(ring, mask, n, step, tracks) {
  const walls = [];
  for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
    const dx = ring[b] - ring[a], dy = ring[b + 1] - ring[a + 1];
    if (Math.hypot(dx, dy) < 12) continue;
    walls.push([(ring[a] + ring[b]) / 2, (ring[a + 1] + ring[b + 1]) / 2]);
  }
  if (walls.length < 2) return;
  for (let i = 0; i < walls.length; i++) {
    const [x, y] = walls[i];
    for (let j = i + 1; j < walls.length; j++) {
      const [endX, endY] = walls[j], dx = endX - x, dy = endY - y;
      const length = Math.hypot(dx, dy);
      if (length < 15 || length > 85) continue;
      const samples = Math.ceil(length / step);
      let open = true;
      for (let probe = 2; probe < samples - 1; probe++) {
        const col = Math.floor((x + dx * probe / samples) / step);
        const row = Math.floor((y + dy * probe / samples) / step);
        if (col < 0 || col >= n || row < 0 || row >= n || mask[row * n + col]) { open = false; break; }
      }
      if (!open) continue;
      rasterDistance(tracks, n, step, [x, y, endX, endY], false, 2.6);
      return;
    }
  }
}

function buildingAccess(ring, footprints, blocked, street, n, step, tracks) {
  let best;
  for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
    const dx = ring[b] - ring[a], dy = ring[b + 1] - ring[a + 1];
    const length = Math.hypot(dx, dy);
    if (length < 7) continue;
    const x = (ring[a] + ring[b]) / 2, y = (ring[a + 1] + ring[b + 1]) / 2;
    for (const sign of [-1, 1]) for (const skew of [0, -0.75, 0.75]) {
      const directionScale = Math.hypot(1, skew) * length;
      const nx = (sign * dy + skew * dx) / directionScale;
      const ny = (-sign * dx + skew * dy) / directionScale;
      for (let d = step; d <= 26 && d < (best?.length ?? Infinity); d += step) {
        const col = Math.floor((x + nx * d) / step), row = Math.floor((y + ny * d) / step);
        if (col < 0 || col >= n || row < 0 || row >= n) break;
        const k = row * n + col;
        if (footprints[k] || blocked[k]) break;
        if (street[k] > 4 && tracks[k] > 1.4) continue;
        if (d >= 8) best = { length: d, path: [x, y, x + nx * d, y + ny * d] };
        break;
      }
    }
  }
  if (best) rasterDistance(tracks, n, step, best.path, false, 2.6);
}

// RGB in a separate row block of the existing colour atlas.
// R is eligibility; lower weights mark foot wear and higher ones tree cover.
// G and B store weighted *linear* distances in metres,
// encoded as sRGB for the colour atlas. Filtered distances retain metre units.
export function urbanOpenField(tile, cover, n, isUrban, step, encode) {
  const detailed = detailedTiles.delete(tile) && n === 256;
  const { n: coverSide, cls } = cover;
  const eligibility = new Uint8Array(cls.length);
  const scale = coverSide / n;
  let hasEligible = false;
  for (let j = 0; j < coverSide; j++) for (let i = 0; i < coverSide; i++) {
    const k = j * coverSide + i, lc = cls[k];
    if ((lc !== LC.RESIDENTIAL && lc !== LC.BUILTUP) || !isUrban(i, j, lc)) continue;
    eligibility[k] = 1;
    hasEligible = true;
  }
  if (!hasEligible) return;
  const wall = new Float32Array(n * n).fill(WALL_REACH);
  const street = new Float32Array(n * n).fill(STREET_REACH);
  const tracks = new Float32Array(n * n).fill(2.6);
  const detail = detailed
    ? { seeds: new Uint8Array(n * n), holes: new Uint8Array(n * n), shade: new Uint8Array(n * n) }
    : undefined;
  const footprints = new Uint8Array(n * n);
  const blocked = new Uint8Array(n * n);
  for (const { ring, holes } of tile.buildings) {
    if (ring?.length >= 6) rasterRings([ring, ...(holes ?? [])], footprints, n, step, 1);
  }
  for (const area of tile.areas ?? []) rasterRings(area.rings, blocked, n, step, 1);
  for (const { id, ring, holes } of tile.buildings) {
    if (ring?.length >= 6) {
      const owner = detail && { ...detail, seed: courtSeed(id, ring, tile, false), hole: false };
      rasterDistance(wall, n, step, ring, true, WALL_REACH, 0, owner);
      if (!holes?.length) courtyardLinks(ring, footprints, n, step, tracks);
    }
    for (const hole of holes ?? []) {
      const owner = detail && { ...detail, seed: courtSeed(id, hole, tile, true), hole: true };
      if (owner) rasterRings([hole], detail.holes, n, step, owner.seed);
      rasterDistance(wall, n, step, hole, true, WALL_REACH, 0, owner);
      courtyardLinks(hole, footprints, n, step, tracks);
    }
  }
  for (const road of tile.roads ?? []) {
    if (road.layer || road.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE) || !road.pts?.length) continue;
    if (road.cls === ROAD.FOOTWAY || road.cls === ROAD.PATH) {
      rasterDistance(tracks, n, step, road.pts, false, 2.6, roadWidth(road, 'road') / 2);
      continue;
    }
    if (road.cls < ROAD.PRIMARY || road.cls > ROAD.SERVICE) continue;
    const half = roadWidth(road, 'road') / 2 + (hasSidewalk(road, 1) || hasSidewalk(road, -1) ? SIDEWALK_WIDTH : 0);
    rasterDistance(street, n, step, road.pts, false, STREET_REACH, half);
  }
  for (const { ring, holes } of tile.buildings) {
    if (ring?.length >= 6 && !holes?.length) buildingAccess(ring, footprints, blocked, street, n, step, tracks);
  }
  const treeCover = new Uint8Array(n * n);
  const reach = 6;
  for (const point of tile.points ?? []) {
    if (point.kind !== PT.TREE) continue;
    const x0 = Math.max(0, Math.ceil((point.x - reach) / step - 0.5));
    const x1 = Math.min(n, Math.floor((point.x + reach) / step + 0.5));
    const y0 = Math.max(0, Math.ceil((point.y - reach) / step - 0.5));
    const y1 = Math.min(n, Math.floor((point.y + reach) / step + 0.5));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
      const cover = Math.round(255 * (1 - Math.hypot((i + 0.5) * step - point.x,
        (j + 0.5) * step - point.y) / reach));
      const k = j * n + i;
      if (cover > treeCover[k]) treeCover[k] = cover;
    }
  }
  let pixels, tone;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, source = Math.floor((j + .5) * scale) * coverSide + Math.floor((i + .5) * scale);
    if (!eligibility[source] || blocked[k] ||
        (wall[k] >= WALL_REACH && street[k] >= STREET_REACH && tracks[k] >= 2.6)) continue;
    pixels ??= new Uint8ClampedArray(n * n * 4);
    const p = ((n - 1 - j) * n + i) * 4;
    const weight = 0.57 + 0.42 * treeCover[k] / 255 - 0.26 * (1 - tracks[k] / 2.6);
    pixels[p] = encode(weight);
    pixels[p + 1] = encode(weight * (2 + (footprints[k] ? -Math.min(wall[k], 2) : wall[k])) / (WALL_REACH + 2));
    pixels[p + 2] = encode(weight * street[k] / STREET_REACH);
    if (detail) {
      tone ??= new Uint8ClampedArray(n * n * 4);
      const seed = courtOwner(detail, k);
      tone[p] = encode(seed / 255);
      tone[p + 1] = encode(detail.shade[k] / 255);
      tone[p + 2] = encode(grainContinuity(detail, seed, k, i, j, n));
      tone[p + 3] = 255;
    }
  }
  if (!pixels) return;
  for (let p = 3; p < pixels.length; p += 4) pixels[p] = 255;
  return { side: n, pixels, tone };
}

export const URBAN_OPEN_GLSL = /* glsl */ `
vec3 groundUrbanCourt(vec3 field, vec3 paving, vec2 p, float grain, float detail,
    float season, float boundary, float footprint, vec2 localMetres, vec2 dx, vec2 dy, float distance2, vec3 tone) {
  float facade = 36.0 * field.g / field.r - 2.0;
  float street = 22.0 * field.b / field.r;
  float parcel = groundNoise(p / 10.0, 443.0);
  float clump = groundNoise(p / 2.1, 521.0);
  float aggregate = (groundNoise(p * 4.5, 877.0) - 0.5) * (1.0 - smoothstep(0.35, 1.0, 4.5 * footprint));
  float dry = 0.25 + 0.52 * smoothstep(0.35, 0.59, season);
  float worn = smoothstep(0.30, 0.72, 0.71 * parcel + 0.29 * clump);
  float aa = clamp(footprint, 0.05, 0.55);
  float path = 1.0 - smoothstep(2.45 - aa, 2.45 + aa, facade);
  float roadEdge = street - (4.4 + 1.25 * smoothstep(0.36, 0.64, parcel));
  float parking = 1.0 - smoothstep(-aa, aa, roadEdge);
  float lip = max(1.0 - smoothstep(aa, 0.21 + aa, abs(facade - 2.51)),
    1.0 - smoothstep(aa, 0.18 + aa, abs(roadEdge)));
  float shadow = max(1.0 - smoothstep(aa, 0.18 + aa, abs(facade - 2.83)),
    1.0 - smoothstep(aa, 0.17 + aa, abs(roadEdge - 0.30)));
  vec3 soil = mix(vec3(0.152, 0.115, 0.074), vec3(0.216, 0.170, 0.108), dry);
  float local = smoothstep(0.0, 3.2 + 3.6 * parcel, boundary);
  float shade = mix(0.76, 1.06, smoothstep(2.5, 6.0, facade));
  float canopy = local * smoothstep(0.58, 0.94, field.r);
  shade *= 1.0 - 0.52 * canopy;
  soil *= mix(1.0, shade, local) * (0.78 + 0.38 * clump);
  vec3 tuft = mix(vec3(0.147, 0.198, 0.072), vec3(0.260, 0.222, 0.096), dry);
  float trampled = local * (1.0 - smoothstep(0.34, 0.55, field.r + (clump - 0.5) * 0.09));
  float bare = smoothstep(0.38, 0.58, clump * 0.45 + parcel * 0.55);
  float cover = smoothstep(0.12, 0.74, worn) * (0.66 + 0.32 * clump) *
    (1.0 - max(trampled * 0.94, canopy * 0.80));
  vec3 asphalt = mix(vec3(0.084, 0.087, 0.089), vec3(0.172, 0.166, 0.154), worn);
  vec3 concrete = mix(vec3(0.52, 0.48, 0.40), max(paving, vec3(0.39)), 0.28);
  concrete *= 0.94 + grain * 0.12;
  float near = (1.0 - smoothstep(81.0, 1764.0, distance2)) * (1.0 - smoothstep(0.12, 0.35, footprint));
  if (lsDetailEnabled > 0.5 && near > 0.0) {
    const float scale = 1.0 / 4.75;
    vec3 chips = textureGrad(lsDetailMap, localMetres * scale + lsDetailPhase.xy, dx * scale, dy * scale).rgb - 0.5;
    tuft *= 1.0 + near * (2.1 * chips.r + 0.32 * chips.g);
    soil *= 1.0 + near * (1.30 * chips.g + 0.52 * chips.b);
    asphalt *= 1.0 + near * (1.25 * chips.b + 0.70 * chips.g);
    float crack = abs(groundNoise(p * 0.83, 643.0) - 0.54);
    concrete *= 1.0 + near * (0.85 * chips.b -
      0.34 * (1.0 - smoothstep(0.008, 0.049, crack)) * smoothstep(0.48, 0.73, clump));
  }
  vec3 ground = mix(soil * (0.88 + 0.25 * bare), tuft, cover);
  if (tone.x > 0.0) {
    float afar = smoothstep(1600.0, 3600.0, distance2);
    if (afar > 0.0) {
      vec2 seed = vec2(tone.x, fract(tone.x * 17.73)) * 129.0;
      float zones = groundNoise(p / 24.0 + seed, 443.0) - 0.5;
      float specks = groundNoise(p / 2.8 - seed.yx, 521.0) - 0.5;
      vec3 lawn = mix(vec3(0.135, 0.169, 0.069), vec3(0.211, 0.176, 0.088), dry);
      ground = mix(ground, lawn * (1.0 + tone.z * (0.43 * zones + 0.29 * specks)), afar * (1.0 - canopy));
    }
    ground *= mix(vec3(1.0), vec3(0.90, 1.10, 0.93), tone.y * (1.0 - trampled) * local);
  }
  ground = mix(ground, soil * (0.62 + 0.25 * clump), trampled * (1.0 - 0.30 * bare));
  float scuff = smoothstep(2.42, 2.71, facade) * (1.0 - smoothstep(2.80, 3.2 + 0.63 * clump, facade));
  ground = mix(ground, soil * (0.74 + 0.29 * clump), scuff * local * bare);
  ground = mix(ground, asphalt, parking * local);
  ground = mix(ground, concrete, path * local);
  ground = mix(ground, ground * 0.53, shadow * local);
  ground = mix(ground, vec3(0.47, 0.43, 0.36) * (0.90 + 0.16 * detail), lip * local);
  return ground * (1.0 + aggregate * mix(0.39, 0.19, max(path, parking) * local));
}
`;
