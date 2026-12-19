import { once } from 'node:events';
import { createGameServer } from '../../../server/server.mjs';
import { findBrowser, startBrowser } from '../browser.mjs';
import { scenes } from '../../../client/audio/profile.js';

function waitFor(client, method, sessionId) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      client.off('event', event);
      reject(new Error(`Timed out waiting for ${method}`));
    }, 10_000);
    function event(message) {
      if (message.method !== method || message.sessionId !== sessionId) return;
      clearTimeout(timer);
      client.off('event', event);
      resolve(message.params);
    }
    client.on('event', event);
  });
}

function sampleSummary(values) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const total = values.reduce((sum, value) => sum + value, 0);
  return { samples: values.length, totalMs: +(total / 1000).toFixed(3),
    p95Ms: +(values[Math.ceil(0.95 * values.length) - 1] / 1000).toFixed(4) };
}

async function capture(client, run) {
  const renders = [];
  function collect({ method, params }) {
    if (method !== 'Tracing.dataCollected') return;
    for (const event of params.value) {
      if (event.ph === 'X' && event.name === 'RealtimeAudioDestinationHandler::Render') renders.push(event);
    }
  }
  client.on('event', collect);
  try {
    await client.send('Tracing.start', { traceConfig: { includedCategories: ['webaudio'] }, transferMode: 'ReportEvents' });
    let result;
    try { result = await run(); }
    finally {
      await Promise.all([waitFor(client, 'Tracing.tracingComplete'), client.send('Tracing.end')]);
    }
    if (!renders.length) throw new Error('The browser emitted no Web Audio render slices');
    return {
      ...result,
      audioThreadCpu: sampleSummary(renders.map(event => event.tdur).filter(Number.isFinite)),
      audioCallbackElapsed: sampleSummary(renders.map(event => event.dur).filter(Number.isFinite)),
    };
  } finally {
    client.off('event', collect);
  }
}

const game = await createGameServer({ tiles: ['data/tiles-v4'] });
let browser;
try {
  game.server.listen(0, '127.0.0.1');
  await once(game.server, 'listening');
  browser = await startBrowser(await findBrowser(process.argv[2]));
  const { client } = browser;
  const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => client.send(method, params, { sessionId, timeout: 58_000 });
  const evaluate = async (expression, userGesture = false) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate',
      { expression, userGesture, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await send('Page.enable');
  await Promise.all([waitFor(client, 'Page.loadEventFired', sessionId),
    send('Page.navigate', { url: `http://127.0.0.1:${game.server.address().port}/api/status` })]);
  await evaluate("import('/audio/profile.js').then(module => { globalThis.profile = module; return true; })");
  for (const index of scenes.keys()) {
    await evaluate(`profile.createProfile(profile.scenes[${index}]).then(value => { globalThis.scenario = value; return true; })`);
    const result = await capture(client, () => evaluate(`profile.recordProfile(${index}, scenario)`, true));
    console.log(JSON.stringify(result));
  }
  console.log(await evaluate("import('/audio/plugin.js').then(module => module.selftest())"));
} catch (error) {
  console.error(error.message);
  if (error.diagnostics?.cleanup) console.error(error.diagnostics.cleanup);
  process.exitCode = 1;
} finally {
  try { await browser?.close(); }
  finally { await game.close(); }
}
