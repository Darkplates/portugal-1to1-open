import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { AREA, LC, ROAD, SURF } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { urbanCentres } from '../../client/buildings/urban-centres.js';
import { countConflicts, mappedSurfaces, surveySurfaces } from './infill-clearance.mjs';
import { measureCoverage } from './infill-audit.mjs';
import { urbanAuditWindow } from './urban-audit.mjs';

const root = 'data/tiles-v8';
const villages = [9, 2, 13, 11].map(index => urbanCentres[index]);
const towns = [
  [[0, -47796.54, -47804.67], .4482743288507712, 482, 4, 3],
  [[0, -56456.60, -56009.26], .4281831846878445, 599, 3, 2],
  [[0, -34969.70, -20864.98], .3813909350956123, 399, 3, 2],
];
const reserved = new Set([AREA.PLAZA, AREA.PARK, AREA.PARKING, AREA.GRASS, AREA.GARDEN, AREA.FOREST,
  AREA.SCRUB, AREA.PLAYGROUND, AREA.PITCH, AREA.SCHOOLYARD, AREA.FOOTWAY_AREA, AREA.FARMLAND, AREA.VINEYARD,
  AREA.ORCHARD, AREA.SAND]);
const road = (id, ...coords) => ({ id, cls: ROAD.RESIDENTIAL, pts: Float32Array.from(coords),
  z: new Float32Array(coords.length / 2), surface: SURF.SETT, width: 4, layer: 0, flags: 0 });
const ring = (a, b, c, d) => Float32Array.of(a, b, c, b, c, d, a, d);
const width = ({ ring: r }) => Math.hypot(r[2] - r[0], r[3] - r[1]);
const depth = ({ ring: r }) => Math.hypot(r[6] - r[0], r[7] - r[1]);
const median = values => values.sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];

function hasCentre([z, x, y]) {
  const [tx, ty] = tileOf(0, x, y);
  return existsSync(`${root}/${z}/0/${tx}/${ty}.bin.gz`);
}

function inspectCentre([z, x, y]) {
  const window = urbanAuditWindow(root, { z, x, y }, 300, 352);
  const houses = window.tiles.flatMap(tile => planBuildingInfill(tile, { neighbours: window.neighbours })
    .map(building => ({ tile, building })));
  return { window, houses };
}

test('a rank-zero frontage has seeded dimensions and ridges, short rows and protected yards', () => {
  const tile = emptyTile(0, 0, -86, -136);
  tile.landcover.cls.fill(LC.RESIDENTIAL);
  tile.roads.push(road(1, 31, 231, 270, 231), road(2, 31, 328, 270, 328),
    road(3, 31, 231, 31, 328), road(4, 270, 231, 270, 328));
  const park = ring(175, 231, 188, 269), landmark = ring(40, 283, 62, 328);
  tile.areas.push({ cls: AREA.PARK, rings: [park] });
  const opts = { landmarkFootprints: [{ ring: landmark }] };
  const plan = planBuildingInfill(tile, opts);
  assert.deepEqual(planBuildingInfill(tile, opts), plan);
  assert.ok(plan.every(b => b.levels === 1 || b.levels === 2));
  assert.ok(plan.filter(b => b.levels === 1).length >= plan.length * .4);
  const row = plan.filter(b => b.ring[1] > 231 && b.ring[5] < 255 &&
    Math.abs(b.ring[1] - b.ring[3]) < .001).sort((a, b) => a.ring[0] - b.ring[0]);
  assert.ok(row.length >= 10);
  const ten = row.slice(0, 10);
  assert.ok(new Set(ten.map(b => width(b).toFixed(2))).size > 1);
  assert.ok(new Set(ten.map(b => b.height.toFixed(2))).size > 1);
  assert.ok(new Set(row.map(b => `${b.roofShape}/${b.roofDirection}`)).size > 1);
  assert.ok(row.some((b, i) => i > 0 && b.ring[0] - row[i - 1].ring[2] >= 4));
  const withYard = plan.filter(b => b.userData.yard);
  assert.ok(withYard.length > 10);
  const obstacles = mappedSurfaces([{ ...tile, areas: [{ cls: AREA.WATER, rings: [park] }],
    buildings: [{ ring: landmark, landmark: 'fixture' }] }]);
  const allFootprints = [...plan, ...withYard.map(b => b.userData.yard)];
  assert.deepEqual(countConflicts(allFootprints.map(building => ({ tile, building })), obstacles), {});
  const meshes = buildBuildings(tile, { detail: 1, infillPlan: plan });
  const yardMesh = meshes.find(mesh => mesh.key === 'bld.roof.flat');
  assert.ok(yardMesh?.indices.length > 0);
  assert.ok(yardMesh.positions.every(Number.isFinite));
  assert.ok(yardMesh.attrs.aSynthetic.array.every(id => id > 0));
});

