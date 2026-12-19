import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, RF, ROAD, SURF } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { build } from '../../client/decor/build.js';
import { collector, preset } from '../../client/decor/batches.js';
import { createFurnitureClearance, furnitureFootprint, furnitureGap, furnitureObstacles } from '../../client/decor/furniture-clearance.js';
import { decorSurface, fitDecor } from '../../client/decor/placement.js';
import { placeTerrace } from '../../client/decor/terrace.js';
import { rectangle } from '../../client/decor/demo.js';
import { buildProps } from '../../client/props/build.js';

const TILES = 'data/tiles-v10';
const SITES = [
  ['Faro Jardim Manuel Bivar', 37.0157, -7.935],
  ['Coimbra Baixa', 40.2091, -8.429],
  ['Lisbon Rossio', 38.7139, -9.1394],
];

class Attribute {
  constructor(array, itemSize) {
    this.array = array;
    this.itemSize = itemSize;
  }
}

function renderFurniture(instances) {
  const children = instances.filter(batch => ['bench', 'kiosk'].includes(batch.model)).map(({ model, matrices }) => ({
    userData: { meshKey: `prop.${model}` }, instanceMatrix: new Attribute(matrices, 16), count: matrices.length / 16,
  }));
  return { children };
}

function neighbourhood(lat, lon) {
  const zone = zoneForLonLat(lon, lat);
  const [tx, ty] = tileOf(0, ...project(zone, lon, lat));
  const entries = [];
  for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
    const key = `${zone}/0/${x}/${y}`;
    const path = `${TILES}/${key}.bin.gz`;
    if (!existsSync(path)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const { instances } = buildProps(tile, { detail: 1, yards: false });
    const { originX, originY } = tile;
    const payload = { level: 0, zone, x, y, originX, originY, instances };
    entries.push({ key, payload, group: renderFurniture(instances) });
  }
  return entries;
}

function violationCount(entries) {
  const obstacles = entries.flatMap(({ payload }) => furnitureObstacles(payload.instances).map(obstacle => ({
    ...obstacle, x: obstacle.x + payload.originX, y: obstacle.y + payload.originY,
  })));
  let furniture = 0, violations = 0;
  for (const { group, payload } of entries) {
    for (const mesh of group.children) {
      const { count, instanceMatrix, userData } = mesh;
      furniture += count;
      for (let i = 0; i < count; i++) {
        const footprint = furnitureFootprint(userData.meshKey.slice(5), instanceMatrix.array, i * 16);
        footprint.x += payload.originX;
        footprint.y += payload.originY;
        if (obstacles.some(obstacle => furnitureGap(footprint, obstacle) < .6)) violations++;
      }
    }
  }
  return { furniture, violations };
}

test('v10 rendered benches and kiosks leave a 60 cm gap to trunks and lamp posts', {
  skip: !existsSync(TILES) && 'The v10 tiles are unavailable',
}, t => {
  let violations = 0;
  for (const [site, lat, lon] of SITES) {
    const entries = neighbourhood(lat, lon);
    assert.ok(entries.length > 0, site);
    const before = violationCount(entries);
    assert.ok(before.furniture > 0, site);
    const clearance = createFurnitureClearance();
    for (const { key, group, payload } of entries.toReversed()) clearance.add(key, group, payload);
    const after = violationCount(entries);
    assert.equal(after.violations, 0, site);
    assert.equal(before.furniture - after.furniture, before.violations, site);
    violations += before.violations;
    t.diagnostic(`${site}: ${entries.length} tiles, ${before.furniture} -> ${after.furniture} fixtures, ${before.violations} -> ${after.violations} violations`);
  }
  assert.ok(violations > 0, 'At least one real mapped control must exercise removal');
});

