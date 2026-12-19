import { ARCH, BF, LC, PLACE, PT, ROAD, RF, STYLE } from '../../shared/enums.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { styleAt } from '../../shared/regions.js';
import { boundsOf, entirelySettled, obstacleIndex, rectangle } from '../buildings/infill-clearance.js';
import { urbanCentresForTile } from '../buildings/urban-infill.js';
import { inPolygon } from '../engine/collision.js';
import { lateralX, lateralY, offsetPolyline } from '../ground/lines.js';
import { SIDEWALK_WIDTH } from '../ground/roads.js';
import { hasSidewalk, roadKind, roadWidth } from '../ground/styles.js';
import { terrainSampler, tileSize } from '../ground/terrain.js';
import { HORTA_DEPTH, HORTA_MODELS, HORTA_WIDTH } from './hortas.js';

export const YARD_MODELS = Object.freeze(['olive', 'fig', 'orange', 'lemon', 'ramada']);
const HOMES = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.POMBALINE_BLOCK, ARCH.ART_DECO_APARTMENT,
  ARCH.MODERN_APARTMENT, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.TERRACED_HOUSE]);
const isSettled = lc => lc === LC.BUILTUP || lc === LC.RESIDENTIAL;
const BIN = 32;
const PLOT_CAPS = [9, 3, 0];
const PLOT_OFFSETS = [0, -.34, .34];

function hortaRegion(style) {
  if (style === STYLE.MINHO_GRANITE || style === STYLE.PORTO_HISTORIC || style === STYLE.PORTO_MODERN ||
      style === STYLE.TRAS_OS_MONTES) return 'north';
  return style === STYLE.ALGARVE || style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC
    ? 'south' : 'centre';
}

function profile(style, rank) {
  const vines = style === STYLE.MINHO_GRANITE || style === STYLE.PORTO_HISTORIC || style === STYLE.PORTO_MODERN;
  const citrus = style === STYLE.ALGARVE || style === STYLE.MADEIRA;
  const south = style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC || style === STYLE.OESTE_RIBATEJO;
  const mix = vines ? [24, 34, 15, 7] : citrus ? [20, 19, 38, 23] :
    south ? [38, 29, 22, 11] : [46, 39, 10, 5];
  return { mix, density: [vines ? .46 : .40, .25, .16][rank], cap: [48, 28, 16][rank] };
}

function settlementRank(tile, centres, x, y) {
  let distance = 320 ** 2, rank = 0;
  for (const [, east, north, kind] of centres) {
    const d = (east - tile.originX - x) ** 2 + (north - tile.originY - y) ** 2;
    if (d >= distance) continue;
    distance = d;
    rank = kind;
  }
  if (distance < 320 ** 2) return rank;
  for (const point of tile.points ?? []) {
    if (point.kind !== PT.PLACE_LABEL || point.attr < PLACE.CITY || point.attr > PLACE.HAMLET) continue;
    const d = (point.x - x) ** 2 + (point.y - y) ** 2;
    if (d >= distance) continue;
    distance = d;
    rank = point.attr === PLACE.CITY ? 2 : point.attr === PLACE.TOWN ? 1 : 0;
  }
  return rank;
}

