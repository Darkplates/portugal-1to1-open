import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { LC, TILE_SIZE } from '../../shared/enums.js';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { selectTiles, tileLeaves } from '../engine/lod.js';
import { propDetail } from '../engine/prop-lod.js';
import { buildProps } from '../props/build.js';
import { terrainSampler } from '../ground/terrain.js';
import { Mesh } from '../props/mesh.js';
import { TREES } from '../props/trees.js';
import { COVER } from './biomes.js';
import { AERIAL_MODELS, build, MODEL } from './build.js';
import { CROWN } from './canopy.js';
import { modelData } from './models.js';
import * as landscape from './plugin.js';

const directory = process.argv[2] ?? 'data/tiles-v7';
const quality = process.argv[3] ?? 'high';
const preset = landscape.QUALITY[quality];
if (!preset) throw new RangeError('Expected low, medium, high or ultra');
const sites = {
  sintra: [38.786, -9.388, 600],
  bussaco: [40.377, -8.368, 560],
  geres: [41.73, -8.15, 1050],
  fanal: [32.815, -17.144, 1250],
  'ribeiro-frio': [32.737, -16.889, 1170],
  tronqueira: [37.79657, -25.17038, 830],
  serpa: [38.31, -7.53, 395],
};
const site = process.argv[4] ?? 'sintra';
if (!Object.hasOwn(sites, site)) throw new RangeError('Expected one of ' + Object.keys(sites).join(', '));
const [lat, lon, defaultHeight] = sites[site];
const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
const h = process.argv[5] === undefined ? defaultHeight : Number(process.argv[5]);
if (!Number.isFinite(h)) throw new RangeError('Expected a finite camera height above sea level');
const observer = { zone, e, n, h };
const catalogue = modelData();
const plans = [], forestCells = {};
const props = { count: 0, draws: 0, triangles: 0 };
const propTriangles = new Map(), tilesByLevel = [0, 0];
const workerTimes = [];
let ground;
for (const { level, x, y, distance } of tileLeaves(selectTiles(zone, e, n, quality))) {
  if (level > 1 || distance > 940 * preset.distance) continue;
  const path = join(directory, String(zone), String(level), String(x), y + '.bin.gz');
  if (!existsSync(path)) continue;
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  if (distance === 0) ground = terrainSampler(tile)(e - tile.originX, n - tile.originY);
  const start = performance.now();
  const { data } = build(tile, { quality });
  workerTimes.push(performance.now() - start);
  if (!data) continue;
  tilesByLevel[level]++;
  plans.push(data);
  for (let i = 0; i < data.mask.length; i += 4) {
    const cover = data.mask[i + 1];
    let lc = data.mask[i];
    if (cover === COVER.TIDAL_MARSH) {
      const { n, cls } = tile.landcover;
      const row = Math.floor((Math.floor(i / 4 / data.side) + 0.5) * n / data.side);
      const col = Math.floor((i / 4 % data.side + 0.5) * n / data.side);
      lc = cls[row * n + col];
    }
    const key = Object.keys(LC)[lc] + '/' + Object.keys(COVER)[cover];
    forestCells[key] = (forestCells[key] ?? 0) + (TILE_SIZE[level] / data.side) ** 2;
  }
  const filter = landscape.forestPropFilter?.(data);
  for (const { model, matrices } of buildProps(tile).instances) {
    const name = model.replace(/@far$/, '');
    if (!Object.hasOwn(TREES, name)) continue;
    const count = (filter?.(matrices) ?? matrices).length / 16;
    if (!count) continue;
    const far = level > 0 || propDetail(quality, distance).far;
    const key = name + '/' + far;
    if (!propTriangles.has(key)) {
      const mesh = new Mesh();
      TREES[name](mesh, far);
      propTriangles.set(key, mesh.positions.length / 9);
    }
    props.count += count;
    props.draws++;
    props.triangles += count * propTriangles.get(key);
  }
}
if (!plans.length) throw new Error(`No baked ${site} tiles were found in ${directory}`);
const planTimes = [];
let plan;
for (let i = 0; i < 30; i++) {
  const start = performance.now();
  plan = landscape.planScatter(plans, observer, quality, catalogue);
  if (i >= 5) planTimes.push(performance.now() - start);
}
const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * p) - 1]?.toFixed(2);
};
const species = {};
for (const model of AERIAL_MODELS) {
  for (const { values, i } of plan.groups[model]) {
    const key = Object.keys(CROWN)[values[i + 7]];
    species[key] = (species[key] ?? 0) + 1;
  }
}
console.log(JSON.stringify({ site, observer, ground, quality, tilesByLevel, forestCells, species,
  scatter: { count: plan.count, draws: plan.draws, triangles: plan.triangles,
    batches: Object.fromEntries(plan.groups.flatMap((group, i) => group.length ?
      [[Object.keys(MODEL)[i], group.length]] : [])) }, props,
  workerBuildMs: { median: percentile(workerTimes, 0.5), p95: percentile(workerTimes, 0.95) },
  planMs: { median: percentile(planTimes, 0.5), p95: percentile(planTimes, 0.95) },
}, null, 2));
