// Read-only counterfactual: plaza planner knobs vs flow count, length and coverage per square.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
const R = process.argv[2].split(String.fromCharCode(92)).join('/') + '/';
const imp = p => import(pathToFileURL(R + p).href);
const { decodeTile } = await imp('shared/tilecodec.js');
const { terrainSampler } = await imp('client/ground/terrain.js');
const { waterSites } = await imp('client/decor/water-sites.js');
const V = await import(pathToFileURL(process.argv[3]).href);
const cases = [
  ['comercio', -171, -208, [677181958]],
  ['rossio-n', -171, -206, [1317749306]],
  ['rossio-s', -171, -207, [1317749306]],
  ['aliados', -79, 321, [-3012011, -14169425, 227888382]],
  ['liberdade', -79, 320, [-14169426, 395126874, 215138083, -14169425]],
  ['giraldo', 38, -238, [221910079]],
];
function inside(rings, x, y) {
  let k = false;
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const a = r[i + 1], b = r[j + 1];
    if ((a > y) !== (b > y) && x < r[i] + (r[j] - r[i]) * (y - a) / (b - a)) k = !k;
  }
  return k;
}
function segDist(px, py, f) {
  const dx = f[3] - f[0], dy = f[4] - f[1], L2 = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, ((px - f[0]) * dx + (py - f[1]) * dy) / L2));
  return Math.hypot(px - f[0] - t * dx, py - f[1] - t * dy);
}
const variants = { base: {}, noService: { noService: true }, noTrees: { noTrees: true },
  wide: { wide: true }, all: { noService: true, noTrees: true, wide: true } };
for (const [name, x, y, ids] of cases) {
  const tile = { ...decodeTile(gunzipSync(readFileSync(`${R}data/tiles-v10/0/0/${x}/${y}.bin.gz`))), zone: 0, x, y, level: 0, originX: x * 512, originY: y * 512, size: 512 };
  const heightAt = terrainSampler(tile), water = waterSites(tile);
  const paths = tile.roads.filter(r => r.pts?.length >= 4).map(r => ({ road: r,
    vertices: [{ x: r.pts[0], y: r.pts[1] }, { x: r.pts.at(-2), y: r.pts.at(-1) }] }));
  for (const [vname, knobs] of Object.entries(variants)) {
    Object.assign(V.KNOB, { noService: false, noTrees: false, wide: false, log: vname === 'base' && process.argv.includes('--log') }, knobs);
    const t0 = performance.now();
    const squares = V.planPlazaCrowds(tile, paths, heightAt, water);
    const ms = performance.now() - t0;
    const rows = [];
    for (const id of ids) {
      const area = tile.areas.find(a => a.id === id);
      if (!area) continue;
      const sq = squares.find(s => s.id === id);
      let cells = 0, covered = 0;
      const r = area.rings[0];
      let w = 1e9, s = 1e9, e = -1e9, n = -1e9;
      for (let i = 0; i < r.length; i += 2) { w = Math.min(w, r[i]); e = Math.max(e, r[i]); s = Math.min(s, r[i + 1]); n = Math.max(n, r[i + 1]); }
      for (let py = s + 2; py < n; py += 4) for (let px = w + 2; px < e; px += 4) {
        if (!inside(area.rings, px, py)) continue;
        cells++;
        if (sq && sq.flows.some(f => segDist(px, py, f) <= 10)) covered++;
      }
      const len = sq ? sq.flows.reduce((t, f) => t + Math.hypot(f[3] - f[0], f[4] - f[1]), 0) : 0;
      rows.push(`${id}:${sq ? `flows=${sq.flows.length} len=${Math.round(len)}m cover10m=${(covered / cells * 100).toFixed(0)}% groups=${sq.groups.length}` : 'NOT ADMITTED'}`);
    }
    console.log(`${name.padEnd(10)} ${vname.padEnd(9)} plan ${ms.toFixed(1)}ms squares=${squares.length} | ${rows.join(' | ')}`);
  }
}
