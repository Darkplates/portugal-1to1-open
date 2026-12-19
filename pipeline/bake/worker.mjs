import { parentPort, workerData } from 'node:worker_threads';
import { indexCoastline } from '../../client/ground/coastline.js';
import { bakeCell } from './cell.js';
import { loadCellEnrichment } from './enrichment.js';
import { loadFerryWays } from './ferries.js';
import { createFeatureStore, loadDependencies } from './inputs.js';
import { tileIO, writeCell } from './output.js';
import { loadSettlementCentres } from './settlement-heights.js';

const options = workerData;
const [deps, ferryWays, settlementCentres] = await Promise.all([
  loadDependencies(options), loadFerryWays(options.features), loadSettlementCentres(options.features),
]);
deps.ferryWays = ferryWays;
deps.settlementCentres = settlementCentres;
deps.coastlines = Object.fromEntries(Object.entries(options.coastlines ?? {})
  .map(([zone, chains]) => [zone, indexCoastline(chains)]));
const io = await tileIO(options.format);
const store = createFeatureStore(options.features);

parentPort.on('message', async job => {
  const started = performance.now();
  const report = { tiles: [], places: [], classifier: { shared: 0, fallback: 0 } };
  try {
    const enrichment = options.enrich ? await loadCellEnrichment(options.enrich, job) : undefined;
    if (enrichment) report.remoteCos = enrichment.remoteCos;
    await writeCell(options, job, bakeCell(job, store, deps, report, enrichment), report, io, started);
    parentPort.postMessage({ count: report.tiles.length, classifier: report.classifier, timeMs: report.timeMs });
  } catch (error) {
    parentPort.postMessage({ error: error.stack ?? String(error) });
  }
});

