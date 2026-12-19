import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { propDetail } from '../../client/engine/prop-lod.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { forestPropFilter } from '../../client/landscape/plugin.js';
import { buildProps } from '../../client/props/build.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES } from '../../client/props/trees.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const tilesDir = ['data/tiles-v8', 'data/tiles-v7'].find(dir => existsSync(join(dir, 'manifest.json')));
const quality = 'high';
const sites = [
  { name: 'Rossio', lat: 38.7139, lon: -9.1394, yaw: 0, target: 'broadleaf', reach: 95 },
  { name: 'Avenida da Liberdade', lat: 38.7195, lon: -9.1452, yaw: -2.52, target: 'plane', reach: 95 },
  { name: 'Praça do Comércio', lat: 38.7073, lon: -9.1371, yaw: 2.06, target: 'broadleaf', reach: 200 },
  { name: 'Avenida da Boavista', lat: 41.1591, lon: -8.6388, yaw: -1.48, target: 'plane', reach: 95 },
];

function readTile(zone, level, x, y) {
  const file = join(tilesDir, String(zone), String(level), String(x), y + '.bin.gz');
  if (existsSync(file)) return decodeTile(gunzipSync(readFileSync(file)));
}

test('Rossio High keeps diverse tree batches within the draw and geometry limits', {
  skip: !tilesDir && 'Requires the national v8 or v7 bake',
}, context => {
  const [e, n] = project(0, sites[0].lon, sites[0].lat);
  const tris = new Map(Object.entries(TREES).flatMap(([name, build]) => [false, true].map(far => {
    const mesh = new Mesh();
    build(mesh, far);
    return [far ? name + '@far' : name, mesh.positions.length / 9];
  })));
  const counts = { tiles: 0, draws: 0, trees: 0, triangles: 0 };
  const centre = { draws: 0, trees: 0, triangles: 0 };
  for (const { zone, level, x, y, distance } of tileLeaves(selectTiles(0, e, n, quality))) {
    if (level >= 3) continue;
    const tile = readTile(zone, level, x, y);
    if (!tile) continue;
    counts.tiles++;
    const far = level === 0 && propDetail(quality, distance).far;
    const filter = forestPropFilter(buildLandscape(tile, { quality }).data);
    for (const { model, matrices } of buildProps(tile).instances) {
      if (!tris.has(model)) continue;
      const count = (filter?.(matrices) ?? matrices).length / 16;
      if (!count) continue;
      const triangles = count * tris.get(far ? model + '@far' : model);
      counts.draws++;
      counts.trees += count;
      counts.triangles += triangles;
      if (distance === 0) {
        centre.draws++;
        centre.trees += count;
        centre.triangles += triangles;
      }
    }
  }
  context.diagnostic(`Rossio High (${tilesDir}), pre-frustum tree submissions: ${JSON.stringify({ selected: counts, centre })}`);
  assert.equal(centre.trees, 328);
  assert.ok(centre.draws <= 12);
  // Keep the new close lobes within 25% of the W225 centre and 7% of the
  // full selection (87,574 and 1,125,712 triangles before W260).
  assert.ok(centre.triangles <= 109_467);
  // The six-species Lisbon mix fits the scene-wide cap of 752 submissions.
  assert.ok(counts.draws <= 570);
  assert.ok(counts.triangles <= 1_204_511);
});

test('the four visual controls have baked trees within reach of their cameras', {
  skip: !tilesDir && 'Requires the national v8 or v7 bake',
}, context => {
  for (const { name, lat, lon, yaw, target, reach } of sites) {
    const [e, n] = project(0, lon, lat);
    const [tx, ty] = tileOf(0, e, n);
    const trees = [];
    for (let x = tx - 1; x <= tx + 1; x++) {
      for (let y = ty - 1; y <= ty + 1; y++) {
        const tile = readTile(0, 0, x, y);
        if (!tile) continue;
        for (const { model, matrices } of buildProps(tile).instances) {
          if (model !== target) continue;
          for (let i = 12; i < matrices.length; i += 16) {
            const dx = matrices[i] + tile.originX - e;
            const dn = tile.originY - matrices[i + 2] - n;
            const distance = Math.hypot(dx, dn);
            const direction = Math.atan2(-dx, dn) - yaw;
            if (distance > reach || Math.cos(direction) < Math.cos(0.65)) continue;
            trees.push(distance);
          }
        }
      }
    }
    assert.ok(trees.length > 0, name);
    context.diagnostic(`${name}: ${trees.length} ${target} in the forward sector, nearest ${Math.min(...trees).toFixed(2)} m`);
  }
});
