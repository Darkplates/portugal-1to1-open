import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { project, unproject } from '../../../shared/geo.js';
import { polygonMetrics } from '../../../pipeline/bake/geometry.js';
import { longAxis } from '../audit/geometry.mjs';
import { readFeatures } from './survey.mjs';
import { tileSurvey } from './w237-survey.mjs';

const sites = [
  {
    id: 'torre-de-centum-cellas', name: 'Torre de Centum Cellas', seed: [40.37764, -7.34278],
    radius: 85, heightM: 12, buildings: [269008441, 763444258, 763444259], controls: ['a/248877887'],
  },
  {
    id: 'castelo-de-pinhel', name: 'Castelo de Pinhel', seed: [40.77738, -7.06202],
    radius: 240, heightM: 22, buildings: [151085399, 151085410, 988332243],
    walls: [150275881, 1393282020], gates: [1639586470, 9135467235, 9135467233, 9135467242, 9135467250],
  },
  {
    id: 'torre-de-dornes', name: 'Torre de Dornes', seed: [39.77145, -8.26939],
    radius: 60, heightM: 20, buildings: [367973887, 367973888, 1381669824], controls: ['l/1381669834', 'l/351529652'],
  },
  {
    id: 'castelo-mendo', name: 'Castelo Mendo', seed: [40.59221, -6.94947],
    radius: 260, heightM: 12, point: 5908983962, buildings: [625687522, 625732338, -8700130],
    walls: [
      625681935, 625681949, 625681944, 625681947, 625681958, 625685133, 625688909,
      625681957, 625681941, 625732347, 625732346, 625681956, 625681955, 625732343,
      625681940, 625732315, 625732314, 625732341, 625681939, 625732340, 625681954,
      625681953, 625732337, 625732336, 625681938, 625732335, 625681952, 625732334,
      625686106, 625686107, 625681951, 625732331, 625732332, 625681937, 625732330,
      625732324, 625732325, 625735945, 625735934, 625735946, 625735933, 625689335,
      625735928, 625735949, 625735950, 625735952, 625732319, 625685567, 625732316,
      625732317, 627112271, 627112274, 627112272, 625732355, 625689147,
    ],
    gates: [2885539329, 5908983915, 5908983916, 5908983928, 5908983929],
  },
];

export const surveySites = sites.map(({ id, seed, radius, point, buildings, walls = [], gates = [], controls = [] }) => ({
  id, region: 'centro', zone: 0, seed, radius, method: point ? 'point' : 'centroid',
  refs: [...(point ? ['p/' + point] : []), ...buildings.map(id => 'b/' + id), ...walls.map(id => 'l/' + id),
    ...gates.map(id => 'p/' + id), ...controls],
}));

const round = (value, digits = 2) => +value.toFixed(digits) || 0;

function densify(points, step) {
  const stations = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [u, v] = points[i];
    const count = Math.ceil(Math.hypot(u - x, v - y) / step);
    for (let j = 1; j <= count; j++) stations.push([x + (u - x) * j / count, y + (v - y) * j / count]);
  }
  return stations;
}

export async function collectW288Survey({ featuresDir = 'data/features-v4', tilesDir } = {}) {
  const { ground } = tileSurvey(tilesDir);
  const output = {};
  for (const [i, { id, name, seed, radius, heightM, buildings, walls = [], gates = [], point }] of sites.entries()) {
    const { refs } = surveySites[i];
    const [e, n] = project(0, seed[1], seed[0]);
    const features = new Map(refs.map(ref => [ref, null]));
    for await (const item of readFeatures([e - radius, n - radius, e + radius, n + radius], featuresDir)) {
      const key = item.t + '/' + item.id;
      if (features.has(key)) features.set(key, item);
    }
    for (const [key, feature] of features) if (!feature) throw new Error(`${id}: missing OSM ${key}`);
    const main = features.get(refs[0]);
    const origin = (point ? [main.x, main.y] : polygonMetrics(main.rings).centroid).map(value => round(value));
    const [lon, lat] = unproject(0, ...origin).map(value => round(value, 9));
    const groundM = round(await ground(origin));
    const local = ([x, y]) => [round(x - origin[0]), round(origin[1] - y)];
    const grade = async p => round(await ground(p) - groundM);
    const station = async p => [...local(p), await grade(p)];
    const outline = async ref => {
      const { rings } = features.get('b/' + ref);
      const { centroid } = polygonMetrics(rings);
      const samples = await Promise.all(rings[0].map(grade));
      const result = { ref, at: local(centroid), y: await grade(centroid), foot: round(Math.min(...samples) - .55),
        rings: rings.map(ring => ring.map(local)) };
      if (id === 'torre-de-centum-cellas' && ref !== buildings[0]) {
        result.perimeter = await Promise.all(densify([...rings[0], rings[0][0]], 5).map(station));
      }
      return result;
    };
    const paths = await Promise.all(walls.map(async ref => ({
      ref, points: await Promise.all(densify(features.get('l/' + ref).pts, 8).map(station)),
    })));
    const entrances = await Promise.all(gates.map(async ref => {
      const { x, y } = features.get('p/' + ref);
      return { ref, at: await station([x, y]) };
    }));
    const result = { name, lat, lon, origin, groundM, heightM, refs,
      axis: main.rings ? round(longAxis(main.rings[0]).bearing, 4) : null,
      parts: await Promise.all(buildings.map(outline)), paths, entrances };
    if (id === 'torre-de-dornes') {
      // The adro has no OSM area. Delimit its dry side using the tower, footway and service approach.
      const adro = [[5, -12], [12, -10], [17.5, 0], [15.8, 4.1], [10, 7.1], [6.8, 6.3], [5.1, 3.8]];
      result.adro = await Promise.all(adro.map(([x, z]) => station([origin[0] + x, origin[1] - z])));
      result.adroCentre = await station([origin[0] + 10, origin[1]]);
    }
    output[id] = result;
  }
  return output;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const survey = await collectW288Survey();
  const source = '// Generated by w288-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W288_SURVEY = {\n' + Object.entries(survey).map(([id, site]) =>
      `  ${JSON.stringify(id)}: {\n` + Object.entries(site).map(([key, value]) =>
        `    ${key}: ${JSON.stringify(value)},\n`).join('') + '  },\n').join('') + '};\n';
  const target = new URL('./w288-data.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if ((await readFile(target, 'utf8')).replace(/\r\n/g, '\n') !== source) {
      throw new Error('W288 survey differs from features-v4 and tiles-v10');
    }
  } else {
    await writeFile(target, source);
  }
}
