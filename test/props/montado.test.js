import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { buildProps } from '../../client/props/build.js';
import { MONTADO_FAR, MONTADO_MODELS } from '../../client/props/montado.js';
import { measurePropCamera } from '../../client/props/montado-probe.mjs';
import { LC, PT, ROAD, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';

function fixture(lc, lon = -8.006, lat = 38.564, level = 0, zone = ZONE.MAINLAND) {
  const [e, n] = project(zone, lon, lat);
  const tile = emptyTile(zone, level, ...tileOf(level, e, n));
  tile.landcover.cls.fill(lc);
  tile.terrain.heights.fill(230);
  return tile;
}

function stems(tile, opts) {
  return buildProps(tile, opts).instances.flatMap(({ model, matrices }) =>
    Array.from({ length: matrices.length / 16 }, (_, index) => {
      const i = index * 16;
      return { x: matrices[i + 12], y: -matrices[i + 14], z: matrices[i + 13], model };
    }));
}

test('Alentejo pasture and mapped cork oak meet density and Clark–Evans spacing bounds', context => {
  for (const lc of [LC.GRASS, LC.CORK_OAK]) {
    const tile = fixture(lc);
    const points = stems(tile);
    const density = points.length / (tile.size * tile.size);
    // Measure interior stems against every stem, including the 20 m guard band.
    const interior = points.filter(({ x, y }) => x > 20 && x < 492 && y > 20 && y < 492);
    let distance = 0;
    for (const a of interior) {
      let nearest = Infinity;
      for (const b of points) {
        if (a !== b) nearest = Math.min(nearest, (a.x - b.x) ** 2 + (a.y - b.y) ** 2);
      }
      distance += Math.sqrt(nearest);
    }
    const ratio = 2 * Math.sqrt(density) * distance / interior.length;
    context.diagnostic(`LC ${lc}: ${points.length} stems, ${(density * 10000).toFixed(2)} per ha; R=${ratio.toFixed(3)}`);
    assert.ok(density * 10000 >= 20 && density * 10000 <= 80);
    assert.ok(ratio >= 0.9 && ratio <= 1.4);
    assert.deepEqual(new Set(points.map(p => p.model)), new Set(MONTADO_MODELS));
    assert.deepEqual(stems(tile), points);
    assert.deepEqual(stems(tile, { detail: 0 }).map(p => ({ ...p, model: p.model.slice(0, -4) })), points);
  }
});

test('montado is regional and respects dry relief, mapped specimens, roads and buildings', () => {
  assert.ok(stems(fixture(LC.GRASS, -8.53, 39.05)).length > 500, 'Tagus south bank');
  assert.ok(stems(fixture(LC.GRASS, -7.18, 39.74)).length > 500, 'southern Beira Baixa');
  for (const lc of [LC.FARMLAND, LC.WATER, LC.SEA, LC.RESIDENTIAL, LC.PLAZA]) {
    assert.equal(stems(fixture(lc)).length, 0);
  }
  assert.equal(stems(fixture(LC.GRASS, -9.14, 38.71)).length, 0, 'Lisbon');
  assert.equal(stems(fixture(LC.GRASS, -8.62, 41.15)).length, 0, 'Porto');
  assert.equal(stems(fixture(LC.GRASS, -16.9, 32.65, 0, ZONE.MADEIRA)).length, 0, 'Madeira');
  const tile = fixture(LC.GRASS);
  tile.terrain.heights.fill(800);
  assert.equal(stems(tile).length, 0);
  tile.terrain.heights.fill(0);
  assert.equal(stems(tile).length, 0);
  tile.terrain.heights.set(Float32Array.from(tile.terrain.heights, (_, i) => 230 + i % 129 * 3));
  assert.equal(stems(tile).length, 0, '75% terrain grade');

  tile.terrain.heights.fill(230);
  tile.points.push({ kind: PT.TREE, id: 1, x: 90, y: 130, z: 232 });
  tile.buildings.push({ ring: new Float32Array([160, 50, 180, 50, 180, 90, 160, 90]) });
  tile.roads.push({ cls: ROAD.PRIMARY, width: 10, pts: new Float32Array([256, 0, 256, 512]) });
  const points = stems(tile);
  assert.deepEqual(points.filter(p => p.model === 'broadleaf'), [{ x: 90, y: 130, z: 232, model: 'broadleaf' }]);
  for (const { x, y, z, model } of points) {
    if (model === 'broadleaf') continue;
    assert.equal(z, 230);
    assert.ok(Math.max(Math.abs(x - 90), Math.abs(y - 130)) >= 4);
    assert.ok(Math.abs(x - 256) > 5);
    assert.ok(x < 160 || x > 180 || y < 50 || y > 90);
  }
});

test('coarse montado batches choose a nested subset across tile seams', () => {
  const tiles = [0, 1, 2].map(level => fixture(LC.GRASS, -8.006, 38.564, level));
  const world = (tile, { x, y }) => [tile.originX + x, tile.originY + y];
  const cellKey = ([e, n]) => `${Math.floor(e / 15)},${Math.floor(n / 15)}`;
  for (let level = 0; level < 2; level++) {
    const parent = tiles[level + 1];
    const coarse = stems(parent);
    assert.ok(coarse.length > 100 && coarse.length < 1200, `L${level + 1}: ${coarse.length}`);
    assert.deepEqual(new Set(coarse.map(p => p.model)), new Set([MONTADO_FAR + '@far']));
    const childPositions = new Map();
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const child = emptyTile(0, level, 4 * parent.x + x, 4 * parent.y + y);
      child.terrain.heights.fill(230);
      child.landcover.cls.fill(LC.GRASS);
      for (const p of stems(child)) {
        const position = world(child, p), key = cellKey(position);
        assert.ok(!childPositions.has(key), key);
        childPositions.set(key, position);
      }
    }
    for (const p of coarse) {
      const position = world(parent, p);
      const child = childPositions.get(cellKey(position));
      assert.ok(child, `L${level + 1} missing child stem`);
      assert.ok(Math.hypot(position[0] - child[0], position[1] - child[1]) < 0.001);
    }
  }
  assert.deepEqual(buildProps(fixture(LC.GRASS, -8.006, 38.564, 3)), { instances: [] });
});

