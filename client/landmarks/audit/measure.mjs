import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { bounds, overlaps, pointInPolygon, polygonMetrics, splitPolygonRings } from '../../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries, matchLandmark, readRecords } from '../../../pipeline/bake/inputs.js';
import { normalizeName } from '../../../pipeline/bake/mappings.js';
import { project, tileOf, unproject, zoneForLonLat } from '../../../shared/geo.js';
import { BF } from '../../../shared/enums.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { sampleTerrain } from '../../engine/collision.js';
import { bridgeForLandmark } from '../bridge-decks.js';
import { RAW_GEOMETRY } from '../sul/raw-geometry.js';
import { sources, controlRefs } from './sources.mjs';
import { bearingDifference, lineCentre, longAxis, modelFootprint } from './geometry.mjs';

const featureCache = new Map();
const tileCache = new Map();
const regions = Object.entries(sources);
const baker = indexLandmarkRegistries(regions.map(([, source]) => source.LANDMARKS), bridgeForLandmark);
const known = new Set(baker.entries.map(entry => entry.id));
// Historic overhead pipeline, omitted from features-v4's line whitelist.
const aqueductSpan = [[38.7267942, -9.1666619], [38.7306542, -9.1714437], [38.7336674, -9.1724114]]
  .map(([lat, lon]) => project(0, lon, lat));
const rawWays = { ...RAW_GEOMETRY, 95408926: aqueductSpan };

