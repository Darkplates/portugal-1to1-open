import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { TILE_SIZE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { timingSummary } from '../../client/engine/bench.js';
import { buildingColliders } from '../../client/engine/collision.js';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { Player } from '../../client/engine/player.js';
import { World } from '../../client/engine/world.js';
import { FLIGHT, PLACES, SCENE } from './profile-routes.mjs';

const directory = resolve(process.argv[2] ?? 'data/tiles-v2');
const ref = process.argv[3] ?? '70d4497';
const root = new URL('../../', import.meta.url);
const samplesPerRun = 1_800, dt = 1 / 60, repetitions = 7;
const cache = new Map();

function baseline(name, replacements = {}) {
  const path = new URL(name, root);
  const source = execFileSync('git', ['show', ref + ':' + name], { cwd: root, encoding: 'utf8' });
  const linked = source.replace(/from (['"])(\.\.?\/[^'"]+)\1/g,
    (_, _quote, url) => 'from ' + JSON.stringify(replacements[url] ?? new URL(url, path).href));
  return 'data:text/javascript,' + encodeURIComponent(linked);
}

const lodURL = baseline('client/engine/lod.js');
const collisionURL = baseline('client/engine/collision.js', { './lod.js': lodURL });
const { buildingColliders: oldColliders } = await import(collisionURL);
const { World: OldWorld } = await import(baseline('client/engine/world.js',
  { './collision.js': collisionURL, './lod.js': lodURL }));

async function loadTile(key) {
  if (!cache.has(key)) {
    let value;
    try { value = decodeTile(gunzipSync(await readFile(resolve(directory, key + '.bin.gz')))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    cache.set(key, value ? {
      terrain: value.terrain, landcover: value.landcover,
      before: oldColliders(value), after: buildingColliders(value),
    } : null);
  }
}

async function preload(e, n, route, preset) {
  const keys = new Set();
  const length = samplesPerRun * dt * (route.speed ?? 1.4);
  for (let distance = 0; distance <= length + 24; distance += 24) {
    const east = e - Math.sin(route.yaw) * distance;
    const north = n + Math.cos(route.yaw) * distance;
    for (const tile of tileLeaves(selectTiles(0, east, north, preset))) if (tile.level === 0) keys.add(tile.key);
  }
  for (const key of keys) await loadTile(key);
}

function measure(Engine, mode, e, n, route, quality) {
  let deliver, requests;
  const origin = new FloatingOrigin(e, n);
  let admits = 0, colliders = 0;
  const world = new Engine({ origin, quality, createPool: receive => {
    deliver = receive;
    return { sync(next) { requests = next; }, get pending() { return requests?.size ?? 0; }, close() {} };
  }, adapter: {
    mount(tile) { admits++; colliders += tile.colliders.length; },
    position() {}, show() {}, dispose() {}, extend() {},
  } });

  const player = new Player();
  player.teleport(0, e, n);
  player.yaw = route.yaw;
  if (route.speed) Object.assign(player, { mode: 'fly', h: route.height, flySpeed: route.speed, spawning: false });
  player.keys.add('KeyW');
  world.beginSpawn(e, n, 0);

  const all = [], streaming = [];
  for (let i = 0; i < samplesPerRun; i++) {
    let batch = 0;
    // Keep decode and worker construction outside the measured CPU interval.
    for (const request of requests?.values() ?? []) {
      const { key, level, x, y, extension } = request;
      const tile = cache.get(key);
      deliver(request, { type: 'tile', payload: {
        key, level, x, y, zone: 0, size: TILE_SIZE[level], originX: x * TILE_SIZE[level], originY: y * TILE_SIZE[level],
        sea: level === 0 && !tile, meshes: [], places: [],
        colliders: extension ? [] : tile?.[mode] ?? [], terrain: tile?.terrain, landcover: tile?.landcover,
      } });
      requests.delete(key);
      if (++batch === 6) break;
    }
    const hadWork = batch || world.stats().pending;
    const started = performance.now();
    world.update(player.e, player.n, SCENE.hour, i * dt * 1_000);
    player.update(dt, world);
    const elapsed = performance.now() - started;
    all.push(elapsed);
    if (hadWork) streaming.push(elapsed);
  }
  const pending = world.stats().pending;
  world.close();
  return { all, streaming, admits, colliders, pending, moved: Math.hypot(player.e - e, player.n - n) };
}

function summarize(results) {
  const all = results.flatMap(run => run.all), streaming = results.flatMap(run => run.streaming);
  const { admits, colliders, pending, moved } = results.at(-1);
  return { admits, colliders, pending, moved, frames: all.length, streamingFrames: streaming.length,
    frameMs: timingSummary(all), streamingMs: timingSummary(streaming), over50Ms: all.filter(ms => ms > 50).length };
}

for (const quality of ['high', 'ultra']) {
  for (const route of [...PLACES, { ...FLIGHT, id: 'tejo' }]) {
    const [e, n] = project(0, route.lon, route.lat);
    await preload(e, n, route, quality);
    const key = `0/0/${Math.floor(e / 512)}/${Math.floor(n / 512)}`;
    if (!cache.get(key)) { console.log(`SKIP: ${key} missing for ${route.id}`); continue; }
    const engines = [OldWorld, World], modes = ['before', 'after'];
    const results = [[], []];
    for (let i = 0; i < 2; i++) measure(engines[i], modes[i], e, n, route, quality);
    const start = cpus();
    for (let round = 0; round < repetitions; round++) {
      for (const i of round % 2 === 0 ? [0, 1] : [1, 0]) {
        results[i].push(measure(engines[i], modes[i], e, n, route, quality));
      }
    }
    let total = 0, idle = 0;
    for (const [i, cpu] of cpus().entries()) {
      for (const [kind, ms] of Object.entries(cpu.times)) {
        const delta = ms - start[i].times[kind];
        total += delta;
        if (kind === 'idle') idle += delta;
      }
    }
    console.log(JSON.stringify({ date: new Date().toISOString(), quality, route: route.id, lat: route.lat, lon: route.lon,
      clock: SCENE, cpu: start[0].model.trim(), busyPercent: total ? 100 * (total - idle) / total : null,
      before: summarize(results[0]), after: summarize(results[1]) }));
  }
}
