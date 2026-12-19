import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const root = process.argv[2] ?? 'data/features-v3';
const ways = [];
for (const zone of readdirSync(root).filter(name => /^\d+$/.test(name)).map(Number).sort((a, b) => a - b)) {
  const directory = join(root, String(zone));
  const found = new Map();
  for (const file of readdirSync(directory).filter(name => name.endsWith('.ndjson.gz'))) {
    const records = gunzipSync(readFileSync(join(directory, file))).toString('utf8');
    for (const row of records.matchAll(/^.*"oneway":"-1".*$/gm)) {
      const { t, id, tags, pts } = JSON.parse(row[0]);
      if (t !== 'l' || tags.oneway !== '-1' || !tags.highway || pts.length < 2 || found.has(id)) continue;
      found.set(id, pts.flatMap(([e, n]) => [e, n]));
    }
  }
  for (const [id, points] of [...found].sort(([a], [b]) => a - b)) ways.push([zone, id, points]);
}
if (!ways.length) throw new Error('No reverse one-way roads found');
const source = ways.map(row => '  ' + JSON.stringify(row) + ',').join('\n');
writeFileSync(new URL('./legacy-directions.generated.js', import.meta.url),
  '// Source-order geometry from data/features-v3, © OpenStreetMap contributors (ODbL).\n' +
  '// Regenerate with node client/life/generate-legacy-directions.mjs.\nexport default [\n' + source + '\n];\n');
console.log(`Indexed ${ways.length} reverse one-way roads.`);