function yardObstacles(tile, options, size, candidates) {
  const obstacles = obstacleIndex(size);
  const streets = new Map();
  const rows = Math.ceil(size / BIN);
  const key = (i, j) => i + j * rows;
  const reach = 33;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { bounds } of candidates) {
    minX = Math.min(minX, bounds.minX - reach);
    minY = Math.min(minY, bounds.minY - reach);
    maxX = Math.max(maxX, bounds.maxX + reach);
    maxY = Math.max(maxY, bounds.maxY + reach);
  }
  function roadMayReach(pts, dx, dy, margin) {
    let west = false, south = false, east = false, north = false;
    for (let i = 0; i + 1 < (pts?.length ?? 0); i += 2) {
      const x = pts[i] + dx, y = pts[i + 1] + dy;
      west ||= x >= minX - margin;
      south ||= y >= minY - margin;
      east ||= x <= maxX + margin;
      north ||= y <= maxY + margin;
      if (west && south && east && north) return true;
    }
    return false;
  }
  const translate = (ring, dx, dy) => dx || dy ? ring.map((value, i) => value + (i % 2 ? dy : dx)) : ring;
  function add(building, dx = 0, dy = 0) {
    if (!building.ring) return;
    obstacles.add(translate(building.ring, dx, dy), (building.holes ?? []).map(hole => translate(hole, dx, dy)));
  }
  function features(source, dx, dy) {
    for (const building of source.buildings ?? []) add(building, dx, dy);
    for (const { rings } of source.areas ?? []) {
      if (rings?.[0]) obstacles.add(translate(rings[0], dx, dy), rings.slice(1).map(ring => translate(ring, dx, dy)));
    }
    for (const point of source.points ?? []) {
      if (point.kind === PT.TREE && Number.isFinite(point.x + point.y)) {
        obstacles.add(rectangle(point.x + dx, point.y + dy, 1, 0, 3.2, 3.2).ring);
      }
    }
    for (const road of source.roads ?? []) {
      const kind = roadKind(road);
      if (!kind && road.cls !== ROAD.WALL && road.cls !== ROAD.CITY_WALL && !road.landmarkId) continue;
      const extra = kind === 'rail' || kind === 'tram' ? .48 : 0;
      const half = kind ? roadWidth(road, kind) / 2 + extra : .45;
      const left = half + (hasSidewalk(road, 1) ? SIDEWALK_WIDTH : 0);
      const right = half + (hasSidewalk(road, -1) ? SIDEWALK_WIDTH : 0);
      if (!roadMayReach(road.pts, dx, dy, Math.max(left, right) * 2)) continue;
      const path = offsetPolyline(road.pts, road.z, Math.max(left, right));
      for (let i = 1; i < path.sections.length; i++) {
        const a = path.sections[i - 1], b = path.sections[i];
        obstacles.add([lateralX(a, -right) + dx, lateralY(a, -right) + dy,
          lateralX(b, -right) + dx, lateralY(b, -right) + dy,
          lateralX(b, left) + dx, lateralY(b, left) + dy,
          lateralX(a, left) + dx, lateralY(a, left) + dy], [], .25);
      }
      if (kind !== 'road' || road.flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE) || road.layer) continue;
      for (let i = 0; i + 1 < path.points.length; i++) {
        const a = path.points[i], b = path.points[i + 1];
        const ax = a.x + dx, ay = a.y + dy, bx = b.x + dx, by = b.y + dy;
        const ux = bx - ax, uy = by - ay, length2 = ux * ux + uy * uy;
        if (!(length2 > 0)) continue;
        const segment = { ax, ay, ux, uy, length2, half };
        const pad = 30 + half;
        for (let j = Math.max(0, Math.floor((Math.min(ay, by) - pad) / BIN));
          j <= Math.min(rows - 1, Math.floor((Math.max(ay, by) + pad) / BIN)); j++) {
          for (let k = Math.max(0, Math.floor((Math.min(ax, bx) - pad) / BIN));
            k <= Math.min(rows - 1, Math.floor((Math.max(ax, bx) + pad) / BIN)); k++) {
            const id = key(k, j);
            let bucket = streets.get(id);
            if (!bucket) streets.set(id, bucket = []);
            bucket.push(segment);
          }
        }
      }
    }
  }
  features(tile, 0, 0);
  for (const other of options.neighbours ?? []) {
    if (other.zone !== tile.zone || other.level !== 0 || other.x === tile.x && other.y === tile.y) continue;
    const dx = other.originX - tile.originX, dy = other.originY - tile.originY;
    if (Math.abs(dx) <= size && Math.abs(dy) <= size) features(other, dx, dy);
  }
  for (const building of options.landmarkFootprints ?? []) add(building);
  for (const building of options.infillPlan ?? []) add(building);
  return { obstacles, streetsAt: (x, y) => streets.get(key(Math.floor(x / BIN), Math.floor(y / BIN))) ?? [] };
}

function rearEdge(ring, x, y, streets) {
  let best = 30, east = 0, north = 0;
  for (const { ax, ay, ux, uy, length2, half } of streets) {
    const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / length2));
    const dx = x - ax - t * ux, dy = y - ay - t * uy, distance = Math.hypot(dx, dy);
    if (distance <= half || distance - half >= best) continue;
    best = distance - half;
    east = dx / distance;
    north = dy / distance;
  }
  let edge, score = 0;
  let area = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    area += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
  }
  const turn = Math.sign(area);
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const dx = ring[i] - ring[j], dy = ring[i + 1] - ring[j + 1], width = Math.hypot(dx, dy);
    if (width < 2.6) continue;
    const nx = turn * dy / width, ny = -turn * dx / width;
    const alignment = nx * east + ny * north;
    if (alignment < .64 || alignment * width <= score) continue;
    score = alignment * width;
    edge = { x: (ring[i] + ring[j]) / 2, y: (ring[i + 1] + ring[j + 1]) / 2,
      ux: dx / width, uy: dy / width, nx, ny };
  }
  return edge;
}

