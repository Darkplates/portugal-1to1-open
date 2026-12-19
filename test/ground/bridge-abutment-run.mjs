import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const [input, output, phase, root = 'data/tiles-v10'] = process.argv.slice(2);
if (!input || !output || !['before', 'before-r21', 'before-r22', 'before-r23', 'after'].includes(phase)) {
  throw new Error('Provide the inventory, an output file and a comparison phase');
}
if (phase !== 'after') {
  const repairs = new URL('../../client/ground/bridge-abutment-repair-data.js', import.meta.url).href;
  const dam = new URL('../../client/ground/sao-pedro-dam.js', import.meta.url).href;
  const remaining = new URL('../../client/ground/bridge-abutment-r21-data.js', import.meta.url).href;
  const ramps = new URL('../../client/ground/bridge-approach-grades.js', import.meta.url).href;
  const corridors = new URL('../../client/ground/bridge-abutment-r22-data.js', import.meta.url).href;
  const spans = new URL('../../client/ground/bridge-span-grade-data.js', import.meta.url).href;
  registerHooks({ load(url, ctx, next) {
    if (url === spans) return { format: 'module', source: 'export const bridgeSpanGrades = [];', shortCircuit: true };
    if (phase === 'before-r23') return next(url, ctx);
    if (url === corridors) return { format: 'module', source: 'export const corridorRepairs = [];', shortCircuit: true };
    if (phase === 'before-r22') return next(url, ctx);
    if (url === remaining) return { format: 'module', source: 'export const remainingAbutmentRepairs = [];', shortCircuit: true };
    if (url === ramps) {
      return { format: 'module', shortCircuit: true, source: `
        export const landmarkApproaches = new Map();
        export const gradeLandmarkApproach = (_tile, road) => road;
        export const withinLandmarkApproach = () => false;
        export const gradeApproachTerrain = tile => tile;
      ` };
    }
    if (phase === 'before' && url === repairs) {
      return { format: 'module', source: 'export const abutmentRepairs = [];', shortCircuit: true };
    }
    if (phase === 'before' && url === dam) {
      return { format: 'module', source: 'export const SAO_PEDRO_ACCESS = -1, saoPedroRepairs = []; export function saoPedroEmbankment() {}', shortCircuit: true };
    }
    return next(url, ctx);
  } });
}
const { screenBridges } = await import('./bridge-contact-screen.mjs');
const inventory = JSON.parse(readFileSync(input, 'utf8'));
const report = screenBridges(inventory, root, row => console.log(JSON.stringify(row)), true);
writeFileSync(output, JSON.stringify(report));
console.log({ disk: report.disk, eligible: report.eligible });
