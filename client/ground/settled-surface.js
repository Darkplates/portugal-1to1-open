import { AREA, LC, PLACE, PT, RF, ROAD, STYLE, ZONE } from '../../shared/enums.js';
import { styleAt } from '../../shared/regions.js';
import { historicCentresNearTile } from '../../shared/style-data.js';
import { islandTownAt, islandTownInTile } from '../buildings/island-towns.js';
import { urbanCentres } from '../buildings/urban-centres.js';
import { pavingRegion, PAVING } from './styles.js';
import { LOOSE_GROUND_FADE } from './loose-ground.js';
import { terrainSampler } from './terrain.js';
import { rasterRings, rasterStreet, ringBounds } from './urban-cover.js';
import { urbanOpenField } from './urban-open.js';

export const SETTLED_MASK_SIDE = 64;
export const SETTLED_GUTTER = 16;
const isSettled = lc => lc === LC.BUILTUP || lc === LC.RESIDENTIAL;
const sRGB = value => Math.round(255 * (value <= .0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - .055));

const DENSITY_REACH = 120;
const STREET_REACH = 64;
const MIN_SETTLED_SHARE = .25;
const MIN_STREET_SHARE = .06;
const UNLABELLED_COVERAGE = .45;
const CENTRE_COVERAGE = [Infinity, .23, .18];
const centreReach = rank => rank === 2 ? 400 : 300;
const MIN_INFERRED_BUILDING_SHARE = .08;
const MIN_INFERRED_STREET_SHARE = .04;
const BUILDING_REACH = 32;
const PAVED_FRONTAGE_REACH = 12;
const MAX_SETBACK = 24;
const FRONTAGE_GAP = 1;
const FRONTAGE_EDGE = 2;
const TOWN_REACH = 240;
const MIN_SMALL_TOWN_FOOTPRINTS = 24;
const WALLED_CORE_REACH = 120;
const COMPACT_SETTLEMENT_COVERAGE = .22;
const OPEN_SETTLEMENT_COVERAGE = .06;
const OPEN_SETTLEMENT_STREET_SHARE = .07;
const FRONTAGE_DIRECTIONS = [[1, 0], [0, 1], [1, 1], [1, -1], [2, 1], [1, 2], [2, -1], [1, -2]];

function frontageStreet(road) {
  return !road.layer && !(road.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE)) &&
    road.cls >= ROAD.PRIMARY && road.cls <= ROAD.PEDESTRIAN;
}

function facingFrontage(tile, cls, footprints, streets, n, step) {
  // Use the surface vectors even on tiles with a baked street raster. The
  // raster can miss narrow carriageways and diagonal verges.
  const street = streets.slice();
  for (const road of tile.roads ?? []) if (frontageStreet(road)) rasterStreet(road, street, n, step);
  for (let i = 0; i < cls.length; i++) if (cls[i] === LC.ROAD_SURFACE) street[i] = 1;
  const mask = new Uint8Array(street.length);
  const reach = Math.floor(MAX_SETBACK / step) + 1;
  const rays = FRONTAGE_DIRECTIONS.map(([dx, dy]) => {
    const length = Math.hypot(dx, dy);
    return Array.from({ length: reach }, (_, k) => {
      const x = Math.round((k + 1) * dx / length), y = Math.round((k + 1) * dy / length);
      return { x, y, offset: y * n + x };
    });
  });
  // Only keep the space between street and the first facade. Rays begin
  // on the street raster and stop at another street, a facade, or the limit.
  for (let i = 0; i < street.length; i++) {
    if (!street[i] || footprints[i]) continue;
    const x = i % n, y = Math.floor(i / n);
    for (const ray of rays) for (let sign = -1; sign <= 1; sign += 2) {
      for (let k = 0; k < ray.length; k++) {
        const probe = ray[k];
        const px = x + sign * probe.x, py = y + sign * probe.y, at = i + sign * probe.offset;
        if (px < 0 || px >= n || py < 0 || py >= n || street[at]) break;
        if (!footprints[at]) continue;
        // Paint into the hidden road and footprint margins so texture filtering
        // cannot reveal an earth stripe along the mapped sidewalk or facade.
        mask[i] |= FRONTAGE_EDGE;
        mask[at] |= FRONTAGE_EDGE;
        for (let j = 0; j < k; j++) mask[i + sign * ray[j].offset] |= FRONTAGE_GAP;
        break;
      }
    }
  }
  return mask;
}

