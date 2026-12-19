import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { build, MODEL, STRIDE, UPLAND_TOR_MODELS, UPLAND_TOR_NEAR_MODELS } from './build.js';
import { modelData } from './models.js';
import { planScatter } from './plugin.js';

export const TOR_CAMERAS = {
  Monsanto: [40.039, -7.115, 820],
  Penedono: [40.9891, -7.3936, 980],
  Estrela: [40.3216, -7.6127, 2110],
  Sintra: [38.786, -9.388, 540],
};

export function readGroundTile(edition, x, y) {
  const file = new URL(`../../data/tiles-v${edition}/0/0/${x}/${y}.bin.gz`, import.meta.url);
  return decodeTile(gunzipSync(readFileSync(file)));
}

export function readTorTiles(edition, e, n, radius = 2) {
  const [x, y] = tileOf(0, e, n);
  const tiles = [];
  for (let j = y - radius; j <= y + radius; j++) for (let i = x - radius; i <= x + radius; i++) {
    tiles.push(readGroundTile(edition, i, j));
  }
  return tiles;
}

function measure(edition, coords) {
  const [lat, lon, h] = coords, [e, n] = project(0, lon, lat);
  const tiles = readTorTiles(edition, e, n);
  const start = performance.now();
  const entries = tiles.map(tile => build(tile).data).filter(Boolean);
  const buildMs = performance.now() - start;
  const plan = planScatter(entries, { zone: 0, e, n, h }, 'high', modelData());
  const torModels = [MODEL.TOR, ...UPLAND_TOR_MODELS];
  const stones = entries.flatMap(tile => tile.groups.filter(({ model }) =>
    model === MODEL.BOULDER || model === MODEL.GRANITE_BOULDER || torModels.includes(model)));
  const sizes = stones.flatMap(({ values }) => Array.from({ length: values.length / STRIDE }, (_, i) =>
    values[i * STRIDE + 4])).sort((a, b) => a - b);
  const tors = stones.filter(group => torModels.includes(group.model));
  const torWidths = tors.flatMap(({ values }) => Array.from({ length: values.length / STRIDE }, (_, i) =>
    values[i * STRIDE + 4])).sort((a, b) => a - b);
  const submittedTors = [...torModels, MODEL.TOR_NEAR, ...UPLAND_TOR_NEAR_MODELS]
    .reduce((count, model) => count + plan.groups[model].length, 0);
  const submittedBoulders = plan.groups[MODEL.BOULDER].length + plan.groups[MODEL.GRANITE_BOULDER].length +
    plan.groups[MODEL.GRANITE_BOULDER_NEAR].length;
  return {
    buildMs: Number(buildMs.toFixed(2)), draws: plan.draws, triangles: plan.triangles,
    stones: sizes.length, submitted: submittedBoulders + submittedTors,
    width: [sizes[0], sizes[Math.floor(sizes.length / 2)], sizes.at(-1)].map(width => width?.toFixed(2)),
    tors: torWidths.length, submittedTors,
    torWidth: [0, 0.1, 0.5, 0.9, 1].map(q => torWidths[Math.floor((torWidths.length - 1) * q)]?.toFixed(2)),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [site, coords] of Object.entries(TOR_CAMERAS)) {
    console.log(site, measure(process.argv[2] ?? 8, coords));
  }
}
