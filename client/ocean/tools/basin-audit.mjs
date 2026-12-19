import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, TILE_SIZE } from '../../../shared/enums.js';
import { l2CellOf } from '../../../shared/geo.js';
import { hash32 } from '../../../shared/hash.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { splitPolygonRings } from '../../../pipeline/bake/geometry.js';
import { mapArea } from '../../../pipeline/bake/mappings.js';
import { readPbf } from '../../../pipeline/osm/pbf.js';
import { BASIN_TAG_KEYS } from '../../../pipeline/osm/tags.js';
import { terrainSampler } from '../../ground/terrain.js';
import { BASIN_ADJACENCY, basinArea, basinClassification, basinGroundRange, basinNearArea, excludesBasin,
  explicitBasinReason, isTaggedBasin, MAX_TAGGED_BASIN_AREA, MAX_UNTAGGED_BASIN_AREA, ringBounds }
  from '../basin-classification.js';

const root = process.argv[2] ?? 'data/features-v4';
const output = process.argv[3];
const tilesRoot = process.argv[4] ?? 'data/tiles-v10';
const pbf = process.argv[5] ?? (root === 'data/features-v4' ? 'data/raw/portugal-latest.osm.pbf' : undefined);
const zoneNames = readdirSync(root, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && /^\d+$/.test(entry.name)).map(entry => entry.name).sort();
const waters = new Map(), unmapped = new Set(), contextsByZone = new Map();
const plazasAndParks = new Set([AREA.PLAZA, AREA.PARK, AREA.GARDEN]);
const settlementLanduse = new Set(['residential', 'commercial', 'retail']);
const farmland = new Set([AREA.FARMLAND, AREA.ORCHARD, AREA.VINEYARD]);
const split = rings => splitPolygonRings(rings).map(polygon => ({
  rings: polygon.map(ring => ring.flat()), box: ringBounds(polygon[0].flat()),
}));
let buckets = 0;
for (const zoneName of zoneNames) {
  const zone = Number(zoneName);
  const cells = new Map(), byId = new Map();
  contextsByZone.set(zone, cells);
  for (const file of readdirSync(join(root, zoneName)).filter(name => /^-?\d+_-?\d+\.ndjson\.gz$/.test(name))) {
    buckets++;
    const contexts = [];
    cells.set(file.replace('.ndjson.gz', ''), contexts);
    for (const line of gunzipSync(readFileSync(join(root, zoneName, file))).toString().split('\n')) {
      if (!line.startsWith('{"t":"a",')) continue;
      const { id, tags, rings } = JSON.parse(line);
      if (!rings?.[0]?.length) continue;
      const { cls, lc } = mapArea(tags) ?? {};
      if (cls === AREA.WATER) {
        if (waters.has(id)) continue;
        const parts = split(rings);
        const area = parts.reduce((sum, part) => sum + basinArea(part.rings), 0);
        if (area > 0) waters.set(id, { id, zone, area, tags, parts });
        continue;
      }
      if (isTaggedBasin(tags) || explicitBasinReason(tags) === 'decorative') unmapped.add(id);
      const publicSpace = plazasAndParks.has(cls);
      const urban = publicSpace || lc === LC.RESIDENTIAL || (lc === LC.BUILTUP && settlementLanduse.has(tags.landuse));
      const rural = farmland.has(cls);
      if (!urban && !rural) continue;
      if (!byId.has(id)) byId.set(id, split(rings).map(part => ({ ...part, urban, publicSpace, rural })));
      contexts.push(...byId.get(id));
    }
  }
}

// V4 predates these tags. Recover them from the matching extract without rebuilding its geometry or tiles.
let supplemented = 0;
if (pbf) {
  const statsPath = join(root, 'stats.json');
  const sourceSequence = existsSync(statsPath) ? JSON.parse(readFileSync(statsPath)).header?.replicationSequence : undefined;
  function supplement(id, rawTags) {
    const water = waters.get(id);
    if (!water) return;
    let updated = false;
    for (const key of BASIN_TAG_KEYS) {
      if (rawTags[key] !== undefined && water.tags[key] === undefined) {
        water.tags[key] = rawTags[key];
        updated = true;
      }
    }
    if (updated) supplemented++;
  }
  for await (const block of readPbf(pbf, { pass: 'shapes' })) {
    if (block.header) {
      if (sourceSequence !== undefined && sourceSequence !== block.header.replicationSequence) {
        throw new Error('The PBF replication sequence differs from the feature extraction');
      }
      continue;
    }
    for (const { id, tags } of block.ways) supplement(id, tags);
    for (const { id, tags } of block.relations) supplement(-id, tags);
  }
}

function nearbyContexts(zone, [west, south, east, north], margin) {
  const cells = contextsByZone.get(zone);
  const [x0, y0] = l2CellOf(west - margin, south - margin);
  const [x1, y1] = l2CellOf(east + margin, north + margin);
  const nearby = new Set();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    for (const context of cells.get(`${x}_${y}`) ?? []) {
      const [a, b, c, d] = context.box;
      if (a <= east + margin && b <= north + margin && c >= west - margin && d >= south - margin) nearby.add(context);
    }
  }
  return [...nearby];
}

