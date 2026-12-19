import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { COVER, CLOSED_CANOPY } from '../../client/landscape/biomes.js';
import { build, MODEL, STRIDE } from '../../client/landscape/build.js';
import { clusterMontadoCanopies } from '../../client/landscape/montado.js';
import { coverCell } from '../../client/landscape/cover-filter.js';
import { coastalLithology, coastalRockPigment, volcanicBeddingWeight } from '../../client/landscape/cliff-lithology.js';
import { volcanicCoverMask } from '../../client/landscape/volcanic-cover.js';
import { readCliffTiles } from '../../client/landscape/lithology-audit.mjs';
import { groundNoise, smoothstep } from '../../client/ground/noise.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { buildProps } from '../../client/props/build.js';
import { LC } from '../../shared/enums.js';
import { percentile, withArchivedRevision } from '../shared/paired-timing.mjs';
import { coverAt, volcanicWeights } from './volcanic-reference.js';

const poses = {
  Monsanto: [40.039, -7.115], Pico: [38.499, -28.406], Roca: [38.7827, -9.503],
  Evora: [38.564, -8.006], Madeira: [32.6422, -17.005], SaoJorge: [38.63, -27.928],
  PicoCoast: [38.562, -28.341], Guincho: [38.733, -9.472],
  Caparica: [38.604, -9.214], Comporta: [38.379, -8.803],
  Arrabida: [38.475, -8.981], Sintra: [38.786, -9.388], Mouros: [38.7946213, -9.3901559],
};
const tiles = (site, level) => readCliffTiles(10, ...poses[site], level);

function coverWeight(data, x, y, filter) {
  const { size, originX, originY } = data;
  const side = data.nativeCover?.side ?? data.side;
  const cell = size / side;
  const bound = value => Math.max(0, Math.min(side - 1, value));
  const texel = new Uint8Array(4);
  const forest = (i, j) => {
    coverCell(data, bound(i), bound(j), texel, 0);
    return Number(CLOSED_CANOPY.has(texel[1]));
  };
  if (!filter) return forest(Math.floor(x / cell), Math.floor(y / cell));
  const e = (originX + x) / (cell * 1.65), n = (originY + y) / (cell * 1.65);
  const warp = 1.3 * smoothstep(0, cell, Math.min(x, y, size - x, size - y));
  const u = x / cell - 0.5 + warp * (groundNoise(e, n) - 0.5);
  const v = y / cell - 0.5 + warp * (groundNoise(e + 71, n + 71) - 0.5);
  const i = Math.floor(u), j = Math.floor(v), a = smoothstep(0, 1, u - i), b = smoothstep(0, 1, v - j);
  return (forest(i, j) * (1 - a) + forest(i + 1, j) * a) * (1 - b) +
    (forest(i, j + 1) * (1 - a) + forest(i + 1, j + 1) * a) * b;
}

function measureStaircase(site, level, before) {
  const jumps = [], cell = [4, 16, 64][level];
  for (const tile of tiles(site, level)) {
    const old = before(tile).data, current = build(tile).data;
    if (!old?.mask.length || !current?.mask.length) continue;
    for (let y = cell; y < tile.size - cell; y += cell / 2) {
      for (let x = cell; x < tile.size - cell; x += cell / 2) {
        for (const [dx, dy] of [[cell / 8, 0], [0, cell / 8]]) {
          if (coverWeight(old, x - dx, y - dy, false) !== coverWeight(old, x + dx, y + dy, false)) {
            jumps.push(Math.abs(coverWeight(current, x - dx, y - dy, true) -
              coverWeight(current, x + dx, y + dy, true)));
          }
        }
      }
    }
  }
  return jumps.length ? { samples: jumps.length, beforeP95: 1, afterP95: percentile(jumps, 0.95),
    addedBytes: 128 ** 2 + 32 } : undefined;
}

const stats = values => {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return { mean, variance: values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length };
};
const oakCover = new Set([LC.GRASS, LC.CORK_OAK, LC.FOREST_MIXED, LC.FOREST_BROADLEAF]);

