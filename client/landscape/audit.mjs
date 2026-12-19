import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { bakeCell } from '../../pipeline/bake/cell.js';
import { createFeatureStore, loadDependencies, readRecords } from '../../pipeline/bake/inputs.js';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';
import { l2CellOf, project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { build, MODEL, STRIDE } from './build.js';
import { PRESETS } from './preview-fixture.js';

const tokens = {
  vineyard: /vineyard/i, orchard: /orchard/i, farmland: /farmland/i,
  forest: /forest|wood/i, estates: /\bquinta\b|\bmonte\b/i, granaries: /granary|espigueir/i,
  canal: /canal|levada/i, salt: /salt_pond|saltmarsh|salina/i,
  rice: /\brice\b|arroz/i, olive: /olive|olea|olival/i, banana: /banan|musa/i,
  greenhouse: /greenhouse|estufa/i, dryStone: /(?:dry_stone|stone|basalt)/i,
};
const args = process.argv.slice(2);
const [root = 'data/features', terrainDir = 'data/terrain'] = args.filter(arg => arg !== '--bake');
const doingBake = args.includes('--bake');
const terrain = openTerrainStore(terrainDir);
const featureStore = doingBake ? createFeatureStore(root) : null;
const deps = doingBake ? await loadDependencies({ terrain: terrainDir }) : null;
const rows = [];
for (const [biome, { lon, lat }] of Object.entries(PRESETS)) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat), [bx, by] = l2CellOf(e, n);
  const file = join(root, String(zone), `${bx}_${by}.ndjson.gz`);
  try { await access(file); }
  catch { rows.push({ biome, bucket: file, status: 'unavailable' }); continue; }
  const counts = {}, seen = new Set();
  for await (const feature of readRecords(file, true)) {
    const key = `${feature.t}/${feature.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const properties = Object.values(feature.tags ?? {}).join(' ');
    for (const [category, pattern] of Object.entries(tokens)) {
      if (pattern.test(properties)) counts[category] = (counts[category] ?? 0) + 1;
    }
  }
  const hasTerrain = Boolean(terrain.getCell(zone, bx, by));
  const row = { biome, zone, bx, by, uniqueRecords: seen.size, ...counts,
    dsm: hasTerrain ? Number(terrain.sample(zone, e, n).toFixed(2)) : null };
  if (doingBake && hasTerrain) {
    const [tx, ty] = tileOf(0, e, n);
    const counts = {}, report = { places: [], classifier: { shared: 0, fallback: 0 } };
    const names = Object.keys(MODEL);
    let tiles = 0;
    for await (const tile of bakeCell({ zone, bx, by }, featureStore, deps, report)) {
      if (tile.level > 0) break;
      if (Math.abs(tile.x - tx) > 1 || Math.abs(tile.y - ty) > 1) continue;
      const { data } = build(decodeTile(encodeTile(tile)));
      tiles++;
      for (const { model, values } of data?.groups ?? []) {
        counts[names[model]] = (counts[names[model]] ?? 0) + values.length / STRIDE;
      }
    }
    row.bake = { tiles, counts };
  }
  rows.push(row);
}
console.log(JSON.stringify(rows, null, 2));