function centreRank(kind) {
  switch (kind) {
    case PLACE.CITY: return 2;
    case PLACE.TOWN:
    case PLACE.SUBURB:
    case PLACE.NEIGHBOURHOOD:
    case PLACE.QUARTER: return 1;
    case PLACE.VILLAGE:
    case PLACE.HAMLET: return 0;
  }
}

function localCentres(tile, size) {
  const centres = [];
  for (const [zone, e, n, rank] of urbanCentres) {
    if (zone !== tile.zone) continue;
    const x = e - tile.originX, y = n - tile.originY, reach = centreReach(rank);
    if (x >= -reach && y >= -reach && x <= size + reach && y <= size + reach) centres.push([x, y, rank]);
  }
  for (const point of tile.points ?? []) {
    if (point.kind !== PT.PLACE_LABEL || !Number.isFinite(point.x) || !Number.isFinite(point.y)) continue;
    const { x, y } = point, rank = centreRank(point.attr);
    // The audited population rank takes precedence over the OSM kind at the same centre.
    if (rank !== undefined && !centres.some(([e, n]) => (x - e) ** 2 + (y - n) ** 2 <= 1)) {
      centres.push([x, y, rank]);
    }
  }
  return centres;
}

function nearestCentre(centres, x, y) {
  let closest, nearest = Infinity;
  for (const centre of centres) {
    const [e, n, rank] = centre;
    const distance = (x - e) ** 2 + (y - n) ** 2;
    if (distance < nearest && distance <= centreReach(rank) ** 2) {
      nearest = distance;
      closest = centre;
    }
  }
  return closest;
}

const coverageThreshold = (centres, x, y) => CENTRE_COVERAGE[nearestCentre(centres, x, y)?.[2]] ?? UNLABELLED_COVERAGE;

function frontageContext(tile, size, centres) {
  const { zone, originX, originY } = tile;
  const historic = historicCentresNearTile(zone, originX, originY, size);
  const island = islandTownInTile(tile);
  const towns = tile.buildings.length >= MIN_SMALL_TOWN_FOOTPRINTS ?
    (tile.points ?? []).filter(point => point.kind === PT.PLACE_LABEL && point.attr === PLACE.TOWN) : [];
  const villages = (tile.points ?? []).filter(point => point.kind === PT.PLACE_LABEL && centreRank(point.attr) === 0);
  const walls = (tile.roads ?? []).filter(road => road.cls === ROAD.CITY_WALL && !(road.flags & RF.TUNNEL))
    .map(road => ringBounds([road.pts]));
  return (x, y, lc) => {
    const e = originX + x, n = originY + y;
    if (historic.some(c => (c.e - e) ** 2 + (c.n - n) ** 2 <= c.radius ** 2) ||
        island && islandTownAt(zone, e, n)) return true;
    const rank = nearestCentre(centres, x, y)?.[2];
    if (rank > 0 || towns.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 <= TOWN_REACH ** 2)) return true;
    if (walls.some(wall => Math.max(wall.minX - x, x - wall.maxX, 0) ** 2 +
        Math.max(wall.minY - y, y - wall.maxY, 0) ** 2 <= WALLED_CORE_REACH ** 2)) return true;
    if (villages.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 <= centreReach(0) ** 2)) return false;
    if (lc === LC.BUILTUP || lc === LC.PLAZA) return true;
    // Let an audited low-scale, sparsely mapped place keep its rural verges.
    if (rank === 0) return false;
  };
}

