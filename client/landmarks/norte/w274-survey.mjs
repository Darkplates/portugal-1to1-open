import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { bounds, cleanPoints, polygonMetrics } from '../../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../../pipeline/bake/features.js';
import { readPbf } from '../../../pipeline/osm/pbf.js';
import { l2CellOf, project, unproject } from '../../../shared/geo.js';
import { lineCentre } from '../audit/geometry.mjs';
import { featureCenter, readNearby } from './inspect-osm.mjs';
import { tileReader } from './w236-survey.mjs';

// Elevations are metres ASL, including the edition-10 tailwater reference.
// The primary crest roads are used where the area relation encloses more
// than the crest. Each gate control traces one opening in plan.
const definitions = {
  'barragem-de-crestuma-lever': {
    name: 'Barragem de Crestuma-Lever', seed: [41.072, -8.4863], relation: -2915594,
    road: [447493944, 1426102939, 1426102937, 1426102936], extend: [16, 37],
    crest: 25.5, heightM: 65, lengthM: 470, width: 8.2, tail: 2, upstream: 13,
    downstream: [-114, 97], gateWidth: 30.2, gateBottom: -1, gateStyle: 'wagon',
    gates: [1426102927, 1426102928, 1426102929, 1426102930, 1426102931, 1426102932, 1426102933, 1426102934],
    lock: 793523026, lockFall: 13.9, lockLength: 92.4,
    tailFragment: [-59, 305, -3688750, 16.62],
    plantGuide: [1227765299], plantBase: 4, plantHeight: 16,
  },
  'barragem-do-carrapatelo': {
    name: 'Barragem do Carrapatelo', seed: [41.08555, -8.13106], relation: -1694464,
    road: [1427370840], extend: [74, 100],
    crest: 55, heightM: 57, lengthM: 400, width: 8, tail: 14, upstream: 46.5,
    downstream: [-162, -88], gateWidth: 26, gateBottom: 31.8,
    gates: [1427370818, 1427370819, 1427370820, 1427370829, 1427370830, 1427370828],
    lock: 503723445, lockFall: 35, lockLength: 95,
    tailFragment: [0, 307, -3688751, 31.94],
    plant: 1227180206, plantBase: 16, plantHeight: 26,
    plantFacade: { windowPitch: 10, sill: .58, head: .86, roofRise: .9, craneGate: 2 },
  },
  'barragem-da-regua': {
    name: 'Barragem da Régua', seed: [41.1461, -7.74], relation: -2915595,
    aliases: ['Barragem de Bagaúste'], road: [127631419, 1424661539, 1462949342],
    crest: 81, heightM: 41, lengthM: 350, width: 6, tail: 45, upstream: 73.5,
    downstream: [-132, 25], gateWidth: 26, gateBottom: 58.3,
    gates: [1424661525, 1424661529, 1424661522, 1424661518, 1424661534],
    lock: 503721547, lockFall: 28.5, lockLength: 91.7,
    plant: 1227763069, plantBase: 47, plantHeight: 27,
  },
  'barragem-da-valeira': {
    name: 'Barragem da Valeira', seed: [41.1608, -7.3733], relation: -2915548,
    road: [1427613538], extend: [9, 5],
    crest: 113, heightM: 48, lengthM: 380, width: 6, tail: 74, upstream: 105,
    downstream: [-146, 115], gateWidth: 26, gateBottom: 90.1,
    gates: [1427613499, 1427613500, 1427613506, 1427613502, 1427613501],
    lock: 503719888, lockFall: 33, lockLength: 92.3,
    plant: 1227760443, plantBase: 77, plantHeight: 28,
    plantFacade: { windowPitch: 11, sill: .6, head: .85, roofRise: 1, craneGate: 2 },
  },
  'barragem-do-pocinho': {
    name: 'Barragem do Pocinho', seed: [41.13556, -7.11442], relation: -1723003,
    road: [34509032, 1427393177], roadSpan: [1, 8], extend: [29, 23],
    crest: 139, heightM: 49, lengthM: 430, width: 6.4, tail: 104, upstream: 125.5,
    downstream: [-137, 8], gateWidth: 26, gateBottom: 112.2,
    gates: [1427408736, 1427408737, 1427408738, 1427408739],
    lock: 503716093, lockFall: 22, lockLength: 93.3,
    plant: 1227761012, plantBase: 106, plantHeight: 22,
  },
  'barragem-do-alto-lindoso': {
    name: 'Barragem do Alto Lindoso', seed: [41.87380, -8.2028], relation: -16487197,
    crest: 339, heightM: 110, lengthM: 297, width: 7, tail: 255, upstream: 338,
    downstream: [-80, -240], deep: [-22, -201], cutRun: 112,
    spill: [[1247333904, 3], [1247333901, 3]],
    plant: 1416194946, plantHeight: 8,
  },
  'barragem-da-canicada': {
    name: 'Barragem da Caniçada', seed: [41.65269, -8.23221], relation: -2441815,
    road: [183404427], trim: [15.5, 15.5],
    crest: 163, heightM: 76, lengthM: 246, width: 7, tail: 86, upstream: 162,
    downstream: [-58, 4], deep: [94, 8], cutRun: 117,
    spillSill: 157.5,
    spill: [[1432376306, 1], [1432376307, 1], [1432376308, 1], [1432376309, 1]],
    plant: 1227767801, plantHeight: 9,
  },
  'barragem-do-alto-rabagao': {
    name: 'Barragem do Alto Rabagão', aliases: ['Barragem dos Pisões'],
    seed: [41.73972, -7.85778], relation: -2449098,
    road: [33738823], roadSpan: [0, 34], trim: [27, 16.4], archSpan: [7, 17],
    crest: 880, heightM: 94, lengthM: 1970, width: 8, tail: 796, upstream: 880,
    downstream: [329, -267], deep: [360, -219], cutRun: 155,
    spill: [[183928007, 1], [183928021, 1]],
    plant: 183928048, plantHeight: 13,
  },
};

