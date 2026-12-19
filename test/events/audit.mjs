import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { build, ROW } from '../../client/events/build.js';
import { EVENT, eventsOnDay } from '../../client/events/calendar.js';
import { SCENES } from '../../client/events/fixtures.js';
import { scenery } from '../../client/events/scenery.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';

const dir = process.argv[2] ?? 'data/tiles-v2';
const quality = process.argv[3] ?? 'high';
const locations = {
  ...SCENES,
  carmo: { zone: 0, lat: 38.7117, lon: -9.1400, date: '2026-12-12', hour: 19 },
  liberdade: { zone: 0, lat: 38.7200, lon: -9.1450, date: '2026-12-12', hour: 19 },
  mouraria: { zone: 0, lat: 38.7153, lon: -9.1367, date: '2026-06-12', hour: 21.5 },
  bairroAlto: { zone: 0, lat: 38.7127, lon: -9.147, date: '2026-06-12', hour: 21.5 },
  graca: { zone: 0, lat: 38.7178, lon: -9.1302, date: '2026-06-12', hour: 21.5 },
  ribeira: { zone: 0, lat: 41.141, lon: -8.6134, date: '2026-06-23', hour: 21.5 },
  miragaia: { zone: 0, lat: 41.1431, lon: -8.6215, date: '2026-06-23', hour: 21.5 },
  fontainhas: { zone: 0, lat: 41.1416, lon: -8.6023, date: '2026-06-23', hour: 21.5 },
  braga: { zone: 0, lat: 41.5500, lon: -8.4271, date: '2026-06-23', hour: 21.5 },
  povoa: { zone: 0, lat: 41.3787, lon: -8.7645, date: '2026-06-28', hour: 21.5 },
  seixal: { zone: 0, lat: 38.6438, lon: -9.1064, date: '2026-06-28', hour: 21.5 },
  montijo: { zone: 0, lat: 38.7080, lon: -8.9766, date: '2026-06-28', hour: 21.5 },
  funchal: { zone: 1, lat: 32.6465, lon: -16.9097, date: '2026-12-12', hour: 19 },
  torres: { zone: 0, lat: 39.092, lon: -9.258, date: '2026-02-17', hour: 20 },
};

async function load(site) {
  const [x, y] = tileOf(0, ...project(site.zone, site.lon, site.lat));
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    try {
      const path = join(dir, String(site.zone), '0', String(x + dx), `${y + dy}.bin.gz`);
      tiles.push(decodeTile(gunzipSync(await readFile(path))));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return tiles;
}

function summarise(tiles, site) {
  const mask = eventsOnDay(site.date);
  const summary = Object.fromEntries([...Object.keys(ROW), 'draws', 'tris', 'bytes'].map(k => [k, 0]));
  for (const tile of tiles) {
    const { data } = build(tile, { quality });
    if (!data) continue;
    for (const [name, stride] of Object.entries(ROW)) {
      const rows = data[name];
      if (!rows) continue;
      const event = ['spans', 'pots', 'stalls', 'tables'].includes(name);
      const season = name === 'petals' ? EVENT.bloom : EVENT.christmas;
      for (let i = 0; i < rows.length; i += stride) if (mask & (event ? rows[i] : season)) summary[name]++;
      summary.bytes += rows.byteLength;
    }
    const { solid, glow, smoke } = scenery(data, mask);
    summary.draws += Number(solid.positions.length > 0) + Number(glow.positions.length > 0) + Number(smoke.length > 0);
    summary.tris += (solid.positions.length + glow.positions.length) / 9;
  }
  return summary;
}

async function measure(tiles) {
  if (!tiles.length) return;
  const cases = [undefined, { events: build }], times = [[], []];
  for (let pass = -8; pass < 30; pass++) {
    for (const p of (pass % 2 === 0 ? [0, 1] : [1, 0])) {
      const start = performance.now();
      for (const tile of tiles) {
        const { x, y, zone, level } = tile;
        await buildTilePayload({ zone, level, x, y, extension: true, quality }, tile, { plugins: cases[p] });
      }
      if (pass >= 0) times[p].push((performance.now() - start) / tiles.length);
    }
  }
  for (const [i, values] of times.entries()) {
    values.sort((a, b) => a - b);
    console.log(`${i ? 'With W48' : 'Baseline'} · ms per extension tile · p50 ${values[15].toFixed(3)} · p95 ${values[28].toFixed(3)}`);
  }
}

const results = {};
let benchmark;
for (const [id, site] of Object.entries(locations)) {
  if (id === 'fireworks') continue;
  const tiles = await load(site);
  results[id] = { tiles: tiles.length, ...summarise(tiles, site) };
  if (id === 'santos') benchmark = tiles;
}
console.log(`${dir} · ${quality} · 3×3 L0 sample per location`);
console.table(results);
await measure(benchmark);