function settlementContext(tile, { n, cls }, size, infer) {
  if (!tile.buildings?.length) return;
  const bakedStreets = cls.includes(LC.ROAD_SURFACE);
  // The bake records the larger roads at raster resolution. Fill in the
  // pedestrian network and fall back to vectors when the raster has no roads.
  const lanes = tile.roads?.filter(road => !road.layer && !(road.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE)) &&
    (road.cls === ROAD.LIVING_STREET || road.cls === ROAD.PEDESTRIAN ||
      !bakedStreets && road.cls >= ROAD.PRIMARY && road.cls <= ROAD.RESIDENTIAL)) ?? [];
  if (!lanes.length && !bakedStreets) return;

  const step = size / n, stride = n + 1;
  const footprints = new Uint8Array(n * n);
  const streetCover = new Uint8Array(n * n);
  for (const { ring, holes } of tile.buildings) rasterRings([ring, ...(holes ?? [])], footprints, n, step, 1);
  for (const road of lanes) rasterStreet(road, streetCover, n, step);

  // Summed-area tables keep the neighbourhood queries constant-time per sample.
  const length = stride * stride;
  const [settled, covered, streets] = Array.from({ length: 3 }, () => new Uint32Array(length));
  const eligible = infer && new Uint32Array(length);
  const eligibleCover = infer && new Uint32Array(length);
  for (let j = 0; j < n; j++) {
    let land = 0, buildings = 0, roads = 0, candidates = 0, candidateBuildings = 0;
    for (let i = 0; i < n; i++) {
      const source = j * n + i, target = (j + 1) * stride + i + 1;
      const mapped = isSettled(cls[source]);
      if (mapped) {
        land++;
        buildings += footprints[source];
      }
      if (infer) {
        if (mapped || cls[source] === LC.DEFAULT) {
          candidates++;
          candidateBuildings += footprints[source];
        }
        eligible[target] = eligible[target - stride] + candidates;
        eligibleCover[target] = eligibleCover[target - stride] + candidateBuildings;
      }
      if (cls[source] === LC.ROAD_SURFACE || streetCover[source]) roads++;
      settled[target] = settled[target - stride] + land;
      covered[target] = covered[target - stride] + buildings;
      streets[target] = streets[target - stride] + roads;
    }
  }
  const centres = localCentres(tile, size);
  const window = Math.floor(DENSITY_REACH / step), reach = Math.floor(STREET_REACH / step);
  const buildingReach = Math.floor(BUILDING_REACH / step);
  const frontageReach = Math.floor(PAVED_FRONTAGE_REACH / step);
  const sum = (table, x0, y0, x1, y1) =>
    table[y1 * stride + x1] - table[y0 * stride + x1] - table[y1 * stride + x0] + table[y0 * stride + x0];
  const localSum = (table, i, j, r) =>
    sum(table, Math.max(0, i - r), Math.max(0, j - r), Math.min(n, i + r + 1), Math.min(n, j + r + 1));
  let facing, urban;
  function isUrban(i, j, lc) {
    urban ??= frontageContext(tile, size, centres);
    const mapped = urban((i + .5) * step, (j + .5) * step, lc);
    if (mapped !== undefined) return mapped;
    const land = localSum(settled, i, j, window);
    const area = (Math.min(n, i + window + 1) - Math.max(0, i - window)) *
      (Math.min(n, j + window + 1) - Math.max(0, j - window));
    if (land < MIN_SETTLED_SHARE * area) return false;
    const streetShare = localSum(streets, i, j, window) / area;
    if (streetShare < MIN_STREET_SHARE) return false;
    const coverage = localSum(covered, i, j, window) / land;
    // An open block in a mapped town can have few footprints in its
    // neighbourhood, despite having a substantial street network.
    return coverage >= COMPACT_SETTLEMENT_COVERAGE || tile.buildings.length >= MIN_SMALL_TOWN_FOOTPRINTS &&
      streetShare >= OPEN_SETTLEMENT_STREET_SHARE && coverage >= OPEN_SETTLEMENT_COVERAGE;
  }
  return {
    isUrban,
    footprints,
    dense(i, j, x, y) {
      const x0 = Math.max(0, i - window), x1 = Math.min(n, i + window + 1);
      const y0 = Math.max(0, j - window), y1 = Math.min(n, j + window + 1);
      const area = (x1 - x0) * (y1 - y0);
      const land = sum(settled, x0, y0, x1, y1);
      if (land < MIN_SETTLED_SHARE * area || sum(streets, x0, y0, x1, y1) < MIN_STREET_SHARE * area ||
          !localSum(streets, i, j, reach)) return false;
      return sum(covered, x0, y0, x1, y1) >= land * coverageThreshold(centres, x, y);
    },
    infer(i, j) {
      const x0 = Math.max(0, i - window), x1 = Math.min(n, i + window + 1);
      const y0 = Math.max(0, j - window), y1 = Math.min(n, j + window + 1);
      const area = (x1 - x0) * (y1 - y0);
      const buildings = sum(eligibleCover, x0, y0, x1, y1);
      if (buildings < MIN_INFERRED_BUILDING_SHARE * area) return LC.DEFAULT;
      const roads = sum(streets, x0, y0, x1, y1);
      if (roads < MIN_INFERRED_STREET_SHARE * area || !localSum(eligibleCover, i, j, buildingReach) ||
          !localSum(streets, i, j, reach)) return LC.DEFAULT;
      const land = sum(eligible, x0, y0, x1, y1);
      const dense = land >= MIN_SETTLED_SHARE * area && roads >= MIN_STREET_SHARE * area &&
        buildings >= land * coverageThreshold(centres, (i + .5) * step, (j + .5) * step);
      return dense ? LC.BUILTUP : LC.RESIDENTIAL;
    },
    pavedFrontage(i, j) {
      return localSum(streets, i, j, frontageReach) > 0;
    },
    facingFrontage() {
      if (step > 8) return;
      facing ??= facingFrontage(tile, cls, footprints, streetCover, n, step);
      return facing;
    },
    frontagePaving(cover, protectedArea) {
      if ((tile.level ?? 0) !== 0) return;
      const facing = this.facingFrontage();
      if (!facing) return;
      let pixels, region;
      for (let at = 0; at < facing.length; at++) {
        if (!facing[at] || protectedArea[at]) continue;
        const lc = cover.cls[at];
        if (!isSettled(lc) && lc !== LC.PLAZA && lc !== LC.ROAD_SURFACE &&
            !(lc === LC.DEFAULT && facing[at] & FRONTAGE_EDGE)) continue;
        const i = at % n, j = Math.floor(at / n);
        if (!isUrban(i, j, lc)) continue;
        pixels ??= new Uint8ClampedArray(n * n * 4);
        region ??= pavingRegion(tile);
        const pixel = ((n - 1 - j) * n + i) * 4;
        pixels[pixel] = 255;
        pixels[pixel + 1] = region.sett === PAVING.GRANITE ? 255 : 0;
        pixels[pixel + 2] = region.sett === PAVING.BASALT ? 255 : 0;
      }
      if (!pixels) return;
      // The ground atlas is opaque. Keep empty texels opaque black so the
      // Canvas upload has the same weights on every implementation.
      for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
      return { side: n, pixels };
    },
  };
}

