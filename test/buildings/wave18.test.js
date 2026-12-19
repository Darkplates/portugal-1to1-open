import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREA, ARCH, BF, LC, ROAD, STYLE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { INFILL_COVERAGE, MAX_INFILL_HOUSES, planBuildingInfill } from '../../client/buildings/infill.js';
import { buildingInfillStats, markSyntheticMesh, visibleBuildingInfillStats } from '../../client/buildings/infill-metadata.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { inPolygon } from '../../client/engine/collision.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { countConflicts, mappedSurfaces, points, surveySurfaces } from './infill-clearance.mjs';
import { measureCoverage, sites, siteTiles } from './infill-audit.mjs';

const flatRing = (x0, y0, x1, y1) => new Float32Array([x0, y0, x1, y0, x1, y1, x0, y1]);
const mappedHouse = (id, ring, flags = 0, landmark = '') => ({ id, ring, height: 6, groundZ: 200,
  baseZ: 200, roofHeight: 0, levels: 2, archetype: ARCH.TERRACED_HOUSE, style: STYLE.BEIRA_GRANITE,
  flags, landmark });

function infillTile() {
  const [x, y] = tileOf(0, ...project(0, -7.115, 40.0385));
  const tile = emptyTile(0, 0, x, y);
  const { cls, n } = tile.landcover;
  for (let j = 14; j < 108; j++) cls.fill(LC.RESIDENTIAL, j * n + 21, j * n + 108);
  for (let j = 60; j < 67; j++) cls.fill(LC.WATER, j * n + 43, j * n + 49);
  const { heights, n: terrainN } = tile.terrain;
  for (let j = 0; j < terrainN; j++) {
    for (let i = 0; i < terrainN; i++) heights[j * terrainN + i] = 200 + .28 * i + .63 * j;
  }
  for (let j = 0; j < 17; j++) {
    const y = 73 + j * 21;
    tile.roads.push({ id: 100 + j, cls: ROAD.LIVING_STREET, width: 3, flags: 0,
      pts: new Float32Array([85, y, 264, y, 431, y + 9]) });
  }
  tile.areas.push({ cls: AREA.WATER, rings: [flatRing(210, 142, 223, 225)] });
  tile.buildings.push(mappedHouse(1, flatRing(167, 95, 183, 109)),
    mappedHouse(2, flatRing(239, 170, 265, 190), BF.LANDMARK, 'sample-registry-replacement'));
  return tile;
}

function generated(window) {
  return window.tiles.flatMap(tile => planBuildingInfill(tile).map(building => ({ tile, building })));
}

test('street infill is deterministic, terrain-bearing, clearance checked and bounded', () => {
  const tile = infillTile();
  const houses = planBuildingInfill(tile);
  assert.ok(houses.length >= 100 && houses.length <= MAX_INFILL_HOUSES, houses.length);
  assert.deepEqual(houses, planBuildingInfill({ ...tile, roads: [...tile.roads].reverse() }));
  assert.deepEqual(houses, planBuildingInfill(tile));
  const additions = houses.map(building => ({ tile, building }));
  assert.deepEqual(countConflicts(additions, mappedSurfaces([tile])), {});
  const sample = terrainSampler(tile);
  for (const house of houses) {
    const { ring, baseZ, groundZ, height, levels, style, userData } = house;
    assert.equal(userData.synthetic, true);
    assert.equal(style, STYLE.BEIRA_GRANITE);
    assert.ok(levels === 1 || levels === 2);
    const width = Math.hypot(ring[2] - ring[0], ring[3] - ring[1]);
    assert.ok(width >= 4.99995 && width <= 9.00005, width);
    const corners = points(ring);
    const centre = [(ring[0] + ring[4]) / 2, (ring[1] + ring[5]) / 2];
    assert.ok(Math.abs(baseZ - Math.min(...[...corners, centre].map(([x, y]) => sample(x, y)))) < .00004);
    assert.ok(groundZ + height > Math.max(...corners.map(([x, y]) => sample(x, y))));
    for (let j = 14; j < 108; j++) {
      for (let i = 21; i < 108; i++) {
        if (tile.landcover.cls[j * 128 + i] === LC.WATER) {
          assert.ok(!inPolygon(ring, [], i * 4 + 2, j * 4 + 2));
        }
      }
    }
  }
  assert.deepEqual(planBuildingInfill(tile, { level: 1 }), []);
  assert.deepEqual(planBuildingInfill(tile, { synthetic: false }), []);
  assert.equal(tile.buildings.length, 2);
});

