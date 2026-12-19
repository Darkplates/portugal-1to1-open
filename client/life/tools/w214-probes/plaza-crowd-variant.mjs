import { AREA, BF, PT, RF, ROAD } from '../../../../shared/enums.js';
import { hash32, mulberry32 } from '../../../../shared/hash.js';
import { insidePolygon, makeSites } from '../../../decor/sites.js';
import { ringBounds } from '../../../ground/water-footprint.js';

const transitKinds = new Set([PT.SUBWAY_ENTRANCE, PT.BUS_STOP, PT.TRAM_STOP]);
const shopKinds = new Set([PT.POI_FOOD, PT.POI_SHOP, PT.PHARMACY]);
const furnishingRadius = { [PT.BENCH]: 1.05, [PT.FOUNTAIN]: 1.85, [PT.STATUE]: 2.4,
  [PT.MEMORIAL]: 2.4, [PT.KIOSK]: 1.85, [PT.SUBWAY_ENTRANCE]: 1.5, [PT.TREE]: .7 };
export const KNOB = { noService: false, noTrees: false, wide: false, log: false };
const traffic = road => road.cls <= (KNOB.noService ? ROAD.LIVING_STREET : ROAD.SERVICE) || road.cls === ROAD.LINK || road.cls === ROAD.RAIL;
const walkAccess = road => road.cls === ROAD.PEDESTRIAN || road.cls === ROAD.FOOTWAY ||
  road.cls === ROAD.PATH || road.cls === ROAD.STEPS;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const insideBounds = (b, x, y, margin = 0) => x >= b.west - margin && x <= b.east + margin &&
  y >= b.south - margin && y <= b.north + margin;

function areaOf(ring) {
  let twice = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    twice += ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
  }
  return Math.abs(twice) / 2;
}

function crossesRing(ring, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const x = ring[i] - a.x, y = ring[i + 1] - a.y;
    const ex = ring[j] - ring[i], ey = ring[j + 1] - ring[i + 1];
    const det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-8) {
      if (Math.abs(x * dy - y * dx) < 1e-8) {
        const p = x * dx + y * dy, q = p + ex * dx + ey * dy;
        if (Math.max(p, q) >= 0 && Math.min(p, q) <= dx * dx + dy * dy) return true;
      }
      continue;
    }
    const t = (x * ey - y * ex) / det, u = (x * dy - y * dx) / det;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true;
  }
  return false;
}

function trafficIndex(roads) {
  const cells = new Map(), cellSize = 12;
  const key = (x, y) => x + y * 1024;
  for (const road of roads ?? []) {
    if (!traffic(road) || road.layer || road.flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE)) continue;
    const half = Number.isFinite(road.width) && road.width > 0 ? Math.min(road.width, 22) / 2 : 2;
    for (let i = 2; i < (road.pts?.length ?? 0); i += 2) {
      const x = road.pts[i - 2], y = road.pts[i - 1], bx = road.pts[i], by = road.pts[i + 1];
      if (Math.max(Math.abs(x), Math.abs(y), Math.abs(bx), Math.abs(by)) > 4096) continue;
      const dx = bx - x, dy = by - y, length = Math.hypot(dx, dy);
      if (!(length > .02) || !Number.isFinite(length)) continue;
      const record = { x, y, dx: dx / length, dy: dy / length, length, half }, pad = half + 1.3;
      const west = Math.floor((Math.min(x, bx) - pad) / cellSize), east = Math.floor((Math.max(x, bx) + pad) / cellSize);
      const south = Math.floor((Math.min(y, by) - pad) / cellSize), north = Math.floor((Math.max(y, by) + pad) / cellSize);
      for (let j = south; j <= north; j++) for (let i = west; i <= east; i++) {
        const k = key(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(record);
      }
    }
  }
  return (x, y, margin) => {
    for (const s of cells.get(key(Math.floor(x / cellSize), Math.floor(y / cellSize))) ?? []) {
      const dx = x - s.x, dy = y - s.y;
      const t = Math.max(0, Math.min(s.length, dx * s.dx + dy * s.dy));
      if ((dx - t * s.dx) ** 2 + (dy - t * s.dy) ** 2 < (s.half + margin) ** 2) return true;
    }
    return false;
  };
}

