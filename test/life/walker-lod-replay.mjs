import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { plazaCrowdViews, plazaReplayInput } from '../../client/life/measure-plaza-crowds.mjs';
import { replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { LifeModels } from '../../client/life/models.js';
import { WalkerLod } from '../../client/life/walker-lod.js';
import { percentile, withArchivedRevision } from '../shared/paired-timing.mjs';
import { THREE } from './three.mjs';

const view = name => plazaCrowdViews.find(pose => pose.name === name);
const augusta = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave25-W155.json', import.meta.url)))
  .find(pose => pose.name === 'lisboa-augusta-arco');

export const walkerViews = [
  { ...view('comercio-arch'), name: 'comercio-eye' },
  { ...view('comercio'), name: 'comercio-centre', lon: -9.1365 },
  { ...view('rossio-crowd-close'), lat: 38.7140, lon: -9.1395 },
  view('aliados-arch'), view('aliados-arch-17'), augusta,
].map(pose => ({ ...pose, weather: 'clear_nortada' }));

export function walkerReplayInput(view, preset) {
  return plazaReplayInput(view, 'data/tiles-v10', { radius: 760, preset, includeSeats: true, includeDecor: true });
}

function frameSubmission(life, sample) {
  sample(0);
  const keys = new Set(), passes = { main: {}, shadow: {} };
  const name = /^[^ ]+ (walkerNear|walkerMid|walkerFar|walkerShadow)$/;
  for (const [population, group] of [['life', life.models.group],
    ['shopping', life.ctx.scene.children.find(child => child.name === 'Shopping street pedestrians')]]) {
    for (const mesh of group?.children ?? []) {
      const lod = name.exec(mesh.name)?.[1];
      if (!lod || !mesh.visible) continue;
      const geom = mesh.geometry;
      const record = (pass, triangles) => {
        const key = `${population}/${lod}`;
        passes[pass][key] = { instances: mesh.count, draws: 1, triangles: mesh.count * triangles };
      };
      const mainTriangles = mesh.count ? geom.drawRange.count / 3 : 0;
      if (mainTriangles) record('main', mainTriangles);
      if (mesh.castShadow) {
        mesh.onBeforeShadow?.();
        record('shadow', geom.drawRange.count / 3);
        mesh.onAfterShadow?.();
      }
      if (!mainTriangles) continue;
      const { lifeSkin, lifeLook, lifeWalk, lifeFeet, lifeRain } = geom.attributes;
      for (let i = 0; i < mesh.count; i++) {
        const signature = [population, ...mesh.positions[i], ...lifeWalk.array.subarray(i * 3, i * 3 + 2)];
        for (const attr of [mesh.instanceColor, lifeSkin, lifeLook, lifeFeet, lifeRain]) {
          signature.push(...attr.array.subarray(i * attr.itemSize, (i + 1) * attr.itemSize));
        }
        keys.add(JSON.stringify(signature));
      }
    }
  }
  const instances = keys.size;
  const digest = createHash('sha256').update([...keys].sort().join('\n')).digest('hex');
  const total = (pass, field) => Object.values(passes[pass]).reduce((sum, batch) => sum + batch[field], 0);
  return { ...passes, digest, instances, mainDraws: total('main', 'draws'),
    shadowDrawsPerCascade: total('shadow', 'draws'), mainTriangles: total('main', 'triangles'),
    shadowTrianglesPerCascade: total('shadow', 'triangles'),
    near: (passes.main['life/walkerNear']?.instances ?? 0) + (passes.main['shopping/walkerNear']?.instances ?? 0) };
}

export async function walkerReplay(view, input, preset, base, audit) {
  const inspect = audit ? (life, sample) => frameSubmission(life, () => audit(input, life, sample)) : frameSubmission;
  const result = await replayCrowdWeather(view, input, { base, preset, settleSeconds: 40, inspect });
  try {
    return { ...result.snapshot, triangles: result.snapshot.mainTriangles + 3 * result.snapshot.shadowTrianglesPerCascade };
  } finally { result.dispose(); }
}

async function timePolicy(base) {
  const origin = { local: (e, n, h) => [e, h, -n] };
  const player = { e: 0, n: 0, h: .9 };
  const camera = { projectionMatrix: { slopeY: .66 } };
  const poses = Array.from({ length: 300 }, (_, i) => ({
    e: (i % 20 - 10) * .75, n: 3 + Math.floor(i / 20) * 2.4, h: 0,
  }));
  const { LifeModels: Previous } = await import(new URL('client/life/models.js', base));
  const models = [Previous, LifeModels].map(Model => new Model({ THREE, player, origin, camera,
    scene: new THREE.Group(), settings: { quality: 'high' } }, { budgetWalkers: true }));
  const policy = new WalkerLod();
  const costs = { near: 2898, mid: 801, far: 190, shadow: 761 };
  const run = [
    ...models.map(model => frame => {
      model.begin();
      for (let i = 0; i < poses.length; i++) model.putWalker(poses[i], .3, i, frame * .11 + i, 1.4);
      model.end();
    }),
    () => {
      policy.begin(player, camera, 'high', true);
      for (let i = 0; i < poses.length; i++) {
        const pose = poses[i];
        policy.add(pose, (pose.e - player.e) ** 2 + pose.n ** 2, .3, i, 1, 1.4);
      }
      policy.select(costs);
    },
  ];
  const wall = run.map(() => []), cpu = run.map(() => []);
  function batch(i, startFrame, count, record) {
    const thread = process.threadCpuUsage();
    for (let frame = startFrame; frame < startFrame + count; frame++) {
      player.e = Math.sin(frame / 70) * 2;
      const start = performance.now();
      run[i](frame);
      const elapsed = performance.now() - start;
      if (record) wall[i].push(elapsed);
    }
    const usage = process.threadCpuUsage(thread);
    if (record) cpu[i].push((usage.user + usage.system) / (1000 * count));
  }
  try {
    for (let i = 0; i < run.length; i++) batch(i, -1200, 1200, false);
    for (let pair = 0; pair < 24; pair++) {
      for (const i of [pair % 2, 1 - pair % 2, 2]) batch(i, pair * 100, 100, true);
    }
    const describe = arr => arr.map(samples => [.5, .95].map(p => +percentile(samples, p).toFixed(4)));
    console.log(JSON.stringify({ cases: ['baseline', 'candidate', 'policy only'],
      wallP50P95: describe(wall), cpuBatchP50P95: describe(cpu) }));
  } finally { for (const model of models) model.dispose(); }
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) {
  const revision = process.argv.find(arg => arg.startsWith('--baseline='))?.slice(11);
  const selected = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
  async function measure(base) {
    for (const view of walkerViews) {
      if (selected.length && !selected.includes(view.name)) continue;
      for (const preset of ['high', 'medium']) {
        const input = await walkerReplayInput(view, preset);
        const before = base && await walkerReplay(view, input, preset, base);
        const after = await walkerReplay(view, input, preset);
        console.log(JSON.stringify({ camera: view.name, preset, before, after }));
      }
    }
  }
  if (process.argv.includes('--cpu')) {
    await withArchivedRevision(revision ?? '597e2b6', 'pt-crowd-lod-cpu-', timePolicy);
  } else if (revision) await withArchivedRevision(revision, 'pt-crowd-lod-', measure);
  else await measure();
}
