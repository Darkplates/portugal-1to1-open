import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { unproject } from '../../shared/geo.js';
import { ARCH, ROAD, PT, LC } from '../../shared/enums.js';
import { build, findFacade, PRESETS } from '../../client/heritage/build.js';
import { roadIndex, paletteAt } from '../../client/heritage/site.js';
import { castleHeight, cityWall } from '../../client/heritage/walls.js';
import { landmarkForWall } from '../../client/heritage/wall-masks.js';
import { selection } from '../../client/heritage/sites.js';
import { Batch, shade } from '../../client/heritage/geometry.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { hash32 } from '../../shared/hash.js';

const sites = [
  ['Prado',41.60387,-8.46406], ['Braganca',41.804,-6.748], ['Piodao',40.23,-7.825],
  ['SaoVicente',39.014118,-9.131298], ['Monsaraz',38.44285,-7.38090],
  ['Lagos',37.09928,-8.66976], ['Machico',32.718,-16.766], ['RibeiraGrande',37.822,-25.521],
  ['Serpa',37.944,-7.598], ['Silves',37.19104,-8.43781],
];

const rows = [];
const terrain = { faces: 0, samples: 0, aboveGround: 0, highest: -Infinity };
for (const [site, lat, lon] of sites) {
  const { zone, x, y } = selection({ lat, lon }, 0);
  const row = { site, tiles: 0, omitted: 0, coarse: 0, triangles: 0, peak: 0, gates: 0 };
  rows.push(row);
  for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) {
    const path = 'data/tiles-v10/' + zone + '/0/' + i + '/' + j + '.bin.gz';
    if (!existsSync(path)) continue;
    const t = decodeTile(gunzipSync(readFileSync(path)));
    row.tiles++;
    const { data } = build(t, { quality: 'high' });
    if (!data) continue;
    row.omitted += data.omitted;
    row.coarse += Number(data.coarseWalls);
    row.gates += data.gates;
    const triangles = Object.values(data.triangles).reduce((a, b) => a + b, 0);
    row.triangles += triangles;
    row.peak = Math.max(row.peak, triangles);
    for (const [kind, count] of Object.entries(data.counts)) row[kind] = (row[kind] ?? 0) + count;
    if (process.argv.includes('--targets')) targets(site, t);
    if (process.argv.includes('--terrain')) checkFootings(t);
  }
}
console.table(rows);
if (process.argv.includes('--terrain') && rows.some(r => r.cityWall) && !terrain.samples)
  throw new Error('No wall foot samples found. Check the talus selector.');
if (terrain.samples) {
  console.log(terrain);
  if (terrain.aboveGround) process.exitCode = 1;
}

// Inspect the outer foot line of each full-detail talus before budget retries.
// The darker wall-foot tint and the nonvertical sides distinguish it from the curtain.
function checkFootings(t) {
  const roads = roadIndex(t.roads);
  for (const l of t.roads) {
    const height = castleHeight(l, t.zone);
    if (height === undefined && l.cls !== ROAD.CITY_WALL) continue;
    const seed = hash32(l.id);
    const palette = paletteAt(t, l.pts[0], l.pts[1], seed);
    const foot = shade(palette.wall, .76);
    const batch = new Batch();
    batch.face = (color, vertices) => {
      if (color !== foot || vertices.length !== 4) return;
      const [a, b, c, d] = vertices;
      if (Math.hypot(a[0] - d[0], a[2] - d[2]) < 0.05 || Math.abs(a[1] - d[1]) < 1) return;
      const [start, end] = a[1] < d[1] ? [a, b] : [d, c];
      terrain.faces++;
      for (let i = 0; i <= 10; i++) {
        const [x, h, z] = start.map((v, k) => v + (end[k] - v) * i / 10);
        const gap = h - sampleTerrain(t.terrain, t.size, x, -z);
        terrain.samples++;
        if (gap > 0) terrain.aboveGround++;
        terrain.highest = Math.max(terrain.highest, gap);
      }
    };
    cityWall(batch, l, t, roads, palette, PRESETS.high, 0, seed, height);
  }
}

function targets(site, t) {
  const { zone, originX, originY } = t;
  function target(id, name, x, y, h, nx, ny) {
    const [lon, lat] = unproject(zone, originX + x, originY + y);
    const p = paletteAt(t, x, y, 0);
    console.log(site, id, name, lon.toFixed(7), lat.toFixed(7), h.toFixed(2), nx.toFixed(3), ny.toFixed(3),
      Object.keys(p).filter(k => p[k] === true).join(','));
  }
  const roads = roadIndex(t.roads);
  const plaza = (x, y) => t.landcover.cls[Math.floor(y / 4) * 128 + Math.floor(x / 4)] === LC.PLAZA;
  for (const b of t.buildings) {
    if (![ARCH.CHURCH, ARCH.CHAPEL, ARCH.WINDMILL, ARCH.FORTIFICATION].includes(b.archetype)
      && b.tags?.man_made !== 'windmill') continue;
    const solo = build({ ...t, buildings: [b], points: [], roads: [] }).data?.counts;
    const kind = Object.keys(solo ?? {}).find(k => k !== 'pillory');
    if (!kind) continue;
    const f = findFacade(b.ring, roads, plaza);
    if (f && f.shape.area > 15)
      target(b.id, kind + ' ' + b.name, f.x, f.y, b.groundZ + b.height * 0.55, f.nx, f.ny);
  }
  for (const p of t.points) if (p.kind === PT.WINDMILL) target(p.id, 'mill', p.x, p.y, p.z + 3, 0, -1);
  for (const l of t.roads) {
    const castle = castleHeight(l, zone) !== undefined;
    if ((!castle && l.cls !== ROAD.CITY_WALL) || landmarkForWall(zone, l.id)) continue;
    const k = Math.floor(l.z.length / 2);
    if (k < 4) continue;
    const dx = l.pts[2*k] - l.pts[2*k-2], dy = l.pts[2*k+1] - l.pts[2*k-1], s = Math.hypot(dx, dy);
    if (s > 0) target(l.id, castle ? 'castle' : 'city', l.pts[2*k], l.pts[2*k+1], l.z[k] + 3, dy / s, -dx / s);
  }
}