test('adjacent inputs and explicit registry footprints protect candidates', () => {
  const tile = infillTile();
  const [first, second] = planBuildingInfill(tile);
  const neighbour = emptyTile(0, 0, tile.x - 1, tile.y);
  neighbour.buildings.push(mappedHouse(3, Float32Array.from(first.ring, (v, i) => v + (i % 2 ? 0 : tile.size))));
  const houses = planBuildingInfill(tile, { neighbours: [neighbour],
    landmarkFootprints: [{ ring: second.ring }] });
  const landmarkTile = { ...tile, buildings: [mappedHouse(4, second.ring, BF.LANDMARK, 'registry')] };
  assert.ok(houses.length);
  assert.deepEqual(countConflicts(houses.map(building => ({ tile, building })),
    mappedSurfaces([neighbour, landmarkTile])), {});
  const sea = { ...tile, landcover: { ...tile.landcover, cls: new Uint8Array(128 ** 2).fill(LC.SEA) } };
  assert.deepEqual(planBuildingInfill(sea), []);
});

test('the base worker preserves provenance without adding a separate synthetic draw', async () => {
  const tile = infillTile();
  const key = `${tile.zone}/0/${tile.x}/${tile.y}`;
  const request = { zone: tile.zone, level: 0, x: tile.x, y: tile.y, key,
    quality: 'high', landmarkIds: ['sample-registry-replacement'], baseOnly: true };
  const noGround = { buildTerrain: () => [], buildRoads: () => [] };
  const result = await buildTilePayload(request, tile, { buildings: { buildBuildings }, ground: noGround });
  const bare = buildBuildings(tile, { synthetic: false });
  const stats = buildingInfillStats(result.meshes);
  assert.equal(stats.syntheticBuildings, planBuildingInfill(tile).length);
  assert.ok(result.meshes.length <= 4);
  assert.ok(result.meshes.length <= bare.length + 1);
  assert.ok(result.meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0) <= 120_000);
  const empty = { ...tile, landcover: { ...tile.landcover, cls: new Uint8Array(128 ** 2).fill(LC.GRASS) } };
  assert.deepEqual(buildBuildings(empty), bare);
  const copy = structuredClone(result, { transfer: transferables(result) });
  const facade = copy.meshes.find(mesh => mesh.key === 'bld.facade');
  const { array } = facade.attrs.aSynthetic;
  assert.equal(facade.userData.synthetic, true);
  assert.equal(new Set(array).size, stats.syntheticBuildings + 1);
  assert.equal(array[0], 0);
  const mesh = { userData: {} };
  markSyntheticMesh(null, null, null, { getAttribute: name => facade.attrs[name] }, mesh);
  assert.equal(mesh.userData.synthetic, true);
  const world = { cache: { values: () => [{ ...copy, node: { visible: true } }, { ...copy, node: { visible: false } }] } };
  assert.deepEqual(visibleBuildingInfillStats(world), stats);
});

for (const site of sites) {
  test(`national tile settlement coverage and clearance at ${site.name}`, t => {
    const window = siteTiles(site);
    if (!window.tiles.length) return t.skip('Baked L0 tiles unavailable');
    const added = generated(window);
    if (site.control) assert.equal(added.length, 0);
    const before = measureCoverage(window), after = measureCoverage(window, added);
    if (['Monsanto', 'Piódão'].includes(site.name)) {
      assert.ok(before.coverage < INFILL_COVERAGE.trigger);
      assert.ok(after.coverage >= INFILL_COVERAGE.low && after.coverage <= INFILL_COVERAGE.high, after.coverage);
    }
    if (site.name === 'Sortelha') assert.equal(after.coverage, before.coverage);
    if (added.length) {
      assert.deepEqual(countConflicts(added, [...mappedSurfaces(window.neighbours), ...surveySurfaces(window)]), {});
    }
  });
}
