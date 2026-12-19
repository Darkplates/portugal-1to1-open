import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createGameServer } from '../../../server/server.mjs';
import { findBrowser, startBrowser } from '../browser.mjs';

const tiles = process.argv[2] ?? 'data/tiles-v4';
const executable = process.argv[3];
let game, browser;
try {
  browser = await startBrowser(await findBrowser(executable));
  game = await createGameServer({ tiles: [tiles] });
  game.server.listen(0, '127.0.0.1');
  await once(game.server, 'listening');
  const { port } = game.server.address();
  const { client } = browser;
  for (const suffix of ['', '&tiles=1']) {
    const url = `http://127.0.0.1:${port}/events/preview.html?selftest=1${suffix}`;
    const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
    try {
      const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
      await client.send('Page.navigate', { url }, { sessionId });
      const timeout = performance.now() + 40_000;
      let report;
      while (!report && performance.now() < timeout) {
        const { result } = await client.send('Runtime.evaluate',
          { expression: 'window.__eventsQA', returnByValue: true }, { sessionId, timeout: 1_500 });
        report = result?.value;
        if (!report) await delay(200);
      }
      if (!report?.ok) throw new Error(report ? JSON.stringify(report) : `Preview self-test timed out at ${url}`);
      console.table(report.cases);
    } finally {
      await client.send('Target.closeTarget', { targetId }).catch(() => {});
    }
  }
} catch (error) {
  console.error(error.message);
  if (error.diagnostics?.cleanup) console.error(error.diagnostics.cleanup);
  process.exitCode = 1;
} finally {
  try { await game?.close(); }
  finally { await browser?.close(); }
}
