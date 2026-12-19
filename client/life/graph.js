import { RF, ROAD, TILE_SIZE } from '../../shared/enums.js';
import { insidePolygon } from '../decor/sites.js';
import { walkSurface } from '../decor/water-sites.js';
import { DECK_AREA_LIFT } from '../ground/decks.js';
import { terrainSampler } from '../ground/terrain.js';
import { bridgeStation } from '../landmarks/bridge-decks.js';
import { bridgeTrafficProfile } from '../landmarks/bridge-line-profile.js';
import { EDGE_STRIDE, WALK_SIDES, walkOffset } from './lane-layout.js';

const bridgeGradeAxes = new Set([10073105, 405372510, 12300807, 31572985, 165660759, 49982592,
  365315017, 105656717]
  .map(source => bridgeTrafficProfile(0, source)?.axis).filter(Boolean));

export const ROAD_SPEED = Object.freeze({
  [ROAD.MOTORWAY]: 32, [ROAD.TRUNK]: 24, [ROAD.PRIMARY]: 14, [ROAD.SECONDARY]: 13,
  [ROAD.TERTIARY]: 12, [ROAD.UNCLASSIFIED]: 10, [ROAD.RESIDENTIAL]: 8.5,
  [ROAD.LIVING_STREET]: 4, [ROAD.SERVICE]: 5, [ROAD.LINK]: 13,
});
const FORWARD_REVERSE = [1, -1];
const REVERSE_FORWARD = [-1, 1];

export function runningLengths(points) {
  const lengths = new Float64Array(points.length / 3);
  for (let i = 1; i < lengths.length; i++) {
    const j = i * 3;
    const dx = points[j] - points[j - 3], dy = points[j + 1] - points[j - 2];
    const squared = dx * dx + dy * dy;
    const span = squared > 0 && squared < Infinity ? Math.sqrt(squared) : Math.hypot(dx, dy);
    lengths[i] = lengths[i - 1] + span;
  }
  return lengths;
}

function segmentAt(lengths, distance) {
  let lo = 1, hi = lengths.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lengths[mid] < distance) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function samplePath(path, distance, out = {}, tangentSpan = 0) {
  const { points, lengths, length } = path;
  const d = Math.max(0, Math.min(length, distance)), i = segmentAt(lengths, d);
  const a = (i - 1) * 3, b = i * 3;
  const span = lengths[i] - lengths[i - 1] || 1;
  const t = (d - lengths[i - 1]) / span;
  out.e = points[a] + (points[b] - points[a]) * t;
  out.n = points[a + 1] + (points[b + 1] - points[a + 1]) * t;
  out.h = points[a + 2] + (points[b + 2] - points[a + 2]) * t;
  let de = points[b] - points[a], dn = points[b + 1] - points[a + 1];
  let dh = points[b + 2] - points[a + 2], norm = span;
  if (tangentSpan > 0) {
    const before = Math.max(0, d - tangentSpan), after = Math.min(length, d + tangentSpan);
    const j = segmentAt(lengths, before), k = segmentAt(lengths, after);
    const m = (j - 1) * 3, p = (k - 1) * 3;
    const u = (before - lengths[j - 1]) / (lengths[j] - lengths[j - 1] || 1);
    const v = (after - lengths[k - 1]) / (lengths[k] - lengths[k - 1] || 1);
    de = points[p] + (points[p + 3] - points[p]) * v - points[m] - (points[m + 3] - points[m]) * u;
    dn = points[p + 1] + (points[p + 4] - points[p + 1]) * v - points[m + 1] - (points[m + 4] - points[m + 1]) * u;
    dh = points[p + 2] + (points[p + 5] - points[p + 2]) * v - points[m + 2] - (points[m + 5] - points[m + 2]) * u;
    norm = Math.hypot(de, dn) || 1;
  }
  out.de = de / norm;
  out.dn = dn / norm;
  out.grade = dh / norm;
  out.segment = i - 1;
  return out;
}

