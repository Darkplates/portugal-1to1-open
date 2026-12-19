import { AREA, LC } from '../../shared/enums.js';
import { AREA_STYLE } from '../ground/styles.js';
import { rasterRings } from '../ground/urban-cover.js';
import { COVER } from './biomes.js';

export const COVER_DETAIL = Object.freeze({ LAWN: 1, SOIL: 2 });
const planted = new Set([AREA.GRASS, AREA.GARDEN, AREA.PARK]);
const protectedPaint = 3;
const candidate = lc => lc === LC.PARK || lc === LC.BUILTUP || lc === LC.RESIDENTIAL;

// For neutral cells the phase byte is unused by cover shading. Mark the
// bitmap's exposed ground there without changing its cover class or colour.
export function writeNeutralCoverDetail(tile, mask, side) {
  let first = 0;
  while (first < mask.length && (mask[first + 1] !== COVER.NONE || !candidate(mask[first]))) first += 4;
  if (first === mask.length) return false;
  const areas = (tile.areas ?? []).filter(({ cls }) => AREA_STYLE[cls])
    .sort((a, b) => AREA_STYLE[a.cls][2] - AREA_STYLE[b.cls][2]);
  const painted = areas.length ? new Uint8Array(side * side) : null;
  for (const { cls, rings } of areas) {
    const finish = planted.has(cls) ? COVER_DETAIL.LAWN : cls === AREA.CONSTRUCTION ? COVER_DETAIL.SOIL : protectedPaint;
    rasterRings(rings, painted, side, tile.size / side, finish);
  }
  let hasDetail = false;
  for (let offset = first; offset < mask.length; offset += 4) {
    if (mask[offset + 1] !== COVER.NONE) continue;
    const lc = mask[offset];
    if (!candidate(lc)) continue;
    const finish = painted?.[offset / 4] || (lc === LC.PARK ? COVER_DETAIL.LAWN : COVER_DETAIL.SOIL);
    if (finish === protectedPaint) continue;
    mask[offset + 3] = finish;
    hasDetail = true;
  }
  return hasDetail;
}

const EDGES = [0, 1, 2, 3];
const coverSide = data => data.nativeCover?.side ?? data.side;

export function coverCell(data, x, y, target, offset) {
  const { side, mask, nativeCover } = data;
  const grid = coverSide(data);
  const src = 4 * (Math.floor(y * side / grid) * side + Math.floor(x * side / grid));
  target.set(mask.subarray(src, src + 4), offset);
  if (!nativeCover) return;
  const lc = nativeCover.pixels[y * grid + x];
  if (lc !== mask[src]) {
    target[offset] = lc;
    target[offset + 1] = nativeCover.kinds[lc] ?? 0;
    target[offset + 3] = 0;
  }
}

export function writeNativeCover(target, data) {
  const { side, mask, nativeCover: { side: grid, pixels, kinds } } = data;
  const columns = Int32Array.from({ length: grid }, (_, x) => 4 * Math.floor(x * side / grid));
  let cell = 0;
  for (let y = 0; y < grid; y++) {
    const row = 4 * side * Math.floor(y * side / grid);
    for (let x = 0; x < grid; x++, cell++) {
      const source = row + columns[x];
      const offset = 4 * cell;
      const lc = pixels[cell];
      const sameClass = lc === mask[source];
      target[offset] = lc;
      target[offset + 1] = sameClass ? mask[source + 1] : kinds[lc] ?? 0;
      target[offset + 2] = mask[source + 2];
      target[offset + 3] = sameClass ? mask[source + 3] : 0;
    }
  }
}

/** Find the canonical mask for a shared edge. Fine tiles borrow the coarse
 * edge, while peers borrow from their west or south neighbour.
 */
export function coverEdgeDonor(tile, other, edge) {
  if (tile === other || tile.zone !== other.zone || other.level < 1 || other.level > 2 ||
      coverSide(other) !== coverSide(tile) || other.size < tile.size || other.size === tile.size && edge >= 2) return false;
  const vertical = edge % 2 === 0;
  const begin = vertical ? 'originY' : 'originX';
  const normal = vertical ? 'originX' : 'originY';
  if (tile[begin] < other[begin] || tile[begin] + tile.size > other[begin] + other.size) return false;
  return edge < 2 ? tile[normal] === other[normal] + other.size : tile[normal] + tile.size === other[normal];
}

export function writeCoverEdge(pixels, params, tile, donor, edge) {
  const side = coverSide(tile);
  const along = edge % 2 === 0 ? 'originY' : 'originX';
  const end = edge < 2 ? side - 1 : 0;
  for (let i = 0; i < side; i++) {
    const [x, y] = edge % 2 === 0 ? [end, i] : [i, end];
    coverCell(donor, x, y, pixels, 4 * (edge * side + i));
  }
  const resolution = side / donor.size;
  params.set([(tile[along] - donor[along]) * resolution, resolution, tile.size * 1.4 / side, 0], edge * 4);
}