async function loadTile(zone, x, y) {
  const key = `${zone}/0/${x}/${y}`;
  if (tileCache.has(key)) {
    const tile = tileCache.get(key);
    tileCache.delete(key);
    tileCache.set(key, tile);
    return tile;
  }
  let tile = null;
  try {
    tile = decodeTile(gunzipSync(await readFile(`data/tiles-v5/${key}.bin.gz`)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  tileCache.set(key, tile);
  if (tileCache.size > 140) tileCache.delete(tileCache.keys().next().value);
  return tile;
}

async function sourceFeatures(zone, query) {
  const [x0, y0] = tileOf(2, query.minX, query.minY), [x1, y1] = tileOf(2, query.maxX, query.maxY);
  const found = new Map();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const key = `${zone}/${x}_${y}`;
    let rows = featureCache.get(key);
    featureCache.delete(key);
    if (!rows) {
      rows = [];
      for await (const f of readRecords(`data/features-v4/${key}.ndjson.gz`, true, true)) {
        const box = f.rings ? bounds(f.rings.flat()) : bounds(points(f));
        rows.push({ ...f, box });
      }
    }
    featureCache.set(key, rows);
    if (featureCache.size > 7) featureCache.delete(featureCache.keys().next().value);
    for (const f of rows) if (overlaps(query, f.box)) found.set(`${f.t}/${f.id}`, f);
  }
  return [...found.values()].flatMap(f => f.rings ? splitPolygonRings(f.rings).map(rings => ({
    ...f, rings, ...polygonMetrics(rings), box: bounds(rings[0]),
  })) : [f]);
}

function centre(feature) {
  return feature.centroid ?? (feature.pts ? lineCentre(feature.pts) : [feature.x, feature.y]);
}

function points(feature) {
  return feature.pts ?? feature.rings?.[0] ?? [[feature.x, feature.y]];
}

function toPairs(array, e, n) {
  const pairs = [];
  for (let i = 0; i < array.length; i += 2) pairs.push([array[i] + e, array[i + 1] + n]);
  return pairs;
}

async function bakedNear(zone, box, footprint) {
  // An unclipped building is owned by the tile of its bbox centre. Include a
  // halo to catch footprints that extend out of their owning tile.
  const [x0, y0] = tileOf(0, box.minX - 512, box.minY - 512);
  const [x1, y1] = tileOf(0, box.maxX + 512, box.maxY + 512);
  const overlap = [], flags = new Map();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const tile = await loadTile(zone, x, y);
    if (!tile) continue;
    for (const b of tile.buildings) {
      const landmark = b.flags & BF.LANDMARK && known.has(b.landmark) ? b.landmark : '';
      flags.set(`${x}/${y}/${b.id}`, landmark);
      const ring = toPairs(b.ring, tile.originX, tile.originY);
      if (!overlaps(bounds(ring), footprint.box)) continue;
      const holes = b.holes.map(hole => toPairs(hole, tile.originX, tile.originY));
      const { plan, vertical } = footprint.overlap([ring, ...holes], b.minHeight > 0 ? b.groundZ + b.minHeight : b.baseZ - 0.5,
        b.groundZ + b.height);
      const drawn = !landmark && !(b.flags & (BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND));
      if (plan > 0) overlap.push({ id: b.id, name: b.name, landmark, plan, vertical, drawn,
        area: Math.abs(polygonMetrics([ring, ...holes]).area) });
    }
  }
  return { overlap: overlap.sort((a, b) => b.vertical - a.vertical || b.plan - a.plan), flags };
}

function selectControls(region, entry, nearby, anchor) {
  const distance = control => Math.hypot(anchor[0] - centre(control)[0], anchor[1] - centre(control)[1]);
  const refs = controlRefs(region, entry).map(([type, id]) => type === 'w' && rawWays[id]
    ? { t: type, id, tags: {}, pts: rawWays[id], box: bounds(rawWays[id]) }
    : nearby.filter(f => f.t === type && f.id === id).sort((a, b) => {
      if (region === 'lisboa' && entry.id === 'convento-do-carmo') return distance(a) - distance(b);
      return (b.area ?? 0) - (a.area ?? 0);
    })[0]);
  const names = new Set(entry.match.names.map(normalizeName));
  const named = nearby.filter(f => f.tags.name && names.has(normalizeName(f.tags.name)))
    .sort((a, b) => distance(a) - distance(b));
  return { primary: refs.find(Boolean) ?? named[0], refs: refs.filter(Boolean), named,
    missing: controlRefs(region, entry).filter((_, i) => !refs[i]) };
}

function placementControl(id, primary, refs) {
  const firstPair = refs.slice(0, 2);
  if (id === 'bom-jesus-do-monte' || id === 'palacio-da-pena' || id === 'torre-vasco-da-gama') {
    const pair = id === 'torre-vasco-da-gama' ? [refs[0], refs[2]] : firstPair;
    if (pair.every(Boolean) && pair.length === 2) {
      const ends = pair.map(centre);
      return { survey: id === 'torre-vasco-da-gama' ? ends[0] : lineCentre(ends), osmAxis: longAxis(ends) };
    }
  }
  if (['ponte-25-de-abril', 'ponte-vasco-da-gama', 'ponte-da-arrabida', 'ponte-dom-luis-i'].includes(id) && firstPair.length === 2) {
    const lines = (id === 'ponte-dom-luis-i' ? refs.slice(0, 4) : firstPair).map(f => f.pts);
    const decks = id === 'ponte-25-de-abril' ? lines.map(line => {
      let segment = [line[0], line[1]], length = 0;
      for (let i = 1; i < line.length; i++) {
        const [x, y] = line[i - 1], [u, v] = line[i];
        const span = Math.hypot(u - x, v - y);
        if (span > length) { segment = [line[i - 1], line[i]]; length = span; }
      }
      return segment;
    }) : lines;
    const centers = decks.map(lineCentre);
    const survey = [0, 1].map(axis => centers.reduce((sum, p) => sum + p[axis], 0) / centers.length);
    return { survey, osmAxis: longAxis(decks.flat()) };
  }
  return { survey: primary ? centre(primary) : null, osmAxis: primary ? longAxis(points(primary)) : null };
}

async function measure(THREE, region, entry) {
  const zone = zoneForLonLat(entry.lon, entry.lat);
  const anchor = project(zone, entry.lon, entry.lat);
  const [e, n] = anchor;
  const tile = await loadTile(zone, ...tileOf(0, e, n));
  const terrain = tile ? sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY) : null;
  const base = entry.heightRef === 'sea' ? 0 : terrain ?? 0;
  const source = sources[region];
  const model = source.createLandmark(entry.id, { THREE, zone, e, n, groundZ: base, settings: { quality: 'high' } });
  model.position.set(e, base, -n);
  model.rotation.y -= entry.rotationDeg * Math.PI / 180;
  const footprint = modelFootprint(model);
  source.disposeLandmark(model);
  const { box, minH, maxH, axis, step } = footprint;
  const radius = Math.max(100, entry.radius, 200 * Number(region === 'national'));
  const query = { minX: Math.min(e - radius, box.minX), minY: Math.min(n - radius, box.minY),
    maxX: Math.max(e + radius, box.maxX), maxY: Math.max(n + radius, box.maxY) };
  const all = await sourceFeatures(zone, query);
  const { primary, refs, named, missing } = selectControls(region, entry, all, anchor);
  const { survey, osmAxis } = placementControl(entry.id, primary, refs);
  const offset = survey ? Math.hypot(survey[0] - e, survey[1] - n) : null;
  const delta = osmAxis && axis ? bearingDifference(axis.bearing, osmAxis.bearing) : null;
  const { overlap, flags } = await bakedNear(zone, query, footprint);
  const modelRings = refs.filter(f => f.t === 'b' && f.rings).map(f => f.rings);
  for (const candidate of overlap) {
    const raw = all.find(f => f.t === 'b' && f.id === candidate.id);
    if (!raw) continue;
    candidate.tags = raw.tags;
    candidate.centre = centre(raw);
    const inset = raw.rings[0].map(([x, y]) => [x * 0.97 + raw.centroid[0] * 0.03, y * 0.97 + raw.centroid[1] * 0.03]);
    candidate.within = modelRings.some(rings => inset.every(point => pointInPolygon(rings, ...point)));
  }
  const replacement = [];
  for (const f of all) {
    if (f.t !== 'b') continue;
    const [x, y] = tileOf(0, (f.box.minX + f.box.maxX) / 2, (f.box.minY + f.box.maxY) / 2);
    const baked = flags.get(`${x}/${y}/${f.id}`) ?? null;
    const desired = matchLandmark(baker, zone, f);
    if (baked === entry.id || desired === entry.id) {
      replacement.push({ id: f.id, cell: `${zone}/${Math.floor(x / 16)}_${Math.floor(y / 16)}`, baked, desired });
    }
  }
  function summary(f) {
    return { type: f.t, id: f.id, name: f.tags.name ?? '', tags: f.tags, centre: centre(f),
      ll: unproject(zone, ...centre(f)).reverse(), box: f.box, axis: longAxis(points(f)), area: f.area };
  }
  return { region, id: entry.id, zone, anchor, survey, osmAxis, offset, lat: entry.lat, lon: entry.lon, rotation: entry.rotationDeg,
    mode: entry.mode, terrain, heightRef: entry.heightRef, minH, maxH, primary: primary ? summary(primary) : null,
    refs: refs.map(summary), names: named.slice(0, 12).map(summary), missing, axis, delta, box, step, overlap, replacement };
}

