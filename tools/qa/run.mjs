import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { LOCATIONS, SCENE_CONFIG } from '../../client/qa/scenes.js';
import { mulberry32 } from '../../shared/hash.js';
import { findBrowser, startBrowser } from './browser.mjs';
import { decodePng, encodePng } from './png.mjs';
import { consoleEntry, exitCode, performanceWarnings, scenePerformance } from './report.mjs';
import { compareImages, VISUAL_TOLERANCE } from './visual.mjs';

const HELP = 'Usage: node tools/qa/run.mjs [--base http://localhost:8080] [--browser path] [--transport pipe|port] [--software] [--expect-manifest path] [--out logs/qa] [--timeout seconds] [--update-goldens]';
const GOLDENS = fileURLToPath(new URL('../../test/qa/goldens/', import.meta.url));
const SCENE_IDS = new Set(LOCATIONS.map(site => site.id));

function options(args) {
  const result = { base: 'http://localhost:8080', out: 'logs/qa', timeout: 120 };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--software') {
      result.software = true;
    } else if (arg === '--update-goldens') {
      result.updateGoldens = true;
    } else if (['--base', '--browser', '--transport', '--expect-manifest', '--out', '--timeout'].includes(arg) &&
        args[i + 1] && !args[i + 1].startsWith('--')) {
      result[arg.slice(2)] = args[++i];
    } else throw new Error(`Invalid argument: ${args[i]}\n${HELP}`);
  }
  const base = new URL(result.base);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password ||
      base.pathname !== '/' || base.search || base.hash) throw new Error('--base must be a server origin');
  result.base = base.origin;
  result.timeout = Number(result.timeout) * 1000;
  if (!(result.timeout >= 1000 && result.timeout <= 1800_000)) throw new Error('--timeout must be between 1 and 1800 seconds');
  if (result.transport && !['pipe', 'port'].includes(result.transport)) throw new Error('--transport must be pipe or port');
  return result;
}

