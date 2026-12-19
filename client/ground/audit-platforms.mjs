import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';
import { l2CellOf, project, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { COAST_LAND } from './coastline.js';
import { coastForTile, coastlineChains } from './coast-source.js';
import { coastalPlatform, LOW_COAST } from './platforms.js';
import { terrainSampler } from './terrain.js';

const tilesDir = process.argv[2] ?? 'data/tiles-v8';
const store = openTerrainStore(process.argv[3] ?? 'data/terrain-v6');
const spacing = 8, offsets = [2, 6, 12, 24, 48, 96, 144];
const controls = [
  ['Espichel', 0, 38.415, -9.2222, 850], ['Peniche', 0, 39.3615, -9.4065, 2700],
  ['Arrábida', 0, 38.4722, -8.9796, 2800], ['Barlavento', 0, 37.088, -8.575, 34000],
  ['Madeira north', 1, 32.825, -17.065, 22400, 32.80], ['São Miguel', 4, 37.816, -25.49, 37000],
].map(([name, zone, lat, lon, radius, minLat]) => ({ name, zone, radius, minLat, point: project(zone, lon, lat) }));

const tiles = new Map(), missing = new Set();
function tileAt(zone, x, y) {
  const key = `${zone}/0/${Math.floor(x / 512)}/${Math.floor(y / 512)}`;
  if (!tiles.has(key)) {
    let result;
    try {
      const tile = decodeTile(gunzipSync(readFileSync(`${tilesDir}/${key}.bin.gz`)));
      result = { tile, height: terrainSampler(tile), platform: coastalPlatform(tile, tile.size) };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      missing.add(key);
    }
    if (tiles.size >= 96) tiles.delete(tiles.keys().next().value);
    tiles.set(key, result);
  }
  return tiles.get(key);
}

function coordinate(zone, e, n) {
  return unproject(zone, e, n).reverse().map(value => +value.toFixed(5));
}

const stretches = [], rockStretches = [], zones = [];
let coastMetres = 0;
function append(runs, previous, zone, start, end, weight, flags) {
  const run = previous ?? { zone, metres: 0, start: coordinate(zone, ...start), dem: 0, baked: 0, absent: 0, reach: 0 };
  if (!previous) runs.push(run);
  run.metres += weight;
  run.end = coordinate(zone, ...end);
  run.dem += Number(flags.dem);
  run.baked += Number(flags.baked);
  run.absent += Number(flags.absent);
  run.reach = Math.max(run.reach, flags.maxOffset);
  return run;
}

function joinLoop(runs) {
  if (runs.length <= 1 || runs[0].start.join() !== runs.at(-1).end.join()) return;
  const last = runs.pop(), first = runs[0];
  first.start = last.start;
  for (const key of ['metres', 'dem', 'baked', 'absent']) first[key] += last[key];
  first.reach = Math.max(first.reach, last.reach);
}

for (let zone = 0; zone < 5; zone++) {
  const { index } = coastForTile({ zone, originX: 0, originY: 0 });
  let samples = 0, lowDEM = 0, lowBaked = 0, rock = 0, sand = 0, length = 0, rockMetres = 0;
  for (const chain of coastlineChains(zone)) {
    const runs = [], rockRuns = [];
    let run, rockRun;
    for (let i = 2; i < chain.length; i += 2) {
      const x = chain[i - 2], y = chain[i - 1], dx = chain[i] - x, dy = chain[i + 1] - y;
      const distance = Math.hypot(dx, dy);
      if (!distance) continue;
      coastMetres += distance;
      const parts = Math.ceil(distance / spacing), weight = distance / parts;
      for (let p = 0; p < parts; p++) {
        const u = (p + 0.5) / parts, e = x + u * dx, n = y + u * dy;
        let dem = false, baked = false, rocky = false, sandy = false, maxOffset = 0, absent = false;
        for (const offset of offsets) {
          const a = e - dy * offset / distance, b = n + dx * offset / distance;
          if (index.side(a, b) !== COAST_LAND) continue;
          dem ||= Boolean(store.getCell(zone, ...l2CellOf(a, b))) && store.sample(zone, a, b, 'dsm') <= 0;
          const entry = tileAt(zone, a, b);
          if (!entry || entry.height(a - entry.tile.originX, b - entry.tile.originY) <= LOW_COAST) {
            baked = true;
            maxOffset = offset;
            absent ||= !entry;
            const type = entry?.platform?.substrate(a - entry.tile.originX, b - entry.tile.originY);
            rocky ||= type === 0;
            sandy ||= type === 1;
          }
        }
        samples++;
        lowDEM += Number(dem);
        lowBaked += Number(baked);
        rock += Number(rocky);
        sand += Number(sandy);
        const low = dem || baked;
        for (const control of controls) {
          if (zone !== control.zone || Math.hypot(e - control.point[0], n - control.point[1]) > control.radius) continue;
          if (control.minLat && unproject(zone, e, n)[1] < control.minLat) continue;
          control.samples = (control.samples ?? 0) + 1;
          control.lowDEM = (control.lowDEM ?? 0) + Number(dem);
          control.lowBaked = (control.lowBaked ?? 0) + Number(baked);
          control.rock = (control.rock ?? 0) + Number(rocky);
          control.sand = (control.sand ?? 0) + Number(sandy);
          control.metres = (control.metres ?? 0) + (low ? weight : 0);
        }
        const start = [x + p / parts * dx, y + p / parts * dy], end = [x + (p + 1) / parts * dx, y + (p + 1) / parts * dy];
        const flags = { dem, baked, absent, maxOffset };
        length += low ? weight : 0;
        rockMetres += rocky ? weight : 0;
        run = low ? append(runs, run, zone, start, end, weight, flags) : undefined;
        rockRun = rocky ? append(rockRuns, rockRun, zone, start, end, weight, flags) : undefined;
      }
    }
    joinLoop(runs);
    joinLoop(rockRuns);
    stretches.push(...runs);
    rockStretches.push(...rockRuns);
  }
  zones.push({ zone, samples, lowDEM, lowBaked, rock, sand, metres: Math.round(length), rockMetres: Math.round(rockMetres),
    stretches: stretches.filter(stretch => stretch.zone === zone).length,
    rockStretches: rockStretches.filter(stretch => stretch.zone === zone).length });
}
const top = rows => rows.sort((a, b) => b.metres - a.metres).slice(0, 20)
  .map(row => ({ ...row, metres: Math.round(row.metres) }));
console.log(JSON.stringify({ coastMetres: Math.round(coastMetres), missingTiles: missing.size,
  zones, controls: controls.map(({ name, samples, lowDEM, lowBaked, rock, sand, metres }) =>
    ({ name, samples, lowDEM, lowBaked, rock, sand, metres: Math.round(metres) })),
  top: top(stretches), topRock: top(rockStretches) }, null, 2));
