import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPlugins } from '../../client/engine/plugins.js';
import { createTileAdapter } from '../../client/engine/render.js';
import lisboa from '../../client/landmarks/lisboa/plugin.js';
import { percentile } from '../shared/paired-timing.mjs';
import { readRegaleira, terrainContext, tileWithTerrain } from './w252-terrain.mjs';

const baseline = 'eef27dc';

async function baselinePlugin() {
  const repo = new URL('../../', import.meta.url);
  const path = 'client/landmarks/lisboa/plugin.js';
  const tagged = new URL(path + '?w252-baseline', repo).href;
  const source = execFileSync('git', ['show', `${baseline}:${path}`], {
    cwd: fileURLToPath(repo), encoding: 'utf8',
  });
  const hook = registerHooks({
    load(url, ctx, next) {
      return url === tagged ? { format: 'module', source, shortCircuit: true } : next(url, ctx);
    },
  });
  try { return (await import(tagged)).default; }
  finally { hook.deregister(); }
}

async function variant(plugin) {
  const ctx = terrainContext();
  const plugins = await loadPlugins(ctx, {
    ids: [plugin.id],
    importer: () => ({ default: plugin }),
    warn: (_message, error) => { throw error; },
  });
  const adapter = await createTileAdapter(ctx, true, () => plugins);
  return { adapter, plugins, first: [], repeat: [] };
}

function showCycle({ adapter, first, repeat }, buffered, origin, report) {
  const tile = { ...buffered };
  adapter.mount(tile, origin);
  try {
    for (let i = 0; i <= 10; i++) {
      const start = performance.now();
      adapter.show(tile, true);
      const ms = performance.now() - start;
      if (report) (i === 0 ? first : repeat).push(ms);
      adapter.show(tile, false);
    }
  } finally { adapter.dispose(tile); }
}

async function run() {
  const decoded = readRegaleira();
  const origin = { e: decoded.originX, n: decoded.originY };
  const buffered = tileWithTerrain(decoded);
  const variants = [];
  try {
    variants.push(await variant(await baselinePlugin()));
    variants.push(await variant(lisboa));
    for (let i = -10; i < 50; i++) {
      for (const j of i % 2 ? [1, 0] : [0, 1]) showCycle(variants[j], buffered, origin, i >= 0);
    }
    const stats = values => ({ n: values.length, p50: percentile(values, .5), p95: percentile(values, .95) });
    for (const [i, { first, repeat }] of variants.entries()) {
      console.log(JSON.stringify({ variant: i === 0 ? baseline : 'W252', key: buffered.key,
        first: stats(first), repeat: stats(repeat) }));
    }
  } finally {
    for (const { adapter, plugins } of variants) {
      plugins.dispose();
      adapter.close();
    }
  }
}

if (!process.env.NODE_TEST_CONTEXT && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run();
}
