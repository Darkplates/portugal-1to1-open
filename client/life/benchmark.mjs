import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { build } from './build.js';
import { demoServices, demoTile } from './demo.js';
import { LifeSimulation } from './simulation.js';
import source from './routes.generated.js';
import { collectTransit, createService, decodePath, localServiceSeconds } from './transit.js';

const timings = samples => {
  const sorted = [...samples].sort((a, b) => a - b);
  const rounded = number => Number(number.toFixed(3));
  return {
    p50: rounded(sorted[Math.floor(sorted.length / 2)]),
    p95: rounded(sorted[Math.ceil(sorted.length * 0.95) - 1]),
    max: rounded(sorted.at(-1)),
  };
};
const bytes = data => Object.values(data).filter(ArrayBuffer.isView).reduce((sum, array) => sum + array.byteLength, 0);
const clock = localServiceSeconds(Date.UTC(2026, 5, 21, 14) / 1000);
const services = source.map(route => createService(route, route.paths.map(decodePath)));
const asset = readFileSync(new URL('./routes.generated.js', import.meta.url));
const paths = source.flatMap(route => route.paths);

function measureBuild(tile) {
  for (let i = 0; i < 20; i++) build(tile);
  const worker = [];
  let data;
  for (let i = 0; i < 80; i++) {
    const t = performance.now();
    data = build(tile).data;
    worker.push(performance.now() - t);
  }
  console.log('Central L0 worker', {
    roads: tile.roads.length, nodes: data.nodes.length / 3, edges: data.edges.length / 6,
    plazaPaths: data.plazas.length / 7, bytes: bytes(data), ms: timings(worker),
  });
}

function measureSimulation(name, tiles, player, routes) {
  const sim = new LifeSimulation();
  let payloadBytes = 0;
  for (const tile of tiles) {
    const { data } = build(tile);
    sim.graph.add(tile.x + '/' + tile.y, data);
    payloadBytes += bytes(data);
  }
  const frames = [], active = [], transitTimes = [];
  let vehicles = 0, walkers = 0, transitUnits = 0;
  for (let i = 0; i < 900; i++) {
    const stepClock = clock + i / 60;
    const step = sim.elapsed, start = performance.now();
    sim.update(1 / 60, player, { quality: 'high', traffic: 2, crowd: 2, hour: 15, clock: stepClock });
    const beforeTransit = performance.now();
    const poses = collectTransit(routes, stepClock, player, 2000);
    const end = performance.now();
    if (i < 300) continue;
    frames.push(beforeTransit - start);
    transitTimes.push(end - beforeTransit);
    if (sim.elapsed !== step) active.push(beforeTransit - start);
    vehicles = Math.max(vehicles, sim.vehicles.length);
    walkers = Math.max(walkers, sim.walkers.length);
    transitUnits = Math.max(transitUnits, poses.length);
  }
  console.log(name, {
    tiles: tiles.length, nodes: sim.graph.nodes.size, edges: sim.graph.edges.size, payloadBytes,
    vehicles, walkers, transitUnits, frames: frames.length, ticks: active.length,
    meanMs: Number((frames.reduce((a, b) => a + b, 0) / frames.length).toFixed(3)),
    frameMs: timings(frames), tickMs: timings(active), transitMs: timings(transitTimes),
  });
}

const baked = [], synthetic = [];
const directory = process.argv[2] ?? 'data/tiles-lisbon';
for (let x = -1; x <= 1; x++) {
  for (let y = -1; y <= 1; y++) {
    const file = `${directory}/0/0/${-172 + x}/${-207 + y}.bin.gz`;
    if (existsSync(file)) baked.push(decodeTile(gunzipSync(readFileSync(file))));
    synthetic.push(demoTile(x, y, false));
  }
}
console.log(process.version, 'National catalogue', {
  services: source.length, paths: paths.length, vertices: paths.reduce((sum, path) => sum + path.vertices, 0),
  stopEvents: paths.reduce((sum, path) => sum + path.stops.length, 0), bytes: asset.length,
  gzip: gzipSync(asset).length, sha256: createHash('sha256').update(asset).digest('hex'),
});
const central = baked.find(tile => tile.x === -172 && tile.y === -207);
const [e, n] = project(0, -9.1432, 38.7107);
if (central) {
  measureBuild(central);
  measureSimulation('Baixa–Chiado', baked, { zone: 0, e, n }, services);
} else console.log('Skipping baked Lisbon measurements. The start tile is absent.');
measureSimulation('Synthetic grid', synthetic, { zone: 0, e: 256, n: 256 }, demoServices());
