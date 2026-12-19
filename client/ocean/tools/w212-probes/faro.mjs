import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
const R = process.argv[2];
const imp = p => import(pathToFileURL(R + '/' + p).href);
const { project, zoneForLonLat, tileOf } = await imp('shared/geo.js');
const { decodeTile } = await imp('shared/tilecodec.js');
const { LC, AREA } = await imp('shared/enums.js');
const { waterProfileForFeature } = await imp('client/ocean/water-optics.js');
const { ESTUARY_AREAS } = await imp('client/ocean/regions.js');
const lcName = Object.fromEntries(Object.entries(LC).map(([k, v]) => [v, k]));
const arName = Object.fromEntries(Object.entries(AREA).map(([k, v]) => [v, k]));
const pts = JSON.parse(process.argv[3]);
function inside(ring, x, y) { let c = false; for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) { const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
for (const [label, lon, lat] of pts) {
  const zone = zoneForLonLat(lon); const [x, y] = project(zone, lon, lat); const [tx, ty] = tileOf(0, x, y);
  const path = `${R}/data/tiles-v10/${zone}/0/${tx}/${ty}.bin.gz`;
  if (!existsSync(path)) { console.log(label, 'no tile'); continue; }
  const t = decodeTile(gunzipSync(readFileSync(path)));
  const lx = x - t.originX, ly = y - t.originY; const { n, cls } = t.landcover;
  const c = cls[Math.floor(ly * n / t.size) * n + Math.floor(lx * n / t.size)];
  const hits = (t.areas ?? []).filter(a => (a.rings ?? []).some((r, k) => k === 0 && inside(r, lx, ly))).map(a => `${arName[a.cls]}#${a.id}${a.name ? '(' + a.name + ')' : ''}${a.cls === AREA.WATER ? ' z=' + a.z?.toFixed?.(2) + ' prof=' + waterProfileForFeature({ ...a, zone }) + (ESTUARY_AREAS.has(a.id) ? ' ESTUARY' : '') : ''}`);
  console.log(label, `e=${x.toFixed(0)} n=${y.toFixed(0)} tile ${tx},${ty} lc=${lcName[c]}`, hits.join(' | '));
}
