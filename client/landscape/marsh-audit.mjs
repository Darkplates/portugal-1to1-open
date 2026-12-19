import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../ground/terrain.js';
import { COVER } from './biomes.js';
import { build, MODEL, STRIDE } from './build.js';
import { HALOPHYTE_VARIANT, sampleTidalMarsh } from './marsh.js';
import { modelData } from './models.js';
import { planScatter } from './plugin.js';

// Audit windows only. The runtime has no site list.
export const ESTUARIES = {
  formosa: [-8.04, 36.951, -7.52, 37.178],
  tejo: [-9.255, 38.654, -8.885, 38.983],
  sado: [-8.988, 38.384, -8.578, 38.556],
  aveiro: [-8.803, 40.548, -8.577, 40.847],
  mondego: [-8.893, 40.104, -8.645, 40.197],
  guadiana: [-7.482, 37.164, -7.381, 37.288],
  boquilobo: [-8.581, 39.355, -8.492, 39.422],
};
export const FIXTURES = {
  formosa: [37.009, -7.923],
  tejo: [38.73061517, -9.00687405],
  sado: [38.41453814, -8.75193582],
  guadiana: [37.212, -7.421],
  boquilobo: [39.390, -8.532],
};

export function readMarshTile(root, x, y) {
  const file = resolve(root, '0', '0', String(x), y + '.bin.gz');
  if (existsSync(file)) return decodeTile(gunzipSync(readFileSync(file)));
}

function visitWindow(root, box, visit) {
  const [west, south, east, north] = box;
  const low = tileOf(0, west, south), high = tileOf(0, east, north);
  for (let x = low[0]; x <= high[0]; x++) for (let y = low[1]; y <= high[1]; y++) {
    const tile = readMarshTile(root, x, y);
    if (tile) visit(tile);
  }
}

export function auditEstuary(root, bbox) {
  const [w, s, e, n] = bbox;
  const corners = [[w, s], [e, s], [w, n], [e, n]].map(([lon, lat]) => project(ZONE.MAINLAND, lon, lat));
  const xs = corners.map(point => point[0]), ys = corners.map(point => point[1]);
  // Use the full tiles intersecting this projected rectangle, including tile
  // overlap at the window boundary and excluding absent all-sea tiles.
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const counts = { tiles: 0, wetlandCells: 0, tidalCells: 0, otherWetlandCells: 0, wetlandFragments: 0 };
  const ids = new Set();
  visitWindow(root, box, tile => {
    counts.tiles++;
    let wetland = 0;
    for (const lc of tile.landcover.cls) if (lc === LC.WETLAND) wetland++;
    const polygons = tile.areas.filter(area => area.cls === AREA.WETLAND);
    for (const polygon of polygons) ids.add(polygon.id);
    counts.wetlandFragments += polygons.length;
    if (!wetland) return;
    const { mask } = build(tile).data;
    for (let i = 0; i < mask.length; i += 4) {
      if (tile.landcover.cls[i / 4] === LC.WETLAND && mask[i + 1] === COVER.TIDAL_MARSH) counts.tidalCells++;
    }
    counts.wetlandCells += wetland;
  });
  counts.otherWetlandCells = counts.wetlandCells - counts.tidalCells;
  return { ...counts, wetlandIds: ids.size };
}

