// Read-only replay: walkers per 1000 m2 inside each target square polygon and in-frustum bands.
// Usage: node density.mjs <repo> [siteName ...] [--hour=17] [--low]
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
const R = process.argv[2].split(String.fromCharCode(92)).join('/') + '/';
process.chdir(R);
const imp = p => import(pathToFileURL(R + p).href);
const { decodeTile } = await imp('shared/tilecodec.js');
const { project, zoneForLonLat } = await imp('shared/geo.js');
const { AREA } = await imp('shared/enums.js');
const { crowdWeatherInput, replayCrowdWeather } = await imp('client/life/measure-crowd-weather.mjs');
const { inspectPlazaCrowd } = await imp('client/life/measure-plaza-crowds.mjs');

const args = process.argv.slice(3);
const hourArg = args.find(a => a.startsWith('--hour='));
const preset = args.includes('--low') ? 'low' : 'high';
// ids: OSM area ids forming the square (all tile pieces); centre: a point inside.
const SITES = [
  { name: 'rossio', lat: 38.7140, lon: -9.1395, yaw: 0, time: 17, ids: [1317749306] },
  { name: 'comercio-arch', lat: 38.7080, lon: -9.1365, yaw: 0, time: 17, ids: [677181958] },
  { name: 'comercio-centre', lat: 38.70761, lon: -9.13649, yaw: 0, time: 17, ids: [677181958] },
  { name: 'aliados-arch', lat: 41.1475, lon: -8.6110, yaw: 0, time: 13, ids: [-3012011, -14169425, 226668149] },
  { name: 'aliados-arch17', lat: 41.1475, lon: -8.6110, yaw: 0, time: 17, ids: [-3012011, -14169425, 226668149] },
  { name: 'aliados-mid', lat: 41.14824, lon: -8.61102, yaw: 0, time: 17, ids: [-3012011, -14169425, 226668149] },
  { name: 'santa-catarina', lat: 41.1490, lon: -8.6060, yaw: 0, time: 17, ids: [-3047133] },
  { name: 'liberdade', lat: 41.14625, lon: -8.61115, yaw: 0, time: 17, ids: [-14169426, 395126874, 215138083] },
  { name: 'giraldo', lat: 38.57084, lon: -7.90954, yaw: -1.6, time: 17, ids: [221910079] },
  { name: 'viana-republica', lat: 41.69339, lon: -8.82838, yaw: 0, time: 17, ids: 'auto' },
];
const wanted = args.filter(a => !a.startsWith('--'));
const ringArea = r => { let t = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) t += r[j] * r[i + 1] - r[i] * r[j + 1]; return Math.abs(t) / 2; };
function inside(rings, x, y) {
  let k = false;
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const a = r[i + 1], b = r[j + 1];
    if ((a > y) !== (b > y) && x < r[i] + (r[j] - r[i]) * (y - a) / (b - a)) k = !k;
  }
  return k;
}

