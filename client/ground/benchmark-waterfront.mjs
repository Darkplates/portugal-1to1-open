import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { registerHooks } from 'node:module';
import { serialize } from 'node:v8';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { measurePairedRound, percentile as samplePercentile, total, withArchivedRevision } from '../../test/shared/paired-timing.mjs';
import { WATERFRONT_BASELINE, WATERFRONT_CPU_RATIO_FLOOR, WATERFRONT_WALL_RATIO_LIMIT,
  waterfrontBuild } from '../../test/ground/waterfront-budget.mjs';
import { mergeTileMeshes } from '../workers/merge.js';
import { prepareWaterfront } from './waterfront-source.js';

const root = new URL('../../', import.meta.url);
const controls = [
  ['Ribeira', '-79/319'], ['Ribeira das Naus', '-171/-208'], ['Cais do Sodre', '-172/-208'],
];

export async function measureWaterfrontBudget(reference, candidate, slowdown = 0) {
  const variants = [reference, candidate];
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  const batchSize = 6, pairsPerGroup = 6, groups = 11;
  for (let i = 0; i < 24; i++) {
    const order = i % 2 ? [candidate, reference] : variants;
    for (const { freshTile, run } of order) run(await freshTile());
  }
  const injection = { fraction: slowdown, target: 0, spent: 0 };
  await measurePairedRound(variants, samples, { batchSize, pairCount: groups * pairsPerGroup, injection });
  const comparisonSize = batchSize * pairsPerGroup;
  const groupRatios = [];
  for (let i = 0; i < samples[0].wall.length; i += comparisonSize) {
    const [before, after] = samples.map(({ wall }) => samplePercentile(wall.slice(i, i + comparisonSize), 0.50));
    groupRatios.push(after / before);
  }
  const [referenceStats, candidateStats] = samples.map(({ cpu, wall }) => ({
    cpuP50: samplePercentile(cpu, 0.50), cpuP95: samplePercentile(cpu, 0.95),
    wallP50: samplePercentile(wall, 0.50), wallP95: samplePercentile(wall, 0.95),
  }));
  return {
    wallRatio: samplePercentile(groupRatios, 0.50), cpuRatio: total(samples[1].cpu) / total(samples[0].cpu),
    wallRatioQuartiles: [samplePercentile(groupRatios, 0.25), samplePercentile(groupRatios, 0.75)],
    builds: samples[0].wall.length,
    addedWallPercent: slowdown ? 100 * slowdown * injection.spent / injection.target : 0,
    referenceStats, candidateStats,
  };
}

async function loadBuild(bytes, root) {
  const modules = await Promise.all(['client/ground/build.js', 'client/workers/merge.js', 'shared/tilecodec.js']
    .map(path => import(new URL(path, root))));
  return waterfrontBuild(bytes, Object.assign({}, ...modules));
}

async function withBuilds(bytes, revisions, callback) {
  const variants = [];
  async function load(index) {
    if (index === revisions.length) return callback(variants);
    const revision = revisions[index];
    const append = async checkout => {
      variants.push({ revision, checkout, ...await loadBuild(bytes, checkout) });
      return load(index + 1);
    };
    return revision === 'workspace' ? append(root) : withArchivedRevision(revision, 'pt-wf-', append);
  }
  return load(0);
}

