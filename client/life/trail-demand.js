import { AREA, PT, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';

const TRAILS = Object.freeze({
  cell: 64, refresh: 16, near: 300, far: 1000, urbanNear: 110, urbanFar: 650, urbanVisits: 45,
  base: 4, footway: 2, attraction: 2, maxVisits: 6, beach: 5, firstMonth: 5, lastMonth: 9,
  remoteShare: .18, gap: 12, extraGap: 18, stopEvery: 4, rest: 15, extraRest: 40,
  pathBias: 1.5, trackBias: 2, jitter: 65,
});

// Sparse 64 m bins keep the main thread independent of footprint complexity.
export function activityCells(tile) {
  const cells = new Map();
  function cell(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const e = (Math.floor(x / TRAILS.cell) + .5) * TRAILS.cell;
    const n = (Math.floor(y / TRAILS.cell) + .5) * TRAILS.cell;
    const key = e + '/' + n;
    if (!cells.has(key)) cells.set(key, { e, n, buildings: 0, visits: 0 });
    return cells.get(key);
  }
  for (const building of tile.buildings ?? []) {
    const bin = cell(building.ring?.[0], building.ring?.[1]);
    if (!bin) continue;
    bin.buildings++;
    if (building.landmark) bin.visits++;
  }
  for (const point of tile.points ?? []) {
    if (point.kind !== PT.VIEWPOINT && point.kind !== PT.BUS_STOP && point.kind !== PT.POI_FOOD &&
        point.kind !== PT.POI_SHOP && point.kind !== PT.PARKING_ENTRANCE) continue;
    const bin = cell(point.x, point.y);
    if (bin) bin.visits++;
  }
  for (const area of tile.areas ?? []) {
    if (area.cls !== AREA.PARKING && area.cls !== AREA.BEACH) continue;
    const ring = area.rings?.[0], bin = cell(ring?.[0], ring?.[1]);
    if (bin) bin[area.cls === AREA.BEACH ? 'beach' : 'parking'] = true;
  }
  for (const { cls, pts } of tile.roads ?? []) {
    const kind = cls === ROAD.PATH || cls === ROAD.TRACK ? 'trail' :
      cls === ROAD.FOOTWAY || cls === ROAD.STEPS ? 'footway' :
      cls === ROAD.PEDESTRIAN || cls === ROAD.RESIDENTIAL ? 'street' : null;
    if (!kind) continue;
    const bin = cell(pts?.[0], pts?.[1]);
    if (bin) bin[kind] = true;
  }
  return [...cells.values()];
}

export function localDemand(graph, player, month) {
  let near = 0, far = 0, visits = 0, beach = false, parking = false;
  let trail = false, footway = false, street = false, mapped = false;
  for (const tile of graph.tiles.values()) {
    if (tile.zone !== player.zone || !tile.activity) continue;
    mapped = true;
    for (const bin of tile.activity) {
      const d2 = (tile.originX + bin.e - player.e) ** 2 + (tile.originY + bin.n - player.n) ** 2;
      if (d2 > TRAILS.far ** 2) continue;
      far += bin.buildings;
      if (d2 > TRAILS.near ** 2) continue;
      near += bin.buildings;
      visits += bin.visits;
      beach ||= bin.beach;
      parking ||= bin.parking;
      trail ||= bin.trail;
      footway ||= bin.footway;
      street ||= bin.street;
    }
  }
  // Preserve legacy payloads and dedicated pedestrian streets. Parking near
  // trails is a trailhead proxy, counted once even across clipped polygons.
  const share = !mapped || (street && !trail && !footway) ? 1 :
    Math.min(1, Math.max(near / TRAILS.urbanNear, far / TRAILS.urbanFar, visits / TRAILS.urbanVisits)) ** 3;
  const seasonal = beach && month >= TRAILS.firstMonth && month <= TRAILS.lastMonth;
  const base = TRAILS.base + (footway && !trail ? TRAILS.footway : 0) +
    Math.min(TRAILS.maxVisits, (visits + (parking && trail ? 1 : 0)) * TRAILS.attraction) +
    (seasonal ? TRAILS.beach : 0);
  return { share, base, remote: share < TRAILS.remoteShare };
}

export function demandAt(graph, player, month, previous) {
  if (previous?.revision === graph.tileRevision && previous?.month === month && previous?.zone === player.zone &&
      Math.hypot(player.e - previous.e, player.n - previous.n) < TRAILS.refresh) return previous;
  return { ...localDemand(graph, player, month), revision: graph.tileRevision, month,
    zone: player.zone, e: player.e, n: player.n };
}

export function walkerLimit(demand, ceiling, intensity) {
  const floor = Math.min(ceiling, demand.base * intensity);
  return Math.round(floor + (ceiling - floor) * demand.share);
}

// Rank both directed lanes independently. The random term avoids choosing
// a regular sequence of points along the nearest route.
export function rankHiker(choice, at, player) {
  const { seed, lane } = choice;
  const bias = lane.path.cls === ROAD.TRACK ? TRAILS.trackBias : lane.path.cls === ROAD.PATH ? TRAILS.pathBias : 1;
  choice.rank = bias * Math.hypot(at.e - player.e, at.n - player.n) + hash32(seed, 91) % TRAILS.jitter;
  choice.gap = TRAILS.gap + hash32(seed, 92) % TRAILS.extraGap;
}

export function hikerPause(seed, count) {
  return count % TRAILS.stopEvery === 1 ? TRAILS.rest + hash32(seed, 94) % TRAILS.extraRest : 0;
}
