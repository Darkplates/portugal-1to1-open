import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { ARCH, BF, MAT } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const root = new URL('../../', import.meta.url);
const featureRoot = new URL('data/features-v4/', root);
const tileRoot = new URL('data/tiles-v10/', root);
if (!existsSync(featureRoot) || !existsSync(tileRoot)) {
  console.log('SKIP: national v4 features and v10 tiles are required');
  process.exit(0);
}
const skip = BF.UNDERGROUND | BF.OUTLINE_HAS_PARTS | BF.LANDMARK;
const visited = new Set(), changed = [];
for (const zone of [0, 1, 2, 3, 4]) {
  for (const bucket of readdirSync(new URL(`${zone}/`, featureRoot))) {
    if (!bucket.endsWith('.ndjson.gz')) continue;
    const data = gunzipSync(readFileSync(new URL(`${zone}/${bucket}`, featureRoot))).toString();
    for (const match of data.matchAll(/^\{"t":"b".*"building:material":"[^"]*\b(?:glass|mirror)\b[^"]*".*$/gim)) {
      const { id, rings } = JSON.parse(match[0]);
      if (!rings?.[0]?.length) continue;
      const key = `${zone}/${id}`;
      if (visited.has(key)) continue;
      visited.add(key);
      let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
      for (const [e, n] of rings[0]) {
        west = Math.min(west, e);
        east = Math.max(east, e);
        south = Math.min(south, n);
        north = Math.max(north, n);
      }
      const [x, y] = tileOf(0, (west + east) / 2, (south + north) / 2);
      const file = new URL(`${zone}/0/${x}/${y}.bin.gz`, tileRoot);
      if (!existsSync(file)) continue;
      const tile = decodeTile(gunzipSync(readFileSync(file)));
      const record = tile.buildings.find(building => building.id === id);
      if (record?.material === MAT.GLASS && record.archetype === ARCH.RETAIL_BOX && !(record.flags & skip)) {
        const meshes = buildBuildings({ ...tile, buildings: [record] }, { detail: 1, infillPlan: [] });
        const glass = meshes.find(mesh => mesh.key === 'bld.glass');
        if (glass?.attrs.aArch.array.includes(ARCH.RETAIL_BOX)) changed.push({ id, name: record.name, tile: [zone, x, y] });
      }
    }
  }
}
console.log(JSON.stringify({ checked: visited.size, changed: changed.length, records: changed }, null, 2));
