import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { bounds, polygonMetrics, splitPolygonRings } from '../../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../../pipeline/bake/features.js';
import { project, unproject } from '../../../shared/geo.js';
import { featureCenter, readNearby } from './inspect-osm.mjs';
import { tileReader } from './w236-survey.mjs';
import { surveyFrame } from './w249-survey.mjs';

const sites = {
  'elevador-do-bom-jesus': {
    name: 'Elevador do Bom Jesus do Monte', kind: 'set', seed: [41.5548, -8.3793],
    refs: ['l/772942621', 'l/772942622', 'l/26307689', 'l/1386644708', 'l/1386644707',
      'l/1386644706', 'l/1386644709', 'l/1386644710', 'b/824194596'],
  },
  'ponte-516-arouca': {
    name: 'Ponte 516 Arouca', kind: 'bridge', seed: [40.9644, -8.17465], refs: ['l/813680468'],
  },
  'mosteiro-de-arouca': {
    name: 'Mosteiro de Santa Maria de Arouca', kind: 'set', seed: [40.92798, -8.24653],
    refs: ['b/-2649872'],
  },
};

const radius = 350;
const round = value => +value.toFixed(3) || 0;
const midpoint = (a, b) => a.map((value, i) => (value + b[i]) / 2);

export const surveySites = Object.entries(sites).map(([id, { seed, refs }]) => ({
  id, region: 'norte', zone: 0, seed, radius, refs, method: refs[0].startsWith('l/') ? 'line' : 'centroid',
}));

export function collectSurvey(features = 'data/features-v4', tiles = 'data/tiles-v10') {
  const { ground } = tileReader(tiles);
  const cache = new Map();
  return Object.fromEntries(surveySites.map(({ id, seed, refs }) => {
    const nearby = readNearby(features, ...project(0, seed[1], seed[0]), radius, cache);
    const sources = refs.map(ref => {
      const source = nearby.find(feature => `${feature.t}/${feature.id}` === ref);
      if (!source) throw new Error(`${id}: missing survey reference ${ref}`);
      return source;
    });
    const [main] = sources;
    const rings = main.rings && splitPolygonRings(main.rings)[0];
    const anchor = rings ? polygonMetrics(rings).centroid : featureCenter(main);
    const [lon, lat] = unproject(0, ...anchor).map(value => +value.toFixed(8));
    const [a, b] = rings ? [main.rings[0][9], main.rings[0][8]]
      : [...main.pts].sort((a, b) => a[0] - b[0]);
    const rotationDeg = round(Math.atan2(a[1] - b[1], b[0] - a[0]) * 180 / Math.PI);
    const groundM = round(ground(...project(0, lon, lat)));
    const { local, world } = surveyFrame({ lon, lat, rotationDeg });
    const toLocal = point => local(...point).map(round);
    const grade = ([x, z]) => round(ground(...world(x, z)) - groundM);
    const building = source => {
      const outlines = splitPolygonRings(source.rings)[0].map(ring => ring.map(toLocal));
      const samples = outlines.flatMap(ring => ring.flatMap((p, i) => {
        const q = ring[(i + 1) % ring.length];
        const segments = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2);
        return Array.from({ length: segments }, (_, j) => grade(p.map((v, k) => v + (q[k] - v) * j / segments)));
      }));
      return {
        id: source.id, rings: outlines, foot: round(Math.min(...samples) - .55),
        cell: ownerOfBuilding({ box: bounds(source.rings[0]) }, 2),
      };
    };
    const { name, kind } = sites[id];
    const placement = { name, kind, lat, lon, rotationDeg, groundM, osmIds: sources.map(source => source.id) };

    if (kind === 'bridge') {
      const ends = [a, b].map(toLocal);
      const x0 = ends[0][0], x1 = ends[1][0];
      return [id, {
        ...placement, ends: ends.map(([x, z]) => [x, grade([x, z]), z]),
        abutments: [x0, x1].map((x, i) => {
          const back = x + (i ? 1 : -1) * 28;
          return {
            feet: [-7, 7].map(z => grade([x, z])),
            anchors: [-14, 14].map(z => [back, grade([back, z]), z]),
          };
        }),
        heightM: 199, radius: Math.ceil(Math.max(-x0, x1)) + 36,
        lineIds: [main.id], buildingIds: [],
      }];
    }

    if (rings) {
      return [id, { ...placement, body: building(main), heightM: 26.65, radius: 99, buildingIds: [main.id] }];
    }

    const tracks = [
      [sources[7].pts[1], sources[7].pts[0], ...sources[3].pts.slice(0, 1),
        sources[4].pts[0], sources[5].pts[0]],
      [sources[6].pts[1], sources[6].pts[0], ...sources[0].pts.slice(0, 1),
        sources[1].pts[0], sources[2].pts[0]],
    ].map(track => track.map(toLocal));
    const lower = midpoint(tracks[0][0], tracks[1][0]);
    const upper = midpoint(tracks[0].at(-1), tracks[1].at(-1));
    const [viaductStart, viaductEnd] = sources[1].pts.map(toLocal).map(([x]) => x).sort((a, b) => a - b);
    const railbed = [];
    for (let x = lower[0]; x <= upper[0] + 4; x += 4) {
      const at = Math.min(x, upper[0]);
      const z = lower[1] + (upper[1] - lower[1]) * (at - lower[0]) / (upper[0] - lower[0]);
      const terrain = grade([at, z]);
      railbed.push([round(at), terrain, Math.max(...[-1.95, 0, 1.95].map(offset => grade([at, z + offset])))]);
    }
    return [id, {
      ...placement, tracks, railbed, viaduct: [viaductStart, viaductEnd], station: building(sources.at(-1)),
      heightM: 67.4, radius: 176, buildingIds: [sources.at(-1).id],
      lineIds: sources.slice(0, -1).map(source => source.id),
    }];
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const source = '// Generated by w286-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W286_PLANS = {\n' + Object.entries(collectSurvey())
      .map(([id, site]) => `  ${JSON.stringify(id)}: {\n` +
        Object.entries(site).map(([key, value]) => `    ${key}: ${JSON.stringify(value)},\n`).join('') + '  },\n')
      .join('') + '};\n';
  const target = new URL('./w286-plans.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== source) throw new Error('W286 survey differs from the checked-in controls');
  } else {
    writeFileSync(target, source);
  }
}
