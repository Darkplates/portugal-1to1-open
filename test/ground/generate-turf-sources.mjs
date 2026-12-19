import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const source = process.argv[2] ?? 'data/features-v4';
const output = process.argv[3] ?? 'client/ground/turf-sources.js';
const stableArray = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const rows = [];
  for (let i = 0; i < sorted.length; i += 12) rows.push('  ' + sorted.slice(i, i + 12).join(', ') + ',');
  return rows.join('\n');
};
const grass = new Set(), hardSports = new Set();
const sports = new Set(['pitch', 'track', 'sports_centre', 'golf_course', 'stadium']);
const soft = new Set(['grass', 'artificial_turf', 'artificial_grass', 'turf']);
for (let zone = 0; zone < 5; zone++) {
  const directory = join(source, String(zone));
  for (const name of readdirSync(directory).filter(name => name.endsWith('.ndjson.gz'))) {
    const records = gunzipSync(readFileSync(join(directory, name))).toString();
    for (const line of records.matchAll(/^[^\n]*"(?:landuse":"grass"|irrigat(?:ion|ed)":"yes"|leisure":"(?:pitch|track|sports_centre|golf_course|stadium)")[^\n]*$/gm)) {
      const { id, t, tags } = JSON.parse(line[0]);
      if (t !== 'a' || !Number.isSafeInteger(id)) continue;
      if (tags.landuse === 'grass' || tags.irrigated === 'yes' || tags.irrigation === 'yes') grass.add(id);
      if (sports.has(tags.leisure) && tags.surface && !soft.has(tags.surface)) hardSports.add(id);
    }
  }
}
writeFileSync(output, `// Generated from the v10 source tags by test/ground/generate-turf-sources.mjs.
// PTT1 encodes both landuse=grass and natural grassland or meadow as AREA.GRASS.
// Include explicitly irrigated grassland in the managed surface lookup.
export const mappedGrass = [
${stableArray(grass)}
];

export const nonTurfSports = [
${stableArray(hardSports)}
];
`);
console.log({ grass: grass.size, nonTurfSports: hardSports.size });
