import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { performance } from 'node:perf_hooks';
import { ARCH, BF, PLACE, PT, enumName } from '../../shared/enums.js';
import { l2CellOf, tileOf, unproject } from '../../shared/geo.js';
import { urbanCentres } from '../../client/buildings/urban-centres.js';
import { buildingCentre, nearestSettlement, placeScale, settlementBuildings, settlementDensity,
  settlementReach } from '../../client/buildings/settlement-heights.js';
import { readUrbanTile } from './urban-audit.mjs';

const kinds = ['city', 'town', 'village', 'hamlet', 'suburb', 'neighbourhood', 'quarter'];
const kindByName = new Map(kinds.map(kind => [kind, PLACE[kind.toUpperCase()]]));
const rural = new Set(['rank 0', 'village', 'hamlet']);
const positionKey = (zone, x, y) => `${zone}/${x}/${y}`;

function indexPlaces(places) {
  const catalogue = new Map(urbanCentres.map(([z, x, y, rank]) => [positionKey(z, x, y), rank]));
  const tiles = new Map(), centres = [], rows = {};
  for (const p of places) {
    const kind = kindByName.get(p.k);
    if (kind === undefined) continue;
    const catalogueRank = catalogue.get(positionKey(p.z, p.x, p.y));
    const rank = catalogueRank ?? placeScale(kind);
    const group = catalogueRank === undefined ? p.k : `rank ${catalogueRank}`;
    const centre = { ...p, kind, rank, group };
    centres.push(centre);
    rows[group] ??= { places: 0, matchedLabels: 0, withBuildings: 0, estimated: [0, 0, 0, 0],
      unflagged: [0, 0, 0, 0], denseTall: [0, 0], changed: 0 };
    rows[group].places++;
    const reach = settlementReach(rank);
    const [minX, minY] = tileOf(0, p.x - reach, p.y - reach);
    const [maxX, maxY] = tileOf(0, p.x + reach, p.y + reach);
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
      const key = positionKey(p.z, x, y);
      let candidates = tiles.get(key);
      if (!candidates) tiles.set(key, candidates = []);
      candidates.push(centre);
    }
  }
  return { tiles, centres, rows };
}