const round = value => +value.toFixed(3) || 0;
const cm = value => Math.round(value * 100) / 100 || 0;
const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function connect(ways) {
  const pending = ways.slice(1).map(way => way.slice());
  const path = ways[0].slice();
  while (pending.length) {
    const tail = path.at(-1), head = path[0];
    const i = pending.findIndex(way => [way[0], way.at(-1)]
      .some(p => Math.min(length(p, head), length(p, tail)) < .02));
    if (i < 0) throw new Error('Disconnected survey ways');
    const [way] = pending.splice(i, 1);
    if (length(way[0], tail) < .02) path.push(...way.slice(1));
    else if (length(way.at(-1), tail) < .02) path.push(...way.reverse().slice(1));
    else if (length(way.at(-1), head) < .02) path.unshift(...way.slice(0, -1));
    else path.unshift(...way.reverse().slice(0, -1));
  }
  return cleanPoints(path);
}

function stationOf(path, point) {
  let travelled = 0, nearest = Infinity, station = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], span = length(a, b);
    const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * (b[0] - a[0]) +
      (point[1] - a[1]) * (b[1] - a[1])) / span ** 2));
    const distance = length(point, lerp(a, b, t));
    if (distance < nearest) {
      nearest = distance;
      station = travelled + t * span;
    }
    travelled += span;
  }
  return station;
}

function downstreamSide(path, tail, valley) {
  let along = valley && stationOf(path, valley);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], span = length(a, b);
    if (along !== undefined && along > span) {
      along -= span;
      continue;
    }
    return (tail[0] - a[0]) * (b[1] - a[1]) - (tail[1] - a[1]) * (b[0] - a[0]);
  }
  throw new Error('Unresolved dam alignment direction');
}

function trimEnds(path, trim) {
  const cut = (points, amount) => {
    let remaining = amount, i = 1;
    for (; i < points.length - 1 && remaining >= length(points[i - 1], points[i]); i++) {
      remaining -= length(points[i - 1], points[i]);
    }
    return [lerp(points[i - 1], points[i], remaining / length(points[i - 1], points[i])), ...points.slice(i)];
  };
  return cut(cut(path, trim[0]).reverse(), trim[1]).reverse();
}

function archFromAbutments(a, b, downstream, span) {
  const chord = length(a, b), centre = lerp(a, b, .5);
  const right = [(b[1] - a[1]) / chord, (a[0] - b[0]) / chord];
  const toTail = downstream.map((v, i) => v - centre[i]);
  const side = Math.sign(right[0] * toTail[0] + right[1] * toTail[1]);
  const curve = bulge => Array.from({ length: 19 }, (_, i) => {
    const t = i / 18;
    return lerp(a, b, t).map((v, j) => v - side * right[j] * 4 * t * (1 - t) * bulge);
  });
  let lo = 0, hi = span / 2;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2, path = curve(mid);
    const measured = path.slice(1).reduce((sum, p, j) => sum + length(p, path[j]), 0);
    if (measured < span) lo = mid;
    else hi = mid;
  }
  return curve((lo + hi) / 2);
}

