import { ROAD, RF, TILE_SIZE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS, bridgeForLine } from '../../client/landmarks/bridge-decks.js';
import { VASCO_VIADUCT } from '../../client/landmarks/bridge-light-plans.js';
import { bridgeLineParts, bridgeTrafficProfile, bridgeTransitDatum } from '../../client/landmarks/bridge-line-profile.js';
import { build as buildLife } from '../../client/life/build.js';
import { LifeGraph, sampleLane, samplePath } from '../../client/life/graph.js';
import routes from '../../client/life/routes.generated.js';
import { decodePath } from '../../client/life/transit.js';
import { bakeReader } from './bake.mjs';

export const trafficBridges = Object.freeze({
  'ponte-25-de-abril': {
    road: [10073105, 22286596], railway: [22281159, 26739898], train: 'Alfa-Sul',
    approach: [438739985, 683823411, 26739991, 22282352],
  },
  'ponte-vasco-da-gama': {
    road: [405372510, 405372511], approach: [1330620356, 344085224, 344085225, 29104538],
  },
  'ponte-da-arrabida': {
    road: [12300807, 447313532, 460986073, 460986074],
    approach: [483715765, 447313062, 460839284, 37406652],
  },
  'ponte-dom-luis-i': {
    road: [165660759], railway: [31572985, 165660757], train: 'Porto-D',
    approach: [1281794565, 1281794566, 332760505, 332760570, 31572903, 98835848],
  },
});

export function bridgeCoordinates(id) {
  const [lat, lon, angle, length] = BRIDGE_PLACEMENTS[id];
  const [e, n] = project(0, lon, lat);
  const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return {
    length,
    local(x, y) { return [(x - e) * c - (y - n) * s, -(x - e) * s - (y - n) * c]; },
    world(x, z = 0) { return [e + x * c - z * s, n - x * s - z * c]; },
  };
}

const read = bakeReader(), tiles = new Map(), size = TILE_SIZE[0];
function getTile(x, y) {
  const key = `0/0/${x}/${y}`;
  if (!tiles.has(key)) {
    const tile = read(0, x, y);
    tiles.set(key, tile && { ...tile, key, size, originX: x * size, originY: y * size });
  }
  return tiles.get(key);
}

export function bridgeTiles(id, margin = 0) {
  const { world, length } = bridgeCoordinates(id);
  const path = id === 'ponte-vasco-da-gama' && margin
    ? VASCO_VIADUCT.map(([x, , z]) => [x, z])
    : [[-length / 2 - margin, 0], [length / 2 + margin, 0]];
  const found = new Set();
  for (let i = 1; i < path.length; i++) {
    const [x0, z0] = path[i - 1], [x1, z1] = path[i];
    const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 96);
    for (let j = 0; j <= steps; j++) for (const z of [-32, 0, 32]) {
      const tile = getTile(...tileOf(0, ...world(x0 + (x1 - x0) * j / steps, z0 + (z1 - z0) * j / steps + z)));
      if (tile) found.add(tile);
    }
  }
  return [...found];
}

// Use the runtime graph with the actual worker's traffic path builder. Include
// only the audited ways to avoid building unrelated pedestrian paths.
const graphs = new Map();
function graphFor(id, corrected = false) {
  const key = corrected ? id + '/reference' : id;
  if (graphs.has(key)) return graphs.get(key);
  const graph = new LifeGraph();
  const ways = new Set([...trafficBridges[id].road, ...trafficBridges[id].approach]);
  // The straight part of the eastern estuary viaduct is an additional
  // control. Its roads keep their two independent v10 approach grades.
  for (const tile of bridgeTiles(id, 440)) {
    const roads = tile.roads.filter(road => ways.has(road.id) ||
      id === 'ponte-vasco-da-gama' && [344078815].includes(road.id));
    if (!roads.length) continue;
    const selected = corrected ? roads.flatMap(road => bridgeLineParts(tile, road).map(part => part.road)) : roads;
    const { data } = buildLife({ ...tile, roads: selected, areas: [], points: [], buildings: [] }, { level: 0 });
    graph.add(tile.key, data, undefined, tile.terrain);
  }
  graphs.set(key, graph);
  return graph;
}

export function roadWitnesses(id, targetStation, reach, corrected = false, step = 34) {
  const frame = bridgeCoordinates(id), graph = graphFor(id, corrected), results = [];
  for (const { path, driving } of graph.edges.values()) {
    const lane = driving.find(lane => lane.offset !== 0) ?? driving[0];
    if (!lane) continue;
    const samples = Math.max(1, Math.ceil(path.length / step));
    for (let i = 0; i < samples; i++) {
      const at = sampleLane(lane, (i + .5) * path.length / samples);
      const [x, z] = frame.local(at.e, at.n);
      if (Math.abs(x - targetStation) > reach || Math.abs(z) > 18 + Math.max(0, x - 680) * .10) continue;
      results.push({ ...at, x, z, way: path.source, kind: i % 4 === 2 ? 'bus' : 'car',
        phase: path.flags & RF.BRIDGE ? 'bridge' : 'approach' });
    }
  }
  return results;
}

