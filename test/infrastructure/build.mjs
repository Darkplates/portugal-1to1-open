import { writeFileSync } from 'node:fs';
import { layout } from './layout.mjs';
import { sources } from './scan.mjs';

const sites = Array.from(sources(),layout);
for (const {name,objects} of sites) {
  if (!objects.length) throw new Error('No placements for '+name+'. Check features-v4 and tiles-v10.');
  const counts = Object.entries(Object.groupBy(objects,o=>o[0]));
  console.log(name,counts.map(([kind,items])=>kind+'='+items.length).join(' '));
}
const header = '// Derived from OpenStreetMap contributors (ODbL). See NOTES.md.\n';
const data = JSON.stringify(sites).replaceAll('],["','],\n["');
writeFileSync('client/infrastructure/sites.js',header+'export const sites = '+data+';\n');
