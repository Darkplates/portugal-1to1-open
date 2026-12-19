import { LANDCOVER_N, TILE_SIZE } from '../../shared/enums.js';
import { DRY, FIELD, MAX_SHORE, MAX_SLOPE, SEA, SHELTERED, TIDAL } from './build.js';
import { quayOccupancy, QUAY_MASK_RANGE, sampleVectorShore, vectorOccupancy, vectorShore, VECTOR_FINE_CODES, VECTOR_FINE_RANGE, VECTOR_MASK_RANGE,
  VECTOR_RANGE } from './coast-vector.js';
import { SURF_REACH } from './waves.js';

const WIDTH = 32, LAYERS = 256, STRIDE = LANDCOVER_N ** 2 * 4;
const VECTOR_WIDTH = LANDCOVER_N + 2, VECTOR_STRIDE = VECTOR_WIDTH ** 2;
const edgeReach = 240;
export const COAST_SURFACE_STEP = 8;
const keyOf = (zone, level, x, y) => `${zone}/${level}/${x}/${y}`;
const lerp = (a, b, t) => a + (b - a) * t;

function shoreDistance(raster, bank) {
  if (bank === undefined) return raster;
  const distance = Math.abs(bank);
  const t = Math.min(1, Math.max(0, (distance - SURF_REACH) / (VECTOR_RANGE - SURF_REACH)));
  return Math.sign(bank) * lerp(distance, Math.max(distance, Math.abs(raster)), t * t * (3 - 2 * t));
}