export async function runPage(browser, folder, kind, config) {
  const url = new URL(`/client/qa/${kind}.html`, config.base);
  if (kind === 'scenes') url.search = new URLSearchParams({ capture: '1', timeout: config.timeout });
  const page = { kind, url: url.href, entries: [], captures: [] };
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params, timeout) => browser.send(method, params, { sessionId, timeout });
  let active;
  const sceneErrors = new Map();
  function record(event) {
    if (event.sessionId !== sessionId) return;
    if (event.method === 'Runtime.bindingCalled' && event.params.name === '__qaSceneStarted' &&
        SCENE_IDS.has(event.params.payload)) {
      active = [];
      sceneErrors.set(event.params.payload, active);
    }
    const entry = consoleEntry(event, config.base);
    if (entry) page.entries.push(entry);
    if (entry?.error) active?.push(entry);
    if (event.method === 'Inspector.targetCrashed') page.failure = 'Chromium target crashed';
  }
  browser.on('event', record);
  const evaluate = async expression => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const screenshot = async file => {
    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }, 30000);
    await writeFile(join(folder, file), Buffer.from(data, 'base64'));
  };
  const captures = new Map();
  try {
    await Promise.all(['Runtime.enable', 'Log.enable', 'Page.enable', 'Inspector.enable'].map(method => send(method)));
    const { width, height, seed } = SCENE_CONFIG;
    if (kind === 'scenes') {
      await send('Runtime.addBinding', { name: '__qaSceneStarted' });
      await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
        const search = new URLSearchParams(location.search);
        if (location.pathname === '/client/' && search.get('manual') === '1' && search.has('qa-scene')) {
          Math.random = (${mulberry32.toString()})(${seed});
        }
      })()` });
    }
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const navigation = await send('Page.navigate', { url: url.href });
    if (navigation.errorText) throw new Error(navigation.errorText);
    let deadline = Date.now() + config.timeout;
    let progress;
    while (Date.now() < deadline && !page.failure) {
      // Poll compact state. Read the full report only once at completion.
      const state = await evaluate('window.__qa && ({ status: __qa.status, capture: __qa.capture, current: __qa.current, phase: __qa.phase })');
      const next = state?.current && `${state.current}/${state.phase}`;
      if (next && next !== progress) {
        progress = next;
        deadline = Date.now() + config.timeout + 2000;
      }
      if (state?.capture && !captures.has(state.capture)) {
        if (!SCENE_IDS.has(state.capture)) throw new Error('Invalid scene capture ID');
        const file = `${state.capture}.png`;
        try {
          await screenshot(file);
          captures.set(state.capture, { screenshot: file });
          page.captures.push(file);
        } catch (error) { captures.set(state.capture, { failure: `Screenshot failed: ${error.message}` }); }
        if (!await evaluate(`window.__qa.resume(${JSON.stringify(state.capture)})`)) {
          throw new Error(`The scene rejected capture acknowledgement for ${state.capture}`);
        }
        deadline = Date.now() + config.timeout + 2000;
      }
      if (state?.status === 'done') {
        page.result = await evaluate('JSON.parse(JSON.stringify(window.__qa))');
        break;
      }
      await delay(200);
    }
    if (!page.result && !page.failure) page.failure = `QA page timed out${progress ? ` during ${progress}` : ''}`;
  } catch (error) {
    page.failure = error.message;
  } finally {
    if (!page.result) {
      try { page.result = await evaluate('window.__qa && JSON.parse(JSON.stringify(window.__qa))'); }
      catch { /* The browser may already have exited. */ }
    }
    if (kind === 'shaders' || page.failure) {
      const file = `${kind}.png`;
      try { await screenshot(file); page.captures.push(file); }
      catch (error) { page.failure ??= `Screenshot failed: ${error.message}`; }
    }
    await browser.send('Target.closeTarget', { targetId }).catch(() => {});
    browser.off('event', record);
  }
  for (const scene of page.result?.scenes ?? []) {
    const capture = captures.get(scene.id), errors = sceneErrors.get(scene.id) ?? [];
    scene.errors = errors;
    scene.screenshot = capture?.screenshot;
    scene.failure ??= capture?.failure ?? (errors.length ? 'CDP recorded browser errors' : undefined);
    scene.performance = scenePerformance(scene);
    if (scene.failure || !scene.screenshot) scene.ok = false;
  }
  if (page.result?.scenes?.some(scene => !scene.ok)) page.result.ok = false;
  return page;
}

function summary(page) {
  const errors = page.entries.filter(entry => entry.error);
  const shaders = page.result?.issues?.length ?? 0;
  const items = page.result?.scenes ?? page.result?.runs ?? [];
  const passed = items.filter(item => item.ok).length;
  const reason = page.failure ?? page.result?.failure ??
    items.find(item => item.failure || item.failures?.length)?.failure ??
    items.find(item => item.failures?.length)?.failures[0];
  const label = page.kind === 'shaders' ? 'variants' : 'locations';
  const total = page.kind === 'shaders' ? 8 : LOCATIONS.length;
  console.log(`${page.kind}: ${passed}/${total} ${label} passed, ${shaders} shader issues, ${errors.length} console errors, ${page.captures.length} PNGs`);
  const diagnostic = reason ?? page.result?.issues?.[0]?.message ?? errors[0]?.text;
  if (diagnostic) console.log('  ' + diagnostic.split('\n')[0].slice(0, 240));
  const ms = value => value === null ? 'unavailable' : `${value.toFixed(2)} ms`;
  for (const scene of page.result?.scenes ?? []) {
    const { cpuMs, gpuMs, draws } = scene.performance;
    console.log(`  ${scene.id}: CPU ${ms(cpuMs)}, GPU ${ms(gpuMs)}, draws ${draws ?? 'unavailable'}` +
      (scene.failure ? ` · ${scene.failure}` : ''));
  }
}

export async function visualChecks(report, folder, update, goldens = GOLDENS) {
  const scenes = report.pages.find(page => page.kind === 'scenes');
  if (!scenes?.result) return;
  const files = [];
  for (const scene of scenes.result.scenes ?? []) {
    if (!scene.camera || !scene.screenshot) continue;
    const golden = `${scene.id}-${SCENE_CONFIG.preset}.png`;
    const target = join(goldens, golden);
    try {
      const actual = await readFile(join(folder, scene.screenshot));
      const { width, height } = SCENE_CONFIG;
      const image = decodePng(actual);
      if (image.width !== width || image.height !== height) throw new Error(`Expected a ${width} × ${height} capture`);
      if (update) {
        files.push({ scene, target, actual });
        continue;
      }
      const expected = await readFile(target).catch(error => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (!expected) {
        scene.visual = { status: 'missing', golden };
        report.warnings.push({ kind: 'visual', id: scene.id, message: `Missing golden ${golden}` });
        continue;
      }
      const { diff, ...metrics } = compareImages(decodePng(expected), image);
      const file = `${scene.id}-diff.png`;
      await writeFile(join(folder, file), encodePng(diff));
      scene.visual = { status: metrics.ok ? 'pass' : 'fail', golden, diff: file, ...metrics };
      if (!metrics.ok) throw new Error(`Visual regression against ${golden} (see ${file})`);
    } catch (error) {
      scene.failure ??= error.message;
      scene.ok = scenes.result.ok = false;
    }
  }
  if (update && files.length === LOCATIONS.length && exitCode(report.pages) === 0) {
    await mkdir(goldens, { recursive: true });
    for (const { scene, target, actual } of files) {
      const staged = `${target}.${report.stamp}.tmp`;
      await writeFile(staged, actual);
      await rename(staged, target);
      scene.visual = { status: 'updated' };
    }
  } else if (update) {
    report.warnings.push({ kind: 'visual', message: 'Updating goldens requires a passing suite and six captures' });
  }
}

async function updatePerformance(report, out) {
  const scenes = report.pages.find(page => page.kind === 'scenes')?.result?.scenes ?? [];
  const metrics = Object.fromEntries(scenes.filter(scene => scene.bench?.frames && scene.bench.streamingTimeouts?.length === 0)
    .map(scene => [scene.id, scene.performance]));
  for (const scene of scenes) {
    if (scene.bench?.streamingTimeouts?.length) report.warnings.push({
      kind: 'performance', id: scene.id, message: `${scene.bench.streamingTimeouts.length} benchmark frames timed out waiting for streaming`,
    });
  }
  if (!Object.keys(metrics).length) return;
  const { version, graphics } = report.browserDiagnostics;
  const environment = { ...SCENE_CONFIG, version, graphics };
  const path = join(out, 'last.json');
  const previous = await readFile(path, 'utf8').then(JSON.parse).catch(error => {
    if (error.code !== 'ENOENT') report.warnings.push({ kind: 'performance', message: `Unable to read the previous run: ${error.message}` });
    return null;
  });
  if (previous?.metrics && JSON.stringify(previous.environment) === JSON.stringify(environment)) {
    report.warnings.push(...performanceWarnings(previous.metrics, metrics));
  } else if (previous) {
    report.warnings.push({ kind: 'performance', message: 'The previous run used different scene settings or a different graphics backend' });
  }
  const staged = join(out, `last-${report.stamp}.tmp`);
  await writeFile(staged, JSON.stringify({ stamp: report.stamp, environment, metrics }, null, 2) + '\n');
  await rename(staged, path);
}

function hostCpu() {
  const cores = cpus();
  return {
    logicalCores: cores.length,
    idle: cores.reduce((sum, { times }) => sum + times.idle, 0),
    total: cores.reduce((sum, { times }) => sum + Object.values(times).reduce((a, b) => a + b, 0), 0),
  };
}

async function checkManifest(base, path) {
  const { generated } = JSON.parse(await readFile(path, 'utf8'));
  if (!generated) throw new Error(`The expected manifest has no generated timestamp: ${path}`);
  const response = await fetch(new URL('/api/status', base), { signal: AbortSignal.timeout(5000), redirect: 'error' });
  if (!response.ok) throw new Error(`QA server returned HTTP ${response.status} for /api/status`);
  const { tiles } = await response.json();
  if (tiles?.sources?.[0]?.generated !== generated) {
    throw new Error(`The QA server's primary bake does not match ${path}`);
  }
}

