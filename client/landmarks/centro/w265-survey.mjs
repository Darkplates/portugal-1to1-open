import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { project, tileOf, unproject } from '../../../shared/geo.js';
import { bounds, pointInPolygon, polygonMetrics } from '../../../pipeline/bake/geometry.js';
import { readRecords } from '../../../pipeline/bake/inputs.js';
import { tileSurvey } from './w237-survey.mjs';

const viseu = [40.657845, -7.913486];
const leiria = [39.74453, -8.80798];
const aveiro = [40.64126, -8.65371];
const hall = 'pacos-do-concelho-viseu';
const mural = 'painel-de-azulejos-do-rossio-viseu';
const arcades = 'balcoes-da-praca-rodrigues-lobo';
const boats = 'cais-dos-moliceiros-aveiro';

// Each Leiria frontage is the run of ring vertices facing the square, in ring order.
const leiriaBuildings = [
  [785190317, [13, 0], 4, 8.6], [785190318, [0, 1], 2, 9.4],
  [782556007, [0, 1], 1, 8.7], [785190319, [2, 4], 2, 10.1],
  [797196933, [3, 0], 3, 10.9],
];
const quay = ['a/238371020', 'a/1274657983', 'a/168732718'];
const canal = 'a/299011612';
export const surveySites = [
  [hall, viseu, 'centroid', ['b/282549483']],
  [mural, viseu, 'point', ['p/377062004', 'a/33185996']],
  [arcades, leiria, 'centroid', ['a/782556006', ...leiriaBuildings.map(([id]) => 'b/' + id)]],
  [boats, aveiro, 'centroid', [...quay, canal, 'l/1274657995']],
].map(([id, seed, method, refs]) => ({ id, region: 'centro', zone: 0, seed, radius: 185, method, refs }));

// Trace the southern garden retaining edge around the mapped artwork point.
// The OSM garden line traces the upper edge. These are estimated face stations
// in east/north metres relative to the official tourism coordinate.
const muralStations = [[-25, 8.5], [-19.5, 6.4], [-13, 4.55], [-7.4, 3.2],
  [-4.3, 2.4], [-2.4, 2.08], [-.3, 2.53], [1.32, 3.82], [2.28, 5.52],
  [3.15, 8.92], [3.72, 12.62], [4.57, 17.8]];
// Central Canal berths on either side of the Rotunda das Pontes.
// Offsets are E/N and heading measured from grid east towards grid north.
const berths = [[-63, 18.5, 4], [-44, 16.9, -8], [35, 10, 4],
  [53, 14.5, 33], [69, 24.7, 24]];
const round = (value, digits = 3) => +value.toFixed(digits) || 0;
const refOf = feature => `${feature.t}/${feature.id}`;

