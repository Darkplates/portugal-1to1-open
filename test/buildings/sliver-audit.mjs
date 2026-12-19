import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { ARCH, BF } from '../../shared/enums.js';
import { cleanRing, containsPoint } from '../../client/buildings/polygon.js';
import { isSliver } from '../../client/buildings/sliver.js';
import { project } from '../../shared/geo.js';

const cameras = JSON.parse(readFileSync('tools/qa/cameras/tour-w62.json')).filter(c => c.eye)
  .map(c => ({ ...c, xy: project(0, c.lon, c.lat) }));
const counts = { tiles: 0, buildings: 0, invalid: 0, narrow: 0, roof: 0, raised: 0, part: 0, tall: 0 };
const inside = [];
for (const zone of [1, 2, 3, 4, 0]) {
  const root = 'data/tiles-v10/' + zone + '/0';
  for (const x of readdirSync(root)) {
    const dir = root + '/' + x;
    const nearby = zone ? [] : cameras.filter(c => Math.abs(c.xy[0] / 512 - x) <= 2);
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.bin.gz')) continue;
      const t = decodeTile(gunzipSync(readFileSync(dir + '/' + file)));
      counts.tiles++;
      for (const b of t.buildings) {
        counts.buildings++;
        if (b.flags & (BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND)) continue;
        const ring = cleanRing(b.ring);
        if (!ring) { counts.invalid++; continue; }
        if (isSliver(ring)) {
          counts.narrow++;
          if (b.archetype === ARCH.ROOF_ONLY) counts.roof++;
          if (b.minHeight > .02) counts.raised++;
          if (b.flags & BF.PART) counts.part++;
          if (b.height >= 8) counts.tall++;
        }
        for (const c of nearby) {
          const e = c.xy[0] - t.originX, n = c.xy[1] - t.originY;
          if (b.minHeight < c.eye && b.height > c.eye && containsPoint(ring, e, n) &&
              !b.holes.some(h => containsPoint(cleanRing(h, true) ?? [], e, n))) inside.push([c.name, b.id]);
        }
      }
      if (!(counts.tiles % 50000)) console.log(counts.tiles);
    }
  }
  console.log(zone, counts, inside);
}
