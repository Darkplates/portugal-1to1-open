// DEM vs mapped lake polygon: terrain below lake level outside the polygon, and above it inside.
import { readFileSync, existsSync } from 'node:fs'; import { gunzipSync } from 'node:zlib'; import { pathToFileURL } from 'node:url';
const R = process.argv[2]; const [lon, lat, rad] = process.argv.slice(3).map(Number);
const imp = p => import(pathToFileURL(R + '/' + p).href);
const { project, zoneForLonLat, tileOf } = await imp('shared/geo.js'); const { decodeTile } = await imp('shared/tilecodec.js');
const { terrainSampler } = await imp('client/ground/terrain.js'); const { isInlandLake } = await imp('client/ground/inland-shore.js');
function near(px, py, a) { for (const r of a.rings) for (let b = 0, k = r.length - 2; b < r.length; k = b, b += 2) { const x0 = r[k], y0 = r[k + 1], dx = r[b] - x0, dy = r[b + 1] - y0, q = dx * dx + dy * dy; if (!q) continue; const u = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / q)); if (Math.hypot(px - x0 - u * dx, py - y0 - u * dy) < 60) return true; } return false; }
function inside(ring, x, y) { let c = false; for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) { const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
const zone = zoneForLonLat(lon); const [x, y] = project(zone, lon, lat);
const [tx0, ty0] = tileOf(0, x - rad, y - rad), [tx1, ty1] = tileOf(0, x + rad, y + rad);
const st = {};
for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
  const path = `${R}/data/tiles-v10/${zone}/0/${tx}/${ty}.bin.gz`; if (!existsSync(path)) continue;
  const t = decodeTile(gunzipSync(readFileSync(path))); const lakes = (t.areas ?? []).filter(isInlandLake); if (!lakes.length) continue;
  const sample = terrainSampler(t);
  for (let py = 2; py < t.size; py += 4) for (let px = 2; px < t.size; px += 4) {
    const lake = lakes.find(a => inside(a.rings[0], px, py) && !a.rings.slice(1).some(r => inside(r, px, py)));
    const h = sample(px, py);
    for (const a of lake ? [lake] : lakes) { const s = (st[a.name || a.id] ??= { inBelow: 0, inAbove: 0, outBelow: 0 });
      if (lake) { if (h <= a.z) s.inBelow++; else s.inAbove++; } else if (h < a.z - 0.35 && near(px, py, a)) { s.outBelow++; break; } }
  }
}
console.log(st);