test('a late neighbour hides a conflicting bench without mutating its streamed transform', () => {
  const matrix = (x, y) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 20, -y, 1]);
  const bench = { model: 'bench', matrices: matrix(511.6, 20) };
  const tree = { model: 'plane', matrices: matrix(.3, 20) };
  tree.matrices[5] = .7;
  assert.equal(furnitureObstacles([tree])[0].radius, .525);
  const group = renderFurniture([bench]);
  const clearance = createFurnitureClearance();
  clearance.add('bench', group, { level: 0, zone: 0, x: -1, y: 0, originX: -512, originY: 0, instances: [bench] });
  assert.equal(group.children[0].count, 1);
  clearance.add('tree', { children: [] }, { level: 0, zone: 0, x: 0, y: 0, originX: 0, originY: 0, instances: [tree] });
  assert.equal(group.children[0].count, 0);
  assert.equal(bench.matrices[12], Math.fround(511.6));
  clearance.remove('tree');
  assert.equal(group.children[0].count, 1);
  assert.deepEqual(group.children[0].instanceMatrix.array, bench.matrices);
});

test('stones are placed on a raised carriageway edge only, clear of mapped plazas and footways', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.terrain.heights.fill(10);
  const line = (id, cls, y, flags) => ({
    id, cls, width: 4, name: '', layer: 0, flags, surface: SURF.SETT,
    pts: Float32Array.of(10, y, 80, y), z: Float32Array.of(10, 10),
  });
  tile.roads.push(line(1, ROAD.SERVICE, 30, RF.SIDEWALK_LEFT),
    line(2, ROAD.PEDESTRIAN, 55, RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT),
    line(3, ROAD.SERVICE, 75, 0), line(4, ROAD.FOOTWAY, 100, RF.SIDEWALK_LEFT));
  tile.areas.push({ cls: AREA.PLAZA, rings: [rectangle(20, 31, 25, 6)] },
    { cls: AREA.FOOTWAY_AREA, rings: [rectangle(55, 31, 25, 6)] });
  const { data } = build(tile);
  assert.ok(data.counts.calcadaKerb > 0);
  for (const { anchor, side } of data.placements) {
    assert.equal(side, 1);
    assert.equal(anchor.y, 32.1);
    assert.equal(anchor.yaw, 0);
    assert.ok(anchor.x < 19.8 || anchor.x > 45.2 && anchor.x < 54.8);
  }
  const paved = (x, y) => y < 32 ? 10.05 : x < 49 ? 10.20 : 10.05;
  const result = fitDecor(data, paved);
  assert.ok(result.counts.calcadaKerb > 0 && result.counts.calcadaKerb < data.counts.calcadaKerb);
  for (const { matrices } of result.batches) for (let i = 0; i < matrices.length; i += 16) {
    assert.equal(matrices[i + 1], 0);
    assert.ok(matrices[i + 9] === 0);
    assert.ok(Math.abs(matrices[i + 13] + matrices[i + 5] * .5 - 10.201) < 1e-5);
  }
});

test('terrace frames are upright and their twelve feet contact the visible sloping paving', () => {
  const out = collector(preset('high'));
  const anchor = { x: 32, y: 32, h: 8, yaw: .65 };
  placeTerrace({ ground: () => 8 }, out, anchor, 0x254942, true);
  const data = out.finish();
  const ramp = (x, y) => 12 + .12 * (x - 32) + .08 * (y - 32);
  const positions = Float32Array.from([[24, 24], [40, 24], [40, 40], [24, 40]]
    .flatMap(([x, y]) => [x, ramp(x, y), -y]));
  const surfaces = [{ userData: { meshKey: 'gnd.calcada' }, geometry: {
    attributes: { position: { array: positions } }, index: { array: Uint32Array.of(0, 1, 2, 0, 2, 3) },
  } }];
  const surface = decorSurface(surfaces, data.placements);
  const fitted = fitDecor(data, surface);
  assert.equal(fitted.terraces.length, 1);
  assert.equal(fitted.terraces[0].people.length, 2);
  assert.equal(fitted.draws, 3);
  assert.equal(fitted.triangles, 308);
  const placement = data.placements[0];
  for (const { feet } of placement.mounts) for (const part of feet) {
    const [batch, i] = placement.refs[part], { matrices } = fitted.batches[batch], offset = i * 16;
    const ground = ramp(matrices[offset + 12], -matrices[offset + 14]);
    assert.equal(matrices[offset + 1], 0);
    assert.ok(matrices[offset + 9] === 0);
    assert.ok(Math.abs(matrices[offset + 13] - matrices[offset + 5] / 2 - ground + .003) < 1e-5);
  }
  assert.equal(fitDecor(data, surface, (x, y, yaw, w) => w > .21).terraces.length, 0);
});