function yardEdge(yard) {
  const { ring, back } = yard;
  const a = back * 2, b = (a + 2) % 8, c = (a + 4) % 8;
  const dx = ring[b] - ring[a], dy = ring[b + 1] - ring[a + 1];
  const width = Math.hypot(dx, dy), depth = Math.hypot(ring[c] - ring[b], ring[c + 1] - ring[b + 1]);
  if (!(width > 0 && depth > 0)) return;
  return { x: (ring[0] + ring[4]) / 2, y: (ring[1] + ring[5]) / 2,
    ux: dx / width, uy: dy / width, nx: -dy / width, ny: dx / width, width, depth };
}

function fitsYard(box, yard, size, grid, obstacles) {
  // Mapped homes without recorded yards keep a halo margin against footprints
  // owned by a neighbour. The infill planner has already reserved its own yards.
  const margin = yard ? .1 : 24;
  return box.minX >= margin && box.minY >= margin && box.maxX <= size - margin && box.maxY <= size - margin &&
    entirelySettled(box, grid, isSettled) && !obstacles.conflicts(box) &&
    (!yard || [0, 2, 4, 6].every(i => inPolygon(yard.ring, [], box.ring[i], box.ring[i + 1])));
}

function plotGrade(box, sample) {
  const { x, y, ux, uy, u, v } = box;
  const z = sample(x, y);
  const east = sample(x + ux * u, y + uy * u) - z;
  const side = sample(x - uy * v, y + ux * v) - z;
  const rise = east * 2 / HORTA_WIDTH, depthRise = -side * 2 / HORTA_DEPTH;
  if (!Number.isFinite(z + rise + depthRise) || Math.hypot(east / u, side / v) > .25) return;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const height = sample(x + ux * u * i - uy * v * j, y + uy * u * i + ux * v * j);
    if (Math.abs(height - z - i * east - j * side) > .12) return;
  }
  return { z, rise, depthRise };
}

function placeHorta(candidate, modelNames, sample, size, grid, obstacles) {
  const { building, yard, edge, plotSeed } = candidate;
  if (!edge) return;
  const random = mulberry32(plotSeed);
  const scale = .84 + random() * .28;
  const width = HORTA_WIDTH * scale, depth = HORTA_DEPTH * scale;
  const model = modelNames[Number(random() < candidate.frameChance)];
  const { ux, uy, nx, ny } = edge;
  const along = yard ? Math.max(0, edge.width - width - .24) : 6;
  const across = yard ? Math.max(0, edge.depth - depth - .24) : 3.8;
  for (const b of PLOT_OFFSETS) for (const a of PLOT_OFFSETS) {
    const setback = yard ? b * across : depth / 2 + 2.45 + (b + .34) * across;
    const x = edge.x + ux * a * along + nx * setback, y = edge.y + uy * a * along + ny * setback;
    const box = rectangle(x, y, ux, uy, width, depth);
    if (!fitsYard(box, yard, size, grid, obstacles)) continue;
    const grade = plotGrade(box, sample);
    if (!grade) continue;
    obstacles.add(box.ring);
    return { model, x, y, ...grade, yaw: Math.atan2(uy, ux), scale, source: building.id };
  }
}

