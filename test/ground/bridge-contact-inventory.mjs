import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

export function pathLength(points) {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return length;
}

// features-v4 is the exact OSM input of v10. PTT1's bridge flag also
// includes other bridge=* values, so it cannot identify bridge=yes alone.
export function bridgeInventory(root, progress = () => {}, { minLength = 60, allBridgeValues = false, includeTags = false } = {}) {
  const ways = new Map(), zones = [];
  for (let zone = 0; zone < 5; zone++) {
    const directory = join(root, String(zone));
    const shards = readdirSync(directory).filter(name => name.endsWith('.ndjson.gz'));
    let matched = 0;
    for (const shard of shards) {
      const source = gunzipSync(readFileSync(join(directory, shard))).toString();
      const found = allBridgeValues ? /^[^\n]*"bridge":"[^"]+"[^\n]*$/gm : /^[^\n]*"bridge":"yes"[^\n]*$/gm;
      for (const record of source.matchAll(found)) {
        const { t, id, pts, tags } = JSON.parse(record[0]);
        const tagged = allBridgeValues ? tags?.bridge && !['no', 'false', '0'].includes(tags.bridge) : tags?.bridge === 'yes';
        if (t !== 'l' || !tagged || !Number.isSafeInteger(id) || id <= 0 ||
            (!tags.highway && !tags.railway) || !Array.isArray(pts) || pts.length < 2) continue;
        const length = pathLength(pts), key = `${zone}/${id}`;
        if (ways.has(key) && ways.get(key).length >= length) continue;
        ways.set(key, { zone, id, length, pts, name: tags['bridge:name'] || tags.name || tags.ref || '',
          highway: tags.highway, railway: tags.railway, ...(includeTags && { tags }) });
        matched++;
      }
    }
    const candidates = [...ways.values()].filter(way => way.zone === zone && way.length > minLength).length;
    const row = { zone, shards: shards.length, records: matched, candidates };
    zones.push(row);
    progress(row);
  }
  return { zones, ways: [...ways.values()].filter(way => way.length > minLength).sort((a, b) => a.zone - b.zone || a.id - b.id) };
}

if (import.meta.main) {
  const [output, root = 'data/features-v4', mode] = process.argv.slice(2);
  if (!output) throw new Error('Provide an output JSON path');
  const includeTags = mode === '--all-bridges-with-tags';
  const allBridges = mode === '--all-bridges' || includeTags;
  if (mode && !allBridges) throw new Error(`Unknown inventory mode: ${mode}`);
  const options = allBridges ? { minLength: 0, allBridgeValues: true, includeTags } : undefined;
  const result = bridgeInventory(root, row => console.log(JSON.stringify(row)), options);
  writeFileSync(output, JSON.stringify(result));
  console.log(`${result.ways.length} ${allBridges ? 'active bridge ways' : 'source ways above 60 m'}`);
}
