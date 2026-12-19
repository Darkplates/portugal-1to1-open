import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function command(file, args, options) {
  const result = spawnSync(file, args, options);
  if (result.error) throw result.error;
  assert.equal(result.status, 0, `${file} ${args.join(' ')}: ${String(result.stderr).trim()}`);
  return result.stdout;
}

export async function withArchivedRevision(revision, tempPrefix, benchmark) {
  const repo = fileURLToPath(new URL('../../', import.meta.url));
  const archive = command('git', ['archive', '--format=tar', revision, 'package.json', 'client', 'shared'], {
    cwd: repo, maxBuffer: 512 * 1024 * 1024, windowsHide: true, // client/ outgrew 32 MB by batch 124
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1' },
  });
  const temp = realpathSync(tmpdir());
  const checkout = mkdtempSync(join(temp, tempPrefix));
  try {
    command('tar', ['-xf', '-', '-C', checkout], { input: archive, windowsHide: true });
    return await benchmark(pathToFileURL(checkout + '/'));
  } finally {
    const target = realpathSync(checkout);
    assert.equal(dirname(target), temp);
    assert.equal(relative(temp, target), basename(checkout));
    rmSync(target, { recursive: true, force: true, maxRetries: 3 });
  }
}

export function percentile(samples, p) {
  return [...samples].sort((a, b) => a - b)[Math.ceil(samples.length * p) - 1];
}

export const total = samples => samples.reduce((sum, value) => sum + value, 0);

function delayBuild(begin, end, injection) {
  injection.target += (end - begin) * injection.fraction;
  // Carry wall-clock overshoot from preemption into the next build.
  const deadline = end + injection.target - injection.spent;
  let delayed = end;
  while (delayed < deadline) delayed = performance.now();
  injection.spent += delayed - end;
  return delayed;
}

async function measureBatch({ freshTile, run }, { cpu, wall }, batchSize, injection) {
  const tiles = [];
  for (let i = 0; i < batchSize; i++) tiles.push(await freshTile());
  const start = process.threadCpuUsage();
  for (const tile of tiles) {
    const time = performance.now();
    run(tile);
    const end = performance.now();
    wall.push((injection?.fraction ? delayBuild(time, end, injection) : end) - time);
  }
  const { user, system } = process.threadCpuUsage(start);
  cpu.push((user + system) / 1000 / batchSize);
}

export async function measurePairedRound(variants, samples, { batchSize, pairCount, injection }) {
  for (let pair = 0; pair < pairCount; pair++) {
    // AB, BA, AB, BA keeps either variant from consistently running first.
    const first = pair % 2;
    await measureBatch(variants[first], samples[first], batchSize, first === 1 ? injection : undefined);
    await measureBatch(variants[1 - first], samples[1 - first], batchSize, first === 0 ? injection : undefined);
  }
}
