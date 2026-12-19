import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { plans } from '../../client/landmarks/sul/w287-plans.js';
import * as candidate from '../../client/landmarks/sul/index.js';
import southern from '../../client/landmarks/sul/plugin.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import * as landscape from '../../client/landscape/build.js';
import * as ocean from '../../client/ocean/build.js';
import * as life from '../../client/life/build.js';
import * as decor from '../../client/decor/build.js';
import * as heritage from '../../client/heritage/build.js';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';
import { adapter, draw, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { percentile, withArchivedRevision } from '../shared/paired-timing.mjs';
import { frame, tiles } from './w263-cameras.mjs';

const id = 'capela-de-nossa-senhora-da-rocha';
const revision = 'd87e9c8';
const output = new URL('./evidence/w300/', import.meta.url);
const ctx = { THREE: adapter, settings: { quality: 'high' } };

function inspect(factory, tier) {
  const root = factory.createLandmark(id, ctx, tier);
  try {
    const parts = partsFor(root).filter(part => part.name !== 'Surveyed promontory');
    const rock = root.children.find(child => child.name === 'Surveyed promontory');
    const { color, position } = rock.geometry.attributes;
    const indices = rock.geometry.index.array;
    const channels = [0xdb, 0xaa, 0x76].map(value => ((value / 255 + .055) / 1.055) ** 2.4);
    for (let i = 0; i < indices.length; i += 3) {
      const vertices = indices.slice(i, i + 3);
      const points = Array.from(vertices, j => [position.getX(j), position.getY(j), position.getZ(j)]);
      const pigments = Array.from(vertices, j => [color.getX(j), color.getY(j), color.getZ(j)]);
      const rgb = channels.map((base, k) => Math.round(255 *
        (1.055 * Math.min(1, base * pigments.reduce((sum, p) => sum + p[k], 0) / 3) ** (1 / 2.4) - .055)));
      parts.push({ points, triangles: [points], color: rgb });
    }
    return { parts, stats: meshStats(root) };
  } finally {
    factory.disposeLandmark(root);
  }
}

function sideBySide(images) {
  const [{ width, height }] = images;
  const gutter = 6, stride = width * 2 + gutter;
  const rgba = new Uint8Array(stride * height * 4).fill(255);
  for (const [i, image] of images.entries()) {
    for (let row = 0; row < height; row++) {
      rgba.set(image.rgba.subarray(row * width * 4, (row + 1) * width * 4), (row * stride + i * (width + gutter)) * 4);
    }
  }
  return encodePng({ width: stride, height, rgba });
}

async function writeComparisons(baseline) {
  const models = [inspect(baseline, 0), inspect(candidate, 0)];
  const { coast, chapel } = plans[id].parts;
  const box = { minX: -39, maxX: 26, minY: -80, maxY: 105 };
  const elevation = { minX: -104, maxX: 80, minY: -4, maxY: 36 };
  const views = [
    ['plan', ([x, y, z]) => [x, -z, y], box, chapel.rings.map(r => r.map(([x, z]) => [x, -z])),
      [coast.rings[0].map(([x, z]) => [x, -z])]],
    ['east-elevation', ([x, y, z]) => [-z, y, x], { ...elevation, minX: -80, maxX: 104 }, [], []],
    ['west-elevation', ([x, y, z]) => [z, y, -x], elevation, [], []],
  ];
  await mkdir(output, { recursive: true });
  for (const [name, view, bounds, rings, lines] of views) {
    const images = models.map(({ parts }) => decodePng(draw(parts, rings, view, bounds, { shaded: true, lines })));
    await writeFile(new URL(name + '-before-after.png', output), sideBySide(images));
  }
  const previous = JSON.parse(await readFile(new URL('./w287-cameras.json', import.meta.url), 'utf8'));
  const shots = previous.filter(({ name }) => name.startsWith('rocha-'));
  for (const [name, position, target] of [
    ['rocha-tunnel-east', [21, -81], [3.8, -81]],
    ['rocha-tunnel-west', [-26, -34.5], [-9, -34.5]],
  ]) {
    const [e, n] = frame(id, ...position), [te, tn] = frame(id, ...target);
    const [lon, lat] = unproject(0, e, n).map(x => +x.toFixed(8));
    shots.push({ name, lat, lon, h: 2.45, yaw: +Math.atan2(e - te, tn - n).toFixed(4), pitch: 0,
      time: 15, mode: 'fly', wait: 25, date: '2026-06-21', weather: 'clear_nortada' });
  }
  await writeFile(new URL('cameras.json', output), JSON.stringify(shots, null, 2) + '\n');
  console.log('Near mesh statistics (baseline, candidate):', models.map(model => model.stats));
}

async function timing(baseline) {
  const key = '0/0/-44/-558';
  const [zone, level, x, y] = key.split('/').map(Number);
  const bytes = gunzipSync(await readFile(new URL(key + '.bin.gz', tiles)));
  const plugins = { landscape: landscape.build, ocean: ocean.build, life: life.build,
    decor: decor.build, heritage: heritage.build };
  const modules = { ground, buildings, props, plugins, styleRuralBuildings: landscape.styleRuralBuildings,
    adjustLakeTerrain: ocean.adjustLakeTerrain };
  const request = { zone, level, x, y, key, time: 15, quality: 'high', landmarkIds: [id], pluginIds: Object.keys(plugins) };
  const variants = [baseline, candidate];
  const samples = variants.map(() => ({ cpu: [], wall: [], mount: [] }));
  const batchSize = 16, pairs = 14;
  southern.init(ctx);
  try {
    for (let pair = -3; pair < pairs; pair++) {
      const first = Math.abs(pair % 2);
      for (const variant of [first, 1 - first]) {
        const factory = variants[variant], result = samples[variant];
        const decoded = Array.from({ length: batchSize }, () => decodeTile(bytes));
        const start = process.threadCpuUsage();
        for (const tile of decoded) {
          const wallStart = performance.now();
          const payload = await buildTilePayload(request, tile, modules);
          const mountStart = performance.now();
          const root = factory.createLandmark(id, ctx);
          southern.onTileAdded(key, { children: [root] }, payload);
          const end = performance.now();
          southern.onTileRemoved(key);
          factory.disposeLandmark(root);
          if (pair >= 0) {
            result.wall.push(end - wallStart);
            result.mount.push(end - mountStart);
          }
        }
        const { user, system } = process.threadCpuUsage(start);
        if (pair >= 0) result.cpu.push((user + system) / 1000 / batchSize);
      }
    }
  } finally {
    southern.dispose();
  }
  const [before, after] = samples.map(result => Object.fromEntries(Object.entries(result).map(([name, values]) =>
    [name, { p50: percentile(values, .50), p95: percentile(values, .95) }])));
  const cpuRatios = samples[1].cpu.map((value, pair) => value / samples[0].cpu[pair]);
  const stats = { key, revision, batchSize, pairs, before, after,
    cpuRatio: after.cpu.p50 / before.cpu.p50, pairedCpuRatio: percentile(cpuRatios, .50) };
  await mkdir(output, { recursive: true });
  await writeFile(new URL('timing.json', output), JSON.stringify(stats, null, 2) + '\n');
  console.log(JSON.stringify(stats, null, 2));
}

await withArchivedRevision(revision, 'pt-w300-', async root => {
  const baseline = await import(new URL('client/landmarks/sul/index.js', root));
  if (process.argv.includes('--timing')) await timing(baseline);
  else await writeComparisons(baseline);
});
