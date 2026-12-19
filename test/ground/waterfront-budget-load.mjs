import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const testFile = fileURLToPath(new URL('./waterfront.test.js', import.meta.url));

function cpuTimes() {
  let total = 0, idle = 0;
  for (const { times } of cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { total, idle };
}

function runBudget(workers, slowdown, run) {
  const before = cpuTimes();
  const result = spawnSync(process.execPath, [
    '--test', '--test-reporter=spec', '--test-name-pattern=30 ms L0 budget', testFile,
  ], {
    encoding: 'utf8', windowsHide: true,
    env: { ...process.env, PORTUGAL_WATERFRONT_SLOWDOWN: String(slowdown) },
  });
  const after = cpuTimes();
  if (result.error) throw result.error;
  const busy = 100 * (1 - (after.idle - before.idle) / (after.total - before.total));
  // An unrelated test error or a missing fixture cannot validate an injection.
  const controls = result.stdout.split(/\r?\n/).filter(line => /paired wall p50 ratio \d+\.\d+, CPU ratio \d+\.\d+/.test(line));
  const failures = [...result.stdout.matchAll(/AssertionError \[ERR_ASSERTION\]: .*paired wall p50 ratio .* exceeds /g)].length;
  const testFailures = Number(result.stdout.match(/^ℹ fail (\d+)$/m)?.[1]);
  const expected = slowdown ? failures > 0 && testFailures === failures + 1 : failures === 0 && testFailures === 0;
  const valid = controls.length === 5 && expected && result.status === (slowdown ? 1 : 0);
  console.log(`workers=${workers}, slowdown=${slowdown}%, run=${run}, host CPU=${busy.toFixed(1)}%, ` +
    `exit=${result.status}, ratio failures=${failures}/${controls.length}`);
  console.log(valid ? controls.join('\n') : result.stdout);
  if (result.stderr) console.error(result.stderr);
  return valid;
}

async function main() {
  let valid = true;
  for (const count of [4, 2, 0]) {
    const workers = Array.from({ length: count }, () => new Worker('while (true) {}', { eval: true }));
    try {
      let repeat = 0;
      for (const slowdown of [10, 20, 0, 0, 0, 0, 0]) {
        valid = runBudget(count, slowdown, slowdown ? 1 : ++repeat) && valid;
      }
    } finally {
      await Promise.all(workers.map(worker => worker.terminate()));
    }
  }
  assert.ok(valid, 'The budget must pass at normal speed and reject both slowdown injections');
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) {
  await main();
}
