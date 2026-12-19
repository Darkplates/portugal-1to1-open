import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { project, unproject, tileOf, l2CellOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { sampleTerrain } from '../../engine/collision.js';
import { bounds } from './geometry.js';
import { planStrips } from './wave8-geometry.js';
import { nearby } from './wave7-survey.mjs';
import { WAVE8_SITES as lisboa } from './wave8-sites.js';
import { WAVE8_SITES as centro } from '../centro/wave8-sites.js';

const DEG = Math.PI / 180;
const cm = value => Math.round(value * 100) / 100 || 0;
const wrap = degrees => ((degrees + 180) % 360 + 360) % 360 - 180;
const center = points => {
  const { x, z } = bounds(points);
  return [x, z];
};
const paths = feature => feature.rings ?? [feature.pts ?? [[feature.x, feature.y]]];

export function withinRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[j], [c, d] = ring[i];
    if ((b > y) !== (d > y) && x < a + (y - b) * (c - a) / (d - b)) inside = !inside;
  }
  return inside;
}

function anchorFor(feature) {
  const outline = paths(feature);
  const ideal = center(outline.flat());
  if (!feature.rings) return ideal;
  if (outline.reduce((inside, ring) => inside !== withinRing(ideal, ring), false)) return ideal;

  // The bounding-box centre can be in a cloister, a notch or between disconnected shells.
  // Find an interior point by sweeping the original polygon and its holes.
  let best, distance = Infinity;
  for (const strip of planStrips(outline)) {
    const x = strip.reduce((sum, point) => sum + point[0], 0) / 4;
    const y = (strip[0][1] + strip[1][1]) / 2;
    const score = Math.hypot(x - ideal[0], y - ideal[1]);
    if (score >= distance) continue;
    best = [x, y];
    distance = score;
  }
  if (!best) throw new RangeError(`Cannot find an interior anchor for OSM ${feature.id}`);
  return best;
}

function rotationFor(feature, bearing) {
  const target = wrap(bearing - 180);
  const ring = feature.rings?.[0] ?? [];
  let score = 0, rotation = target;
  for (let i = 0; i < ring.length; i++) {
    const [e, n] = ring[i], [endE, endN] = ring[(i + 1) % ring.length];
    const dx = endE - e, dy = endN - n;
    const edge = Math.atan2(-dy, dx) / DEG;
    const delta = edge + 90 * Math.round((target - edge) / 90) - target;
    const weight = Math.hypot(dx, dy) * (1 - Math.abs(delta) / 28);
    if (weight <= score) continue;
    score = weight;
    rotation = target + delta;
  }
  return cm(wrap(rotation));
}

export async function collectWave8Survey(sites, {
  featuresDir = 'data/features-v4', tilesDir = 'data/tiles-v6',
} = {}) {
  const tiles = new Map();
  async function ground([e, n]) {
    const key = '0/0/' + tileOf(0, e, n).join('/');
    if (!tiles.has(key)) {
      tiles.set(key, decodeTile(gunzipSync(await readFile(join(tilesDir, key + '.bin.gz')))));
    }
    const tile = tiles.get(key);
    return sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
  }

  const survey = [];
  for (const [id, name, lat, lon, bearing, heightM, selection] of sites) {
    const requested = new Set(selection.map(([type, osmId]) => `${type}:${osmId}`));
    const found = new Map();
    for await (const { feature } of nearby(lat, lon, 190, featuresDir)) {
      const key = `${feature.t}:${feature.id}`;
      if (requested.has(key)) found.set(key, feature);
      if (found.size === requested.size) break;
    }
    const sources = selection.map(([type, osmId, role]) => {
      const feature = found.get(`${type}:${osmId}`);
      if (!feature) throw new RangeError(`${id} is missing OSM ${type}:${osmId}`);
      return { role, feature };
    });

    const primary = sources[0].feature;
    const [e, n] = anchorFor(primary);
    const rotationDeg = rotationFor(primary.rings ? primary : sources[1].feature, bearing);
    const c = Math.cos(rotationDeg * DEG), s = Math.sin(rotationDeg * DEG);
    const local = ([x, y]) => [cm((x - e) * c - (y - n) * s), cm(-(x - e) * s - (y - n) * c)];
    const [anchorLon, anchorLat] = unproject(0, e, n);
    const anchorGround = await ground([e, n]);
    const cells = new Set();
    const parts = [];
    for (const { role, feature } of sources) {
      const outline = paths(feature);
      const owner = center(outline.flat());
      const points = outline.map(ring => ring.map(local));
      const { x, z, w, d } = bounds(points.flat());
      const vertexGround = [];
      for (const point of outline[0]) vertexGround.push(cm(await ground(point) - anchorGround));
      const part = {
        id: feature.id, type: feature.t, role, x: cm(x), z: cm(z), w: cm(w), d: cm(d),
        y: cm(await ground(owner) - anchorGround), points, vertexGround,
      };
      if (feature.t === 'b') {
        part.ownerTile = '0/0/' + tileOf(0, ...owner).join('/');
        cells.add('0/' + l2CellOf(...owner).join('/'));
      }
      if (feature.t === 'l') {
        // The line is clipped into every L2 cell it crosses. These short traces lie within one.
        for (const point of outline[0]) cells.add('0/' + l2CellOf(...point).join('/'));
      }
      parts.push(part);
    }
    const points = parts.flatMap(part => part.points.flat());
    const { w, d } = bounds(points);
    survey.push({
      id, name, zone: 0, lat: Number(anchorLat.toFixed(8)), lon: Number(anchorLon.toFixed(8)),
      rotationDeg, heightM, heightRef: 'ground', research: 'wave8-research.md',
      radius: Math.ceil(Math.max(12, ...points.map(([x, z]) => Math.hypot(x, z) + 10))),
      footprint: { width: cm(w), depth: cm(d) },
      groundM: cm(anchorGround), anchorTile: '0/0/' + tileOf(0, e, n).join('/'), cells: [...cells],
      osmIds: parts.filter(part => part.type === 'b').map(part => part.id),
      parts,
    });
  }
  return survey;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  for (const [region, sites] of [['lisboa', lisboa], ['centro', centro]]) {
    const survey = await collectWave8Survey(sites);
    const rows = survey.map(({ parts, ...record }) =>
      `  {\n    ${JSON.stringify(record).slice(1, -1)},\n    parts: [\n${parts.map(part => `      ${JSON.stringify(part)},`).join('\n')}\n    ],\n  },`);
    const output = '// Generated by lisboa/wave8-survey.mjs from features-v4 and tiles-v6.\n' +
      'export const WAVE8_SURVEY = [\n' + rows.join('\n') + '\n];\n';
    await writeFile(new URL(`../${region}/wave8-survey-data.js`, import.meta.url), output);
    console.log(`${region}: ${rows.length} sites and ${survey.reduce((n, row) => n + row.parts.length, 0)} surveyed parts.`);
  }
}
