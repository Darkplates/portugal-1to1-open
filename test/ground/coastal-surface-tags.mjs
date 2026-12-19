// Extract explicit non-sand beach tags lost from the PTT1 area record.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { coastlineChains } from '../../client/ground/coast-source.js';
import { TILE_SIZE } from '../../shared/enums.js';

const zoneCell = TILE_SIZE[2], pad = 1024;
const groups = {};
const tag = /"natural":"(?:shingle|beach)"/;
for (let zone = 0; zone < 5; zone++) {
  const keys = new Set(), ids = new Set();
  for (const chain of coastlineChains(zone)) for (let i = 2; i < chain.length; i += 2) {
    const west = Math.floor((Math.min(chain[i - 2], chain[i]) - pad) / zoneCell);
    const east = Math.floor((Math.max(chain[i - 2], chain[i]) + pad) / zoneCell);
    const south = Math.floor((Math.min(chain[i - 1], chain[i + 1]) - pad) / zoneCell);
    const north = Math.floor((Math.max(chain[i - 1], chain[i + 1]) + pad) / zoneCell);
    for (let y = south; y <= north; y++) for (let x = west; x <= east; x++) keys.add(x + '_' + y);
  }
  for (const key of keys) {
    let source;
    try { source = gunzipSync(readFileSync('data/features-v4/' + zone + '/' + key + '.ndjson.gz')).toString(); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    for (const line of source.split('\n')) {
      if (!tag.test(line)) continue;
      const { id, rings, tags } = JSON.parse(line);
      if (!rings || !Number.isSafeInteger(id)) continue;
      if (tags.natural === 'shingle' || tags.natural === 'beach' && tags.surface && tags.surface.toLowerCase() !== 'sand') ids.add(id);
    }
  }
  groups[zone] = [...ids].sort((a, b) => a - b);
  console.log(zone, keys.size, ids.size);
}
if (process.argv[2]) {
  const header = "// Explicit non-sand beach tags from the coastal feature buckets. PTT1\n// stores these ways as AREA.BEACH and drops the underlying surface tags.\n// Refresh with node test/ground/coastal-surface-tags.mjs client/ground/beach-materials.js.\n";
  const content = Object.values(groups).map(ids => {
    const rows = [];
    for (let i = 0; i < ids.length; i += 9) rows.push('    ' + ids.slice(i, i + 9).join(', ') + ',');
    return '  new Set([\n' + rows.join('\n') + '\n  ]),';
  });
  const lookup = 'export function hasNonSandSource(zone, id) {\n  return nonSand[zone]?.has(id) ?? false;\n}\n';
  writeFileSync(process.argv[2], header + 'const nonSand = [\n' + content.join('\n') + '\n];\n\n' + lookup);
}
