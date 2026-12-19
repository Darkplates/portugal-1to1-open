import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';
import { l2CellOf, project, zoneForLonLat } from '../../shared/geo.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { captureShots } from '../../tools/qa/capture.mjs';
import { compareDirectories, compareFrames, PIXEL_THRESHOLD } from '../../tools/qa/compare.mjs';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';
import { runTour } from '../../tools/qa/tour.mjs';

const national = JSON.parse(await readFile(new URL('../../tools/qa/cameras/tour-national.json', import.meta.url), 'utf8'));
const terrainDir = fileURLToPath(new URL('../../data/terrain-v6', import.meta.url));

async function temporary(t, prefix) {
  const path = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}

function frame(pixel, width = 8, height = 8) {
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rgba.set(pixel(x, y), (y * width + x) * 4);
  }
  return { width, height, rgba };
}
const grey = value => [value, value, value, 255];
const flat = value => frame(() => grey(value));

test('national camera fields, weather cases and five geographic zones', () => {
  validateCameras(national, { complete: true });
  assert.equal(national.length, 40);
  for (const shot of national) assert.match(shot.date, /^\d{4}-\d{2}-\d{2}$/);
  const zones = new Set(national.map(shot => zoneForLonLat(shot.lon, shot.lat)));
  assert.deepEqual([...zones].sort(), [0, 1, 2, 3, 4]);
  assert.equal(national.find(shot => shot.name === 'braga-rain').weather, 'atlantic_front');
  assert.equal(national.find(shot => shot.name === 'sintra-overcast').weather, 'fog_sintra');
});

test('every national camera clears the sampled v6 terrain', {
  skip: !existsSync(terrainDir) && 'data/terrain-v6 is not available',
}, () => {
  const store = openTerrainStore(terrainDir);
  for (const { name, lat, lon, h } of national) {
    const zone = zoneForLonLat(lon, lat);
    const [e, n] = project(zone, lon, lat);
    assert.ok(store.getCell(zone, ...l2CellOf(e, n)), `${name} must have a real terrain cell`);
    const surface = Math.max(store.sample(zone, e, n), store.sample(zone, e, n, 'open'), 0);
    assert.ok(Number.isFinite(surface) && h > surface, `${name}: camera ${h} m ASL, sampled surface ${surface}`);
  }
});

test('camera validation keeps legacy defaults and rejects malformed fields and filenames', () => {
  const [shot] = national;
  assert.doesNotThrow(() => validateCameras([{ name: 'legacy', lat: 38, lon: -9 }]));
  assert.throws(() => validateCameras([{ ...shot, name: '../escape' }]), /invalid name/);
  assert.throws(() => validateCameras([{ ...shot, name: 'AUX' }]), /invalid name/);
  assert.throws(() => validateCameras([shot, { ...shot, name: shot.name.toUpperCase() }]), /Duplicate/);
  assert.throws(() => validateCameras([{ ...shot, wait: Infinity }]), /invalid wait/);
  assert.throws(() => validateCameras([{ ...shot, h: null }]), /invalid h/);
  assert.throws(() => validateCameras([{ ...shot, yaw: undefined }], { complete: true }), /invalid yaw/);
  assert.throws(() => validateCameras([{ ...shot, date: '2026-02-30' }]), /invalid date/);
  assert.throws(() => validateCameras([{ ...shot, weather: 'cloudy' }]), /invalid weather/);
});

test('identical images have a black heat map and unit SSIM, including odd image sizes', () => {
  const image = frame((x, y) => [5 * x, 6 * y, x + y, 255], 9, 7);
  const { metrics, sheet } = compareFrames(image, image);
  assert.equal(metrics.meanAbsoluteDifference, 0);
  assert.equal(metrics.ssim, 1);
  assert.equal(metrics.changedPixelShare, 0);
  assert.equal(metrics.highFrequencyBaseline, metrics.highFrequencyCandidate);
  assert.equal(sheet.width, 27);
  assert.deepEqual([...sheet.rgba.subarray(72, 76)], [0, 0, 0, 255]);
});

test('RGB distance, strict change threshold, SSIM and high-frequency energy respond independently', () => {
  const baseline = flat(0);
  const near = compareFrames(baseline, flat(PIXEL_THRESHOLD)).metrics;
  const far = compareFrames(baseline, flat(PIXEL_THRESHOLD + 1)).metrics;
  assert.equal(near.meanAbsoluteDifference, PIXEL_THRESHOLD);
  assert.equal(near.changedPixelShare, 0);
  assert.equal(far.changedPixelShare, 1);
  assert.ok(far.ssim < near.ssim);
  assert.equal(far.highFrequencyCandidate, 0);
  const checker = frame((x, y) => grey((x + y) % 2 * 255));
  const result = compareFrames(baseline, checker);
  assert.equal(result.metrics.highFrequencyCandidate, 1);
  assert.equal(result.metrics.meanAbsoluteDifference, 127.5);
  assert.equal(result.metrics.changedPixelShare, 0.5);
  assert.deepEqual([...result.sheet.rgba.subarray(68, 72)], [255, 255, 0, 255]);
  assert.throws(() => compareFrames(baseline, frame(() => grey(0), 9)), /Image sizes differ/);
});

