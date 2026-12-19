import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { BF } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import * as decor from '../../client/decor/build.js';
import * as heritage from '../../client/heritage/build.js';
import * as landscape from '../../client/landscape/build.js';
import * as life from '../../client/life/build.js';
import * as ocean from '../../client/ocean/build.js';
import * as nortePlugin from '../../client/landmarks/norte/build.js';
import * as candidate from '../../client/landmarks/norte/index.js';
import { W249_PLANS } from '../../client/landmarks/norte/w249-plans.js';
import { adapter } from '../landmarks/elevations.mjs';
import { percentile } from '../shared/paired-timing.mjs';
import { baselineCommit, baselineNorte, output } from './w249-evidence.mjs';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';

const modules = {
  ground, buildings, props,
  plugins: { heritage: heritage.build, landscape: landscape.build, life: life.build, ocean: ocean.build,
    decor: decor.build, 'landmarks-norte': nortePlugin.build },
  adjustLakeTerrain: ocean.adjustLakeTerrain, styleRuralBuildings: landscape.styleRuralBuildings,
};
const settings = { quality: 'high' }, uniforms = { uNight: { value: 0 }, uWetness: { value: 0 } };
const sum = ({ user, system }) => (user + system) / 1000;
const context = { THREE: adapter, settings, uniforms };
const pairs = 40;
const baseline = await baselineNorte();
const { ground: elevation } = tileReader();

async function build(bytes, request, layout, id, mounting, useCandidate) {
  const tile = decodeTile(bytes);
  const source = useCandidate ? candidate : baseline;
  const record = source.LANDMARKS.find(row => row.id === id);
  if (useCandidate && layout) {
    const claims = new Set(record.buildingIds);
    tile.buildings = tile.buildings.map(b => claims.has(b.id) ? { ...b, flags: b.flags | BF.LANDMARK, landmark: id } : b);
  }
  const active = record ? [id] : [];
  const started = performance.now(), thread = process.threadCpuUsage();
  await buildTilePayload({ ...request, landmarkIds: active }, tile, modules);
  const worker = sum(process.threadCpuUsage(thread));
  const mountStart = process.threadCpuUsage();
  let root;
  if (mounting && record) {
    const [e, n] = project(0, record.lon, record.lat);
    const groundZ = elevation(e, n);
    const camera = new adapter.Object3D();
    camera.position.set(0, groundZ, 0);
    root = source.createLandmark(id, { ...context, e, n, groundZ, origin: { e, n }, camera });
    const node = new adapter.Group();
    root.position.set(e - tile.originX, groundZ, tile.originY - n);
    root.rotation.y -= record.rotationDeg * Math.PI / 180;
    root.traverse(child => {
      if (!child.isMesh) return;
      child.userData.meshKey = 'landmark';
      child.castShadow = child.receiveShadow = true;
    });
    node.add(root);
    node.updateMatrixWorld(true);
  }
  const mount = sum(process.threadCpuUsage(mountStart));
  const wall = performance.now() - started;
  if (root) source.disposeLandmark(root);
  return { worker, mount, cpu: worker + mount, wall };
}

const results = { baselineCommit, results: {} };
for (const id of [...Object.keys(W249_PLANS), 'ponte-de-lima']) {
  const layout = W249_PLANS[id];
  const location = candidate.LANDMARKS.find(row => row.id === id);
  const mountTile = tileOf(0, ...project(0, location.lon, location.lat)).join('/');
  const tiles = new Set([mountTile]);
  // Several Via Sacra footprints are owned by the tile south of the church.
  if (layout) for (const part of Object.values(layout.parts).filter(p => p.type === 'b')) {
    const angle = layout.rotationDeg * Math.PI / 180;
    const [oe, on] = project(0, layout.lon, layout.lat);
    const worldRing = part.rings[0].map(([x, z]) =>
      [oe + Math.cos(angle) * x - Math.sin(angle) * z, on - Math.sin(angle) * x - Math.cos(angle) * z]);
    const bboxCentre = [0, 1].map(axis => {
      const points = worldRing.map(p => p[axis]);
      return (Math.min(...points) + Math.max(...points)) / 2;
    });
    tiles.add(tileOf(0, ...bboxCentre).join('/'));
  }
  results.results[id] = [];
  for (const tileKey of tiles) {
    const [x, y] = tileKey.split('/').map(Number);
    const key = '0/0/' + tileKey;
    const bytes = gunzipSync(readFileSync('data/tiles-v10/' + key + '.bin.gz'));
    const request = { zone: 0, level: 0, x, y, key, time: 14, quality: 'high' };
    const samples = [[], []];
    for (let pair = -8; pair < pairs; pair++) {
      const first = Math.abs(pair % 2);
      for (const candidate of [first, 1 - first]) {
        const row = await build(bytes, request, layout, id, mountTile === tileKey, candidate);
        if (pair >= 0) samples[candidate].push(row);
      }
    }
    const round = x => +x.toFixed(3);
    const means = samples.map(rows => Object.fromEntries(['worker', 'mount', 'cpu'].map(key =>
      [key, round(rows.reduce((sum, row) => sum + row[key], 0) / rows.length)])));
    const wall = samples.map(rows => [.5, .95].map(p => round(percentile(rows.map(row => row.wall), p))));
    const row = { key, pairs, meanCpuMs: { baseline: means[0], candidate: means[1] },
      wallP50P95: { baseline: wall[0], candidate: wall[1] }, ratio: round(means[1].cpu / means[0].cpu) };
    results.results[id].push(row);
    console.log(id, JSON.stringify(row));
  }
}
writeFileSync(new URL('timing.json', output), JSON.stringify(results, null, 2) + '\n');