function siteGeometry(area, surroundings, sites, onRoad, water, heightAt) {
  const { furnishings, gardens, buildings } = surroundings;
  const obstacles = [...buildings, ...gardens];
  function blocked(x, y, margin, ignore) {
    if (onRoad(x, y, margin)) return true;
    for (const p of furnishings) {
      if (p !== ignore && (p.x - x) ** 2 + (p.y - y) ** 2 < (furnishingRadius[p.kind] + margin) ** 2) return true;
    }
    return false;
  }

  function clear(x, y, margin = .65, ignore) {
    if (!sites.inside(x, y, margin) || !insidePolygon(area.rings, x, y) ||
        gardens.some(shape => insideBounds(shape, x, y) && insidePolygon(shape.rings, x, y))) return false;
    return !blocked(x, y, margin, ignore) && (water?.level(x, y) ?? -Infinity) === -Infinity;
  }

  function segment(a, b) {
    const length = dist(a, b);
    if (!(length >= 2)) return false;
    const ox = (b.y - a.y) / length * .82, oy = (a.x - b.x) / length * .82;
    const steps = Math.ceil(length / 1.5);
    const wet = water?.touches(Math.min(a.x, b.x) - 1, Math.min(a.y, b.y) - 1,
      Math.max(a.x, b.x) + 1, Math.max(a.y, b.y) + 1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      if (blocked(x, y, 1.27) || wet && water.level(x, y) > -Infinity) return false;
    }
    for (const sign of [-1, 0, 1]) {
      const start = { x: a.x + sign * ox, y: a.y + sign * oy }, end = { x: b.x + sign * ox, y: b.y + sign * oy };
      if (!insidePolygon(area.rings, start.x, start.y) || area.rings.some(ring => crossesRing(ring, start, end)) ||
          wet && water.crossesWater(start.x, start.y, heightAt(start.x, start.y), end.x, end.y, heightAt(end.x, end.y))) return false;
      for (const shape of obstacles) {
        if (Math.max(start.x, end.x) < shape.west || Math.min(start.x, end.x) > shape.east ||
            Math.max(start.y, end.y) < shape.south || Math.min(start.y, end.y) > shape.north) continue;
        if (insidePolygon(shape.rings, start.x, start.y) || shape.rings.some(ring => crossesRing(ring, start, end))) return false;
      }
    }
    return true;
  }
  return { clear, segment };
}

function crossings(area, anchors, geometry, random, heightAt) {
  const { west, east, south, north } = area;
  const step = Math.max(3, (east - west) / 42, (north - south) / 42);
  const cells = [];
  for (let y = south + step / 2; y < north; y += step) for (let x = west + step / 2; x < east; x += step) {
    if (geometry.clear(x, y, 1) && !geometry.buildingAt(x, y)) cells.push({ x, y });
  }
  const portals = [];
  function add(target, limit, spacing) {
    let best, nearest = limit;
    for (const cell of cells) {
      const d = dist(cell, target);
      if (d >= nearest) continue;
      best = cell; nearest = d;
    }
    if (best && portals.every(p => dist(p, best) >= spacing)) portals.push(best);
  }
  // Give mapped transit doors and pedestrian streets priority over evenly
  // spaced perimeter approaches where access tags are sparse.
  for (const p of anchors) if (portals.length < (KNOB.wide ? 40 : 15)) add(p, p.kind ? 12 : 7, 9);
  const outer = area.rings[0];
  for (let i = 0, j = outer.length - 2; i < outer.length && portals.length < (KNOB.wide ? 80 : 26); j = i, i += 2) {
    const x = outer[j], y = outer[j + 1], dx = outer[i] - x, dy = outer[i + 1] - y;
    const steps = Math.ceil(Math.hypot(dx, dy) / 12);
    for (let k = 0; k < steps && portals.length < (KNOB.wide ? 80 : 26); k++) add({ x: x + dx * (k + .5) / steps,
      y: y + dy * (k + .5) / steps }, 11, 12);
  }
  const pairs = [];
  const minSpan = Math.min(22, Math.max(east - west, north - south) * .45);
  for (let a = 0; a < portals.length; a++) for (let b = a + 1; b < portals.length; b++) {
    const span = dist(portals[a], portals[b]);
    if (span >= minSpan && span <= (KNOB.wide ? 320 : 145)) pairs.push({ a, b, order: random() });
  }
  const flows = [], used = new Uint8Array(portals.length);
  for (const { a, b } of pairs.sort((a, b) => a.order - b.order)) {
    if (used[a] >= 5 || used[b] >= 5) continue;
    const start = portals[a], end = portals[b];
    if (!geometry.segment(start, end)) continue;
    const points = [start.x, start.y, heightAt(start.x, start.y), end.x, end.y, heightAt(end.x, end.y)];
    flows.push(Float32Array.from(points));
    used[a]++; used[b]++;
    if (flows.length === (KNOB.wide ? 90 : 30)) break;
  }
  return flows;
}