export function createCoverEdges(terrain) {
  const entries = new Map(), dirty = new Set();
  function invalidate(data) {
    if (data.level < 1) return;
    for (const entry of entries.values()) {
      if (EDGES.some(edge => coverEdgeDonor(entry.data, data, edge))) dirty.add(entry);
    }
  }
  return {
    add(key, data, materials) {
      if (data?.level > 2 || !data?.mask?.length || !materials.length) return () => {};
      const entry = { data, materials, donors: [] };
      entries.set(key, entry);
      dirty.add(entry);
      invalidate(data);
      return () => {
        entries.delete(key);
        dirty.delete(entry);
        invalidate(data);
      };
    },
    update() {
      if (!dirty.size) return;
      const candidates = Array.from(entries.values());
      for (const entry of dirty) {
        const { data, materials } = entry;
        const donors = EDGES.map(edge => candidates.find(candidate => coverEdgeDonor(data, candidate.data, edge))?.data);
        if (donors.every((donor, i) => donor === entry.donors[i])) continue;
        entry.donors = donors;
        const params = new Float32Array(16);
        let pixels = null;
        if (donors.some(Boolean)) {
          const side = coverSide(data);
          pixels = new Uint8Array(4 * side * 4);
          donors.forEach((donor, edge) => {
            if (donor) writeCoverEdge(pixels, params, data, donor, edge);
          });
        }
        for (const material of materials) terrain.setCoverEdges(material, pixels, params);
      }
      dirty.clear();
    },
  };
}

