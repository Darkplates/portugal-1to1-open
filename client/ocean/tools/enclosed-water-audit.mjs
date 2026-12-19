import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { AREA } from '../../../shared/enums.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { faroMarina, isFaroMarineFallback } from '../../ground/inland-water-surfaces.js';
import { contains, ringBounds as areaBounds } from '../../ground/water-footprint.js';
import { FIELD, MAX_SHORE, MAX_SLOPE, SHELTERED, TIDAL } from '../build.js';
import { seaTransmission } from '../depth.js';
import { bedCellCentres, raisedSlabCells, terrainGridPositions } from '../lagoon-bed.js';
import { CLEAR_LAGOON, coastShelterForTile, ESTUARY_AREAS, HARBOUR_WATER_IDS, PORT_BASINS,
  tidalRegionForTile } from '../regions.js';
import { tidalWaterAt, WATER_PROFILE } from '../water-optics.js';
import { visualTide } from '../waves.js';
import { oceanModules } from './benchmark-fixture.mjs';

const [tiles = 'data/tiles-v10', features = 'data/features-v4', revision = 'b07b753'] = process.argv.slice(2);
const extras = ['depth', 'water-optics'];
const variants = await Promise.all([oceanModules(true, revision, false, extras), oceanModules(false, revision, false, extras)]);
const ids = new Set([...ESTUARY_AREAS, ...HARBOUR_WATER_IDS]);
const size = 512, n = 128;
const bounds = new Set();
const addBounds = (zone, minX, minY, maxX, maxY) => {
  for (let x = Math.floor(minX / size); x <= Math.floor(maxX / size); x++) {
    for (let y = Math.floor(minY / size); y <= Math.floor(maxY / size); y++) bounds.add(`${zone}/${x}/${y}`);
  }
};

function ringBounds(rings) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings) for (const [x, y] of ring) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  return [minX, minY, maxX, maxY];
}