function dryClimate(tile, size) {
  if (tile.zone !== ZONE.MAINLAND) return .16;
  const style = styleAt(tile.zone, tile.originX + size / 2, tile.originY + size / 2);
  if (style === STYLE.ALGARVE || style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC) return .96;
  if (style === STYLE.MINHO_GRANITE || style === STYLE.PORTO_HISTORIC || style === STYLE.PORTO_MODERN) return .25;
  if (style === STYLE.CENTRO_LITORAL || style === STYLE.AVEIRO_NOUVEAU) return .42;
  return .69;
}

/** North-first RGBA8, with sRGB encodings of the linear material weights. */
export function settledSurfaceMask(tile, grid, size) {
  return settledSurface(tile, grid, size)?.mask;
}

/** Render-only landcover and matching material weights for the bitmap. */
export function settledSurface(tile, grid, size) {
  const { n, cls } = grid ?? {};
  if ((tile.level ?? 0) > 1 || !Number.isInteger(n) || n < 1 || !Number.isFinite(size) || size <= 0 ||
      cls?.length !== n * n) return;
  const mapped = cls.includes(LC.RESIDENTIAL) || cls.includes(LC.BUILTUP);
  const infer = !!tile.buildings?.length && cls.includes(LC.DEFAULT);
  if (!mapped && !infer) return;
  const context = settlementContext(tile, grid, size, infer);
  const side = SETTLED_MASK_SIDE, step = size / side;
  const protectedArea = new Uint8Array(side * side);
  const finishLots = (tile.level ?? 0) === 0 && size / n <= 4 && context &&
    (tile.points ?? []).some(point => point.kind === PT.PLACE_LABEL &&
      (point.attr === PLACE.CITY || point.attr === PLACE.TOWN)) && !pavingRegion(tile).lisbon;
  let school;
  for (const area of tile.areas ?? []) {
    if (finishLots && area.cls === AREA.SCHOOLYARD) {
      school ??= new Uint8Array(side * side);
      rasterRings(area.rings, school, side, step, 1);
      continue;
    }
    rasterRings(area.rings, protectedArea, side, step, 1);
  }
  const protectNative = () => {
    if (n === side && !school) return protectedArea;
    const cells = new Uint8Array(n * n);
    for (const area of tile.areas ?? []) rasterRings(area.rings, cells, n, size / n, 1);
    return cells;
  };
  let protectedCells;
  let cover = grid;
  if (infer && context) {
    const source = tile.landcover?.n === n ? tile.landcover.cls : cls;
    protectedCells = protectNative();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (cls[k] !== LC.DEFAULT || source[k] !== LC.DEFAULT || protectedCells[k]) continue;
      const inferred = context.infer(i, j);
      if (inferred === LC.DEFAULT) continue;
      if (cover === grid) cover = { n, cls: new Uint8Array(cls) };
      cover.cls[k] = inferred;
    }
  }
  if (!mapped && cover === grid) return;
  const frontage = new Uint8Array(side * side);
  for (const { ring } of tile.buildings ?? []) {
    if (!ring?.length) continue;
    const { minX, minY, maxX, maxY } = ringBounds([ring]);
    const first = Math.max(0, Math.floor((minX - 3) / step));
    const end = Math.min(side, Math.ceil((maxX + 3) / step));
    if (first >= end) continue;
    for (let j = Math.max(0, Math.floor((minY - 3) / step)); j < Math.min(side, Math.ceil((maxY + 3) / step)); j++) {
      frontage.fill(1, j * side + first, j * side + end);
    }
  }
  const data = new Uint8ClampedArray(side * side * 4);
  const exposed = (tile.level ?? 0) === 0 ? new Uint8ClampedArray(data.length) : undefined;
  const climate = sRGB(dryClimate(tile, size)), paved = sRGB(.92), yard = sRGB(.64), open = sRGB(.12);
  const scale = n / side;
  const road = (i, j) => i >= 0 && i < n && j >= 0 && j < n && cls[j * n + i] === LC.ROAD_SURFACE;
  const reach = Math.max(1, Math.round(9 / (size / n)));
  const facing = context?.facingFrontage();
  const grade = finishLots && terrainSampler(tile);
  const gradient = grade && new Float64Array(2);
  for (let y = 0; y < side; y++) {
    const j = Math.floor((y + .5) * scale);
    for (let x = 0; x < side; x++) {
      const i = Math.floor((x + .5) * scale), at = j * n + i, lc = cls[at];
      const k = ((side - 1 - y) * side + x) * 4;
      data[k + 3] = 255;
      if (exposed) exposed[k + 3] = 255;
      const cell = y * side + x;
      if (protectedArea[cell]) continue;
      if (exposed && (isSettled(cover.cls[at]) || school?.[cell])) exposed[k] = 255;
      const gap = Boolean(facing?.[at] & FRONTAGE_GAP);
      if (grade && isSettled(lc) && !gap && !frontage[cell]) {
        grade((x + 0.5) * step, (y + 0.5) * step, gradient);
        // Zero green is reserved for unpaved urban ground. This also covers
        // unsettled banks and school courts inside otherwise paved blocks.
        if (school?.[cell] || Math.hypot(gradient[0], gradient[1]) >= 0.14 &&
            context.isUrban(i, j, lc)) {
          data[k] = 255;
          data[k + 2] = climate;
          continue;
        }
      }
      if (school?.[cell]) continue;
      const inferred = lc === LC.DEFAULT && cover.cls[at] === LC.RESIDENTIAL;
      if (!inferred && (!isSettled(lc) || context?.dense(i, j, (x + .5) * step, (y + .5) * step))) continue;
      const nearStreet = inferred ? context.pavedFrontage(i, j) :
        road(i - reach, j) || road(i + reach, j) || road(i, j - reach) || road(i, j + reach) ||
        road(i - 1, j) || road(i + 1, j) || road(i, j - 1) || road(i, j + 1);
      data[k] = 255;
      // An urban verge without a facade hit stays a detailed open lot. The
      // higher-resolution field supplies pavement where the ray proves a join.
      if ((nearStreet || gap) && (tile.level ?? 0) === 0 && context?.isUrban(i, j, cover.cls[at])) data[k + 1] = open;
      else data[k + 1] = gap ? 255 : nearStreet ? paved : frontage[y * side + x] ? yard : open;
      data[k + 2] = climate;
    }
  }
  const paving = size / n <= 8 && context?.frontagePaving(cover, protectedCells ??= protectNative());
  // Road builds only consume paving. Resolve the render-only distances when
  // the worker paints the atlas, after the road batches have been emitted.
  const buildCourt = (tile.level ?? 0) === 0 && n > side && size / n <= 4 && context ?
    fieldSide => urbanOpenField(tile, cover, fieldSide, context.isUrban, size / fieldSide, sRGB) :
    undefined;
  return { cover, mask: data, paving: paving || undefined, exposed, buildCourt };
}

