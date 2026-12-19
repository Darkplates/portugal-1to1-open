import { writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { tileOf, unproject } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { sampleTerrain } from '../../engine/collision.js';
import { centerOf, features, pointsOf } from './survey.mjs';
import { imperioFootprints, sites, turbineRotor } from './wave4-sites.mjs';
import { fileURLToPath } from 'node:url';

const featuresRoot = new URL('../../../data/features-v2/', import.meta.url);
const tilesRoot = new URL('../../../data/tiles-v2/', import.meta.url);
const dem = openTerrainStore(fileURLToPath(new URL('../../../data/terrain/', import.meta.url)));
const tileCache = new Map();
const cm = value => Math.round(value * 100) / 100;
const rad = Math.PI / 180;
const wrap = angle => ((angle + 540) % 360) - 180;
const keyOf = ([type, id]) => type + ':' + id;
const normalized = name => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const slug = name => normalized(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function ground(zone, e, n) {
  const [tx, ty] = tileOf(0, e, n);
  const key = zone + '/0/' + tx + '/' + ty;
  if (!tileCache.has(key)) {
    try {
      tileCache.set(key, decodeTile(gunzipSync(readFileSync(new URL(key + '.bin.gz', tilesRoot)))));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      tileCache.set(key, null);
    }
    if (tileCache.size > 96) tileCache.delete(tileCache.keys().next().value);
  }
  const tile = tileCache.get(key);
  return tile ? sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY) : dem.sample(zone, e, n, 'dsm');
}

function extent(points) {
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

function buildingRotation(ring, bearing) {
  const desired = wrap(bearing - 180);
  let picked = desired, best = 0;
  for (let i = 0; i < ring.length; i++) {
    const [e, n] = ring[i], [u, v] = ring[(i + 1) % ring.length];
    const length = Math.hypot(u - e, v - n);
    const edge = Math.atan2(v - n, u - e) / rad;
    for (const sign of [-1, 1]) {
      const candidate = wrap(edge + (sign < 0 ? 180 : 0));
      const delta = Math.abs(wrap(candidate - desired));
      const score = length * Math.max(0, 1 - delta / 35);
      if (score > best) {
        best = score;
        picked = candidate;
      }
    }
  }
  return Number(picked.toFixed(5));
}

const streets = [];
function streetBearing([e, n]) {
  let nearest = 45, bearing = 180;
  for (const road of streets) {
    if (Math.hypot(e - road.center[0], n - road.center[1]) > road.radius + nearest) continue;
    for (let i = 1; i < road.pts.length; i++) {
      const [x, y] = road.pts[i - 1], [u, v] = road.pts[i];
      const dx = u - x, dy = v - y;
      const length2 = dx * dx + dy * dy;
      if (!length2) continue;
      const t = Math.max(0, Math.min(1, ((e - x) * dx + (n - y) * dy) / length2));
      const de = x + t * dx - e, dn = y + t * dy - n;
      const distance = Math.hypot(de, dn);
      if (distance > 0.1 && distance < nearest) {
        nearest = distance;
        bearing = Math.atan2(de, dn) / rad;
      }
    }
  }
  return bearing;
}

function isTerceira([lon, lat]) {
  return lon >= -27.43 && lon <= -27.03 && lat >= 38.62 && lat <= 38.83;
}

function isImperio(feature) {
  const { tags, t } = feature;
  return ['b', 'p', 'a'].includes(t) && !tags.highway &&
    (tags.ref === 'imperios' || /^(imperio(?: |$)|casa do (?:divino )?espirito santo)/.test(normalized(tags.name ?? ''))) &&
    isTerceira(unproject(3, ...centerOf(feature)));
}

const recordsByZone = new Map();
const imperios = [], turbineTiles = new Map();
for (const zone of [1, 2, 3, 4]) {
  const needed = new Set(sites.filter(site => site[2] === zone).flatMap(site => site[6].map(keyOf)));
  if (zone === 3) for (const id of imperioFootprints.values()) needed.add('b:' + id);
  const records = new Map(), roadIds = new Set();
  recordsByZone.set(zone, records);
  for await (const feature of features(zone, undefined, featuresRoot)) {
    const { t, id, tags } = feature;
    const key = keyOf([t, id]);
    if (records.has(key)) continue;
    if (needed.has(key)) records.set(key, feature);
    if (zone === 3 && isImperio(feature)) {
      imperios.push(feature);
      records.set(key, feature);
    }
    if (zone === 3 && t === 'l' && feature.pts?.length && tags.highway && tags.highway !== 'motorway' && !roadIds.has(id)) {
      const center = centerOf(feature);
      if (isTerceira(unproject(zone, ...center))) {
        streets.push({ pts: feature.pts, center, radius: Math.max(...feature.pts.map(p => Math.hypot(p[0] - center[0], p[1] - center[1]))) });
        roadIds.add(id);
      }
    }
    if (zone === 1 && t === 'p' && tags.power === 'generator') {
      const [lon, lat] = unproject(zone, feature.x, feature.y);
      if (lat > 32.72 && lat < 32.8 && lon > -17.145 && lon < -17.044) {
        const cell = tileOf(0, feature.x, feature.y).join(',');
        const group = turbineTiles.get(cell) ?? [];
        group.push(id);
        turbineTiles.set(cell, group);
        records.set(key, feature);
      }
    }
  }
}

const imperioSites = new Map();
for (const feature of imperios.sort((a, b) => a.id - b.id)) {
  const mapped = imperioFootprints.get(feature.id);
  const building = feature.t === 'b' ? feature.id : mapped;
  const key = building ? 'b:' + building : keyOf([feature.t, feature.id]);
  let site = imperioSites.get(key);
  if (!site) {
    const record = recordsByZone.get(3).get(key);
    if (!record) throw new Error('Missing império outline ' + key);
    const name = record.tags.name ?? feature.tags.name;
    const refs = [[record.t, record.id, 'chapel']];
    const bearing = streetBearing(centerOf(record));
    const [left, near, right, far] = extent(pointsOf(record));
    const height = building ? cm(Math.min(8.4, Math.max(5.2, Math.sqrt((right - left) * (far - near)) * 0.63))) : 5.3;
    site = [slug(name) + '-terceira-' + Math.abs(record.id), name, 3, 'imperio', height, bearing, refs];
    imperioSites.set(key, site);
  }
  if (feature.id !== site[6][0][1]) site[6].push([feature.t, feature.id, 'marker']);
}

const turbines = [...turbineTiles.values()].map(group => {
  group.sort((a, b) => a - b);
  const refs = group.map(id => {
    const [hub, blade] = turbineRotor.get(id) ?? [45, 22];
    return ['p', id, 'turbine', hub + blade, { hub, blade }];
  });
  return ['paul-da-serra-' + group[0], 'Aerogeradores do Paul da Serra — ' + group[0], 1, 'turbines',
    Math.max(...refs.map(ref => ref[3])), 310, refs];
}).sort((a, b) => a[0].localeCompare(b[0], 'en'));

const entries = [], layouts = {};
const replacements = new Set();
for (const [id, name, zone, model, heightM, bearing, refs, options = {}] of [...sites, ...imperioSites.values(), ...turbines]) {
  const list = refs.map(([type, osmId, role, height, specs]) => {
    const feature = recordsByZone.get(zone).get(keyOf([type, osmId]));
    if (!feature) throw new Error('Missing ' + keyOf([type, osmId]) + ' for ' + id);
    return { feature, role, height, specs };
  });
  const primary = list[0].feature;
  const [e, n] = centerOf(primary);
  const groundM = ground(zone, e, n);
  const base = options.sea ? 0 : groundM;
  const rotationDeg = primary.t === 'b' ? buildingRotation(primary.rings[0], bearing) : wrap(bearing - 180);
  const c = Math.cos(rotationDeg * rad), s = Math.sin(rotationDeg * rad);
  const local = ([x, y]) => [cm((x - e) * c - (y - n) * s), cm(-(x - e) * s - (y - n) * c)];
  const absolute = (x, z) => [e + x * c - z * s, n - x * s - z * c];
  const sample = (x, z) => ground(zone, ...absolute(x, z)) - base;
  const point = ([e, n]) => [...local([e, n]), cm(ground(zone, e, n) - base)];
  const parts = list.map(({ feature, role, height, specs }) => {
    const [x, z, y] = point(centerOf(feature));
    const points = pointsOf(feature).map(local);
    const box = extent(points).map((value, i) => cm(value - (i % 2 ? z : x)));
    const part = { id: feature.id, role, x, y, z, box };
    if (height) part.height = height;
    if (specs) Object.assign(part, specs);
    if (feature.rings) part.rings = feature.rings.map(ring => ring.map(local));
    if (feature.pts) part.path = feature.pts.map(point);
    return part;
  });
  const layout = { model, parts };
  if (options.patch) {
    const [half, step] = options.patch;
    const count = 2 * Math.floor(half / step) + 1;
    const heights = [];
    for (let j = 0; j < count; j++) for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * step, z = (j - (count - 1) / 2) * step;
      heights.push(cm(sample(x, z)));
    }
    layout.patch = { n: count, step, heights };
  }
  if (options.cliff) {
    const [width, height] = options.cliff;
    layout.cliff = Array.from({ length: Math.floor(width / 3) + 1 }, (_, i) => {
      const x = i * 3 - width / 2;
      const samples = Array.from({ length: 19 }, (_, j) => -32 + j * 2);
      const z = samples.reduce((best, z) =>
        sample(x, z - 6) - sample(x, z + 6) > sample(x, best - 6) - sample(x, best + 6) ? z : best);
      return [cm(x), cm(sample(x, z - 6) - height), z];
    });
  }
  if (options.drop) {
    layout.cascades = parts.filter(part => part.role === 'fall' || part === parts[0] && model === 'falls').map(part => {
      const drop = model === 'ferreiro' && part !== parts[1] ? 74 + part.id % 63 : options.drop;
      const directions = Array.from({ length: 16 }, (_, i) => i * Math.PI / 8);
      const range = model === 'ferreiro' ? 100 : 55;
      const best = directions.reduce((best, angle) => {
        for (const distance of [range / 2, range * 0.75, range]) {
          const x = part.x + Math.cos(angle) * distance, z = part.z + Math.sin(angle) * distance;
          const y = sample(x, z);
          if (y < best.y) best = { x, y, z };
        }
        return best;
      }, { x: part.x, y: part.y, z: part.z });
      return { x: part.x, z: part.z, y: part.y, drop, dx: cm(best.x - part.x), dz: cm(best.z - part.z) };
    });
  }
  const osmIds = list.filter(({ feature }) => feature.t === 'b').map(({ feature }) => feature.id);
  for (const osmId of osmIds) {
    if (replacements.has(osmId)) throw new Error('Duplicate replacement ' + osmId);
    replacements.add(osmId);
  }
  const points = list.flatMap(({ feature }) => pointsOf(feature)).map(local);
  const [left, near, right, far] = extent(points);
  const turbineRadius = model === 'turbines' ? Math.max(...parts.map(part => Math.hypot(part.x, part.z) + part.blade)) : 0;
  const radius = Math.max(8, ...points.map(p => Math.hypot(...p)), options.patch?.[0] ?? 0,
    options.radius ?? 0, turbineRadius);
  const [lon, lat] = unproject(zone, e, n).map(value => Number(value.toFixed(9)));
  entries.push({ id, name, zone, lat, lon, rotationDeg, heightM, groundM: cm(groundM),
    mode: osmIds.length ? 'replace' : 'structure', heightRef: options.sea ? 'sea' : 'ground',
    radius: Math.ceil(radius + 8),
    widthM: cm(right - left), depthM: cm(far - near), osmIds, match: { names: [name] },
    sourceRefs: refs.map(([type, id]) => [type, id]),
    notes: 'See RESEARCH.md, Wave 4, for survey and modelling references.' });
  layouts[id] = layout;
}

const header = '// Generated by generate-wave4-survey.mjs from the local Portugal v2 extraction.\n';
await writeFile(new URL('./wave4-registry.js', import.meta.url),
  header + 'export const entries = [\n' + entries.map(row => '  ' + JSON.stringify(row) + ',\n').join('') + '];\n');
await writeFile(new URL('./wave4-layouts.js', import.meta.url),
  header + 'export const layouts = {\n' + Object.entries(layouts)
    .map(([id, row]) => '  ' + JSON.stringify(id) + ': ' + JSON.stringify(row) + ',\n').join('') + '};\n');
console.log(entries.length + ' entries, ' + imperios.length + ' império features, ' + turbines.length + ' turbine tiles, ' + replacements.size + ' replacements');
