import { ARCH, BF, PLACE, PT, RF, ROAD, STYLE, TILE_SIZE } from '../../shared/enums.js';
import { styleAt } from '../../shared/regions.js';
import { fold } from './poi.js';

const CELL = 24;
const gridKey = (x, y) => y * 1024 + x;
const hiddenBuildings = BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const townStyles = new Set([
  STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA, STYLE.LISBOA_BAIRRO_ALTO,
  STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN, STYLE.BELEM,
]);

export const isLisbon = style => townStyles.has(style);
export const isPorto = style => style === STYLE.PORTO_HISTORIC || style === STYLE.PORTO_MODERN;
export const isOldQuarter = style => style === STYLE.LISBOA_ALFAMA_MOURARIA ||
  style === STYLE.LISBOA_BAIRRO_ALTO || style === STYLE.PORTO_HISTORIC;

class Grid {
  cells = new Map();

  add(item, minX, minY, maxX, maxY) {
    for (let j = Math.floor(minY / CELL); j <= Math.floor(maxY / CELL); j++) {
      for (let i = Math.floor(minX / CELL); i <= Math.floor(maxX / CELL); i++) {
        const key = gridKey(i, j);
        let cell = this.cells.get(key);
        if (!cell) { cell = []; this.cells.set(key, cell); }
        cell.push(item);
      }
    }
  }

  near(x, y, radius = 0) {
    const minX = Math.floor((x - radius) / CELL);
    const minY = Math.floor((y - radius) / CELL);
    const maxX = Math.floor((x + radius) / CELL);
    const maxY = Math.floor((y + radius) / CELL);
    if (minX === maxX && minY === maxY) return this.cells.get(gridKey(minX, minY)) ?? [];
    const result = new Set();
    for (let j = minY; j <= maxY; j++) for (let i = minX; i <= maxX; i++) {
      for (const item of this.cells.get(gridKey(i, j)) ?? []) result.add(item);
    }
    return result;
  }
}

export function insideRing(ring, x, y) {
  if (!ring || ring.length < 6) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ay = ring[i + 1], by = ring[j + 1];
    if ((ay > y) !== (by > y) && x < (ring[j] - ring[i]) * (y - ay) / (by - ay) + ring[i]) inside = !inside;
  }
  return inside;
}

export function insidePolygon(rings, x, y) {
  if (!rings?.length || !insideRing(rings[0], x, y)) return false;
  for (let i = 1; i < rings.length; i++) if (insideRing(rings[i], x, y)) return false;
  return true;
}

function inRange(point, size) {
  return Number.isFinite(point) && point >= -size * 8 && point <= size * 9;
}

function orderById(a, b) {
  const primary = (a.id || 0) - (b.id || 0) || (a.x || 0) - (b.x || 0) || (a.y || 0) - (b.y || 0);
  if (primary) return primary;
  // Multipolygon components and clipped ways may share an OSM ID.
  const left = a.ring ?? a.pts, right = b.ring ?? b.pts;
  if (left && right) {
    const n = Math.min(left.length, right.length);
    for (let i = 0; i < n; i++) if (left[i] !== right[i]) return left[i] - right[i];
    if (left.length !== right.length) return left.length - right.length;
  }
  return (a.kind || 0) - (b.kind || 0) || (a.attr || 0) - (b.attr || 0);
}

export function sorted(features = []) {
  return [...features].sort(orderById);
}

function collectFootprints(tile, size) {
  const grid = new Grid();
  const buildings = [];
  for (const building of sorted(tile.buildings)) {
    const { ring, baseZ, groundZ, height, minHeight } = building;
    if (!ring || ring.length < 6 || ring.length % 2 || ![baseZ, groundZ, height].every(Number.isFinite) ||
      height < 1.5 || minHeight > 1 || building.flags & BF.UNDERGROUND) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, area2 = 0;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const x = ring[i], y = ring[i + 1];
      if (!inRange(x, size) || !inRange(y, size)) { area2 = NaN; break; }
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      area2 += ring[j] * y - x * ring[j + 1];
    }
    if (!(Math.abs(area2) > 2)) continue;
    const model = { building, walls: undefined, rings: [ring, ...(building.holes ?? [])], area: Math.abs(area2) / 2,
      minX, minY, maxX, maxY, winding: Math.sign(area2) };
    grid.add(model, minX, minY, maxX, maxY);
    if (building.flags & hiddenBuildings || building.archetype === ARCH.ROOF_ONLY) model.walls = [];
    else buildings.push(model);
  }
  return { grid, buildings };
}

