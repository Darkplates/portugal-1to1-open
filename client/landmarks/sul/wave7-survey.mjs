import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { l2CellOf, project, tileOf, unproject } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { sampleTerrain } from '../../engine/collision.js';
import { boundsAround, centerOf, features, pointsOf } from '../ilhas/survey.mjs';
import { centroid, measure } from './survey.mjs';
import { sites as south } from './wave7-sites.mjs';
import { sites as islands } from '../ilhas/wave7-sites.mjs';

const root = new URL('../../../data/', import.meta.url);
export const featuresRoot = new URL('features-v3/', root);
const tilesRoot = new URL('tiles-v4/', root);
const terrainRoot = new URL('terrain-v3/', root);
const radians = Math.PI / 180;
const wrap = angle => ((angle + 540) % 360) - 180;
const cm = value => Math.round(value * 100) / 100;

export function tileReader(directory = tilesRoot) {
  const cache = new Map();
  return (zone, x, y) => {
    const key = `${zone}/0/${x}/${y}`;
    if (!cache.has(key)) {
      try {
        cache.set(key, decodeTile(gunzipSync(readFileSync(new URL(key + '.bin.gz', directory)))));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        cache.set(key, null);
      }
    }
    return cache.get(key);
  };
}

export async function resolveParts({ zone, seed: [lat, lon], parts }, directory = featuresRoot) {
  const references = new Map(Object.entries(parts).map(([role, ref]) => [ref, role]));
  const found = new Map();
  for await (const feature of features(zone, boundsAround(...project(zone, lon, lat), 1200), directory)) {
    const role = references.get(feature.t + feature.id);
    if (role) found.set(role, feature);
    if (found.size === references.size) break;
  }
  return Object.entries(parts).map(([role, reference]) => {
    const feature = found.get(role);
    if (!feature) throw new Error(`Missing source feature ${reference} for ${role}`);
    return [role, feature];
  });
}