async function rawWays(input) {
  const ids = new Set([1215522701, 103372130, 1215522704, 1227765299]);
  const paths = new Map(), nodes = new Map();
  for await (const { ways = [] } of readPbf(input, { threads: 2, pass: 'ways' })) {
    for (const { id, refs } of ways) {
      if (!ids.has(id)) continue;
      paths.set(id, refs);
      for (const ref of refs) nodes.set(ref, null);
    }
    if (paths.size === ids.size) break;
  }
  for await (const { nodes: batches = [] } of readPbf(input, { threads: 2, pass: 'nodes' })) {
    for (const { ids, lons, lats } of batches) for (let i = 0; i < ids.length; i++) {
      if (nodes.has(ids[i])) nodes.set(ids[i], project(0, lons[i] / 1e7, lats[i] / 1e7).map(cm));
    }
  }
  if (paths.size !== ids.size || [...nodes.values()].some(point => point === null)) {
    throw new Error('Incomplete raw OSM dam controls');
  }
  return new Map([...paths].map(([id, refs]) => [id, Array.from(refs, ref => nodes.get(ref))]));
}

const searchRadius = 1600;
const waterControls = spec => spec.gates ?? spec.spill?.map(([id]) => id) ?? [];
const referenceIds = spec => [...spec.road, ...waterControls(spec),
  ...[spec.lock, spec.plant].filter(Boolean)];

// Ready for the national audit's normal feature-v4 collector.
export const surveySites = Object.entries(definitions).filter(([, spec]) => spec.road).map(([id, spec]) => ({
  id, region: 'norte', zone: 0, seed: spec.seed, radius: searchRadius, method: 'line',
  refs: referenceIds(spec).map(ref => `${ref === spec.plant ? 'b' : 'l'}/${ref}`),
}));