export function createCoastAtlas(THREE) {
  const mapBytes = new Uint8Array(WIDTH ** 2 * 4 * 4);
  const image = new Uint8Array(LAYERS * STRIDE);
  const map = new THREE.DataTexture(mapBytes, WIDTH, WIDTH * 4);
  const pages = new THREE.DataArrayTexture(image, LANDCOVER_N, LANDCOVER_N, LAYERS);
  const vectorImage = new Uint8Array(VECTOR_STRIDE * LAYERS);
  const shorePages = new THREE.DataArrayTexture(vectorImage, VECTOR_WIDTH, VECTOR_WIDTH, LAYERS);
  shorePages.format = THREE.RedFormat;
  shorePages.minFilter = shorePages.magFilter = THREE.LinearFilter;
  pages.minFilter = pages.magFilter = THREE.LinearFilter;
  pages.needsUpdate = shorePages.needsUpdate = map.needsUpdate = true;
  const corners = TILE_SIZE.map(() => new THREE.Vector2());
  const tiles = new Map(), admitted = new Map();
  const min = new Int32Array(8).fill(2147483647);
  let dirty = true, zone = -1;
  function vectorBankAt(east, north) {
    for (let level = 0; level < TILE_SIZE.length; level++) {
      const size = TILE_SIZE[level];
      const e = east / size, n = north / size, x = Math.floor(e), y = Math.floor(n);
      const u = x - min[2 * level], v = y - min[2 * level + 1];
      if (u < 0 || v < 0 || u >= WIDTH || v >= WIDTH) continue;
      const index = ((level * WIDTH + v) * WIDTH + u) * 4;
      if (!mapBytes[index]) continue;
      if (mapBytes[index + 2] !== 1) return undefined;
      const field = admitted.get(keyOf(zone, level, x, y)).data.shore;
      return sampleVectorShore(field, LANDCOVER_N, e - x, n - y);
    }
    return undefined;
  }
  return {
    uniforms: { oCoastMap: { value: map }, oCoastPages: { value: pages },
      oCoastShore: { value: shorePages }, oCoastCorners: { value: corners } },
    set(key, payload) {
      const { zone, level, x, y } = payload;
      const size = TILE_SIZE[level];
      if (!Number.isInteger(level) || !size) return;
      let data = payload.plugins?.ocean;
      // Entirely marine tiles can be absent from older bakes even within
      // breaker reach. Supply their vector page without a raster page upload.
      if (!data && payload.sea) {
        const shore = vectorShore({ zone, originX: x * size, originY: y * size }, size, LANDCOVER_N);
        data = { kind: SEA, marine: true, shore };
      }
      if (!data) return;
      tiles.set(key, { zone, level, x, y, data });
      dirty = true;
    },
    delete(key) {
      if (tiles.delete(key)) dirty = true;
    },
    update(activeZone, east, north) {
      if (zone !== activeZone) dirty = true;
      zone = activeZone;
      for (let l = 0; l < 4; l++) {
        const x = Math.floor(east / TILE_SIZE[l]) - WIDTH / 2;
        const y = Math.floor(north / TILE_SIZE[l]) - WIDTH / 2;
        if (min[l * 2] !== x || min[l * 2 + 1] !== y) dirty = true;
        min[l * 2] = x;
        min[l * 2 + 1] = y;
        corners[l].set(x, y);
      }
      if (!dirty) return;
      dirty = false;
      mapBytes.fill(0);
      const visible = [];
      for (const tile of tiles.values()) {
        if (tile.zone !== zone) continue;
        const { level, x, y, data } = tile;
        const u = x - min[2 * level], v = y - min[2 * level + 1];
        if (u < 0 || v < 0 || u >= WIDTH || v >= WIDTH) continue;
        const index = ((level * WIDTH + v) * WIDTH + u) * 4;
        const weight = Math.hypot((x + 0.5) * TILE_SIZE[level] - east, (y + 0.5) * TILE_SIZE[level] - north);
        visible.push({ tile, id: keyOf(zone, level, x, y), index, weight });
        if (data.kind !== FIELD) mapBytes[index] = data.kind;
      }
      const fields = visible.filter(({ tile }) => tile.data.kind === FIELD || tile.data.shore)
        .sort((a, b) => Number(b.tile.data.marine) - Number(a.tile.data.marine) || a.weight - b.weight);
      const chosen = new Set(fields.slice(0, LAYERS).map(entry => entry.id));
      for (const id of admitted.keys()) if (!chosen.has(id)) admitted.delete(id);
      const available = Array.from({ length: LAYERS }, (_, i) => i);
      const used = new Set(Array.from(admitted.values(), entry => entry.layer));
      const free = available.filter(layer => !used.has(layer)).reverse();
      let updated = false, vectorUpdated = false;
      for (const { tile, id, index } of fields) {
        const { data } = tile;
        if (!chosen.has(id)) {
          // Prefer the parent mask for a mixed tile if all pages are in use.
          mapBytes[index] = data.kind === SEA ? SEA : data.marine ? 0 : DRY;
          continue;
        }
        let entry = admitted.get(id);
        if (!entry || entry.data !== data) {
          const layer = entry?.layer ?? free.pop();
          entry = { layer, data };
          admitted.set(id, entry);
          if (data.kind === FIELD) {
            if (data.n === LANDCOVER_N) image.set(data.cells, layer * STRIDE);
            else {
              for (let y = 0; y < LANDCOVER_N; y++) for (let x = 0; x < LANDCOVER_N; x++) {
                const i = (Math.floor(y * data.n / LANDCOVER_N) * data.n + Math.floor(x * data.n / LANDCOVER_N)) * 4;
                image.set(data.cells.subarray(i, i + 4), layer * STRIDE + (y * LANDCOVER_N + x) * 4);
              }
            }
            pages.addLayerUpdate(layer);
            updated = true;
          }
          if (data.shore || data.quayShore) {
            vectorImage.set(data.shore ?? data.quayShore, layer * VECTOR_STRIDE);
            shorePages.addLayerUpdate(layer);
            vectorUpdated = true;
          } else if (data.lagoonSlabs) {
            const start = layer * VECTOR_STRIDE;
            for (let j = 0; j < LANDCOVER_N; j++) {
              const row = j * LANDCOVER_N;
              vectorImage.set(data.lagoonSlabs.subarray(row, row + LANDCOVER_N), start + j * VECTOR_WIDTH);
            }
            shorePages.addLayerUpdate(layer);
            vectorUpdated = true;
          }
        }
        mapBytes[index] = data.kind;
        mapBytes[index + 1] = entry.layer;
        // Classified lagoon pages have no signed vector shore. Reuse that
        // layer for their sparse cut mask while keeping RGBA bathymetry exact.
        mapBytes[index + 2] = data.clearLagoon ? (data.lagoonSlabs ? 3 : 2) : data.quayShore ? 4 : Number(Boolean(data.shore));
      }
      if (updated) pages.needsUpdate = true;
      if (vectorUpdated) shorePages.needsUpdate = true;
      map.needsUpdate = true;
    },
    sample(east, north, crossEdges = true) {
      const raw = (e, n) => {
        for (let level = 0; level < 4; level++) {
          const size = TILE_SIZE[level];
          const x = Math.floor(e / size), y = Math.floor(n / size);
          const u = x - min[level * 2], v = y - min[level * 2 + 1];
          if (u < 0 || v < 0 || u >= WIDTH || v >= WIDTH) continue;
          const index = ((level * WIDTH + v) * WIDTH + u) * 4;
          const kind = mapBytes[index];
          if (!kind) continue;
          const local = [e - x * size, n - y * size];
          const mode = mapBytes[index + 2];
          const vector = mode === 1 || mode === 4 ? admitted.get(keyOf(zone, level, x, y)).data : undefined;
          const bank = vector && sampleVectorShore(vector.shore ?? vector.quayShore,
            LANDCOVER_N, local[0] / size, local[1] / size);
          if (kind === SEA || kind === DRY) {
            return { wet: vectorOccupancy(kind === SEA ? 255 : 0, bank) > 127, shore: MAX_SHORE,
              slope: 0.12, beach: 0, shelter: 0, tidal: 0, size, local };
          }
          const start = mapBytes[index + 1] * STRIDE, last = LANDCOVER_N - 1;
          const [sx, sy] = local.map(a => a / size * LANDCOVER_N);
          const get = (i, j, c) => image[start + (Math.max(0, Math.min(last, j)) * LANDCOVER_N +
            Math.max(0, Math.min(last, i))) * 4 + c] / 255;
          const ix = Math.floor(sx - 0.5), iy = Math.floor(sy - 0.5);
          const fx = sx - 0.5 - ix, fy = sy - 0.5 - iy;
          const interpolate = c => (get(ix, iy, c) * (1 - fx) + get(ix + 1, iy, c) * fx) * (1 - fy) +
            (get(ix, iy + 1, c) * (1 - fx) + get(ix + 1, iy + 1, c) * fx) * fy;
          const raster = get(Math.floor(sx), Math.floor(sy), 0) * 255;
          const occupancy = (mode === 4 ? quayOccupancy(raster, bank, TIDAL) : raster) / 255;
          const wet = (mode === 1 ? vectorOccupancy(raster, bank) : occupancy * 255) > 127;
          const shelter = Number(occupancy === SHELTERED / 255);
          const tidal = Number(occupancy === TIDAL / 255);
          const lagoon = tidal === 1 && (mode === 2 || mode === 3);
          const slab = lagoon && mode === 3 && vectorImage[mapBytes[index + 1] * VECTOR_STRIDE +
            Math.floor(sy) * VECTOR_WIDTH + Math.floor(sx)] !== 0;
          const coverage = Math.min(1, interpolate(0) / (occupancy > 0.5 ? occupancy : 1));
          return { wet, shore: interpolate(1) ** 2 * MAX_SHORE * Math.abs(2 * coverage - 1),
            slope: interpolate(2) * MAX_SLOPE, beach: interpolate(3), shelter, tidal, lagoon, slab, size, local };
        }
        return { wet: true, shore: MAX_SHORE, slope: 0.12, beach: 0, shelter: 0, tidal: 0, size: 0, local: [0, 0] };
      };
      let result = raw(east, north);
      if (!result.size || !crossEdges) return result;
      const [x, y] = result.local, size = result.size;
      const dx = x < size / 2 ? -x : size - x, dy = y < size / 2 ? -y : size - y;
      const base = result;
      const cross = (a, b) => {
        const d = Math.hypot(a, b);
        if (d >= Math.min(base.shore, edgeReach)) return;
        const neighbour = raw(east + a + (a ? Math.sign(a) * 0.16 : 0),
          north + b + (b ? Math.sign(b) * 0.16 : 0));
        if (!neighbour.size) return;
        const distance = base.wet === neighbour.wet ? d + neighbour.shore : d;
        if (distance < result.shore) result = {
          ...base, shore: distance, slope: base.wet ? neighbour.slope : base.slope,
          beach: base.wet ? neighbour.beach : base.beach,
        };
      };
      // The signed 0 form preserves which side of a tile boundary we are on.
      cross(dx || -0.000001, 0);
      cross(0, dy || -0.000001);
      cross(dx || -0.000001, dy || -0.000001);
      return result;
    },
    sampleSurface(east, north) {
      const step = COAST_SURFACE_STEP;
      const e = Math.floor(east / step) * step;
      const n = Math.floor(north / step) * step;
      const u = (east - e) / step, v = (north - n) / step;
      const sw = this.sample(e, n), se = this.sample(e + step, n);
      const nw = this.sample(e, n + step), ne = this.sample(e + step, n + step);
      const interpolate = (a, b, c, d) => lerp(lerp(a, b, u), lerp(c, d, u), v);
      const signed = field => Math.max(0.001, field.shore) * (field.wet ? 1 : -1);
      const profile = field => field.shelter - field.tidal;
      const enclosure = field => field.shelter + (field.lagoon ? 0 : field.tidal);
      return {
        shore: shoreDistance(interpolate(signed(sw), signed(se), signed(nw), signed(ne)), vectorBankAt(east, north)),
        slope: interpolate(sw.slope, se.slope, nw.slope, ne.slope),
        beach: interpolate(sw.beach, se.beach, nw.beach, ne.beach),
        profile: interpolate(profile(sw), profile(se), profile(nw), profile(ne)),
        enclosure: interpolate(enclosure(sw), enclosure(se), enclosure(nw), enclosure(ne)),
      };
    },
    dispose() {
      map.dispose();
      pages.dispose();
      shorePages.dispose();
      tiles.clear();
      admitted.clear();
    },
  };
}

