import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const [input, output, phase, root = 'data/tiles-v10'] = process.argv.slice(2);
if (!input || !output || !['before', 'after'].includes(phase)) {
  throw new Error('Provide the inventory, an output prefix and the before or after phase');
}
const data = new URL('../../client/ground/bridge-grade-repair-data.js', import.meta.url).href;
const styles = new URL('../../client/ground/styles.js', import.meta.url).href;
if (phase === 'before') registerHooks({ load(url, context, next) {
  if (url === data) return { format: 'module', source: 'export const surveyedBridgeRepairs = [];', shortCircuit: true };
  if (url === styles) {
    const source = readFileSync(new URL(url), 'utf8');
    const baseline = source.replace(/^  if \(road\.id === 1474882155 && .*\) return 2\.2;\r?\n/m, '');
    if (source === baseline) throw Error('Could not disable the added footbridge width correction');
    return { format: 'module', source: baseline, shortCircuit: true };
  }
  return next(url, context);
} });
const { screenBridges } = await import('./bridge-contact-screen.mjs');
const { measureBridgeMeshes } = await import('./bridge-contact-mesh.mjs');
const { auditLandmarkMeshes } = await import('./bridge-contact-landmarks.mjs');
const inputRows = JSON.parse(readFileSync(input, 'utf8'));
const progress = row => console.log(JSON.stringify(row));
const scan = screenBridges(inputRows, root, progress, true);
writeFileSync(`${output}-screen.json`, JSON.stringify(scan));
const models = auditLandmarkMeshes(scan, root);
writeFileSync(`${output}-models.json`, JSON.stringify(models));
const mesh = measureBridgeMeshes(scan, root, progress);
writeFileSync(`${output}-mesh.json`, JSON.stringify(mesh));
console.log({ disk: scan.disk, eligible: scan.eligible, modelWays: models.length, meshTiles: mesh.tiles,
  meshWays: mesh.rows.length, probes: mesh.rows.reduce((count, row) => count + row.mesh.tested, 0) });
