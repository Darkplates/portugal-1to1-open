import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BENCHMARK_SITES } from '../sites.js';
import { createGameServer } from '../../../server/server.mjs';
import { findBrowser, startBrowser } from '../../../tools/qa/browser.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const args = parseArgs({ options: {
  browser: { type: 'string' },
  baseline: { type: 'string', default: '0b8c4abc78445b2b65a7b7050c2a8d4e6605a23f' },
} }).values;
if (!/^[\da-f]{7,40}$/.test(args.baseline)) throw new Error('Provide a hexadecimal baseline commit ID');

async function capture(browser, base, site, before, output) {
  const { client } = browser;
  const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
  const file = `${site}-${before ? 'before' : 'after'}.png`;
  try {
    const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => client.send(method, params, { sessionId, timeout: 15_000 });
    let requestError;
    const logs = [];
    async function record(event) {
      if (event.sessionId !== sessionId) return;
      if (event.method === 'Runtime.exceptionThrown') {
        const detail = event.params.exceptionDetails;
        logs.push(detail.exception?.description ?? detail.text);
      }
      if (event.method !== 'Fetch.requestPaused') return;
      const { request, requestId } = event.params;
      try {
        const name = new URL(request.url).pathname.match(/^\/client\/ocean-pre-wave5\/([a-z]+\.js)$/)?.[1];
        if (!name) throw new Error('Unexpected baseline module path');
        const bytes = execFileSync('git', ['show', `${args.baseline}:client/ocean/${name}`], { cwd: root });
        await send('Fetch.fulfillRequest', { requestId, responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: bytes.toString('base64') });
      } catch (error) {
        requestError = error;
        await send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {});
      }
    }
    client.on('event', record);
    try {
      await Promise.all(['Runtime.enable', 'Page.enable'].map(method => send(method)));
      if (before) await send('Fetch.enable', { patterns: [{ urlPattern: `${base}/client/ocean-pre-wave5/*` }] });
      await send('Emulation.setDeviceMetricsOverride', { width: 2560, height: 1440, deviceScaleFactor: 1, mobile: false });
      const url = `${base}/client/ocean/preview.html?site=${site}&benchmark=1&baseline=${Number(before)}`;
      const navigation = await send('Page.navigate', { url });
      if (navigation.errorText) throw new Error(navigation.errorText);
      const deadline = Date.now() + 55_000;
      while (Date.now() < deadline) {
        if (requestError) throw requestError;
        if (logs.length) throw new Error(logs.join('\n'));
        const { result } = await send('Runtime.evaluate', { expression: 'window.__oceanPreview', returnByValue: true });
        if (result.value?.error) throw new Error(result.value.error);
        if (result.value) {
          const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
          await writeFile(join(output, file), Buffer.from(data, 'base64'));
          return { ...result.value, revision: before ? args.baseline : 'workspace', screenshot: file };
        }
        await pause(125);
      }
      throw new Error('Ocean preview did not finish in 55 seconds');
    } finally { client.off('event', record); }
  } finally { await client.send('Target.closeTarget', { targetId }).catch(() => {}); }
}

const game = await createGameServer({ root, tiles: [join(root, 'data/tiles-v2')] });
let browser;
try {
  game.server.listen(0, '127.0.0.1');
  await once(game.server, 'listening');
  browser = await startBrowser(await findBrowser(args.browser));
  const output = await mkdtemp(fileURLToPath(new URL('./.wave5-captures-', import.meta.url)));
  const base = `http://127.0.0.1:${game.server.address().port}`;
  const report = { browser: browser.diagnostics(), viewport: [2560, 1440], results: [] };
  for (const site of BENCHMARK_SITES) {
    for (const before of [true, false]) {
      const result = await capture(browser, base, site, before, output)
        .catch(error => ({ site, before, error: error.message }));
      report.results.push(result);
      console.log(result);
    }
  }
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
  console.log(output);
  if (report.results.some(result => result.error || !result.gpuSamples)) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  if (error.diagnostics?.cleanup) console.error(error.diagnostics.cleanup);
  process.exitCode = 1;
} finally {
  try { await browser?.close(); }
  finally { await game.close(); }
}
