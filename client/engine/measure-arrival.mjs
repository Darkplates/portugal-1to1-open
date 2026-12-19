import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { registerHooks } from 'node:module';
import { cpus } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { createGameServer } from '../../server/server.mjs';
import { project, tileOf, unproject, zoneForLonLat } from '../../shared/geo.js';
import { indexLandmarks, loadLandmarkSources } from './landmarks.js';
import { selectTiles, tileKey, tileLeaves } from './lod.js';
import { FloatingOrigin } from './origin.js';
import { TilePool } from './pool.js';
import { loadTile } from './tile-source.js';
import { PLUGIN_IDS } from '../plugins.js';
import { listenForTiles } from '../workers/tile-worker.js';

if (isMainThread) await main();
else {
  const fetchUrl = globalThis.fetch;
  globalThis.fetch = (url, options) => fetchUrl(new URL(url, workerData.base), options);
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() {
      return {
        createImageData: (w, h) => ({ data: this.data = new Uint8ClampedArray(w * h * 4) }),
        putImageData() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
        rect() {}, clip() {}, fill() {}, save() {}, restore() {},
      };
    }
    transferToImageBitmap() { return { width: this.width, height: this.height, data: this.data }; }
  };
  listenForTiles({
    addEventListener(_type, handler) { parentPort.on('message', data => handler({ data })); },
    postMessage(data, buffers) { parentPort.postMessage(data, buffers); },
  });
}

async function main() {
  const sites = [
    ['Funchal', 32.6478, -16.9084],
    ['Ribeira', 41.14048, -8.61342],
    ['Belém', 38.69708, -9.20790],
    ['Évora', 38.57244, -7.90735],
    ['Alfama', 38.7122, -9.1299],
  ];
  const [bake = 'data/tiles-v6', count = '3', reference] = process.argv.slice(2);
  const runs = Number(count), quality = 'ultra', hour = 15, workers = 6;
  if (!Number.isInteger(runs) || runs <= 0) throw new RangeError('Run count must be a positive integer');
  if (reference) {
    if (!/^[a-f0-9]{7,40}$/.test(reference)) throw new RangeError('Reference must be a Git commit hash');
    const sources = new Map(['collision.js', 'player.js', 'teleport.js', 'world.js'].map(file => [
      new URL(file, import.meta.url).href, execFileSync('git', ['show', `${reference}:client/engine/${file}`], { encoding: 'utf8' }),
    ]));
    registerHooks({ load(url, context, next) {
      return sources.has(url) ? { source: sources.get(url), format: 'module', shortCircuit: true } : next(url, context);
    } });
  }
  const [{ Player }, { World }, { connectTeleport, findTeleportSpot, teleportTileRequests }] = await Promise.all([
    import('./player.js'), import('./world.js'), import('./teleport.js'),
  ]);
  const { entries } = indexLandmarks(await loadLandmarkSources());
  const landmarks = [...entries.values()];
  const game = await createGameServer({ tiles: [bake] });
  const nativeFetch = globalThis.fetch;
  try {
    game.server.listen(0, '127.0.0.1');
    await once(game.server, 'listening');
    const base = `http://127.0.0.1:${game.server.address().port}`;
    globalThis.fetch = (url, options) => nativeFetch(new URL(url, base), options);
    console.log({ bake, reference, cpu: cpus()[0].model.trim(), runs, quality, hour, workers });
    for (const [site, lat, lon] of sites) {
      const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
      const target = { zone, e, n, lat, lon };
      const landmark = landmarks.filter(item => item.zone === zone && Math.hypot(item.e - e, item.n - n) <= 16)
        .sort((a, b) => Math.hypot(a.e - e, a.n - n) - Math.hypot(b.e - e, b.n - n))[0];
      const tiles = await Promise.all(teleportTileRequests(target).map(request => loadTile(request)));
      const samples = [];
      for (let i = 0; i < 70; i++) {
        const start = performance.now();
        findTeleportSpot(target, tiles, { landmark });
        if (i >= 10) samples.push(performance.now() - start);
      }
      samples.sort((a, b) => a - b);
      console.log(JSON.stringify({ site, snapP50: samples[29], snapP95: samples[56],
        spot: findTeleportSpot(target, tiles, { landmark }) }));
      if (site === 'Alfama') continue;
      const engine = { Player, World, connectTeleport, landmarks, landmarkIds: [...entries.keys()] };
      for (let run = 1; run <= runs; run++) {
        console.log(JSON.stringify({ site, run, ...await replay(target, base, quality, hour, workers, engine) }));
      }
    }
  } finally {
    globalThis.fetch = nativeFetch;
    await game.close();
  }
}

