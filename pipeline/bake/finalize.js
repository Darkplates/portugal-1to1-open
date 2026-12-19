import { createHash } from 'node:crypto';
import { mkdir, open, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { LANDCOVER_N, LC, TERRAIN_N } from '../../shared/enums.js';
import { l2CellOf, tileBounds } from '../../shared/geo.js';
import { ENRICHMENT_SOURCES } from './enrichment.js';
import { cellKey, readRecords } from './inputs.js';
import { nameOf, normalizeName } from './mappings.js';
import { listReceipts, readJson, tileOrder, tilePath, writeJson } from './output.js';

const CREDITS = [
  '© OpenStreetMap contributors, ODbL.',
  'Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA.',
];

const PLACE_IMPORTANCE = new Map([
  ['city', 0], ['town', 1], ['village', 2], ['landmark', 3], ['suburb', 4],
  ['neighbourhood', 5], ['neighborhood', 5], ['square', 6], ['peak', 7],
  ['hamlet', 8], ['quarter', 9], ['locality', 10], ['island', 11], ['isolated_dwelling', 12],
]);

async function buildPlaces(options, reports, landmarks) {
  const cells = new Set(reports.map(({ zone, bx, by }) => cellKey(zone, bx, by)));
  const unique = new Map();
  const placeKey = ({ n, k, z, x, y }) => `${normalizeName(n)}/${k}/${z}/${Math.floor(x / 512)}/${Math.floor(y / 512)}`;
  function add(place) {
    if (!place.n || !PLACE_IMPORTANCE.has(place.k) ||
        ![place.x, place.y, place.lat, place.lon].every(Number.isFinite) ||
        !cells.has(cellKey(place.z, ...l2CellOf(place.x, place.y)))) return;
    // An OSM plaza may have a named node and a named polygon in the same 512 m tile.
    const key = placeKey(place);
    if ((unique.get(key)?.p ?? -1) < place.p) unique.set(key, place);
  }
  for await (const source of readRecords(join(options.features, 'places.ndjson'), false, true)) {
    if (!source || typeof source !== 'object') continue;
    const k = source.kind === 'landmark-candidate' ? 'landmark' : nameOf(source.kind);
    add({ n: nameOf(source.name), k, z: Number(source.zone), x: source.x, y: source.y,
      lat: source.lat, lon: source.lon, p: Math.max(0, Number.parseInt(source.population, 10) || 0) });
  }
  for (const { places } of reports) for (const place of places ?? []) add(place);
  for (const { name, id, zone, x, y, lat, lon } of landmarks) {
    const place = { n: nameOf(name) || id, k: 'landmark', z: zone, x, y, lat, lon, p: 0 };
    unique.delete(placeKey(place));
    unique.set(`registry/${id}`, place);
  }
  return [...unique.values()].sort((a, b) => PLACE_IMPORTANCE.get(a.k) - PLACE_IMPORTANCE.get(b.k) ||
    b.p - a.p || normalizeName(a.n).localeCompare(normalizeName(b.n), 'pt') ||
    a.z - b.z || a.x - b.x || a.y - b.y);
}

function terrainAt(children, zone, i, j) {
  const x = Math.floor(i / 128), y = Math.floor(j / 128);
  const ix = i - x * 128, jy = j - y * 128;
  for (let dy = 0; dy >= (jy === 0 ? -1 : 0); dy--) {
    for (let dx = 0; dx >= (ix === 0 ? -1 : 0); dx--) {
      const tile = children.get(cellKey(zone, x + dx, y + dy));
      if (tile) return tile.terrain.heights[(jy - dy * 128) * TERRAIN_N + ix - dx * 128];
    }
  }
  return 0;
}

export function makeLevel3(zone, x, y, children) {
  const { minX: originX, minY: originY, size } = tileBounds(3, x, y);
  const heights = new Float32Array(TERRAIN_N ** 2);
  for (let j = 0; j < TERRAIN_N; j++) {
    for (let i = 0; i < TERRAIN_N; i++) {
      heights[j * TERRAIN_N + i] = terrainAt(children, zone, x * 512 + i * 4, y * 512 + j * 4);
    }
  }
  const cls = new Uint8Array(LANDCOVER_N ** 2).fill(LC.SEA);
  const totals = new Uint8Array(Math.max(...Object.values(LC)) + 1);
  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      const child = children.get(cellKey(zone, x * 4 + dx, y * 4 + dy));
      if (!child) continue;
      for (let j = 0; j < 32; j++) {
        for (let i = 0; i < 32; i++) {
          totals.fill(0);
          const base = j * 4 * LANDCOVER_N + i * 4;
          for (let v = 0; v < 4; v++) {
            for (let u = 0; u < 4; u++) totals[child.landcover.cls[base + v * LANDCOVER_N + u]]++;
          }
          let winner = LC.SEA;
          for (let k = 0; k < totals.length; k++) {
            if (totals[k] > totals[winner] || (totals[k] === totals[winner] && winner === LC.SEA)) winner = k;
          }
          cls[(dy * 32 + j) * LANDCOVER_N + dx * 32 + i] = winner;
        }
      }
    }
  }
  return {
    v: 1, zone, level: 3, x, y, originX, originY, size,
    terrain: { n: TERRAIN_N, heights }, landcover: { n: LANDCOVER_N, cls },
    buildings: [], roads: [], areas: [], points: [], blocks: [],
  };
}