export async function collectSurvey(features = 'data/features-v4', tiles = 'data/tiles-v10',
  raw = 'data/raw/portugal-latest.osm.pbf') {
  const rawSources = await rawWays(raw);
  const { tile, ground } = tileReader(tiles);
  const cache = new Map();
  return Object.fromEntries(Object.entries(definitions).map(([id, spec]) => {
    const { seed, downstream, deep, road, roadSpan, extend, trim, archSpan, gates, lock, spill, plant, plantGuide,
      tailFragment, ...fields } = spec;
    const origin = project(0, seed[1], seed[0]);
    const absolute = ([e, n]) => [e + origin[0], n + origin[1]];
    const nearby = readNearby(features, ...origin, searchRadius, cache);
    const source = (ref, type = 'l') => {
      const feature = nearby.find(f => f.t === type && f.id === ref);
      if (!feature) throw new Error(`${id}: missing ${type}/${ref}`);
      return feature;
    };
    const tail = absolute(downstream);
    let path, anchor, audit;
    if (road) {
      path = connect(road.map(ref => source(ref).pts));
      anchor = lineCentre(cleanPoints(source(road[0]).pts));
      if (roadSpan) path = path.slice(roadSpan[0], roadSpan[1] + 1);
      if (extend) {
        const [a, b] = path, [c, d] = path.slice(-2);
        path = [lerp(a, b, -extend[0] / length(a, b)), ...path, lerp(c, d, 1 + extend[1] / length(c, d))];
      }
    } else {
      const north = rawSources.get(103372130)[0];
      const southBoundary = rawSources.get(1215522701);
      const south = lerp(southBoundary[0], southBoundary.at(-1), .5);
      path = archFromAbutments(north, south, tail, spec.lengthM);
      anchor = path[9];
      const outline = connect([1215522701, 103372130, 1215522704].map(ref => rawSources.get(ref)));
      const centre = polygonMetrics([outline]).centroid;
      audit = [id, 0, ...centre.map(cm), ...anchor.map((value, i) => cm(value - centre[i]))];
    }
    const limits = archSpan?.map(i => path[i]);
    if (trim) path = trimEnds(path, trim);
    let [a, b] = [path[0], path.at(-1)];
    const side = archSpan ? downstreamSide(path, tail, absolute(deep)) :
      (tail[0] - a[0]) * (b[1] - a[1]) - (tail[1] - a[1]) * (b[0] - a[0]);
    if (side < 0) {
      path.reverse();
      [a, b] = [b, a];
    }
    const angle = Math.atan2(a[1] - b[1], b[0] - a[0]), c = Math.cos(angle), s = Math.sin(angle);
    const local = ([e, n]) => [(e - anchor[0]) * c - (n - anchor[1]) * s,
      -(e - anchor[0]) * s - (n - anchor[1]) * c].map(round);
    const [lon, lat] = unproject(0, ...anchor).map(value => +value.toFixed(8));
    const station = point => round(stationOf(path, point));
    const gateStations = gates?.map(ref => station(featureCenter(source(ref)))).sort((a, b) => a - b);
    const spillways = spill?.map(([ref, count]) => ({ at: local(featureCenter(source(ref))), count }));
    const chamber = lock && source(lock).pts.toSorted((a, b) => length(a, tail) - length(b, tail)).map(local);
    const house = plant ? source(plant, 'b').rings[0] : plantGuide.flatMap(ref => rawSources.get(ref));
    const plantFloor = spec.plantBase ?? round(ground(...polygonMetrics([house]).centroid) - 1);
    const crestPath = path.map(local), footprint = cleanPoints(house).map(local);
    const signedArea = footprint.reduce((sum, [x, z], i) => {
      const [u, v] = footprint[(i + 1) % footprint.length];
      return sum + x * v - z * u;
    }, 0);
    if (signedArea > 0) footprint.reverse();
    const points = [...crestPath, ...footprint, ...(chamber ?? []), ...(spillways ?? []).map(({ at }) => at)];
    const radius = Math.ceil(Math.max(...points.map(point => Math.hypot(...point))) + 45);
    let tailwaterPatch;
    if (tailFragment) {
      const [x, y, ref, height] = tailFragment;
      const decoded = tile(x * 512 + 1, y * 512 + 1);
      const area = decoded.areas.find(area => area.id === ref && Math.abs(area.z - height) < .02);
      if (!area) throw new Error(`${id}: unresolved tailwater fragment ${ref}`);
      const [outer] = area.rings;
      const vertices = Array.from({ length: outer.length / 2 }, (_, i) =>
        local([decoded.originX + outer[2 * i], decoded.originY + outer[2 * i + 1]]));
      const { minX, minY, maxX, maxY } = bounds(vertices);
      tailwaterPatch = { ref, height, bounds: [minX, minY, maxX, maxY] };
    }
    const plantCell = plant ? ownerOfBuilding({ box: bounds(house) }, 2) : null;
    const cells = new Set(plantCell ? [plantCell.join('/')] : []);
    for (const ref of road ?? []) {
      const { minX, minY, maxX, maxY } = bounds(source(ref).pts);
      const [x0, y0] = l2CellOf(minX, minY), [x1, y1] = l2CellOf(maxX, maxY);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) cells.add(`${x}/${y}`);
    }
    return [id, {
      ...fields, lat, lon, rotationDeg: +(angle * 180 / Math.PI).toFixed(7), groundM: round(ground(...anchor)),
      radius, audit, road: road ?? [], path: crestPath, downstream: local(tail),
      gates: gateStations, spillways, chamber, tailwaterPatch, archRange: limits?.map(station).sort((a, b) => a - b),
      valley: deep ? station(absolute(deep)) : undefined,
      plant: { id: plant ?? null, ring: footprint, floor: plantFloor, cell: plantCell },
      lineRefs: [...new Set([...(road ?? []), ...waterControls(spec), ...(lock ? [lock] : [])])],
      bakeCells: [...cells].sort().map(key => '0/' + key),
    }];
  }));
}

export function supplementalControls(plans) {
  return Object.values(plans).flatMap(({ audit }) => audit ? [audit] : []);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plans = await collectSurvey();
  const source = '// Generated by w274-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W274_PLANS = {\n' + Object.entries(plans).map(([id, site]) =>
      `  ${JSON.stringify(id)}: {\n` + Object.entries(site).filter(([, value]) => value !== undefined)
        .map(([key, value]) => `    ${key}: ${JSON.stringify(value)},\n`).join('') + '  },\n').join('') + '};\n';
  const target = new URL('./w274-plans.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== source) throw new Error('W274 survey differs from the checked-in controls');
  } else writeFileSync(target, source);
}
