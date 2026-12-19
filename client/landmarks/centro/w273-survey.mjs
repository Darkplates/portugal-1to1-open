import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { project, unproject } from '../../../shared/geo.js';
import { polygonMetrics } from '../../../pipeline/bake/geometry.js';
import { lineCentre } from '../audit/geometry.mjs';
import { readFeatures } from './survey.mjs';

const sites = [
  { id: 'barragem-de-castelo-do-bode', name: 'Barragem de Castelo do Bode', seed: [39.5427, -8.31945],
    crest: 124.3, height: 115, length: 402, roadWidth: 7, sill: 105,
    road: 37076136, approaches: [45777080, 45777112], plant: 360309560,
    wall: 98711367, reservoir: -12244426, spillways: [978453213, 1425656416] },
  { id: 'barragem-da-aguieira', name: 'Barragem da Aguieira', seed: [40.3407, -8.19641],
    crest: 125, height: 89, length: 400, roadWidth: 7, sill: 111,
    road: 159076639, approaches: [159074139, 1303147925, 1303147924], plant: 969659867,
    wall: 96917700, reservoir: -9451279, spillways: [1421267822, 1421267823] },
  { id: 'barragem-do-cabril', name: 'Barragem do Cabril', seed: [39.918, -8.1322],
    crest: 297, height: 132, length: 290, roadWidth: 8, sill: 278,
    road: 439910525, approaches: [1426931186, 1426931187], plant: 455366615,
    reservoir: -2665375, spillways: [1426933840, 1426933839] },
];

// The national collector imports these IDs directly. The crest road is the
// primary reference, so its length-weighted centre defines the audit origin.
export const surveySites = sites.map(({ id, seed, road, plant, wall, reservoir, spillways }) => ({
  id, region: 'centro', zone: 0, seed, radius: 500, method: 'line',
  refs: ['l/' + road, ...(wall ? ['l/' + wall] : []), 'a/' + reservoir, 'b/' + plant,
    ...spillways.map(id => 'l/' + id)],
}));

function connectRoad(road, approaches, start) {
  const index = start ? 0 : -1;
  for (;;) {
    const [e, n] = road.at(index);
    const i = approaches.findIndex(path =>
      [path[0], path.at(-1)].some(([x, y]) => x === e && y === n));
    if (i < 0) return road;
    const [branch] = approaches.splice(i, 1);
    const joined = branch[0][0] === e && branch[0][1] === n ? branch.slice(1) : branch.slice(0, -1).reverse();
    road = start ? [...joined.reverse(), ...road] : [...road, ...joined];
  }
}

function indexedPath(points, zero) {
  let distance = 0;
  return points.map(([e, n], i) => {
    if (i) distance += Math.hypot(e - points[i - 1][0], n - points[i - 1][1]);
    return [distance - zero, e, n];
  });
}

function pathPoint(path, station) {
  const right = path.findIndex(([s]) => s >= station);
  if (right < 1) throw new RangeError('Surveyed road does not extend to ' + station + ' m');
  const [a, x, y] = path[right - 1], [b, u, v] = path[right];
  const f = (station - a) / (b - a);
  return [station, x + f * (u - x), y + f * (v - y)];
}

export async function collectW273Survey(features = 'data/features-v4') {
  const round = (n, places = 2) => +n.toFixed(places);
  const output = {};
  for (const [i, site] of sites.entries()) {
    const { id, name, seed: [lat, lon], crest, height, length, roadWidth, sill, road, plant, wall,
      approaches, reservoir, spillways } = site;
    const { refs } = surveySites[i];
    const [e, n] = project(0, lon, lat);
    const records = new Map();
    for await (const feature of readFeatures([e - 500, n - 500, e + 500, n + 500], features)) {
      records.set(feature.t + '/' + feature.id, feature);
    }
    const get = (type, id) => {
      const feature = records.get(type + '/' + id);
      if (!feature) throw new Error(`${name}: missing ${type}/${id}`);
      return feature;
    };
    const route = get('l', road).pts;
    const origin = lineCentre(route).map(n => round(n));
    const [longitude, latitude] = unproject(0, ...origin);
    const extension = approaches.map(id => get('l', id).pts);
    const fullRoad = connectRoad(connectRoad(route, extension, true), extension, false);
    const middle = indexedPath(route, 0).at(-1)[0] / 2;
    const originIndex = fullRoad.indexOf(route[0]);
    const start = indexedPath(fullRoad.slice(0, originIndex + 1), 0).at(-1)[0] + middle - length / 2;
    const profile = indexedPath(fullRoad, start);
    const breaks = [-48, 0, length, length + 48];
    const path = [...profile.filter(([s]) => s > breaks[0] && s < breaks.at(-1)),
      ...breaks.map(s => pathPoint(profile, s))].sort(([a], [b]) => a - b);
    const local = ([e, n]) => [round(e - origin[0]), round(origin[1] - n)];
    const powerhouse = get('b', plant).rings;
    const [plantE, plantN] = polygonMetrics(powerhouse).centroid;
    const [, x, y] = pathPoint(profile, length * .53);
    const [, u, v] = pathPoint(profile, length * .53 + 1);
    const downstream = Math.sign((v - y) * (plantE - x) - (u - x) * (plantN - y));
    if (!downstream) throw new Error(name + ': cannot orient downstream face');
    const shell = wall ? get('l', wall).pts : get('a', reservoir).rings[0];
    // Keep only the nearby reservoir boundary where Cabril has no mapped dam outline.
    const outline = wall ? shell : shell.slice(24, 60);
    const spill = spillways.map(id => get('l', id).pts.map(local));
    output[id] = { name, lat: round(latitude, 9), lon: round(longitude, 9), origin, crest, height,
      length, roadWidth, sill, downstream, refs, road, plant,
      path: path.map(([s, e, n]) => [round(s), ...local([e, n])]),
      outline: outline.map(local), powerhouse: powerhouse.map(ring => ring.map(local)), spill };
  }
  return output;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const survey = await collectW273Survey();
  const source = '// Generated by w273-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W273_SURVEY = {\n' + Object.entries(survey).map(([id, site]) =>
      `  ${JSON.stringify(id)}: {\n` + Object.entries(site).map(([key, value]) =>
        `    ${key}: ${JSON.stringify(value)},\n`).join('') + '  },\n').join('') + '};\n';
  const target = new URL('./w273-data.js', import.meta.url);
  if (process.argv.includes('--check')) {
    const existing = (await readFile(target, 'utf8')).replace(/\r\n/g, '\n');
    if (existing !== source) throw new Error('W273 survey data differ from features-v4');
  } else {
    await writeFile(target, source);
  }
}
