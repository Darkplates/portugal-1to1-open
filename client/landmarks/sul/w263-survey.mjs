import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { project, unproject } from '../../../shared/geo.js';
import { centroid, featurePoints, measure, readNearby } from './survey.mjs';
import { groundAt } from './w234-survey.mjs';

const features = fileURLToPath(new URL('../../../data/features-v4/', import.meta.url));
const output = new URL('./w263-plans.js', import.meta.url);
const cm = value => Math.round(value * 100) / 100 || 0;
const rad = Math.PI / 180;

const sites = {
  'praca-gil-eanes': {
    name: 'Praça Gil Eanes', seed: [37.10285, -8.67270], heightM: 13.2, radius: 50, lod: [105, 235],
    parts: { hall: 'b/62131281', square: 'a/-6808791', sebastiao: 'p/779440729' },
    face: [0, 4], claims: ['hall'], notes: 'Former Paços do Concelho and D. Sebastião in the paved square.',
  },
  'estatua-de-gil-eanes': {
    name: 'Estátua de Gil Eanes', seed: [37.09947, -8.66944], heightM: 3.8, radius: 15, lod: [85, 175],
    parts: { statue: 'p/11297707934' }, yaw: 16,
    notes: 'Navigator and barrel on a pedestal in Jardim da Constituição.',
  },
  'misericordia-de-beja': {
    name: 'Igreja da Misericórdia de Beja', seed: [38.01592, -7.86553], heightM: 10.1, radius: 25, lod: [110, 250],
    parts: { church: 'b/282530410' }, face: [1, 2], claims: ['church'],
    notes: 'Rusticated Renaissance loggia with three square-facing bays and an open return.',
  },
  'pelourinho-de-beja': {
    name: 'Pelourinho de Beja', seed: [38.01520, -7.86472], heightM: 5.2, radius: 15, lod: [80, 175],
    parts: { pillory: 'p/3995961452', square: 'a/65057189' },
    notes: 'Stone pillory topped by an armillary sphere and the cross of Christ.',
  },
  'coreto-manuel-bivar': {
    name: 'Coreto do Jardim Manuel Bívar', seed: [37.01594, -7.93501], heightM: 6.5, radius: 22, lod: [100, 230],
    parts: { bandstand: 'b/295313712', garden: 'a/182775845', gate: 'l/93610222' },
    yaw: -174, claims: ['bandstand'], notes: 'Red and white iron bandstand at the northern end of the garden axis.',
  },
  'praca-da-republica-tavira': {
    name: 'Praça da República de Tavira', seed: [37.12578, -7.64978], heightM: 11.6, radius: 95, lod: [115, 270],
    parts: { hall: 'b/1578846520', square: 'a/-22015140', memorial: 'p/5310099517' },
    face: [6, 7], claims: ['hall'], notes: 'Arcaded Paços do Concelho and the stepped Grande Guerra memorial.',
  },
  'jardim-do-coreto-tavira': {
    name: 'Jardim do Coreto de Tavira', seed: [37.12598, -7.64895], heightM: 7.3, radius: 190, lod: [130, 300],
    parts: { bandstand: 'b/476531583', garden: 'a/1578767297', basin: 'a/-22010403',
      river: 'a/-21098839', bridge: 'l/171894084' },
    yaw: -157, claims: ['bandstand'], notes: 'Octagonal garden bandstand and masonry quay walls along the central Gilão.',
  },
};

// First reference controls the anchor. The audit accepts a point as its own centroid.
export const surveySites = Object.entries(sites).map(([id, site]) => ({
  id, region: 'sul', zone: 0, seed: site.seed, radius: 270, method: 'centroid', refs: Object.values(site.parts),
}));

const open = ring => ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]
  ? ring.slice(0, -1) : ring;

function frontageYaw([a, b]) {
  return Math.atan2(a[1] - b[1], b[0] - a[0]) / rad;
}