function lookupTags(candidates, root) {
  const buckets = new Map();
  for (const record of candidates) {
    const { z, e, n, id } = record;
    const [x, y] = l2CellOf(e, n);
    const key = positionKey(z, x, y);
    let ids = buckets.get(key);
    if (!ids) buckets.set(key, ids = new Map());
    let copies = ids.get(id);
    if (!copies) ids.set(id, copies = []);
    copies.push(record);
  }
  for (const [key, ids] of buckets) {
    const [z, x, y] = key.split('/');
    let source;
    try { source = gunzipSync(readFileSync(join(root, z, `${x}_${y}.ndjson.gz`))).toString(); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    const pattern = /^\{"t":"b","id":(-?\d+),.*$/gm;
    for (const match of source.matchAll(pattern)) {
      const records = ids.get(Number(match[1]));
      if (!records || records[0].tags) continue;
      const { tags } = JSON.parse(match[0]);
      const explicit = Object.fromEntries(['height', 'building:levels', 'levels']
        .filter(key => tags[key] !== undefined).map(key => [key, tags[key]]));
      for (const record of records) record.tags = explicit;
    }
  }
}

export function auditSettlementHeights(tilesRoot, featuresRoot) {
  const places = JSON.parse(readFileSync(join(tilesRoot, 'places.json')));
  const { tiles, centres, rows } = indexPlaces(places);
  const candidates = { estimated: [], unflagged: [] };
  let decoded = 0;
  for (const [key, nearby] of tiles) {
    const [zone, x, y] = key.split('/').map(Number);
    const tile = readUrbanTile(tilesRoot, zone, x, y);
    if (!tile) continue;
    decoded++;
    for (const place of nearby) {
      if (place.label || Math.floor(place.x / 512) !== x || Math.floor(place.y / 512) !== y) continue;
      place.label = tile.points.some(point => point.kind === PT.PLACE_LABEL && point.attr === place.kind &&
        point.name === place.n && Math.hypot(tile.originX + point.x - place.x, tile.originY + point.y - place.y) < .1);
    }
    const capped = settlementBuildings(tile);
    let density;
    for (let i = 0; i < tile.buildings.length; i++) {
      const b = tile.buildings[i], [u, v] = buildingCentre(b);
      const e = u + tile.originX, n = v + tile.originY;
      const place = nearestSettlement(nearby, e, n);
      if (!place) continue;
      place.hasBuildings = true;
      const estimated = Boolean(b.flags & BF.HEIGHT_ESTIMATED), provenance = estimated ? 'estimated' : 'unflagged';
      const row = rows[place.group];
      row[provenance][b.levels < 3 ? 0 : Math.min(b.levels - 2, 3)]++;
      if (capped[i] !== b) row.changed++;
      if (b.levels < 3) continue;
      density ??= settlementDensity(tile);
      const local = density(u, v);
      const dense = Boolean(local?.streetEvidence && local.coverage >= (place.rank === 2 ? .18 : .23));
      if (dense) row.denseTall[estimated ? 0 : 1]++;
      if (rural.has(place.group)) candidates[provenance].push({ id: b.id, z: zone, e, n,
        place: place.n, kind: place.group, building: b.name, arch: enumName(ARCH, b.archetype),
        levels: b.levels, height: +b.height.toFixed(2), after: capped[i].levels,
        coverage: +(100 * (local?.coverage ?? 0)).toFixed(1), dense });
    }
  }
  for (const place of centres) {
    if (place.label) rows[place.group].matchedLabels++;
    if (place.hasBuildings) rows[place.group].withBuildings++;
  }
  const worstFirst = (a, b) => b.levels - a.levels || b.height - a.height || a.id - b.id;
  candidates.estimated.sort(worstFirst);
  candidates.unflagged.sort(worstFirst);
  const changed = candidates.estimated.filter(record => record.after !== record.levels);
  const highest = [...candidates.estimated.slice(0, 20), ...candidates.unflagged];
  lookupTags([...new Set([...highest, ...changed])], featuresRoot);
  const seen = new Set();
  const worstChangedPlaces = changed.filter(record => {
    const key = `${record.z}/${record.place}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 6);
  const mappedConflicts = candidates.unflagged.flatMap(record => {
    const height = Number(record.tags?.height);
    const levels = Number(record.tags?.['building:levels'] ?? record.tags?.levels);
    return height > 0 && levels >= 3 && (height / levels < 1.9 || height / levels > 5.5) ? [record] : [];
  });
  return { centres: centres.length, tiles: tiles.size, decoded, rows,
    tags: { unflaggedChecked: candidates.unflagged.length,
      unflaggedMatched: candidates.unflagged.filter(record => record.tags).length,
      unflaggedWithoutHeightOrLevels: candidates.unflagged.filter(record => record.tags && !Object.keys(record.tags).length),
      changedChecked: changed.length, changedMatched: changed.filter(record => record.tags).length,
      changedWithHeightOrLevels: changed.filter(record => record.tags && Object.keys(record.tags).length),
      mappedConflictCount: mappedConflicts.length, mappedConflicts: mappedConflicts.slice(0, 10) },
    worstEstimated: candidates.estimated.slice(0, 20), worstUnflagged: candidates.unflagged.slice(0, 20),
    worstChangedPlaces: worstChangedPlaces.map(record => ({ ...record, coordinates: unproject(record.z, record.e, record.n) })) };
}

if (!process.env.NODE_TEST_CONTEXT && process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const start = performance.now();
  const result = auditSettlementHeights(process.argv[2] ?? 'data/tiles-v8', process.argv[3] ?? 'data/features-v4');
  console.log(JSON.stringify({ seconds: +((performance.now() - start) / 1000).toFixed(2), ...result }));
}