const SETTLED_UNIFORMS = /* glsl */ `
uniform vec2 uSettledAtlas;
uniform float uSettledSeason;
`;

const SETTLED_PIGMENTS = /* glsl */ `
  float climate = clamp(cover.b / max(cover.r, 0.001), 0.0, 1.0);
  float yard = clamp(cover.g / max(cover.r, 0.001), 0.0, 1.0);
  float parcel = groundNoise(p / 16.0, 32.0);
  float garden = smoothstep(0.30, 0.62, parcel);
  float summer = smoothstep(0.34, 0.50, uSettledSeason) * (1.0 - smoothstep(0.70, 0.87, uSettledSeason));
  float dry = climate * (0.32 + 0.68 * summer);
  vec3 grass = mix(vec3(0.145, 0.206, 0.073), vec3(0.37, 0.278, 0.102), dry);
  vec3 tilled = mix(vec3(0.19, 0.127, 0.077), vec3(0.28, 0.187, 0.113), climate);
  float plot = groundNoise(p / 8.0 + 13.0, 64.0);
  float axis = smoothstep(0.38, 0.62, parcel);
  vec2 row = (0.5 + 0.5 * cos(beds * 6.2831853)) * (1.0 - smoothstep(0.25, 0.75, rowPixel));
  vec3 cultivated = mix(tilled, vec3(0.136, 0.212, 0.068), (0.36 + 0.48 * mix(row.x, row.y, axis)) * plot);
  vec3 openLot = mix(grass * (0.78 + 0.33 * plot), cultivated, garden);
  vec3 compacted = mix(tilled * 1.18, vec3(0.28, 0.271, 0.242), smoothstep(0.52, 0.93, yard));
`;

