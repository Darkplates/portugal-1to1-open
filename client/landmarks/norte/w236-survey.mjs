import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { bounds, cleanPoints, polygonMetrics, splitPolygonRings } from '../../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../../pipeline/bake/features.js';
import { project, tileOf, unproject } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { sampleTerrain } from '../../engine/collision.js';
import { readNearby } from './inspect-osm.mjs';

const sites = {
  'castelo-de-santa-maria-da-feira': {
    name: 'Castelo de Santa Maria da Feira', seed: [40.9209, -8.5437], radius: 150, heightM: 24,
    refs: {
      keep: 'b/840107326', turretNE: 'b/840107324', turretNW: 'b/840107325',
      turretSW: 'b/840107327', turretSE: 'b/840107328', casemate: 'b/1433640668',
      wellTower: 'b/1433640669', palaceRuin: 'b/1080102160',
      curtain: 'l/808700449', tenaille: 'l/808700448', barbican: 'l/1080102583',
      gateWall: 'l/1433640679', gate: 'p/4382775521', ruinWall: 'l/1080102159',
      ruinReturn: 'l/1433640670',
    },
    axis: ['keep', 5, 6], front: [-1, 1],
  },
  'estadio-municipal-de-braga': {
    name: 'Estádio Municipal de Braga', seed: [41.5629, -8.4302], radius: 290, heightM: 50,
    refs: {
      stadium: 'a/116650252', pitch: 'a/166248899', stands: 'b/-17396393',
      quarry: 'a/485203843', quarrySouth: 'a/1305558276', access: 'l/485167375',
    },
    axis: ['stadium', 0, 23], front: [1, -1],
  },
  'citania-de-briteiros': {
    name: 'Citânia de Briteiros', seed: [41.528, -8.316], radius: 440, heightM: 6,
    refs: {
      precinct: 'a/184819483', houseWest: 'b/1430010398', houseEast: 'b/1430010225',
      innerWall: 'l/176845321', middleWall: 'l/448104412', outerWall: 'l/448104413',
      ascent: 'l/31727339', ridgeLane: 'l/31727341', westLane: 'l/76206091', northLane: 'l/76206095',
      eastLane: 'l/176841547', lowerLane: 'l/176841549',
    },
    axis: ['precinct', 17, 18], front: [0, -1],
  },
  'livraria-lello': {
    name: 'Livraria Lello', seed: [41.1468871, -8.6147925], radius: 42, heightM: 15,
    refs: { building: 'b/229270821', street: 'l/936114470' },
    axis: ['building', 2, 3], front: [-1, -1], rotationDeg: 39.05,
  },
};

export const surveySites = Object.entries(sites).map(([id, { seed, radius, refs }]) => ({
  id, region: 'norte', zone: 0, seed, radius, method: 'centroid', refs: Object.values(refs),
}));

const round = value => +value.toFixed(3) || 0;

export function tileReader(directory = 'data/tiles-v10') {
  const cache = new Map();
  function tile(e, n) {
    const [x, y] = tileOf(0, e, n);
    const key = `${x}/${y}`;
    if (!cache.has(key)) {
      cache.set(key, decodeTile(gunzipSync(readFileSync(join(directory, '0', '0', key + '.bin.gz')))));
    }
    return cache.get(key);
  }
  function ground(e, n) {
    const data = tile(e, n);
    return sampleTerrain(data.terrain, data.size, e - data.originX, n - data.originY);
  }
  return { tile, ground };
}

function frame(origin, degrees) {
  const theta = degrees * Math.PI / 180;
  const c = Math.cos(theta), s = Math.sin(theta);
  return {
    local: ([e, n]) => [c * (e - origin[0]) - s * (n - origin[1]), -s * (e - origin[0]) - c * (n - origin[1])],
    world: ([x, z]) => [origin[0] + c * x - s * z, origin[1] - s * x - c * z],
  };
}

