import { scale } from '../engine/quality-budgets.js';
import { AREA, BF, LC, PT, RF, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { roadKind, roadWidth, hasSidewalk } from '../ground/styles.js';
import { terrainSampler } from '../ground/terrain.js';
import { BIOME, CLOSED_CANOPY, COVER, isSintraForest } from './biomes.js';
import { contains } from './fields.js';
import { mappedGarden } from './rural-gardens.js';
import { GREENERY_CLEARANCE, greeneryGroundMask, hardMeshQuery, hardPolygonNear, hardRasterNear } from './greenery-clearance.js';
import { RURAL_PLANT, RURAL_PALETTES, countryRoad, isLeonte, leonteCover, ruralEdge,
  ruralFlowers, wallAnchors, wallPlant, wallSeed } from './rural-greenery.js';

const CELL = 0.86;
const BIN = 16;
export const GREENERY_REFRESH = 6;
export const GREENERY_FADE = 13;
const HIGH_GREENERY_LIMITS = [16000, 620, 420, 400, 6200, 440, 190, 48, 260, 145];
const fineGreenery = tier => ({
  density: scale({ high: 1 }, tier),
  // Keep the ground-cover sampling footprint fixed to bound the per-refresh search.
  near: 36, far: 59, fine: 3,
  limits: HIGH_GREENERY_LIMITS.map(high => scale({ high }, tier)),
});

export const GREENERY_QUALITY = Object.freeze({
  low: { density: .34, near: 25, far: 41, fine: 0, limits: [2100, 130, 110, 110, 850, 90, 45, 12, 72, 32] },
  medium: { density: .67, near: 31, far: 51, fine: 1, limits: [6600, 310, 250, 240, 2800, 220, 100, 25, 144, 72] },
  high: fineGreenery('high'),
  ultra: fineGreenery('ultra'),
});

const OPEN = new Set([LC.GRASS, LC.PARK, LC.SCRUB, LC.CORK_OAK]);
const FOREST = new Set([LC.FOREST_MIXED, LC.FOREST_BROADLEAF, LC.FOREST_CONIFER]);
const HARD = new Set([LC.WATER, LC.SEA, LC.SALT_PAN, LC.SAND, LC.WETLAND,
  LC.PLAZA, LC.SPORTS, LC.RAILWAY, LC.AIRPORT, LC.INDUSTRIAL, LC.QUARRY]);
const HARD_AREA = new Set([AREA.WATER, AREA.SWIMMING_POOL, AREA.PLAZA, AREA.PARKING, AREA.PLAYGROUND,
  AREA.PITCH, AREA.BEACH, AREA.SAND, AREA.FOOTWAY_AREA, AREA.PIER, AREA.MARINA, AREA.ROAD_AREA,
  AREA.INDUSTRIAL_YARD, AREA.RAILWAY_YARD, AREA.SCHOOLYARD, AREA.CONSTRUCTION, AREA.SALT_PAN, AREA.ROCK]);
const CROP_AREA = new Set([AREA.FARMLAND, AREA.ORCHARD, AREA.VINEYARD]);

// Send only the features needed to distinguish narrow edges and planting beds
// within the coarse landcover cells. Roots are generated locally near the eye.
export function greeneryFeatures(tile) {
  const polygons = [];
  const lines = [];
  for (const { ring, holes, flags } of tile.buildings ?? []) {
    if (ring?.length >= 6 && !(flags & BF.UNDERGROUND)) polygons.push({ type: -1, rings: [ring, ...holes ?? []] });
  }
  for (const area of tile.areas ?? []) {
    const { id, cls, rings } = area;
    if (rings?.[0]?.length < 6 || !rings?.length) continue;
    const planting = mappedGarden(area, tile.zone);
    const type = HARD_AREA.has(cls) ? -1 : CROP_AREA.has(cls) ? -2 : planting ? 2 :
      cls === AREA.PARK || cls === AREA.GARDEN ? 1 : cls === AREA.FOREST ? 3 : 0;
    if (type) polygons.push({ type, rings, ...(planting && { id, planting }) });
    const edge = type === -2 ? 4 : cls === AREA.FOOTWAY_AREA ? 2 : 0;
    if (edge) for (const pts of rings) lines.push({ type: edge, pts, half: 0, left: 0, right: 0 });
  }
  for (const road of tile.roads ?? []) {
    if (road.flags & (RF.TUNNEL | RF.BRIDGE) || !road.pts?.length) continue;
    const wall = road.cls === ROAD.WALL || road.cls === ROAD.CITY_WALL;
    const kind = roadKind(road);
    if (!wall && !kind) continue;
    const walk = road.cls >= ROAD.PEDESTRIAN && road.cls <= ROAD.STEPS;
    const verge = road.cls >= ROAD.SECONDARY && road.cls <= ROAD.LINK;
    const half = wall ? Math.max(.25, (road.width || .5) / 2) : roadWidth(road, kind) / 2;
    const roadSidewalk = verge && road.cls < ROAD.PEDESTRIAN;
    lines.push({ type: wall ? 3 : walk ? 2 : verge ? 1 : 0, pts: road.pts, half,
      country: countryRoad(road.cls),
      left: roadSidewalk && hasSidewalk(road, 1) ? 2 : 0,
      right: roadSidewalk && hasSidewalk(road, -1) ? 2 : 0 });
  }
  const trees = [];
  for (const p of tile.points ?? []) if (p.kind === PT.TREE) trees.push(p.x, p.y);
  if (polygons.length || lines.length || trees.length) return { polygons, lines, trees: Float32Array.from(trees) };
}

function featureIndex(features, size) {
  const side = Math.ceil(size / BIN), bins = new Array(side * side);
  const index = v => Math.max(0, Math.min(side - 1, Math.floor(v / BIN)));
  function put(item, minX, minY, maxX, maxY) {
    for (let row = index(minY); row <= index(maxY); row++) {
      for (let col = index(minX); col <= index(maxX); col++) (bins[row * side + col] ??= []).push(item);
    }
  }
  for (const polygon of features?.polygons ?? []) {
    let x = Infinity, y = Infinity, u = -Infinity, v = -Infinity;
    const ring = polygon.rings[0];
    for (let i = 0; i < ring.length; i += 2) {
      x = Math.min(x, ring[i]); y = Math.min(y, ring[i + 1]);
      u = Math.max(u, ring[i]); v = Math.max(v, ring[i + 1]);
    }
    const pad = polygon.type === -1 ? 3 : 0;
    put(polygon, x - pad, y - pad, u + pad, v + pad);
  }
  for (const line of features?.lines ?? []) {
    const { pts, half, left, right, type, country } = line;
    const radius = half + Math.max(left, right) + 2.8;
    for (let i = type === 4 ? 0 : 2; i < pts.length; i += 2) {
      const j = (i - 2 + pts.length) % pts.length;
      const x = pts[j], y = pts[j + 1], dx = pts[i] - x, dy = pts[i + 1] - y, length = Math.hypot(dx, dy);
      if (length < .01) continue;
      const ux = dx / length, uy = dy / length;
      put({ x, y, ux, uy, length, half, left, right, type, country, closing: i === 0 }, Math.min(x, pts[i]) - radius,
        Math.min(y, pts[i + 1]) - radius, Math.max(x, pts[i]) + radius, Math.max(y, pts[i + 1]) + radius);
    }
  }
  const trees = features?.trees ?? [];
  for (let i = 0; i < trees.length; i += 2) {
    const x = trees[i], y = trees[i + 1];
    put({ x, y, tree: true }, x - 3, y - 3, x + 3, y + 3);
  }
  return (x, y) => bins[index(y) * side + index(x)];
}

export function greeneryTile(data, payload, wallModel, stride = 10) {
  if (data?.level !== 0 || !payload.terrain) return;
  const land = payload.landcover;
  if (!data.mask?.length && !land?.cls?.length) return;
  const grid = data.mask?.length ? data.mask : null;
  const { size, side } = data;
  const raw = payload.roads || payload.areas || payload.buildings;
  const ground = 'greeneryGround' in data ? data.greeneryGround : raw && greeneryGroundMask(payload);
  let features = 'greenery' in data ? data.greenery : raw && greeneryFeatures(payload);
  const infill = (payload.colliders ?? []).filter(collider => collider.ring?.length >= 6);
  if (infill.length) features = { ...features, polygons: [...features?.polygons ?? [],
    ...infill.map(({ ring, holes }) => ({ type: -1, rings: [ring, ...holes ?? []] }))] };
  const featuresAt = featureIndex(features, size), meshNear = hardMeshQuery(payload.meshes, size);
  return { ...data, sample: terrainSampler({ ...data, terrain: payload.terrain }),
    sintra: data.zone === 0 && isSintraForest(data.originX + size / 2, data.originY + size / 2),
    featuresAt,
    hardNear(x, y, radius) {
      if (hardRasterNear(size, ground, land, x, y, radius) || meshNear(x, y, radius)) return true;
      for (const item of featuresAt(x, y) ?? []) {
        if (item.rings) {
          if (item.type === -1 && hardPolygonNear(item.rings, x, y, radius)) return true;
        } else if (!item.tree && item.type !== 3 && item.type !== 4) {
          const dx = x - item.x, dy = y - item.y;
          const along = dx * item.ux + dy * item.uy, lateral = dy * item.ux - dx * item.uy;
          const reach = item.half + (lateral > 0 ? item.left : item.right) + radius;
          if (lateral ** 2 + Math.max(-along, 0, along - item.length) ** 2 <= reach ** 2) return true;
        }
      }
      return false;
    },
    walls: wallModel === undefined ? [] : wallAnchors(data, wallModel, stride),
    gardenPaths: features?.polygons?.some(p => p.type === 1 || p.type === 2) ?
      features.lines?.filter(line => line.type === 2) ?? [] : [],
    beds: features?.polygons?.filter(p => p.planting === 2) ?? [],
    coverAt(x, y) {
      const i = grid ? 4 * (Math.floor(y / size * side) * side + Math.floor(x / size * side)) : 0;
      const lc = land?.cls?.length ? land.cls[Math.floor(y / size * land.n) * land.n + Math.floor(x / size * land.n)] :
        grid?.[i];
      return [lc, grid?.[i + 1]];
    } };
}

// Green swards, regional summer grasses and shade plants use linear pigments.
export const PLANT = Object.freeze({
  LAWN: 0, MEADOW: 1, LUSH: 2, DRY: 3, VERGE: 4, SHADE: 5,
  DAISY: 6, CLOVER: 7, MEADOW_FLOWER: 8, ROCKROSE: 9, LAVENDER: 10,
  HEATHER: 11, GORSE: 12, BED_CREAM: 13, FERN: 14, BED_CORAL: 15, BED_VIOLET: 16,
  ...RURAL_PLANT,
  CLIPPED_HEDGE: 27, OLEANDER: 28, HIBISCUS: 29, HYDRANGEA: 30, ROSE: 31,
});
const P = PLANT;
export const PALETTES = [
  [.167, .275, .082], [.191, .271, .091], [.133, .285, .067], [.40, .31, .123], [.228, .24, .085],
  [.105, .205, .058], [.94, .898, .717], [.79, .40, .62], [.80, .66, .163], [.91, .86, .72],
  [.50, .27, .73], [.54, .23, .42], [.93, .69, .078], [.89, .78, .54], [.089, .241, .045], [.77, .23, .17], [.59, .25, .48],
  ...RURAL_PALETTES,
  [.082, .179, .040], [.76, .27, .38], [.83, .137, .085], [.37, .52, .87], [.78, .22, .37],
];
const dry = biome => biome === BIOME.ALENTEJO || biome === BIOME.ALGARVE;
const lush = biome => biome === BIOME.MINHO || biome === BIOME.AZORES;

export function sward(lc, cover, biome, park, woods, verge, season) {
  if (park && !woods) return [P.LAWN, .85, .105];
  if (woods) return [P.SHADE, .22, .21];
  if (cover === COVER.MONTADO || cover === COVER.HOLM_OAK || lc === LC.CORK_OAK) {
    return [season >= .38 && season <= .79 ? P.DRY : P.MEADOW, .51, .38];
  }
  if (cover === COVER.GRASS || OPEN.has(lc) || verge) {
    if (biome === BIOME.ALGARVE) return [P.VERGE, .28, .27];
    if (lush(biome)) return [P.LUSH, .88, .32];
    if (dry(biome) && season >= .38 && season <= .79) return [P.DRY, .55, .40];
    return [P.MEADOW, .69, .30];
  }
}

export function greeneryReach(quality, seed) {
  const { near, far } = GREENERY_QUALITY[quality] ?? GREENERY_QUALITY.high;
  return near + (far - near) * seed;
}

export function greeneryFade(distance, reach) {
  const t = Math.max(0, Math.min(1, (distance - (reach - GREENERY_FADE)) / GREENERY_FADE));
  return 1 - t * t * (3 - 2 * t);
}

const bloom = (season, start, end) => Math.max(0, Math.min(1, (season - start) / .04, (end - season) / .055));
function planting(x, y, tile, season, seed, patch, rural, wall = false, urban = true) {
  const [lc, cover] = tile.coverAt(x, y);
  if (HARD.has(lc)) return;
  let park = lc === LC.PARK, bed = 0, woods = FOREST.has(lc) || CLOSED_CANOPY.has(cover);
  let edge = Infinity, form = 0, underTree = false, crop = false, country = false;
  for (const item of tile.featuresAt(x, y) ?? []) {
    if (item.rings) {
      if (!contains(item.rings, x, y)) continue;
      if (item.type === -1) return;
      if (item.type === -2) crop = true;
      if (item.type === 3) woods = true;
      if (item.type === 1 || item.type === 2) park = true;
      if (item.planting && (urban || item.planting !== 3)) bed = Math.max(bed, item.planting);
    } else if (item.tree) {
      const d = (item.x - x) ** 2 + (item.y - y) ** 2;
      if (d < .32 ** 2) return;
      underTree ||= d < 2.7 ** 2;
    } else {
      if (item.closing && (!rural || tile.zone !== 0)) continue;
      const dx = x - item.x, dy = y - item.y, along = dx * item.ux + dy * item.uy;
      const lateral = dy * item.ux - dx * item.uy;
      const gap = Math.hypot(lateral, Math.max(-along, 0, along - item.length)) -
        item.half - (lateral > 0 ? item.left : item.right);
      if (item.type !== 4 && !(wall && item.type === 3) && gap < (item.type === 2 ? .54 : .28)) return;
      if (item.type && gap < edge) {
        edge = gap; form = item.type; country = item.country;
      }
    }
  }
  if (wall) return !park && (!crop || cover === COVER.GRASS || cover === COVER.SCRUB) &&
    lc !== LC.ROAD_SURFACE && lc !== LC.BUILTUP;
  const bank = rural && ruralEdge(tile, { lc, cover, park, crop, woods, edge, form, country });
  const verge = edge < 2.5;
  if (lc === LC.ROAD_SURFACE && !(edge < .95 && form > 0 && form < 4)) return;
  const town = lc === LC.BUILTUP || lc === LC.RESIDENTIAL;
  // The rural residential raster in Minho can span entire unsealed plots.
  // Give clearings a discontinuous sward while masking mapped structures.
  const clearMinho = lc === LC.RESIDENTIAL && tile.biome === BIOME.MINHO && patch > .31;
  if (crop && !park && cover !== COVER.MONTADO && cover !== COVER.HOLM_OAK &&
      !(lc === LC.FARMLAND && cover === COVER.GRASS)) return;
  if ((crop || lc === LC.FARMLAND || lc === LC.VINEYARD || lc === LC.ORCHARD || lc === LC.OLIVE_GROVE) &&
      !park && cover !== COVER.GRASS && cover !== COVER.MONTADO && cover !== COVER.HOLM_OAK) return;
  if (!park && !woods && !OPEN.has(lc) && cover !== COVER.GRASS && cover !== COVER.MONTADO &&
      cover !== COVER.HOLM_OAK && !(verge && (town || lc === LC.DEFAULT || lc === LC.ROAD_SURFACE)) && !clearMinho) return;
  const style = sward(clearMinho ? LC.GRASS : lc, cover, tile.biome, park, woods, verge, season);
  if (!style) return;
  if (bed === 3 && patch < .66) bed = 0;
  let [kind, density, height] = style, batch = 0, width = height * 1.65;
  // The mapped humid Geres stands have grassy openings between the ferns.
  // Keep the dry pine litter farther south in its existing sparse pattern.
  if (kind === P.SHADE && tile.biome === BIOME.MINHO && cover === COVER.HUMID_FOREST) {
    density = .38 + patch * .21;
    width *= 1.19;
  }
  let flowers = 0;
  if (bed && !woods) {
    const drift = hash32(Math.floor((tile.originX + x) / 1.14), Math.floor((tile.originY + y) / 1.14), 718) / 4294967296;
    kind = drift + seed * .34 < .58 ? P.BED_CREAM : drift > .69 ? P.BED_VIOLET : P.BED_CORAL;
    flowers = kind === P.BED_CREAM ? bloom(season, .16, .69) :
      kind === P.BED_CORAL ? bloom(season, .28, .81) : bloom(season, .30, .71);
    batch = 1;
    height = .20 + drift * .24;
    width = .28 + drift * .11;
    density = bed === 2 ? Math.min(.95, .19 + drift * .93) : .19 + drift * .46;
  } else if (park && !woods) {
    if (underTree || form === 2 && edge < 2.7 || patch > .52 && seed < .15) {
      flowers = bloom(season, .17, .81);
      kind = patch < .78 ? P.DAISY : P.CLOVER;
      batch = 1; height = .17; width = .25;
      density = (underTree ? .55 : .74) * flowers;
    }
  } else if ((woods && (tile.sintra || tile.biome === BIOME.MADEIRA || cover === COVER.HUMID_FOREST ||
      cover === COVER.LAUREL || cover === COVER.CRYPTOMERIA || park) ||
      tile.biome === BIOME.MADEIRA && lc === LC.SCRUB) && patch > .40 && seed < .30) {
    kind = P.FERN; batch = 3; height = .52; width = 1.15; density = .84;
  } else if (!woods && (verge || patch > .54) && seed < .27) {
    if (dry(tile.biome)) {
      kind = patch > .76 ? P.LAVENDER : P.ROCKROSE;
      flowers = kind === P.LAVENDER ? bloom(season, .29, .75) : bloom(season, .22, .58);
    } else if (!park && (tile.biome === BIOME.MINHO || tile.biome === BIOME.TRAS_OS_MONTES ||
        tile.biome === BIOME.BEIRAS) && patch > .64) {
      kind = patch > .80 ? P.HEATHER : P.GORSE;
      flowers = kind === P.HEATHER ? bloom(season, .38, .84) : bloom(season, .12, .58);
    } else {
      kind = patch < .50 ? P.DAISY : P.MEADOW_FLOWER;
      flowers = bloom(season, .17, .79);
    }
    batch = (kind >= P.ROCKROSE && kind <= P.GORSE) ? 2 : 1;
    height = batch === 2 ? .49 : .28; width = batch === 2 ? .94 : .38;
    density = batch === 2 ? .43 : .65 * flowers;
  }
  if ((town || lc === LC.ROAD_SURFACE) && !park && (!clearMinho || verge)) {
    const southVerge = tile.biome === BIOME.ALGARVE && form > 0 && form < 3;
    const outer = form === 3 ? 1.05 : southVerge ? 1.4 + patch * .73 : .86;
    if (edge > outer) return;
    density *= southVerge ? .62 : .36;
    height = Math.min(height, .22);
    width = Math.min(width, .34);
  }
  if (clearMinho && !verge && !woods) density *= .64;
  if (bank && dry(tile.biome) && season >= .49 && season <= .70 && batch <= 1) {
    kind = P.DRY; batch = 0; flowers = 0;
    height = .28 + .15 * patch; width = .55; density = Math.max(.52, density);
  }
  return { kind, density, batch, height, width, flowers, bed, bank, meadow: !park && !crop && leonteCover(lc, cover),
    pineFloor: kind === P.SHADE && cover === COVER.PINE };
}

export function planGreenery(...input) {
  const plan = greeneryPlan(...input);
  for (;;) {
    const { done, value } = plan.next();
    if (done) return value;
  }
}

/** The same plan in short steps: it yields after every row of roots so that a caller can spread it over frames. */
export function* greeneryPlan(tiles, eye, qualityName, season, { rural = true, clearance = true, urban = true, shrubs = true } = {}) {
  const quality = GREENERY_QUALITY[qualityName] ?? GREENERY_QUALITY.high;
  const radius = quality.far + GREENERY_REFRESH;
  // Extra independent roots preserve the density ratio between cover types.
  const layers = Math.ceil(quality.density);
  const probability = quality.density / layers;
  const groups = quality.limits.map(() => []);
  const gradient = [0, 0];
  const entries = [...tiles];
  const tileKey = (zone, x, y) => zone + '/' + x + '/' + y;
  const resident = clearance ? new Set(entries.map(t => tileKey(t.zone, t.originX, t.originY))) : null;
  for (const tile of entries) {
    if (tile.zone !== eye.zone) continue;
    const { originX, originY, size } = tile;
    if (eye.e + radius <= originX || eye.e - radius >= originX + size ||
        eye.n + radius <= originY || eye.n - radius >= originY + size) continue;
    const minX = Math.floor(Math.max(originX, eye.e - radius) / CELL);
    const maxX = Math.ceil(Math.min(originX + size, eye.e + radius) / CELL);
    const minY = Math.floor(Math.max(originY, eye.n - radius) / CELL);
    const maxY = Math.ceil(Math.min(originY + size, eye.n + radius) / CELL);
    const leonte = rural && isLeonte(tile, eye.e, eye.n) && eye.h > 480 && season >= .24 && season <= .77;
    const neighbours = clearance ? entries.filter(t => t !== tile && t.zone === tile.zone &&
      t.originX <= originX + size && t.originX + t.size >= originX &&
      t.originY <= originY + size && t.originY + t.size >= originY) : [];
    for (let row = minY; row < maxY; row++) for (let col = minX; col < maxX; col++) {
      for (let layer = 0; layer < layers; layer++) {
        for (let pass = 0; pass <= quality.fine; pass++) addRoot(col, row, pass, layer);
      }
      if ((col - minX) % 16 === 15) yield;
    }
    if (leonte) carpet();
    if (rural && tile.walls?.length) for (const wall of tile.walls) adornWall(wall);
    if (urban && tile.gardenPaths?.length) for (const path of tile.gardenPaths) plantPath(path);

    function submit(index, site) {
      if (clearance) {
        // Include lateral growth and sway in addition to the clear strip.
        // The sprawling Leonte carpet can sweep nearly its full span.
        const radius = GREENERY_CLEARANCE + (index === 4 ? 1 : .75) * Math.max(site.width, site.depth ?? 0);
        const x = site.e - originX, y = site.n - originY;
        if (tile.hardNear(x, y, radius)) return;
        const acrossX = x < radius ? -1 : x + radius > size ? 1 : 0;
        const acrossY = y < radius ? -1 : y + radius > size ? 1 : 0;
        if (acrossX || acrossY) {
          // Wait for the adjacent cover before claiming this margin.
          const known = (u, v) => resident.has(tileKey(tile.zone, originX + u * size, originY + v * size));
          if (acrossX && !known(acrossX, 0) || acrossY && !known(0, acrossY) ||
              acrossX && acrossY && !known(acrossX, acrossY) ||
              neighbours.some(t => t.hardNear(site.e - t.originX, site.n - t.originY, radius))) return;
        }
      }
      groups[index].push(site);
    }

    function plantPath(path) {
      const { pts, half } = path;
      const south = dry(tile.biome) || tile.zone === 0 && originY < -38000;
      const range = Math.min(quality.far, 47) + GREENERY_REFRESH;
      const near = (x, y) => (originX + x - eye.e) ** 2 + (originY + y - eye.n) ** 2 < range ** 2;
      for (let i = 2; i < pts.length; i += 2) {
        const x = pts[i - 2], y = pts[i - 1], dx = pts[i] - x, dy = pts[i + 1] - y, length = Math.hypot(dx, dy);
        if (length < 1.1) continue;
        const c = dx / length, s = dy / length, yaw = Math.atan2(s, c);
        const station = (originX + x) * c + (originY + y) * s;
        const pitch = .74;
        for (let k = Math.ceil(station / pitch); k * pitch < station + length; k++) {
          const offset = k * pitch - station;
          const u = x + offset * c, v = y + offset * s;
          if (!near(u, v)) continue;
          for (const sign of [-1, 1]) {
            const hash = hash32(Math.round((originX + u) * 3), Math.round((originY + v) * 3), sign, 411);
            const seed = hash / 4294967296;
            // Repeat the same treatment for several metres along a walk.
            const lengthBand = Math.floor(k / 12);
            const drift = hash32(lengthBand, Math.floor(((originY + y) * c - (originX + x) * s) / 5), sign, 913) / 4294967296;
            if (drift < .42 || drift > .77 && (k % 4 !== 0 || seed > probability)) continue;
            const hedge = drift <= .77;
            const gap = half + (hedge ? 1.30 + .16 * drift : 1.75 + .44 * drift);
            const px = u - sign * s * gap, py = v + sign * c * gap;
            if (px < 0 || px >= size || py < 0 || py >= size) continue;
            let mapped = false, obstructed = false;
            for (const item of tile.featuresAt(px, py) ?? []) {
              if (item.rings && contains(item.rings, px, py)) {
                if (item.type === 3 || item.type === -2 || item.type === -1) obstructed = true;
                if ((item.type === 1 || item.type === 2) && !item.planting) mapped = true;
              }
              if (item.tree && (px - item.x) ** 2 + (py - item.y) ** 2 < 1.25 ** 2) obstructed = true;
            }
            if (!mapped || obstructed || tile.beds.some(bed => contains(bed.rings, px, py))) continue;
            const ground = tile.sample(px, py, gradient);
            if (gradient[0] ** 2 + gradient[1] ** 2 > .55 ** 2) continue;
            const e = originX + px, n = originY + py, h = ground - .035;
            const distance2 = (e - eye.e) ** 2 + (n - eye.n) ** 2 + (h - eye.h) ** 2;
            if (distance2 >= range * range) continue;
            const kind = hedge ? P.CLIPPED_HEDGE :
              south ? (drift < .9 ? P.OLEANDER : P.HIBISCUS) : P.HYDRANGEA;
            const flowers = hedge ? 0 : kind === P.HYDRANGEA ? bloom(season, .36, .76) :
              kind === P.HIBISCUS ? bloom(season, .36, .85) : bloom(season, .31, .87);
            // A sheared hedge follows the ground along the walk: each segment spans the two
            // heights its neighbours also use, and a run of segments shares one tint.
            const from = hedge ? tile.sample(px - c * pitch / 2, py - s * pitch / 2) : 0;
            const to = hedge ? tile.sample(px + c * pitch / 2, py + s * pitch / 2) : 0;
            submit(hedge ? 8 : 9, { kind, e, n, h, hash, distance2, seed,
              reach: range - GREENERY_REFRESH, yaw: hedge ? yaw : seed * 6.28, flowers,
              width: hedge ? .81 : 1.14 + seed * .34, depth: hedge ? .67 : .96 + seed * .15,
              height: hedge ? .51 + .052 * drift : .62 + .24 * seed,
              ...(hedge && { slope: (to - from) / pitch, level: (from + to) / 2 - .035, run: drift }) });
          }
        }
      }
    }

    function carpet() {
      const step = .43, reach = qualityName === 'low' ? 23 : qualityName === 'medium' ? 30 : 35;
      const range = reach + GREENERY_REFRESH;
      const x0 = Math.floor(Math.max(originX, eye.e - range) / step);
      const y0 = Math.floor(Math.max(originY, eye.n - range) / step);
      const x1 = Math.ceil(Math.min(originX + size, eye.e + range) / step);
      const y1 = Math.ceil(Math.min(originY + size, eye.n + range) / step);
      for (let row = y0; row < y1; row++) for (let col = x0; col < x1; col++) {
        const hash = hash32(col, row, 265);
        const seed = ((hash >>> 16) & 255) / 255;
        if ((hash >>> 24) / 256 > .92 * probability) continue;
        const e = (col + .11 + .78 * (hash & 255) / 255) * step;
        const n = (row + .11 + .78 * ((hash >>> 8) & 255) / 255) * step;
        const x = e - originX, y = n - originY;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const flat = (e - eye.e) ** 2 + (n - eye.n) ** 2;
        const localReach = reach - seed * 8;
        if (flat >= (localReach + GREENERY_REFRESH) ** 2 || !leonteCover(...tile.coverAt(x, y))) continue;
        const patch = hash32(Math.floor(e / 2.8), Math.floor(n / 2.8), 993) / 4294967296;
        if (!planting(x, y, tile, season, seed, patch, false)?.meadow) continue;
        const h = tile.sample(x, y, gradient);
        const distance2 = flat + (h - eye.h) ** 2;
        if (distance2 >= (localReach + GREENERY_REFRESH) ** 2 || gradient[0] ** 2 + gradient[1] ** 2 > .94 ** 2) continue;
        submit(4, { e, n, h: h - .016, hash, distance2, seed, reach: localReach, kind: P.LEONTE_GRASS,
          width: .56 + seed * .34, height: .10 + patch * .13 + seed * .065, flowers: 0, yaw: seed * 6.28 });
      }
    }

    function adornWall(wall) {
      const c = Math.cos(wall.yaw), s = Math.sin(wall.yaw);
      if (Math.hypot(originX + wall.x - eye.e, originY + wall.y - eye.n) > 55 + wall.length / 2) return;
      const steps = Math.max(1, Math.floor(wall.length / 1.85));
      for (let i = 0; i < steps; i++) {
        const offset = wall.length * ((i + .5) / steps - .5);
        const x = wall.x + offset * c, y = wall.y + offset * s;
        for (const sign of [-1, 1]) {
          const hash = wallSeed(tile, x, y, sign), seed = hash / 4294967296;
          if ((hash & 255) / 256 >= probability) continue;
          const p = wallPlant(tile, wall, seed);
          if (!p) continue;
          const u = x - sign * p.gap * s, v = y + sign * p.gap * c;
          if (u < 0 || v < 0 || u >= size || v >= size || !planting(u, v, tile, season, seed, seed, false, true)) continue;
          const h = (p.onWall ? wall.h + offset * wall.grade : tile.sample(u, v)) + p.lift;
          const e = originX + u, n = originY + v;
          const distance2 = (e - eye.e) ** 2 + (n - eye.n) ** 2 + (h - eye.h) ** 2;
          if (distance2 >= (p.reach + GREENERY_REFRESH) ** 2) continue;
          submit(p.batch, { e, n, h, hash, seed, distance2, reach: p.reach, kind: p.kind,
            width: p.width, height: p.height, depth: p.depth, flowers: 0, yaw: wall.yaw, wall: true });
        }
      }
    }

    function addRoot(col, row, pass, layer) {
      const fine = pass > 0;
      if (fine && ((col + .5) * CELL - eye.e) ** 2 + ((row + .5) * CELL - eye.n) ** 2 > 41 ** 2) return;
      const hash = hash32(col, row, tile.zone, 357 + pass * 131 + layer * 827);
      const x = (col + .1 + .8 * (hash & 255) / 255) * CELL - originX;
      const y = (row + .1 + .8 * ((hash >>> 8) & 255) / 255) * CELL - originY;
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      const e = originX + x, n = originY + y, flat = (e - eye.e) ** 2 + (n - eye.n) ** 2;
      const seed = ((hash >>> 16) & 255) / 255;
      const reach = pass === 3 ? 18 + seed * 7 : fine ? 22 + seed * 12 : greeneryReach(qualityName, seed);
      if (flat >= (reach + GREENERY_REFRESH) ** 2) return;
      const patch = hash32(Math.floor(e / 5.7), Math.floor(n / 5.7), tile.zone) / 4294967296;
      const style = planting(x, y, tile, season, seed, patch, rural, false, urban);
      if (!style) return;
      if (!fine && (style.bank || leonte && style.meadow) || pass === 1 && style.bank) {
        const stem = ruralFlowers({ biome: tile.biome, season, patch, seed, bank: style.bank, meadow: leonte });
        const chance = hash32(hash, 27) / 4294967296;
        const h = tile.sample(x, y, gradient);
        const distance2 = flat + (h - eye.h) ** 2;
        const short = Math.min(reach, 39 + 5 * seed);
        if (stem && chance < stem.density * probability && distance2 < (short + GREENERY_REFRESH) ** 2 &&
            gradient[0] ** 2 + gradient[1] ** 2 < .83 ** 2) {
          submit(5, { e, n, h: h - .018, hash, seed, distance2, reach: short, kind: stem.kind,
            width: stem.width, height: stem.height, flowers: stem.flowers, yaw: seed * 6.28 });
        }
        const meadowEdge = leonte && style.meadow && [[-5, 0], [5, 0], [0, -5], [0, 5]].some(([u, v]) =>
          x + u >= 0 && y + v >= 0 && x + u < size && y + v < size &&
          tile.coverAt(x + u, y + v)[0] !== tile.coverAt(x, y)[0]);
        if (!fine && (meadowEdge || style.bank?.moist && style.bank.edge > 1.15) && patch > .60 && seed < .31 &&
            chance < .72 * probability && distance2 < 40 ** 2 &&
            gradient[0] ** 2 + gradient[1] ** 2 < 1.05 ** 2) {
          const fern = !meadowEdge && patch > .83 ? { kind: P.BRAMBLE, batch: 6 } : { kind: P.FERN, batch: 3 };
          submit(fern.batch, { e, n, h: h - .031, hash, seed, distance2, reach: 34, kind: fern.kind,
            width: 1.10 + seed * .48, height: .68, flowers: 0, yaw: patch * 6.28 });
        }
      }
      if (fine && (style.pineFloor || style.batch !== 0 && !style.bed)) return;
      const density = fine && style.kind === P.VERGE ? Math.max(.45, style.density) : style.density;
      if ((hash >>> 24) / 256 >= density * probability) return;
      const ground = tile.sample(x, y, gradient);
      const distance2 = flat + (ground - eye.h) ** 2;
      const maxSlope = style.kind === P.FERN ? 1.48 : .84;
      if (distance2 >= (reach + GREENERY_REFRESH) ** 2 || gradient[0] ** 2 + gradient[1] ** 2 > maxSlope ** 2) return;
      if (urban && ((!fine && style.bed >= 2 && seed > .71) || (pass === 1 && style.bed === 2 && seed > .90))) {
        submit(9, { e, n, h: ground + (style.bed === 2 ? .040 : -.020), hash, distance2, seed, reach: Math.min(reach, 44),
          kind: P.ROSE, width: .44 + seed * .30, height: .42 + seed * .30,
          flowers: bloom(season, .23, .79), yaw: seed * 6.28 });
      }
      // Ground cover replaces the low wild shrubs when it is enabled.
      if (!shrubs && style.batch === 2 && !style.bed) return;
      const variation = .68 + .59 * seed;
      const grass = style.batch === 0;
      submit(style.batch, { e, n, h: ground + (style.bed === 2 ? .049 : -.024), hash, distance2, seed, reach,
        kind: style.kind, fine, bed: style.bed,
        height: style.height * (style.kind === P.LAWN ? .94 + .12 * seed : variation) *
          (grass && style.kind !== P.LAWN && !style.pineFloor ? fine ? .57 : .78 : 1),
        width: style.width * variation * (grass && fine ? .65 : 1), flowers: style.flowers, yaw: (1 + hash % 509) * .01234 });
    }
  }
  for (const [i, group] of groups.entries()) {
    if (group.length > quality.limits[i]) {
      group.sort((a, b) => a.distance2 - b.distance2 || a.hash - b.hash || a.e - b.e || a.n - b.n);
      group.length = quality.limits[i];
      // Fade to zero before the first omitted stem can come into range
      // during movement between two selection anchors.
      const cutoff = Math.max(0, Math.sqrt(group.at(-1).distance2) - GREENERY_REFRESH);
      for (const site of group) site.reach = Math.min(site.reach, cutoff);
    }
  }
  return groups;
}

