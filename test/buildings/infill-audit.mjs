import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { LC, TILE_SIZE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { buildingInfillStats } from '../../client/buildings/infill-metadata.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';

export const tileset = process.env.PT1TO1_TEST_BUILDING_TILES ?? 'data/tiles-v8';
export const sites = [
  { name: 'Monsanto', lat: 40.0385, lon: -7.115 },
  { name: 'Piódão', lat: 40.22928, lon: -7.82450 },
  { name: 'Marvão', lat: 39.39523, lon: -7.3783 },
  { name: 'Sortelha', lat: 40.32885, lon: -7.2145 },
  { name: 'Évora', lat: 38.5713, lon: -7.909, control: true },
  { name: 'Óbidos', lat: 39.36145, lon: -9.1573, control: true },
  { name: 'Guimarães', lat: 41.44315, lon: -8.2937, control: true },
  { name: 'Rossio', lat: 38.7139, lon: -9.1394, control: true },
];

export const ruralReferences = [
  { name: 'Castelo Novo', lat: 40.0779933, lon: -7.4953765 },
  { name: 'Idanha-a-Velha', lat: 39.9968445, lon: -7.1438421 },
  { name: 'Belmonte', lat: 40.3583264, lon: -7.3512742 },
  { name: 'Mosteiro', lat: 39.895401, lon: -7.9634294 },
  { name: 'Pampilhosa da Serra', lat: 40.0462933, lon: -7.9506309 },
  { name: 'Oleiros', lat: 39.9188881, lon: -7.9140055 },
  { name: 'Terena', lat: 38.6188915, lon: -7.4117671 },
  { name: 'Monsaraz', lat: 38.4439897, lon: -7.3803765 },
  { name: 'Castelo de Vide', lat: 39.4152274, lon: -7.4554188 },
];

export function readTile(x, y, dir = tileset) {
  const file = join(dir, '0', '0', String(x), `${y}.bin.gz`);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : null;
}

export function siteTiles(site, radius = 150) {
  const [e, n] = project(0, site.lon, site.lat);
  const [x0, y0] = tileOf(0, e - radius, n - radius);
  const [x1, y1] = tileOf(0, e + radius, n + radius);
  const tiles = [], neighbours = [];
  for (let y = y0 - 1; y <= y1 + 1; y++) {
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      const tile = readTile(x, y);
      if (!tile) continue;
      neighbours.push(tile);
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) tiles.push(tile);
    }
  }
  return { e, n, radius, tiles, neighbours };
}

function rowCrossings(ring, y, originX, into) {
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ay = ring[j + 1], by = ring[i + 1];
    if ((ay > y) !== (by > y)) into.push(originX + ring[j] + (ring[i] - ring[j]) * (y - ay) / (by - ay));
  }
}

// Area estimates from 1 m square sample centres. Rasterize the union of footprints,
// independently of the placement algorithm, including buildings owned by adjacent tiles.
export function measureCoverage(window, added = []) {
  const { e, n, radius, tiles, neighbours } = window;
  const size = TILE_SIZE[0];
  const x0 = Math.floor(e - radius), y0 = Math.floor(n - radius);
  const width = Math.ceil(radius * 2) + 2;
  const occupied = new Uint8Array(width * width);
  for (const { tile, building } of [
    ...neighbours.flatMap(tile => tile.buildings.map(building => ({ tile, building }))), ...added,
  ]) {
    const { ring, holes } = building;
    if (!ring?.length) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]);
      minY = Math.min(minY, ring[i + 1]); maxY = Math.max(maxY, ring[i + 1]);
    }
    if (tile.originX + minX > x0 + width || tile.originX + maxX < x0) continue;
    const first = Math.max(0, Math.ceil(tile.originY + minY - y0 - .5));
    const last = Math.min(width, Math.ceil(tile.originY + maxY - y0 - .5));
    for (let j = first; j < last; j++) {
      const points = [], y = y0 + j + .5 - tile.originY;
      rowCrossings(ring, y, tile.originX, points);
      for (const hole of holes ?? []) rowCrossings(hole, y, tile.originX, points);
      points.sort((a, b) => a - b);
      for (let i = 0; i + 1 < points.length; i += 2) {
        const from = Math.max(0, Math.ceil(points[i] - x0 - .5));
        const to = Math.min(width, Math.ceil(points[i + 1] - x0 - .5));
        if (from < to) occupied.fill(1, j * width + from, j * width + to);
      }
    }
  }
  const byKey = new Map(tiles.map(tile => [`${tile.x}/${tile.y}`, tile]));
  let settlement = 0, footprint = 0;
  for (let j = 0; j < width; j++) {
    const y = y0 + j + .5;
    for (let i = 0; i < width; i++) {
      const x = x0 + i + .5;
      if ((x - e) ** 2 + (y - n) ** 2 > radius ** 2) continue;
      const tile = byKey.get(`${Math.floor(x / size)}/${Math.floor(y / size)}`);
      if (!tile) continue;
      const { cls, n: cells } = tile.landcover;
      const land = cls[Math.floor((y - tile.originY) * cells / size) * cells +
        Math.floor((x - tile.originX) * cells / size)];
      if (land !== LC.BUILTUP && land !== LC.RESIDENTIAL) continue;
      settlement++;
      footprint += occupied[j * width + i];
    }
  }
  return { settlement, footprint, coverage: settlement ? footprint / settlement : 0 };
}

const direct = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (direct) {
  const timing = process.argv.includes('--timing');
  for (const site of [...sites, ...ruralReferences]) {
    const window = siteTiles(site);
    if (!window.tiles.length) {
      console.log(JSON.stringify({ site: site.name, skipped: 'Baked L0 tiles unavailable' }));
      continue;
    }
    const added = window.tiles.flatMap(tile => planBuildingInfill(tile).map(building => ({ tile, building })));
    const before = measureCoverage(window), after = measureCoverage(window, added);
    const generatedInDisk = added.filter(({ tile, building: { ring } }) =>
      Math.hypot(tile.originX + (ring[0] + ring[4]) / 2 - window.e,
        tile.originY + (ring[1] + ring[5]) / 2 - window.n) <= window.radius).length;
    console.log(JSON.stringify({ site: site.name, ...before, after: after.coverage, generatedInDisk,
      generatedInTiles: added.length }));
    if (!timing || !['Monsanto', 'Piódão', 'Rossio'].includes(site.name)) continue;
    for (const tile of window.tiles.map(tile => styleRuralBuildings(tile))) {
      const compare = [false, true].map(synthetic => ({ synthetic, samples: [] }));
      for (let i = 0; i < 36; i++) {
        for (const run of i % 2 ? [...compare].reverse() : compare) {
          const start = performance.now();
          const meshes = buildBuildings(tile, { detail: 1, quality: 'high', synthetic: run.synthetic });
          const ms = performance.now() - start;
          if (i >= 6) run.samples.push(ms);
          if (!run.result) run.result = { triangles: meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0),
            draws: meshes.length, ...buildingInfillStats(meshes) };
        }
      }
      console.log(JSON.stringify({ tile: `${tile.x}/${tile.y}`, builders: compare.map(({ samples, result }) => {
        samples.sort((a, b) => a - b);
        return { ...result, medianMs: (samples[14] + samples[15]) / 2, p95Ms: samples[28] };
      }) }));
    }
  }
}
