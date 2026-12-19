// Usage: node tools/qa/paved-under-terrain.mjs <repoRoot> lat lon [radius=8] [step=1]
// Reports, per ground mesh key, the top paved surface minus the rendered L0 terrain mesh around a point.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const [root, lat, lon, R = 8, step = 1] = process.argv.slice(2).map((v, i) => i ? +v : v);
const imp = p => import(pathToFileURL(join(root, p)).href);
const { decodeTile } = await imp('shared/tilecodec.js');
const { project, tileOf, zoneForLonLat } = await imp('shared/geo.js');
const { buildRoads, buildTerrain } = await imp('client/ground/build.js');
const { sampleTerrain } = await imp('client/engine/collision.js');
const zone = zoneForLonLat(lon, lat);
const [e, n] = project(zone, lon, lat);
const [tx, ty] = tileOf(0, e, n);
const tile = decodeTile(gunzipSync(readFileSync(join(root, 'data/tiles-v8', String(zone), '0', String(tx), `${ty}.bin.gz`))));
const cx = e - tile.originX, cy = n - tile.originY;
const opts = { detail: 1 };
const terrainMesh = buildTerrain(tile, opts).meshes[0];
const meshes = buildRoads(tile, opts);
function hit(mesh, x, y) {
  const { positions: p, indices } = mesh; let h = -Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ax = p[a], ay = -p[a + 2], bx = p[b], by = -p[b + 2], qx = p[c], qy = -p[c + 2];
    if (x < Math.min(ax, bx, qx) || x > Math.max(ax, bx, qx) || y < Math.min(ay, by, qy) || y > Math.max(ay, by, qy)) continue;
    const det = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax); if (Math.abs(det) < 1e-8) continue;
    const u = ((bx - x) * (qy - y) - (by - y) * (qx - x)) / det, v = ((qx - x) * (ay - y) - (qy - y) * (ax - x)) / det, w = 1 - u - v;
    if (Math.min(u, v, w) >= -1e-4) h = Math.max(h, u * p[a + 1] + v * p[b + 1] + w * p[c + 1]);
  }
  return h;
}
const stats = {}; let covered = 0, total = 0, below = 0;
for (let dy = -R; dy <= R; dy += step) for (let dx = -R; dx <= R; dx += step) {
  const x = cx + dx, y = cy + dy; const tm = terrainMesh?.positions ? hit(terrainMesh, x, y) : -Infinity; const t = tm > -Infinity ? tm : sampleTerrain(tile.terrain, tile.size, x, y); total++;
  let top = null;
  for (const m of meshes) { const h = hit(m, x, y); if (h > -Infinity && (!top || h > top.h)) top = { h, key: m.key }; }
  if (!top) continue; covered++;
  const d = top.h - t; if (d < 0) below++;
  (stats[top.key] ??= { n: 0, min: Infinity, max: -Infinity, below: 0 }); const s = stats[top.key]; s.n++; if (d < -0.01) s.below++; s.min = Math.min(s.min, d); s.max = Math.max(s.max, d);
}
console.log('covered', covered, '/', total, 'below terrain', below);
for (const [k, s] of Object.entries(stats)) console.log("  " + k, s.n, s.min.toFixed(3), s.max.toFixed(3), "below", s.below);