async function compareFirstBuilds(revisions, [site, path], repeats, session) {
  const tile = `0/0/${path}`;
  const bytes = gunzipSync(readFileSync(new URL(`data/tiles-v7/${tile}.bin.gz`, root)));
  await withBuilds(bytes, revisions, async variants => {
    const batchSize = 8, warmups = 8;
    for (const variant of variants) {
      variant.cpu = [];
      variant.wall = [];
      variant.self = new Map();
      variant.digest = createHash('sha256').update(serialize(variant.run(await variant.freshTile()))).digest('hex');
    }
    for (let repeat = 0; repeat < warmups + repeats; repeat++) {
      const start = repeat % variants.length;
      const order = [...variants.slice(start), ...variants.slice(0, start)];
      if (Math.floor(repeat / variants.length) % 2) order.reverse();
      for (const variant of order) {
        const tiles = [];
        for (let i = 0; i < batchSize; i++) tiles.push(await variant.freshTile());
        const profiling = session && repeat >= warmups;
        if (profiling) await session.post('Profiler.start');
        const cpu = process.threadCpuUsage();
        for (const tile of tiles) {
          const wall = performance.now();
          variant.run(tile);
          if (repeat >= warmups) variant.wall.push(performance.now() - wall);
        }
        const { user, system } = process.threadCpuUsage(cpu);
        if (repeat >= warmups) variant.cpu.push((user + system) / 1000 / batchSize);
        if (profiling) {
          const { profile } = await session.post('Profiler.stop');
          const frames = new Map(profile.nodes.map(node => [node.id, node.callFrame]));
          for (let i = 0; i < profile.samples.length; i++) {
            const { functionName, url } = frames.get(profile.samples[i]);
            const file = url.startsWith(variant.checkout.href) ? url.slice(variant.checkout.href.length) : url;
            const name = file ? `${functionName || '(anonymous)'} (${file})` : functionName;
            variant.self.set(name, (variant.self.get(name) ?? 0) + profile.timeDeltas[i]);
          }
        }
      }
    }
    const round = x => Math.round(x * 1000) / 1000;
    console.log(JSON.stringify({ site, tile, batchSize, repeats, warmups, variants: variants.map(variant => ({
      revision: variant.revision,
      digest: variant.digest,
      wallP50: round(samplePercentile(variant.wall, 0.50)),
      wallP95: round(samplePercentile(variant.wall, 0.95)),
      cpuP50: round(samplePercentile(variant.cpu, 0.50)),
      cpuP95: round(samplePercentile(variant.cpu, 0.95)),
      cpuMean: round(variant.cpu.reduce((sum, value) => sum + value, 0) / repeats),
      pairedWallRatios: Object.fromEntries(variants.filter(other => other !== variant).map(other => {
        const ratios = variant.cpu.map((_, i) => {
          const start = i * batchSize, end = start + batchSize;
          return samplePercentile(variant.wall.slice(start, end), 0.5) / samplePercentile(other.wall.slice(start, end), 0.5);
        });
        return [other.revision, round(samplePercentile(ratios, 0.5))];
      })),
      ...(session && { selfMsPerBuild: Object.fromEntries([...variant.self].sort((a, b) => b[1] - a[1])
        .map(([name, time]) => [name, round(time / (1000 * batchSize * repeats))])) }),
    })) }, null, 2));
  });
}

async function profileFirstBuilds(revision) {
  const bytes = gunzipSync(readFileSync(new URL('data/tiles-v7/0/0/-79/319.bin.gz', root)));
  await withBuilds(bytes, [revision], async ([{ run, freshTile }]) => {
    for (let i = 0; i < 260; i++) run(await freshTile());
  });
}

async function checkInjection([site, path]) {
  const bytes = gunzipSync(readFileSync(new URL(`data/tiles-v7/0/0/${path}.bin.gz`, root)));
  const build = await loadBuild(bytes, root);
  for (const fraction of [0, 0.06]) {
    const result = await measureWaterfrontBudget(build, build, fraction);
    const rejected = result.wallRatio > WATERFRONT_WALL_RATIO_LIMIT && result.cpuRatio > WATERFRONT_CPU_RATIO_FLOOR;
    console.log(JSON.stringify({ site, injected: fraction, rejected, ...result }));
    assert.equal(rejected, fraction > 0, `${site}: ${fraction * 100}% injection, ${result.wallRatio} wall, ${result.cpuRatio} CPU`);
  }
}

