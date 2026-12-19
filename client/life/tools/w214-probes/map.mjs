// Read-only ASCII map of one square plan: polygon, traffic roads, flows, groups, camera.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
const R = process.argv[2].split(String.fromCharCode(92)).join('/') + '/';
const imp = p => import(pathToFileURL(R + p).href);
const { decodeTile } = await imp('shared/tilecodec.js');
const { project, zoneForLonLat } = await imp('shared/geo.js');
const { ROAD, RF, enumName, PT } = await imp('shared/enums.js');
const { build } = await imp('client/life/build.js');
const [, , , tx, ty, sqId, lat, lon, cell = '4'] = process.argv;
const x = +tx, y = +ty, C = +cell;
const zone = 0, ox = x * 512, oy = y * 512;
const tile = decodeTile(gunzipSync(readFileSync(`${R}data/tiles-v10/0/0/${x}/${y}.bin.gz`)));
const { data } = build({ ...tile, zone, x, y, level: 0, originX: ox, originY: oy, size: 512 }, { level: 0 });
const sq = data.squares.find(s => String(s.id) === sqId);
const area = tile.areas.find(a => String(a.id) === sqId);
const bb = (() => {
  if (sq) return sq.bounds;
  const r = area.rings[0]; let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); }
  return [a - 30, b - 30, c + 30, d + 30];
})();
const [w, s, e, n] = bb;
const W = Math.ceil((e - w + 40) / C), H = Math.ceil((n - s + 40) / C);
const grid = Array.from({ length: H }, () => Array(W).fill(' '));
const put = (px, py, ch, force) => {
  const i = Math.floor((px - w + 20) / C), j = H - 1 - Math.floor((py - s + 20) / C);
  if (i >= 0 && i < W && j >= 0 && j < H && (force || grid[j][i] === ' ' || grid[j][i] === '.')) grid[j][i] = ch;
};
function inside(rings, px, py) {
  let k = false;
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const a = r[i + 1], b = r[j + 1];
    if ((a > py) !== (b > py) && px < r[i] + (r[j] - r[i]) * (py - a) / (b - a)) k = !k;
  }
  return k;
}
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const px = w - 20 + (i + .5) * C, py = s - 20 + (H - 1 - j + .5) * C;
  if (area && inside(area.rings, px, py)) grid[j][i] = '.';
}
const traffic = r => r.cls <= ROAD.SERVICE || r.cls === ROAD.LINK || r.cls === ROAD.RAIL;
const roadsSeen = {};
for (const r of tile.roads) {
  const t = traffic(r) && !r.layer && !(r.flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE));
  for (let i = 2; i < r.pts.length; i += 2) {
    const L = Math.hypot(r.pts[i] - r.pts[i - 2], r.pts[i + 1] - r.pts[i - 1]);
    for (let k = 0; k <= L; k += C / 2) {
      const px = r.pts[i - 2] + (r.pts[i] - r.pts[i - 2]) * k / L, py = r.pts[i - 1] + (r.pts[i + 1] - r.pts[i - 1]) * k / L;
      if (px > w - 20 && px < e + 20 && py > s - 20 && py < n + 20) {
        put(px, py, t ? '#' : (r.flags & RF.AREA_EDGE ? '' : '+') || '~');
        const key = enumName(ROAD, r.cls) + (t ? '(traffic)' : '') + (r.flags & RF.AREA_EDGE ? '[AREA_EDGE]' : '');
        roadsSeen[key] = (roadsSeen[key] ?? 0) + 1;
      }
    }
  }
}
if (sq) {
  for (const f of sq.flows) {
    const L = Math.hypot(f[3] - f[0], f[4] - f[1]);
    for (let k = 0; k <= L; k += C / 2) put(f[0] + (f[3] - f[0]) * k / L, f[1] + (f[4] - f[1]) * k / L, '-', true);
    put(f[0], f[1], 'O', true); put(f[3], f[4], 'O', true);
  }
  for (const g of sq.groups) for (const p of g.people) put(p.x, p.y, g.kind[0].toUpperCase(), true);
}
for (const p of tile.points) if ([PT.STATUE, PT.SUBWAY_ENTRANCE, PT.BUS_STOP, PT.TRAM_STOP, PT.FOUNTAIN].includes(p.kind))
  put(p.x, p.y, { [PT.STATUE]: 'S', [PT.SUBWAY_ENTRANCE]: 'M', [PT.BUS_STOP]: 'b', [PT.TRAM_STOP]: 't', [PT.FOUNTAIN]: 'F' }[p.kind], true);
for (const p of tile.points) if (p.kind === PT.TREE) put(p.x, p.y, 'T');
if (lat) {
  const [ce, cn] = project(zoneForLonLat(+lon, +lat), +lon, +lat);
  put(ce - ox, cn - oy, '@', true);
  console.log('camera local', (ce - ox).toFixed(1), (cn - oy).toFixed(1));
}
console.log(`square ${sqId} bounds ${[w, s, e, n].map(Math.round)} flows ${sq?.flows.length} groups ${sq?.groups.length} metres ${sq?.metres?.toFixed(0)} shops ${sq?.shops} transit ${sq?.transit}`);
console.log('flow lengths', sq?.flows.map(f => Math.round(Math.hypot(f[3] - f[0], f[4] - f[1]))).join(' '));
console.log('roads near', JSON.stringify(roadsSeen));
console.log(`legend: . polygon  # traffic road  + foot road  - flow  O portal  @ camera  S statue M metro b bus t tram; cell ${C} m; north up`);
console.log(grid.map(r => r.join('')).join('\n'));
