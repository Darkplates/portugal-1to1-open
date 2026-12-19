import { writeFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { project, tileOf, unproject } from '../../../shared/geo.js';
import { sampleTerrain } from '../../engine/collision.js';
import { centroid, featurePoints, measure, readNearby } from './survey.mjs';
import { tileReader } from './wave7-survey.mjs';
import { closestSegment } from './wave4-geometry.js';
import { w234Sites } from './w234-sites.js';

const output = new URL('./w234-plans.js', import.meta.url);
const featureDir = fileURLToPath(new URL('../../../data/features-v4', import.meta.url));
const readTile = tileReader(new URL('../../../data/tiles-v10/', import.meta.url));
const cm = value => Math.round(value * 100) / 100;
const mix = (a, b, t) => a + (b - a) * t;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function groundAt(e, n) {
  const tile = readTile(0, ...tileOf(0, e, n));
  return tile ? sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY) : 0;
}

function openRing(points) {
  return points.length > 1 && distance(points[0], points.at(-1)) < .02 ? points.slice(0, -1) : points;
}

export async function resolveSite(site, featuresDirectory = featureDir) {
  const origin = project(0, site.seed[1], site.seed[0]);
  const references = new Map(Object.entries(site.parts).map(([role, ref]) => [ref, role]));
  const resolved = {};
  for await (const feature of readNearby(featuresDirectory, ...origin, 3500)) {
    const role = references.get(feature.t + feature.id);
    if (role) resolved[role] = feature;
    if (Object.keys(resolved).length === references.size) break;
  }
  return Object.fromEntries(Object.keys(site.parts).map(role => {
    if (!resolved[role]) throw new Error('Missing OSM feature ' + site.parts[role]);
    return [role, resolved[role]];
  }));
}

// Independent placement controls for the national catalogue audit.
export async function collectW234Controls(featuresDirectory = featureDir) {
  const rows = [];
  for (const site of w234Sites) {
    const [e, n] = project(0, site.seed[1], site.seed[0]);
    const ref = site.parts[site.primary];
    let control;
    for await (const feature of readNearby(featuresDirectory, e, n, 3500)) {
      if (feature.t + feature.id !== ref) continue;
      control = centroid(openRing(featurePoints(feature))).map(cm);
      break;
    }
    if (!control) throw new Error('Missing OSM placement control ' + ref + ' for ' + site.id);
    rows.push([site.id, 0, ...control]);
  }
  return rows;
}

function evenPath(points, step) {
  const path = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], size = distance(a, b);
    if (size < .15) continue;
    const segments = Math.ceil(size / step);
    for (let j = 1; j <= segments; j++) path.push([mix(a[0], b[0], j / segments), mix(a[1], b[1], j / segments)]);
  }
  return path;
}

function cliffSections(features, local) {
  const coast = [features.coast, features.westCoast].filter(Boolean).map(feature => feature.pts);
  const gullies = [];
  for (const role of ['west', 'east']) {
    const crest = features[role].pts;
    const candidates = [];
    let station = 0;
    for (let i = 1; i < crest.length - 1; i++) {
      const a = crest[i - 1], p = crest[i], b = crest[i + 1];
      station += distance(a, p);
      if (station < 18 || distance(p, crest.at(-1)) < 18) continue;
      const near = coast.map(path => closestSegment(path, p)).sort((u, v) => u.distance - v.distance)[0];
      if (near.distance < 10 || near.distance > 240) continue;
      const dx = (near.point[0] - p[0]) / near.distance, dn = (near.point[1] - p[1]) / near.distance;
      const at = delta => [p[0] + dx * delta, p[1] + dn * delta];
      const crestZ = Math.max(groundAt(...p), groundAt(...at(-4)));
      const samples = [4, 8, 12, 16, 20, 24, 28, 36, 44, 52, 60, 68]
        .filter(offset => offset < near.distance - 5)
        .map(offset => ({ offset, y: groundAt(...at(offset)) }));
      const foot = samples.find(({ y }) => y < crestZ - 8 && y < Math.max(5, crestZ * .58));
      if (!foot || crestZ < 12 || foot.y < -2.1) continue;
      const turn = ((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])) /
        Math.max(.01, distance(a, p) * distance(p, b));
      const toe = at(foot.offset + 1.4);
      candidates.push({ station, score: (1 - turn) * 5 + (crestZ - foot.y) * .12,
        top: local(at(-1.3), crestZ - .26), toe: local(toe, Math.max(-.35, groundAt(...toe) - .22)) });
    }
    // Keep an irregular sequence of well-supported ribs separated by exposed cliff.
    const selected = [];
    for (const row of candidates.sort((a, b) => b.score - a.score)) {
      if (selected.every(other => Math.abs(row.station - other.station) >= 48)) selected.push(row);
    }
    for (const { top, toe } of selected.sort((a, b) => a.station - b.station)) gullies.push([top, toe]);
  }
  return gullies;
}

