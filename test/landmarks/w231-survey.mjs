import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { readRecords } from '../../pipeline/bake/inputs.js';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';
import { readPbf } from '../../pipeline/osm/pbf.js';

const controls = new Map(LANDMARKS.map(record => [record.id, record]));
const cm = value => Math.round(value * 100) / 100;
export const belem = 'torre-de-belem';
export const fatima = 'basilica-de-fatima';
export const aqueduct = 'aqueduto-das-aguas-livres';
export const wayId = 95408926;
export const wayNodes = [
  [293280878, 38.7267942, -9.1666619],
  [293280880, 38.7306542, -9.1714437],
  [1106335230, 38.7336674, -9.1724114],
];
const outlines = {
  [belem]: { precinct: -19133566, bastion: -19133567, keep: -20078782, gallery: -20078783,
    lower: 1386969006, lightwell: -20078925, gate: 1386969007 },
  [fatima]: { basilica: 1029122076, tower: 159969942, nave: 359248783, chapelNorth: 359248790,
    chapelSouth: 359248791, frontNorth: 359248796, frontSouth: 359248795,
    rearNorth: 359248793, rearSouth: 359248792, choir: 359248789, apse: 359248794,
    leftGallery: 359248784, rightGallery: 359248785, leftSteps: 359248786, rightSteps: 359248787,
    leftLink: 159969941, rightLink: 159969943, leftPier: 359248788, recinto: -5341110,
    canopy: 159968550, chapel: 1258380904, trinity: 159968551 },
};

export function frame(id) {
  const { lat, lon, rotationDeg } = controls.get(id);
  const [e, n] = project(0, lon, lat);
  const a = rotationDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return {
    local(E, N) { return [(E - e) * c - (N - n) * s, -(E - e) * s - (N - n) * c]; },
    global(x, z) { return [e + x * c - z * s, n - x * s - z * c]; },
  };
}

export function terrainReader(dir = 'data/tiles-v10') {
  const cache = new Map();
  return async (e, n) => {
    const [x, y] = tileOf(0, e, n);
    const key = `${x}/${y}`;
    if (!cache.has(key)) {
      cache.set(key, readFile(`${dir}/0/0/${key}.bin.gz`)
        .then(bytes => decodeTile(gunzipSync(bytes))));
    }
    const tile = await cache.get(key);
    return sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
  };
}

export async function readOutlines(id, dir = 'data/features-v4') {
  const localFrame = frame(id);
  const easting = localFrame.global(0, 0);
  const [bx, by] = tileOf(2, ...easting);
  const names = new Map(Object.entries(outlines[id]).map(([name, osmId]) => [osmId, name]));
  const features = new Map();
  for await (const feature of readRecords(`${dir}/0/${bx}_${by}.ndjson.gz`, true, true)) {
    if (!names.has(feature.id)) continue;
    features.set(names.get(feature.id), {
      ...feature, rings: feature.rings.map(ring => ring.map(point => localFrame.local(...point))),
    });
  }
  return Object.fromEntries([...names.values()].map(name => {
    if (!features.has(name)) throw new Error(`Missing OSM footprint ${name} at ${id}`);
    return [name, features.get(name)];
  }));
}

export async function readAqueductWay(path = 'data/raw/portugal-latest.osm.pbf') {
  const points = new Map();
  for await (const block of readPbf(path, { threads: 2, pass: 'ways' })) {
    const way = block.ways?.find(feature => feature.id === wayId);
    if (!way) continue;
    for (const id of way.refs) points.set(id, null);
    break;
  }
  for await (const block of readPbf(path, { threads: 2, pass: 'nodes' })) {
    for (const nodes of block.nodes ?? []) for (let i = 0; i < nodes.ids.length; i++) {
      const id = nodes.ids[i];
      if (points.has(id)) points.set(id, [nodes.lats[i] / 1e7, nodes.lons[i] / 1e7]);
    }
    if (points.size && [...points.values()].every(Boolean)) return [...points].map(([id, point]) => [id, ...point]);
  }
  throw new Error(`Incomplete raw OSM way ${wayId}`);
}

export function aqueductLine(nodes = wayNodes) {
  const { local } = frame(aqueduct);
  return nodes.map(([, lat, lon]) => local(...project(0, lon, lat)));
}