function buildingWalls(model) {
  if (model.walls) return model.walls;
  const { building: { ring }, winding } = model;
  const walls = [];
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const x = ring[j], y = ring[j + 1], vx = ring[i] - x, vy = ring[i + 1] - y;
    const length = Math.hypot(vx, vy);
    if (length < 1.2) continue;
    const dx = vx / length, dy = vy / length;
    walls.push({ model, x, y, dx, dy, nx: winding * dy, ny: -winding * dx, length });
  }
  return model.walls = walls;
}

function collectRoads(tile, size) {
  const grid = new Grid();
  const roads = [];
  for (const road of sorted(tile.roads)) {
    if (!(road.cls >= ROAD.PRIMARY && road.cls <= ROAD.STEPS) ||
      road.cls === ROAD.CYCLEWAY || road.cls === ROAD.PATH || road.flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE)) continue;
    const { pts, z } = road;
    if (!pts || pts.length < 4 || pts.length % 2 || !pts.every(v => inRange(v, size))) continue;
    const width = Number.isFinite(road.width) && road.width > 0 ? Math.min(road.width, 22) : 4;
    const route = { ...road, width, segments: [], length: 0 };
    for (let i = 2; i < pts.length; i += 2) {
      const x = pts[i - 2], y = pts[i - 1], x1 = pts[i], y1 = pts[i + 1];
      const length = Math.hypot(x1 - x, y1 - y);
      if (length < .025) continue;
      const segment = { route, x, y, x1, y1, dx: (x1 - x) / length, dy: (y1 - y) / length,
        z0: z?.[i / 2 - 1], z1: z?.[i / 2], length, start: route.length };
      route.segments.push(segment);
      route.length += length;
      grid.add(segment, Math.min(x, x1), Math.min(y, y1), Math.max(x, x1), Math.max(y, y1));
    }
    if (route.length) roads.push(route);
  }
  return { grid, roads };
}

export function sampleRoute(road, distance) {
  const segment = road.segments.find(s => s.start + s.length >= distance) ?? road.segments.at(-1);
  const { x, y, dx, dy, z0, z1, length, start } = segment;
  const along = Math.max(0, Math.min(length, distance - start));
  return { x: x + dx * along, y: y + dy * along, h: z0 + (z1 - z0) * along / length,
    dx, dy, yaw: Math.atan2(dy, dx) };
}

export function wallAt(edge, offset, lift = .07) {
  return {
    x: edge.x + edge.dx * offset + edge.nx * lift,
    y: edge.y + edge.dy * offset + edge.ny * lift,
    yaw: Math.atan2(edge.nx, -edge.ny),
  };
}