export async function surveySite(site) {
  const features = await resolveSite(site);
  const primary = openRing(featurePoints(features[site.primary]));
  const anchor = centroid(primary);
  const sea = site.kind === 'rocks' || site.kind === 'cliff';
  const groundM = sea ? 0 : cm(groundAt(...anchor));
  const local = ([e, n], h = groundAt(e, n)) => [cm(e - anchor[0]), cm(anchor[1] - n), cm(h - groundM)];
  const parts = {};
  for (const [role, feature] of Object.entries(features)) {
    // Only the derived face stations are needed at run time for the Falésia coast.
    const used = site.kind !== 'cliff' || role === 'beach';
    const rings = (feature.rings ?? [featurePoints(feature)]).map(points => {
      if (!used) return [];
      if (site.kind === 'city' && feature.t === 'l' && !role.endsWith('Approach')) return evenPath(points, 18).map(p => local(p));
      return (feature.t === 'l' && !site.rocks?.[role] && role !== 'trace' ? points : openRing(points)).map(p => local(p));
    });
    const raw = openRing(featurePoints(feature));
    const center = centroid(raw);
    const { yaw, width, depth, minX, maxX, minZ, maxZ } = measure(raw, { anchor: center });
    const angle = yaw * Math.PI / 180;
    const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
    const c = Math.cos(angle), s = Math.sin(angle);
    const box = local([center[0] + c * x - s * z, center[1] - s * x - c * z]);
    parts[role] = { osm: [feature.t, feature.id], center: local(center), box,
      yaw: cm(yaw), width: cm(width), depth: cm(depth), rings };
  }
  const gullies = site.kind === 'cliff' ? cliffSections(features, local) : [];
  if (site.kind === 'cliff' && !gullies.length) throw new Error('Missing cliff profiles for ' + site.id);
  const [lon, lat] = unproject(0, ...anchor).map(value => +value.toFixed(8));
  const osmIds = Object.values(parts).filter(part => part.osm[0] === 'b').map(part => part.osm[1]);
  const lineIds = site.kind === 'fort' ? [parts.trace.osm[1]] : site.kind === 'city'
    ? Object.entries(parts).filter(([role, part]) => part.osm[0] === 'l' && !role.endsWith('Approach')).map(([, part]) => part.osm[1])
    : [];
  const radius = Math.max(...Object.entries(parts).filter(([role]) => site.kind !== 'rocks' || site.rocks[role] || role === site.primary)
    .flatMap(([, part]) => part.rings.flat().map(p => Math.hypot(p[0], p[1]))),
  ...gullies.flat().map(p => Math.hypot(p[0], p[1])));
  const heightM = site.kind === 'cliff' ? Math.ceil(Math.max(...gullies.map(([top]) => top[2]))) : site.heightM;
  return {
    entry: { id: site.id, name: site.name, lat, lon, rotationDeg: 0, zone: 0,
      groundM, heightM, radius: Math.ceil(radius + 23), heightRef: sea ? 'sea' : 'ground',
      mode: osmIds.length ? 'replace' : 'structure', osmIds, lineIds,
      match: { names: [site.name] }, sourceRefs: Object.values(parts).map(part => part.osm),
      notes: 'See the W234 survey in the southern landmark notes.' },
    layout: { kind: site.kind, lod: site.lod, parts,
      ...(site.rocks && { rocks: site.rocks }), ...(site.rockProfile && { rockProfile: site.rockProfile }),
      ...(gullies.length && { gullies }) },
  };
}

export async function surveySource() {
  const rows = [];
  for (const site of w234Sites) rows.push(await surveySite(site));
  return '// OSM features-v4 and Copernicus-derived tiles-v10; generated by w234-survey.mjs.\n' +
    '// Each plan point is [east, south, height] in local metres.\n' +
    'export const entries = [\n' + rows.map(row => '  ' + JSON.stringify(row.entry) + ',\n').join('') + '];\n' +
    'export const layouts = {\n' + rows.map(({ entry, layout }) => '  ' + JSON.stringify(entry.id) + ': ' +
      JSON.stringify(layout) + ',\n').join('') + '};\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const source = await surveySource();
  if (process.argv.includes('--write')) await writeFile(output, source);
  else if (process.argv.includes('--check')) {
    if (source !== await readFile(output, 'utf8')) throw new Error('Survey plans need regeneration.');
    console.log('Survey plans match (' + Buffer.byteLength(source) + ' bytes).');
  } else process.stdout.write(source);
}
