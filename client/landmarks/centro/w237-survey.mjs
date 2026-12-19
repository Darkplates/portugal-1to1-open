import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, unproject } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { sampleTerrain } from '../../engine/collision.js';
import { bounds, pointInPolygon, polygonMetrics, splitPolygonRings } from '../../../pipeline/bake/geometry.js';
import { readRecords } from '../../../pipeline/bake/inputs.js';
import { CATALOGUE } from './catalogue.mjs';

const castle = 'castelo-de-almourol';
const palace = 'palace-hotel-do-bucaco';
const village = 'aldeia-do-piodao';
const configs = [
  [castle, [39.46195, -8.38391], 320, 0,
    ['b/-9331267', 'b/-9331154', 'a/-9308221', 'a/-9331151', 'a/-9331152', 'a/-9331153',
      'a/1081353710', 'a/1081353711']],
  [palace, [40.37602, -8.36484], 115, 19.83, ['b/-12024437', 'b/622679723']],
  [village, [40.22928, -7.82450], 150, 89.04,
    [...CATALOGUE[village][3].map(([id]) => 'b/' + id), 'b/196924833', 'b/532951364']],
];

export const surveySites = configs.map(([id, seed, radius, , refs]) =>
  ({ id, region: 'centro', zone: 0, seed, radius, method: 'centroid', refs }));

// Approximate centres and visible heights of the ten bulges of the mapped curtain.
// The centres are measured in grid east / scene south relative to the castle centroid.
const towerStations = [
  [-18.65, -2.0, 7.6, 1.55], [-20.95, 8.15, 8.35, 1.85], [-21.7, 14.15, 7.8, 1.6],
  [-11.9, 16.9, 7.1, 1.55], [11.25, 16.35, 8.7, 1.55], [18.3, 5.9, 9.0, 1.65],
  [28.45, -7.25, 10.1, 1.55], [19.05, -11.15, 8.0, 1.7],
  [5.65, -15.75, 7.4, 1.72], [-13.3, -11.55, 7.7, 1.55],
];
const islandTrees = [
  [-248, 28], [-222, 19], [-201, 22], [-174, 13], [-154, 4], [-139, -2],
  [-112, 15], [-103, -10], [-82, -16], [-72, 10], [-58, 24], [-54, -13],
  [-42, -24], [-37, 17], [-31, 7], [15, -23], [29, -15],
];
const islandCrags = [
  [-28, 17, 4.1, 2.8, 1.8], [-21, 21, 4.4, 2.8, 1.5], [-12, 21, 4.8, 2.9, 2.4],
  [-2, 20, 4.7, 2.7, 1.5], [8, 20, 5.3, 3.2, 2.3], [18, 19, 3.9, 2.4, 1.75],
  [24, 11, 3.8, 3.0, 1.7], [29, 6, 4.4, 3.3, 1.5], [32, -4, 4.1, 2.7, 1.8],
  [35, -11, 4.4, 2.8, 2.3], [26, -17, 3.9, 2.5, 1.8], [17, -19, 4.4, 2.9, 2.0],
];
// Illustrative canopy just outside the immediate palace footprint. The national
// wooded slopes are drawn by Landscape; these trees mark the edge of the clearing.
const forestTrees = [[-46, -33], [-37, -37], [-24, -45], [-14, -43], [2, -44], [11, -42]];
const round = value => +value.toFixed(3) || 0;

export function tileSurvey(tilesDir = 'data/tiles-v10') {
  const cache = new Map();
  function tileAt(point) {
    const key = tileOf(0, ...point).join('/');
    if (!cache.has(key)) cache.set(key, readFile(`${tilesDir}/0/0/${key}.bin.gz`)
      .then(bytes => decodeTile(gunzipSync(bytes))));
    return cache.get(key);
  }
  async function ground(point) {
    const tile = await tileAt(point);
    return sampleTerrain(tile.terrain, tile.size, point[0] - tile.originX, point[1] - tile.originY);
  }
  return { tileAt, ground };
}

function centreOf(shells) {
  const metrics = shells.map(polygonMetrics);
  const sum = metrics.reduce((area, shape) => area + shape.area, 0);
  return [0, 1].map(axis => metrics.reduce((total, shape) => total + shape.area * shape.centroid[axis], 0) / sum);
}

async function surveyedRing(ring, ground, datum, step) {
  const stations = ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    return Array.from({ length: count }, (_, j) =>
      [a[0] + (b[0] - a[0]) * j / count, a[1] + (b[1] - a[1]) * j / count]);
  });
  return Promise.all(stations.map(async ([e, n]) => round(await ground([e, n]) - datum)));
}

