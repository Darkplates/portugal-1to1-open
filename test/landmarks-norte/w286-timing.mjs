import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import * as props from '../../client/props/build.js';
import { build } from '../../client/landmarks/norte/build.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import plugin from '../../client/landmarks/norte/plugin.js';
import { W286_PLANS } from '../../client/landmarks/norte/w286-plans.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { project, tileOf } from '../../shared/geo.js';
import { BF } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { adapter } from '../landmarks/elevations.mjs';
import { percentile } from '../shared/paired-timing.mjs';

class Attribute {
  constructor(array, itemSize, normalized = false) { Object.assign(this, { array, itemSize, normalized }); }
}

function liveMesh({ key, positions, indices }) {
  const position = new Attribute(positions, 3);
  return {
    userData: { meshKey: key },
    geometry: {
      getAttribute: name => name === 'position' ? position : undefined,
      index: new Attribute(indices, 1),
      setIndex(value) { this.index = value; },
    },
  };
}

const claims = new Map(Object.entries(W286_PLANS).flatMap(([id, site]) => site.buildingIds.map(osmId => [osmId, id])));
const modules = { buildings, ground, props };
const settings = { quality: 'high' };
const THREE = { ...adapter, BufferAttribute: Attribute };
const landmarkIds = LANDMARKS.map(row => row.id);
const baselineIds = landmarkIds.filter(id => !W286_PLANS[id]);
const round = value => +value.toFixed(3);
const profile = process.argv.includes('--profile');
const cpuMs = ({ user, system }) => (user + system) / 1000;

async function trial(bytes, request, mounts, replacement) {
  const start = process.threadCpuUsage(), clock = performance.now();
  const stages = {};
  let mark = clock;
  const record = phase => {
    if (!profile || !replacement) return;
    const now = performance.now();
    stages[phase] = now - mark;
    mark = now;
  };
  const tile = decodeTile(bytes);
  record('decode');
  if (replacement) for (const row of tile.buildings) {
    const id = claims.get(row.id);
    if (id) {
      row.flags |= BF.LANDMARK;
      row.landmark = id;
    }
  }
  record('claimReplay');
  const payload = await buildTilePayload({ ...request, landmarkIds: replacement ? landmarkIds : baselineIds }, tile,
    replacement ? { ...modules, plugins: { 'landmarks-norte': build } } : modules);
  record('tilePayload');
  const children = payload.meshes.map(liveMesh);
  const origin = { e: tile.originX, n: tile.originY };
  const mounted = [];
  const group = new THREE.Group();
  record('prepareMount');
  if (replacement) for (const [id, site, e, n] of mounts) {
    const camera = new THREE.Object3D(), x = e - origin.e, z = origin.n - n;
    // Measure the initial near tier, including the bridge when approached from its deck.
    camera.position.set(x, site.groundM + 1.7, z);
    const root = createLandmark(id, { THREE, settings, origin, camera, e, n, groundZ: site.groundM });
    record('landmarkFactoryNear');
    root.position.set(x, site.groundM, z);
    root.rotation.y = -site.rotationDeg * Math.PI / 180;
    group.add(root);
    mounted.push(root);
  }
  group.updateMatrixWorld(true);
  record('mountTransforms');
  plugin.init({ THREE, services: {} });
  record('pluginInit');
  let elapsed, wall;
  try {
    plugin.onTileAdded(request.key, { children: [...children, ...mounted] }, payload);
    record('liveIndexAndDeckHook');
    elapsed = process.threadCpuUsage(start);
    wall = performance.now() - clock;
  } finally {
    plugin.dispose();
    mounted.forEach(disposeLandmark);
  }
  return { cpu: cpuMs(elapsed), wall, stages };
}

function profileTiers([id, site]) {
  const iterations = 256;
  return [0, 1, 2].map(tier => {
    let cpu = 0, wall = 0;
    for (let i = -16; i < iterations; i++) {
      const start = process.threadCpuUsage(), clock = performance.now();
      const root = createLandmark(id, { THREE, settings, groundZ: site.groundM }, tier);
      if (i >= 0) {
        wall += performance.now() - clock;
        cpu += cpuMs(process.threadCpuUsage(start));
      }
      disposeLandmark(root);
    }
    return { tier, iterations, wallMean: round(wall / iterations), cpuMean: round(cpu / iterations) };
  });
}

const requestedPairs = process.argv.find(arg => arg.startsWith('--pairs='));
const requestedTile = process.argv.find(arg => arg.startsWith('--tile='))?.slice(7);
const pairs = requestedPairs ? Number(requestedPairs.split('=')[1]) : profile ? 64 : 24;
if (!Number.isSafeInteger(pairs) || pairs < 2) throw new RangeError('Expected at least two timing pairs');
const mounts = Object.entries(W286_PLANS).map(([id, site]) => [id, site, ...project(0, site.lon, site.lat)]);
const keys = new Map(mounts.map(row => [tileOf(0, row[2], row[3]).join('/'), [row]]));
for (const key of ['-40/409', '-8/280', '-7/280']) if (!keys.has(key)) keys.set(key, []);
for (const [xy, rows] of keys) {
  if (requestedTile ? xy !== requestedTile : profile && !['-41/409', '-7/281'].includes(xy)) continue;
  const [x, y] = xy.split('/').map(Number), key = `0/0/${xy}`;
  const bytes = gunzipSync(readFileSync(`data/tiles-v10/${key}.bin.gz`));
  const request = { zone: 0, level: 0, x, y, key, time: 15, quality: 'high' };
  const results = [[], []];
  for (let pair = -8; pair < pairs; pair++) {
    const first = Math.abs(pair % 2);
    for (const i of [first, 1 - first]) {
      const sample = await trial(bytes, request, rows, Boolean(i));
      if (pair >= 0) results[i].push(sample);
    }
  }
  const [before, after] = results.map(samples => ({
    cpuMean: round(samples.reduce((sum, row) => sum + row.cpu, 0) / samples.length),
    wallP50: round(percentile(samples.map(row => row.wall), .50)),
    wallP95: round(percentile(samples.map(row => row.wall), .95)),
  }));
  console.log(JSON.stringify({ key, mounts: rows.map(row => row[0]), pairs, before, after,
    cpuRatio: round(after.cpuMean / before.cpuMean), cpuDelta: round(after.cpuMean - before.cpuMean) }));
  if (profile) {
    const samples = results[1];
    const stages = Object.fromEntries(Object.keys(samples[0].stages).map(phase =>
      [phase, round(samples.reduce((sum, row) => sum + row.stages[phase], 0) / samples.length)]));
    console.log(JSON.stringify({ key, candidateWallMs: stages, factoryMs: profileTiers(rows[0]) }));
  }
}
