import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { bounds, cleanPoints, polygonMetrics, splitPolygonRings } from '../../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../../pipeline/bake/features.js';
import { project, unproject } from '../../../shared/geo.js';
import { BRIDGE_PLACEMENTS } from '../bridge-decks.js';
import { readNearby } from './inspect-osm.mjs';
import { tileReader } from './w236-survey.mjs';

const peneda = 'santuario-da-peneda';
const tibaes = 'mosteiro-de-tibaes';
const lima = 'ponte-de-lima';

const chapelIds = [
  1344558449, 1344558452, 1344558453, 1344558454, 1344558455, 1344558456, 1344558457,
  1344558468, 1344558469, 1344558470, 1344558471, 1344558472, 1344558473, 1344558474,
  1344558475, 1344558486, 1344558487, 1344558493, 1344561754, 1344561755,
];
const hostelIds = [231465992, 231465993, 231465994, 1344483385, 1344483389, 1344483390, 1562569035, 1562569036];
const viaSacra = [
  231465989, 1344558448, 677627581, 1344558494, 1344558460, 1344558461, 1344558462,
  1344558463, 1344558464, 1344558465, 1344558466, 1344558480, 1344558481, 1344558476,
  1344558479, 1344558478, 1344558477, 1344558482, 1344558483, 1344558484, 1344558485,
  231465986, 1344558488, 1344558489, 1344558490, 1344558491, 1344558492,
];
// Three offset switchbacks. Each lane uses the mapped links and landings.
const escadario = [
  1222256174, 1344483379, 1344483381, 1344483383,
  1344561725, 1344561726, 1344561727, 1344561728, 1344561729, 1344561730, 1344561731,
  1344561732, 1344561733, 1344561734, 1344561735, 1344561736, 1344561737, 1344561738, 1344561739,
  1344561740, 1344561741, 1344561742, 1344561743, 1344561744, 1344561745, 1344561746,
  1344561747, 1344561748, 1344561749, 1344561750, 1344561752, 1573963007, 1344561753, 1344483384,
];
const refs = (type, stem, ids) => Object.fromEntries(ids.map(id => [stem + id, type + '/' + id]));
const sites = {
  [peneda]: {
    name: 'Santuário de Nossa Senhora da Peneda', seed: [41.973, -8.223], radius: 350, heightM: 25,
    refs: {
      church: 'b/231465991', westTower: 'b/1344483387', eastTower: 'b/1344483388',
      ...refs('b', 'hostel', hostelIds), ...refs('b', 'chapel', chapelIds),
      angel: 'p/12438814916', upperAdro: 'a/1344561751', angelSquare: 'a/303365137',
      ...refs('l', 'via', viaSacra), ...refs('l', 'upper', escadario),
    },
  },
  [tibaes]: {
    name: 'Mosteiro de São Martinho de Tibães', seed: [41.55548, -8.47892], radius: 130, heightM: 29,
    refs: { convent: 'b/-2271296', church: 'b/170604958', cemeteryFountain: 'p/11236952966',
      refectoryFountain: 'p/11236952967' },
  },
  [lima]: {
    seed: [41.769282, -8.5869048], radius: 260,
    refs: { medieval: 'l/31566172', roman: 'l/200678988' },
  },
};

// The two existing fixture rows stay on their published anchors. Peneda is new.
export const surveySites = [peneda].map(id => ({
  id, region: 'norte', zone: 0, seed: sites[id].seed, radius: sites[id].radius,
  method: 'centroid', refs: Object.values(sites[id].refs),
}));

const round = value => +value.toFixed(3) || 0;
const centre = source => source.rings ? polygonMetrics(splitPolygonRings(source.rings)[0]).centroid :
  [source.x, source.y];

export function surveyFrame(site) {
  const [e, n] = project(0, site.lon, site.lat);
  const angle = site.rotationDeg * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  return {
    local: (x, y) => [c * (x - e) - s * (y - n), -s * (x - e) - c * (y - n)],
    world: (x, z) => [e + c * x - s * z, n - s * x - c * z],
  };
}

function densify(points, step) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i - 1], [u, v] = points[i];
    const count = Math.ceil(Math.hypot(u - x, v - z) / step);
    for (let j = 1; j <= count; j++) out.push([x + (u - x) * j / count, z + (v - z) * j / count]);
  }
  return out;
}