const coastLookupGLSL = /* glsl */ `
uniform sampler2D oCoastMap;
uniform highp sampler2DArray oCoastPages;
uniform highp sampler2DArray oCoastShore;
uniform vec2 oCoastCorners[4];
uniform vec2 oOrigin; // easting, southing
const float COAST_N = ${LANDCOVER_N}.0;
const float LIMIT_SHORE = ${MAX_SHORE}.0;
const int MAP_SIDE = ${WIDTH};
const float EDGE_REACH = ${edgeReach}.0;
const vec4 DEEP_COAST = vec4(LIMIT_SHORE, 0.12, 0.0, 0.0);
const float TILE_SIDES[4] = float[4](512.0, 2048.0, 8192.0, 32768.0);
struct CoastTile { float size; vec2 p; int kind; int layer; int vectorPage; };

CoastTile coastTile(vec2 en) {
  for (int l = 0; l < 4; l++) {
    float size = TILE_SIDES[l];
    vec2 grid = floor(en / size);
    ivec2 ij = ivec2(grid - oCoastCorners[l]);
    if (any(lessThan(ij, ivec2(0))) || any(greaterThanEqual(ij, ivec2(MAP_SIDE)))) continue;
    ivec3 code = ivec3(round(texelFetch(oCoastMap, ij + ivec2(0, l * MAP_SIDE), 0).rgb * 255.0));
    if (code.x != 0) return CoastTile(size, en - grid * size, code.x, code.y, code.z);
  }
  return CoastTile(0.0, vec2(0.0), 2, 0, 0);
}
ivec3 coastCell(CoastTile tile) {
  return ivec3(clamp(ivec2(tile.p * (COAST_N / tile.size)), ivec2(0), ivec2(int(COAST_N) - 1)), tile.layer);
}
`;

