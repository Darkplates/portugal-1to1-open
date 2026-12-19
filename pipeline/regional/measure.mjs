import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { PLUGIN_PATHS } from '../../client/plugins.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { stats } from '../../shared/regional-data.js';

const root = new URL('../../', import.meta.url);
const [revision = 'a346537', tilesDir = 'data/tiles-v8'] = process.argv.slice(2);
const originals = new Map();
function original(path) {
  if (!originals.has(path)) originals.set(path,
    execFileSync('git', ['show', `${revision}:${path}`], { cwd: root, maxBuffer: 8 * 1024 ** 2 }));
  return originals.get(path);
}

const wavePaths = /^(?:client\/(?:ocean\/|workers\/|ground\/(?:coast-source|coastline|coastline-data)\.js$)|shared\/regional-data\.js$)/;

function importBytes(mode) {
  const paths = ['client/main.js', 'client/workers/tile-worker.js', 'client/ground/build.js',
    'client/buildings/build.js', 'client/props/build.js'];
  for (const path of Object.values(PLUGIN_PATHS)) for (const entry of ['plugin.js', 'build.js']) {
    const file = posix.join('client', path, entry);
    if (existsSync(new URL(file, root))) paths.push(file);
  }
  const visited = new Set();
  let raw = 0, gzip = 0;
  for (const path of paths) {
    if (visited.has(path)) continue;
    visited.add(path);
    const data = mode === 'before' || mode === 'wave' && !wavePaths.test(path)
      ? original(path) : readFileSync(new URL(path, root));
    raw += data.byteLength;
    gzip += gzipSync(data).byteLength;
    const source = data.toString('utf8');
    const imports = /^(?:import|export)\s+(?:(?:\{[^}]*\}|\*\s*(?:as\s+\w+)?|\w+(?:\s*,\s*\{[^}]*\})?)\s+from\s+)?['"](\.[^'"]+\.js)['"]/gm;
    for (const [, ref] of source.matchAll(imports)) paths.push(posix.join(posix.dirname(path), ref));
  }
  return { files: visited.size, raw, gzip };
}
console.log('Startup graph', { before: importBytes('before'), afterWave125: importBytes('wave'), workspace: importBytes('all'),
  oldLake: { raw: original('client/ocean/lake-outlines.js').byteLength, gzip: gzipSync(original('client/ocean/lake-outlines.js')).byteLength } });

const baseline = '?regionalBaseline', wave = '?regionalWave';
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const flag = [wave, baseline].find(flag => context.parentURL?.endsWith(flag));
    if (flag && specifier.startsWith('.')) {
      const { href } = new URL(specifier, context.parentURL);
      if (href.startsWith(root.href + 'client/') && !href.includes('?')) {
        return { url: href + flag, shortCircuit: true };
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    const flag = [wave, baseline].find(flag => url.endsWith(flag));
    if (!url.startsWith(root.href) || !flag) return next(url, context);
    const path = fileURLToPath(url.slice(0, -flag.length)).slice(fileURLToPath(root).length).replaceAll('\\', '/');
    const source = flag === wave && wavePaths.test(path) ? readFileSync(new URL(path, root)) : original(path);
    return { format: 'module', source, shortCircuit: true };
  },
});
let oldWorker, oldGround, oldOcean, oldTexture, worker, ground, ocean, texture;
const modules = flag => Promise.all(['workers/tile-worker', 'ground/build', 'ocean/build', 'ground/texture']
  .map(path => import(new URL(`client/${path}.js${flag}`, root))));
try {
  [[oldWorker, oldGround, oldOcean, oldTexture], [worker, ground, ocean, texture]] =
    await Promise.all([modules(baseline), modules(wave)]);
} finally {
  hooks.deregister();
}

const percentile = (samples, p) => +samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * p) - 1].toFixed(3);
for (const [site, key] of [['Espichel', '0/0/-186/-271'], ['Piedade', '0/0/-93/-562']]) {
  const tile = decodeTile(gunzipSync(readFileSync(`${tilesDir}/${key}.bin.gz`)));
  const request = { ...tile, key, quality: 'high', baseOnly: true };
  const timing = {}, preparers = [['ocean', ocean]];
  await worker.prepareTileBuilders(tile, preparers, undefined, timing);
  const firstPrepare = timing.prepare;
  const variants = [
    { payload: oldWorker.buildTilePayload, modules: { ground: oldGround, plugins: { ocean: oldOcean.build } },
      bitmap: oldTexture.rasterGroundColors, timings: [], bitmapTimes: [] },
    { payload: worker.buildTilePayload, modules: { ground, plugins: { ocean: ocean.build }, adjustLakeTerrain: ocean.adjustLakeTerrain },
      bitmap: texture.rasterGroundColors, timings: [], bitmapTimes: [] },
  ];
  const cached = [];
  for (let i = 0; i < 80; i++) {
    for (const variant of i % 2 ? variants.toReversed() : variants) {
      const start = performance.now();
      if (variant === variants[1]) await worker.prepareTileBuilders(tile, preparers, undefined, timing);
      const payload = await variant.payload(request, tile, variant.modules);
      const built = performance.now();
      variant.bitmap(tile, 512);
      const end = performance.now();
      if (i === 0) {
        variant.triangles = payload.meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
        if (variant === variants[1]) variant.firstCachedBuild = built - start;
      }
      if (i >= 20) {
        variant.timings.push(built - start);
        variant.bitmapTimes.push(end - start);
        if (variant === variants[1]) cached.push(timing.prepare);
      }
    }
  }
  console.log(site, key, 'first prepare', firstPrepare, 'prepare p50/p95', [percentile(cached, 0.5), percentile(cached, 0.95)], 'cache', stats(),
    variants.map(({ timings, bitmapTimes, triangles, firstCachedBuild }) => ({
      triangles, firstCachedBuild, p50: percentile(timings, 0.5), p95: percentile(timings, 0.95),
      withBitmapP95: percentile(bitmapTimes, 0.95),
    })));
}

for (const key of ['0/0/-215/-66', '0/0/-146/-260']) {
  const tile = decodeTile(gunzipSync(readFileSync(`${tilesDir}/${key}.bin.gz`)));
  if (!isDeepStrictEqual(oldOcean.build(tile), ocean.build(tile))) throw new Error(`Coarse Ocean fallback changed on ${key}`);
  console.log(`Exact baseline Ocean fallback: ${key}`);
}

for (const key of ['4/0/-67/67', '0/0/116/-308', '0/3/1/-5']) {
  const tile = decodeTile(gunzipSync(readFileSync(`${tilesDir}/${key}.bin.gz`)));
  await ocean.prepare(tile);
  const before = oldGround.buildWater(tile), after = ground.buildWater(tile);
  if (!isDeepStrictEqual(before, after)) throw new Error(`Lake water mesh changed on ${key}`);
  console.log(`Exact baseline lake mesh: ${key} (${after.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0)} triangles)`);
}