export function makeSites(tile, { includeRoads = true } = {}) {
  const size = tile.size > 0 && tile.size <= TILE_SIZE[0] ? tile.size : TILE_SIZE[0];
  const { buildings: footprints, grid: footprintGrid } = collectFootprints(tile, size);
  const { roads, grid: roadGrid } = includeRoads ? collectRoads(tile, size) : { roads: [], grid: new Grid() };
  const insidePoint = p => Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.y >= 0 && p.x < size && p.y < size;
  const n = tile.terrain?.n, heights = tile.terrain?.heights;
  const originX = tile.originX ?? (tile.x || 0) * size;
  const originY = tile.originY ?? (tile.y || 0) * size;
  const originStyle = styleAt(tile.zone ?? 0, originX + size / 2, originY + size / 2);
  let nearSettlement;
  const localStyle = (x, y) => styleAt(tile.zone ?? 0, originX + x, originY + y);
  const inside = (x, y, margin = 0) => x >= margin && y >= margin && x < size - margin && y < size - margin;
  function ground(x, y, fallback = 0) {
    if (!(n > 1 && heights?.length === n * n)) return fallback;
    const u = Math.max(0, Math.min(n - 1, x / size * (n - 1)));
    const v = Math.max(0, Math.min(n - 1, y / size * (n - 1)));
    const i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v));
    const a = u - i, b = v - j, index = j * n + i;
    const sw = heights[index], se = heights[index + 1], nw = heights[index + n], ne = heights[index + n + 1];
    const h = a + b < 1 ? sw + a * (se - sw) + b * (nw - sw) : ne + (1 - a) * (nw - ne) + (1 - b) * (se - ne);
    return Number.isFinite(h) ? h : fallback;
  }
  function buildingAt(x, y) {
    for (const model of footprintGrid.near(x, y)) if (insidePolygon(model.rings, x, y)) return model;
    return null;
  }
  function roadAt(x, y, radius = 16, accepts) {
    let best = null, min = radius ** 2, px, py, offset;
    for (const segment of roadGrid.near(x, y, radius)) {
      if (accepts && !accepts(segment.route)) continue;
      const { x: sx, y: sy, dx, dy, length } = segment;
      const a = Math.min(length, Math.max(0, (x - sx) * dx + (y - sy) * dy));
      const u = sx + dx * a, v = sy + dy * a;
      const d2 = (x - u) ** 2 + (y - v) ** 2;
      if (d2 >= min) continue;
      best = segment;
      min = d2;
      px = u; py = v; offset = a;
    }
    return best ? { x: px, y: py, d2: min, offset, segment: best } : null;
  }
  function wallNear(x, y, { radius = 22, margin = .65, target = null, facing = true, other = null, host = null } = {}) {
    let best = null, bestScore = Infinity;
    const radius2 = radius * radius, tx = target?.x ?? x, ty = target?.y ?? y;
    for (const model of footprintGrid.near(x, y, radius)) {
      if (model === other || (host && model !== host)) continue;
      const gapX = Math.max(model.minX - x, 0, x - model.maxX);
      const gapY = Math.max(model.minY - y, 0, y - model.maxY);
      if (gapX * gapX + gapY * gapY > Math.min(radius2, bestScore) + 1e-8) continue;
      for (const wall of buildingWalls(model)) {
        if (wall.length < margin * 2) continue;
        const offset = Math.max(margin, Math.min(wall.length - margin, (x - wall.x) * wall.dx + (y - wall.y) * wall.dy));
        const px = wall.x + wall.dx * offset, py = wall.y + wall.dy * offset;
        const d2 = (x - px) ** 2 + (y - py) ** 2;
        if (d2 > radius2 || d2 >= bestScore) continue;
        if (facing && (tx - px) * wall.nx + (ty - py) * wall.ny < .08) continue;
        const score = d2 + (target ? .09 * ((tx - px) ** 2 + (ty - py) ** 2) : 0);
        if (score >= bestScore || buildingAt(px + wall.nx * .26, py + wall.ny * .26)) continue;
        best = { x: px, y: py, offset, d2, wall };
        bestScore = score;
      }
    }
    return best;
  }
  function city(x, y, style) {
    const known = tile.decor?.city;
    if (known) return known;
    if (isLisbon(style)) return 'Lisboa';
    if (isPorto(style)) return 'Porto';
    nearSettlement ??= (tile.points ?? []).filter(p => p.kind === PT.PLACE_LABEL &&
      [PLACE.CITY, PLACE.TOWN, PLACE.VILLAGE].includes(p.attr) && insidePoint(p)).sort(orderById);
    let best = null, distance = 220 ** 2;
    for (const p of nearSettlement) {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (p.name && d < distance) { best = p.name; distance = d; }
    }
    return best;
  }
  function parish(x, y, style, buildingId) {
    const assigned = tile.decor?.buildings?.[buildingId]?.freguesia;
    if (assigned) return assigned;
    for (const area of tile.decor?.parishes ?? []) if (insidePolygon(area.rings, x, y)) return area.name;
    // Conservative labels for the historic cores. Styled regions are appearance masks, not parish borders.
    if (style === STYLE.LISBOA_BAIRRO_ALTO) return 'Misericórdia';
    if (style === STYLE.BELEM) return 'Belém';
    if (style === STYLE.LISBOA_BAIXA_CHIADO && originX + x > -87680) return 'Santa Maria Maior';
    if (style === STYLE.LISBOA_ALFAMA_MOURARIA && originX + x < -86570 && originY + y < -105190) return 'Santa Maria Maior';
    return '';
  }
  let buildings, points;
  return { size, roads,
    get points() { return points ??= sorted(tile.points).filter(insidePoint); },
    get buildings() { return buildings ??= footprints.filter(model => buildingWalls(model).length); },
    streetEndpoints: tile.decor?.streetEndpoints,
    originStyle, localStyle, inside, ground, roadAt, buildingAt, wallNear, city, parish };
}

function endKey(name, x, y) {
  return `${fold(name)}|${Math.round(x * 4)}|${Math.round(y * 4)}`;
}

export function streetEnds(sites) {
  const crossings = new Map();
  const ends = [];
  for (const road of sites.roads) {
    if (!road.name?.trim()) continue;
    for (let k = 0; k < road.pts.length; k += 2) {
      const key = endKey(road.name, road.pts[k], road.pts[k + 1]);
      crossings.set(key, (crossings.get(key) ?? 0) + 1);
    }
    for (const end of [0, 1]) {
      const distance = end * road.length;
      const point = sampleRoute(road, distance);
      if (sites.inside(point.x, point.y, .35) && road.length >= 2.4) {
        ends.push({ road, end, ...point, key: endKey(road.name, point.x, point.y) });
      }
    }
  }
  return ends.filter(({ key, x, y, road }) => {
    const authoritative = sites.streetEndpoints?.[road.id];
    if (authoritative) return authoritative.some(([px, py]) => (x - px) ** 2 + (y - py) ** 2 < .13 ** 2);
    return crossings.get(key) === 1;
  });
}
