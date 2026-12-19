// Same v7 workload as waterfront.test.js, isolating Round 4 or the subsequent --round-five delta.
// Diagnostic only. The a7d71b8 release gate remains in waterfront.test.js.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildAreas, buildRoads, buildTerrain, prepareWaterfront } from '../../client/ground/build.js';
import { measureWaterfrontBudget } from '../../client/ground/benchmark-waterfront.mjs';
import { mergeTileMeshes } from '../../client/workers/merge.js';
import { waterfrontBuild } from './waterfront-budget.mjs';
import { roundThreeRoads } from './w354-r3-reference.mjs';

const current = {decodeTile, buildAreas, buildRoads, buildTerrain, prepareWaterfront, mergeTileMeshes};
const { roundFourRoads, roundFourAreas } = await import('./w354-r4-reference.mjs');
const fourth = {...current, buildRoads: await roundFourRoads(), buildAreas: await roundFourAreas()};
const fifth = process.argv.includes('--round-five');
const previous = fifth ? fourth : {...fourth, buildRoads: await roundThreeRoads()};
const candidate = fifth ? current : fourth;
for (const path of ['-79/319','-171/-208','-172/-208']) {
  const bytes = gunzipSync(readFileSync('data/tiles-v7/0/0/'+path+'.bin.gz'));
  const r = await measureWaterfrontBudget(waterfrontBuild(bytes,previous),waterfrontBuild(bytes,candidate),0);
  console.log(path, r.builds, 'wall', r.wallRatio.toFixed(3), 'CPU', r.cpuRatio.toFixed(3),
    'CPU p50 ms', r.referenceStats.cpuP50.toFixed(2), r.candidateStats.cpuP50.toFixed(2));
}