test('report ranks pairs and lists missing, invalid and incompatible images', async t => {
  const root = await temporary(t, 'ptqa-compare-');
  const [a, b, out] = ['baseline', 'candidate', 'report'].map(name => join(root, name));
  await Promise.all([mkdir(a), mkdir(b)]);
  const png = value => encodePng(flat(value));
  await Promise.all([
    writeFile(join(a, 'A-small.png'), png(10)), writeFile(join(b, 'a-small.png'), png(11)),
    writeFile(join(a, "B-big&sun's.png"), png(0)), writeFile(join(b, "B-big&sun's.png"), png(230)),
    writeFile(join(a, 'missing.png'), png(0)), writeFile(join(b, 'added.png'), png(0)),
    writeFile(join(a, 'corrupt.png'), Buffer.from('not PNG')), writeFile(join(b, 'corrupt.png'), png(0)),
    writeFile(join(a, 'dimensions.png'), png(0)),
    writeFile(join(b, 'dimensions.png'), encodePng(frame(() => grey(0), 7))),
    writeFile(join(a, 'summary.json'), JSON.stringify({ cameras: [{ camera: { name: 'failed-both' } }] })),
  ]);
  const report = await compareDirectories(a, b, out);
  assert.deepEqual(report.compared.map(row => row.name), ["B-big&sun's", 'A-small']);
  assert.deepEqual(report.issues.map(row => row.name), ['added', 'corrupt', 'dimensions', 'failed-both', 'missing']);
  assert.equal(report.issues[3].error, 'Missing baseline and candidate PNG');
  assert.deepEqual(JSON.parse(await readFile(join(out, 'metrics.json'), 'utf8')), report);
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(html, /B-big&amp;sun&#39;s/);
  assert.ok(html.indexOf('B-big&amp;sun') < html.indexOf('<h2>A-small</h2>'));
  const sheet = decodePng(await readFile(join(out, report.compared[0].sheet)));
  assert.equal(sheet.width, 24);
  assert.deepEqual([...sheet.rgba.subarray(0, 4)], grey(0));
  assert.deepEqual([...sheet.rgba.subarray(32, 36)], grey(230));
  assert.deepEqual([...sheet.rgba.subarray(64, 68)], [255, 255, 0, 255]);
  await assert.rejects(compareDirectories(a, b, a), /must be separate/);
});

function browserFixture(shot, bytes, { loseAtScreenshot = false } = {}) {
  const calls = [], steps = [], pose = {}, storage = {};
  let contextLost = false;
  const g = {
    player: pose, camera: { position: pose },
    world: { streamReady: true, adapter: { visibleTiles: () => [{ level: 0, sea: false }] } },
    stats: () => ({ pending: 0 }),
    teleport(lat, lon, options) {
      assert.equal(lat, shot.lat);
      assert.equal(lon, shot.lon);
      assert.equal(options.exact, true);
      calls.push('teleport');
      return true;
    },
    setTime(time) { assert.equal(time, shot.time); calls.push('setTime'); },
    step(n, dt) { pose.y = pose.h; steps.push([n, dt]); },
  };
  const overlay = {};
  const scope = {
    __game: g, location: { origin: 'http://localhost:8080' }, performance,
    requestAnimationFrame(callback) {
      queueMicrotask(() => { calls.push('animationFrame'); callback(); });
    },
    document: {
      getElementById: () => ({ textContent: 'Ready' }),
      querySelectorAll: () => [overlay],
      querySelector: selector => selector === '#viewport > canvas'
        ? { getContext: () => ({ isContextLost: () => contextLost }) }
        : { textContent: 'Ready' },
    },
    localStorage: { setItem(_, value) { Object.assign(storage, JSON.parse(value)); } },
  };
  scope.window = scope;
  scope.top = scope;
  async function send(method, params) {
    calls.push(method);
    switch (method) {
      case 'Target.createTarget': return { targetId: 'target' };
      case 'Target.attachToTarget': return { sessionId: 'session' };
      case 'Page.addScriptToEvaluateOnNewDocument': runInNewContext(params.source, scope); return {};
      case 'Runtime.evaluate': return { result: { value: await runInNewContext(params.expression, scope) } };
      case 'Page.captureScreenshot':
        assert.deepEqual(params, { format: 'png', fromSurface: true });
        contextLost = loseAtScreenshot;
        return { data: bytes.toString('base64') };
      default: return {};
    }
  }
  const openBrowser = async () => ({ client: { send }, close: async () => calls.push('browserClose') });
  return { calls, steps, storage, overlay, openBrowser };
}

test('capture applies the tour settings, settles exposure and waits for the final draw to composite', async t => {
  const out = await temporary(t, 'ptqa-capture-');
  const shot = national.find(shot => shot.name === 'braga-rain');
  const bytes = encodePng(frame((x, y) => grey(32 + 3 * x + y)));
  const { calls, steps, storage, overlay, openBrowser } = browserFixture(shot, bytes);
  const batch = await captureShots('http://localhost:8080', [shot], out, {
    format: 'png', regression: true, openBrowser,
  });
  assert.equal(storage.day, shot.date);
  assert.equal(storage.weather, shot.weather);
  assert.equal(storage.quality, 'high');
  assert.equal(overlay.hidden, true);
  assert.deepEqual(steps.at(0), [1, 0]);
  assert.equal(steps.filter(([n, dt]) => n === 1 && dt === 0.25).length, 16);
  assert.equal(steps[1][0] * steps[1][1] + 16 * 0.25, 13);
  assert.equal(batch.results[0].scene.h, shot.h);
  assert.equal(batch.results[0].luminanceRange, 27);
  assert.ok(calls.indexOf('teleport') < calls.indexOf('setTime'));
  const screenshot = calls.indexOf('Page.captureScreenshot');
  assert.deepEqual(calls.slice(screenshot - 2, screenshot), ['animationFrame', 'animationFrame']);
  assert.deepEqual(calls.slice(-2), ['Target.closeTarget', 'browserClose']);
  assert.deepEqual(await readFile(join(out, shot.name + '.png')), bytes);
});

test('tour retries white, background and near-uniform PNGs without writing rejected frames', async t => {
  const out = await temporary(t, 'ptqa-flat-');
  const shot = national[0];
  const images = [
    flat(255),
    frame(() => [23, 39, 37, 255]),
    frame((x, y) => grey(x === 0 && y === 0 ? 255 : 26 + x % 2), 32, 32),
    frame((x, y) => grey(10 + x + y)),
  ].map(encodePng);
  let round = 0;
  const summary = await runTour('http://localhost:8080', [shot], out, {
    retries: 3,
    capture: (base, shots, directory, options) => {
      assert.equal(existsSync(join(out, shot.name + '.png')), false);
      return captureShots(base, shots, directory, {
        ...options, openBrowser: browserFixture(shot, images[round++]).openBrowser,
      });
    },
  });
  assert.equal(summary.captured, 1);
  assert.deepEqual(summary.cameras[0].attempts.map(result => result.luminanceRange), [0, 0, 1, 13]);
  for (const result of summary.cameras[0].attempts.slice(0, 3)) {
    assert.match(result.error, /Uniform or near-uniform frame/);
  }
  assert.deepEqual(await readFile(join(out, shot.name + '.png')), images.at(-1));
});

test('capture reports a lost context even when CDP returns a non-uniform screenshot', async t => {
  const out = await temporary(t, 'ptqa-context-');
  const shot = national[0];
  const bytes = encodePng(frame((x, y) => grey(15 * (x + y))));
  const { openBrowser, calls } = browserFixture(shot, bytes, { loseAtScreenshot: true });
  const { results } = await captureShots('http://localhost:8080', [shot], out, {
    regression: true, openBrowser,
  });
  assert.equal(results[0].ok, false);
  assert.match(results[0].error, /lost its WebGL context/);
  assert.equal(existsSync(join(out, shot.name + '.png')), false);
  assert.deepEqual(calls.slice(-2), ['Target.closeTarget', 'browserClose']);
});

test('tour keeps successful frames, retries startup and camera failures, and records attempts', async t => {
  const out = await temporary(t, 'ptqa-tour-');
  const shots = national.slice(0, 3);
  const calls = [];
  const summary = await runTour('http://localhost:8080', shots, out, {
    capture: async (_base, pending, _out, options) => {
      assert.equal(options.format, 'png');
      assert.equal(options.regression, true);
      calls.push(pending.map(shot => shot.name));
      if (calls.length === 2) return { results: [], startupError: 'CDP unavailable', cleanupError: null };
      const results = pending.map(({ name }) => name === shots[2].name || calls.length === 1 && name === shots[1].name
        ? { name, ok: false, elapsedMs: 1, error: 'Stream timeout' }
        : { name, ok: true, elapsedMs: 2, file: `${name}.png` });
      return { results, startupError: null, cleanupError: null };
    },
  });
  const names = shots.map(shot => shot.name);
  assert.deepEqual(calls, [names, names.slice(1), names.slice(1)]);
  assert.equal(summary.ok, false);
  assert.equal(summary.captured, 2);
  assert.equal(summary.failed, 1);
  assert.equal(summary.cameras[0].attempts.length, 1);
  assert.equal(summary.cameras[1].attempts[1].error, 'CDP unavailable');
  assert.equal(summary.cameras[2].attempts[2].error, 'Stream timeout');
  assert.deepEqual(JSON.parse(await readFile(join(out, 'summary.json'), 'utf8')), summary);
});

test('tour records shutdown errors and leaves browser relaunch to the host operator', async t => {
  const out = await temporary(t, 'ptqa-tour-close-');
  let rounds = 0;
  const summary = await runTour('http://localhost:8080', national.slice(0, 1), out, {
    capture: async () => {
      rounds++;
      return { results: [], startupError: null, cleanupError: 'The profile could not be removed' };
    },
  });
  assert.equal(rounds, 1);
  assert.equal(summary.ok, false);
  assert.match(summary.rounds[0].cleanupError, /could not be removed/);
});
