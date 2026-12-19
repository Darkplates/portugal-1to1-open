import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const root = new URL('../../', import.meta.url);
export const shots = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave28-W170.json', root), 'utf8'));

export function laneFixture(shot) {
  const [e, n] = project(0, shot.lon, shot.lat);
  const [x, y] = tileOf(0, e, n);
  const key = `0/0/${x}/${y}`;
  const file = new URL(`data/tiles-v8/${key}.bin.gz`, root);
  const load = () => decodeTile(gunzipSync(readFileSync(file)));
  return { e, n, x, y, key, file, load, present: existsSync(file) };
}

// Independent vertical ray through indexed triangles in zone-local coordinates.
export function meshHeight(meshes, x, y) {
  let height = -Infinity;
  for (const { positions: p, indices } of meshes) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ax = p[a], ay = -p[a + 2], bx = p[b], by = -p[b + 2], cx = p[c], cy = -p[c + 2];
      if (x < Math.min(ax, bx, cx) - 1e-4 || x > Math.max(ax, bx, cx) + 1e-4 ||
          y < Math.min(ay, by, cy) - 1e-4 || y > Math.max(ay, by, cy) + 1e-4) continue;
      const det = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(det) < 1e-8) continue;
      const u = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / det;
      const v = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / det;
      const w = 1 - u - v;
      if (Math.min(u, v, w) >= -1e-4) height = Math.max(height, u * p[a + 1] + v * p[b + 1] + w * p[c + 1]);
    }
  }
  return height;
}
