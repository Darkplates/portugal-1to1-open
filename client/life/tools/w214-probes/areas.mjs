// Read-only: list plaza/footway/road areas near each square and the planPlazaCrowds output per tile.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
const R = process.argv[2].split(String.fromCharCode(92)).join('/') + '/';
const imp = p => import(pathToFileURL(R + p).href);
const { decodeTile } = await imp('shared/tilecodec.js');
const { project, zoneForLonLat } = await imp('shared/geo.js');
const { AREA, PT, ROAD, enumName } = await imp('shared/enums.js');
const { build } = await imp('client/life/build.js');
const sites = {
  rossio: [38.7139, -9.1394], comercio: [38.7076, -9.1366], aliados: [41.1478, -8.6110],
  liberdade: [41.1462, -8.6112], santaCatarina: [41.1490, -8.6060], giraldo: [38.5708, -7.9095],
  vianaRepublica: [41.6936, -8.8327],
};
const which = process.argv.slice(3);
const area = ring => { let t = 0; for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) t += ring[j] * ring[i + 1] - ring[i] * ring[j + 1]; return Math.abs(t) / 2; };
for (const [name, [lat, lon]] of Object.entries(sites)) {
  if (which.length && !which.includes(name)) continue;
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const tx = Math.floor(e / 512), ty = Math.floor(n / 512);
  console.log(`\n=== ${name} e=${e.toFixed(1)} n=${n.toFixed(1)} tile ${tx}/${ty} local ${(e - tx * 512).toFixed(0)},${(n - ty * 512).toFixed(0)}`);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = tx + dx, y = ty + dy, file = `${R}data/tiles-v10/0/${zone}/${x}/${y}.bin.gz`;
    if (!existsSync(file)) { continue; }
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const ox = x * 512, oy = y * 512;
    const rows = [];
    for (const a of tile.areas ?? []) {
      if (![AREA.PLAZA, AREA.FOOTWAY_AREA, AREA.ROAD_AREA, AREA.PARKING, AREA.GARDEN, AREA.WATER].includes(a.cls)) continue;
      const r = a.rings[0]; let w = 1e9, s = 1e9, E = -1e9, N = -1e9;
      for (let i = 0; i < r.length; i += 2) { w = Math.min(w, r[i]); E = Math.max(E, r[i]); s = Math.min(s, r[i + 1]); N = Math.max(N, r[i + 1]); }
      const cx = ox + (w + E) / 2, cy = oy + (s + N) / 2;
      if (Math.hypot(cx - e, cy - n) > 220) continue;
      const m = area(r) - a.rings.slice(1).reduce((t, h) => t + area(h), 0);
      if (m < 150) continue;
      rows.push(`  ${enumName(AREA, a.cls).padEnd(12)} id=${a.id} name=${JSON.stringify(a.name ?? '')} m2=${m.toFixed(0)} holes=${a.rings.length - 1} bbox=[${w.toFixed(0)},${s.toFixed(0)},${E.toFixed(0)},${N.toFixed(0)}] centreOff=(${(cx - e).toFixed(0)},${(cy - n).toFixed(0)}) keys=${Object.keys(a).join(',')}`);
    }
    const pts = {};
    for (const p of tile.points ?? []) {
      if (Math.hypot(ox + p.x - e, oy + p.y - n) > 150) continue;
      const k = enumName(PT, p.kind); pts[k] = (pts[k] ?? 0) + 1;
    }
    const { data } = build({ ...tile, zone, x, y, level: 0, originX: ox, originY: oy, size: 512 }, { level: 0 });
    const sq = (data?.squares ?? []).map(s => ({ id: s.id, m2: Math.round(s.metres), shops: s.shops, transit: s.transit, flows: s.flows.length,
      meanFlow: Math.round(s.flows.reduce((t, f) => t + Math.hypot(f[3] - f[0], f[4] - f[1]), 0) / s.flows.length), groups: s.groups.length,
      bounds: s.bounds.map(Math.round) }));
    if (!rows.length && !sq.length) continue;
    console.log(` tile ${x}/${y}  pts<150m: ${JSON.stringify(pts)}`);
    rows.forEach(r => console.log(r));
    console.log('  squares:', JSON.stringify(sq));
  }
}