const SETTLED_RESULT = 'return mix(base, mix(openLot, compacted, smoothstep(0.20, 0.97, yard)), cover.r);';

// Archived Ground material factories and standalone probes still import this
// chunk with the five-argument interface and no Landscape detail uniforms.
export const SETTLED_SURFACE_GLSL = /* glsl */ `
${SETTLED_UNIFORMS}
vec3 groundSettledSurface(vec3 base, vec3 cover, vec2 p, vec2 beds, vec2 rowPixel) {
  ${SETTLED_PIGMENTS}
  ${SETTLED_RESULT}
}
`;

export const SETTLED_DETAIL_GLSL = /* glsl */ `
${SETTLED_UNIFORMS}
uniform float uSettledFrontageSide;

vec3 groundSettledSurface(vec3 base, vec3 cover, vec2 p, vec2 beds, vec2 rowPixel,
    vec2 dx, vec2 dy, float distance2, vec2 groundGrain, float loose) {
  ${SETTLED_PIGMENTS}
  float footprint = max(length(dx), length(dy));
  float urbanLot = 1.0 - smoothstep(0.01, 0.11, yard);
  vec3 urbanFinish = base;
  if (urbanLot > 0.0) {
    float clumps = groundFilteredNoise(p * 1.7 + 37.0, 512.0);
    float fine = groundFilteredNoise(p * 9.0 + 51.0, 2048.0) - 0.5;
    float chips = groundFilteredNoise(p * 3.8 + 19.0, 1024.0) - 0.5;
    if (lsDetailEnabled > 0.5) {
      const float scale = 1.0 / 4.75;
      vec3 detail = textureGrad(lsDetailMap, p * scale + lsDetailPhase.xy,
        dx * scale, dy * scale).rgb - 0.5;
      fine += detail.b * 0.95;
      chips += detail.g * 0.75;
      clumps += detail.r * 0.28;
    }
    float near = 1.0 - smoothstep(144.0, 1600.0, distance2);
    float growth = smoothstep(0.61, 0.85, clumps) * (1.0 - 0.34 * climate);
    vec3 gravel = mix(base * 0.92, grass * 0.66, growth * 0.76);
    gravel *= 1.0 + (1.25 * chips + 1.60 * fine) * near * (1.0 - loose);
    urbanFinish = mix(base, gravel, cover.r * near);
    if (urbanLot >= 1.0) return urbanFinish;
  }
  float resolved = 1.0 - smoothstep(0.08, 0.42, footprint);
  float nearWeight = (1.0 - smoothstep(225.0, 1089.0, distance2)) * resolved;
  if (nearWeight > 0.0) {
    // Break the filtered eight-metre weights with a metre-scale field.
    // Endpoints are fixed, including fully paved and fully protected samples.
    float parcelGrain = groundNoise(p * 0.75 + 23.0, 384.0);
    yard = clamp(yard + (parcelGrain - 0.5) * 0.46 * yard * (1.0 - yard) * nearWeight, 0.0, 1.0);
    float verge = smoothstep(0.40, 0.76, parcelGrain);
    float gravel = smoothstep(0.42, 0.65, 0.75 * plot + 0.25 * parcelGrain) * (1.0 - 0.55 * garden);
    vec3 chips = mix(vec3(0.23, 0.217, 0.188), vec3(0.31, 0.28, 0.22), climate);
    openLot = mix(openLot, chips, gravel * nearWeight);
    compacted = mix(compacted, chips, (0.38 + 0.22 * verge) * nearWeight);
    float wear = smoothstep(0.78, 0.94, parcel + 0.18 * plot) * (1.0 - 0.65 * garden);
    float weeds = verge * (1.0 - wear) * (1.0 - 0.6 * gravel);
    openLot = mix(openLot, grass * 0.77, weeds * 0.55 * nearWeight);
    openLot = mix(openLot, compacted, wear * 0.66 * nearWeight);
    vec3 grain = vec3(0.18 * groundGrain.x, 0.35 * groundGrain.y, 0.40 * groundGrain.y);
    if (lsDetailEnabled > 0.5) {
      const float wideScale = 1.0 / 7.31;
      vec2 wide = (p * wideScale + lsDetailPhase.zw) * vec2(-1.0, 1.0) + vec2(0.19, 0.57);
      grain = textureGrad(lsDetailMap, wide, dx * vec2(-wideScale, wideScale),
        dy * vec2(-wideScale, wideScale)).rgb - 0.5;
    }
    float mixGrain = mix(grain.g * 1.55, grain.b * 2.45, gravel);
    openLot *= 1.0 + nearWeight * (mixGrain * (1.0 - loose) + 1.36 * weeds * grain.r);
    compacted *= 1.0 + nearWeight * mix(grain.g * 0.90, grain.b * 1.65, verge) * (1.0 - loose);
  }
  vec3 settled = mix(base, mix(openLot, compacted, smoothstep(0.20, 0.97, yard)), cover.r);
  return mix(settled, urbanFinish, urbanLot);
}
`;

