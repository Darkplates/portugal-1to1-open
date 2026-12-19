import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { BF } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import * as landscape from '../../client/landscape/build.js';
import * as ocean from '../../client/ocean/build.js';
import * as life from '../../client/life/build.js';
import * as decor from '../../client/decor/build.js';
import * as heritage from '../../client/heritage/build.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { plans } from '../../client/landmarks/sul/w287-plans.js';
import southern from '../../client/landmarks/sul/plugin.js';
import { adapter } from '../landmarks/elevations.mjs';
import { percentile } from '../shared/paired-timing.mjs';
import { frame, tiles } from './w263-cameras.mjs';

const modules = { ground, buildings, props, styleRuralBuildings: landscape.styleRuralBuildings,
  adjustLakeTerrain: ocean.adjustLakeTerrain,
  plugins: { landscape: landscape.build, ocean: ocean.build, life: life.build,
    decor: decor.build, heritage: heritage.build } };
const ctx = { THREE: adapter, settings: { quality: 'high' } };
class Attribute {
  constructor(array, itemSize) { Object.assign(this, { array, itemSize }); }
}

function mounted({ meshes }, root) {
  const children = meshes.map(({ key, positions, indices, normals }) => {
    const position = new Attribute(positions, 3), normal = new Attribute(normals, 3);
    return { userData: { meshKey: key }, geometry: {
      index: new Attribute(indices, 1),
      getAttribute: name => name === 'position' ? position : normal,
      setIndex(value) { this.index = value; },
    } };
  });
  if (root) children.push(root);
  return { children };
}

async function timeSite(id, { entry, osmIds }) {
  const [e, n] = frame(id);
  const [x, y] = tileOf(0, e, n), key = `0/0/${x}/${y}`;
  const bytes = gunzipSync(readFileSync(new URL(key + '.bin.gz', tiles)));
  const pluginIds = Object.keys(modules.plugins);
  const variants = [[], [id]];
  const results = variants.map(() => ({ cpu: [], wall: [], mount: [] }));
  const edit = new Set(osmIds);
  // The sparse bridge tile needs a larger batch to resolve Windows thread CPU ticks.
  const batchSize = osmIds.length ? 12 : 48, pairCount = 10;

  async function batch(candidate, measured) {
    const landmarkIds = variants[candidate];
    const request = { zone: 0, level: 0, x, y, key, time: 15, quality: 'high', landmarkIds, pluginIds };
    const decoded = Array.from({ length: batchSize }, () => decodeTile(bytes));
    if (candidate) for (const tile of decoded) for (const b of tile.buildings) {
      if (edit.has(b.id)) { b.landmark = id; b.flags |= BF.LANDMARK; }
    }
    const cpuStart = process.threadCpuUsage();
    for (const tile of decoded) {
      const start = performance.now();
      const payload = await buildTilePayload(request, tile, modules);
      const mountStart = performance.now();
      const root = candidate ? createLandmark(id, ctx) : undefined;
      if (root) {
        root.position.set(e - tile.originX, entry.heightRef === 'sea' ? 0 : entry.groundM, tile.originY - n);
        root.rotation.y = -entry.rotationDeg * Math.PI / 180;
      }
      const group = mounted(payload, root);
      southern.onTileAdded(key, group, payload);
      const end = performance.now();
      if (measured) {
        results[candidate].mount.push(end - mountStart);
        results[candidate].wall.push(end - start);
      }
      southern.onTileRemoved(key);
      if (root) disposeLandmark(root);
    }
    const cpu = process.threadCpuUsage(cpuStart);
    if (measured) results[candidate].cpu.push((cpu.user + cpu.system) / 1000 / batchSize);
  }

  for (let pair = -2; pair < pairCount; pair++) {
    const first = Math.abs(pair % 2);
    await batch(first, pair >= 0);
    await batch(1 - first, pair >= 0);
  }
  const report = results.map(samples => Object.fromEntries(Object.entries(samples).map(([name, values]) =>
    [name, { p50: percentile(values, .50), p95: percentile(values, .95) }])));
  return { tile: key, batchSize, pairCount, baseline: report[0], candidate: report[1],
    medianRatio: { cpu: report[1].cpu.p50 / report[0].cpu.p50, wall: report[1].wall.p50 / report[0].wall.p50 } };
}

const selected = process.argv[2];
if (selected && !Object.hasOwn(plans, selected)) throw new RangeError(`Unknown W287 timing site: ${selected}`);
const output = new URL('./evidence/w287/timing.json', import.meta.url);
southern.init({ THREE: { BufferAttribute: Attribute } });
try {
  const results = selected && existsSync(output) ? JSON.parse(readFileSync(output, 'utf8')) : {};
  for (const [id, plan] of Object.entries(plans)) {
    if (selected && id !== selected) continue;
    results[id] = await timeSite(id, plan);
    console.log(id, JSON.stringify(results[id]));
  }
  await writeFile(output, JSON.stringify(results, null, 2) + '\n');
} finally {
  southern.dispose();
}
