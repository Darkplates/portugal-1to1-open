import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { bounds, splitPolygonRings } from '../../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../../pipeline/bake/features.js';
import { project, unproject } from '../../../shared/geo.js';
import { featureCenter, readNearby } from './inspect-osm.mjs';
import { tileReader } from './w236-survey.mjs';
import { surveyFrame } from './w249-survey.mjs';

const sites = {
  'chafariz-praca-da-rainha': {
    name: 'Chafariz da Praça da Rainha', kind: 'point', seed: [41.6936, -8.82825], heightM: 5.65,
    refs: { fountain: 'p/1354205976' },
  },
  'antigos-pacos-viana': {
    seed: [41.6937444, -8.8280362], heightM: 11.6,
    refs: { hall: 'b/240030268' }, fronts: { hall: [1, 2] },
  },
  'misericordia-de-viana': {
    seed: [41.6939539, -8.8281371], heightM: 20,
    refs: { church: 'b/240020227', loggia: 'b/1097110686', lantern: 'b/1097110685' },
    fronts: { church: [4, 5], loggia: [2, 3] },
  },
  'camara-de-vila-real': {
    name: 'Câmara Municipal de Vila Real', kind: 'building', seed: [41.29432, -7.74624], heightM: 13.5,
    refs: { hall: 'b/-18066420' }, fronts: { hall: [0, 5] },
  },
  'se-de-vila-real': {
    name: 'Sé de Vila Real', kind: 'set', seed: [41.29633, -7.74653], heightM: 25.5,
    refs: { church: 'b/183332879', tower: 'b/1323845223' }, fronts: { church: [0, 3] },
  },
  'largo-da-oliveira': {
    seed: [41.44292, -8.29253], heightM: 28, retainAnchor: true,
    refs: { church: 'b/167517737', salado: 'b/820481033' },
    fronts: { church: [4, 5], salado: [3, 0] },
  },
  'antigos-pacos-guimaraes': {
    name: 'Antigos Paços do Concelho de Guimarães', kind: 'building',
    seed: [41.443156, -8.293022], heightM: 11.5,
    refs: { hall: 'b/255614594' }, fronts: { hall: [1, 3] },
  },
};

const round = value => +value.toFixed(3) || 0;
const searchRadius = 80;

// Existing rows keep their position controls. The Misericórdia's extra two
// footprints fit under its existing church-centred anchor.
export const surveySites = Object.entries(sites).filter(([, site]) => site.name)
  .map(([id, site]) => ({
    id, region: 'norte', zone: 0, seed: site.seed, radius: searchRadius,
    method: 'centroid', refs: Object.values(site.refs),
  }));

export function collectSurvey(features = 'data/features-v4', tiles = 'data/tiles-v10') {
  const { ground } = tileReader(tiles);
  const cache = new Map();
  return Object.fromEntries(Object.entries(sites).map(([id, site]) => {
    const seed = project(0, site.seed[1], site.seed[0]);
    const nearby = readNearby(features, ...seed, searchRadius, cache);
    const sources = Object.fromEntries(Object.entries(site.refs).map(([role, ref]) => {
      const source = nearby.find(feature => `${feature.t}/${feature.id}` === ref);
      if (!source) throw new Error(`${id}: missing survey reference ${ref}`);
      return [role, source];
    }));
    const [main] = Object.values(sources);
    const anchor = site.retainAnchor ? seed : featureCenter(main);
    const [lon, lat] = unproject(0, ...anchor).map(value => +value.toFixed(8));
    const [start, end] = site.fronts?.[Object.keys(sources)[0]] ?? [];
    const a = main.rings?.[0][start], b = main.rings?.[0][end];
    const rotationDeg = a ? round(Math.atan2(a[1] - b[1], b[0] - a[0]) * 180 / Math.PI) : 0;
    const groundM = round(ground(...project(0, lon, lat)));
    const { local, world } = surveyFrame({ lon, lat, rotationDeg });
    const toLocal = point => local(...point).map(round);
    const grade = ([x, z]) => ground(...world(x, z)) - groundM;
    const parts = Object.fromEntries(Object.entries(sources).map(([role, source]) => {
      const at = toLocal(featureCenter(source));
      const part = { id: source.id, type: source.t, at, grade: round(grade(at)) };
      if (source.rings) {
        part.rings = splitPolygonRings(source.rings).flat().map(ring => ring.map(toLocal));
        const samples = part.rings.flatMap(ring => ring.flatMap((p, index) => {
          const q = ring[(index + 1) % ring.length];
          const count = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2);
          return Array.from({ length: count }, (_, i) =>
            [p[0] + (q[0] - p[0]) * i / count, p[1] + (q[1] - p[1]) * i / count]);
        }));
        part.foot = round(Math.min(...samples.map(grade), grade(at)) - .45);
        part.cell = ownerOfBuilding({ box: bounds(source.rings[0]) }, 2);
        if (site.fronts?.[role]) {
          const [i, j] = site.fronts[role];
          part.front = [i, j].map(k => toLocal(source.rings[0][k]));
          const [p, q] = part.front;
          part.entry = round(grade([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]));
        }
      }
      return [role, part];
    }));
    const extent = Math.max(...Object.values(parts).flatMap(part => part.rings?.flat() ?? [part.at])
      .map(([x, z]) => Math.hypot(x, z)));
    const radius = Math.ceil(extent) + 7;
    return [id, { name: site.name, kind: site.kind, lat, lon, rotationDeg, groundM, heightM: site.heightM, radius, parts }];
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = '// Generated by w264-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W264_PLANS = {\n' + Object.entries(collectSurvey()).map(([id, { parts, ...site }]) =>
      `  ${JSON.stringify(id)}: {\n    ...${JSON.stringify(site)},\n    parts: {\n` +
      Object.entries(parts).map(([role, part]) => `      ${role}: ${JSON.stringify(part)},\n`).join('') +
      '    },\n  },\n').join('') + '};\n';
  const target = new URL('./w264-plans.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== source) throw new Error('W264 survey differs from the checked-in controls');
  } else {
    writeFileSync(target, source);
  }
}