export async function collectW237Survey({ featuresDir = 'data/features-v4', tilesDir } = {}) {
  const { tileAt, ground } = tileSurvey(tilesDir);
  const output = {};
  for (const [id, seed, , rotationDeg, refs] of configs) {
    const requested = new Set(refs);
    const found = new Map();
    const key = tileOf(2, ...project(0, seed[1], seed[0])).join('_');
    for await (const source of readRecords(`${featuresDir}/0/${key}.ndjson.gz`, true, true)) {
      const ref = `${source.t}/${source.id}`;
      if (requested.has(ref)) found.set(ref, splitPolygonRings(source.rings));
      if (found.size === requested.size) break;
    }
    if (found.size !== requested.size) throw new Error('Missing survey references for ' + id);
    const origin = centreOf(found.get(refs[0]));
    const [lon, lat] = unproject(0, ...origin).map(value => +value.toFixed(8));
    const [e0, n0] = project(0, lon, lat);
    const angle = rotationDeg * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const local = ([e, n]) => [c * (e - e0) - s * (n - n0), -s * (e - e0) - c * (n - n0)];
    const zone = ([x, z]) => [e0 + c * x - s * z, n0 - s * x - c * z];
    const datum = round(await ground([e0, n0]));
    const height = async point => round(await ground(point) - datum);
    const parts = [];
    for (const ref of refs) {
      for (const shell of found.get(ref)) {
        const centre = centreOf([shell]);
        const part = { ref, at: local(centre).map(round), y: await height(centre),
          rings: shell.map(ring => ring.map(point => local(point).map(round))) };
        if (ref.startsWith('b/')) {
          const box = bounds(shell[0]);
          const owner = [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2];
          part.cell = tileOf(2, ...owner);
          part.foot = round(Math.min(part.y, ...await surveyedRing(shell[0], ground, datum, 1.5)) - .45);
          part.edgeGrades = await Promise.all(shell[0].map((point, i) => {
            const next = shell[0][(i + 1) % shell[0].length];
            return height([(point[0] + next[0]) / 2, (point[1] + next[1]) / 2]);
          }));
        }
        parts.push(part);
      }
    }
    const site = output[id] = { lat, lon, rotationDeg, groundM: datum, parts };
    if (id === castle) {
      const [wall] = parts;
      wall.grades = await Promise.all(found.get(refs[0])[0].map(ring => Promise.all(ring.map(height))));
      site.towers = await Promise.all(towerStations.map(async ([x, z, h, r]) => {
        const y = await height(zone([x, z]));
        const bottom = await Promise.all([[r, 0], [-r, 0], [0, r], [0, -r]]
          .map(([dx, dz]) => height(zone([x + dx, z + dz]))));
        return [x, z, round(Math.min(y, ...bottom) - .45), round(y + h), r];
      }));
      const shore = found.get('a/-9308221')[0];
      site.trees = await Promise.all(islandTrees.filter(point => pointInPolygon([shore[0]], ...zone(point)))
        .map(async ([x, z]) => [x, await height(zone([x, z])), z]));
      site.crags = await Promise.all(islandCrags.map(async ([x, z, w, d, rise]) => {
        const centre = await height(zone([x, z]));
        const levels = await Promise.all(Array.from({ length: 6 }, (_, index) => {
          const angle = index * Math.PI / 3;
          return height(zone([x + Math.cos(angle) * w, z + Math.sin(angle) * d]));
        }));
        return [x, z, w, d, round(centre + rise), levels];
      }));
      const tile = await tileAt([e0, n0]);
      site.waterM = tile.areas.find(area => area.id === -7377559)?.z;
      if (!Number.isFinite(site.waterM)) throw new Error('Missing Tejo surface at Almourol');
      for (const part of parts.filter(p => p.ref.startsWith('a/') && p.ref !== 'a/-9308221')) {
        part.grades = await Promise.all(part.rings[0].map(point => height(zone(point))));
      }
    }
    if (id === palace) {
      site.entry = await height(zone([2, -25]));
      site.trees = await Promise.all(forestTrees.map(async ([x, z]) => [x, await height(zone([x, z])), z]));
    }
  }
  return output;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const survey = await collectW237Survey();
  const source = '// Generated by w237-survey.mjs. OSM geometry © OpenStreetMap contributors, ODbL.\n' +
    'export const W237_SURVEY = {\n' + Object.entries(survey).map(([id, { parts, ...site }]) =>
      `  ${JSON.stringify(id)}: {\n` +
      Object.entries(site).map(([key, value]) => `    ${key}: ${JSON.stringify(value)},\n`).join('') +
      '    parts: [\n' + parts.map(part => '      ' + JSON.stringify(part) + ',\n').join('') + '    ],\n  },\n'
    ).join('') + '};\n';
  const target = new URL('./w237-data.js', import.meta.url);
  if (process.argv.includes('--check')) {
    if (await readFile(target, 'utf8') !== source) throw new Error('W237 survey data differ from the v10 inputs');
  } else {
    await writeFile(target, source);
  }
}