async function replay(target, base, quality, hour, workers, { Player, World, connectTeleport, landmarks, landmarkIds }) {
  const { zone, e, n } = target;
  const player = new Player(), events = new EventTarget(), threads = [], visible = new Map(), failures = [];
  const world = new World({ quality, origin: new FloatingOrigin(e, n), maxBytes: 2_560 * 1024 ** 2,
    adapter: {
      landmarkIds,
      pluginIds: () => PLUGIN_IDS,
      mount() {}, extend() {}, position() {}, dispose() {},
      show(tile, on) { if (tile) on ? visible.set(tile.key, tile) : visible.delete(tile.key); },
      problem(key, message) { failures.push({ key, message }); },
    },
    createPool: receive => new TilePool(workers, () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { base } });
      threads.push(worker);
      return {
        addEventListener(type, handler) {
          worker.on(type, data => {
            if (type !== 'message') return handler(data);
            if (data.payload?.bitmap) data.payload.bitmap.close = () => {};
            handler({ data });
          });
        },
        postMessage: message => worker.postMessage(message),
        terminate: () => worker.terminate(),
      };
    }, receive),
  });
  const scope = { __game: { player, teleport() {
    player.teleport(zone, e, n);
    world.beginSpawn(e, n, start);
    events.dispatchEvent(new CustomEvent('teleport', { detail: target }));
    return true;
  } } };
  const disconnect = connectTeleport({ events, player, world }, landmarks, false, { scope });
  world.setZone(zone);
  // The game attaches its hook during its initial teleport event. This replay
  // records one fresh destination and observes the eventual Player pose.
  const start = performance.now();
  scope.__game.teleport();
  let poseMs, firstSceneMs, first9Ms, allL0Ms, leaves;
  try {
    while (performance.now() - start < 30_000) {
      world.update(player.e, player.n, hour, performance.now());
      const elapsed = performance.now() - start;
      if (failures.length) throw new Error(JSON.stringify(failures));
      if (!player.spawning) {
        poseMs ??= elapsed;
        leaves ??= tileLeaves(selectTiles(zone, player.e, player.n, quality)).filter(tile => tile.level === 0)
          .sort((a, b) => a.distance - b.distance);
        const key = tileKey(zone, 0, ...tileOf(0, player.e, player.n));
        if (visible.get(key)?.meshes.some(mesh => /^(gnd|fallback)\.terrain$/.test(mesh.key)) &&
            leaves.slice(0, 9).some(tile => visible.get(tile.key)?.meshes.some(mesh => mesh.key.startsWith('bld.')))) {
          firstSceneMs ??= elapsed;
        }
        if (leaves.slice(0, 9).every(tile => visible.has(tile.key))) first9Ms ??= elapsed;
        if (leaves.every(tile => visible.has(tile.key))) allL0Ms ??= elapsed;
        if (firstSceneMs !== undefined && allL0Ms !== undefined) break;
      }
      await wait(8);
    }
    const [lon, lat] = unproject(zone, player.e, player.n);
    return { poseMs, firstSceneMs, first9Ms, allL0Ms, lat, lon, mode: player.mode };
  } finally {
    disconnect();
    world.close();
    await Promise.all(threads.map(thread => thread.terminate()));
  }
}
