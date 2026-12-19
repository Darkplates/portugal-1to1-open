// Architect probe: teleport like capture.mjs (regression mode), log the tile stream each second.
// Usage: node tools/qa/stream-probe.mjs <repoRoot> <baseUrl> <cameras.json> <name> [seconds]
// PROFILE=1 adds a CPU profile summary; PROGRAMS=1 counts linked WebGL programs by SHADER_NAME and defines.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
const [root, base, camsFile, name, secondsArg = '60'] = process.argv.slice(2);
const imp = p => import(pathToFileURL(join(root, p)));
const { findBrowser, startBrowser } = await imp('tools/qa/browser.mjs');
const { SETTINGS_KEY } = await imp('client/engine/settings.js');
const shot = JSON.parse(readFileSync(camsFile, 'utf8')).find(c => c.name === name);
const browser = await startBrowser(await findBrowser());
const client = browser.client;
try {
  const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (m, p = {}, timeout = 90_000) => client.send(m, p, { sessionId, timeout });
  const evaluate = async (expression, timeout = 90_000) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeout);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const prefs = { day: shot.date, hour: 12, timeScale: 0, weather: shot.weather, quality: 'high', renderScale: 1, fov: 67, muted: true };
  await send('Page.enable'); await send('Page.bringToFront');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem(${JSON.stringify(SETTINGS_KEY)}, ${JSON.stringify(JSON.stringify(prefs))});` });

  if (process.env.PROGRAMS) await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const P = WebGL2RenderingContext.prototype, src = new WeakMap(), att = new WeakMap(), rec = window.__programs = [];
    const ss = P.shaderSource; P.shaderSource = function (sh, s) { src.set(sh, s); return ss.call(this, sh, s); };
    const as = P.attachShader; P.attachShader = function (pr, sh) { (att.get(pr) ?? att.set(pr, []).get(pr)).push(sh); return as.call(this, pr, sh); };
    const il = P.getProgramInfoLog; P.getProgramInfoLog = function (pr) { const t = performance.now(); const r = il.call(this, pr);
      const shaders = att.get(pr) ?? []; const text = shaders.map(sh => src.get(sh) ?? '').join('\\n');
      const name = (text.match(/#define SHADER_NAME ([^\\n]+)/) ?? [])[1] ?? '?';
      const defs = [...new Set([...text.matchAll(/#define (L[A-Z_]+|OCEAN[A-Z_]*|CLIFF[A-Z_]*|USE_INSTANCING\\b|USE_MAP\\b)/g)].map(m => m[1]))].sort().join(',');
      let h = 0; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
      rec.push({ ms: performance.now() - t, name, defs, len: text.length, h, text: name === 'gnd.terrain' ? text : '' }); return r; };
  })();` });
  await send('Page.navigate', { url: base });
  for (let i = 0; i < 120; i++) { if (await evaluate('typeof window.__game?.teleport === "function"')) break; await delay(500); }
  await evaluate(`(async () => { const g = __game; await g.teleport(${shot.lat}, ${shot.lon}, { exact: true, mode: ${JSON.stringify(shot.mode)}, h: ${shot.h} });
    g.setTime(${shot.time}); Object.assign(g.player, ${JSON.stringify({ mode: shot.mode, h: shot.h, yaw: shot.yaw, pitch: shot.pitch })}); })()`);
  if (process.env.PROFILE) { await send('Profiler.enable'); await send('Profiler.setSamplingInterval', { interval: 1000 }); await send('Profiler.start'); }
  const log = await evaluate(`(async () => {
    const g = __game, w = g.world, start = performance.now(), out = [];
    let next = 0;
    while (performance.now() - start < ${+secondsArg * 1000}) {
      g.step(1, 0);
      const t = performance.now() - start;
      if (t >= next) {
        next += 1000;
        const vis = [...w.adapter.visibleTiles()];
        const s = w.stats();
        const notReady = vis.filter(tile => !tile.sea && (tile.quality !== w.quality || tile.baseOnly)).map(tile => tile.key);
        out.push({ t: Math.round(t / 100) / 10, pending: s.pending, queued: w.pool.queued, ready: w.streamReady,
          landL0: vis.filter(tile => tile.level === 0 && !tile.sea).length, vis: s.visibleTiles, cached: s.tiles,
          notReady: notReady.length, nr: notReady.slice(0, 4).join(' '), fv: s.startup?.firstVisibleL0Ms });
        if (w.streamReady && s.pending === 0 && out.at(-1).landL0 > 0 && out.length > 3) break;
      }
      await new Promise(r => setTimeout(r, 30));
    }
    return out;
  })()`, (+secondsArg + 30) * 1000);
  for (const row of log) console.log(JSON.stringify(row));
  if (process.env.PROGRAMS) {
    const rec = await evaluate('window.__programs');
    console.log('programs linked', rec.length, 'total ms', rec.reduce((a, r) => a + r.ms, 0).toFixed(0));
    const { writeFileSync } = await import('node:fs');
    rec.filter(r => r.text).forEach((r, i) => writeFileSync(`logs/prog-${i}-${r.defs.includes('VOLCANIC') ? 'v' : 't'}.glsl`, r.text));
    const g = new Map(); for (const r of rec) { const k = r.name + ' | ' + r.defs; const e = g.get(k) ?? { n: 0, ms: 0, len: 0, hs: new Set() }; e.n++; e.ms += r.ms; e.len = Math.max(e.len, r.len); e.hs.add(r.h); g.set(k, e); }
    for (const [k, e] of [...g].sort((a, b) => b[1].ms - a[1].ms)) console.log(e.ms.toFixed(0).padStart(7), 'ms', String(e.n).padStart(3), 'progs', String(e.hs.size).padStart(3), 'uniq', String(e.len).padStart(6), 'chars', k);
  }
  if (process.env.PROFILE) {
    const { profile } = await send('Profiler.stop', {}, 120_000);
    const byId = new Map(profile.nodes.map(n => [n.id, n]));
    const self = new Map();
    const dt = profile.timeDeltas; 
    profile.samples.forEach((id, i) => { self.set(id, (self.get(id) ?? 0) + (dt[i + 1] ?? 0)); });
    const agg = new Map();
    for (const [id, us] of self) { const f = byId.get(id).callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`; agg.set(k, (agg.get(k) ?? 0) + us); }
    console.log('--- top self time (ms)');
    for (const [k, us] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log((us / 1000).toFixed(0).padStart(7), k);
    // inclusive time by function: walk parents
    const parent = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
    const incl = new Map();
    for (const [id, us] of self) { const seen = new Set(); for (let x = id; x != null; x = parent.get(x)) { const f = byId.get(x).callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`; if (seen.has(k)) continue; seen.add(k); incl.set(k, (incl.get(k) ?? 0) + us); } }
    console.log('--- top inclusive (ms)');
    for (const [k, us] of [...incl].filter(([k]) => !k.startsWith('(root)') && !k.startsWith('(program)')).sort((a, b) => b[1] - a[1]).slice(0, 45)) console.log((us / 1000).toFixed(0).padStart(7), k);
  }
} finally { await browser.close(); }