function coastDistanceGLSL(checkFootprint) {
  return /* glsl */ `
float coastPageDistance(CoastTile tile) {
  vec2 p = tile.p * (COAST_N / tile.size) + 1.0;
  ivec2 i = ivec2(floor(p - 0.5));
  ${checkFootprint}
  float encoded = textureLod(oCoastShore, vec3(p / (COAST_N + 2.0), float(tile.layer)), 0.0).r * 255.0 - 128.0;
  float magnitude = abs(encoded);
  float metres = magnitude <= ${VECTOR_FINE_CODES}.0 ? magnitude * (${VECTOR_FINE_RANGE}.0 / ${VECTOR_FINE_CODES}.0) :
    ${VECTOR_FINE_RANGE}.0 + (magnitude - ${VECTOR_FINE_CODES}.0) *
      ((${VECTOR_RANGE}.0 - ${VECTOR_FINE_RANGE}.0) / (127.0 - ${VECTOR_FINE_CODES}.0));
  return sign(encoded) * metres;
}
`;
}

const coastDecodeGLSL = /* glsl */ `
float coastRasterOccupancy(CoastTile tile) {
  if (tile.kind != 3) return tile.kind == 2 ? 1.0 : 0.0;
  return texelFetch(oCoastPages, coastCell(tile), 0).r;
}
const float COAST_TIDAL = ${TIDAL}.0 / 255.0;
bool coastIsQuay(CoastTile tile, float raster) {
  return tile.kind == 3 && tile.vectorPage == 4 && (raster < 0.5 || abs(raster - COAST_TIDAL) < 0.001);
}
float coastQuayOccupancy(float raster, float bank) {
  return abs(bank) < ${QUAY_MASK_RANGE}.0 ? (bank > 0.0 ? COAST_TIDAL : 0.0) : raster;
}
float coastSurfaceOccupancy(float raster, float bank) {
  if (bank <= 0.0) return 0.0;
  return bank < ${VECTOR_MASK_RANGE}.0 ? 1.0 : raster;
}
float coastShoreDistance(float raster, float bank) {
  if (bank == LIMIT_SHORE) return raster;
  float distance = abs(bank);
  // The raster may place the bank much farther inland. Use it for deep
  // water only after the vector-driven surf envelope has reached zero.
  return sign(bank) * mix(distance, max(distance, abs(raster)),
    smoothstep(${SURF_REACH}.0, ${VECTOR_RANGE}.0, distance));
}
float coastProfile(float occupancy) {
  if (occupancy < 0.5 || occupancy > 0.99) return 0.0;
  return occupancy < ${(SHELTERED + TIDAL) / 510} ? 1.0 : -1.0;
}
bool coastClearLagoon(CoastTile tile, float profile) {
  return (tile.vectorPage == 2 || tile.vectorPage == 3) && profile < 0.0;
}
bool coastLagoonSlab(CoastTile tile) {
  return tile.vectorPage == 3 && texelFetch(oCoastShore, coastCell(tile), 0).r > 0.0;
}
// Signed metres, substrate slope, beach weight and water profile.
// The last channel is positive for a marina or harbour and negative for a tidal area.
vec4 coastRaw(CoastTile tile, float occupancy) {
  if (tile.kind == 2) return DEEP_COAST;
  if (tile.kind != 3) return vec4(-DEEP_COAST.x, DEEP_COAST.yzw);
  vec4 field = textureLod(oCoastPages, vec3(tile.p / tile.size, float(tile.layer)), 0.0);
  float coverage = min(1.0, field.r / (occupancy > 0.5 ? occupancy : 1.0));
  float magnitude = field.g * field.g * LIMIT_SHORE * abs(2.0 * coverage - 1.0);
  return vec4((occupancy > 0.5 ? 1.0 : -1.0) * max(magnitude, 0.001), field.b * ${MAX_SLOPE}.0, field.a, coastProfile(occupancy));
}
`;