// Class IDs and their row metadata are fetched together. Interpolate the
// shaded results, since interpolating IDs can turn forest into a crop.
// Linear atlas addresses use the square mask's power-of-two width.
export const COVER_FILTER_GLSL = /* glsl */ `
uniform float lsFilteredCover;
uniform float lsCoverEdgeRow;
uniform float lsNativeSide;
uniform float lsCoverRowShift;
uniform vec4 lsCoverEdge[4];

vec4 lsMaskRowTexel(int index, int row, int width) {
  return texelFetch(lsMask, ivec2(index & (width - 1), row + (index >> int(lsCoverRowShift))), 0);
}
int lsCoverIndex(ivec2 cell, int side) {
  cell = clamp(cell, ivec2(0), ivec2(side - 1));
  return cell.y * side + cell.x;
}
vec4 lsCoverTexel(ivec2 cell, int side) {
  int width = textureSize(lsMask, 0).x;
  int row = lsNativeSide > 0.0 ? width : 0;
  return lsMaskRowTexel(lsCoverIndex(cell, side), row, width);
}
vec2 lsCoverGrid(vec2 p, vec2 local, float cell, float footprint) {
  vec2 edge = min(local, lsTile.z - local);
  vec2 warp = vec2(lsNoise(p / (cell * 1.65)), lsNoise(p / (cell * 1.65) + 71.0)) - 0.5;
  float inside = smoothstep(0.0, cell, min(edge.x, edge.y));
  float visible = 1.0 - smoothstep(cell * 0.45, cell * 1.40, footprint);
  return local / cell - 0.5 + warp * (1.3 * inside * visible);
}

vec4 lsEdgePigment(vec4 data, vec3 base, float biome, float broad, vec4 maquis) {
  float kind = floor(data.g * 255.0 + 0.5);
  float wet = 1.0 - clamp(lsWet, 0.0, 1.0) * 0.16;
  if (lsClosedCanopy(kind)) {
    float open = kind == C_LAUREL ? data.a : 0.0;
    vec3 canopy = vec3(0.066, 0.111, 0.048) * (0.85 + 0.30 * broad);
    vec3 foliage = wet * mix(canopy, base, 0.38 + 0.36 * open);
    return vec4(kind == C_FOREST ? mix(foliage, maquis.rgb, maquis.a) : foliage, 1.0);
  }
  vec3 mineral = biome == B_AZORES || biome == B_MADEIRA ? vec3(0.135, 0.119, 0.108) : vec3(0.31, 0.28, 0.24);
  if (biome == B_COAST) mineral = lsCoastalRock;
  mineral *= 0.79 + 0.53 * broad;
  if (kind == C_GRASS || kind == C_SCRUB || kind == C_MONTADO || kind == C_HOLM_OAK) {
    float dry = lsDry(lsSeason) * (biome == B_AZORES || biome == B_MADEIRA || biome == B_MINHO ? 0.19 : 0.65);
    vec3 pasture = biome == B_AZORES ? vec3(0.14, 0.26, 0.063) : vec3(0.24, 0.31, 0.12);
    pasture = mix(mix(base, pasture, 0.38), vec3(0.49, 0.37, 0.15), dry);
    float exposed = smoothstep(0.075, 0.45, lsSlope);
    if (kind == C_SCRUB) exposed *= mix(0.48, 0.91, broad);
    vec3 vegetation = wet * mix(pasture, mineral, exposed);
    return vec4(kind == C_SCRUB ? mix(vegetation, maquis.rgb, maquis.a) : vegetation, 1.0);
  }
  if (kind == C_ROCK) return vec4(wet * mix(base, mineral, 0.84), 1.0);
  if (kind == C_QUARRY) return vec4(wet * lsQuarryPigment(broad), 1.0);
  if (kind == C_DUNE) return vec4(wet * mix(vec3(0.51, 0.39, 0.21), vec3(0.71, 0.58, 0.35), broad), 1.0);
  // Keep the existing crop finish where its row data is intact, and use
  // the Ground bitmap for water, paving and unclassified native cells.
  return vec4(base, kind == C_NONE ? 1.0 : 0.0);
}

void lsFilterTerrain(inout vec3 color, inout float bump, vec3 base, vec4 maquis) {
  int maskSide = textureSize(lsMask, 0).x;
  int side = lsNativeSide > 0.0 ? int(lsNativeSide) : maskSide;
  vec2 local = lsGround.xy;
  vec4 distances = vec4(local, lsTile.z - local);
  vec4 edgeWidths = vec4(lsCoverEdge[0].z, lsCoverEdge[1].z, lsCoverEdge[2].z, lsCoverEdge[3].z);
  vec2 p = lsTile.xy + local;
  float footprint = max(length(dFdx(p)), length(dFdy(p)));
  if (lsFilteredCover < 0.5 && !any(lessThan(max(distances, vec4(0.0)), edgeWidths))) return;
  float broad = lsNoise(p * 0.024);
  float seam = 0.0;
  float sum = 0.0;
  vec4 borrowed = vec4(0.0);
  vec2 grid = lsFilteredCover > 0.5 ? lsCoverGrid(p, local, lsTile.z / float(side), footprint) : vec2(0.0);
  vec2 t = smoothstep(vec2(0.0), vec2(1.0), fract(grid));
  ivec2 at = ivec2(floor(grid));
  vec4 taps[4] = vec4[4](vec4(0.0), vec4(0.0), vec4(0.0), vec4(0.0));
  vec4 firstPigment = vec4(0.0);
  float weight = 0.0, blend = 0.0;
  int lo = 0;
  // Keep the donor and local stencil samples in their original order.
  // Both pass through the same pigment call so its branches are compiled once.
  int begin = lsCoverEdgeRow > 0.0 ? 0 : 8;
  int end = lsFilteredCover > 0.5 ? 12 : 8;
  int localRow = lsNativeSide > 0.0 ? maskSide : 0;
  for (int tap = begin; tap < end; ++tap) {
    bool donor = tap < 8;
    int halfTap = tap % 2;
    int index, row;
    if (donor) {
      int i = tap / 2;
      if (halfTap == 0) {
        vec4 edge = lsCoverEdge[i];
        if (edge.z <= 0.0 || distances[i] >= edge.z) {
          ++tap;
          continue;
        }
        float influence = 1.0 - smoothstep(0.0, edge.z, distances[i]);
        float distance = clamp(distances[i] / edge.z, 0.0, 1.0);
        weight = influence / max(distance * distance, 0.0001);
        seam = max(seam, influence);
        sum += weight;
        float along = i % 2 == 0 ? local.y : local.x;
        float u = edge.x + edge.y * along - 0.5;
        lo = int(floor(u));
        blend = smoothstep(0.0, 1.0, fract(u));
      }
      index = i * side + clamp(lo + halfTap, 0, side - 1);
      row = int(lsCoverEdgeRow);
    } else {
      index = lsCoverIndex(at + ivec2(halfTap, (tap - 8) / 2), side);
      row = localRow;
    }
    vec4 pigment = lsEdgePigment(lsMaskRowTexel(index, row, maskSide), base, lsTile.w, broad, maquis);
    if (!donor) taps[tap - 8] = pigment;
    else if (halfTap == 0) firstPigment = pigment;
    else borrowed += weight * mix(firstPigment, pigment, blend);
  }
  vec4 filtered = vec4(color, 0.0);
  if (lsFilteredCover > 0.5) filtered = mix(mix(taps[0], taps[1], t.x), mix(taps[2], taps[3], t.x), t.y);
  if (sum > 0.0) filtered = mix(filtered, borrowed / sum, seam);
  if (filtered.a <= 0.0) return;
  color = mix(color, filtered.rgb, filtered.a);
  bump *= 1.0 - filtered.a;
}
`;

