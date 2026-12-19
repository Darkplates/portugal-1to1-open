import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ARCH, BF, PLACE, STYLE, enumName } from '../../shared/enums.js';
import { l2CellOf, tileOf } from '../../shared/geo.js';
import { urbanCentres } from '../../client/buildings/urban-centres.js';
import { buildingCentre, nearestSettlement, placeScale, settlementReach } from '../../client/buildings/settlement-heights.js';
import { auxiliaryFootprintArea, auxiliaryHeightLimit,
  renderSettlementBuildings } from '../../client/buildings/settlement-vernacular.js';
import { readUrbanTile } from './urban-audit.mjs';

const scaleKinds = new Set(['city', 'town', 'village', 'hamlet', 'suburb', 'neighbourhood', 'quarter']);
const villageStyles = new Set(['MINHO_GRANITE', 'TRAS_OS_MONTES', 'BEIRA_SCHIST', 'BEIRA_GRANITE',
  'CENTRO_LITORAL', 'OESTE_RIBATEJO', 'ALENTEJO_WHITE', 'ALGARVE', 'SINTRA_ROMANTIC']);
const key = (zone, x, y) => `${zone}/${x}/${y}`;

function centresByOwner(places) {
  const catalogue = new Map(urbanCentres.map(([z, x, y, rank]) => [key(z, x, y), rank]));
  const owners = new Map();
  for (const p of places) {
    if (!scaleKinds.has(p.k)) continue;
    const catalogueRank = catalogue.get(key(p.z, p.x, p.y));
    const rank = catalogueRank ?? placeScale(PLACE[p.k.toUpperCase()]);
    const place = { ...p, rank, scale: catalogueRank === undefined ? p.k : `rank ${rank}` };
    const reach = settlementReach(rank);
    const [minX, minY] = tileOf(0, p.x - reach, p.y - reach);
    const [maxX, maxY] = tileOf(0, p.x + reach, p.y + reach);
    for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
      const owner = key(p.z, x, y);
      if (!owners.has(owner)) owners.set(owner, []);
      owners.get(owner).push(place);
    }
  }
  return owners;
}

function increment(rows, name, candidate, adjusted, shareBase, size) {
  rows[name] ??= { buildings: 0, apartments: 0, estimatedApartments: 0, converted: 0,
    auxiliaries: 0, estimatedAuxiliaries: 0, oversized: 0, capped: 0, oversizedUnder40: 0 };
  const row = rows[name];
  row.buildings++;
  if (candidate === 'apartment') {
    row.apartments++;
    row.estimatedApartments += Number(shareBase);
    row.converted += Number(adjusted);
  } else if (candidate === 'auxiliary') {
    row.auxiliaries++;
    row.estimatedAuxiliaries += Number(shareBase);
    row.oversized += Number(size > 0);
    row.capped += Number(adjusted);
    row.oversizedUnder40 += Number(size > 0 && size < 40);
  }
}

function provenance(buckets, features) {
  const totals = { checked: 0, found: 0, mappedApartments: 0, mappedHeightOrLevels: 0 };
  for (const [bucket, ids] of buckets) {
    totals.checked += ids.size;
    const [zone, x, y] = bucket.split('/');
    let data;
    try { data = gunzipSync(readFileSync(join(features, zone, `${x}_${y}.ndjson.gz`))).toString(); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    for (const match of data.matchAll(/^\{"t":"b","id":(-?\d+),.*$/gm)) {
      if (!ids.delete(Number(match[1]))) continue;
      const { tags } = JSON.parse(match[0]);
      totals.found++;
      totals.mappedApartments += Number(tags.building === 'apartments');
      totals.mappedHeightOrLevels += Number(['height', 'building:levels', 'levels'].some(tag => tag in tags));
      if (!ids.size) break;
    }
  }
  return totals;
}

function audit(tilesRoot, featuresRoot) {
  const owners = centresByOwner(JSON.parse(readFileSync(join(tilesRoot, 'places.json'))));
  const byScale = {}, byStyle = {}, byScaleAndRegion = {};
  const places = new Map(), converted = new Map();
  let decoded = 0;
  for (const [owner, centres] of owners) {
    const [zone, x, y] = owner.split('/').map(Number);
    const tile = readUrbanTile(tilesRoot, zone, x, y);
    if (!tile) continue;
    decoded++;
    const render = renderSettlementBuildings(tile);
    for (let i = 0; i < tile.buildings.length; i++) {
      const b = tile.buildings[i], [u, v] = buildingCentre(b);
      const e = tile.originX + u, n = tile.originY + v;
      const place = nearestSettlement(centres, e, n);
      if (!place) continue;
      const style = enumName(STYLE, b.style);
      const region = villageStyles.has(style) ? 'Mainland village styles' :
        style === 'AZORES' || style === 'MADEIRA' ? style : 'Other mainland styles';
      const estimated = Boolean(b.flags & BF.HEIGHT_ESTIMATED);
      const apartment = b.archetype === ARCH.MODERN_APARTMENT;
      const auxiliary = b.archetype === ARCH.INDUSTRIAL_SHED || b.archetype === ARCH.GARAGE_SHED;
      const candidate = apartment ? 'apartment' : auxiliary ? 'auxiliary' : undefined;
      const adjusted = apartment ? render[i].facadeArchetype !== undefined : auxiliary && render[i].height < b.height;
      const area = auxiliary && estimated ? auxiliaryFootprintArea(b) : 0;
      const oversized = area > 0 && b.height > auxiliaryHeightLimit(area);
      increment(byScale, place.scale, candidate, adjusted, estimated, oversized ? area : 0);
      increment(byStyle, style, candidate, adjusted, estimated, oversized ? area : 0);
      increment(byScaleAndRegion, `${region} / ${place.scale}`, candidate, adjusted, estimated, oversized ? area : 0);
      let tally = places.get(place);
      if (!tally) places.set(place, tally = {});
      increment(tally, 'counts', candidate, adjusted, estimated, oversized ? area : 0);
      if (apartment && adjusted) {
        const bucket = key(zone, ...l2CellOf(e, n));
        if (!converted.has(bucket)) converted.set(bucket, new Set());
        converted.get(bucket).add(b.id);
      }
    }
  }
  const rows = [...places].map(([p, { counts }]) => ({ place: p.n, scale: p.scale, zone: p.z, ...counts }));
  const top = field => [...rows].sort((a, b) => b[field] - a[field] || a.place.localeCompare(b.place)).slice(0, 20);
  return { addressed: owners.size, decoded, byScale, byStyle, byScaleAndRegion,
    topApartments: top('estimatedApartments'), topAuxiliaries: top('oversized'),
    topIslandApartments: rows.filter(r => r.zone > 0).sort((a, b) => b.estimatedApartments - a.estimatedApartments).slice(0, 20),
    convertedProvenance: provenance(converted, featuresRoot) };
}

if (!process.env.NODE_TEST_CONTEXT) {
  const start = performance.now();
  const result = audit(process.argv[2] ?? 'data/tiles-v8', process.argv[3] ?? 'data/features-v4');
  console.log(JSON.stringify({ seconds: (performance.now() - start) / 1000, ...result }, null, 2));
}
