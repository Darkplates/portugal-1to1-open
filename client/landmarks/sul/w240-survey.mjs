import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { project, unproject } from '../../../shared/geo.js';
import { centroid, featurePoints, measure, readNearby } from './survey.mjs';
import { SURVEY } from './survey-data.js';
import { groundAt } from './w234-survey.mjs';

const source = fileURLToPath(new URL('../../../data/features-v4', import.meta.url));
const output = new URL('./w240-plans.js', import.meta.url);
const round = value => Math.round(value * 100) / 100 || 0;
const open = ring => ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]
  ? ring.slice(0, -1) : ring;

const sites = {
  'forte-de-santo-alberto-do-pessegueiro': {
    name: 'Forte de Santo Alberto do Pessegueiro', seed: [37.83345, -8.79770], radius: 300,
    parts: { fort: 'b/187999924', coast: 'l/11380394', harbour: 'a/684453983' },
    claims: ['fort'], heightM: 4.5, lod: [135, 340],
  },
  'forte-de-nossa-senhora-da-queimada': {
    name: 'Forte de Nossa Senhora da Queimada', seed: [37.82837, -8.79099], radius: 120,
    parts: { fort: 'b/187999925', ditch: 'l/159309869' },
    claims: ['fort'], walls: ['ditch'], heightM: 10, lod: [160, 400],
  },
  'castelo-de-silves': {
    seed: [37.19104, -8.43781], radius: 180,
    parts: {
      outer: 'l/55470193', court: 'a/810164991', gate: 'p/3086527070',
      women: 'b/810164985', albarranSouth: 'b/810164986', middle: 'b/810164987',
      albarranNorth: 'b/810164988', keep: 'b/810164989', secret: 'b/810164990',
      moura: 'b/433030648', dogs: 'b/1122581111', palace: 'b/1146544927',
    },
    claims: ['women', 'albarranSouth', 'middle', 'albarranNorth', 'keep', 'secret', 'moura', 'dogs', 'palace'],
    walls: ['outer'], heightM: 15, lod: [200, 540],
  },
  'se-de-silves': {
    seed: [37.190024, -8.438552], radius: 140,
    parts: { main: 'b/92741580' }, claims: ['main'], heightM: 25, lod: [140, 370],
  },
};

// Silves keeps its existing national audit controls and registry anchors.
export const surveySites = Object.entries(sites).filter(([, site]) => site.name).map(([id, site]) => ({
  id, region: 'sul', zone: 0, seed: site.seed, radius: site.radius,
  method: 'centroid', refs: Object.values(site.parts),
}));

export async function collectSurvey(directory = source) {
  const plans = {};
  for (const [id, site] of Object.entries(sites)) {
    const seed = project(0, site.seed[1], site.seed[0]);
    const refs = new Set(Object.values(site.parts));
    const features = new Map();
    for await (const feature of readNearby(directory, ...seed, site.radius)) {
      const ref = `${feature.t}/${feature.id}`;
      if (refs.has(ref)) features.set(ref, feature);
      if (features.size === refs.size) break;
    }
    if (features.size !== refs.size) {
      throw new Error(`${id}: missing ${[...refs].filter(ref => !features.has(ref)).join(', ')}`);
    }
    const primary = open(featurePoints(features.get(refs.values().next().value)));
    const centre = centroid(primary);
    const existing = SURVEY[id];
    const anchor = existing ? project(0, existing.lon, existing.lat) : centre;
    const longAxis = measure(primary);
    const yaw = existing?.yaw ?? longAxis.yaw;
    const datum = groundAt(...anchor);
    const angle = yaw * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
    const local = ([e, n], h = groundAt(e, n)) => [
      round((e - anchor[0]) * c - (n - anchor[1]) * s),
      round(-(e - anchor[0]) * s - (n - anchor[1]) * c), round(h - datum),
    ];
    const parts = Object.fromEntries(Object.entries(site.parts).map(([role, ref]) => {
      const feature = features.get(ref);
      return [role, { osm: [feature.t, feature.id], rings: (feature.rings ?? [featurePoints(feature)])
        .map(ring => open(ring).map(point => local(point))) }];
    }));
    const [lon, lat] = unproject(0, ...anchor).map(value => +value.toFixed(8));
    const coast = features.get(site.parts.coast);
    const shelfProfiles = coast ? sampleShore(open(coast.pts), datum) : [];
    plans[id] = {
      ...(site.name && { entry: {
        id, name: site.name, zone: 0, lat, lon, rotationDeg: yaw, heightRef: 'ground',
        radius: site.radius, heightM: site.heightM, groundM: round(datum), mode: 'replace',
        match: { names: [site.name] }, notes: 'Surveyed Pessegueiro coastal fortification.',
      } }),
      lod: site.lod, groundM: round(datum), parts,
      osmIds: site.claims.map(role => parts[role].osm[1]),
      lineIds: (site.walls ?? []).map(role => parts[role].osm[1]),
      control: centre.map(round), axis: round(longAxis.yaw),
      ...(coast && { shelfProfiles }),
    };
  }
  return plans;
}

function sampleShore(ring, datum) {
  let twiceArea = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
    twiceArea += ax * by - bx * ay;
  }
  const sections = [];
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length];
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    if (length < 3) continue;
    const count = Math.ceil(length / 6), sign = Math.sign(twiceArea);
    const nx = -dy / length * sign, ny = dx / length * sign;
    const point = (t, inset) => [ax + dx * t + nx * inset, ay + dy * t + ny * inset];
    for (let j = 0; j < count; j++) {
      const t = (j + .5) / count;
      const edge = groundAt(...point(t, 0)), inland = groundAt(...point(t, 10));
      if (edge > 2 || inland < 3.2 || inland - edge < 2.2) continue;
      const span = .44 / count;
      sections.push([i, count, j, round(edge), round(groundAt(...point(t - span * .8, 6)) - datum),
        round(groundAt(...point(t + span * .8, 6)) - datum)]);
    }
  }
  return sections;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const plans = await collectSurvey();
  await writeFile(output, '// OSM features-v4 and Copernicus-derived tiles-v10. Points are [x, south, height].\n' +
    'export const plans = {\n' + Object.entries(plans).map(([id, plan]) =>
      `  ${JSON.stringify(id)}: ${JSON.stringify(plan)},\n`).join('') + '};\n');
}