function lingering(area, surroundings, geometry, random, heightAt) {
  const groups = [], occupied = [];
  function add(x, y, count, kind, anchor) {
    if (groups.length >= 16 || occupied.some(p => Math.hypot(x - p.x, y - p.y) < 5)) return;
    const yaw = random() * Math.PI * 2, people = [];
    for (let i = 0; i < count; i++) {
      const facing = yaw + i * Math.PI * 2 / count;
      const e = x - Math.sin(facing) * .66, n = y + Math.cos(facing) * .66;
      if (!geometry.canLinger(e, n)) return;
      people.push({ x: e, y: n, z: heightAt(e, n), yaw: facing });
    }
    occupied.push({ x, y });
    groups.push({ kind, people, anchor });
  }
  // Waiting groups stand to one side of the entrance or stop.
  for (const p of surroundings.transit) {
    const first = random() * Math.PI * 2;
    for (let i = 0; i < 6; i++) {
      const yaw = first + i * Math.PI / 3;
      const before = groups.length;
      add(p.x + Math.cos(yaw) * 3.3, p.y + Math.sin(yaw) * 3.3, 2, 'transit', p.id);
      if (groups.length > before) break;
    }
  }
  // Use dry space near mapped basins. Their polygon gives a shoreline, but
  // no seat height, so only model-backed furniture is used for sitting.
  for (const basin of surroundings.basins) {
    const ring = basin.rings[0];
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const dx = ring[i] - ring[j], dy = ring[i + 1] - ring[j + 1], length = Math.hypot(dx, dy);
      if (length < 2) continue;
      const x = (ring[i] + ring[j]) / 2, y = (ring[i + 1] + ring[j + 1]) / 2;
      for (const side of [-1, 1]) add(x + side * dy / length * 1.9, y - side * dx / length * 1.9,
        2 + Number(random() < .35), 'basin');
    }
  }
  const { west, east, south, north } = area;
  for (let i = 0; i < 30 && groups.length < 9; i++) {
    const x = west + random() * (east - west), y = south + random() * (north - south);
    // Keep casual conversation near an edge, rather than forming islands in the main flow.
    if (Math.min(x - west, east - x, y - south, north - y) > 11) continue;
    add(x, y, random() < .35 ? 3 : 2, 'edge');
  }
  for (const point of surroundings.furnishings) {
    if (point.kind !== PT.BENCH && point.kind !== PT.FOUNTAIN || !Number.isFinite(point.z)) continue;
    const scale = .97 + mulberry32(hash32(point.id))() * .06;
    const yaw = point.kind === PT.BENCH
      ? Number.isFinite(point.dir) && point.dir >= 0 ? -(point.dir % 360) * Math.PI / 180 : 0
      : Math.round(random() * 6) * Math.PI / 3;
    const offset = point.kind === PT.BENCH ? 0 : -1.32 * scale;
    const x = point.x + Math.sin(yaw) * offset, y = point.y - Math.cos(yaw) * offset;
    const footX = x - Math.sin(yaw) * .39, footY = y + Math.cos(yaw) * .39;
    if (!geometry.canLinger(footX, footY, point) || !geometry.canLinger(x, y, point) ||
        occupied.some(p => Math.hypot(x - p.x, y - p.y) < 2)) continue;
    const z = heightAt(footX, footY);
    const seat = point.z + (point.kind === PT.BENCH ? .49 : .62) * scale - z;
    if (seat < .24 || seat > .75) continue;
    occupied.push({ x, y });
    groups.push({ kind: point.kind === PT.BENCH ? 'bench' : 'fountain',
      people: [{ x, y, z, yaw, seat }], anchor: point.id });
    if (groups.length >= 22) break;
  }
  return groups;
}

