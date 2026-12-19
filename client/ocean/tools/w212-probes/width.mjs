// Mean width of the dry drawdown band per metre of mapped shoreline, and band coverage by distance.
import { readFileSync, existsSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { pathToFileURL } from 'node:url';
const R = process.argv[2]; const [lon, lat, rad] = process.argv.slice(3).map(Number);
const imp = p => import(pathToFileURL(R + '/' + p).href);
const { project, zoneForLonLat, tileOf } = await imp('shared/geo.js'); const { decodeTile } = await imp('shared/tilecodec.js');
const { terrainSampler } = await imp('client/ground/terrain.js');
const { drawdownShore, isInlandLake } = await imp('client/ground/inland-shore.js'); const { drawdownWeight } = await imp('client/ground/drawdown-material.js');
const zone = zoneForLonLat(lon); const [x, y] = project(zone, lon, lat);
const [tx0, ty0] = tileOf(0, x - rad, y - rad), [tx1, ty1] = tileOf(0, x + rad, y + rad);
let shoreLen = 0, dryArea = 0, strong = 0; const step = 2;
for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
  const path = `${R}/data/tiles-v10/${zone}/0/${tx}/${ty}.bin.gz`; if (!existsSync(path)) continue;
  const t = decodeTile(gunzipSync(readFileSync(path))); t.zone ??= zone; const S = t.size;
  for (const a of t.areas ?? []) if (isInlandLake(a)) for (const r of a.rings ?? []) for (let b = 0, k = r.length - 2; b < r.length; k = b, b += 2) {
    const [x0, y0, x1, y1] = [r[k], r[k + 1], r[b], r[b + 1]]; if ((x0 === x1 && (x0 === 0 || x0 === S)) || (y0 === y1 && (y0 === 0 || y0 === S))) continue; shoreLen += Math.hypot(x1 - x0, y1 - y0); }
  const shore = drawdownShore(t, S, 4); if (!shore) continue; const sample = terrainSampler(t); const out = new Float32Array(3);
  for (let py = step / 2; py < S; py += step) for (let px = step / 2; px < S; px += step) {
    if (!shore(px, py, out, 0)) continue; const w = out[0], lvl = out[1] / w, h = Math.abs(out[2]) / w, fb = sample(px, py) - lvl;
    if (fb < 0) continue; const k = w * drawdownWeight(fb, h); dryArea += k * step * step; if (k > 0.5) strong += step * step; }
}
console.log({ shoreLen: Math.round(shoreLen), weightedDryArea: Math.round(dryArea), strongArea: Math.round(strong), meanWidth_m: +(dryArea / shoreLen).toFixed(1), strongWidth_m: +(strong / shoreLen).toFixed(1) });
