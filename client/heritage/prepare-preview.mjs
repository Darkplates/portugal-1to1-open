import { access, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { bakeCell } from '../../pipeline/bake/cell.js';
import { createEnrichmentFingerprint, loadCellEnrichment } from '../../pipeline/bake/enrichment.js';
import { createFeatureStore, loadDependencies } from '../../pipeline/bake/inputs.js';
import { encodeTile } from '../../shared/tilecodec.js';
import { selection, SITES } from './sites.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const out = resolve(root, 'client/heritage/.wave4-preview-tiles');
const national = resolve(root, 'data/tiles-v2');
const features = resolve(root, 'data/features-v2');
const terrain = resolve(root, 'data/terrain');
const enrich = resolve(root, 'data/enrich');
const exists = path => access(path).then(() => true, error => {
  if (error.code === 'ENOENT') return false;
  throw error;
});
const jobs = new Map();
const started = performance.now();
for (const site of SITES) {
  const { zone, coordinates } = selection(site, 0);
  for (const [x, y] of coordinates) {
    const tile = `${zone}/0/${x}/${y}.bin.gz`;
    if (await exists(resolve(national, tile))) {
      console.log(`National tile: ${site.name} ${tile}`);
      continue;
    }
    const bx = Math.floor(x / 16), by = Math.floor(y / 16), key = `${zone}/${bx}/${by}`;
    if (!jobs.has(key)) jobs.set(key, { zone, bx, by, needed: new Set() });
    jobs.get(key).needed.add(tile);
  }
}
if (jobs.size) {
  const deps = await loadDependencies({ terrain }, console.warn);
  const store = createFeatureStore(features);
  const fingerprint = createEnrichmentFingerprint(enrich);
  for (const { needed, ...job } of jobs.values()) {
    job.enrichmentHash = await fingerprint(job);
    const enrichment = await loadCellEnrichment(enrich, job);
    const report = { places: [], classifier: { shared: 0, fallback: 0 } };
    for await (const tile of bakeCell(job, store, deps, report, enrichment)) {
      const path = `${tile.zone}/${tile.level}/${tile.x}/${tile.y}.bin.gz`;
      if (!needed.delete(path)) continue;
      const destination = resolve(out, path);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, gzipSync(encodeTile(tile)));
      console.log(`Locally rebuilt tile: ${path}`);
      if (!needed.size) break;
    }
    if (needed.size) throw new Error(`The local bake did not produce: ${[...needed].join(', ')}`);
  }
}
console.log(`Preview tile preparation completed in ${((performance.now() - started) / 1000).toFixed(2)} s`);
