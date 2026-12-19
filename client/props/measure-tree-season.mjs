import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { gunzipSync } from 'node:zlib';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { propDetail } from '../../client/engine/prop-lod.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { forestPropFilter, planScatter } from '../../client/landscape/plugin.js';
import { buildProps } from '../../client/props/build.js';
import { Mesh } from './mesh.js';
import { TREE_LEAF_OUT, treeSeason } from './tree-season.js';
import { TREES } from './trees.js';
import { zoneForLonLat, project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';

const [baseline = '4147fd7', tilesDir = 'data/tiles-v10'] = process.argv.slice(2);
const originalUrl = new URL('./trees.js', import.meta.url);
const source = execFileSync('git', ['show', `${baseline}:client/props/trees.js`], { encoding: 'utf8' });
const baselineSource = source.replace(/from '(\.\/[^']+)'/g, (_, specifier) => `from '${new URL(specifier, originalUrl)}'`);
const { TREES: baselineTrees } = await import('data:text/javascript,' + encodeURIComponent(baselineSource));
const shots = validateCameras(JSON.parse(readFileSync(new URL('./wave30-W191.json', import.meta.url))));
const geometry = new Map();
for (const [name, build] of Object.entries(TREES)) for (const far of [false, true]) {
  const before = new Mesh(), after = new Mesh();
  baselineTrees[name](before, far);
  build(after, far);
  for (const part of ['positions', 'normals', 'colors', 'paint']) assert.deepEqual(after[part], before[part], name);
  geometry.set(far ? name + '@far' : name, after);
}
console.log(`${geometry.size} near/far tree meshes match ${baseline} position, normal, colour and canopy-light arrays.`);

function readTile(zone, level, x, y) {
  const file = join(tilesDir, String(zone), String(level), String(x), y + '.bin.gz');
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : null;
}

const quality = 'high';
const catalogue = modelData();
for (const shot of [shots[0], shots[4], shots[5]]) {
  const zone = zoneForLonLat(shot.lon, shot.lat);
  const [e, n] = project(zone, shot.lon, shot.lat);
  const [tileX, tileY] = tileOf(0, e, n);
  const centre = readTile(zone, 0, tileX, tileY);
  const h = shot.h ?? centre.terrain.heights[Math.round((n - centre.originY) / 4) * 129 +
    Math.round((e - centre.originX) / 4)] + 2;
  const data = [], leaves = [];
  let draws = 0, shadowCasters = 0, instances = 0, triangles = 0, winterTriangles = 0, deciduous = 0;
  for (const options of tileLeaves(selectTiles(zone, e, n, quality))) {
    const tile = readTile(zone, options.level, options.x, options.y);
    if (!tile || tile.level >= 3) continue;
    const detail = propDetail(quality, options.distance);
    const landscape = buildLandscape(tile, { quality }).data;
    if (landscape) data.push(landscape);
    const filter = forestPropFilter(landscape);
    for (const { model, matrices } of buildProps(tile, { quality }).instances) {
      const mesh = geometry.get(tile.level === 0 && detail.far ? model + '@far' : model);
      if (!mesh) continue;
      const count = (filter?.(matrices) ?? matrices).length / 16;
      if (count === 0) continue;
      const tris = mesh.paint.length / 3;
      const seasonal = mesh.seasonParts.filter(Boolean).length / 3;
      const winter = mesh.winterParts.filter(Boolean).length / 3;
      draws++;
      instances += count;
      triangles += count * tris;
      winterTriangles += count * (tris - seasonal + winter);
      if (detail.castShadow && tile.level === 0) shadowCasters++;
      if (seasonal) deciduous += count;
      if (seasonal && tile.level === 0 && tile.x === tileX && tile.y === tileY) {
        const asSeason = date => (Date.parse(`2026-${date}T11:00:00Z`) - Date.UTC(2026, 0, 1)) / (365 * 86400_000);
        leaves.push({ model, count, leafFractions: ['04-15', '07-15', '11-01', '12-21'].map(date =>
          Number(treeSeason(asSeason(date), { e, n, h, zone, leafOut: TREE_LEAF_OUT[model] }).leaves.toFixed(3))) });
      }
    }
  }
  const observer = { e, n, h, zone };
  const scatter = planScatter(data, observer, quality, catalogue);
  // The actual worker builders consume the same geometry inputs at each date.
  const phases = [0.97, 0.53];
  const times = phases.map(() => []);
  const build = season => {
    buildProps(centre, { quality, season });
    buildLandscape(centre, { quality, season });
  };
  for (let i = 0; i < 10; i++) phases.forEach(build);
  for (let i = 0; i < 24; i++) for (const index of [i % 2, 1 - i % 2]) {
    const start = performance.now();
    for (let j = 0; j < 5; j++) build(phases[index]);
    times[index].push((performance.now() - start) / 5);
  }
  const percentile = (samples, p) => Number(samples.toSorted((a, b) => a - b)[Math.ceil(samples.length * p) - 1].toFixed(3));
  const ratio = times[0].map((time, i) => time / times[1][i]);
  console.log(shot.name, {
    h, trees: { draws, shadowCasters, instances, deciduous, triangles, winterTriangles },
    scatter: { draws: scatter.draws, triangles: scatter.triangles },
    centre: leaves, wallBuildMsWinterSummer: times.map(samples => [percentile(samples, 0.5), percentile(samples, 0.95)]),
    pairedWinterSummerRatio: percentile(ratio, 0.5),
  });
}
