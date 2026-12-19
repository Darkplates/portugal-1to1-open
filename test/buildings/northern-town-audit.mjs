import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { PLACEMENT, PROFILES } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildingCentre } from '../../client/buildings/settlement-heights.js';
import { ARCH, BF, LC, MAT } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { measurePairedRound, percentile, total } from '../shared/paired-timing.mjs';
import { baselineBuilder } from './town-centre-audit.mjs';

const tilesRoot = new URL('../../data/tiles-v10/', import.meta.url);
export const auditSites = {
  povoa: [-8.761, 41.38, 300],
  'vila-do-conde': [-8.7431, 41.3529, 250],
  esposende: [-8.77925, 41.53153, 280],
  'viana-extramuros': [-8.826, 41.6968, 120],
  barcelos: [-8.6215, 41.5297, 300],
  'braga-east': [-8.4163, 41.5515, 230],
  'arcos-de-valdevez': [-8.4192, 41.8468, 200],
  soajo: [-8.263, 41.8739, 200],
  lindoso: [-8.1999, 41.8674, 200],
  sistelo: [-8.3758, 41.9737, 200],
  'viseu-north': [-7.9088, 40.6651, 200],
  'guarda-north': [-7.2685, 40.5412, 200],
  'vila-real-north': [-7.747, 41.3005, 180],
  'chaves-north': [-7.4727, 41.7443, 200],
  'braganca-west': [-6.759, 41.8035, 200],
};
const controlSites = {
  'guimaraes-oliveira': [-8.294, 41.443, 105],
  'viana-republica': [-8.8311, 41.6935, 95],
  'porto-ribeira': [-8.6139, 41.1403, 160],
  'porto-boavista': [-8.6302, 41.1583, 200],
  ovar: [-8.6250, 40.8614, 200],
  piodao: [-7.8245, 40.2293, 130],
};

const domestic = new Set([ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE, ARCH.GENERIC, ARCH.RURAL_HOUSE]);
const materialNames = Object.keys(MAT);
const archetypeNames = Object.keys(ARCH);
const coverNames = Object.keys(LC);

export function readTown([lon, lat, radius], level = 0) {
  const [e, n] = project(0, lon, lat);
  const [x0, y0] = tileOf(level, e - radius, n - radius);
  const [x1, y1] = tileOf(level, e + radius, n + radius);
  const owners = [], neighbours = [];
  for (let x = x0 - 1; x <= x1 + 1; x++) for (let y = y0 - 1; y <= y1 + 1; y++) {
    const url = new URL(`0/${level}/${x}/${y}.bin.gz`, tilesRoot);
    if (!existsSync(url)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(url)));
    neighbours.push(tile);
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) owners.push(tile);
  }
  return {
    owners, neighbours,
    inside: (tile, x, y) => (tile.originX + x - e) ** 2 + (tile.originY + y - n) ** 2 <= radius ** 2,
  };
}

function isDomestic(record) {
  return domestic.has(record.archetype) && record.levels >= 1 && record.levels <= 4 && !record.landmark &&
    !(record.flags & (BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND));
}

export function facadeRows(town, build = buildBuildings, detail = 1) {
  const rows = new Map();
  for (const tile of town.owners) {
    const ranges = [];
    const meshes = build(tile, { detail, quality: 'high', neighbours: town.neighbours, infillPlan: [],
      onGeometry(record, key, start) {
        if (key !== (detail ? 'bld.facade' : 'bld.facade.far') && key !== 'bld.glass') return;
        const [x, y] = buildingCentre(record);
        if (town.inside(tile, x, y)) ranges.push({ record, x, y, key, start });
      } });
    const byKey = new Map(meshes.map(mesh => [mesh.key, mesh]));
    for (const { record, x, y, key, start } of ranges) {
      const { indices, attrs, colors } = byKey.get(key);
      const i = indices[start];
      const grid = tile.landcover;
      const cover = grid.cls[Math.floor(y * grid.n / tile.size) * grid.n + Math.floor(x * grid.n / tile.size)];
      const color = (colors ?? attrs.aColor.array).slice(i * 3, i * 3 + 3);
      const appearance = attrs.aAppearance?.array;
      // The high nibble identifies the front treatment, not the underlying stone.
      const material = attrs.aFinish && (attrs.aFinish.array[i] & 15);
      const tiled = appearance?.[i * 4 + 2] > 0 && (appearance[i * 4 + 3] & 7) === PLACEMENT.field;
      rows.set(record.id, { record, color, cover, tiled, material, profile: PROFILES[appearance?.[i * 4]]?.label,
        domestic: isDomestic(record) });
    }
  }
  return rows;
}

export function summarize(rows) {
  const wall = {}, archetypes = {}, profiles = {}, covers = {}, sourceMaterials = {}, eras = {};
  const increment = (counts, key) => { counts[key] = (counts[key] ?? 0) + 1; };
  let domestic = 0, tiled = 0;
  for (const row of rows.values()) {
    if (!row.domestic) continue;
    domestic++;
    tiled += Number(row.tiled);
    increment(wall, row.tiled ? 'AZULEJO' : materialNames[row.material]);
    increment(archetypes, archetypeNames[row.record.archetype]);
    increment(profiles, row.profile);
    increment(covers, coverNames[row.cover]);
    increment(sourceMaterials, materialNames[row.record.material]);
    increment(eras, row.record.appearanceEra ?? 'unknown');
  }
  return { domestic, tiled, wall, archetypes, profiles, covers, sourceMaterials, eras };
}

async function timing(site, coords, town, baseline) {
  const [x, y] = tileOf(0, ...project(0, ...coords));
  const tile = town.owners.find(tile => tile.x === x && tile.y === y);
  const options = { detail: 1, quality: 'high', neighbours: town.neighbours, infillPlan: [] };
  const variants = [baseline, buildBuildings].map(build => ({ freshTile: () => tile, run: () => build(tile, options) }));
  for (let i = 0; i < 10; i++) for (const variant of variants) variant.run();
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  await measurePairedRound(variants, samples, { batchSize: 8, pairCount: 12 });
  const results = samples.map(({ wall, cpu }) => ({
    wallP50: percentile(wall, .5), wallP95: percentile(wall, .95), cpuMs: total(cpu) / cpu.length,
  }));
  const [before, after] = results;
  console.log(JSON.stringify({ site, tile: [tile.x, tile.y], timings: results, ratios: {
    wallP50: after.wallP50 / before.wallP50, wallP95: after.wallP95 / before.wallP95, cpu: after.cpuMs / before.cpuMs,
  } }));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const baseline = process.argv[2] ? (await baselineBuilder(process.argv[2])).buildBuildings : null;
  for (const [site, coords] of Object.entries(auditSites)) {
    const town = readTown(coords);
    if (!town.owners.length) throw Error(`The v10 tiles for ${site} are unavailable`);
    console.log(JSON.stringify({ site, owners: town.owners.map(({ x, y }) => [x, y]),
      ...(baseline && { before: summarize(facadeRows(town, baseline)) }), after: summarize(facadeRows(town)) }));
    if (baseline && process.argv.includes('--timings') && ['povoa', 'vila-do-conde', 'viana-extramuros'].includes(site)) {
      await timing(site, coords, town, baseline);
    }
  }
  if (baseline) for (const [site, coords] of Object.entries(controlSites)) {
    const town = readTown(coords);
    const candidate = facadeRows(town);
    assert.ok(candidate.size > 0, site);
    assert.deepEqual(candidate, facadeRows(town, baseline), site);
    console.log(JSON.stringify({ site, unchangedFacades: candidate.size }));
  }
}