async function level3Pass(options, tiles, io) {
  const children = new Map(), parents = new Map();
  for (const tile of tiles) {
    if (tile.level !== 2) continue;
    children.set(cellKey(tile.zone, tile.x, tile.y), tile);
    const x = Math.floor(tile.x / 4), y = Math.floor(tile.y / 4);
    parents.set(cellKey(tile.zone, x, y), { zone: tile.zone, level: 3, x, y });
  }
  const indexPath = join(options.out, '.bake', options.format, 'level3.json');
  const previous = await readJson(indexPath, {});
  const result = {};
  const cache = new Map();
  for (const [key, parent] of parents) {
    const { zone, x, y } = parent;
    const inputs = new Map();
    for (let j = y * 4 - 1; j <= y * 4 + 4; j++) {
      for (let i = x * 4 - 1; i <= x * 4 + 4; i++) {
        const key = cellKey(zone, i, j);
        const record = children.get(key);
        if (record) inputs.set(key, record);
      }
    }
    const fingerprint = [...inputs].map(([key, record]) => `${key}:${record.hash}`).join(';');
    const old = previous[key];
    const output = tilePath(options.out, options.format, parent);
    if (old?.record && old.fingerprint === fingerprint && old.record.bytes === await fileSize(output)) {
      result[key] = old;
      continue;
    }
    const loaded = new Map();
    for (const [key, record] of inputs) {
      const data = cache.get(key) ?? await io.read(options.out, record);
      cache.delete(key);
      cache.set(key, data);
      if (cache.size > 48) cache.delete(cache.keys().next().value);
      loaded.set(key, data);
    }
    const record = await io.write(options.out, makeLevel3(zone, x, y, loaded));
    result[key] = { fingerprint, record };
  }
  for (const [key, { record } = {}] of Object.entries(previous)) {
    if (!result[key] && record?.level === 3 && [record.zone, record.x, record.y].every(Number.isInteger) &&
        cellKey(record.zone, record.x, record.y) === key) {
      await rm(tilePath(options.out, options.format, record), { force: true });
    }
  }
  await writeJson(indexPath, result);
  return Object.values(result).map(({ record }) => record);
}

async function fileSize(path) {
  try { return (await stat(path)).size; } catch (error) {
    if (error.code === 'ENOENT') return -1;
    throw error;
  }
}

function summarize(tiles, reports, elapsedMs, run) {
  const generated = new Date().toISOString();
  const credits = [...CREDITS];
  const enrichment = {};
  for (const { key, credit } of ENRICHMENT_SOURCES) {
    const active = reports.filter(report => report.tiles.length > 0 &&
      (report.classifier?.enrichment?.[key] || report.enrichment?.[key]));
    if (!active.length) continue;
    const content = createHash('sha256');
    let fingerprintedCells = 0;
    for (const report of active) {
      const digest = report.enrichmentSources?.[key];
      if (!digest) continue;
      const remote = key === 'cos' ? Object.entries(report.remoteCos ?? {}).sort() : [];
      content.update(JSON.stringify([cellKey(report.zone, report.bx, report.by), digest, remote]));
      fingerprintedCells++;
    }
    credits.push(credit);
    enrichment[key] = { cells: active.length, fingerprintedCells };
    if (fingerprintedCells === active.length) enrichment[key].contentHash = content.digest('hex');
  }
  const manifest = { version: 1, generated, zones: {}, credits, enrichment };
  const levels = {};
  let totalBuildings = 0, max = 0;
  for (const { zone, level, x, y, bytes, buildings } of tiles) {
    const zoneLevels = (manifest.zones[zone] ??= { levels: {} }).levels;
    const extent = zoneLevels[level] ??= { count: 0, minX: x, maxX: x, minY: y, maxY: y };
    extent.count++;
    extent.minX = Math.min(extent.minX, x);
    extent.minY = Math.min(extent.minY, y);
    extent.maxX = Math.max(extent.maxX, x);
    extent.maxY = Math.max(extent.maxY, y);
    const metrics = levels[level] ??= { count: 0, bytes: 0 };
    metrics.count++;
    metrics.bytes += bytes;
    if (level === 0) {
      totalBuildings += buildings;
      max = Math.max(max, buildings);
    }
  }
  const stats = {
    generated, elapsedMs, ...run, tilesWritten: tiles.length,
    bytes: tiles.reduce((sum, tile) => sum + tile.bytes, 0), levels,
    buildingsPerL0: { mean: levels[0]?.count ? totalBuildings / levels[0].count : 0, max },
    cells: reports.map(({ zone, bx, by, timeMs, classifier, enrichment }) =>
      ({ zone, bx, by, timeMs, classifier, enrichment })),
  };
  return { manifest, stats };
}

async function withFinalLock(dir, action) {
  const path = join(dir, 'finalize.lock');
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < 600; i++) {
    let handle;
    try { handle = await open(path, 'wx'); } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const owner = await readJson(path);
      if (Number.isInteger(owner?.pid)) {
        try { process.kill(owner.pid, 0); } catch (error) {
          if (error.code === 'ESRCH' && (await readJson(path))?.pid === owner.pid) {
            await rm(path, { force: true });
          }
        }
      }
      await delay(100);
      continue;
    }
    try {
      await handle.writeFile(JSON.stringify({ pid: process.pid }));
      return await action();
    } finally {
      await handle.close();
      await rm(path, { force: true });
    }
  }
  throw new Error(`Timed out waiting for finalisation lock: ${path}`);
}

export async function finalize(options, io, landmarks, started, run) {
  return withFinalLock(join(options.out, '.bake', options.format), async () => {
    const reports = await listReceipts(options);
    const tiles = reports.flatMap(report => report.tiles);
    tiles.push(...await level3Pass(options, tiles, io));
    tiles.sort(tileOrder);
    const places = await buildPlaces(options, reports, landmarks);
    const { manifest, stats } = summarize(tiles, reports, performance.now() - started, run);
    await writeJson(join(options.out, 'places.json'), places);
    await writeJson(join(options.out, 'manifest.json'), manifest);
    await writeJson(join(options.out, 'bake-stats.json'), stats);
    return stats;
  });
}
