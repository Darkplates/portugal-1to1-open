import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { sampleTerrain } from '../../engine/collision.js';
import { project, tileOf, unproject } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { bounds, normalizeRings, polygonMetrics } from '../../../pipeline/bake/geometry.js';
import { readRecords } from '../../../pipeline/bake/inputs.js';
import { SURVEY } from './survey-data.js';

const regaleira = 'quinta-da-regaleira';
const roca = 'farol-do-cabo-da-roca';
const novo = 'convento-da-arrabida';
const velho = 'convento-velho-da-arrabida';
const portinho = 'portinho-da-arrabida';

const existing = (id) => SURVEY[id][3].map(({ type, id, role }) => [type, id, role]);
const buildings = (role, ids) => ids.map(id => ['b', id, role]);

export const surveySites = {
  [regaleira]: { near: [38.796346, -9.396042], rotationDeg: 0, parts: existing(regaleira) },
  [roca]: { near: [38.781892, -9.497318], rotationDeg: 122.222, parts: [
    ...existing(roca), ['p', 5151570737, 'memorial'], ['l', 298743096, 'viewpoint-wall'],
  ] },
  [novo]: { near: [38.47446, -8.994014], rotationDeg: 136.08, anchor: 677923368, parts: [
    ['a', 677923368, 'precinct'], ['b', 251058870, 'church'], ['b', 246548842, 'guesthouse'],
    ['b', 251058881, 'refectory'], ...buildings('range', [246548839, 251058871, 251058873, 251058993]),
    ...buildings('cell', [251058872, 251058874, 251058875, 251058876, 251058877, 251058878, 251058879,
      251058880, 251058994, 251058995, 677899590, 677899592, 677899593, 677899595, 677906819]),
    ...buildings('outlying', [251058868, 251058869, 677898878, 677898881]),
  ] },
  [velho]: { near: [38.473267, -8.997508], rotationDeg: 178.72, anchor: 677906804, parts: [
    ...buildings('upper-chapel', [677906804, 677906806]), ['b', 677906810, 'hermitage'],
    ...buildings('oratory', [677906808, 677906800, 677914267, 1080206725, 1080206727, 1080206728, 1080206730]),
  ] },
  [portinho]: { near: [38.473613, -8.982917], rotationDeg: 0, anchor: 5891840385, parts: [
    ['b', 184279842, 'fort'], ['p', 5891840385, 'cove'], ['p', 1990495853, 'museum'],
    ...buildings('house', [230051843, 230051844, 230051846, 395265374, 395265375, 395265376, 395265377,
      423141988, 423141991, 423141992, 423141993, 423141994, 423142001]),
    ...buildings('restaurant', [230051836, 300075891]),
  ] },
};

const ref = (type, id) => `${type}/${id}`;
const rounded = n => +n.toFixed(3) + 0;

function subdivide(points, maxLength, closed) {
  return points.flatMap((a, i) => {
    const b = points[i + 1] ?? (closed ? points[0] : null);
    if (!b) return [a];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / maxLength));
    return Array.from({ length: steps }, (_, j) => a.map((v, k) => v + (b[k] - v) * j / steps));
  });
}

export function tileGround(tilesDir = 'data/tiles-v10') {
  const tiles = new Map();
  return async ([e, n]) => {
    const [x, y] = tileOf(0, e, n);
    const key = `${x}/${y}`;
    if (!tiles.has(key)) {
      tiles.set(key, readFile(`${tilesDir}/0/0/${key}.bin.gz`).then(bytes => decodeTile(gunzipSync(bytes))));
    }
    const tile = await tiles.get(key);
    return sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
  };
}