export function railWitnesses(id, targetStation, reach) {
  const routeId = trafficBridges[id].train;
  if (!routeId) return [];
  const frame = bridgeCoordinates(id), route = routes.find(r => r.id === routeId);
  const lead = id === 'ponte-25-de-abril' ? 25.8 : 11.6;
  // Fixed carriage checkpoints on the route geometry represent both
  // directions reproducibly even when no service is in frame at 15:00.
  return route.paths.flatMap((record, direction) => {
    const path = decodePath(record);
    const result = [];
    for (let i = 0; i < path.points.length - 3; i += 3) {
      const a = frame.local(path.points[i], path.points[i + 1])[0];
      const b = frame.local(path.points[i + 3], path.points[i + 4])[0];
      const station = targetStation + direction * 24 - 12;
      if ((station - a) * (station - b) > 0 || a === b) continue;
      const d = path.lengths[i / 3], span = path.lengths[i / 3 + 1] - d;
      const centre = d + span * (station - a) / (b - a);
      for (const offset of [-lead, 0, lead]) {
        const at = samplePath(path, centre + offset, {}, 2);
        const [x, z] = frame.local(at.e, at.n);
        if (Math.abs(x - targetStation) < reach && Math.abs(z) < 6 && !path.hidden[at.segment]) {
          result.push({ ...at, x, z, kind: 'rail', route: routeId });
        }
      }
    }
    return result;
  });
}

export function referenceHeight(id, at, graded = false) {
  const frame = bridgeCoordinates(id);
  if (at.kind === 'rail') {
    // Top of the authored railhead on 25 de Abril. D. Luis I's metro
    // runs on the upper iron deck and has no separate landmark rails.
    return graded ? bridgeTransitDatum(0, at.route, at.e, at.n, at.h, true) : at.h;
  }
  const profile = bridgeTrafficProfile(0, at.way);
  return at.h + (graded && profile &&
    (at.x < profile.range[0] || at.x > profile.range[1]) ? .05 : 0);
}

// Blue grade proxies in the reference image identify where Ground still
// needs to rebuild an approach. Never paint a proxy over a landmark deck.
export function approachRibbon(id, station, reach) {
  const coordinates = bridgeCoordinates(id), positions = [];
  for (const tile of bridgeTiles(id,440)) for (const road of tile.roads) {
    if (road.cls !== ROAD.MOTORWAY && road.cls !== ROAD.SECONDARY) continue;
    const profile = bridgeTrafficProfile(0,road.id);
    if (!profile || ![...trafficBridges[id].road,...trafficBridges[id].approach].includes(road.id)) continue;
    const [lo,hi]=profile.range;
    if (station+reach<lo-profile.blend || station-reach>hi+profile.blend) continue;
    for (const part of bridgeLineParts(tile,road)) {
      if (part.owner) continue;
      const {pts,z}=part.road;
      for (let i=1;i<z.length;i++) {
        const ae=tile.originX+pts[2*i-2],an=tile.originY+pts[2*i-1];
        const be=tile.originX+pts[2*i],bn=tile.originY+pts[2*i+1];
        const [x]=coordinates.local((ae+be)/2,(an+bn)/2);
        if (Math.abs(x-station)>reach || (x>=lo && x<=hi) ||
            x<lo-profile.blend || x>hi+profile.blend) continue;
        const length=Math.hypot(be-ae,bn-an);
        if (length<.001) continue;
        const width=road.cls===ROAD.SECONDARY?2.8:5.7;
        const de=(bn-an)/length*width,dn=(ae-be)/length*width;
        const a=[ae-de,z[i-1]+.05,an-dn],b=[ae+de,z[i-1]+.05,an+dn];
        const c=[be-de,z[i]+.05,bn-dn],d=[be+de,z[i]+.05,bn+dn];
        positions.push(...a,...c,...b,...c,...d,...b);
      }
    }
  }
  return positions;
}

export function mappedRoads(id) {
  const ways = new Set([...trafficBridges[id].road, ...(trafficBridges[id].railway ?? [])]);
  return bridgeTiles(id, 440).flatMap(tile => tile.roads.filter(road => ways.has(road.id))
    .map(road => ({ tile, road, rail: road.cls === ROAD.RAIL || road.cls === ROAD.LIGHT_RAIL })));
}
