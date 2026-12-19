import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCameras } from './cameras.mjs';
import { captureShots } from './capture.mjs';

export async function runTour(base, shots, out, {
  retries = 2, capture = captureShots, onResult = () => {},
} = {}) {
  validateCameras(shots);
  if (!Number.isInteger(retries) || retries < 0) throw new Error('Expected a non-negative retry count');
  const url = new URL(base);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('The base URL must use HTTP or HTTPS');
  await mkdir(out, { recursive: true });
  const files = await readdir(out);
  if (files.some(file => /(?:\.png|^summary\.json)$/i.test(file))) {
    throw new Error('Choose a tour output directory without PNG files or a previous summary.json');
  }
  const started = performance.now();
  const summary = {
    baseUrl: url.href,
    startedAt: new Date().toISOString(),
    rounds: [],
    cameras: shots.map(camera => ({ camera, ok: false, attempts: [] })),
  };
  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    const pending = summary.cameras.filter(camera => !camera.ok);
    if (!pending.length) break;
    const roundStart = performance.now();
    const batch = await capture(base, pending.map(entry => entry.camera), out, {
      format: 'png', regression: true, onResult: result => onResult(result, attempt),
    });
    const { startupError, cleanupError } = batch;
    summary.rounds.push({ attempt, elapsedMs: performance.now() - roundStart, startupError, cleanupError });
    const results = new Map(batch.results.map(result => [result.name, result]));
    for (const entry of pending) {
      const { name } = entry.camera;
      const result = results.get(name) ?? {
        name, ok: false, error: startupError ?? 'Capture did not return a result', elapsedMs: null,
      };
      if (!results.has(name)) onResult(result, attempt);
      entry.attempts.push({ attempt, ...result });
      entry.ok = result.ok;
      if (result.ok) entry.file = result.file;
    }
    // A failed teardown leaves profile ownership uncertain. Do not start another browser.
    if (cleanupError) break;
  }
  summary.elapsedMs = performance.now() - started;
  summary.captured = summary.cameras.filter(entry => entry.ok).length;
  summary.failed = shots.length - summary.captured;
  summary.ok = summary.failed === 0 && summary.rounds.every(round => !round.cleanupError);
  await writeFile(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  return summary;
}

async function main([base, tourPath, out, ...rest]) {
  if (!base || !tourPath || !out || rest.length) {
    throw new Error('Usage: node tools/qa/tour.mjs <baseUrl> <tour.json> <outDir>');
  }
  const shots = JSON.parse(await readFile(tourPath, 'utf8'));
  const summary = await runTour(base, shots, out, {
    onResult: (result, attempt) => {
      const status = result.ok ? `captured in ${Math.round(result.elapsedMs)} ms` : result.error;
      console.log(`[${attempt}] ${result.name} — ${status}`);
    },
  });
  for (const round of summary.rounds) if (round.cleanupError) console.error(round.cleanupError);
  console.log(`Captured ${summary.captured}/${shots.length} cameras in ${(summary.elapsedMs / 1000).toFixed(1)} s`);
  return Number(!summary.ok);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { process.exitCode = await main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