function datum(feature) {
  if (feature.t !== 'l') return centerOf(feature);
  const points = feature.pts;
  const first = points[0], last = points.at(-1);
  if (first[0] === last[0] && first[1] === last[1]) return centroid(points);
  return [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
}

function replacementCells(zone, feature) {
  const points = pointsOf(feature);
  const es = points.map(point => point[0]), ns = points.map(point => point[1]);
  // Keep the full set of intersected cells. Lines are clipped across cell
  // boundaries, and a building's finest-level owner is its bbox centre.
  const [left, bottom] = l2CellOf(Math.min(...es), Math.min(...ns));
  const [right, top] = l2CellOf(Math.max(...es), Math.max(...ns));
  const keys = [];
  for (let x = left; x <= right; x++) {
    for (let y = bottom; y <= top; y++) keys.push(`${zone}/${x}/${y}`);
  }
  return keys;
}

function bakedRoadHeight(readTile, zone, id, east, north) {
  const [tx, ty] = tileOf(0, east, north);
  let best = Infinity, z;
  for (let x = tx - 1; x <= tx + 1; x++) {
    for (let y = ty - 1; y <= ty + 1; y++) {
      const tile = readTile(zone, x, y);
      for (const road of tile?.roads ?? []) {
        if (road.id !== id) continue;
        for (let i = 2; i < road.pts.length; i += 2) {
          const ae = road.pts[i - 2] + tile.originX, an = road.pts[i - 1] + tile.originY;
          const de = road.pts[i] + tile.originX - ae, dn = road.pts[i + 1] + tile.originY - an;
          const lengthSquared = de * de + dn * dn;
          if (!lengthSquared) continue;
          const t = Math.max(0, Math.min(1, ((east - ae) * de + (north - an) * dn) / lengthSquared));
          const distance = Math.hypot(east - ae - t * de, north - an - t * dn);
          if (distance >= best) continue;
          best = distance;
          z = road.z[i / 2 - 1] * (1 - t) + road.z[i / 2] * t;
        }
      }
    }
  }
  if (best > 0.1) throw new Error(`Missing v4 bridge deck for OSM way ${id}`);
  return z;
}

function localFrame(points, point, rootYaw) {
  const orientation = measure(points, { anchor: point });
  const heading = orientation.yaw + 90 * Math.round((rootYaw - orientation.yaw) / 90);
  const frame = measure(points, { anchor: point, axis: heading });
  const c = Math.cos(heading * radians), s = Math.sin(heading * radians);
  const midX = (frame.minX + frame.maxX) / 2, midZ = (frame.minZ + frame.maxZ) / 2;
  return {
    box: [point[0] + c * midX - s * midZ, point[1] - s * midX - c * midZ],
    yaw: cm(wrap(rootYaw - heading)), width: cm(frame.width), depth: cm(frame.depth),
  };
}

export async function generate(catalogue) {
  const dem = openTerrainStore(fileURLToPath(terrainRoot));
  const readTile = tileReader();
  function ground(zone, e, n) {
    const tile = readTile(zone, ...tileOf(0, e, n));
    if (tile) return sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
    const open = dem.sample(zone, e, n, 'open');
    return dem.sampleWaterfront?.(zone, e, n, open) ?? open;
  }

  const entries = [], layouts = {};
  for (const site of catalogue) {
    const { id, name, zone, heading, heightM, sea, bridge, replaceLines, terrainPatch } = site;
    const selected = await resolveParts(site);
    const primary = selected[0][1];
    const [e, n] = datum(primary);
    const groundM = ground(zone, e, n);
    const base = sea ? 0 : groundM;
    const rotationDeg = wrap(heading - 180);
    const c = Math.cos(rotationDeg * radians), s = Math.sin(rotationDeg * radians);
    const local = ([x, y]) => [cm((x - e) * c - (y - n) * s),
      cm(-(x - e) * s - (y - n) * c), cm(ground(zone, x, y) - base)];
    const parts = {};
    for (const [role, feature] of selected) {
      const coords = feature.rings ?? [pointsOf(feature)];
      const center = datum(feature);
      const { box, ...frame } = localFrame(coords[0], center, rotationDeg);
      parts[role] = { osm: [feature.t, feature.id], center: local(center), box: local(box), ...frame,
        rings: coords.map(ring => ring.map(local)),
        terrainV3M: cm(dem.sample(zone, ...center, 'open')) };
      if (bridge) {
        parts[role].deck = coords[0].map(point =>
          cm(bakedRoadHeight(readTile, zone, feature.id, ...point) - base));
      }
    }
    const layout = { parts };
    if (terrainPatch) {
      const [half, step] = terrainPatch;
      const heights = [];
      for (let z = -half; z <= half; z += step) {
        for (let x = -half; x <= half; x += step) {
          heights.push(cm(ground(zone, e + x * c - z * s, n - x * s - z * c) - base));
        }
      }
      layout.patch = { half, step, heights };
    }
    layouts[id] = layout;

    const visibleParts = Object.entries(parts).filter(([role]) => !['fountain', 'station', 'spa'].includes(role));
    const radius = Math.max(12, ...visibleParts.flatMap(([, part]) =>
      part.rings.flat().map(([x, z]) => Math.hypot(x, z))), terrainPatch?.[0] ?? 0);
    const buildings = selected.map(([, feature]) => feature).filter(feature => feature.t === 'b');
    const osmIds = buildings.map(building => building.id);
    const lines = replaceLines ? selected.map(([, feature]) => feature).filter(feature => feature.t === 'l') : [];
    const lineIds = lines.map(feature => feature.id);
    const rebakeCells = [...new Set([...buildings, ...lines]
      .flatMap(feature => replacementCells(zone, feature)))].sort();
    const [lon, lat] = unproject(zone, e, n).map(value => +value.toFixed(8));
    entries.push({ id, name, zone, lat, lon, rotationDeg, heightM, groundM: cm(groundM),
      heightRef: sea ? 'sea' : 'ground', radius: Math.ceil(radius + 14),
      mode: osmIds.length ? 'replace' : 'structure', osmIds, lineIds, match: { names: [name] },
      sourceRefs: Object.values(parts).map(part => part.osm), rebakeCells,
      notes: 'See RESEARCH.md, Wave 7, for survey and modelling references.' });
  }
  return { entries, layouts };
}

export function surveySource({ entries, layouts }) {
  return '// Generated by sul/wave7-survey.mjs from OSM features-v3, Copernicus terrain-v3 and tiles-v4.\n' +
    '// Geometry coordinates are [local X, local Z, height relative to the entry datum], in metres.\n' +
    'export const entries = [\n' + entries.map(row => '  ' + JSON.stringify(row) + ',\n').join('') + '];\n' +
    'export const layouts = {\n' + Object.entries(layouts)
      .map(([id, row]) => '  ' + JSON.stringify(id) + ': ' + JSON.stringify(row) + ',\n').join('') + '};\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const write = process.argv.includes('--write');
  for (const [region, catalogue] of [['sul', south], ['ilhas', islands]]) {
    const survey = await generate(catalogue);
    if (write) await writeFile(new URL(`../${region}/wave7-survey.js`, import.meta.url), surveySource(survey));
    else process.stdout.write(surveySource(survey));
  }
}