function planYards(tile, options, withHortas) {
  if ((tile.level ?? 0) !== 0 || !tile.roads?.length || !options.infillPlan) return [];
  const { n, cls } = tile.landcover ?? {}, size = tileSize(tile);
  if (!(n > 0) || cls?.length !== n * n || !Number.isFinite(tile.originX + tile.originY) ||
      !cls.includes(LC.RESIDENTIAL) && !cls.includes(LC.BUILTUP)) return [];
  const centres = urbanCentresForTile(tile) ?? [];
  const style = styleAt(tile.zone, tile.originX + size / 2, tile.originY + size / 2);
  const grid = { n, cls, step: size / n };
  const sample = terrainSampler(tile);
  const plans = [];
  const counts = [0, 0, 0];
  const profiles = counts.map((_, rank) => profile(style, rank));
  const region = hortaRegion(style), frameChance = region === 'centre' ? .59 : region === 'north' ? .44 : .33;
  const candidates = [];
  for (const building of [...(options.infillPlan ?? []), ...(tile.buildings ?? [])]) {
    const yard = building.userData?.yard;
    if (!yard && (building.userData?.synthetic || building.landmark || building.flags & (BF.HAS_SHOPS | BF.PART | BF.UNDERGROUND) ||
        !HOMES.has(building.archetype))) continue;
    const bounds = boundsOf(yard?.ring ?? building.ring);
    if (!bounds) continue;
    const x = (bounds.minX + bounds.maxX) / 2, y = (bounds.minY + bounds.maxY) / 2;
    const rank = settlementRank(tile, centres, x, y);
    const { density, mix } = profiles[rank];
    const random = mulberry32(hash32(tile.zone, building.id, 0x59415244));
    const plantTree = random() <= density * (yard ? 1 : .73);
    const plotSeed = withHortas && PLOT_CAPS[rank] ? hash32(tile.zone, building.id, 0x484f5254) : undefined;
    const plantPlot = plotSeed !== undefined && mulberry32(plotSeed)() < (yard ? .34 : rank === 0 ? .19 : .06);
    if (!plantTree && !plantPlot) continue;
    const choice = random() * 100;
    let index = 0, threshold = mix[0];
    while (index < mix.length && choice >= threshold) threshold += mix[++index] ?? 0;
    const model = YARD_MODELS[index];
    const scale = model === 'ramada' ? .84 + random() * .15 : .62 + random() * .22;
    candidates.push({ building, yard, bounds, x, y, rank, model, scale, priority: random(),
      plantTree, plantPlot, plotSeed, frameChance });
  }
  if (!candidates.length) return plans;
  const { obstacles, streetsAt } = yardObstacles(tile, options, size, candidates);
  // Recorded yards have precedence over inferred back gardens.
  candidates.sort((a, b) => Number(Boolean(b.yard)) - Number(Boolean(a.yard)) || a.priority - b.priority);
  for (const candidate of candidates) {
    const { building, yard, x, y, rank, model, scale, plantTree, plantPlot } = candidate;
    if (!(plantTree && counts[rank] < profiles[rank].cap) && !plantPlot) continue;
    const edge = candidate.edge = yard?.ring?.length === 8 ? yardEdge(yard) : rearEdge(building.ring, x, y, streetsAt(x, y));
    if (!edge || !plantTree || counts[rank] >= profiles[rank].cap) continue;
    const ramada = model === 'ramada';
    const reach = (model === 'olive' ? 2.8 : model === 'fig' ? 2.25 : ramada ? 1.95 : 1.78) * scale;
    const { ux, uy } = edge;
    const east = yard ? edge.x : edge.x + edge.nx * (reach + 1.45);
    const north = yard ? edge.y : edge.y + edge.ny * (reach + 1.45);
    const box = rectangle(east, north, ux, uy, reach * 2, ramada ? 2.4 * scale : reach * 2);
    if (!fitsYard(box, yard, size, grid, obstacles)) continue;
    const z = sample(east, north);
    if (!Number.isFinite(z) || ramada && [0, 2, 4, 6].some(i => Math.abs(sample(box.ring[i], box.ring[i + 1]) - z) > .52)) continue;
    obstacles.add(box.ring);
    counts[rank]++;
    plans.push({ model, x: east, y: north, z, yaw: Math.atan2(uy, ux), scale, source: building.id });
  }
  if (!withHortas) return plans;
  const plotCounts = [0, 0, 0];
  for (const candidate of candidates) {
    if (!candidate.plantPlot || plotCounts[candidate.rank] >= PLOT_CAPS[candidate.rank]) continue;
    const plot = placeHorta(candidate, HORTA_MODELS[region], sample, size, grid, obstacles);
    if (!plot) continue;
    plans.push(plot);
    plotCounts[candidate.rank]++;
  }
  return plans;
}

/** Place vegetation from the same owner-local infill plan used for the rendered houses. */
export function planYardVegetation(tile, options = {}) {
  return planYards(tile, options, false);
}

export function planYardProps(tile, options = {}) {
  return planYards(tile, options, options.detail !== 0);
}