// Working pier stations estimated from the architectural description and the
// valley profile. Both endpoints and the bend retain their exact OSM positions.
export function pierStations(line) {
  const length = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const bend = length(line[0], line[1]), tail = length(line[1], line[2]);
  return [0, 20, 41, 62, 84, 108, 133, 159, 186, 213, 241, 269, 299, 330, 366.5, 403.5,
    438.5, 470, 500, 526, 551, 575, bend, ...[25, 51, 77, 104, 132, 160, 188, 216, 243, 270, 296, 321, tail]
      .map(value => value + bend)];
}

function stationPosition(line, station, bend) {
  const i = station <= bend ? 0 : 1;
  const a = line[i], b = line[i + 1];
  const t = (station - (i ? bend : 0)) / Math.hypot(b[0] - a[0], b[1] - a[1]);
  return a.map((value, k) => value + (b[k] - value) * t);
}

export async function surveyAqueduct(nodes = wayNodes, ground = terrainReader()) {
  const line = aqueductLine(nodes), stations = pierStations(line), bend = stations[22];
  const { global } = frame(aqueduct);
  const dem = openTerrainStore('data/terrain-v7');
  const profile = [];
  for (const [i, station] of stations.entries()) {
    const local = stationPosition(line, station, bend), en = global(...local);
    const next = line[station === 0 || station < bend ? 1 : 2];
    const previous = line[station === 0 || station < bend ? 0 : 1];
    const [dx, dz] = next.map((value, k) => value - previous[k]);
    const length = Math.hypot(dx, dz);
    const height = await ground(...en);
    const width = i === 14 || i === 15 ? 8 : Math.max(4.0, Math.min(7.5, 4 + (85 - height) * 0.065));
    const support = await Promise.all([-1, 0, 1].flatMap(along => [-1, 0, 1].map(across =>
      ground(...global(local[0] + (along * dx * (width + 1.25) / 2 - across * dz * 3.9) / length,
        local[1] + (along * dz * (width + 1.25) / 2 + across * dx * 3.9) / length)))));
    profile.push({ station, local, height, dsm: dem.sample(0, ...en, 'dsm'), open: dem.sample(0, ...en, 'open'),
      width, foot: Math.min(...support) - 0.65, support: [Math.min(...support), Math.max(...support)] });
  }
  const valley = [];
  for (let station = stations[14]; station <= stations[15]; station += 0.5) {
    const en = global(...stationPosition(line, station, bend));
    valley.push([station, await ground(...en), dem.sample(0, ...en, 'dsm')]);
  }
  return { line, stations, profile, valley };
}

export async function readSurvey() {
  const [belemPlan, fatimaPlan, crossing] = await Promise.all([
    readOutlines(belem), readOutlines(fatima), surveyAqueduct(),
  ]);
  return { belemPlan, fatimaPlan, crossing };
}

function literal(object) {
  return '{\n' + Object.entries(object).map(([name, value]) => `  ${name}: ${JSON.stringify(value)},`).join('\n') + '\n}';
}

export async function surveySource() {
  const { belemPlan, fatimaPlan, crossing } = await readSurvey();
  const rings = (plans, omit) => Object.fromEntries(Object.entries(plans)
    .filter(([name]) => !omit.includes(name)).map(([name, data]) =>
      [name, data.rings.map(ring => ring.map(point => point.map(cm)))]));
  const line = crossing.line.map(point => point.map(cm));
  const supports = crossing.profile.map(({ station, width, foot }) => [station, width, foot].map(cm));
  return '// Survey controls from local OpenStreetMap features-v4 and Copernicus ground data.\n' +
    '// Reproduce with node test/landmarks/w231-survey.mjs --write. Local plans are centimetres-rounded metres.\n' +
    'export const belemPlan = ' + literal(rings(belemPlan, ['precinct'])) + ';\n' +
    'export const fatimaPlan = ' + literal(rings(fatimaPlan, ['basilica', 'canopy', 'chapel'])) + ';\n' +
    `export const aqueductAxis = ${JSON.stringify(line)};\n` +
    '// Station, pier width and founding elevation above sea level. Station zero is the SE abutment.\n' +
    'export const aqueductSupports = [\n' + supports.map(row => '  ' + JSON.stringify(row) + ',').join('\n') + '\n];\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--write')) {
    await writeFile(new URL('../../client/landmarks/w231-plans.js', import.meta.url), await surveySource());
  } else {
    const way = await readAqueductWay();
    const { global } = frame(aqueduct);
    const { stations, profile, valley } = await surveyAqueduct(way);
    const deepest = valley.reduce((a, b) => a[1] < b[1] ? a : b);
    console.log(JSON.stringify({ way, stations, profile, deepest,
      bendLonLat: unproject(0, ...global(...aqueductLine(way)[1])) }, null, 2));
  }
}