export const SETTLED_MASK_GLSL = /* glsl */ `
  vec2 pixel = clamp(groundUV * ${SETTLED_MASK_SIDE}.0, 0.5, ${SETTLED_MASK_SIDE - 0.5});
  vec2 maskUv = vec2(pixel.x * uSettledAtlas.y,
    uSettledAtlas.x + (${SETTLED_GUTTER}.0 + pixel.y) * groundAtlasRow);
  vec3 cover = textureLod(map, maskUv, 0.0).rgb;
  vec3 dx = vec3(groundDx, dFdx(vGroundElevation)), dy = vec3(groundDy, dFdy(vGroundElevation));
  float loose = ${LOOSE_GROUND_FADE} * (1.0 - groundFrontage);
  float exposed = 0.0;
  if (loose > 0.0 && uSettledAtlas.y <= 1.0 / ${2 * SETTLED_MASK_SIDE}.0) {
    exposed = textureLod(map, maskUv + vec2(${SETTLED_MASK_SIDE}.0 * uSettledAtlas.y, 0.0), 0.0).r;
  }
  loose *= exposed;
  vec2 beds = vec2(groundMetres.x + groundMetres.y, groundMetres.x - groundMetres.y) * 0.75;
  vec2 rowPixel = fwidth(beds);
  if (cover.r > 0.001 && groundFrontage < 1.0) {
    diffuseColor.rgb = groundSettledSurface(diffuseColor.rgb, cover, groundMetres, beds, rowPixel,
      groundDx, groundDy, dot(vViewPosition, vViewPosition), vec2(grain, detail) - 0.5, loose);
  }
  if (loose > 0.0) {
    float gravel = 1.0 - smoothstep(0.01, 0.30, cover.g / max(cover.r, 0.001));
    vec2 p = mod(vGroundPavingFrame.xy, 8192.0) + groundMetres;
    diffuseColor.rgb *= 1.0 + loose * groundLooseGrain(p, dx, dy, gravel * cover.r);
  }
`;