async function measureLegacyPhases(baseline = '64abe44') {
  const ground = new URL('./', import.meta.url).href;

  const flag = '?waterfrontBaseline';
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith(flag) && specifier.startsWith('.')) {
        const { href } = new URL(specifier, context.parentURL);
        if (href.startsWith(ground) && !href.includes('?')) return { url: href + flag, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.startsWith(ground)) return next(url, context);
      const original = url.endsWith(flag);
      const file = url.slice(ground.length, original ? -flag.length : undefined);
      const path = 'client/ground/' + file;
      let source = original
        ? execFileSync('git', ['show', `${baseline}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 ** 2 })
        : next(url, context).source.toString();
      const markers = {
        'terrain-breaks.js': [['shore', 'waterfront', 'waterfrontCells(tile, cells, step, sample)']],
        'terrain.js': [
          ['cuts', 'breaklines', 'level === 0 ? terrainBreaklines(tile, opts, n, size, sample) : undefined'],
          ['platforms', 'platforms', 'buildCoastalPlatforms(tile, size, cells, sample)'],
        ],
        'areas.js': [['{ points, indices }', 'triangulation', 'triangulateRings(area.rings)']],
      }[file];
      for (const [variable, phase, expression] of markers ?? []) {
        const line = `const ${variable} = ${expression};`;
        if (!source.includes(line)) throw new Error(`Missing benchmark marker in ${path}`);
        source = source.replaceAll(line, `const ${variable} = globalThis.measureWaterfront('${phase}', () => ${expression});`);
      }
      return { format: 'module', source, shortCircuit: true };
    },
  });
  const versions = [
    { name: baseline, api: await import('./build.js' + flag) },
    { name: 'workspace', api: await import('./build.js') },
  ];
  hooks.deregister();

  function geometry({ buildTerrain, buildAreas }, tile) {
    const opts = { level: 0, detail: 1, quality: 'high', waterfrontCollision: true };
    const { meshes, waterfrontCollision } = buildTerrain(tile, opts);
    return { meshes: meshes.filter(mesh => mesh.key !== 'gnd.platform'), waterfrontCollision, areas: buildAreas(tile, opts) };
  }

  const sites = [
    ['Ribeira', '-79/319'], ['Ribeira das Naus', '-171/-208'], ['Cais do Sodre', '-172/-208'],
    ['Gaia', '-79/318'], ['Aveiro', '-87/211'],
  ];
  const phases = ['waterfront', 'breaklines', 'platforms', 'terrain', 'triangulation', 'areaClip', 'roads', 'merge', 'total'];
  const percentile = (samples, p) => +samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * p) - 1].toFixed(3);
  let timings;
  globalThis.measureWaterfront = (phase, fn) => {
    const start = performance.now();
    const result = fn();
    timings[phase] = (timings[phase] ?? 0) + (performance.now() - start);
    return result;
  };

  function run({ buildTerrain, buildAreas, buildRoads }, tile) {
    const measure = globalThis.measureWaterfront;
    timings = {};
    measure('total', () => {
      const opts = { level: 0, detail: 1, quality: 'high', time: 15 };
      const terrain = measure('terrain', () => buildTerrain(tile, opts).meshes);
      const roads = measure('roads', () => buildRoads(tile, opts));
      const areas = measure('areas', () => buildAreas(tile, opts));
      measure('merge', () => mergeTileMeshes([...terrain, ...roads, ...areas]));
    });
    timings.terrain -= timings.breaklines + timings.platforms;
    timings.breaklines -= timings.waterfront ?? 0;
    timings.areaClip = timings.areas - (timings.triangulation ?? 0);
    return timings;
  }

  for (const [site, path] of [...sites, ['Marine coast', '-186/-271']]) {
    const tile = decodeTile(gunzipSync(readFileSync(new URL(`data/tiles-v7/0/0/${path}.bin.gz`, root))));
    assert.equal(await prepareWaterfront(tile), true);
    timings = {};
    assert.deepEqual(geometry(versions[1].api, tile), geometry(versions[0].api, tile), site);
    console.log(`${site}: identical terrain, banks, waterfront collision and draped areas`);
    if (site === 'Marine coast') continue;
    for (const version of versions) version.samples = [];
    for (let i = 0; i < 96; i++) {
      for (const version of i % 2 ? versions.toReversed() : versions) {
        const sample = run(version.api, tile);
        if (i >= 16) version.samples.push(sample);
      }
    }
    console.log(site, Object.fromEntries(versions.map(({ name, samples }) => [name,
      Object.fromEntries(phases.map(phase => [phase, [0.50, 0.95].map(p => percentile(samples.map(s => s[phase] ?? 0), p))])),
    ])));
  }
}

if (import.meta.main) {
  const [mode, ...args] = process.argv.slice(2);
  const revisions = args.filter(arg => !arg.startsWith('--'));
  const selected = args.find(arg => arg.startsWith('--site='))?.slice(7);
  const repeats = Number(args.find(arg => arg.startsWith('--batches='))?.slice(10) ?? 60);
  const sites = selected ? controls.filter(([site]) => site === selected) : controls;
  assert.ok(sites.length && Number.isInteger(repeats) && repeats > 0);
  if (mode === '--first-build') {
    for (const site of sites) await compareFirstBuilds(revisions.length ? revisions : ['7546708^', WATERFRONT_BASELINE, 'HEAD', 'workspace'], site, repeats);
  } else if (mode === '--profile-paired') {
    const session = new Session();
    session.connect();
    try {
      await session.post('Profiler.enable');
      await session.post('Profiler.setSamplingInterval', { interval: 250 });
      for (const site of sites) await compareFirstBuilds(revisions.length ? revisions : ['7546708^', 'HEAD'], site, repeats, session);
    } finally {
      session.disconnect();
    }
  } else if (mode === '--profile-first-build') {
    await profileFirstBuilds(revisions[0] ?? 'workspace');
  } else if (mode === '--check-injection') {
    await checkInjection(sites[0]);
  } else {
    await measureLegacyPhases(mode);
  }
}