/** Plan tile-local crossings and social groups from baked geometry and footfall proxies. */
export function planPlazaCrowds(tile, paths, heightAt, water) {
  const mapped = (tile.areas ?? []).flatMap(area => {
    if (area.cls !== AREA.PLAZA) return [];
    const bounds = ringBounds(area.rings);
    if (!bounds) return [];
    const metres = areaOf(area.rings[0]) - area.rings.slice(1).reduce((sum, ring) => sum + areaOf(ring), 0);
    return metres >= (area.name ? 650 : 850) ? [{ ...area, ...bounds, metres }] : [];
  }).sort((a, b) => Number(Boolean(b.name)) - Number(Boolean(a.name)) || b.metres - a.metres || a.id - b.id);
  if (!mapped.length) return [];

  const relevant = (tile.points ?? []).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y) &&
    (transitKinds.has(p.kind) || shopKinds.has(p.kind) || furnishingRadius[p.kind]));
  const shapes = (tile.areas ?? []).filter(a => [AREA.GARDEN, AREA.WATER, AREA.SWIMMING_POOL].includes(a.cls))
    .map(a => ({ ...a, ...ringBounds(a.rings) })).filter(a => a.west !== undefined);
  const footprints = (tile.buildings ?? []).flatMap(b => {
    if (b.flags & BF.UNDERGROUND || b.minHeight > 1) return [];
    const rings = [b.ring, ...(b.holes ?? [])];
    if (!b.ring) return [];
    const bounds = ringBounds(rings);
    return bounds ? [{ rings, ...bounds }] : [];
  });
  const sites = makeSites(tile, { includeRoads: false }), onRoad = trafficIndex(tile.roads);
  const crowds = [], admitted = [];
  for (const area of mapped) {
    const { west, east, south, north } = area;
    const x = (west + east) / 2, y = (south + north) / 2;
    if (admitted.some(other => insidePolygon(other.rings, x, y) && area.metres < other.metres * .8)) { if (KNOB.log) console.log("reject nested", area.id); continue; }
    const points = relevant.filter(p => insideBounds(area, p.x, p.y, 36));
    const shops = points.filter(p => shopKinds.has(p.kind)).length;
    const transit = points.filter(p => transitKinds.has(p.kind));
    if (shops < 2 && !transit.length || !area.name && shops < 5 && transit.length < 2) { if (KNOB.log) console.log("reject footfall", area.id, shops, transit.length); continue; }
    const close = a => a.west <= east + 6 && a.east >= west - 6 && a.south <= north + 6 && a.north >= south - 6;
    const surroundings = {
      transit,
      furnishings: points.filter(p => furnishingRadius[p.kind] && !(KNOB.noTrees && p.kind === PT.TREE)),
      gardens: shapes.filter(s => s.cls === AREA.GARDEN && close(s)),
      basins: shapes.filter(s => s.cls === AREA.WATER && close(s) && areaOf(s.rings[0]) < 1600),
      buildings: footprints.filter(close),
    };
    const random = mulberry32(hash32(tile.zone, tile.x, tile.y, area.id, Math.round(west), Math.round(south)));
    const geometry = siteGeometry(area, surroundings, sites, onRoad, water, heightAt);
    geometry.buildingAt = sites.buildingAt;
    geometry.canLinger = (x, y, point) => geometry.clear(x, y, .38, point) && !sites.buildingAt(x, y);
    const anchors = [...transit];
    for (const { road, vertices } of paths) {
      if (!walkAccess(road)) continue;
      for (const vertex of [vertices[0], vertices.at(-1)]) {
        if (insideBounds(area, vertex.x, vertex.y, 6)) anchors.push(vertex);
      }
    }
    const flows = crossings(area, anchors, geometry, random, heightAt);
    if (!flows.length) { if (KNOB.log) console.log("reject noflows", area.id, Math.round(area.metres)); continue; }
    admitted.push(area);
    crowds.push({ id: area.id, bounds: [west, south, east, north], metres: area.metres, shops, transit: transit.length,
      flows, groups: lingering(area, surroundings, geometry, random, heightAt) });
    if (crowds.length === (KNOB.wide ? 99 : 8)) { if (KNOB.log) console.log("cap8 reached after", area.id); break; }
  }
  return crowds;
}

