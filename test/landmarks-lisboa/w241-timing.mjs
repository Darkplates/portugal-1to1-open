import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { W241_PLAN } from '../../client/landmarks/lisboa/w241-data.js';
import { surveyFrame } from '../../client/landmarks/lisboa/w241-survey.mjs';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { build as buildOcean } from '../../client/ocean/build.js';
import { BF } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import { percentile } from '../shared/paired-timing.mjs';
import { baselineFactory } from './w241-evidence.mjs';

async function timing() {
  const baseline = await baselineFactory();
  const batchSize = 24;
  const modules = { ground, buildings, props, plugins: { landscape: buildLandscape, ocean: buildOcean } };
  const report = {};
  for (const [id, plan] of Object.entries(W241_PLAN)) {
    const [x, y] = tileOf(0, ...surveyFrame(id).anchor);
    const path = fileURLToPath(new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`, import.meta.url));
    const source = gunzipSync(await readFile(path));
    const context = { THREE, settings: { quality: 'high' }, groundZ: plan.groundM };
    const claims = new Set(LANDMARKS.find(record => record.id === id).osmIds);
    const variants = [baseline, createLandmark];
    const results = [{ cpu: [], wall: [] }, { cpu: [], wall: [] }];
    for (let pair = -3; pair < 12; pair++) for (const variant of pair % 2 ? [1, 0] : [0, 1]) {
      const inputs = Array.from({ length: batchSize }, () => {
        const tile = decodeTile(source);
        if (variant) for (const building of tile.buildings) {
          if (!claims.has(building.id)) continue;
          building.flags |= BF.LANDMARK;
          building.landmark = id;
        }
        return tile;
      });
      const options = { zone: 0, level: 0, x, y, key: `0/0/${x}/${y}`, quality: 'high',
        landmarkIds: [id], baseOnly: true };
      const cpu = process.threadCpuUsage(), clock = performance.now();
      for (const tile of inputs) {
        await buildTilePayload(options, tile, modules);
        disposeLandmark(variants[variant](id, context));
      }
      const wall = performance.now() - clock;
      const { user, system } = process.threadCpuUsage(cpu);
      if (pair >= 0) {
        results[variant].wall.push(wall / batchSize);
        results[variant].cpu.push((user + system) / (1000 * batchSize));
      }
    }
    report[id] = Object.fromEntries(['cpu', 'wall'].map(metric => {
      const [old, current] = results.map(result => result[metric]);
      return [metric, { before: [percentile(old, .5), percentile(old, .95)],
        after: [percentile(current, .5), percentile(current, .95)],
        medianRatio: percentile(current, .5) / percentile(old, .5) }];
    }));
    console.log(id, report[id]);
  }
  await writeFile(new URL('./evidence/w241/timing.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
}

if (!process.env.NODE_TEST_CONTEXT && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await timing();
}