export function auditMarshFixture(root, [lat, lon], baseline) {
  const [e, n] = project(ZONE.MAINLAND, lon, lat), radius = 60;
  const counts = { tidal: 0, fresh: 0, creek: 0, mud: 0, vegetation: 0, tufts: 0, oldTufts: 0 };
  let axisX = 0, axisY = 0, axisSamples = 0;
  const entries = [], oldEntries = [];
  visitWindow(root, [e - 235, n - 235, e + 235, n + 235], tile => {
    const data = build(tile).data;
    if (!data) return;
    const old = baseline?.(tile).data;
    entries.push(data);
    if (old) oldEntries.push(old);
    const { originX, originY, size, mask, side } = data;
    const cell = size / side;
    const countTufts = (input, variant) => {
      const values = input.groups.find(group => group.model === MODEL.GRASS)?.values ?? [];
      let total = 0;
      for (let i = 0; i < values.length; i += STRIDE) {
        if (values[i + 7] === variant && Math.hypot(originX + values[i] - e, originY - values[i + 2] - n) <= radius) total++;
      }
      return total;
    };
    counts.tufts += countTufts(data, HALOPHYTE_VARIANT) + countTufts(data, 1);
    if (old) counts.oldTufts += countTufts(old, 1);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
      const k = (j * side + i) * 4;
      const kind = mask[k + 1];
      if (kind !== COVER.TIDAL_MARSH && kind !== COVER.MARSH) continue;
      if (Math.hypot(originX + (i + 0.5) * cell - e, originY + (j + 0.5) * cell - n) <= radius) {
        counts[kind === COVER.TIDAL_MARSH ? 'tidal' : 'fresh']++;
      }
      if (kind !== COVER.TIDAL_MARSH) continue;
      // Sub-metre features need more than one vote per four-metre texel.
      for (const oy of [0.125, 0.375, 0.625, 0.875]) for (const ox of [0.125, 0.375, 0.625, 0.875]) {
        const x = (i + ox) * cell, y = (j + oy) * cell;
        if (Math.hypot(originX + x - e, originY + y - n) > radius) continue;
        const sample = sampleTidalMarsh(mask, side, size, x, y);
        counts[sample.creek >= 0.50 ? 'creek' : sample.mud >= 0.50 ? 'mud' : 'vegetation']++;
        if (sample.creek >= 0.80) {
          // Use doubled angles so both directions along one axis count alike.
          axisX += Math.cos(2 * sample.direction);
          axisY += Math.sin(2 * sample.direction);
          axisSamples++;
        }
      }
    }
  });
  const [tileX, tileY] = tileOf(0, e, n);
  const ground = readMarshTile(root, tileX, tileY);
  const observer = { zone: ZONE.MAINLAND, e, n, h: ground
    ? terrainSampler(ground)(e - ground.originX, n - ground.originY) + 1.76 : 2 };
  const catalogue = modelData();
  const plan = planScatter(entries, observer, 'high', catalogue);
  const draws = plan.draws;
  const marshDraws = Number(plan.groups[MODEL.GRASS].some(({ values, i }) =>
    values[i + 7] === HALOPHYTE_VARIANT || values[i + 7] === 1));
  const oldDraws = baseline && planScatter(oldEntries, observer, 'high', catalogue).draws;
  const axisSpread = axisSamples ? 1 - Math.hypot(axisX, axisY) / axisSamples : 0;
  return { ...counts, draws, marshDraws, oldDraws, axisSpread, axisSamples };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ?? 'data/tiles-v8';
  if (!existsSync(resolve(root, 'manifest.json'))) throw new Error('Expected the national tile manifest');
  const baseline = process.argv[3] && await baselineBuilder(process.argv[3]);
  for (const [name, bbox] of Object.entries(ESTUARIES)) console.log(name, JSON.stringify(auditEstuary(root, bbox)));
  for (const [name, pose] of Object.entries(FIXTURES)) console.log(name, JSON.stringify(auditMarshFixture(root, pose, baseline)));
}

export async function baselineBuilder(commit) {
  if (!/^[\da-f]{7,40}$/.test(commit)) throw new Error('Expected a baseline commit hash');
  const { execFileSync } = await import('node:child_process');
  const { registerHooks } = await import('node:module');
  const source = execFileSync('git', ['show', commit + ':client/landscape/build.js'], { encoding: 'utf8' });
  const url = new URL('./build.js?marsh-baseline', import.meta.url).href;
  const hooks = registerHooks({
    load(target, context, next) {
      return target === url ? { format: 'module', source, shortCircuit: true } : next(target, context);
    },
  });
  try {
    return (await import(url)).build;
  } finally {
    hooks.deregister();
  }
}