test('v8 High camera replay keeps tree submissions within budget and fills the Évora view', {
  skip: !existsSync('data/tiles-v8/0/0/21/-240.bin.gz') && 'Requires the national v8 bake',
}, context => {
  const cameras = JSON.parse(readFileSync('tools/qa/cameras/wave18-W127.json', 'utf8'));
  const tour = JSON.parse(readFileSync('tools/qa/cameras/tour-national.json', 'utf8'));
  const totals = (levels, name) => levels.reduce((sum, level) => sum + level[name], 0);
  const evora = measurePropCamera(cameras[1], 'data/tiles-v8');
  const rossio = measurePropCamera(tour.find(camera => camera.name === 'rossio-eye'), 'data/tiles-v8');
  for (const [site, report] of [['Évora', evora], ['Rossio', rossio]]) {
    context.diagnostic(`${site}: ${totals(report.levels, 'draws')} draws, ${totals(report.levels, 'triangles')} triangles`);
    assert.ok(totals(report.levels, 'draws') <= 523, site);
  }
  assert.ok(totals(evora.levels, 'triangles') < 2_405_260, 'Évora v8 baseline');
  // These are submitted indices, including cards that collapse outside 60 m.
  // The native Rossio replay separately measures the added GPU work.
  assert.ok(totals(rossio.levels, 'triangles') <= 1_860_000, 'Rossio tree submissions including leaf cards');
  assert.ok(rossio.centre.triangles <= 231_000);
  assert.equal(rossio.centre.trees, 328);
  assert.deepEqual(evora.centre.cover, { GRASS: 16_384 });
  assert.ok(evora.centre.montado > 500);
  assert.ok(evora.visibleBands[0].montado > 2_000);
  assert.ok(evora.visibleBands[8].montado > 25);
});