export async function collectW233Survey({ featuresDir = 'data/features-v4', tilesDir } = {}) {
  const sites = {};
  const wantedBuckets = new Map();
  const ground = tileGround(tilesDir);
  for (const [site, config] of Object.entries(surveySites)) {
    const [lat, lon] = config.near;
    const key = tileOf(2, ...project(0, lon, lat)).join('_');
    if (!wantedBuckets.has(key)) wantedBuckets.set(key, new Set());
    for (const [type, id] of config.parts) wantedBuckets.get(key).add(ref(type, id));
    sites[site] = { key };
  }
  const buckets = new Map();
  for (const [key, wanted] of wantedBuckets) {
    const bucket = new Map();
    for await (const source of readRecords(`${featuresDir}/0/${key}.ndjson.gz`, true, true)) {
      const key = ref(source.t, source.id);
      if (wanted.has(key)) bucket.set(key, source);
      if (bucket.size === wanted.size) break;
    }
    if (bucket.size !== wanted.size) throw new Error(`Incomplete ${key}: ${[...wanted].filter(id => !bucket.has(id))}`);
    buckets.set(key, bucket);
  }
  for (const [id, config] of Object.entries(surveySites)) {
    const bucket = buckets.get(sites[id].key);
    const rotationDeg = config.rotationDeg;
    const angle = rotationDeg * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const control = config.parts.find(([, part]) => part === config.anchor);
    let lon, lat;
    if (control) {
      const source = bucket.get(ref(...control));
      const centre = source.rings ? polygonMetrics(normalizeRings(source.rings)).centroid : [source.x, source.y];
      [lon, lat] = unproject(0, ...centre);
      lon = +lon.toFixed(8);
      lat = +lat.toFixed(8);
    } else {
      [lat, lon] = SURVEY[id];
    }
    const [e, n] = project(0, lon, lat);
    const toLocal = ([x, y]) => [c * (x - e) - s * (y - n), -s * (x - e) - c * (y - n)];
    const toZone = ([x, z]) => [e + c * x - s * z, n - s * x - c * z];
    const groundM = await ground([e, n]);
    const parts = [];
    for (const [type, osmId, role] of config.parts) {
      const source = bucket.get(ref(type, osmId));
      const rings = source.rings && normalizeRings(source.rings);
      const point = rings ? polygonMetrics(rings).centroid : source.pts?.[0] ?? [source.x, source.y];
      const at = toLocal(point).map(rounded);
      const y = rounded(await ground(point) - groundM);
      const part = { id: osmId, type, role, at, y };
      if (rings) {
        part.points = rings.map(ring => ring.map(p => toLocal(p).map(rounded)));
        if (type === 'b') {
          const perimeter = await Promise.all(subdivide(rings[0], 2, true).map(ground));
          part.foot = rounded(Math.min(...perimeter, y + groundM) - groundM - .35);
          const box = bounds(rings[0]);
          part.cell = tileOf(2, (box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2);
          if (role === 'palace' || role === 'chapel') {
            const ring = part.points[0];
            const a = role === 'palace' ? ring[0] : ring.at(-1), b = ring[role === 'palace' ? 3 : 0];
            const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
            const along = role === 'palace' ? 1 : 0;
            const approach = [(a[0] + b[0]) / 2 + (dx * along - dz * .40) / length,
              (a[1] + b[1]) / 2 + (dz * along + dx * .40) / length];
            part.entryY = rounded(await ground(toZone(approach)) - groundM);
          }
        }
      } else if (source.pts) {
        part.line = await Promise.all(subdivide(source.pts, 2, false)
          .map(async p => [...toLocal(p), await ground(p) - groundM].map(rounded)));
      } else if (role.startsWith('well')) {
        const radius = role === 'well' ? 4.95 : 3.17;
        const grades = await Promise.all(Array.from({ length: 24 }, (_, i) => {
          const a = i * Math.PI / 12;
          return ground(toZone([at[0] + radius * Math.cos(a), at[1] + radius * Math.sin(a)]));
        }));
        part.rim = rounded(Math.max(...grades, y + groundM) - groundM + .37);
      } else if (role === 'memorial') {
        const grades = await Promise.all([[0, -1.4], [0, 1.4], [-1.4, 0], [1.4, 0]]
          .map(([dx, dz]) => ground(toZone([at[0] + dx, at[1] + dz]))));
        part.foot = rounded(Math.min(...grades, y + groundM) - groundM - .35);
      }
      parts.push(part);
    }
    sites[id] = { lat, lon, rotationDeg, groundM: rounded(groundM), parts };
  }
  return sites;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sites = await collectW233Survey();
  const content = '// Generated by w233-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W233_SURVEY = {\n' + Object.entries(sites).map(([id, { parts, ...site }]) =>
      `  ${JSON.stringify(id)}: {\n` +
      Object.entries(site).map(([key, value]) => `    ${key}: ${value},\n`).join('') + '    parts: [\n' +
      parts.map(part => '      ' + JSON.stringify(part) + ',\n').join('') + '    ],\n  },\n').join('') + '};\n';
  const file = new URL('./w233-data.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if (await readFile(file, 'utf8') !== content) throw new Error('W233 survey differs from the checked-in controls');
  } else {
    await writeFile(file, content);
  }
}
