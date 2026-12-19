import { execFileSync } from 'node:child_process';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { build as buildIsland } from '../../client/landmarks/ilhas/build.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { project } from '../../shared/geo.js';
import { THREE } from './three-fixture.mjs';

const root = new URL('../../', import.meta.url);
const islandPath = 'client/landmarks/ilhas/';
const baseline = 'e1d00f5';

export async function baselineIslands() {
  const moduleUrl = (file, overrides = {}) => {
    const url = new URL(islandPath + file, root);
    const old = execFileSync('git', ['show', `${baseline}:${islandPath}${file}`], { encoding: 'utf8' });
    const code = old.replace(/from '(\.{1,2}\/[^']+)'/g, (_, ref) =>
      'from ' + JSON.stringify(overrides[ref] ?? new URL(ref, url).href));
    return 'data:text/javascript,' + encodeURIComponent(code);
  };
  const before = await import(moduleUrl('index.js', {
    './registry.js': moduleUrl('registry.js'),
    './furnas-geometry.js': moduleUrl('furnas-geometry.js'),
  }));
  return { ...before, buildIsland: (await import(moduleUrl('build.js'))).build };
}

const ids = [
  'caldeiras-das-furnas', 'caldeiras-da-lagoa-das-furnas', 'piscinas-naturais-dos-biscoitos',
  'baia-de-machico', 'capela-dos-milagres-machico', 'forte-de-nossa-senhora-do-amparo',
  'monte-palace', 'fabrica-de-cha-gorreana',
];
function median(values) {
  const sample = values.slice().sort((a, b) => a - b);
  return (sample[Math.floor((sample.length - 1) / 2)] + sample[Math.floor(sample.length / 2)]) / 2;
}

async function timeBatch(variant, tile, request, mounts, count) {
  const modules = { ground, buildings, plugins: { 'landmarks-ilhas': variant.buildIsland } };
  const cpu = process.threadCpuUsage(), wall = performance.now();
  for (let i = 0; i < count; i++) {
    const payload = await buildTilePayload(request, tile, modules);
    const group = new THREE.Group(), resources = new Set();
    for (const { id, e, n, groundZ, rotationDeg } of mounts) {
      const landmark = variant.createLandmark(id, { THREE, e, n, groundZ, world: {}, settings: { quality: 'high' } });
      landmark.position.set(e - tile.originX, groundZ, tile.originY - n);
      landmark.rotation.y = -rotationDeg * Math.PI / 180;
      landmark.traverse(mesh => {
        if (mesh.geometry) resources.add(mesh.geometry);
        if (mesh.material) resources.add(mesh.material);
      });
      group.add(landmark);
    }
    group.updateMatrixWorld(true);
    for (const object of group.children) disposeLandmark(object);
    if (!payload.meshes.length) throw new Error('Empty benchmark tile: ' + request.key);
  }
  const elapsed = process.threadCpuUsage(cpu);
  return [(performance.now() - wall) / count, (elapsed.user + elapsed.system) / (count * 1_000)];
}

async function measure() {
  // Idle detail is deliberately outside the first worker build + mount
  // interval. The real browser supplies requestIdleCallback.
  globalThis.requestIdleCallback = () => { throw new Error('Unexpected idle work during mount'); };
  const before = await baselineIslands();
  const after = { createLandmark, LANDMARKS, buildIsland };
  const tileAt = tileReader(), affected = new Map();
  const filter = process.argv[2];
  for (const id of ids.filter(id => !filter || id === filter)) {
    const entry = LANDMARKS.find(row => row.id === id);
    const tile = await tileAt(entry.zone, ...project(entry.zone, entry.lon, entry.lat));
    const key = `${tile.zone}/0/${tile.x}/${tile.y}`;
    if (!affected.has(key)) affected.set(key, { tile, ids: [] });
    affected.get(key).ids.push(id);
  }
  for (const [key, { tile, ids }] of affected) {
    const request = { key, zone: tile.zone, level: 0, x: tile.x, y: tile.y, quality: 'high' };
    const toMount = variant => variant.LANDMARKS.filter(row => ids.includes(row.id)).map(row => {
      const [e, n] = project(row.zone, row.lon, row.lat);
      return { id: row.id, e, n, groundZ: row.heightRef === 'sea' ? 0 : row.groundM, rotationDeg: row.rotationDeg };
    });
    const sides = [before, after], mounts = sides.map(toMount);
    const run = (side, count = 12) => timeBatch(sides[side], tile, request, mounts[side], count);
    await run(0, 5);
    await run(1, 5);
    const pairs = [];
    for (let pair = 0; pair < 10; pair++) {
      const first = pair % 2, second = 1 - first;
      const times = [];
      times[first] = await run(first);
      times[second] = await run(second);
      pairs.push(times);
    }
    const timing = Object.fromEntries(['wall', 'threadCpu'].map((metric, i) => [metric, {
      beforeMs: median(pairs.map(pair => pair[0][i])),
      afterMs: median(pairs.map(pair => pair[1][i])),
      pairedRatio: median(pairs.map(pair => pair[1][i] / pair[0][i])),
    }]));
    console.log(JSON.stringify({ key, ids, ...timing }));
  }
}

if (process.argv[1]?.endsWith('w248-timing.mjs')) await measure();