const basins = new Map(), ruralExclusions = [];
const byReason = { decorative: 0, masonry: 0, 'urban-tagged': 0, 'urban-untagged': 0 };
const limits = [500, 1000, 1500, MAX_TAGGED_BASIN_AREA, 2500, 3000];
const urbanCandidatesAtOrBelow = Object.fromEntries(limits.map(limit => [limit, 0]));
const reviewIds = new Set([223780519, 291917297, 151729511]);
const review = {};
const ruralDistance = 50;
let urbanCandidates = 0, excludedUtility = 0;
for (const { id, zone, area, tags, parts } of waters.values()) {
  const tagged = isTaggedBasin(tags);
  const explicit = explicitBasinReason(tags);
  const excluded = excludesBasin(tags);
  const record = { id, zone, area, name: tags.name ?? '', tags: Object.fromEntries(Object.entries(tags)
    .filter(([key]) => BASIN_TAG_KEYS.has(key) || ['water', 'landuse', 'amenity', 'man_made', 'surface'].includes(key))) };
  let reason;
  if (excluded) {
    if (tagged) excludedUtility++;
  } else if (explicit) {
    reason = basinClassification(parts[0].rings, tags, [], area);
  } else if (tagged || area <= MAX_UNTAGGED_BASIN_AREA) {
    const margin = tagged ? BASIN_ADJACENCY : 0;
    const contexts = parts.map(({ box }) => nearbyContexts(zone, box, margin)
      .filter(context => tagged ? context.urban : context.publicSpace).map(context => context.rings));
    if (tagged && parts.every(({ rings }, i) => contexts[i].some(context => basinNearArea(rings, context)))) {
      urbanCandidates++;
      for (const limit of limits) if (area <= limit) urbanCandidatesAtOrBelow[limit]++;
    }
    const reasons = parts.map(({ rings }, i) => basinClassification(rings, tags, contexts[i], area));
    if (reasons.every(value => value === reasons[0])) reason = reasons[0];
  }
  if (reason) {
    byReason[reason]++;
    basins.set(id, { ...record, reason, parts });
  } else if (tags.water === 'basin' && parts.every(({ rings, box }) => {
    const nearby = nearbyContexts(zone, box, ruralDistance);
    return nearby.some(context => context.rural && basinNearArea(rings, context.rings)) &&
      !nearby.some(context => context.urban && basinNearArea(rings, context.rings, ruralDistance));
  })) {
    ruralExclusions.push(record);
  }
  if (reviewIds.has(id)) review[id] = { ...record, reason: reason ?? null };
}

const ranked = [...basins.values()].sort((a, b) => b.area - a.area || a.id - b.id);
const levels = [];
for (const { id, zone, parts } of ranked) {
  const cells = new Set();
  for (const { box: [west, south, east, north] } of parts) {
    const a = Math.floor(west / TILE_SIZE[0]), b = Math.floor((east - 1e-6) / TILE_SIZE[0]);
    const c = Math.floor(south / TILE_SIZE[0]), d = Math.floor((north - 1e-6) / TILE_SIZE[0]);
    for (let x = a; x <= b; x++) for (let y = c; y <= d; y++) cells.add(`${x}/${y}.bin.gz`);
  }
  if (cells.size < 2) continue;
  let count = 0, high = -Infinity;
  for (const cell of cells) {
    let tile;
    try {
      tile = decodeTile(gunzipSync(readFileSync(join(tilesRoot, String(zone), '0', cell))));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const fragments = tile.areas.filter(area => area.cls === AREA.WATER && area.id === id);
    if (!fragments.length) continue;
    const sample = terrainSampler(tile), step = tile.size / (tile.terrain.n - 1);
    count++;
    for (const { rings, z } of fragments) high = Math.max(high, basinGroundRange(rings, sample, step, z)[1]);
  }
  if (count > 1 && Number.isFinite(high)) levels.push([id, Math.ceil(high * 100)]);
}
const seed = 227;
ruralExclusions.sort((a, b) => hash32(a.id, seed) - hash32(b.id, seed) || a.id - b.id);
console.log(JSON.stringify({ buckets, total: ranked.length, byReason, supplemented, excludedUtility,
  urbanCandidates, urbanCandidatesAtOrBelow, unmappedTagged: unmapped.size, seamDatums: levels.length, review,
  largest: ranked.slice(0, 10).map(({ parts, ...record }) => record),
  rural: { seed, population: ruralExclusions.length, samples: ruralExclusions.slice(0, 5) } }, null, 2));
if (output) {
  const ids = [...basins.keys()].sort((a, b) => a - b);
  const lines = Array.from({ length: Math.ceil(ids.length / 10) }, (_, index) =>
    '  ' + ids.slice(index * 10, index * 10 + 10).join(', ') + ',');
  writeFileSync(output, [
    '// Baked WATER polygon IDs from the local OpenStreetMap extraction (ODbL).',
    '// Regenerate with client/ocean/tools/basin-audit.mjs.',
    'export const BAKED_BASIN_IDS = new Set([', ...lines, ']);', '',
    '// Ground clearance datums in centimetres ASL for features split across L0 tiles.',
    'export const BASIN_SEAM_DATUMS = new Map([',
    ...levels.sort((a, b) => a[0] - b[0]).map(level => '  [' + level.join(', ') + '],'), ']);', '',
  ].join('\n'));
}
