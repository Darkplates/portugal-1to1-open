import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { SETTINGS_KEY } from '../../client/engine/settings.js';
import { mulberry32 } from '../../shared/hash.js';
import { findBrowser, startBrowser } from './browser.mjs';
import { validateCameras } from './cameras.mjs';
import { decodePng, screenshotContrast } from './png.mjs';

const VIEWPORT = { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false };
const MIN_SCREENSHOT_CONTRAST = 3;
const assertCaptureContext = `
  const gl = document.querySelector('#viewport > canvas')?.getContext('webgl2');
  if (!gl) throw new Error('The game canvas has no WebGL2 context');
  if (gl.isContextLost()) throw new Error('The game lost its WebGL context during capture');
`;
const openCaptureBrowser = async () => startBrowser(await findBrowser());
const message = error => error.message ?? String(error);

async function capturePage(client, url, shot, format, regression) {
  const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
  try {
    const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params = {}, timeout = 60_000) => client.send(method, params, { sessionId, timeout });
    const evaluate = async (expression, timeout = 60_000) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate',
        { expression, returnByValue: true, awaitPromise: true }, timeout);
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    const { lat, lon, time = 12, mode = 'fly', h = 40, yaw = 0, pitch = -0.3, wait = 20 } = shot;
    const warmWeather = regression || Boolean(shot.weather);
    const preferences = {
      // Start at noon so crossing into the Azores cannot move the civil date back a day.
      day: shot.date, hour: 12, timeScale: 0,
      weather: shot.weather ?? (regression ? 'clear_nortada' : undefined),
      ...(regression && { quality: 'high', renderScale: 1, fov: 67, muted: true }),
    };
    await send('Page.enable');
    if (regression) await send('Page.bringToFront');
    await send('Emulation.setDeviceMetricsOverride', VIEWPORT);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      if (location.origin === ${JSON.stringify(url.origin)} && window.top === window) {
        localStorage.setItem(${JSON.stringify(SETTINGS_KEY)}, ${JSON.stringify(JSON.stringify(preferences))});
        ${regression ? `Math.random = (${mulberry32.toString()})(0x50543131);` : ''}
      }
    ` });
    const navigation = await send('Page.navigate', { url: url.href });
    if (navigation.errorText) throw new Error(navigation.errorText);
    const deadline = performance.now() + 60_000;
    for (;;) {
      const state = await evaluate(`({
        ready: typeof window.__game?.teleport === 'function',
        error: document.getElementById('boot-state')?.textContent?.startsWith('The world could not start')
      })`);
      if (state.error) throw new Error('The game failed to start. See the browser console.');
      if (state.ready) break;
      if (performance.now() >= deadline) throw new Error('The game did not start within 60 seconds');
      await delay(500);
    }

    const pose = JSON.stringify({ mode, h, yaw, pitch });
    await evaluate(`(async () => {
      const g = __game;
      if (!await g.teleport(${lat}, ${lon}, { exact: true, ...${JSON.stringify({ mode, h })} })) {
        throw new Error('Teleport was rejected');
      }
      g.setTime(${time});
      Object.assign(g.player, ${pose});
    })()`);
    const settle = await evaluate(`(async () => {
      const g = __game, start = performance.now(), end = start + ${wait * 1000};
      const regression = ${regression};
      if (regression) { ${assertCaptureContext} }
      do {
        g.step(1, ${warmWeather} ? 0 : 1 / 30);
        const { pending } = g.stats();
        if (regression && g.world.streamReady && pending === 0 &&
            [...g.world.adapter.visibleTiles()].some(tile => tile.level === 0 && !tile.sea)) {
          return { elapsedMs: performance.now() - start, pending };
        }
        await new Promise(resolve => setTimeout(resolve, 30));
      } while (performance.now() < end);
      if (regression) throw new Error('Land L0 and an idle tile stream required within ${wait} seconds');
      return { elapsedMs: performance.now() - start, pending: g.stats().pending };
    })()`, Math.max(60_000, wait * 1000 + 30_000));
    const scene = await evaluate(`(async () => {
      const g = __game, regression = ${regression};
      if (regression) {
        for (const element of document.querySelectorAll('.overlay, #player-labels')) element.hidden = true;
      }
      if (${warmWeather}) {
        // Keep 13 seconds of weather warm-up, including four rendered seconds for exposure.
        // A batched step(n, dt) draws once, and the renderer caps a draw's dt at 0.25 s.
        g.step(9, 1);
        for (let frame = 0; frame < 16; frame++) g.step(1, 0.25);
        for (let frame = 0; frame < 8; frame++) g.step(1, 1 / 30);
      }
      Object.assign(g.player, ${pose});
      if (regression) await new Promise(resolve => requestAnimationFrame(resolve));
      g.step(1, 0);
      if (regression) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        ${assertCaptureContext}
      }
      return { h: g.camera.position.y, status: document.querySelector('[role=status]')?.textContent };
    })()`);
    const params = format === 'jpeg' ? { format, quality: 80 } :
      regression ? { format, fromSurface: true } : { format };
    const { data } = await send('Page.captureScreenshot', params);
    if (!data) throw new Error('The browser returned no screenshot');
    if (regression) await evaluate(`(() => { ${assertCaptureContext} return true; })()`);
    return { bytes: Buffer.from(data, 'base64'), scene, settle };
  } finally {
    await client.send('Target.closeTarget', { targetId });
  }
}

export async function captureShots(base, shots, out, {
  regression = false, format = regression ? 'png' : 'jpeg', onResult = () => {}, openBrowser = openCaptureBrowser,
} = {}) {
  validateCameras(shots);
  if (!['jpeg', 'png'].includes(format)) throw new Error(`Unsupported screenshot format: ${format}`);
  if (regression && format !== 'png') throw new Error('Regression capture requires PNG');
  const url = new URL('/?manual=1', base);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('The base URL must use HTTP or HTTPS');
  await mkdir(out, { recursive: true });

  const batch = { results: [], startupError: null, cleanupError: null };
  let browser;
  try {
    browser = await openBrowser();
  } catch (error) {
    batch.startupError = message(error);
    batch.cleanupError = error.diagnostics?.cleanup ?? null;
    return batch;
  }
  try {
    for (const shot of shots) {
      const start = performance.now();
      const result = { name: shot.name, ok: false };
      try {
        const { bytes, scene, settle } = await capturePage(browser.client, url, shot, format, regression);
        if (regression) {
          result.luminanceRange = screenshotContrast(decodePng(bytes));
          if (result.luminanceRange < MIN_SCREENSHOT_CONTRAST) {
            throw new Error(`Uniform or near-uniform frame (p99–p01 luminance range ${result.luminanceRange}/255)`);
          }
        }
        const file = `${shot.name}.${format === 'png' ? 'png' : 'jpg'}`;
        await writeFile(join(out, file), bytes);
        Object.assign(result, { ok: true, file, scene, streamMs: settle.elapsedMs, pending: settle.pending });
      } catch (error) {
        result.error = message(error);
      }
      result.elapsedMs = performance.now() - start;
      batch.results.push(result);
      onResult(result);
    }
  } finally {
    try { await browser.close(); }
    catch (error) { batch.cleanupError = message(error); }
  }
  return batch;
}

async function main([base, shotsPath, out, flag, ...rest]) {
  if (!base || !shotsPath || !out || flag && flag !== '--png' || rest.length) {
    throw new Error('Usage: node tools/qa/capture.mjs <baseUrl> <shots.json> <outDir> [--png]');
  }
  const shots = JSON.parse(await readFile(shotsPath, 'utf8'));
  const { results, startupError, cleanupError } = await captureShots(base, shots, out, {
    format: flag ? 'png' : 'jpeg',
    onResult: result => result.ok
      ? console.log('shot', result.name, JSON.stringify(result.scene))
      : console.error(result.name, result.error),
  });
  if (startupError) console.error(startupError);
  if (cleanupError) console.error(cleanupError);
  return Number(Boolean(startupError || cleanupError || results.some(result => !result.ok)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { process.exitCode = await main(process.argv.slice(2)); }
  catch (error) { console.error(message(error)); process.exitCode = 1; }
}