export function sampleLane(lane, distance, out = {}, lateral = 0) {
  const { path, dir, offset } = lane;
  samplePath(path, dir === 1 ? distance : path.length - distance, out, lane.vehicle ? 2 : 0.6);
  const profile = path.bridgeGrade;
  out.authoredGrade = false;
  if (profile) {
    const station = bridgeStation(profile.axis, out.e, out.n), [lo, hi] = profile.range;
    out.authoredGrade = station > lo - profile.blend && station < hi + profile.blend;
  }
  out.de *= dir; out.dn *= dir; out.grade *= dir;
  // Positive offsets are to the right of travel in easting/northing coordinates.
  let edgeOffset = path.adjusted ? 0 : offset;
  if (lane.vehicle) {
    // At a junction the lane centre converges slightly to soften changes in heading.
    const transition = Math.max(0, Math.min(1, distance / 4, (path.length - distance) / 4));
    edgeOffset *= 0.55 + 0.45 * transition;
  }
  out.e += out.dn * (edgeOffset + lateral);
  out.n -= out.de * (edgeOffset + lateral);
  if (path.surface && !out.authoredGrade) {
    const height = path.surface(out.e, out.n, out.h);
    out.h = path.adjusted ? Math.max(out.h, height) : height;
  }
  return out;
}

function makePath(points, id, style, attributes) {
  const lengths = runningLengths(points);
  return { points, lengths, length: lengths.at(-1), id, style, ...attributes };
}

export function sampleWalkLane(lane, distance, out = {}, lateral = 0) {
  const { canWalk } = lane.path;
  sampleLane(lane, distance, out, lateral);
  if (!canWalk || canWalk(out.e, out.n, out.h)) return out;
  if (!lateral) return;
  sampleLane(lane, distance, out);
  if (canWalk(out.e, out.n, out.h)) return out;
}

function adjustedPath(path, part, index, originX, originY) {
  const points = part.points.slice();
  for (let i = 0; i < points.length; i += 3) {
    points[i] += originX;
    points[i + 1] += originY;
  }
  const clipped = makePath(points, `${path.id}:shore:${index}`, path.style,
    { source: path.source, cls: path.cls, flags: path.flags, weight: path.weight,
      surface: path.surface, bridgeGrade: path.bridgeGrade, canWalk: path.canWalk, adjusted: true });
  return clipped.length > 0.015 ? clipped : undefined;
}

function addPlazaPair(walking, path, zone) {
  const base = { path, offset: 0, live: true, zone, plaza: true };
  const a = { ...base, id: path.id + ':1', dir: 1 }, b = { ...base, id: path.id + ':-1', dir: -1 };
  a.reverse = b; b.reverse = a;
  walking.push(a, b);
  return [a, b];
}

function attachSquares(key, squares, zone, originX, originY, style, ground, canWalk, terraces) {
  const attached = (squares ?? []).map((square, i) => {
    const id = `${key}:square:${i}`, exits = new Map(), lanes = [];
    const [west, south, east, north] = square.bounds;
    const { deck } = square;
    const surface = deck && ground ? (e, n, fallback) => {
      const height = ground(e, n, fallback);
      return insidePolygon(deck.rings, e - originX, n - originY) ? Math.max(height, deck.floor) + DECK_AREA_LIFT : height;
    } : ground;
    function entrance(e, n) {
      const key = `${e}/${n}`;
      if (!exits.has(key)) exits.set(key, []);
      return exits.get(key);
    }
    for (const [j, flow] of square.flows.entries()) {
      const points = Float64Array.from(flow);
      for (let k = 0; k < points.length; k += 3) {
        points[k] += originX;
        points[k + 1] += originY;
      }
      const path = makePath(points, `${id}:${j}`, style, { cls: ROAD.PEDESTRIAN, source: square.id, weight: 1,
        surface, canWalk });
      const [forward, reverse] = addPlazaPair(lanes, path, zone);
      if (square.gates?.[j]?.length) {
        const gates = square.gates[j].map(({ id, at, reach, x, y }) => ({
          id, at, reach, e: originX + x, n: originY + y,
        }));
        forward.gates = gates.slice().sort((a, b) => a.at - b.at);
        reverse.gates = gates.map(gate => ({ ...gate, at: path.length - gate.at })).sort((a, b) => a.at - b.at);
      }
      Object.assign(forward, { square: true, onward: entrance(points.at(-3), points.at(-2)) });
      Object.assign(reverse, { square: true, onward: entrance(points[0], points[1]) });
      forward.onward.push(reverse);
      reverse.onward.push(forward);
    }
    const groups = square.groups.map(group => ({ ...group, people: group.people.map(({ x, y, z, ...pose }) => ({
      ...pose, e: originX + x, n: originY + y, h: z,
    })) }));
    return { ...square, id, osmId: square.id, lanes, groups,
      bounds: [originX + west, originY + south, originX + east, originY + north] };
  });
  for (const terrace of terraces ?? []) {
    const e = originX + terrace.x, n = originY + terrace.y;
    // A frontage can sit just outside the mapped paving. Assign it once to
    // the closest square in this tile, with smaller polygons breaking ties.
    let best, distance = 14 ** 2;
    for (const square of attached) {
      const [west, south, east, north] = square.bounds;
      const d = Math.max(west - e, e - east, 0) ** 2 + Math.max(south - n, n - north, 0) ** 2;
      if (d < distance || d === distance && best && square.metres < best.metres) { best = square; distance = d; }
    }
    best?.groups.push({ kind: terrace.kind, people: terrace.people.map(({ x, y, z, ...pose }) => ({
      ...pose, e: originX + x, n: originY + y, h: z, reach: terrace.reach,
    })) });
  }
  return attached;
}

