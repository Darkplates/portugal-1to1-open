import { cpus } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { timingSummary } from '../../../client/engine/bench.js';
import { findBrowser, startBrowser } from '../browser.mjs';
import { FLIGHT, PLACES, SCENE } from '../../../test/engine/profile-routes.mjs';

const { values } = parseArgs({ options: {
  base: { type: 'string' }, browser: { type: 'string' }, frames: { type: 'string', default: '600' },
} });
const frames = Number(values.frames);
if (!values.base || !Number.isInteger(frames) || frames < 2) {
  throw new Error('Usage: node tools/qa/browser-checks/profile-browser.mjs --base http://localhost:<port> [--browser <path>] [--frames 600]');
}

function busySince(start) {
  let busy = 0, total = 0;
  for (const [i, { times }] of cpus().entries()) {
    for (const [kind, ms] of Object.entries(times)) {
      const elapsed = ms - start[i].times[kind];
      total += elapsed;
      if (kind !== 'idle') busy += elapsed;
    }
  }
  return total ? 100 * busy / total : null;
}

function selfTime({ nodes, samples, timeDeltas }) {
  const names = new Map(nodes.map(({ id, callFrame }) => [id, callFrame.functionName || '(anonymous)']));
  const times = new Map();
  for (const [i, id] of samples.entries()) {
    const name = names.get(id);
    times.set(name, (times.get(name) ?? 0) + timeDeltas[i] / 1_000);
  }
  const totals = [...times].sort((a, b) => b[1] - a[1]);
  return { gcSampledMs: times.get('(garbage collector)') ?? 0, hottest: totals.slice(0, 20) };
}

async function traceGC(client, pageId, run) {
  // The trace contains nested V8 GC events. MajorGC/MinorGC are the outer
  // synchronous pause spans. Match the top-level page's renderer main thread.
  let complete;
  const ready = new Promise(resolve => { complete = resolve; });
  const listener = event => {
    if (event.method === 'Tracing.tracingComplete') complete(event.params.stream);
  };
  client.on('event', listener);
  let result, runError;
  try {
    await client.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReturnAsStream' });
    try { result = await run(); } catch (error) { runError = error; }
    await client.send('Tracing.end');
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('CDP trace did not complete')), 10_000);
    });
    const handle = await Promise.race([ready, deadline]).finally(() => clearTimeout(timer));
    let text = '';
    try {
      for (let eof = false; !eof;) {
        const part = await client.send('IO.read', { handle, size: 512 * 1024 });
        text += part.base64Encoded ? Buffer.from(part.data, 'base64').toString('utf8') : part.data;
        eof = part.eof;
      }
    } finally { await client.send('IO.close', { handle }); }
    if (runError) throw runError;
    const { traceEvents } = JSON.parse(text);
    const frame = traceEvents.flatMap(event => event.args?.data?.frames ?? [])
      .find(frame => frame.frame === pageId && Number.isInteger(frame.processId));
    const main = traceEvents.find(event => event.name === 'thread_name' &&
      event.args?.name === 'CrRendererMain' && event.pid === frame?.processId);
    const pauses = main ? traceEvents.filter(event => event.pid === main.pid && event.tid === main.tid &&
      event.ph === 'X' && (event.name === 'MinorGC' || event.name === 'MajorGC'))
      .map(event => event.dur / 1_000) : [];
    return { ...result, gcPauses: main ? { count: pauses.length, ms: timingSummary(pauses) } : null };
  } finally { client.off('event', listener); }
}

async function motion(game, route, frames) {
  const intervals = [];
  const key = 'KeyW';
  const next = () => new Promise(resolve => requestAnimationFrame(resolve));
  const { player } = game;
  const e = player.e, n = player.n;
  player.yaw = route.yaw;
  player.pitch = 0;
  if (route.speed) {
    player.h = route.height;
    player.mode = 'fly';
    player.flySpeed = route.speed;
    player.spawning = false;
  }
  game.profile?.start();
  player.keys.add(key);
  try {
    let prior = await next();
    const deadline = prior + 60_000;
    for (let i = 0; i < frames && prior < deadline; i++) {
      const now = await next();
      intervals.push(now - prior);
      prior = now;
    }
  } finally { player.keys.delete(key); }
  return { intervals, movedMeters: Math.hypot(player.e - e, player.n - n),
    profile: game.profile?.stop(), stats: game.stats() };
}