// CPU geometry only. Point this at a locally available three.js ESM build.
const local = process.env.PT1TO1_TEST_THREE;
if (!local) throw new Error('Set PT1TO1_TEST_THREE to the path of a local three.js ESM build');
const THREE = await import(pathToFileURL(resolve(local)).href);
const [output, pattern = '.'] = process.argv.slice(2);
if (!output) throw new Error('Usage: node client/landmarks/audit/measure.mjs <output.json> [id-or-region-regex]');
const filter = new RegExp(pattern);
const entries = regions.flatMap(([region, source]) => source.LANDMARKS.filter(entry =>
  filter.test(`${region}/${entry.id}`)).map(entry => ({ region, entry })))
  .sort((a, b) => zoneForLonLat(a.entry.lon) - zoneForLonLat(b.entry.lon) || a.entry.lat - b.entry.lat);
const results = [];
const started = performance.now();
for (const { region, entry } of entries) {
  try {
    results.push(await measure(THREE, region, entry));
  } catch (error) {
    throw new Error(`${region}/${entry.id}: ${error.message}`, { cause: error });
  }
  if (results.length % 50 === 0) console.error(`${results.length}/${entries.length}`);
}
await writeFile(output, JSON.stringify(results, null, 2) + '\n');
console.error(`${results.length} landmarks, three.js r${THREE.REVISION}, ${((performance.now() - started) / 1000).toFixed(2)} s`);