export class LifeGraph {
  nodes = new Map();
  locations = new Map();
  tiles = new Map();
  waterTiles = new Map();
  edges = new Map();
  venueRevision = 0;
  tileRevision = 0;

  add(key, data, surface, terrain, terraces, sampleGround) {
    this.remove(key);
    if (!data?.nodes || !Number.isFinite(data.originX) || !Number.isFinite(data.originY)) return;
    const { zone, originX, originY, size, style } = data;
    const references = [], tilesEdges = [], walking = [], driving = [];
    let walkingSlots, drivingSlots;
    const water = walkSurface(data.walking?.surface, terrain);
    const roadWalks = data.walking?.roads, plazaWalks = data.walking?.plazas;
    const waterPlacement = { droppedRoutePoints: 0, snappedRoutePoints: 0, clippedRouteSides: 0 };
    const waterKey = `${zone}/${originX}/${originY}`;
    if (water) this.waterTiles.set(waterKey, water);
    const canWalk = (e, n, h) => {
      if (e >= originX && n >= originY && e < originX + size && n < originY + size) {
        return water?.(e - originX, n - originY, h) ?? true;
      }
      return this.canWalk(zone, e, n, h);
    };
    const nodes = [];
    for (let i = 0; i < data.nodes.length; i += 3) {
      const e = originX + data.nodes[i], n = originY + data.nodes[i + 1];
      const layer = data.nodeMeta[i / 3 * 2], signal = data.nodeMeta[i / 3 * 2 + 1];
      const locationId = `${zone}/${Math.round(e * 100)}/${Math.round(n * 100)}`;
      const id = `${locationId}/${layer}`;
      let node = this.nodes.get(id);
      if (!node) {
        let location = this.locations.get(locationId);
        if (!location) this.locations.set(locationId, location = new Set());
        node = { id, e, n, h: data.nodes[i + 2], locationId, location,
          references: 0, signals: 0, driving: new Set(),
          incoming: new Set(), walking: new Set(), lockUntil: 0 };
        location.add(node);
        this.nodes.set(id, node);
      }
      node.references++;
      node.signals += signal;
      references.push({ node, signal });
      nodes.push(node);
    }

    for (let i = 0; i < data.edges.length; i += EDGE_STRIDE) {
      const row = i / EDGE_STRIDE;
      const a = nodes[data.edges[i]], b = nodes[data.edges[i + 1]];
      const offset = data.edges[i + 2] * 3, count = data.edges[i + 3];
      const cls = data.edges[i + 4], flags = data.edges[i + 5];
      const width = data.attrs[row * 4], lanes = data.attrs[row * 4 + 1];
      const mask = data.attrs[row * 4 + 2], weight = data.attrs[row * 4 + 3];
      const source = data.ids[row];
      const firstStep = Math.round((originX + data.coords[offset + 3]) * 100) + '/' +
        Math.round((originY + data.coords[offset + 4]) * 100);
      const id = `${source}:${a.id}:${b.id}:${firstStep}`;
      let edge = this.edges.get(id);
      if (!edge) {
        const points = new Float64Array(count * 3);
        for (let j = 0; j < points.length; j += 3) {
          points[j] = originX + data.coords[offset + j];
          points[j + 1] = originY + data.coords[offset + j + 1];
          points[j + 2] = data.coords[offset + j + 2];
        }
        const layer = data.nodeMeta[data.edges[i] * 2];
        const ground = layer || flags & (RF.BRIDGE | RF.TUNNEL) ? undefined : surface;
        const bridgeGrade = ground && bridgeTrafficProfile(zone, source);
        edge = { path: makePath(points, id, style, { cls, flags, source, weight, surface: ground, canWalk,
          stcp: data.stcp, tileKey: key, bridgeGrade: bridgeGradeAxes.has(bridgeGrade?.axis) ? bridgeGrade : undefined }),
          a, b, users: new Set(), driving: [], walking: [] };
        if (ROAD_SPEED[cls] && lanes < 0) {
          edge.blockedDrivingSlots = flags & RF.ONEWAY ? -lanes : Math.max(2, -lanes);
        } else if (ROAD_SPEED[cls] && lanes > 0) {
          const oneway = Boolean(flags & RF.ONEWAY);
          const forward = oneway ? lanes : Math.ceil(lanes / 2);
          const reverse = oneway ? 0 : Math.max(1, Math.floor(lanes / 2));
          const used = Math.max(1, forward + reverse);
          const laneWidth = width / used;
          for (const dir of FORWARD_REVERSE) {
            const amount = dir === 1 ? forward : reverse;
            for (let j = 0; j < amount; j++) {
              const offset = oneway ? width / 2 - (j + 0.5) * laneWidth :
                Math.max(laneWidth * (amount - j - 0.5), 0.2);
              this.addLane(edge, dir, offset, true, j);
            }
          }
        }
        for (const side of WALK_SIDES) {
          if (!(mask & side)) continue;
          const lateral = walkOffset(side, width);
          const change = roadWalks?.[row * 8 + side];
          if (change) {
            edge.walkingSlots ??= [...edge.walking];
            edge.droppedRoutePoints = (edge.droppedRoutePoints ?? 0) + change.dropped;
            edge.snappedRoutePoints = (edge.snappedRoutePoints ?? 0) + change.snapped;
            edge.clippedRouteSides = (edge.clippedRouteSides ?? 0) +
              Number(change.parts.length !== 1 || !change.parts[0].start || !change.parts[0].end);
            const slot = edge.walkingSlots.length;
            edge.walkingSlots.push(undefined, undefined);
            for (const [j, part] of change.parts.entries()) {
              const path = adjustedPath(edge.path, part, `${side}:${j}`, originX, originY);
              if (!path) continue;
              const start = part.start ? a : { walking: new Set() };
              const end = part.end ? b : { walking: new Set() };
              const reverse = this.addLane(edge, -1, -lateral, false, side, path, start, end);
              const forward = this.addLane(edge, 1, lateral, false, side, path, start, end);
              if (!edge.walkingSlots[slot] || path.length > edge.walkingSlots[slot].path.length) {
                edge.walkingSlots[slot] = reverse;
                edge.walkingSlots[slot + 1] = forward;
              }
            }
            continue;
          }
          for (const dir of REVERSE_FORWARD) {
            const lane = this.addLane(edge, dir, dir * lateral, false, side);
            edge.walkingSlots?.push(lane);
          }
        }
        this.edges.set(id, edge);
      }
      edge.users.add(key);
      tilesEdges.push(edge);
      if (edge.blockedDrivingSlots) {
        drivingSlots ??= driving.slice();
        drivingSlots.length += edge.blockedDrivingSlots;
      } else drivingSlots?.push(...edge.driving);
      driving.push(...edge.driving);
      if (edge.walkingSlots) {
        walkingSlots ??= [...walking];
        waterPlacement.droppedRoutePoints += edge.droppedRoutePoints;
        waterPlacement.snappedRoutePoints += edge.snappedRoutePoints;
        waterPlacement.clippedRouteSides += edge.clippedRouteSides;
      }
      walkingSlots?.push(...(edge.walkingSlots ?? edge.walking));
      walking.push(...edge.walking);
    }
    for (let i = 0; i < data.plazas.length; i += 7) {
      const p = data.plazas;
      const path = makePath(new Float64Array([originX + p[i], originY + p[i + 1], p[i + 2],
        originX + p[i + 3], originY + p[i + 4], p[i + 5]]), `${key}:plaza:${i}`, style,
      { weight: p[i + 6], cls: ROAD.PEDESTRIAN, source: 0, surface, canWalk });
      const change = plazaWalks?.[i];
      const first = walking.length;
      if (change) {
        walkingSlots ??= [...walking];
        waterPlacement.droppedRoutePoints += change.dropped;
        waterPlacement.snappedRoutePoints += change.snapped;
        waterPlacement.clippedRouteSides += Number(change.parts.length !== 1 || !change.parts[0].start || !change.parts[0].end);
        const parts = change.parts.map((part, j) => adjustedPath(path, part, j, originX, originY)).filter(Boolean);
        parts.sort((a, b) => b.length - a.length);
        for (const part of parts) addPlazaPair(walking, part, zone);
      } else {
        addPlazaPair(walking, path, zone);
      }
      walkingSlots?.push(walking[first], walking[first + 1]);
    }
    // Crossings span several terrain facets. Their portals define the
    // horizontal route; pavement ribbons belong to the separate road lanes.
    let plazaGround = surface;
    if (data.squares?.length && terrain) {
      const heightAt = terrainSampler({ size, terrain });
      plazaGround = (e, n) => {
        const x = e - originX, y = n - originY;
        if (x >= 0 && x < size && y >= 0 && y < size) return heightAt(x, y);
        return sampleGround?.(e, n) ?? heightAt(x, y);
      };
    }
    const squares = attachSquares(key, data.squares, zone, originX, originY, style, plazaGround, canWalk, terraces);
    this.tiles.set(key, { zone, originX, originY, size, references, edges: tilesEdges, driving, drivingSlots, walking,
      activity: data.activity, foodVenues: data.foodVenues, waterPlacement, waterKey, walkingSlots, squares });
    this.tileRevision++;
    if (data.foodVenues?.length) this.venueRevision++;
  }

