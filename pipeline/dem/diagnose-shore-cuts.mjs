import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { indexCoastline } from '../../client/ground/coastline.js';
import { AREA, LC } from '../../shared/enums.js';
import { l2CellOf, project, tileOf, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { readCoastlines } from '../bake/coastline.js';
import { pointInPolygon } from '../bake/geometry.js';
import { clamp } from './spatial.js';
import { openTerrainStore } from './terrain-store.js';
import { collectWaterfront } from './waterfront.js';

const stations = [
  ['Ribeira west', 41.14017, -8.61415],
  ['Ribeira inlet', 41.140249, -8.613374],
  ['Ribeira Cubo', 41.14027, -8.612967],
  ['Ribeira east', 41.140380, -8.612371],
  ['Ribeira bridge approach', 41.140511, -8.609825],
  ['Piedade west', 37.08040, -8.67095],
  ['Piedade southwest', 37.0799943, -8.6702166],
  ['Piedade headland', 37.0803057, -8.6707854],
  ['Piedade arches', 37.07952, -8.66842],
  ['Piedade cove', 37.08039, -8.66818],
  ['Piedade low mapped spur', 37.07903, -8.66950],
  ['Cabo da Roca', 38.7784713, -9.4999439],
  ['Nazaré headland', 39.60478, -9.07902],
  ['Nazaré beach', 39.59682, -9.07520],
  ['Sagres fortress', 36.99407, -8.94942],
].map(([name, lat, lon], i) => {
  const [e, n] = project(0, lon, lat);
  return { name, e, n, cell: l2CellOf(e, n), coastal: i >= 5 };
});

const { values } = parseArgs({ options: {
  features: { type: 'string', default: 'data/features-v4' },
  raw: { type: 'string', default: 'data/terrain' },
  before: { type: 'string', default: 'data/terrain-v4' },
  'before-tiles': { type: 'string', default: 'data/tiles-v6' },
  after: { type: 'string' },
  'after-tiles': { type: 'string', multiple: true, default: [] },
  out: { type: 'string' },
} });

const enumNames = object => Object.fromEntries(Object.entries(object).map(([name, id]) => [id, name]));
const classes = enumNames(LC), areaClasses = enumNames(AREA);
const round = value => Math.round(value * 1000) / 1000;
function tiles(roots) {
  const cache = new Map();
  return (e, north) => {
    const [x, y] = tileOf(0, e, north);
    const key = `0/0/${x}/${y}.bin.gz`;
    if (!cache.has(key)) {
      let tile;
      for (const root of roots) {
        try {
          tile = decodeTile(gunzipSync(readFileSync(join(root, key))));
          break;
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      cache.set(key, tile);
    }
    const tile = cache.get(key);
    if (!tile) return null;
    const { heights, n } = tile.terrain;
    const xLocal = e - tile.originX, yLocal = north - tile.originY;
    const gx = xLocal / 4, gy = yLocal / 4;
    const ix = Math.floor(gx), iy = Math.floor(gy), u = gx - ix, v = gy - iy;
    const k = iy * n + ix;
    // The renderer splits each quad along its southeast to northwest diagonal.
    const z = u + v <= 1 ? heights[k] * (1 - u - v) + heights[k + 1] * u + heights[k + n] * v :
      heights[k + n + 1] * (u + v - 1) + heights[k + 1] * (1 - v) + heights[k + n] * (1 - u);
    const areas = tile.areas.filter(area => area.rings.length && pointInPolygon(area.rings.map(ring => {
      const points = [];
      for (let i = 0; i < ring.length; i += 2) points.push([ring[i], ring[i + 1]]);
      return points;
    }), xLocal, yLocal));
    return { z: round(z), lc: classes[tile.landcover.cls[iy * tile.landcover.n + ix]],
      areas: areas.map(a => ({ id: a.id, cls: areaClasses[a.cls], z: round(a.z) })) };
  };
}

function closest(shore, { e, n, coastal, name }) {
  let best, min = 160 ** 2;
  for (const piece of shore) {
    if (piece.coastal !== coastal || !coastal && piece.id !== -3688750) continue;
    const along = clamp((e - piece.x) * piece.ux + (n - piece.y) * piece.uy, 0, piece.span);
    const distance = (e - piece.x - along * piece.ux) ** 2 + (n - piece.y - along * piece.uy) ** 2;
    if (distance < min) {
      min = distance;
      best = piece;
    }
  }
  if (!best) throw new Error(`Missing mapped edge at ${name}`);
  return best;
}

const raw = openTerrainStore(values.raw), before = openTerrainStore(values.before);
const after = values.after && openTerrainStore(values.after);
const beforeTiles = tiles([values['before-tiles']]), afterTiles = tiles(values['after-tiles']);
const coast = after && indexCoastline((await readCoastlines(values.features, new Set([0])))[0]);
const { shore } = await collectWaterfront(values.features, (zone, x, y) => zone === 0 &&
  stations.some(({ cell: [bx, by] }) => Math.abs(x - bx) <= 1 && Math.abs(y - by) <= 1));

function terrain(store, e, n) {
  const dsm = store.sample(0, e, n), open = store.sample(0, e, n, 'open');
  return { dsm: round(dsm), open: round(open), wbm: store.sampleWater(0, e, n),
    profiledOpen: round(store.sampleWaterfront?.(0, e, n, open) ?? open) };
}

const output = stations.map(station => {
  const { id, mx, my, ux, uy } = closest(shore, station);
  const [lon, lat] = unproject(0, mx, my);
  const cutAt = after?.shoreCutsFor?.(0, { minX: mx - 48, minY: my - 48, maxX: mx + 48, maxY: my + 48 }, coast);
  const samples = [-32, -16, -12, -8, -4, -0.01, 0.01, 4, 8, 12, 16, 24, 32, 48].map(d => {
    const e = mx - uy * d, n = my + ux * d;
    const cut = cutAt?.(e, n);
    return { d, raw: terrain(raw, e, n), before: terrain(before, e, n), v6: beforeTiles(e, n),
      ...(after && { after: terrain(after, e, n), cut, pilot: afterTiles(e, n) }) };
  });
  return { name: station.name, id, lat, lon, xy: [round(mx), round(my)], samples };
});
const json = JSON.stringify(output, null, 2) + '\n';
if (values.out) writeFileSync(values.out, json);
else process.stdout.write(json);
