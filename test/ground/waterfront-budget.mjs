import assert from 'node:assert/strict';
import { measurePairedRound, percentile, total, withArchivedRevision } from '../shared/paired-timing.mjs';

// Rebased 2026-12-16 (architect) from a7d71b8 (W181, 720 commits earlier) to the batch-124 checkpoint.
// Profiling showed the extra L0 cost since a7d71b8 comes from approved later rounds (tram rails,
// paving borders, waterfront detail), spread thinly with no single hot spot. The ratio limit is unchanged.
export const WATERFRONT_BASELINE = 'c9f829e6b8660038ff526b80f7f76a6283ab0c26';
export const WATERFRONT_WALL_RATIO_LIMIT = 1.055;
export const WATERFRONT_CPU_RATIO_FLOOR = 1.02;

const batchSize = 6;
const pairCount = 20;

export async function withWaterfrontBaseline(benchmark) {
  return withArchivedRevision(WATERFRONT_BASELINE, 'portugal-waterfront-', async root => {
    const baseline = await Promise.all([
      import(new URL('client/ground/build.js', root)),
      import(new URL('client/workers/merge.js', root)),
      import(new URL('shared/tilecodec.js', root)),
    ]);
    return benchmark(Object.assign({}, ...baseline));
  });
}

export function waterfrontBuild(bytes, api) {
  return {
    async freshTile() {
      const tile = api.decodeTile(bytes);
      assert.equal(await api.prepareWaterfront(tile), true);
      return tile;
    },
    run(tile) {
      // Share the terrain plan across this build's passes, as in the worker.
      const opts = { level: 0, detail: 1, quality: 'high', time: 15 };
      const { meshes } = api.buildTerrain(tile, opts);
      return api.mergeTileMeshes([...meshes, ...api.buildRoads(tile, opts), ...api.buildAreas(tile, opts)]);
    },
  };
}

export async function measureWaterfront(reference, candidate, slowdown = 0) {
  const variants = [reference, candidate];
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  for (let i = 0; i < 16; i++) {
    for (const { freshTile, run } of variants) run(await freshTile());
  }

  const injection = { fraction: slowdown, target: 0, spent: 0 };
  let cpuRatio, wallRatio, firstWallRatio;
  // The wall median downweights preemption spikes. Pooled CPU time checks
  // that a wall regression also consumed more thread CPU. Repeat borderline
  // results and confirm any potential failure with more pairs.
  for (let round = 0; round < 3; round++) {
    await measurePairedRound(variants, samples, { batchSize, pairCount, injection });
    cpuRatio = total(samples[1].cpu) / total(samples[0].cpu);
    wallRatio = percentile(samples[1].wall, 0.5) / percentile(samples[0].wall, 0.5);
    if (round === 0) {
      firstWallRatio = wallRatio;
      if (wallRatio < 1.02 && cpuRatio < 1.055) break;
    }
    if (round === 1) {
      if (wallRatio < 1.035 || cpuRatio < 1) break;
      const recent = samples.map(({ wall }) => percentile(wall.slice(-pairCount * batchSize), 0.5));
      if (wallRatio > 1.075 && cpuRatio > 1.04 &&
          firstWallRatio > WATERFRONT_WALL_RATIO_LIMIT && recent[1] / recent[0] > WATERFRONT_WALL_RATIO_LIMIT) break;
    }
  }
  const builds = samples[0].wall.length;
  const addedWallPercent = slowdown ? 100 * slowdown * injection.spent / injection.target : 0;
  const [referenceStats, candidateStats] = samples.map(({ cpu, wall }) => ({
    cpuP50: percentile(cpu, 0.50), cpuP95: percentile(cpu, 0.95),
    wallP50: percentile(wall, 0.50), wallP95: percentile(wall, 0.95),
  }));
  return { cpuRatio, wallRatio, builds, addedWallPercent, referenceStats, candidateStats };
}
