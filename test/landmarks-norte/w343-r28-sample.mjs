// Reproduce the sparse L0 terrain control points used by the Norte wall builders.
// Run with --out pointing to a scratch file to inspect a new terrain version.
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const sites = new Set([
  'sao-bento',
  'paco-arquiepiscopal-braga', 'hospital-de-santo-antonio', 'casino-da-povoa', 'mosteiro-de-rendufe',
  'santuario-dos-remedios', 'matriz-barcelos', 'igreja-de-santa-clara-porto', 'se-de-vila-real',
  'muralhas-fernandinas', 'fortaleza-de-valenca', 'forte-santiago-da-barra',
  'castelo-de-lindoso', 'castelo-de-braganca', 'castelo-de-mogadouro',
  'serra-do-pilar', 'paco-episcopal-do-porto', 'casa-do-infante', 'santo-ildefonso',
  'sao-goncalo-amarante', 'igreja-da-lapa-porto', 'igreja-dos-grilos', 'se-de-lamego',
  'paco-dos-duques', 'coliseu-do-porto', 'alfandega-do-porto', 'caves-de-gaia',
  'mosteiro-santa-clara-vila-do-conde', 'castelo-de-numao', 'castelo-de-lamego', 'castelo-de-penedono',
  'igreja-do-bonfim', 'basilica-de-torre-de-moncorvo', 'paco-dos-condes-barcelos',
  'palacio-do-raio', 'mercado-ferreira-borges', 'igreja-da-trindade-porto', 'igreja-de-santa-marinha-gaia',
  'castelo-de-lanhoso', 'castelo-de-algoso', 'forte-do-cao', 'forte-de-sao-joao-da-foz',
]);
const { values } = parseArgs({ options: {
  tiles: { type: 'string', default: 'data/tiles-v11' },
  out: { type: 'string' },
} });
if (!values.out) throw new Error('Supply --out for the survey controls');
const read = tileReader(values.tiles);
const world = createWorld(read);
const result = [];
for (const site of LANDMARKS) {
  if (!sites.has(site.id)) continue;
  const [e, n] = project(0, site.lon, site.lat);
  const i0 = Math.floor(e / 4), j0 = Math.floor(n / 4);
  const model = createLandmark(site.id, { THREE: adapter, settings: { quality: 'high' } });
  const rows = new Map();
  function station(x, z) {
    const i = Math.floor((e + x) / 4), j = Math.floor((n - z) / 4);
    for (let b = j - 1; b <= j + 2; b++) {
      if (!rows.has(b)) rows.set(b, new Set());
      const row = rows.get(b);
      for (let a = i - 1; a <= i + 2; a++) row.add(a);
    }
  }
  try {
    model.rotation.y = -site.rotationDeg * Math.PI / 180;
    for (const part of partsFor(model)) for (const triangle of part.triangles) {
      for (let k = 0; k < 3; k++) {
        const [x, , z] = triangle[k], [a, , b] = triangle[(k + 1) % 3];
        const count = Math.max(1, Math.ceil(Math.hypot(a - x, b - z) / 4));
        for (let i = 0; i < count; i++) station(x + (a - x) * i / count, z + (b - z) * i / count);
      }
    }
  } finally { disposeLandmark(model); }
  const runs = [];
  for (const [j, row] of [...rows].sort(([a], [b]) => a - b)) {
    let run, previous = -Infinity;
    for (const i of [...row].sort((a, b) => a - b)) {
      if (i !== previous + 1) {
        run = [j - j0, i - i0];
        runs.push(run);
      }
      run.push(Math.round(world.ground(0, i * 4, j * 4).h * 100));
      previous = i;
    }
  }
  result.push('  ' + JSON.stringify(site.id) + ': [\n' +
    runs.map(row => '    ' + JSON.stringify(row)).join(',\n') + '\n  ],');
}
writeFileSync(values.out, '// L0 4 m terrain lattice controls in centimetres. Regenerate with w343-r28-sample.mjs.\n' +
  'export const WALL_GRADES = {\n' + result.join('\n') + '\n};\n', { flag: 'wx' });