  canWalk(zone, e, n, h) {
    const size = TILE_SIZE[0];
    const x = Math.floor(e / size) * size, y = Math.floor(n / size) * size;
    return this.waterTiles.get(`${zone}/${x}/${y}`)?.(e - x, n - y, h) ?? true;
  }

  addLane(edge, dir, offset, vehicle, index, path = edge.path, a = edge.a, b = edge.b) {
    const from = dir === 1 ? a : b, to = dir === 1 ? b : a;
    const lane = { path, dir, offset, vehicle, index, from, to, live: true,
      id: `${path.id}:${dir}:${Number(vehicle)}:${index}` };
    const mode = vehicle ? 'driving' : 'walking';
    from[mode].add(lane);
    if (vehicle) to.incoming.add(lane);
    edge[mode].push(lane);
    return lane;
  }

  remove(key) {
    const tile = this.tiles.get(key);
    if (!tile) return;
    this.tileRevision++;
    if (tile.foodVenues?.length) this.venueRevision++;
    for (const edge of tile.edges) {
      edge.users.delete(key);
      if (edge.users.size || !this.edges.delete(edge.path.id)) continue;
      for (const lane of edge.driving) {
        lane.live = false;
        lane.from.driving.delete(lane);
        lane.to.incoming.delete(lane);
      }
      for (const lane of edge.walking) {
        lane.live = false;
        lane.from.walking.delete(lane);
      }
    }
    for (const lane of tile.walking) if (lane.plaza) lane.live = false;
    for (const square of tile.squares) for (const lane of square.lanes) lane.live = false;
    for (const { node, signal } of tile.references) {
      node.signals -= signal;
      if (--node.references === 0) {
        this.nodes.delete(node.id);
        node.location.delete(node);
        if (!node.location.size) this.locations.delete(node.locationId);
      }
    }
    this.waterTiles.delete(tile.waterKey);
    this.tiles.delete(key);
  }

  clear() {
    for (const key of this.tiles.keys()) this.remove(key);
  }
}
