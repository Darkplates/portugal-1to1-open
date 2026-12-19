import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../../shared/tilecodec.js';
import { buildingCentre } from '../settlement-heights.js';
import { renderSettlementBuildings } from '../settlement-vernacular.js';

export function* columns(root) {
  const { zones } = JSON.parse(readFileSync(join(root, 'manifest.json')));
  for (const zone of Object.keys(zones).map(Number)) {
    const dir = join(root, String(zone), '0');
    let tiles = 0;
    for (const x of readdirSync(dir).map(Number).sort((a, b) => a - b)) {
      const rows = [];
      for (const file of readdirSync(join(dir, String(x))).sort()) {
        if (!file.endsWith('.bin.gz')) continue;
        const tile = decodeTile(gunzipSync(readFileSync(join(dir, String(x), file))));
        tiles++;
        for (const b of renderSettlementBuildings(tile)) {
          const [e, n] = buildingCentre(b);
          rows.push([b.id, tile.originX + e, tile.originY + n, b.height, b.levels,
            b.archetype, b.flags, b.style, b.name, b.landmark, b.minHeight]);
        }
      }
      yield { zone, x, rows, tiles };
    }
    if (tiles !== zones[zone].levels[0].count) throw Error('Incomplete zone ' + zone);
  }
}