function oakStats(points, pitch, polygon) {
  const [west, south, east, north] = polygon;
  const bins = new Map(), widths = [];
  for (let y = Math.ceil(south / 300); (y + 1) * 300 <= north; y++) {
    for (let x = Math.ceil(west / 300); (x + 1) * 300 <= east; x++) bins.set(`${x}/${y}`, 0);
  }
  const sums = [0, 0, 0, 0];
  for (const [e, n, width] of points) {
    const key = `${Math.floor(e / 300)}/${Math.floor(n / 300)}`;
    if (bins.has(key)) bins.set(key, bins.get(key) + 1);
    widths.push(width);
    const radians = 2 * Math.PI / pitch;
    sums[0] += Math.cos(e * radians);
    sums[1] += Math.sin(e * radians);
    sums[2] += Math.cos(n * radians);
    sums[3] += Math.sin(n * radians);
  }
  return { stems: points.length, peak: Math.max(Math.hypot(sums[0], sums[1]), Math.hypot(sums[2], sums[3])) / points.length,
    widthP90: percentile(widths, 0.90), blocks: bins.size, ...stats(Array.from(bins.values())) };
}

function measureOaks(level, before) {
  const input = tiles('Evora', level);
  if (!input.length) return;
  const extent = [Math.min(...input.map(t => t.originX)), Math.min(...input.map(t => t.originY)),
    Math.max(...input.map(t => t.originX + t.size)), Math.max(...input.map(t => t.originY + t.size))];
  const old = [], current = [], byClass = new Map();
  for (const tile of input) {
    const opts = { quality: 'high' }, data = build(tile, opts).data;
    if (!data?.mask.length) continue;
    if (level === 0) {
      for (const [i, payload] of [before(tile, opts).data, data].entries()) {
        const groups = payload.groups.filter(group => group.model === MODEL.OAK);
        for (const { values } of groups) for (let p = 0; p < values.length; p += STRIDE) {
          const x = values[p], y = -values[p + 2], width = values[p + 4];
          (i ? current : old).push([tile.originX + x, tile.originY + y, width]);
          const cls = tile.landcover.cls[Math.floor(y / 4) * 128 + Math.floor(x / 4)];
          if (!byClass.has(cls)) byClass.set(cls, [0, 0]);
          byClass.get(cls)[i]++;
        }
      }
    } else {
      const source = buildProps(tile, opts).instances.find(item => item.model === 'montado-canopy@far');
      if (!source) continue;
      const matrices = clusterMontadoCanopies(source.matrices, data, terrainSampler(tile));
      for (const [i, array] of [source.matrices, matrices].entries()) {
        for (let p = 0; p < array.length; p += 16) {
          const x = array[p + 12], y = -array[p + 14];
          const cls = tile.landcover.cls[Math.floor(y * 128 / tile.size) * 128 + Math.floor(x * 128 / tile.size)];
          if (oakCover.has(cls)) (i ? current : old).push([tile.originX + x, tile.originY + y, 0]);
        }
      }
    }
  }
  const pitch = [22, 60, 480][level];
  return { before: oakStats(old, pitch, extent), after: oakStats(current, pitch, extent),
    landcoverCounts: Object.fromEntries(byClass) };
}

function bedding(site) {
  const weights = [];
  for (const tile of tiles(site, 1)) {
    const mask = volcanicCoverMask(tile.landcover, tile), sample = terrainSampler(tile), gradient = [];
    for (let y = 16; y < tile.size; y += 32) for (let x = 16; x < tile.size; x += 32) {
      const h = sample(x, y, gradient), up = 1 / Math.hypot(1, ...gradient);
      if (site === 'Pico' ? h < 1250 || h > 2350 : h < 7 || h > 575) continue;
      const cover = coverAt(mask, tile, x, y);
      const sea = site === 'Madeira' || mask.marine;
      if (site !== 'Pico' && (!sea || cover[3] > 0.4 || up > 0.63)) continue;
      if (volcanicWeights(up, h, up, cover, { marine: sea }).basalt < 0.24) continue;
      weights.push(volcanicBeddingWeight(up, h, sea ? 1 - cover[3] : 0));
    }
  }
  return { probes: weights.length, before: weights.length ? 1 : null, after: stats(weights).mean };
}

