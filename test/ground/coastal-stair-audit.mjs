// Compare visible native-cell contour corners on the same baked coastal tiles.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, TILE_SIZE } from '../../shared/enums.js';
import { unproject } from '../../shared/geo.js';
import { REGIONAL_CELL_SIZE } from '../../shared/regional-data.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { beachTerrain, beachProfile } from '../../client/ground/beach-profile.js';
import { coastForTile, coastlineChains, prepareCoast } from '../../client/ground/coast-source.js';
import { terrainFacetSampler } from '../../client/ground/terrain.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';
import { build as buildOcean, FIELD, SEA, TIDAL } from '../../client/ocean/build.js';
import { quayOccupancy, sampleVectorShore, vectorOccupancy } from '../../client/ocean/coast-vector.js';
import { visualTide } from '../../client/ocean/waves.js';

const root = process.argv[2] ?? 'data/tiles-v10';
const zones = process.argv[3] === undefined ? [0, 1, 2, 3, 4] : [Number(process.argv[3])];
const focus = process.argv[4]?.split('/').map(Number);
const catalogue = JSON.parse(readFileSync('client/regional/coast/index.json'));
const n = 128, step = TILE_SIZE[0] / n, reach = 400;
const tide = visualTide(new Date('2026-06-21T15:00:00Z'));
const WATER = 1, SAND = 2, minimumRun = 3;

const oceanModule = new URL('../../client/ocean/build.js', import.meta.url).href + '?before-beach';
const coverModule = new URL('../../client/ground/offshore.js', import.meta.url).href + '?before-beach';
const vectorModule = new URL('../../client/ocean/coast-vector.js', import.meta.url).href + '?before-beach';
const shoreModule = new URL('../../client/ground/coast-source.js', import.meta.url).href + '?before-beach';
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === oceanModule && specifier.endsWith('/offshore.js')) return { url: coverModule, shortCircuit: true };
    if (context.parentURL === oceanModule && specifier === './coast-vector.js') return { url: vectorModule, shortCircuit: true };
    if ([oceanModule, coverModule, vectorModule].includes(context.parentURL) && specifier.endsWith('/coast-source.js')) {
      return { url: shoreModule, shortCircuit: true };
    }
    if ([coverModule, shoreModule].includes(context.parentURL) && specifier === './beach-profile.js') {
      const source = 'export const beachLandcover = (_, cover) => cover; export const beachCoast = (_, coast) => coast;';
      return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
    }
    return next(specifier, context);
  },
});
let buildBefore;
try { buildBefore = (await import(oceanModule)).build; }
finally { hook.deregister(); }

function shoreAddresses(zone) {
  const keys = new Map(), side = TILE_SIZE[0];
  const add = chain => {
    for (let i = 2; i < chain.length; i += 2) {
      const west = Math.floor((Math.min(chain[i - 2], chain[i]) - reach) / side);
      const east = Math.floor((Math.max(chain[i - 2], chain[i]) + reach) / side);
      const south = Math.floor((Math.min(chain[i - 1], chain[i + 1]) - reach) / side);
      const north = Math.floor((Math.max(chain[i - 1], chain[i + 1]) + reach) / side);
      for (let y = south; y <= north; y++) for (let x = west; x <= east; x++) keys.set(x + '/' + y, [x, y]);
    }
  };
  for (const chain of coastlineChains(zone)) add(chain);
  const files = Object.entries(catalogue.zones[zone]).flatMap(([key, value]) => value === true ? [key] : value);
  for (const file of new Set(files)) {
    const [x, y] = file.split('_').map(Number);
    const { chains } = JSON.parse(readFileSync('client/regional/coast/' + zone + '/' + file + '.json'));
    for (const chain of chains) {
      let e = 0, f = 0;
      add(chain.map((value, i) => i % 2 ? y * REGIONAL_CELL_SIZE + (f += value) / 100 :
        x * REGIONAL_CELL_SIZE + (e += value) / 100));
    }
  }
  return keys;
}

function cover(terrain, data, beaches) {
  const pixels = new Uint8Array(n * n);
  const sample = terrainFacetSampler(terrain), gradient = [0, 0];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, u = (i + 0.5) / n, v = (j + 0.5) / n;
    const x = (i + 0.5) * step, y = (j + 0.5) * step;
    const bank = (data.shore || data.quayShore) && sampleVectorShore(data.shore ?? data.quayShore, n, u, v);
    const raster = data.kind === SEA ? 255 : data.kind === FIELD ? data.cells[4 * k] : 0;
    const occupancy = data.shore ? vectorOccupancy(raster, bank) : data.quayShore ? quayOccupancy(raster, bank, TIDAL) : raster;
    const isSand = beaches.some(shape => contains(shape, x, y));
    const h = sample(x, y, gradient) + (isSand ? 0.035 : 0);
    if (occupancy > 127 && h <= tide) pixels[k] = WATER;
    else if (isSand) pixels[k] = SAND;
  }
  return pixels;
}