for (const [zone, polygons] of Object.entries(PORT_BASINS)) {
  for (const polygon of polygons) {
    const ring = Array.from({ length: polygon.length / 2 }, (_, i) => polygon.slice(2 * i, 2 * i + 2));
    addBounds(zone, ...ringBounds([ring]));
  }
}
for (const zone of readdirSync(features, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
  const directory = join(features, zone.name);
  for (const file of readdirSync(directory).filter(name => name.endsWith('.ndjson.gz'))) {
    const lines = gunzipSync(readFileSync(join(directory, file))).toString().split('\n');
    for (const line of lines) {
      if (!line.startsWith('{"t":"a","id":')) continue;
      const end = line.indexOf(',', 14);
      if (!ids.has(Number(line.slice(14, end))) && !line.includes('"leisure":"marina"')) continue;
      const feature = JSON.parse(line);
      if (feature.rings?.length) addBounds(zone.name, ...ringBounds(feature.rings));
    }
  }
}

const counters = () => ({ classified: 0, hardBed: 0, legacyPolygonStep: 0, anySlab: 0,
  visiblePigment: 0, smoothShallow: 0 });
const rows = new Map();
function regionCounters(region, index) {
  if (!rows.has(region)) rows.set(region, [counters(), counters()]);
  return rows.get(region)[index];
}
const auditTide = visualTide(new Date('2026-06-21T14:00:00Z'));
const empty = new Uint8Array(n * n * 4);
const classifiedCode = code => code === SHELTERED || code === TIDAL;

function polygonSteps(tile, cells, other, bed, data, variant) {
  let steps;
  const marina = faroMarina(tile);
  for (const area of tile.areas) {
    if (area.cls !== AREA.WATER || !ids.has(area.id)) continue;
    const bakedZ = isFaroMarineFallback(area, marina) ? 0 : area.z;
    const profile = variant.waterProfileForFeature({ ...area, z: bakedZ, zone: tile.zone });
    const z = profile === WATER_PROFILE.ELEVATED_MARINE ? 0 : bakedZ;
    if (Math.abs(z - auditTide) < 0.25) continue;
    const bounds = areaBounds(area.rings);
    if (!bounds) continue;
    const shape = { ...bounds, rings: area.rings };
    const namedRiver = profile === WATER_PROFILE.DOURO || profile === WATER_PROFILE.TAGUS;
    for (let y = Math.max(0, Math.floor(shape.south / 4)); y < Math.min(n, Math.ceil(shape.north / 4)); y++) {
      for (let x = Math.max(0, Math.floor(shape.west / 4)); x < Math.min(n, Math.ceil(shape.east / 4)); x++) {
        const i = y * n + x, current = cells[4 * i], paired = other[4 * i];
        if (!classifiedCode(current) && !classifiedCode(paired)) continue;
        const localX = x * 4 + 2, localY = y * 4 + 2;
        if (current > 127) {
          if (z <= 2.5) continue;
          if (namedRiver && tidalWaterAt(tile.zone, tile.originX + localX, tile.originY + localY).weight > 0) continue;
        }
        const clipped = data?.enclosed && classifiedCode(current) &&
          (current === SHELTERED || !data.clearLagoon || data.lagoonSlabs?.[i]);
        if ((!clipped && bed[i] > z + 0.03) || !contains(shape, localX, localY)) continue;
        (steps ??= new Uint8Array(n * n))[i] = 1;
      }
    }
  }
  return steps;
}

let candidates = 0, classified = 0;
const start = performance.now();
for (let zone = 0; zone < 5; zone++) {
  const level = join(tiles, String(zone), '0');
  for (const x of readdirSync(level)) for (const file of readdirSync(join(level, x))) {
    if (!file.endsWith('.bin.gz')) continue;
    const y = Number(file.slice(0, -7));
    if (!(zone === 0 && coastShelterForTile(x * size, y * size, size)) && !bounds.has(`${zone}/${x}/${y}`)) continue;
    candidates++;
    const tile = decodeTile(gunzipSync(readFileSync(join(level, x, file))));
    if (!tile.terrain?.heights?.length) continue;
    const fields = variants.map(variant => variant.build(tile).data);
    if (!fields.some(data => data?.kind === FIELD && (data.enclosed || data.cells.some((value, i) =>
      i % 4 === 0 && classifiedCode(value))))) continue;
    classified++;
    const region = tidalRegionForTile(tile) ?? 'other tidal';
    const positions = terrainGridPositions(tile.terrain.heights, n + 1, 4);
    const source = bedCellCentres(n, positions);
    for (const [index, variant] of variants.entries()) {
      const data = fields[index];
      const cells = data?.cells ?? empty, other = fields[1 - index]?.cells ?? empty;
      const bed = bedCellCentres(n, data ? variant.lowerSeaFloor(positions, data, size) : positions);
      const tidalSlabs = raisedSlabCells(n, cells, source, bed, TIDAL);
      const shelteredSlabs = raisedSlabCells(n, cells, source, bed, SHELTERED);
      const polygonSlabs = polygonSteps(tile, cells, other, bed, data, variant);
      const river = regionCounters(region, index), marina = regionCounters('marinas', index);
      for (let i = 0; i < n * n; i++) {
        const p = i * 4, cls = cells[p], pair = other[p];
        const tagged = classifiedCode(cls);
        const bucket = (tagged ? cls : pair) === SHELTERED ? marina : river;
        const hardBed = (cls === TIDAL ? tidalSlabs : shelteredSlabs)?.[i] && (!data.enclosed ||
          (cls === TIDAL && data.clearLagoon && !data.lagoonSlabs?.[i]));
        const polygonStep = polygonSlabs?.[i];
        if (hardBed) bucket.hardBed++;
        if (polygonStep) bucket.legacyPolygonStep++;
        if (hardBed || polygonStep) bucket.anySlab++;
        if (!tagged) continue;
        bucket.classified++;
        const shore = (cells[p + 1] / 255) ** 2 * MAX_SHORE;
        const slope = cells[p + 2] / 255 * MAX_SLOPE, beach = cells[p + 3] / 255;
        const depth = variant.opticalDepth(shore, slope, beach);
        const attenuation = cls === TIDAL && region === CLEAR_LAGOON ? 0 : 1;
        const optical = variant.enclosedOpticalDepth?.(depth, attenuation, 0) ?? depth;
        if (seaTransmission(optical)[2] >= 0.01) bucket.visiblePigment++;
        if (optical <= 2 && !hardBed && !polygonStep) bucket.smoothShallow++;
      }
    }
  }
}
const regions = Object.fromEntries([...rows].filter(([, values]) =>
  values.some(entry => entry.classified || entry.anySlab)).sort(([a], [b]) => a.localeCompare(b)).map(([region, [before, after]]) => [
  region, { regime: region === CLEAR_LAGOON ? 'clear lagoon' : region === 'marinas' ? 'port and marina' : 'turbid estuary',
    before, after },
]));
const regimes = {};
for (const { regime, before, after } of Object.values(regions)) {
  const total = regimes[regime] ??= { before: counters(), after: counters() };
  for (const key of Object.keys(before)) {
    total.before[key] += before[key];
    total.after[key] += after[key];
  }
}
console.log(JSON.stringify({ revision, candidates, classified, tide: auditTide, regimes, regions,
  seconds: (performance.now() - start) / 1000 }, null, 2));
