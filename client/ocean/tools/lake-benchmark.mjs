import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildWater } from '../../ground/water.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { build } from '../build.js';
import { oceanModules } from './benchmark-fixture.mjs';

const [tilesDir = 'data/tiles-v8', revision] = process.argv.slice(2);
const versions = [{ name: 'workspace', build, buildWater }];
if (revision) versions.unshift({ name: revision, ...await oceanModules(true, revision, true) });

for (const key of ['0/3/1/-5', '0/2/7/-20', '0/0/116/-308']) {
  const tile = decodeTile(gunzipSync(readFileSync(`${tilesDir}/${key}.bin.gz`)));
  const readings = versions.map(version => ({ ...version, samples: [] }));
  for (let i = 0; i < 48; i++) for (const version of readings) {
    const start = performance.now();
    version.build(tile);
    const meshes = version.buildWater(tile);
    const time = performance.now() - start;
    if (i === 0) {
      version.first = time;
      version.triangles = meshes.find(mesh => mesh.key === 'ocean.lake').indices.length / 3;
    }
    if (i >= 12) version.samples.push(time);
  }
  for (const { name, samples, first, triangles } of readings) {
    samples.sort((a, b) => a - b);
    const percentile = value => samples[Math.ceil(samples.length * value) - 1].toFixed(2);
    console.log(`${key} ${name}: first ${first.toFixed(2)} ms, p50 ${percentile(0.5)} ms, ` +
      `p95 ${percentile(0.95)} ms, ${triangles} lake triangles (${samples.length} timed builds)`);
  }
}
