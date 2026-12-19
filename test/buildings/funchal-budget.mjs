import assert from 'node:assert/strict';
import { cpus } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { buildBuildings } from '../../client/buildings/build.js';
import { measurePairedRound, percentile, total, withArchivedRevision } from '../shared/paired-timing.mjs';
import { survey, townWindow } from './town-centre-audit.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const shot = survey.find(row => row.name === 'funchal-se-air');
const { tiles, neighbours } = townWindow(shot);
const tile = tiles.find(tile => tile.x === -20 && tile.y === -44);
if (!tile) {
  console.log('SKIP: Funchal Sé v10 L0 owner tile unavailable');
  process.exit(0);
}
const baseline = process.argv[2] ?? '6f4aea3';
const options = { detail: 1, quality: 'high', infillPlan: [], neighbours };
const coreOption = process.argv.find(arg => arg.startsWith('--cores='));
const cores = coreOption?.slice('--cores='.length).split(',').map(Number);
if (cores) assert.ok(cores.every(id => Number.isInteger(id) && cpus()[id]), 'invalid logical CPU indices');

function hostTime(indices) {
  let busy = 0, idle = 0;
  const all = cpus();
  for (const { times } of indices ? indices.map(index => all[index]) : all) {
    busy += times.user + times.nice + times.sys + times.irq;
    idle += times.idle;
  }
  return { busy, idle };
}

function busyFraction(start, end, workerMs = 0) {
  const busy = end.busy - start.busy, idle = end.idle - start.idle;
  return Math.max(0, busy - workerMs) / (busy + idle);
}

const rounded = value => +value.toFixed(3);
function summarize({ wall, cpu }) {
  return {
    wallMedian: rounded(percentile(wall, .50)),
    wallP95: rounded(percentile(wall, .95)),
    threadMean: rounded(total(cpu) / cpu.length),
    threadBatchP95: rounded(percentile(cpu, .95)),
  };
}

await withArchivedRevision(baseline, 'w261-funchal-', async url => {
  const { buildBuildings: reference } = await import(new URL('client/buildings/build.js', url));
  const variants = [reference, buildBuildings].map(build => ({ freshTile: () => tile, run: tile => build(tile, options) }));
  for (let i = 0; i < 24; i++) for (const variant of variants) variant.run(tile);
  const beforeIdle = hostTime();
  const coreBeforeIdle = cores && hostTime(cores);
  await delay(1200);
  const beforeRun = hostTime(), started = process.cpuUsage();
  const coreBeforeRun = cores && hostTime(cores);
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  await measurePairedRound(variants, samples, { batchSize: 4, pairCount: 32 });
  const ended = hostTime(), usage = process.cpuUsage(started);
  const coreEnded = cores && hostTime(cores);
  const [before, after] = samples.map(summarize);
  const wallRatio = percentile(samples[1].wall, .50) / percentile(samples[0].wall, .50);
  const cpuRatio = total(samples[1].cpu) / total(samples[0].cpu);
  const externalLoad = busyFraction(beforeRun, ended, (usage.user + usage.system) / 1000);
  console.log(JSON.stringify({ baseline, tile: '1/0/-20/-44', buildsPerVariant: samples[0].wall.length,
    desktopBusyBefore: rounded(busyFraction(beforeIdle, beforeRun)),
    desktopBusyExcludingProcess: rounded(externalLoad),
    ...(cores && { cores, coreBusyBefore: rounded(busyFraction(coreBeforeIdle, coreBeforeRun)),
      coreBusyExcludingProcess: rounded(busyFraction(coreBeforeRun, coreEnded, (usage.user + usage.system) / 1000)) }),
    before, after, wallRatio: rounded(wallRatio), cpuRatio: rounded(cpuRatio) }));
  if (process.argv.includes('--assert-budget')) {
    assert.ok(wallRatio <= 1.10, `Funchal median build ratio ${wallRatio.toFixed(3)} exceeds 1.10`);
  }
});