function coastal() {
  const rocks = [];
  for (const tile of tiles('Roca', 0)) {
    const sample = terrainSampler(tile), gradient = [], data = build(tile).data;
    if (data?.biome !== 8) continue;
    for (let y = 4; y < tile.size; y += 8) for (let x = 4; x < tile.size; x += 8) {
      const h = sample(x, y, gradient);
      if (h < 15 || h > 170 || Math.hypot(...gradient) < 0.70) continue;
      const broad = groundNoise((tile.originX + x) * 0.024, (tile.originY + y) * 0.024);
      rocks.push(broad);
    }
  }
  const rock = coastalRockPigment(coastalLithology(0, poses.Roca[1], poses.Roca[0]));
  const dunes = Object.fromEntries(['Guincho', 'Caparica', 'Comporta'].map(site => [
    site, tiles(site, 0).reduce((count, tile) => count + (build(tile).data?.mask.filter(
      (kind, i) => i % 4 === 1 && kind === COVER.DUNE).length ?? 0), 0),
  ]));
  return { samples: rocks.length, oldRedBlue: stats(rocks.map(broad => 0.08 + broad * 0.18)).mean,
    redBlue: stats(rocks.map(broad => (rock[0] - rock[2]) * (0.79 + broad * 0.53))).mean, dunes };
}

function unchangedCrowns(site, before) {
  const hashes = [before, build].map(run => {
    const hash = createHash('sha256');
    let groups = 0;
    for (const tile of tiles(site, 0)) {
      for (const group of run(tile, { quality: 'high' }).data?.groups ?? []) {
        if (group.model === MODEL.OAK) continue;
        hash.update(`${tile.x}/${tile.y}/${group.model}/${group.values.length}\n`);
        hash.update(Buffer.from(group.values.buffer, group.values.byteOffset, group.values.byteLength));
        groups++;
      }
    }
    return { groups, sha256: hash.digest('hex') };
  });
  return { ...hashes[1], identical: hashes[0].sha256 === hashes[1].sha256 };
}

function measureHolmStand(before) {
  const counts = [0, 0];
  for (const tile of tiles('Evora', 0)) {
    const cls = tile.landcover.cls.map(lc => lc === LC.CORK_OAK ? LC.FOREST_BROADLEAF : lc);
    const holm = { ...tile, landcover: { ...tile.landcover, cls } };
    for (const [i, run] of [before, build].entries()) {
      for (const { model, values } of run(holm, { quality: 'high' }).data.groups) {
        if (model !== MODEL.OAK) continue;
        for (let k = 7; k < values.length; k += STRIDE) counts[i] += Number(values[k] === 0);
      }
    }
  }
  return counts;
}

function paired(before, input) {
  const opts = { quality: 'high' }, n = input[0].level === 0 ? 34 : 175;
  const variants = [before, build], samples = [[], []];
  for (const run of variants) for (let i = 0; i < 10; i++) for (const tile of input) run(tile, opts);
  for (let round = 0; round < 12; round++) for (const i of [round % 2, 1 - round % 2]) {
    const start = process.threadCpuUsage();
    for (let k = 0; k < n; k++) for (const tile of input) variants[i](tile, opts);
    const { user, system } = process.threadCpuUsage(start);
    samples[i].push((user + system) / (1000 * n * input.length));
  }
  const p50 = samples.map(values => percentile(values, 0.50)), p95 = samples.map(values => percentile(values, 0.95));
  return { p50, p95, ratio: [p50[1] / p50[0], p95[1] / p95[0]] };
}