function measure(source) {
  const shells = source.rings && splitPolygonRings(source.rings);
  if (!shells) return { centre: [source.x, source.y] };
  const weights = shells.map(polygonMetrics);
  const area = weights.reduce((sum, p) => sum + p.area, 0);
  const centre = [0, 1].map(axis => weights.reduce((sum, p) => sum + p.area * p.centroid[axis], 0) / area);
  return { shells, centre };
}

function samples(points, step) {
  return points.flatMap((a, i) => {
    const b = points[i + 1];
    if (!b) return [a];
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    return Array.from({ length: count }, (_, j) => a.map((v, k) => v + (b[k] - v) * j / count));
  });
}

export function collectSurvey(features = 'data/features-v4', tiles = 'data/tiles-v10') {
  const { ground } = tileReader(tiles);
  return Object.fromEntries(Object.entries(sites).map(([id, config]) => {
    const { name, seed, radius, heightM, refs, axis, front } = config;
    const nearby = readNearby(features, ...project(0, seed[1], seed[0]), radius);
    const sources = Object.fromEntries(Object.entries(refs).map(([role, key]) => {
      const source = nearby.find(f => `${f.t}/${f.id}` === key);
      if (!source) throw new Error(`${id}: missing ${key}`);
      return [role, source];
    }));
    const { centre } = measure(Object.values(sources)[0]);
    const [lon, lat] = unproject(0, ...centre).map(v => +v.toFixed(8));
    const origin = project(0, lon, lat);
    const groundM = round(ground(...origin));
    const [role, start, end] = axis;
    const a = sources[role].rings[0][start], b = sources[role].rings[0][end];
    const dx = b[0] - a[0], dn = b[1] - a[1];
    // Stadium and precinct controls follow the longitudinal axis (local Z).
    let theta = ['stadium', 'precinct'].includes(role) ? Math.atan2(-dx, -dn) : Math.atan2(-dn, dx);
    if (-Math.sin(theta) * front[0] - Math.cos(theta) * front[1] < 0) theta += Math.PI;
    const rotationDeg = config.rotationDeg ?? round(((theta * 180 / Math.PI + 540) % 360) - 180);
    const { local, world } = frame(origin, rotationDeg);
    const grade = ([x, z]) => round(ground(...world([x, z])) - groundM);
    const profile = point => [...local(point).map(round), round(ground(...point) - groundM)];
    const parts = Object.fromEntries(Object.entries(sources).map(([role, source]) => {
      const part = { id: source.id, type: source.t };
      if (source.rings) {
        const { shells, centre } = measure(source);
        part.at = profile(centre);
        part.rings = shells.flat().map(ring => ring.map(point => local(point).map(round)));
        if (source.t === 'b') {
          part.foot = round(Math.min(...shells.flatMap(([ring]) => samples([...ring, ring[0]], 2).map(p => ground(...p))),
            ground(...centre)) - groundM - .38);
          part.cells = [...new Set(shells.map(([ring]) => ownerOfBuilding({ box: bounds(ring) }, 2).join('/')))];
          part.edgeGrades = shells.map(([ring]) => ring.map(point => round(ground(...point) - groundM)));
        }
      } else if (source.pts) {
        part.trace = cleanPoints(source.pts).map(point => local(point).map(round));
        part.profile = samples(source.pts, 3).map(profile);
      } else {
        part.at = profile([source.x, source.y]);
      }
      return [role, part];
    }));
    let extra;
    if (parts.stadium) {
      // The level pitch is sampled away from the long-side stand/DEM transition.
      const pitchY = round(grade(parts.pitch.at));
      const ledge = Array.from({ length: 19 }, (_, i) => {
        const x = (i - 9) * 4.5;
        // The rock face crosses the south end diagonally. Put its heel beyond
        // the pitch and marry the back of the cut into existing terrain.
        const z = 84 + x * .26;
        return [x, round(z), grade([x, z - 2]), grade([x, z + 15]), grade([x, z + 30])];
      });
      extra = { pitchY, ledge };
    } else if (parts.precinct) {
      const lanes = ['ascent', 'ridgeLane', 'westLane', 'northLane', 'eastLane', 'lowerLane'];
      const dwellings = estimateDwellings(parts, lanes, grade);
      extra = { dwellings };
    } else if (parts.building) {
      const p = parts.building;
      const [left, right] = [p.rings[0][2], p.rings[0][3]].sort((a, b) => a[0] - b[0]);
      extra = { facade: [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2, right[0] - left[0]],
        entry: grade([(left[0] + right[0]) / 2, (left[1] + right[1]) / 2 + .6]) };
    }
    const reach = Math.ceil(Math.max(...Object.values(parts).flatMap(p =>
      (p.rings?.flat() ?? p.profile ?? [p.at]).map(([x, z]) => Math.hypot(x, z)))) + 6);
    return [id, { name, lat, lon, rotationDeg, radius: reach, groundM, heightM, parts, ...extra }];
  }));
}

