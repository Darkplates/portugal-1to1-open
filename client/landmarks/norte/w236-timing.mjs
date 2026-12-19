import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { BF } from '../../../shared/enums.js';
import { percentile } from '../../../test/shared/paired-timing.mjs';
import { adapter } from '../../../test/landmarks/elevations.mjs';
import * as ground from '../../ground/build.js';
import * as buildings from '../../buildings/build.js';
import * as props from '../../props/build.js';
import * as decor from '../../decor/build.js';
import * as heritage from '../../heritage/build.js';
import * as landscape from '../../landscape/build.js';
import * as life from '../../life/build.js';
import * as ocean from '../../ocean/build.js';
import { buildTilePayload } from '../../workers/tile-worker.js';
import { createLandmark, disposeLandmark } from './index.js';
import { legacyBookshop } from './w236-evidence.mjs';
import { W236_PLANS } from './w236-plans.js';
import * as norte from './build.js';

const modules = {
  ground, buildings, props,
  plugins: { heritage: heritage.build, landscape: landscape.build, life: life.build, ocean: ocean.build,
    decor: decor.build, 'landmarks-norte': norte.build },
  adjustLakeTerrain: ocean.adjustLakeTerrain,
  styleRuralBuildings: landscape.styleRuralBuildings,
};
const settings = { quality: 'high' }, uniforms = { uNight: { value: 0 }, uWetness: { value: 0 } };
const ctx = { THREE: adapter, settings, uniforms };
const sum = ({ user, system }) => (user + system) / 1000;

async function build(tile, request, site, id, candidate) {
  const buildingIds = new Set(Object.values(site.parts).filter(p => p.type === 'b').map(p => p.id));
  const wallIds = Object.values(site.parts).filter(p => p.type === 'l').map(p => p.id);
  const before = !candidate;
  const configured = before ? modules : {
    ...modules,
    plugins: { ...modules.plugins, heritage: (tile, opts) => heritage.build(tile, { ...opts, landmarkWallIds: wallIds }) },
  };
  if (candidate) tile.buildings = tile.buildings.map(b => buildingIds.has(b.id)
    ? { ...b, flags: b.flags | BF.LANDMARK, landmark: id } : b);
  const time = performance.now(), thread = process.threadCpuUsage();
  await buildTilePayload(request, tile, configured);
  const worker = sum(process.threadCpuUsage(thread));
  let root;
  const mount = process.threadCpuUsage();
  if (candidate) root = createLandmark(id, { ...ctx, groundZ: site.groundM });
  else if (id === 'livraria-lello') root = legacyBookshop();
  if (root) {
    const node = new adapter.Group();
    const [e, n] = project(0, site.lon, site.lat);
    root.position.set(e - tile.originX, site.groundM, tile.originY - n);
    root.rotation.y -= site.rotationDeg * Math.PI / 180;
    root.traverse(child => {
      if (!child.isMesh) return;
      child.userData.meshKey = 'landmark';
      child.castShadow = child.receiveShadow = true;
    });
    node.add(root);
    node.updateMatrixWorld(true);
  }
  const mountCpu = sum(process.threadCpuUsage(mount));
  const wall = performance.now() - time;
  if (root) disposeLandmark(root);
  return { worker, mount: mountCpu, cpu: worker + mountCpu, wall };
}

const results = {};
for (const [id, site] of Object.entries(W236_PLANS)) {
  const [x, y] = tileOf(0, ...project(0, site.lon, site.lat));
  const key = `0/0/${x}/${y}`;
  const bytes = gunzipSync(readFileSync(`data/tiles-v10/${key}.bin.gz`));
  const request = { zone: 0, level: 0, x, y, key, time: 14, quality: 'high' };
  const samples = [[], []];
  for (let pair = -5; pair < 22; pair++) {
    const first = Math.abs(pair % 2);
    for (const candidate of [first, 1 - first]) {
      const sample = await build(decodeTile(bytes), request, site, id, candidate);
      if (pair >= 0) samples[candidate].push(sample);
    }
  }
  const summary = samples.map(rows => Object.fromEntries(['worker', 'mount', 'cpu', 'wall'].map(key =>
    [key, [0.5, 0.95].map(p => +percentile(rows.map(s => s[key]), p).toFixed(3))])));
  const means = samples.map(rows => Object.fromEntries(['worker', 'mount', 'cpu'].map(key =>
    [key, +(rows.reduce((sum, row) => sum + row[key], 0) / rows.length).toFixed(3)])));
  results[id] = { key, pairs: samples[0].length, baseline: summary[0], candidate: summary[1],
    meanCpuMs: { baseline: means[0], candidate: means[1] },
    meanCpuRatio: +(means[1].cpu / means[0].cpu).toFixed(3) };
  console.log(id, JSON.stringify(results[id]));
}
writeFileSync(new URL('./evidence/w236/timing.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
