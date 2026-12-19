import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { findBrowser, startBrowser } from '../../tools/qa/browser.mjs';
import { createGameServer } from '../../server/server.mjs';
import { project, tileOf } from '../../shared/geo.js';

const phase = process.argv[2];
if (!['before', 'after'].includes(phase)) throw new Error('Usage: node client/render/capture-light.mjs before|after [browser executable]');
const out = new URL(`./.wave4-captures/${phase}/`, import.meta.url);
await mkdir(out, { recursive: true });

const camoes = [38.7107, -9.1432, -0.65, -0.10];
const alfama = [38.71099, -9.12796, 2.40, -0.06];
const liberdade = [38.72069, -9.14566, -2.50, -0.10];
const cases = [
  ['camoes-dec-golden', camoes, '2026-12-04', 16 + 41 / 60],
  ['camoes-jun-morning', camoes, '2026-06-14', 8.5],
  ['camoes-jun-afternoon', camoes, '2026-06-14', 17.5],
  ['camoes-jun-shadow-am', camoes, '2026-06-14', 10],
  ['camoes-jun-shadow-pm', camoes, '2026-06-14', 16],
  ['alfama-shadow', alfama, '2026-06-14', 16],
  ['liberdade-trees', liberdade, '2026-06-14', 16],
  ['camoes-night', camoes, '2026-12-04', 22],
];
const report = { phase, viewport: [1280, 720], quality: 'high', entries: [], captures: [] };
const { server, close: closeServer } = await createGameServer({ tiles: ['data/tiles-v2'] });
if (phase === 'before') {
  const baseline = '70d4497';
  const files = ['render/settings.js', 'render/shadows.js', 'sky/atmosphere.js', 'sky/clouds.js',
    'sky/display.js', 'sky/plugin.js', 'sky/weather.js'];
  const sources = new Map(files.map(file => {
    const bytes = execFileSync('git', ['show', `${baseline}:client/${file}`],
      { cwd: fileURLToPath(new URL('../../', import.meta.url)) });
    return [`/client/${file}`, bytes];
  }));
  const serve = server.listeners('request')[0];
  server.removeListener('request', serve);
  server.on('request', (request, response) => {
    const bytes = sources.get(request.url.split('?', 1)[0]);
    if (!bytes) return serve(request, response);
    response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }).end(bytes);
  });
  report.baseline = baseline;
}
let browser;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  browser = await startBrowser(await findBrowser(process.argv[3]));
  const { client } = browser;
  report.browser = await client.send('Browser.getVersion');
  report.gpu = (await client.send('SystemInfo.getInfo')).gpu.devices;
  const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => client.send(method, params, { sessionId, timeout: 35000 });
  client.on('event', event => {
    if (event.sessionId !== sessionId) return;
    if (event.method === 'Runtime.exceptionThrown') {
      report.entries.push(event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text);
    } else if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error' &&
        !event.params.entry.text.includes('404')) {
      report.entries.push(event.params.entry);
    } else if (event.method === 'Runtime.consoleAPICalled') {
      const { args, type } = event.params;
      if (['warning', 'error'].includes(type) || args[0]?.value === 'SELFTEST OK') {
        report.entries.push(args.map(arg => arg.value ?? arg.description).join(' '));
      }
    }
  });
  for (const domain of ['Page', 'Runtime', 'Log']) await send(`${domain}.enable`);
  const evaluate = async expression => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await send('Emulation.setDeviceMetricsOverride', {
    width: report.viewport[0], height: report.viewport[1], deviceScaleFactor: 1, mobile: false,
  });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    localStorage.setItem('portugal.settings.v2', JSON.stringify({
      quality: 'high', day: '2026-12-04', muted: true
    }));
  ` });
  await send('Page.navigate', { url: base + '/client/?manual=1' });
  const startup = Date.now() + 25000;
  while (!await evaluate('Boolean(window.__game)')) {
    if (Date.now() > startup) throw new Error('Game did not initialize');
    await delay(250);
  }
  for (const [id, [lat, lon, yaw, pitch], day, hour] of cases) {
    const tile = `0/0/${tileOf(0, ...project(0, lon, lat)).join('/')}`;
    const response = await fetch(`${base}/tiles/${tile}.bin`, { method: 'HEAD' });
    if (!response.ok) throw new Error(`${id}: missing L0 tile ${tile}`);
    await evaluate(`
      __game.teleport(${lat}, ${lon});
      __game.player.yaw = ${yaw};
      __game.player.pitch = ${pitch};
      {
        const date = document.querySelector('#sky-date');
        date.value = ${JSON.stringify(day)};
        date.dispatchEvent(new Event('change'));
      }
      __game.setTime(${hour});
    `);
    const deadline = Date.now() + 45000;
    let metrics;
    do {
      metrics = await evaluate(`(() => {
        __game.step();
        const game = __game;
        const visible = [...game.world.adapter.visibleTiles()].filter(tile => tile.level === 0 && !tile.sea);
        const stats = game.stats();
        return { visible: visible.length, requiredTile: visible.some(tile => tile.key === ${JSON.stringify(tile)}),
          spawning: game.player.spawning, pending: stats.pending };
      })()`);
      if (Date.now() > deadline) throw new Error(`${id}: tiles did not settle: ${JSON.stringify(metrics)}`);
      if (metrics.spawning || !metrics.requiredTile || metrics.pending) await delay(100);
    } while (metrics.spawning || !metrics.requiredTile || metrics.pending);
    // Let the deterministic 24 s weather transition finish while civil time is paused.
    await evaluate('__game.step(25, 1)');
    for (let frame = 0; frame < 20; frame++) await evaluate('__game.step()');
    const details = await evaluate(`({
      frame: __game.stats(),
      render: __game.plugins.find(plugin => plugin.id === 'render')?.selftest(),
      sky: __game.plugins.find(plugin => plugin.id === 'sky')?.selftest(),
      casts: [...__game.world.adapter.visibleTiles()].reduce((counts, tile) => {
        if (tile.level === 0) tile.node.traverse(object => {
          if (object.isMesh && object.visible && object.castShadow) {
            const key = object.userData.meshKey ?? object.material.name ?? 'mesh';
            const prefix = key.split('.')[0];
            counts[prefix] = (counts[prefix] ?? 0) + 1;
          }
        });
        return counts;
      }, {})
    })`);
    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    const file = `${id}.png`;
    await writeFile(new URL(file, out), Buffer.from(data, 'base64'));
    report.captures.push({ id, day, hour, lat, lon, yaw, pitch, ...metrics, ...details, file });
    console.log(id, details.render?.passes);
  }
  for (const id of ['sky', 'render']) {
    const firstLog = report.entries.length;
    await send('Page.navigate', { url: `${base}/client/${id}/preview.html?selftest=1&tiles=1` });
    const deadline = Date.now() + 45000;
    while (!report.entries.slice(firstLog).some(entry => typeof entry === 'string' && entry.startsWith('SELFTEST OK'))) {
      if (Date.now() > deadline) throw new Error(`${id} preview did not report SELFTEST OK`);
      await delay(250);
    }
    const { data } = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
    await writeFile(new URL(`${id}-preview.png`, out), Buffer.from(data, 'base64'));
  }
} catch (error) {
  report.failure = error.message;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (browser) {
    report.diagnostics = browser.diagnostics();
    await browser.close().catch(error => console.error(error.message));
  }
  await closeServer();
  await writeFile(new URL('report.json', out), JSON.stringify(report, null, 2) + '\n');
}
