import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { l2CellOf, project, zoneForLonLat } from '../../shared/geo.js';
import { LANDMARKS as national } from '../../client/landmarks/registry.js';
import { LANDMARKS as centro, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { LANDMARKS as lisboa } from '../../client/landmarks/lisboa/registry.js';
import { SURVEY as lisbonSurvey } from '../../client/landmarks/lisboa/survey-data.js';
import { WAVE4_SURVEY as lisbonWave4 } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import { LANDMARKS as norte } from '../../client/landmarks/norte/registry.js';
import { PLACEMENTS as northSurvey } from '../../client/landmarks/norte/placements.js';
import { WAVE4_PLACEMENTS as northWave4 } from '../../client/landmarks/norte/placements-wave4.js';
import { LANDMARKS as sul } from '../../client/landmarks/sul/registry.js';
import { SURVEY as southSurvey } from '../../client/landmarks/sul/survey-data.js';
import { WAVE4_SURVEY as southWave4 } from '../../client/landmarks/sul/wave4-survey.js';
import { LANDMARKS as ilhas } from '../../client/landmarks/ilhas/registry.js';
import { layouts as islandSurvey } from '../../client/landmarks/ilhas/survey-layouts.js';
import { mapLine } from '../../pipeline/bake/mappings.js';
import { ROAD } from '../../shared/enums.js';
import { landmarkForWall, maskedLineIds, wallFragments, wallLandmarkIds } from './wall-masks.js';

const root = process.argv[2] ?? 'data/features-v3';
const names = /castelo|muralhas|fortaleza|forte-|monsaraz|cidadela|pa[cç]o-dos-condes|cerca|baluarte/;
const sites = [...national, ...centro, ...lisboa, ...norte, ...sul, ...ilhas]
  .filter(entry => names.test(entry.id));
sites.push({ id: 'evora-city', lat: 38.571, lon: -7.909, radius: 800 },
  { id: 'elvas-city', lat: 38.8805, lon: -7.164, radius: 650 },
  { id: 'guimaraes-curtain', lat: 41.44776, lon: -8.29030, radius: 65 });
const buckets = new Map();

function bucket(zone, x, y) {
  const key = `${zone}/${x}_${y}`;
  if (!buckets.has(key)) {
    let rows;
    try { rows = gunzipSync(readFileSync(`${root}/${key}.ndjson.gz`)).toString().split('\n'); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      rows = [];
    }
    buckets.set(key, rows.filter(row => row.startsWith('{"t":"l"') &&
      /"barrier":"(?:city_wall|wall)"|"wall":"(?:city_wall|castle_wall)"/.test(row)).map(JSON.parse));
  }
  return buckets.get(key);
}

function traces(id, center, yaw) {
  const angle = yaw * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle), paths = [];
  function add(points, source, role, close) {
    if (!points || points.length < 2) return;
    const path = points.map(([x, z]) => [center[0] + x * c - z * s, center[1] - x * s - z * c]);
    if (close) path.push(path[0]);
    paths.push({ source, role, path });
  }
  const southern = southSurvey[id] ?? southWave4[id];
  if (southern) {
    for (const [name, part] of Object.entries(southern.parts)) {
      if (!/castle|perimeter|outer|wall|bastion|barbican|earthwork|rampart|enclosure|top|^gate$|coast|south|west|east|north|inland|medieval|redoubt|hornwork|^main$|lower|inner|palace/i.test(name)) continue;
      if (id === 'forte-de-cacela-velha' && name !== 'main') continue;
      const points = part.rings?.[0];
      add(id === 'monsaraz' && name === 'castle' ? points.filter(([x]) => x < -55) : points,
        part.osm[1], name, part.osm[0] !== 'l');
    }
  }
  const central = getLandmarkParts(id);
  if (central) {
    const sources = centro.find(site => site.id === id).sourceIds;
    central.forEach((part, i) => {
      if (/wall|bastion|curtain|masonry-path|obidos-keep|ravelin|sabugal/.test(part.role)) {
        add(part.path?.map(([x, , z]) => [x, z]) ?? part.rings?.[0], sources[i]?.[1], part.role, !part.path);
      }
    });
  }
  const northern = northSurvey[id] ?? northWave4[id];
  for (const part of northern?.parts ?? []) {
    add(part.line ?? part.rings?.[0], part.id, part.type, !part.line);
  }
  const lisbon = lisbonSurvey[id] ?? lisbonWave4[id];
  for (const part of lisbon?.[3] ?? []) {
    if (/wall|site|outwork|fort/.test(part.role)) add(part.points?.[0], part.id, part.role, part.type !== 'l');
  }
  if (id === 'fortaleza-do-monte-brasil') {
    const [, rampart] = islandSurvey[id].parts;
    add(rampart.path, 169221629, rampart.role, false);
  }
  return paths;
}