for (const site of SITES) {
  if (wanted.length && !wanted.includes(site.name)) continue;
  const time = hourArg ? +hourArg.split('=')[1] : site.time;
  const view = { name: site.name, lat: site.lat, lon: site.lon, eye: 1.7, yaw: site.yaw, pitch: -.05, date: '2026-05-15', time, weather: 'clear_nortada' };
  const zone = zoneForLonLat(site.lon, site.lat), [e, n] = project(zone, site.lon, site.lat);
  const tx = Math.floor(e / 512), ty = Math.floor(n / 512);
  const polys = [];
  let ids = site.ids;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const file = `data/tiles-v10/0/${zone}/${tx + dx}/${ty + dy}.bin.gz`;
    if (!existsSync(file)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    const ox = (tx + dx) * 512, oy = (ty + dy) * 512;
    if (ids === 'auto') {
      const hit = tile.areas.filter(a => a.cls === AREA.PLAZA && inside(a.rings, e - ox, n - oy));
      if (hit.length) ids = hit.map(a => a.id);
    }
    for (const a of tile.areas ?? []) {
      if (!Array.isArray(ids) || !ids.includes(a.id) || ![AREA.PLAZA, AREA.FOOTWAY_AREA].includes(a.cls)) continue;
      const rings = a.rings.map(r => r.map((v, i) => v + (i % 2 ? oy : ox)));
      polys.push({ id: a.id, name: a.name, tile: `${tx + dx}/${ty + dy}`, rings,
        metres: ringArea(rings[0]) - rings.slice(1).reduce((t, h) => t + ringArea(h), 0) });
    }
  }
  const metres = polys.reduce((t, p) => t + p.metres, 0);
  const t0 = performance.now();
  const input = await crowdWeatherInput(view, 'data/tiles-v10', { preset, radius: preset === 'low' ? 400 : 760, includeDecor: true });
  const buildMs = performance.now() - t0;
  let extra;
  const run = await replayCrowdWeather(view, input, { preset, settleSeconds: 40, inspect(life, frame, unobstructed) {
    const snap = inspectPlazaCrowd(life, frame, unobstructed);
    const sim = life.simulation;
    const inPoly = {}, perSquare = {};
    const cls = w => !w.lane ? 'lingering' : w.lane.square ? 'crossing' : w.lane.plaza ? 'local-area' : (w.lane.path.cls >= 12 && w.lane.path.cls <= 15 ? 'footway' : 'sidewalk');
    for (const w of sim.walkers) {
      if (w.lane.square) perSquare[w.lane.path.source] = (perSquare[w.lane.path.source] ?? 0) + 1;
      if (polys.some(p => inside(p.rings, w.at.e, w.at.n))) inPoly[cls(w)] = (inPoly[cls(w)] ?? 0) + 1;
    }
    for (const g of sim.squareGuests) {
      if (polys.some(p => inside(p.rings, g.at.e, g.at.n))) inPoly['guest-' + g.kind] = (inPoly['guest-' + g.kind] ?? 0) + 1;
    }
    // Squares considered by populateSquares (within 105 m of bounds).
    const nearby = [];
    for (const tile of sim.graph.tiles.values()) for (const sq of tile.squares ?? []) {
      const [w, s, ea, no] = sq.bounds;
      const d = Math.hypot(Math.max(w - e, e - ea, 0), Math.max(s - n, n - no, 0));
      if (d < 105) nearby.push({ osm: sq.osmId, d: Math.round(d), m2: Math.round(sq.metres), flows: sq.lanes.length / 2, crossers: perSquare[sq.osmId] ?? 0 });
    }
    nearby.sort((a, b) => a.d - b.d);
    const total = Object.values(inPoly).reduce((t, v) => t + v, 0);
    extra = { inPoly, total, nearby, moving: sim.walkers.length, guests: sim.squareGuests.length,
      crossersAll: sim.walkers.filter(w => w.lane.square).length };
    return snap;
  } });
  const sum = o => Object.values(o ?? {}).reduce((t, r) => ({ near: t.near + r.near, mid: t.mid + r.mid }), { near: 0, mid: 0 });
  const vis = sum(run.snapshot.visible);
  console.log(JSON.stringify({ site: site.name, preset, time, polygonM2: Math.round(metres), pieces: polys.map(p => `${p.id}@${p.tile}:${Math.round(p.metres)}`),
    inPolygon: extra.total, per1000m2: +(extra.total / metres * 1000).toFixed(2), inPolyByClass: extra.inPoly,
    visibleNear30: vis.near, visibleMid30to70: vis.mid, visibleByClass: run.snapshot.visible,
    movingTotal: extra.moving, crossersAll: extra.crossersAll, guests: extra.guests, squaresWithin105m: extra.nearby,
    buildMs: Math.round(buildMs), tiles: input.tiles.length }));
  run.dispose();
}