export function collectSurvey(features = 'data/features-v4', tiles = 'data/tiles-v10') {
  const { ground } = tileReader(tiles);
  return Object.fromEntries(Object.entries(sites).map(([id, config]) => {
    const { name, seed, radius, heightM } = config;
    const nearby = new Map(readNearby(features, ...project(0, seed[1], seed[0]), radius)
      .map(source => [source.t + '/' + source.id, source]));
    const sources = Object.fromEntries(Object.entries(config.refs).map(([role, ref]) => {
      if (!nearby.has(ref)) throw new Error(id + ' missing survey reference ' + ref);
      return [role, nearby.get(ref)];
    }));
    let site;
    if (id === lima) {
      const [lat, lon, rotationDeg] = BRIDGE_PLACEMENTS[id];
      site = { lat, lon, rotationDeg, groundM: 1 };
    } else {
      const anchor = centre(sources.convent ?? sources.church);
      const [lon, lat] = unproject(0, ...anchor).map(value => +value.toFixed(8));
      const [a, b] = id === peneda ? [centre(sources.westTower), centre(sources.eastTower)] :
        [sources.church.rings[0][1], sources.church.rings[0][2]];
      const rotationDeg = round(Math.atan2(a[1] - b[1], b[0] - a[0]) * 180 / Math.PI);
      site = { name, lon, lat, rotationDeg, groundM: round(ground(...project(0, lon, lat))), heightM };
    }
    const { local, world } = surveyFrame(site);
    const grade = ([x, z]) => round(ground(...world(x, z)) - site.groundM);
    const toLocal = point => local(...point).map(round);
    const parts = Object.fromEntries(Object.entries(sources).map(([role, source]) => {
      const part = { id: source.id, type: source.t };
      if (source.rings) {
        part.rings = splitPolygonRings(source.rings).flat().map(ring => ring.map(toLocal));
        part.at = toLocal(centre(source));
        if (source.t === 'b') {
          const perimeter = part.rings.flatMap(ring => densify([...ring, ring[0]], 2));
          part.foot = round(Math.min(...perimeter.map(grade), grade(part.at)) - .4);
          part.grade = grade(part.at);
          part.cell = ownerOfBuilding({ box: bounds(source.rings[0]) }, 2);
        }
      } else if (source.pts) {
        part.trace = cleanPoints(source.pts).map(toLocal);
        part.steps = source.tags.highway === 'steps';
        const width = id === lima ? 0 : role.startsWith('via') ? (source.id === 231465989 ? 2.8 : 2.15) : 1.35;
        const samples = densify(part.trace, part.steps ? 1 : 2.5);
        part.profile = samples.map(([x, z], i) => {
          const a = samples[Math.max(0, i - 1)], b = samples[Math.min(samples.length - 1, i + 1)];
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const dx = (b[1] - a[1]) * width / length, dz = (a[0] - b[0]) * width / length;
          return [x, z, grade([x - dx, z - dz]), grade([x + dx, z + dz])].map(round);
        });
        if (width) part.width = round(width * 2);
      } else {
        part.at = toLocal([source.x, source.y]);
        part.grade = grade(part.at);
      }
      return [role, part];
    }));
    if (id !== lima) {
      const ring = parts.church.rings[0];
      const [a, b] = id === peneda ? [parts.westTower.at, parts.eastTower.at] : [ring[1], ring[2]];
      const frontX = round((a[0] + b[0]) / 2);
      const frontZ = round(id === peneda ? (a[1] + b[1]) / 2 + 2.32 : (a[1] + b[1]) / 2);
      site.front = [frontX, frontZ, round(grade([frontX, frontZ + .6]) + .38)];
      if (id === tibaes) {
        site.entry = [grade([frontX - 3.7, frontZ + 6.4]), grade([frontX + 3.7, frontZ + 6.4])];
      } else {
        const [x, z] = parts.upper1344483384.trace.at(-1);
        site.apron = densify([[x, z], [frontX, frontZ + .15]], 1.5)
          .map(([x, z]) => [x, z, grade([x + 5.2, z]), grade([x - 5.2, z])].map(round));
      }
      const vertices = Object.values(parts).flatMap(part => part.rings?.flat() ?? part.trace ?? [part.at]);
      site.radius = Math.ceil(Math.max(...vertices.map(([x, z]) => Math.hypot(x, z)))) + 6;
    }
    return [id, { ...site, parts }];
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const plans = collectSurvey();
  // The bridge survey is only used by the evidence and tests. The runtime
  // already has the authoritative deck stations in bridge-decks.js.
  delete plans[lima];
  const source = '// Generated by w249-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W249_PLANS = {\n' + Object.entries(plans).map(([id, { parts, ...site }]) =>
      `  ${JSON.stringify(id)}: {\n    ...${JSON.stringify(site)},\n    parts: {\n` +
      Object.entries(parts).map(([role, part]) => `      ${role}: ${JSON.stringify(part)},\n`).join('') +
      '    },\n  },\n').join('') + '};\n';
  const target = new URL('./w249-plans.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if (readFileSync(target, 'utf8') !== source) throw new Error('W249 survey differs from the checked-in controls');
  } else {
    writeFileSync(target, source);
  }
}