function distance(point, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const fraction = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) /
    (dx * dx + dy * dy || 1)));
  return Math.hypot(point[0] - a[0] - fraction * dx, point[1] - a[1] - fraction * dy);
}

function compare(points, reference) {
  const edges = reference.flatMap(({ path }) => path.slice(1).map((b, i) => [path[i], b]));
  let max = 0, matched = 0, length = 0;
  for (const [i, a] of points.slice(0, -1).entries()) {
    const b = points[i + 1], span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const count = Math.max(1, Math.ceil(span / 2));
    for (let j = 0; j <= count; j++) {
      const p = [a[0] + (b[0] - a[0]) * j / count, a[1] + (b[1] - a[1]) * j / count];
      let nearest = Infinity;
      for (const [start, end] of edges) nearest = Math.min(nearest, distance(p, start, end));
      max = Math.max(max, nearest);
      if (j < count && nearest <= 1.5) matched += span / count;
    }
    length += span;
  }
  return { max: +max.toFixed(2), coverage: +(100 * matched / length).toFixed(1), length: +length.toFixed(1) };
}

const query = process.argv[3];
const verified = new Set();
let verifiedKeep = false;
for (const { id, lat, lon, radius, rotationDeg = 0 } of sites) {
  if (query && query !== '--check' && !id.includes(query)) continue;
  const zone = zoneForLonLat(lon, lat), center = project(zone, lon, lat);
  const range = radius + 30;
  const [x0, y0] = l2CellOf(center[0] - range, center[1] - range);
  const [x1, y1] = l2CellOf(center[0] + range, center[1] + range);
  const features = new Map();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    for (const row of bucket(zone, x, y)) features.set(row.id, row);
  }
  const reference = traces(id, center, rotationDeg);
  const candidates = [];
  if (query && query !== '--check' && id === 'guimaraes-curtain') {
    const curtain = features.get(346365692)?.pts;
    if (curtain) {
      const current = national.find(record => record.id === 'castelo-de-guimaraes');
      const nearest = point => Math.min(...curtain.slice(1).map((b, i) => distance(point, curtain[i], b)));
      const old = nearest(project(zone, current.lon, current.lat));
      console.log(`Guimarães: registry anchor ${old.toFixed(2)} m from way 346365692; ` +
        `brief check point ${nearest(center).toFixed(2)} m from the same way.`);
    }
  }
  for (const row of features.values()) {
    const map = mapLine(row.tags);
    if (![ROAD.WALL, ROAD.CITY_WALL].includes(map?.cls) && row.tags.wall !== 'castle_wall') continue;
    const direct = reference.find(path => path.source === row.id);
    if (!direct && !row.pts.slice(1).some((b, i) => distance(center, row.pts[i], b) <= range)) continue;
    const match = compare(row.pts, reference);
    if (landmarkForWall(zone, row.id) === id && match.max <= 0.05) verified.add(`${zone}/${row.id}`);
    if (id === 'monsaraz' && row.id === 135069846 && query === '--check') {
      const parts = wallFragments({ zone, originX: 0, originY: 0 }, {
        id: row.id, pts: Float64Array.from(row.pts.flat()), z: new Float32Array(row.pts.length),
      });
      const covered = parts.find(part => part.owner === id);
      if (covered && parts.some(part => !part.owner)) {
        const points = [];
        for (let i = 0; i < covered.line.pts.length; i += 2) {
          points.push([covered.line.pts[i], covered.line.pts[i + 1]]);
        }
        const keep = reference.find(path => path.source === row.id);
        const overlap = compare(points, [keep]);
        const reverse = compare(keep.path, [{ path: points }]);
        verifiedKeep = overlap.max <= 0.05 && reverse.max <= 0.05;
      }
    }
    if (!direct && match.coverage === 0 && row.tags.barrier !== 'city_wall' &&
        !['city_wall', 'castle_wall'].includes(row.tags.wall)) continue;
    candidates.push([row.id, row.tags.barrier, row.tags.wall, direct?.role ?? '',
      match.length, match.max, match.coverage, row.tags.name ?? ''].join(' '));
  }
  if (query !== '--check' && candidates.length) console.log(id, '(ID, barrier, wall, source role, m, max offset in m, % within 1.5 m, name)\n' +
    candidates.sort().join('\n'));
}

if (query === '--check') {
  let count = 0;
  for (const zone of [0, 1, 2, 3, 4]) {
    for (const id of maskedLineIds(zone, wallLandmarkIds)) {
      count++;
      if (!verified.has(`${zone}/${id}`)) {
        console.error(`${zone}/${id}: no matching surveyed curtain for ${landmarkForWall(zone, id)}`);
        process.exitCode = 1;
      }
    }
  }
  console.log(`${verified.size}/${count} whole-way masks verified across ${wallLandmarkIds.length} landmark models`);
  console.log(`Monsaraz keep arc: ${verifiedKeep ? 'verified' : 'mismatch'}`);
  if (!verifiedKeep) process.exitCode = 1;
}