export async function collectW265Survey({ featuresDir = 'data/features-v4', tilesDir } = {}) {
  const { ground, tileAt } = tileSurvey(tilesDir);
  const output = {};
  for (const { id, seed: [lat, lon], refs } of surveySites) {
    const seed = project(0, lon, lat);
    const key = tileOf(2, ...seed).join('_');
    const wanted = new Set(refs), found = new Map();
    for await (const feature of readRecords(`${featuresDir}/0/${key}.ndjson.gz`, true, true)) {
      const ref = refOf(feature);
      if (wanted.has(ref)) found.set(ref, feature);
      if (found.size === wanted.size) break;
    }
    if (found.size !== wanted.size) throw new Error('Missing local OSM features for ' + id);
    const primary = found.get(refs[0]);
    const centre = primary.rings ? polygonMetrics(primary.rings).centroid : [primary.x, primary.y];
    // The existing Aveiro registry keeps its origin and rotation for all piers.
    const [e, n] = id === boats ? project(0, -8.65300336, 40.64153165) : centre;
    const rotationDeg = id === boats ? -20.48 : 0;
    const a = rotationDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const local = ([x, y]) => [round(c * (x - e) - s * (y - n)), round(-s * (x - e) - c * (y - n))];
    const groundM = id === boats ? 0 : round(await ground([e, n]));
    const [anchorLon, anchorLat] = unproject(0, e, n).map(value => round(value, 8));
    const site = output[id] = { lat: anchorLat, lon: anchorLon, groundM, rotationDeg };
    const parts = [];
    for (const ref of refs.filter(ref => ref.startsWith('b/'))) {
      const source = found.get(ref);
      const box = bounds(source.rings[0]);
      const owner = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2];
      const measured = await Promise.all(source.rings[0].map(ground));
      const pair = leiriaBuildings.find(([id]) => id === source.id);
      const [first, last] = pair?.[1] ?? [8, 13];
      const ring = source.rings[0];
      if (!ring[first] || !ring[last] || first === last) throw new Error('Invalid frontage endpoints for ' + ref);
      const front = [ring[first]];
      for (let i = (first + 1) % ring.length; i !== last; i = (i + 1) % ring.length) front.push(ring[i]);
      front.push(ring[last]);
      const length = Math.hypot(front[0][0] - front.at(-1)[0], front[0][1] - front.at(-1)[1]);
      const frontGrade = await ground(front[0].map((value, i) => (value + front.at(-1)[i]) / 2));
      const foot = Math.min(frontGrade, ...measured) - .55;
      parts.push({ ref, cell: tileOf(2, ...owner), rings: source.rings.map(ring => ring.map(local)),
        front: front.map(local), width: round(length), grade: round(frontGrade - groundM),
        foot: round(foot - groundM), bays: pair?.[2] ?? 9, eave: pair?.[3] ?? 12.9 });
    }
    if (parts.length) site.parts = parts;
    if (id === mural) {
      site.wall = await Promise.all(muralStations.map(async ([dx, dy]) => {
        const point = [seed[0] + dx, seed[1] + dy];
        const [x, z] = local(point);
        return [x, round(await ground(point) - groundM), z];
      }));
    }
    if (id === boats) {
      site.berths = await Promise.all(berths.map(async ([dx, dy, heading]) => {
        const centre = [seed[0] + dx, seed[1] + dy];
        const t = heading * Math.PI / 180;
        const along = [Math.cos(t), Math.sin(t)];
        const across = [-along[1], along[0]];
        for (const distance of [-7.6, -5, 0, 5, 7.6]) {
          const beam = Math.abs(distance) > 7 ? .15 : 1.3;
          for (const side of [-1, 1]) {
            const point = centre.map((value, axis) => value + along[axis] * distance + across[axis] * beam * side);
            if (!pointInPolygon(found.get(canal).rings, ...point)) throw new Error('Berth exceeds canal outline: ' + dx);
          }
        }
        const tile = await tileAt(centre);
        const water = tile.areas.find(area => area.id === Number(canal.slice(2)))?.z;
        if (!Number.isFinite(water)) throw new Error('No baked Canal Central surface');
        const [x, z] = local(centre);
        const cleats = [-4.6, 4.6].map(station => {
          const point = [centre[0] + station * along[0], centre[1] + station * along[1]];
          for (let distance = 1.7; distance <= 13; distance += .25) {
            const end = [point[0] - distance * along[1], point[1] + distance * along[0]];
            if (!pointInPolygon(found.get(canal).rings, ...end)) return [station, round(distance)];
          }
          throw new Error('No quay within mooring range at ' + dx);
        });
        return [x, round(water), z, round(-heading - rotationDeg), cleats];
      }));
    }
  }
  return output;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const survey = await collectW265Survey();
  const source = '// Generated by w265-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W265_SURVEY = {\n' + Object.entries(survey).map(([id, site]) =>
      `  ${JSON.stringify(id)}: {\n` + Object.entries(site).map(([field, value]) => field === 'parts'
        ? '    parts: [\n' + value.map(part => '      ' + JSON.stringify(part) + ',\n').join('') + '    ],\n'
        : `    ${field}: ${JSON.stringify(value)},\n`).join('') + '  },\n').join('') + '};\n';
  const target = new URL('./w265-data.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if (await readFile(target, 'utf8') !== source) throw new Error('W265 survey data differ from the v10 inputs');
  } else {
    await writeFile(target, source);
  }
}
