import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { l2CellOf, project, tileOf, unproject } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { sampleTerrain } from '../../engine/collision.js';
import { boundsOf, pointsOf } from '../centro/survey.mjs';
import { WAVE7_SITES as lisboa } from './wave7-catalogue.mjs';
import { WAVE7_SITES as centro } from '../centro/wave7-catalogue.mjs';

const DEG = Math.PI / 180;
const cm = value => {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
};
const middle = ([x0, y0, x1, y1]) => [(x0 + x1) / 2, (y0 + y1) / 2];
const angle = value => ((value + 180) % 360 + 360) % 360 - 180;

export async function* nearby(lat, lon, radius = 145, directory = 'data/features-v3') {
  const [e, n] = project(0, lon, lat);
  const [x0, y0, x1, y1] = [e - radius, n - radius, e + radius, n + radius]
    .map(value => Math.floor(value / 8192));
  const seen = new Set();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    let bytes;
    try {
      bytes = await readFile(join(directory, '0', `${x}_${y}.ndjson.gz`));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    // OSM names may contain U+2028 or U+2029. Only LF delimits NDJSON records.
    for (const line of gunzipSync(bytes).toString('utf8').split('\n')) {
      if (!line) continue;
      const feature = JSON.parse(line);
      const key = `${feature.t}:${feature.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const [e0, n0, e1, n1] = boundsOf(pointsOf(feature));
      if (e0 > e + radius || n0 > n + radius || e1 < e - radius || n1 < n - radius) continue;
      const de = (e0 + e1) / 2 - e, dn = (n0 + n1) / 2 - n;
      yield { feature, offset: [Math.round(de), Math.round(dn)],
        distance: Math.hypot(de, dn), width: Math.round(e1 - e0), depth: Math.round(n1 - n0) };
    }
  }
}

function axisRotation(feature, bearing) {
  const wanted = angle(bearing - 180);
  const outline = feature.rings?.[0] ?? feature.pts ?? [];
  let chosen = wanted, best = 0;
  const edges = feature.rings ? outline.length : outline.length - 1;
  for (let i = 0; i < edges; i++) {
    const [e, n] = outline[i], [e1, n1] = outline[(i + 1) % outline.length];
    const extent = Math.hypot(e1 - e, n1 - n);
    const direction = Math.atan2(n - n1, e1 - e) / DEG;
    const adjustment = angle(direction + 90 * Math.round((wanted - direction) / 90) - wanted);
    const score = extent * (1 - Math.abs(adjustment) / 45);
    if (extent > 2 && Math.abs(adjustment) <= 23 && score > best) {
      chosen = wanted + adjustment;
      best = score;
    }
  }
  return cm(angle(chosen));
}

function frame(rotation, [e0, n0]) {
  const c = Math.cos(rotation * DEG), s = Math.sin(rotation * DEG);
  return ([e, n]) => [(e - e0) * c - (n - n0) * s, -(e - e0) * s - (n - n0) * c];
}

export async function collectWave7Survey(sites, {
  featuresDir = 'data/features-v3', terrainDir = 'data/terrain-v3', tilesDir = 'data/tiles-v4',
} = {}) {
  const store = openTerrainStore(terrainDir);
  const tiles = new Map();
  const sourceGround = ([e, n]) => {
    const h = store.sample(0, e, n, 'open');
    return store.sampleWaterfront?.(0, e, n, h) ?? h;
  };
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
    const found = new Map();
    const wanted = new Set(selection.map(([type, osmId]) => `${type}:${osmId}`));
    for await (const { feature } of nearby(lat, lon, 400, featuresDir)) {
      const key = `${feature.t}:${feature.id}`;
      if (wanted.has(key)) found.set(key, feature);
    }
    const sources = selection.map(([type, osmId, role]) => {
      const feature = found.get(`${type}:${osmId}`);
      if (!feature) throw new Error(`${id} is missing ${type}:${osmId}`);
      return { role, feature };
    });
    const primary = sources[0].feature;
    const anchor = middle(boundsOf(pointsOf(primary)));
    const rotationDeg = axisRotation(primary, bearing);
    const local = frame(rotationDeg, anchor);
    const [anchorLon, anchorLat] = unproject(0, ...anchor);
    const groundM = cm(await ground(anchor));
    const parts = [];
    for (const { role, feature } of sources) {
      const positions = pointsOf(feature);
      const center = middle(boundsOf(positions));
      const [x0, z0, x1, z1] = boundsOf(positions.map(local));
      const [x, z] = middle([x0, z0, x1, z1]).map(cm);
      const path = feature.rings ?? [feature.pts ?? positions];
      const vertexGround = [];
      for (const point of path[0]) vertexGround.push(cm(await ground(point) - groundM));
      const part = {
        id: feature.id, type: feature.t, role, x, z, w: cm(x1 - x0), d: cm(z1 - z0),
        y: cm(await ground(center) - groundM), vertexGround, terrainM: cm(sourceGround(center)),
        points: path.map(ring => ring.map(point => local(point).map(cm))),
      };
      if (feature.t === 'b') part.ownerTile = '0/0/' + tileOf(0, ...center).join('/');
      if (role === 'lath-house') {
        const step = 8;
        const nx = Math.ceil((x1 - x0) / step) + 1, nz = Math.ceil((z1 - z0) / step) + 1;
        const c = Math.cos(rotationDeg * DEG), s = Math.sin(rotationDeg * DEG);
        const heights = [];
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
          const x = x0 + i * step, z = z0 + j * step;
          heights.push(cm(await ground([anchor[0] + x * c - z * s, anchor[1] - x * s - z * c]) - groundM));
        }
        part.surface = { x0: cm(x0), z0: cm(z0), step, nx, nz, heights };
      }
      parts.push(part);
    }
    const positions = sources.flatMap(({ feature }) => pointsOf(feature)).map(local);
    const [x0, z0, x1, z1] = boundsOf(positions);
    const buildings = sources.filter(({ feature }) => feature.t === 'b').map(({ feature }) => feature);
    const anchorTile = '0/0/' + tileOf(0, ...anchor).join('/');
    const cells = new Set([l2CellOf(...anchor).join('/')]);
    for (const feature of buildings) cells.add(l2CellOf(...middle(boundsOf(pointsOf(feature)))).join('/'));
    survey.push({
      id, name, lat: Number(anchorLat.toFixed(8)), lon: Number(anchorLon.toFixed(8)), zone: 0,
      radius: Math.ceil(Math.max(12, ...positions.map(([x, z]) => Math.hypot(x, z) + 10))),
      rotationDeg, heightM, heightRef: 'ground',
      osmIds: buildings.map(feature => feature.id),
      footprint: { width: cm(x1 - x0), depth: cm(z1 - z0) },
      groundM, terrainM: cm(sourceGround(anchor)), anchorTile, cells: [...cells].map(key => '0/' + key),
      parts,
    });
  }
  return survey;
}

if (process.argv[2] === '--generate') {
  for (const [area, sites] of [['lisboa', lisboa], ['centro', centro]]) {
    const rows = await collectWave7Survey(sites);
    const records = rows.map(({ parts, ...row }) => {
      const header = JSON.stringify(row).slice(1, -1);
      const body = parts.map(part => '      ' + JSON.stringify(part) + ',').join('\n');
      return '  {\n    ' + header + ',\n    parts: [\n' + body + '\n    ],\n  },';
    });
    const output = '// Generated by lisboa/wave7-survey.mjs from features-v3, terrain-v3 and tiles-v4.\n' +
      'export const WAVE7_SURVEY = [\n' + records.join('\n') + '\n];\n';
    await writeFile(new URL(`../${area}/wave7-survey-data.js`, import.meta.url), output);
    console.log(`Surveyed ${area}: ${rows.length} sites, ${rows.reduce((n, row) => n + row.parts.length, 0)} components.`);
  }
}

if (process.argv[2] === '--inspect') {
  const selection = process.argv[3];
  const sites = selection === 'lisboa' ? lisboa : selection === 'centro' ? centro
    : [...lisboa, ...centro].filter(([id]) => id === selection);
  if (!sites.length) throw new RangeError('Select lisboa, centro or a landmark ID.');
  for (const [id, , lat, lon] of sites) {
    console.log(id);
    const rows = [];
    for await (const result of nearby(lat, lon, Number(process.argv[4] ?? 145))) rows.push(result);
    const filter = process.argv[6] && new RegExp(process.argv[6], 'iu');
    const relevant = rows.filter(({ feature, distance, width, depth }) => {
      const { t, tags } = feature;
      if (filter) return filter.test(JSON.stringify(tags));
      return t === 'b' || tags.barrier === 'wall' || tags.barrier === 'city_wall' ||
        tags.historic || tags.man_made || tags.wikidata || (t === 'a' && distance < 85 && width + depth > 12);
    });
    for (const { feature: { id, t, tags }, offset, distance, width, depth } of
      relevant.sort((a, b) => a.distance - b.distance).slice(0, Number(process.argv[5] ?? 22))) {
      console.log(t, id, offset.join(','), Math.round(distance), `${width}x${depth}`,
        [tags.name, tags.building, tags['building:part'], tags.historic, tags.man_made, tags.height, tags.wikidata].filter(Boolean).join(' | '));
    }
  }
}