export async function run(args) {
  if (args.includes('--help')) { console.log(HELP); return 0; }
  const config = options(args);
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const folder = resolve(config.out, stamp);
  await mkdir(folder, { recursive: true });
  const report = { stamp, base: config.base, sceneConfig: SCENE_CONFIG, visualTolerance: VISUAL_TOLERANCE,
    pages: [], warnings: [] };
  const before = hostCpu();
  let browser;
  try {
    if (config['expect-manifest']) await checkManifest(config.base, config['expect-manifest']);
    report.browser = await findBrowser(config.browser);
    const response = await fetch(new URL('/client/qa/shaders.html', config.base), {
      method: 'HEAD', signal: AbortSignal.timeout(5000), redirect: 'error',
    });
    if (!response.ok) throw new Error(`QA server returned HTTP ${response.status} for shaders.html`);
    const { transport, software } = config;
    browser = await startBrowser(report.browser, { transport, software });
    for (const kind of ['shaders', 'scenes']) {
      try { report.pages.push(await runPage(browser.client, folder, kind, config)); }
      catch (error) { report.pages.push({ kind, failure: error.message, entries: [], captures: [] }); }
    }
  } catch (error) {
    report.failure = error.message;
    report.browserDiagnostics = error.diagnostics;
  } finally {
    if (browser) {
      try { await browser.close(); }
      catch (error) { report.failure ??= `Profile cleanup failed: ${error.message}`; }
      report.browserDiagnostics = browser.diagnostics();
    }
  }
  try { await visualChecks(report, folder, config.updateGoldens); }
  catch (error) { report.failure ??= `Golden image update failed: ${error.message}`; }
  try { await updatePerformance(report, resolve(config.out)); }
  catch (error) { report.warnings.push({ kind: 'performance', message: `Unable to save timings: ${error.message}` }); }
  const after = hostCpu(), total = after.total - before.total;
  report.host = { logicalCores: after.logicalCores,
    cpuBusyPercent: total > 0 ? 100 * (1 - (after.idle - before.idle) / total) : null };
  await writeFile(join(folder, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  report.pages.forEach(summary);
  for (const warning of report.warnings) {
    const detail = warning.message ?? `${warning.metric} rose from ${warning.before.toFixed(2)} to ${warning.after.toFixed(2)}`;
    console.warn(`Warning${warning.id ? ` (${warning.id})` : ''}: ${detail}`);
  }
  if (report.failure) console.error(report.failure);
  else if (report.browserDiagnostics?.failure) console.error(`Browser: ${report.browserDiagnostics.failure}`);
  console.log(`Report: ${folder}`);
  return report.failure || report.browserDiagnostics?.failure ? 1 : exitCode(report.pages);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await run(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