function coarsePlacementCpu(level) {
  const cases = [];
  for (const tile of tiles('Evora', level)) {
    const data = build(tile, { quality: 'high' }).data;
    const props = buildProps(tile, { quality: 'high' }).instances.find(item => item.model === 'montado-canopy@far');
    if (data?.mask.length && props) cases.push([props.matrices, data, terrainSampler(tile)]);
  }
  if (!cases.length) return undefined;
  const run = () => {
    for (const [matrices, data, sample] of cases) clusterMontadoCanopies(matrices, data, sample);
  };
  for (let i = 0; i < 10; i++) run();
  const samples = [];
  for (let round = 0; round < 12; round++) {
    const start = process.threadCpuUsage();
    for (let i = 0; i < 64; i++) run();
    const { user, system } = process.threadCpuUsage(start);
    samples.push((user + system) / (64 * cases.length * 1000));
  }
  return { tiles: cases.length, p50: percentile(samples, 0.50), p95: percentile(samples, 0.95) };
}

async function workerCpu(revision) {
  const [{ buildTilePayload }, ground, buildings, props] = await Promise.all([
    import('../../client/workers/tile-worker.js'), import('../../client/ground/build.js'),
    import('../../client/buildings/build.js'), import('../../client/props/build.js'),
  ]);
  return withArchivedRevision(revision, 'portugal-far-field-worker-', async root => {
    const { build: before } = await import(new URL('client/landscape/build.js', root));
    const runs = [before, build].map(landscape => {
      const modules = { ground, buildings, props, plugins: { landscape } };
      return tile => {
        const { level, zone, x, y } = tile;
        const request = { zone, level, x, y, key: `${zone}/${level}/${x}/${y}`, time: 12.5, quality: 'high' };
        return buildTilePayload(request, { ...tile }, modules);
      };
    });
    const report = {};
    for (const [site, level] of [['Evora', 0], ['Pico', 2]]) {
      const cases = tiles(site, level).slice(0, 4);
      if (!cases.length) continue;
      const samples = [[], []], repeats = level === 0 ? 6 : 32;
      for (const run of runs) for (let i = 0; i < 8; i++) for (const tile of cases) await run(tile);
      for (let round = 0; round < 12; round++) for (const i of [round % 2, 1 - round % 2]) {
        const start = process.threadCpuUsage();
        for (let n = 0; n < repeats; n++) for (const tile of cases) await runs[i](tile);
        const { user, system } = process.threadCpuUsage(start);
        samples[i].push((user + system) / (1000 * repeats * cases.length));
      }
      const p50 = samples.map(values => percentile(values, 0.50));
      const p95 = samples.map(values => percentile(values, 0.95));
      report[`${site}/L${level}`] = { p50, p95, ratio: [p50[1] / p50[0], p95[1] / p95[0]] };
    }
    return report;
  });
}

export async function auditFarField(revision = '8f76b2f', timing = false) {
  return withArchivedRevision(revision, 'portugal-far-field-', async root => {
    const { build: before } = await import(new URL('client/landscape/build.js', root));
    const boundary = {};
    for (const name of ['Monsanto', 'Pico']) {
      boundary[name] = [1, 2].map(level => measureStaircase(name, level, before));
    }
    const report = { boundary, coastal: coastal(),
      bedding: Object.fromEntries(['Pico', 'Madeira', 'PicoCoast', 'SaoJorge'].map(site => [site, bedding(site)])),
      montado: [0, 1, 2].map(level => measureOaks(level, before)),
      holmFixture: measureHolmStand(before),
      controls: Object.fromEntries(['Arrabida', 'Sintra', 'Mouros'].map(site => [site, unchangedCrowns(site, before)])) };
    if (timing) {
      report.cpu = {};
      for (const [name, level] of [['Evora', 0], ['Roca', 0], ['Pico', 1], ['Monsanto', 1], ['Pico', 2], ['Monsanto', 2]]) {
        const input = tiles(name, level).slice(0, 4);
        if (input.length) report.cpu[`${name}/L${level}`] = paired(before, input);
      }
      report.coarsePlacementCpu = [1, 2].map(coarsePlacementCpu);
    }
    return report;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const revision = process.argv[2] ?? '8f76b2f';
  const report = process.argv.includes('--worker') ? await workerCpu(revision) : await auditFarField(revision, true);
  console.log(JSON.stringify(report, null, 2));
}
