import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import * as props from '../../client/props/build.js';
import * as candidate from '../../client/landmarks/norte/index.js';
import { W264_PLANS } from '../../client/landmarks/norte/w264-plans.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { BF } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { adapter } from '../landmarks/elevations.mjs';
import { percentile } from '../shared/paired-timing.mjs';
import { baselineNorte } from './w249-evidence.mjs';
import { baselineCommit } from './w264-evidence.mjs';

const baseline = await baselineNorte(baselineCommit);
const modules = { buildings, ground, props };
const settings = { quality: 'high' };
const landmarkIds = Object.keys(W264_PLANS);
const claims = new Map(candidate.LANDMARKS.filter(({ id }) => landmarkIds.includes(id))
  .flatMap(({ id, buildingIds }) => buildingIds.map(osmId => [osmId, id])));
const nearby = catalogue => catalogue.LANDMARKS.filter(({ id }) => landmarkIds.includes(id)).map(record => {
  const [e, n] = project(0, record.lon, record.lat);
  return { ...record, e, n, key: tileOf(0, e, n).join('/') };
});

async function build(bytes, request, mounts, replacement) {
  const tile = decodeTile(bytes);
  if (replacement) for (const building of tile.buildings) {
    const claim = claims.get(building.id);
    if (!claim) continue;
    building.flags |= BF.LANDMARK;
    building.landmark = claim;
  }
  const source = replacement ? candidate : baseline;
  const start = process.threadCpuUsage(), clock = performance.now();
  await buildTilePayload({ ...request, landmarkIds: source.LANDMARKS.map(row => row.id) }, tile, modules);
  const origin = { e: tile.originX, n: tile.originY };
  const camera = new adapter.Object3D();
  const node = new adapter.Group();
  for (const { id, e, n, rotationDeg } of mounts) {
    const x = e - origin.e, y = n - origin.n;
    const groundZ = sampleTerrain(tile.terrain, tile.size, x, y);
    camera.position.set(x, groundZ + 1.7, -y);
    const model = source.createLandmark(id, { THREE: adapter, settings, origin, camera, e, n, groundZ });
    model.position.set(x, groundZ, -y);
    model.rotation.y = -rotationDeg * Math.PI / 180;
    model.traverse(child => {
      if (!child.isMesh) return;
      child.userData.meshKey = 'landmark';
      child.castShadow = child.receiveShadow = true;
    });
    node.add(model);
  }
  node.updateMatrixWorld(true);
  const elapsed = process.threadCpuUsage(start);
  const wall = performance.now() - clock;
  for (const model of node.children) source.disposeLandmark(model);
  return { cpu: (elapsed.user + elapsed.system) / 1000, wall };
}

const mounts = [nearby(baseline), nearby(candidate)];
const pairs = 20;
const round = value => +value.toFixed(3);
for (const key of new Set(mounts.flat().map(record => record.key))) {
  const [x, y] = key.split('/').map(Number);
  const path = `0/0/${key}`;
  const bytes = gunzipSync(readFileSync(`data/tiles-v10/${path}.bin.gz`));
  const request = { zone: 0, level: 0, x, y, key: path, quality: 'high', time: 15 };
  const sites = mounts.map(rows => rows.filter(row => row.key === key));
  const samples = [[], []];
  for (let pair = -5; pair < pairs; pair++) {
    const first = Math.abs(pair % 2);
    for (const phase of [first, 1 - first]) {
      const sample = await build(bytes, request, sites[phase], phase === 1);
      if (pair >= 0) samples[phase].push(sample);
    }
  }
  const [before, after] = samples.map(rows => ({
    cpuMean: round(rows.reduce((sum, row) => sum + row.cpu, 0) / rows.length),
    wallP50: round(percentile(rows.map(row => row.wall), .50)),
    wallP95: round(percentile(rows.map(row => row.wall), .95)),
  }));
  console.log(JSON.stringify({
    path, sites: sites[1].map(row => row.id), before, after, cpuRatio: round(after.cpuMean / before.cpuMean),
  }));
}