test('Glória, Ervedosa, Murtosa and Caria use regional village massing and clear mapped obstacles', {
  skip: !villages.every(hasCentre) && 'v8 village tiles unavailable',
}, t => {
  const layouts = villages.map(inspectCentre);
  const controls = layouts.map(({ window, houses }) => {
    const records = houses.map(({ building }) => building);
    const coverage = measureCoverage(window, houses).coverage;
    const singles = records.filter(b => b.levels === 1).length / records.length;
    const yards = houses.filter(({ building }) => building.userData.yard)
      .map(({ tile, building }) => ({ tile, building: building.userData.yard }));
    assert.ok(records.length > 100 && coverage > .10 && coverage <= .34);
    assert.ok(records.every(b => b.levels === 1 || b.levels === 2));
    assert.ok(yards.length > 100);
    const obstacles = [...mappedSurfaces(window.neighbours.map(tile => ({ ...tile,
      areas: tile.areas.map(area => reserved.has(area.cls) ? { ...area, cls: AREA.WATER } : area),
    }))), ...surveySurfaces(window)];
    assert.deepEqual(countConflicts([...houses, ...yards], obstacles), {});
    t.diagnostic(`${records.length} houses, ${(100 * coverage).toFixed(2)}% coverage, ${(100 * singles).toFixed(2)}% single-storey`);
    return { singles, floors: median(records.map(b => b.levels)),
      width: median(records.map(width)), depth: median(records.map(depth)) };
  });
  const [gloria, douro, murtosa, caria] = controls;
  assert.ok(gloria.floors <= 2 && gloria.singles >= .4);
  assert.equal(douro.floors, 2);
  assert.equal(caria.floors, 2);
  assert.ok(murtosa.width < gloria.width && murtosa.depth > gloria.depth);
});

test('Santarém, Cartaxo and Torres Novas retain W159 footprint coverage', {
  skip: !towns.every(([centre]) => hasCentre(centre)) && 'v8 town tiles unavailable',
}, () => {
  // Recorded with the same decoded v8 inputs at 4397ceb, including the halo.
  for (const [centre, baselineCoverage, houses, max, floors] of towns) {
    const layout = inspectCentre(centre);
    assert.ok(measureCoverage(layout.window, layout.houses).coverage >= baselineCoverage);
    assert.equal(layout.houses.length, houses);
    const levels = layout.houses.map(({ building }) => building.levels);
    assert.equal(median(levels), floors);
    assert.ok(Math.max(...levels) <= max);
    if (max === 3) {
      const [, e, n] = centre;
      const edge = layout.houses.filter(({ tile, building: { ring } }) =>
        Math.hypot(tile.originX + (ring[0] + ring[4]) / 2 - e, tile.originY + (ring[1] + ring[5]) / 2 - n) > 171);
      assert.ok(edge.length > 0 && edge.every(({ building }) => building.levels === 2));
    }
  }
});