function corner(read, i, j) {
  const square = [read(i - 1, j - 1), read(i, j - 1), read(i - 1, j), read(i, j)];
  if (square.some(value => value === 0)) return false;
  const sum = square.filter(value => value === SAND).length;
  if (sum !== 1 && sum !== 3) return false;
  const rare = sum === 1 ? SAND : WATER;
  const quadrant = square.indexOf(rare);
  const dx = quadrant % 2 ? 1 : -1, dy = quadrant > 1 ? 1 : -1;
  for (let k = 1; k <= minimumRun; k++) {
    const x = dx > 0 ? i + k - 1 : i - k, y = dy > 0 ? j + k - 1 : j - k;
    const innerY = dy > 0 ? j : j - 1, innerX = dx > 0 ? i : i - 1;
    if (read(x, innerY) !== rare || read(x, innerY - dy) === rare || !read(x, innerY - dy) ||
        read(innerX, y) !== rare || read(innerX - dx, y) === rare || !read(innerX - dx, y)) return false;
  }
  return true;
}

for (const zone of zones) {
  const tiles = new Map(), addresses = shoreAddresses(zone);
  let decoded = 0, monitored = 0, corrected = 0;
  for (const [key, [x, y]] of addresses) {
    if (focus && Math.max(Math.abs(x - focus[0]), Math.abs(y - focus[1])) > 1) continue;
    let source;
    try { source = readFileSync(root + '/' + zone + '/0/' + key + '.bin.gz'); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    decoded++;
    const tile = decodeTile(gunzipSync(source)), { cls } = tile.landcover ?? {};
    if (!cls?.includes(LC.SEA) || tile.landcover.n !== n || !tile.terrain) continue;
    const beaches = tile.areas.filter(area => area.cls === AREA.BEACH || area.cls === AREA.SAND)
      .flatMap(area => {
        const bounds = ringBounds(area.rings);
        return bounds ? [{ ...area, ...bounds }] : [];
      });
    if (!beaches.length) continue;
    await prepareCoast(tile);
    if (!coastForTile(tile, { raw: true })?.precise) continue;
    monitored++;
    const baseline = buildBefore(tile).data;
    const before = cover(tile, baseline, beaches);
    const profile = beachProfile(tile);
    if (profile) corrected++;
    const after = profile ? cover(beachTerrain(tile), buildOcean(tile).data, beaches) : before;
    tiles.set(key, { x, y, before, after, beaches, mode: profile?.mode ?? (baseline.enclosed ? 'enclosed-control' : 'open-control') });
  }

  let before = 0, after = 0, removed = 0, added = 0;
  const results = [], modes = {};
  for (const { x, y, beaches, mode } of tiles.values()) {
    const read = phase => (i, j) => {
      const a = Math.floor(i / n), b = Math.floor(j / n);
      return tiles.get((x + a) + '/' + (y + b))?.[phase][(j - b * n) * n + i - a * n] ?? 0;
    };
    const previous = read('before'), candidate = read('after');
    let oldCount = 0, newCount = 0, removedCount = 0, addedCount = 0, location, newLocation, oldLocation;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const old = corner(previous, i, j), next = corner(candidate, i, j);
      oldCount += Number(old);
      newCount += Number(next);
      removedCount += Number(old && !next);
      addedCount += Number(next && !old);
      if (old && !oldLocation) oldLocation = [i * step, j * step];
      if (old && !next && !location) location = [i * step, j * step];
      if (next && !old && !newLocation) newLocation = [i * step, j * step];
    }
    const summary = modes[mode] ??= { tiles: 0, before: 0, after: 0, removed: 0, added: 0 };
    summary.tiles++;
    summary.before += oldCount;
    summary.after += newCount;
    summary.removed += removedCount;
    summary.added += addedCount;
    if (oldCount || newCount) {
      const [a, b] = location ?? oldLocation ?? newLocation;
      const area = beaches.find(shape => contains(shape, a, b)) ?? beaches[0];
      results.push({ key: x + '/' + y, oldCount, newCount, removedCount, addedCount, mode, place: area.name || area.id,
        lonLat: unproject(zone, x * 512 + a, y * 512 + b),
        firstAdded: newLocation && unproject(zone, x * 512 + newLocation[0], y * 512 + newLocation[1]) });
      before += oldCount;
      after += newCount;
      removed += removedCount;
      added += addedCount;
    }
  }
  const sites = results.sort((a, b) => b.oldCount - b.newCount - (a.oldCount - a.newCount));
  console.log(JSON.stringify({ zone, addresses: addresses.size, decoded, monitored, corrected, before, after, removed, added, modes, sites }));
}