const browser = await startBrowser(await findBrowser(values.browser));
try {
  console.log(JSON.stringify({ date: new Date().toISOString(), scene: SCENE, cpu: cpus()[0].model,
    logicalCPUs: cpus().length, browser: await browser.client.send('Browser.getVersion') }));
  for (const quality of ['high', 'ultra']) {
    const { targetId } = await browser.client.send('Target.createTarget', { url: 'about:blank' });
    try {
      const { sessionId } = await browser.client.send('Target.attachToTarget', { targetId, flatten: true });
      const send = (method, params, timeout) => browser.client.send(method, params, { sessionId, timeout });
      const evaluate = async (expression, timeout = 15_000) => {
        const { result, exceptionDetails } = await send('Runtime.evaluate',
          { expression, awaitPromise: true, returnByValue: true }, timeout);
        if (exceptionDetails) throw new Error(result.description ?? exceptionDetails.text);
        return result.value;
      };
      await send('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1440, deviceScaleFactor: 1, mobile: false });
      const prefs = JSON.stringify({ ...SCENE, quality, renderScale: 1, muted: true });
      await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `localStorage.setItem('portugal.settings.v2', ${JSON.stringify(prefs)})`,
      });
      const url = new URL('/client/?profile=1', values.base);
      const { frameId, errorText } = await send('Page.navigate', { url: url.href });
      if (errorText) throw new Error(errorText);
      async function waitFor(expression, detail) {
        const deadline = Date.now() + 90_000;
        while (Date.now() < deadline) {
          if (await evaluate(expression).catch(() => false)) return;
          await delay(250);
        }
        throw new Error(`Timed out: ${detail}`);
      }
      async function go({ lat, lon, yaw, speed }) {
        await evaluate(`__game.teleport(${lat},${lon}); __game.player.yaw = ${yaw};
          ${speed ? '__game.player.mode = "fly"; __game.player.spawning = false; __game.player.h = 70;' : ''}`);
        await waitFor(`__game.world.streamReady && !__game.player.spawning`, `tile stream at ${lat}, ${lon}`);
      }
      await waitFor('Boolean(window.__game)', 'game boot');
      await send('Profiler.enable');
      async function record(route) {
        return traceGC(browser.client, frameId, async () => {
          await send('Profiler.start');
          let run, profileTotals;
          try { run = await evaluate(`(${motion})(__game,${JSON.stringify(route)},${frames})`, 180_000); }
          finally { const { profile } = await send('Profiler.stop'); profileTotals = selfTime(profile); }
          return { ...run, profileTotals };
        });
      }

      for (const place of PLACES) {
        await go(place);
        const benchPose = { ...place, height: await evaluate('__game.player.h + __game.player.eye'), pitch: 0 };
        // Two identical stops keep the legacy bench API usable at baseline.
        const bench = await evaluate(`__game.bench(${JSON.stringify([benchPose, benchPose])}, {framesPerLeg: 60})`, 180_000);
        delete bench.samples;
        await go(place);
        const loadStart = cpus();
        output('walk', place.id, await record(place), loadStart, bench);
      }
      await go(FLIGHT);
      const loadStart = cpus();
      output('fly-200kmh', 'tejo', await record(FLIGHT), loadStart);

      function output(mode, place, run, loadStart, bench) {
        const { intervals, ...rest } = run;
        const load = busySince(loadStart);
        if (rest.profile) delete rest.profile.samples;
        console.log(JSON.stringify({ quality, place, mode, load, frames: intervals.length, requestedFrames: frames, bench, ...rest,
          frameMs: timingSummary(intervals), over50Ms: intervals.filter(ms => ms > 50).length }));
      }
    } finally { await browser.client.send('Target.closeTarget', { targetId }).catch(() => {}); }
  }
} finally { await browser.close(); }