// Approximate excavated compounds along the upper and east-slope lanes. The
// mapped reconstructions are independent controls and reserve their own clearings.
function estimateDwellings(parts, lanes, grade) {
  const dwellings = [];
  const houses = [parts.houseWest, parts.houseEast].map(p => p.at);
  const paths = lanes.flatMap(role => parts[role].profile.map(([x, z]) => [x, z]));
  const walls = [parts.innerWall, parts.middleWall].flatMap(p => p.profile);
  for (const [lane, limit, offsets, start] of [
    ['ascent', 16, [-7.3, 10.2], 4], ['ridgeLane', 49, [-8.0, 7.8], 7],
    ['westLane', 24, [-7.2, 7.4], 4], ['northLane', 35, [-8.2, 7.3], 3],
  ]) {
    const trace = parts[lane].trace;
    const stations = samples(trace, 4.7);
    for (let i = start; i < Math.min(limit, stations.length - 1); i++) {
      const [x, z] = stations[i], [u, v] = stations[i + 1];
      const length = Math.hypot(u - x, v - z);
      for (const [side, offset] of offsets.entries()) {
        const seed = i * 19 + (side + 1) * 31 + start * 97;
        if (Math.sin(seed * 13.18) > .67) continue;
        const r = 1.65 + (seed % 11) * .095;
        const shift = offset + Math.sin(seed * 7.7) * 2.0;
        const cx = x - (v - z) / length * shift, cz = z + (u - x) / length * shift;
        const gap = ([a, b]) => Math.hypot(a - cx, b - cz);
        if (paths.some(p => gap(p) < r + 2.2) || walls.some(p => gap(p) < r + 2.5) ||
            houses.some(p => gap(p) < r + 6.5) || dwellings.some(p => gap(p) < r + p[2] + .7)) continue;
        const levels = Array.from({ length: 16 }, (_, j) => {
          const angle = j * Math.PI / 8;
          return grade([cx + r * Math.cos(angle), cz + r * Math.sin(angle)]);
        });
        if (Math.max(...levels) - Math.min(...levels) > 2.6) continue;
        dwellings.push([round(cx), round(cz), round(r), seed, levels]);
      }
    }
  }
  return dwellings;
}

function sourceText(survey) {
  return '// Generated by w236-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W236_PLANS = {\n' + Object.entries(survey).map(([id, { parts, dwellings, ...site }]) =>
      `  ${JSON.stringify(id)}: {\n    ...${JSON.stringify(site)},\n    parts: {\n` +
      Object.entries(parts).map(([role, part]) => `      ${role}: ${JSON.stringify(part)},\n`).join('') +
      '    },\n' + (dwellings ? '    dwellings: [\n' + dwellings.map(p => `      ${JSON.stringify(p)},\n`).join('') +
        '    ],\n' : '') + '  },\n').join('') + '};\n';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = new URL('./w236-plans.js', import.meta.url);
  const source = sourceText(collectSurvey());
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== source) throw new Error('W236 plan controls differ');
  } else {
    writeFileSync(target, source);
  }
}
