import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { AREA, LC, ROAD, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { CollisionWorld, buildingColliders } from '../../client/engine/collision.js';
import { findTeleportSpot } from '../../client/engine/teleport.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { buildBuildings, planBuildingArcades } from '../../client/buildings/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { measureCoverage } from './infill-audit.mjs';
import { countConflicts, mappedSurfaces, surveySurfaces } from './infill-clearance.mjs';
import { urbanAuditWindow } from './urban-audit.mjs';

const root = 'data/tiles-v8';
const santarem = { z: 0, x: -47796.54, y: -47804.67 };
const evora = { z: 0, x: 19505.99, y: -121816.49 };
const options = { detail: 1, quality: 'high' };
const road = (id, ...coords) => ({ id, cls: ROAD.RESIDENTIAL, pts: Float32Array.from(coords),
  z: new Float32Array(coords.length / 2), surface: SURF.SETT, width: 4, layer: 0, flags: 0 });

function additions(tiles, opts) {
  return tiles.flatMap(tile => planBuildingInfill(tile, opts).map(building => ({ tile, building })));
}

test('Santarém fills mapped street frontages and keeps roads, open spaces and surveyed landmarks clear', {
  skip: !existsSync(root + '/0/0/-94/-94.bin.gz'),
}, t => {
  const window = urbanAuditWindow(root, santarem);
  const reserved = new Set([AREA.PLAZA, AREA.PARK, AREA.PARKING, AREA.GRASS, AREA.GARDEN, AREA.FOREST,
    AREA.SCRUB, AREA.PLAYGROUND, AREA.PITCH, AREA.SCHOOLYARD, AREA.FOOTWAY_AREA]);
  // The independent triangulation helper already recognises water areas. Pass
  // the other reserved rings through that same polygon intersection path.
  const surfaces = [...mappedSurfaces(window.neighbours.map(tile => ({ ...tile,
    areas: tile.areas.map(area => reserved.has(area.cls) ? { ...area, cls: AREA.WATER } : area),
  }))), ...surveySurfaces(window)];
  const before = measureCoverage(window);
  for (const opts of [{}, { neighbours: window.neighbours }]) {
    const houses = additions(window.tiles, opts);
    const after = measureCoverage(window, houses);
    assert.ok(after.coverage >= .35 && after.coverage > 3 * before.coverage);
    assert.deepEqual(countConflicts(houses, surfaces), {});
    assert.ok(houses.every(({ building }) => building.levels >= 2 && building.levels <= 4));
    t.diagnostic(`${houses.length} houses, coverage ${(before.coverage * 100).toFixed(2)}% to ${(after.coverage * 100).toFixed(2)}%`);
  }
});

test('mapped Évora produces byte-identical buildings', { skip: !existsSync(root + '/0/0/38/-239.bin.gz') }, () => {
  const { tiles } = urbanAuditWindow(root, evora);
  for (const tile of tiles) {
    assert.deepEqual(planBuildingInfill(tile), []);
    assert.deepEqual(buildBuildings(tile, options), buildBuildings(tile, { ...options, synthetic: false }));
  }
});

test('one continuous plot sequence crosses the tile edge and retains a single owner and collider', async () => {
  const west = emptyTile(0, 0, -94, -94), east = emptyTile(0, 0, -93, -94);
  west.landcover.cls.fill(LC.RESIDENTIAL);
  east.landcover.cls.fill(LC.RESIDENTIAL);
  west.roads.push(road(1, 459, 239, 512, 239), road(2, 459, 299, 512, 299),
    road(3, 459, 239, 459, 299));
  east.roads.push(road(1, 0, 239, 42, 239), road(2, 0, 299, 42, 299), road(4, 42, 239, 42, 299));
  const all = [west, east], props = { neighbours: all, ...options };
  const plans = all.map(tile => planBuildingInfill(tile, props));
  for (let i = 0; i < all.length; i++) {
    assert.deepEqual(planBuildingInfill(all[i], { ...props, neighbours: [...all].reverse() }), plans[i]);
  }
  const houses = additions(all, props);
  assert.equal(new Set(houses.map(({ building }) => building.id)).size, houses.length);
  const { tile, building } = houses.find(({ tile: owner, building: b }) =>
    b.ring.some((coord, i) => i % 2 === 0 && (owner === west ? coord > 512 : coord < 0)));
  const row = houses.flatMap(({ tile: owner, building: b }) => {
    const first = Math.min(b.ring[1], b.ring[3], b.ring[5], b.ring[7]);
    if (first < 239 || first > 246 || Math.abs(b.ring[1] - b.ring[3]) > .001) return [];
    const xs = [b.ring[0], b.ring[2], b.ring[4], b.ring[6]];
    return [[Math.min(...xs) + owner.originX, Math.max(...xs) + owner.originX]];
  }).sort((a, b) => a[0] - b[0]);
  const seam = east.originX;
  const crossing = row.findIndex(([a, b]) => a < seam && b > seam);
  assert.ok(crossing > 0 && crossing + 1 < row.length);
  assert.ok(row[crossing][0] - row[crossing - 1][1] < .18);
  assert.ok(row[crossing + 1][0] - row[crossing][1] < .18);
  const ownerPlan = plans[all.indexOf(tile)], arcades = planBuildingArcades(tile, { ...props, infillPlan: ownerPlan });
  const colliders = buildingColliders(tile, { infillPlan: ownerPlan, arcadePlans: arcades });
  const payload = await buildTilePayload({ ...tile, ...props, key: 'seam', baseOnly: true },
    tile, { buildings: { buildBuildings } });
  assert.equal(payload.colliders.length, colliders.length);
  const world = new CollisionWorld();
  world.add({ ...tile, key: 'seam', colliders: payload.colliders });
  const edge = tile === west ? Math.max(building.ring[0], building.ring[2]) :
    Math.min(building.ring[0], building.ring[2]);
  const e = (seam + tile.originX + edge) / 2;
  const n = tile.originY + (building.ring[1] + building.ring[5]) / 2;
  assert.ok(world.overlaps(0, e, n, .15, 0, 1.65));
  const warm = findTeleportSpot({ zone: 0, e, n }, [{ ...tile, colliders: payload.colliders },
    ...all.filter(t => t !== tile)], { exact: true, buildingRequest: props });
  const cold = findTeleportSpot({ zone: 0, e, n }, all, { exact: true, buildingRequest: props });
  assert.deepEqual(cold, warm);
  assert.ok(cold?.mode !== 'walk' || cold.e !== e || cold.n !== n);
});