export const terrainCoastAtlasGLSL = coastLookupGLSL + coastDistanceGLSL(/* glsl */ `
  for (int corner = int(oCoastLoopStart); corner < 4; ++corner) {
    ivec2 at = i + ivec2(corner % 2, corner / 2);
    if (texelFetch(oCoastShore, ivec3(at, tile.layer), 0).r == 0.0) return LIMIT_SHORE;
  }`) + coastDecodeGLSL;

export const coastGLSL = /* glsl */ `${coastLookupGLSL}${coastDistanceGLSL(/* glsl */ `
  if (min(min(texelFetch(oCoastShore, ivec3(i, tile.layer), 0).r,
              texelFetch(oCoastShore, ivec3(i + ivec2(1, 0), tile.layer), 0).r),
          min(texelFetch(oCoastShore, ivec3(i + ivec2(0, 1), tile.layer), 0).r,
              texelFetch(oCoastShore, ivec3(i + ivec2(1, 1), tile.layer), 0).r)) == 0.0) return LIMIT_SHORE;`)}${coastDecodeGLSL}
float coastVectorDistance(CoastTile tile) {
  return tile.vectorPage == 1 ? coastPageDistance(tile) : LIMIT_SHORE;
}
float coastOccupancy(CoastTile tile) {
  float raster = coastRasterOccupancy(tile);
  return coastIsQuay(tile, raster) ? coastQuayOccupancy(raster, coastPageDistance(tile)) : raster;
}
void coastAcross(vec2 en, vec2 delta, vec4 base, inout vec4 result) {
  float d = length(delta);
  if (d >= min(abs(base.x), EDGE_REACH)) return;
  CoastTile nextTile = coastTile(en + delta + sign(delta) * 0.16);
  if (nextTile.size == 0.0) return;
  vec4 next = coastRaw(nextTile, coastOccupancy(nextTile));
  float candidate = sign(base.x) == sign(next.x) ? d + abs(next.x) : d;
  if (candidate < abs(result.x)) result.xyz = vec3(sign(base.x) * candidate, base.x > 0.0 ? next.yz : base.yz);
}
vec4 coastSample(vec2 en, CoastTile tile, float occupancy) {
  vec4 base = coastRaw(tile, occupancy), result = base;
  if (tile.size == 0.0 || abs(base.x) < 0.001) return result;
  vec2 d = mix(tile.size - tile.p, -max(tile.p, vec2(0.00001)), lessThan(tile.p, vec2(tile.size * 0.5)));
  coastAcross(en, vec2(d.x, 0.0), base, result);
  coastAcross(en, vec2(0.0, d.y), base, result);
  coastAcross(en, d, base, result);
  return result;
}
vec2 coastEN(vec2 local) { return (local + oOrigin) * vec2(1.0, -1.0); }
vec4 coastSampleAtEN(vec2 en, out float enclosure) {
  CoastTile tile = coastTile(en);
  vec4 coast = coastSample(en, tile, coastOccupancy(tile));
  enclosure = coastClearLagoon(tile, coast.w) ? 0.0 : abs(coast.w);
  return coast;
}
vec4 coastAt(vec2 local) {
  vec2 en = coastEN(local);
  CoastTile tile = coastTile(en);
  vec4 coast = coastSample(en, tile, coastOccupancy(tile));
  coast.x = coastShoreDistance(coast.x, coastVectorDistance(tile));
  return coast;
}
vec4 coastSurfaceSample(vec2 en, out float enclosure) {
  // Sample a single lattice in zone metres. Filtering never clamps at a
  // page edge, and the same anchors straddle adjacent pages and LODs.
  const float stepM = ${COAST_SURFACE_STEP}.0;
  vec2 grid = floor(en / stepM);
  vec2 f = en / stepM - grid;
  vec4 result = vec4(0.0);
  enclosure = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 corner = vec2(float(i % 2), float(i / 2));
    vec2 weight = mix(1.0 - f, f, corner);
    float cornerEnclosure;
    vec4 sampleAtCorner = coastSampleAtEN((grid + corner) * stepM, cornerEnclosure);
    float blend = weight.x * weight.y;
    result += sampleAtCorner * blend;
    // The signed wave profiles cancel where a harbour joins a tidal river.
    // Keep bed extinction continuous across that boundary.
    enclosure += cornerEnclosure * blend;
  }
  return result;
}
vec4 coastSurfaceSample(vec2 en) {
  float enclosure;
  return coastSurfaceSample(en, enclosure);
}
`;
