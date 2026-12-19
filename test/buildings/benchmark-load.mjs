import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const benchmark = fileURLToPath(new URL('./benchmark.mjs', import.meta.url));

function cpuTimes() {
  let total = 0, idle = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { total, idle };
}

function runBenchmark(workers, slowdown, repeat) {
  const before = cpuTimes();
  const result = spawnSync(process.execPath, [benchmark], {
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, PORTUGAL_BUILDINGS_SLOWDOWN: String(slowdown) },
  });
  const after = cpuTimes();
  if (result.error) throw result.error;
  const busy = 100 * (1 - (after.idle - before.idle) / (after.total - before.total));
  const label = `workers=${workers}, slowdown=${slowdown}%, run=${repeat}, host CPU=${busy.toFixed(1)}%`;
  let report;
  try {
    report = JSON.parse(result.stdout);
  } catch (error) {
    throw new Error(`${label}: no benchmark report (exit ${result.status})\n${result.stderr}`, { cause: error });
  }
  const { failures, timing } = report;
  const expectedFailures = slowdown ? ['timing'] : [];
  const valid = result.status === (slowdown ? 1 : 0) && failures.join(',') === expectedFailures.join(',') &&
    timing.requestedSlowdownPercent === slowdown && Math.abs(timing.addedWallPercent - slowdown) < 0.5;
  console.log(`${label}, exit=${result.status}, matched=${valid} ${JSON.stringify(report)}`);
  if (result.stderr) console.error(result.stderr);
  return valid;
}

async function main(loads) {
  let valid = true;
  for (const count of loads) {
    const workers = Array.from({ length: count }, () => new Worker(
      'const { parentPort } = require("node:worker_threads"); parentPort.postMessage("ready"); while (true) {}',
      { eval: true },
    ));
    try {
      await Promise.all(workers.map(worker => once(worker, 'message')));
      for (let repeat = 1; repeat <= 5; repeat++) valid = runBenchmark(count, 0, repeat) && valid;
      for (const slowdown of [10, 20]) valid = runBenchmark(count, slowdown, 1) && valid;
    } finally {
      await Promise.all(workers.map(worker => worker.terminate()));
    }
  }
  assert.ok(valid, 'The benchmark must pass at normal speed and reject both slowdown injections for timing');
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) {
  const loads = process.argv.length > 2 ? process.argv.slice(2).map(Number) : [0, 2, 4];
  assert.ok(loads.every(count => [0, 2, 4].includes(count)), 'Use 0, 2 or 4 busy threads');
  await main(loads);
}
