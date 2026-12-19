import assert from 'node:assert/strict';
import { cpus } from 'node:os';
import { pathToFileURL } from 'node:url';
import { ARCH, BF } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { measurePairedRound, percentile, total } from '../shared/paired-timing.mjs';
import { sizes, withoutCanopyPosts } from './fixture.js';
import { baselineBuilder, townWindow } from './town-centre-audit.mjs';

const controls = [
  ['Albufeira, Cais Herculano', 37.087, -8.25],
  ['Lisbon, Baixa', 38.7107, -9.1424],
  ['Lisbon, Parque das Nações', 38.768, -9.094],
  ['Porto, Ribeira', 41.1405, -8.612],
  ['A1, Aveiras', 39.1234, -8.9075],
];
const timingControls = new Map([
  ['Albufeira, Cais Herculano', [-20, -560]],
  ['Lisbon, Baixa', [-173, -208]],
  ['Lisbon, Parque das Nações', [-163, -194]],
  ['Porto, Ribeira', [-79, 320]],
  ['A1, Aveiras', [-131, -118]],
]);

function audit(baseline, shot) {
  const { tiles, neighbours } = townWindow(shot, 650);
  if (!tiles.length) return { name: shot.name, tiles: 0 };
  const opts = { detail: 1, quality: 'high', neighbours, infillPlan: [] };
  let canopies = 0, supported = 0, posts = 0, maxPosts = 0, maxCanopies = 0;
  let extraTriangles = 0, extraDraws = 0, extraBytes = 0, maxTile, maxRoof;
  for (const tile of tiles) {
    const records = tile.buildings.filter(b => b.archetype === ARCH.ROOF_ONLY &&
      !(b.flags & (BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND)));
    canopies += records.length;
    maxCanopies = Math.max(maxCanopies, records.length);
    const reference = baseline(tile, opts), ranges = [];
    let tilePosts = 0;
    const candidate = buildBuildings(tile, { ...opts, onCanopySupports(record, placements, range) {
      ranges.push(range);
      tilePosts += placements.length;
      if (!maxRoof || placements.length > maxRoof.posts) maxRoof = { id: record.id, posts: placements.length };
    } });
    assert.deepEqual(withoutCanopyPosts(candidate, ranges), reference, `${tile.zone}/${tile.x}/${tile.y}`);
    const before = sizes(reference), after = sizes(candidate);
    assert.equal(after.triangles - before.triangles, tilePosts * 8);
    assert.equal(after.groups, before.groups);
    extraTriangles += after.triangles - before.triangles;
    extraDraws += after.groups - before.groups;
    extraBytes += after.bytes - before.bytes;
    supported += ranges.length;
    posts += tilePosts;
    if (tilePosts > maxPosts) {
      maxTile = tile;
      maxPosts = tilePosts;
    }
  }
  const [x, y] = timingControls.get(shot.name);
  const timingTile = tiles.find(tile => tile.x === x && tile.y === y);
  return { name: shot.name, tiles: tiles.length, canopies, supported, posts, maxCanopies, maxPosts, maxRoof,
    extraTriangles, extraDraws, extraBytes, maxTile, timingTile, opts };
}

function hostTime() {
  let busy = 0, idle = 0;
  for (const { times } of cpus()) {
    busy += times.user + times.nice + times.sys + times.irq;
    idle += times.idle;
  }
  return [busy, idle];
}

async function paired(baseline, maxTile, opts, pairCount) {
  const variants = [baseline, buildBuildings].map(build => ({ freshTile: () => maxTile, run: tile => build(tile, opts) }));
  const warmup = pairCount > 12 ? 32 : 16;
  for (let i = 0; i < warmup; i++) for (const variant of variants) variant.run(maxTile);
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  const [startBusy, startIdle] = hostTime(), started = process.cpuUsage();
  await measurePairedRound(variants, samples, { batchSize: 8, pairCount });
  const [endBusy, endIdle] = hostTime(), usage = process.cpuUsage(started);
  const busy = endBusy - startBusy, idle = endIdle - startIdle;
  const externalLoad = busy + idle > 0 ? Math.max(0, busy - (usage.user + usage.system) / 1000) / (busy + idle) : null;
  const readings = samples.map(({ wall, cpu }) => [percentile(wall, .5), percentile(wall, .95),
    percentile(cpu, .5), percentile(cpu, .95), total(cpu) / cpu.length]);
  return { tile: [maxTile.zone, maxTile.x, maxTile.y], builds: samples[0].wall.length,
    externalLoad: externalLoad === null ? null : +externalLoad.toFixed(3),
    ms: readings.map(row => row.map(n => +n.toFixed(3))),
    ratios: readings[1].map((n, i) => readings[0][i] ? +(n / readings[0][i]).toFixed(3) : null) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && !process.env.NODE_TEST_CONTEXT) {
  const args = process.argv.slice(2);
  const revision = args.find(arg => !arg.startsWith('--')) ?? 'a6f3e55';
  const timing = args.find(arg => arg === '--timings' || arg.startsWith('--timings='));
  const timingFilter = timing?.slice('--timings='.length);
  const pairCount = Number(args.find(arg => arg.startsWith('--pairs='))?.slice('--pairs='.length) ?? 12);
  assert.ok(Number.isInteger(pairCount) && pairCount > 0, 'Expected a positive --pairs count');
  const { buildBuildings: baseline } = await baselineBuilder(revision);
  for (const [name, lat, lon] of controls) {
    const { maxTile, timingTile, opts, ...report } = audit(baseline, { name, lat, lon });
    console.log(JSON.stringify({ ...report, ...maxTile && { maxTile: [maxTile.zone, maxTile.x, maxTile.y] } }));
    if (timingFilter !== undefined && name.includes(timingFilter)) {
      for (const tile of new Set([timingTile, maxTile])) {
        if (tile) console.log(JSON.stringify({ name, ...(await paired(baseline, tile, opts, pairCount)) }));
      }
    }
  }
}