function quayProfiles(river, bridge, local) {
  const ring = open(featurePoints(river));
  // Follow the mapped river frontage on either side of the Ponte Antiga,
  // stopping at the gardens and skipping the abutments on both banks.
  const sections = [[95, 96], [0, 1, 2, 3, 4, 5, 6, 7], [38, 39], [41, 42, 43, 44]];
  const ends = [bridge.pts[0], bridge.pts.at(-1)];
  // Feature area exteriors are counterclockwise in zone metres (river to the left).
  const [ox, oy] = ring[0];
  const winding = Math.sign(ring.reduce((area, [x, y], i) => {
    const [ex, ey] = ring[(i + 1) % ring.length];
    return area + (x - ox) * (ey - oy) - (y - oy) * (ex - ox);
  }, 0));
  return sections.map(section => {
    const result = [];
    for (let i = 1; i < section.length; i++) {
      const a = ring[section[i - 1]], b = ring[section[i]];
      const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
      const nx = winding * dy / length, ny = -winding * dx / length;
      const count = Math.ceil(length / 6);
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        let t = j / count;
        for (const end of ends) {
          if (j === 0 && Math.hypot(a[0] - end[0], a[1] - end[1]) < 4) t = Math.max(t, 6 / length);
          if (j === count && Math.hypot(b[0] - end[0], b[1] - end[1]) < 4) t = Math.min(t, 1 - 6 / length);
        }
        const x = a[0] + dx * t, y = a[1] + dy * t;
        const top = Math.max(1.7, groundAt(x + nx * 3.5, y + ny * 3.5));
        // Put the masonry skin just waterward of the terrain cut; a landward
        // skin disappears behind the existing cut face.
        result.push(local([x - nx * .30, y - ny * .30], top));
      }
    }
    return result;
  });
}

export async function collectSurvey(directory = features) {
  const plans = {};
  for (const [id, site] of Object.entries(sites)) {
    const [lat, lon] = site.seed, seed = project(0, lon, lat);
    const refs = new Set(Object.values(site.parts)), found = new Map();
    for await (const feature of readNearby(directory, ...seed, 270)) {
      const ref = `${feature.t}/${feature.id}`;
      if (refs.has(ref)) found.set(ref, feature);
      if (found.size === refs.size) break;
    }
    if (found.size !== refs.size) throw new Error(`${id}: missing ${[...refs].filter(ref => !found.has(ref))}`);
    const primary = open(featurePoints(found.get(refs.values().next().value)));
    const anchor = centroid(primary), groundM = groundAt(...anchor);
    const rotationDeg = site.face ? cm(frontageYaw(site.face.map(i => primary[i]))) : site.yaw ?? 0;
    const c = Math.cos(rotationDeg * rad), s = Math.sin(rotationDeg * rad);
    function local([e, n], h = groundAt(e, n)) {
      const dx = e - anchor[0], dy = n - anchor[1];
      return [cm(dx * c - dy * s), cm(-dx * s - dy * c), cm(h - groundM)];
    }
    const parts = Object.fromEntries(Object.entries(site.parts).filter(([role]) => role !== 'river').map(([role, ref]) => {
      const feature = found.get(ref), points = open(featurePoints(feature));
      const fit = measure(points, { axis: rotationDeg });
      const centre = centroid(points);
      const center = local(centre);
      const box = [cm(center[0] + (fit.minX + fit.maxX) / 2), cm(center[1] + (fit.minZ + fit.maxZ) / 2)];
      return [role, { osm: [feature.t, feature.id], center, box, yaw: 0,
        width: cm(fit.width), depth: cm(fit.depth),
        rings: (feature.rings ?? [points]).map(ring => open(ring).map(point => local(point))),
        ...(site.face && refs.values().next().value === ref && { front: site.face.map(i => local(points[i])) }),
      }];
    }));
    const [entryLon, entryLat] = unproject(0, ...anchor).map(value => +value.toFixed(8));
    const osmIds = (site.claims ?? []).map(role => parts[role].osm[1]);
    plans[id] = { entry: { id, name: site.name, zone: 0, lat: entryLat, lon: entryLon, rotationDeg,
      heightM: site.heightM, groundM: cm(groundM), radius: site.radius, heightRef: 'ground',
      mode: osmIds.length ? 'replace' : 'structure', match: { names: [site.name] }, notes: site.notes },
      lod: site.lod, groundM: cm(groundM), parts, osmIds,
      sourceRefs: [...refs].map(ref => [ref[0], Number(ref.slice(2))]),
      ...(site.parts.river && { quays: quayProfiles(found.get(site.parts.river), found.get(site.parts.bridge), local) }),
    };
  }
  return plans;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const plans = await collectSurvey();
  await writeFile(output, '// OSM features-v4 and tiles-v10. Positions are [x, south, height] in the landmark frame.\n' +
    'export const plans = {\n' + Object.entries(plans).map(([id, plan]) =>
      `  ${JSON.stringify(id)}: ${JSON.stringify(plan)},\n`).join('') + '};\n');
}
