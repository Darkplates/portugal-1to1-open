import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { ARCH, BF, LC, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { classifyBuilding } from '../../shared/archetypes.js';
import { project, tileOf } from '../../shared/geo.js';
import { ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { cleanRing, signedArea, triangulateRings } from '../../client/buildings/polygon.js';
import { PORTO_WALL, portoBayCount } from '../../client/buildings/porto.js';
import { portoPitchedRoof } from '../../client/buildings/roofs.js';
import { building, sizes } from './fixture.js';
import { readTile, tileset } from './infill-audit.mjs';

const porto = { style: STYLE.PORTO_HISTORIC, archetype: ARCH.HISTORIC_TOWNHOUSE, roofShape: ROOF.GABLED };
const render = (tile, quality = 'high') => buildBuildings(tile, { detail: 1, quality, synthetic: false });

function linearToSrgb(byte) {
  const c = byte / 255;
  return c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055;
}

function saturation(rgb) {
  const components = rgb.map(linearToSrgb);
  const max = Math.max(...components);
  return max > 0 ? (max - Math.min(...components)) / max : 0;
}

test('narrow Porto plots can bake three through six floors without changing tagged geometry', () => {
  const feature = { rings: [[[0, 0], [5.8, 0], [5.8, 18], [0, 18]]], tags: { building: 'yes' } };
  const ctx = { zone: 0, lat: 41.141, lon: -8.613 };
  const levels = new Set(), roofs = new Set();
  for (let id = 1; id <= 180; id++) {
    const result = classifyBuilding({ ...feature, id }, ctx);
    assert.equal(result.archetype, ARCH.HISTORIC_TOWNHOUSE);
    levels.add(result.levels);
    roofs.add(result.roofShape);
  }
  assert.deepEqual([...levels].sort(), [3, 4, 5, 6]);
  assert.deepEqual([...roofs].sort(), [ROOF.GABLED, ROOF.HIPPED]);
  const explicit = classifyBuilding({ ...feature, id: 1, tags: { building: 'apartments',
    start_date: '2002', height: '9.55', 'building:levels': '2', 'roof:shape': 'flat', 'building:colour': 'yellow' } }, ctx);
  assert.equal(explicit.archetype, ARCH.MODERN_APARTMENT);
  assert.equal(explicit.roofShape, ROOF.FLAT);
  assert.equal(explicit.height, 9.55);
  assert.equal(explicit.levels, 2);
  assert.equal(explicit.facadeColor, 0xffff00);
});

test('clipped roof planes cover a notched Porto plot and leave the courtyard open', () => {
  const outer = [[0, 0], [9, 0], [9, 5], [7, 5], [7, 16], [0, 16]];
  const hole = [[2, 6], [2, 10], [4, 10], [4, 6]];
  const triangulation = triangulateRings(outer, [hole]);
  for (const shape of [ROOF.GABLED, ROOF.HIPPED, ROOF.HALF_HIPPED, ROOF.PYRAMIDAL, ROOF.MANSARD, ROOF.SKILLION]) {
    const pitch = portoPitchedRoof(outer, [hole], triangulation, shape, -1, 16, 3.2);
    assert.ok(pitch);
    const area = pitch.faces.reduce((sum, p) => sum + signedArea(p), 0);
    assert.ok(Math.abs(area - signedArea(outer) - signedArea(hole)) < 1e-6);
    assert.ok(pitch.holeWalls[0].length >= hole.length);
    const peak = Math.max(...pitch.faces.flat().map(p => p[2]));
    assert.ok(Math.abs(peak - 19.2) < 1e-7);
    for (const face of pitch.faces) for (const p of face) assert.ok(p[2] >= 16 && p[2] <= 19.2 + 1e-7);
    const record = building({ ...porto, ring: outer.flat(), holes: [hole.flat()], roofShape: shape, roofHeight: 3.2 });
    const mesh = render({ level: 0, buildings: [record] }, 'low').find(m => m.key === 'bld.roof.tile');
    assert.ok(mesh?.attrs.aRoofDetail.array.every(word => (word & ROOF_SURFACE.marselha) !== 0));
    const positions = mesh.positions;
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const vertices = Array.from(mesh.indices.subarray(i, i + 3), index => [positions[index * 3], -positions[index * 3 + 2]]);
      const x = vertices.reduce((sum, p) => sum + p[0] / 3, 0), y = vertices.reduce((sum, p) => sum + p[1] / 3, 0);
      assert.ok(x <= 2 || x >= 4 || y <= 6 || y >= 10);
      assert.ok(x <= 7 || y <= 5);
    }
  }
});

test('street-facing Porto facades retain colour and height variety, with geometry off on Low', () => {
  const landcover = { n: 128, cls: new Uint8Array(128 ** 2).fill(LC.PLAZA) };
  const buildings = Array.from({ length: 60 }, (_, i) => {
    const x = i % 10 * 20 + 8, y = Math.floor(i / 10) * 28 + 8, w = 4.2 + i % 5;
    const levels = 3 + i % 4;
    return building({ ...porto, id: i + 100, levels, height: 3.3 * levels + 2.2, roofHeight: 2.2,
      ring: Float32Array.of(x, y, x + w, y, x + w, y + 15, x, y + 15),
      facadeColor: i % 13 === 0 ? 0xff4300 : -1, flags: BF.HISTORIC | BF.HAS_SHOPS });
  });
  const tile = { zone: 0, size: 512, level: 0, originX: 0, originY: 0, landcover, buildings };
  const high = render(tile);
  assert.deepEqual(high, render(tile));
  const facet = high.find(m => m.key === 'bld.facade');
  const colors = new Set(), rows = new Set(), columns = new Set(), balconies = new Set(), arcades = new Set();
  for (let i = 0; i < facet.positions.length / 3; i++) {
    const wall = facet.attrs.aAppearance.array[i * 4 + 3];
    if (!(wall & PORTO_WALL.frontage)) continue;
    const rgb = Array.from(facet.attrs.aColor.array.subarray(i * 3, i * 3 + 3));
    assert.ok(saturation(rgb) <= .34, `Unexpected facade colour ${rgb}`);
    colors.add(rgb.join(','));
    const floor = facet.attrs.aFloorH.array[i], base = facet.attrs.aGroundFloorH.array[i];
    const eave = (facet.attrs.aRoofline.array[i] - 16384) * .02;
    rows.add(1 + Math.round((eave - base) / floor));
    columns.add(portoBayCount(facet.attrs.aWallW.array[i]));
    const seed = facet.attrs.aSeedGrade.array[i * 3];
    if (wall & PORTO_WALL.balcony) balconies.add(seed);
    if (wall & PORTO_WALL.arcade) arcades.add(seed);
  }
  assert.ok(colors.size >= 8);
  assert.deepEqual([...rows].sort(), [3, 4, 5, 6]);
  assert.ok(columns.has(2) && columns.has(3));
  assert.ok(balconies.size >= buildings.length * .5);
  assert.ok(arcades.size >= buildings.length * .5);
  const low = render(tile, 'low');
  assert.ok(!low.find(m => m.key === 'bld.facade').attrs.aAppearance.array.some(
    (word, i) => i % 4 === 3 && (word & PORTO_WALL.balcony)));
  assert.ok(!low.find(m => m.key === 'bld.roof.tile').attrs.aRoofDetail.array.includes(ROOF_SURFACE.stack));
  const far = buildBuildings(tile, { detail: 0, synthetic: false });
  assert.deepEqual(far.map(m => m.key), ['bld.facade.far', 'bld.roof.tile.far']);
  assert.ok(sizes(high).triangles <= 60 * 190);
  assert.equal(high.length, 2);
});

test('dated modern buildings, mapped flat roofs and adjacent party walls retain their roles', () => {
  const left = building({ ...porto, id: 42, flags: BF.HISTORIC, roofShape: ROOF.FLAT, roofHeight: 0,
    ring: Float32Array.of(0, 0, 6, 0, 6, 14, 0, 14) });
  const right = building({ ...left, id: 43, style: STYLE.PORTO_MODERN,
    ring: Float32Array.of(6, 0, 12, 0, 12, 14, 6, 14) });
  const recent = building({ ...porto, id: 210, appearanceEra: '1990+', material: MAT.PLASTER,
    ring: Float32Array.of(25, 0, 31, 0, 31, 15, 25, 15) });
  const tile = { level: 0, buildings: [left, right, recent] };
  const meshes = render(tile, 'low');
  const facade = meshes.find(m => m.key === 'bld.facade'), { aAppearance } = facade.attrs;
  assert.ok(meshes.some(m => m.key === 'bld.roof.flat'));
  for (let i = 0; i < facade.positions.length / 3; i++) {
    const x = facade.positions[i * 3], nx = facade.normals[i * 3], bits = aAppearance.array[i * 4 + 3];
    if (x === 6 && nx === 1) assert.equal(bits & PORTO_WALL.frontage, 0);
    if (x >= 25) assert.equal(bits & PORTO_WALL.house, 0);
  }
});

const ribeira = [41.1398, -8.6130];
const [e, n] = project(0, ribeira[1], ribeira[0]);
const [x, y] = tileOf(0, e, n);
const noTiles = !existsSync(`${tileset}/0/0/${x}/${y}.bin.gz`) && 'Baked Ribeira L0 tile unavailable';

test('v8 Ribeira has at least 80% pitched roofs and 50% projected balconies within the draw budget', { skip: noTiles }, t => {
  const tile = readTile(x, y);
  const eligible = tile.buildings.filter(b => {
    if (b.style !== STYLE.PORTO_HISTORIC || b.archetype !== ARCH.HISTORIC_TOWNHOUSE ||
        b.flags & (BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND)) return false;
    const ring = cleanRing(b.ring);
    if (!ring) return false;
    const centre = [0, 1].map(axis => ring.reduce((sum, p) => sum + p[axis], 0) / ring.length);
    return Math.hypot(tile.originX + centre[0] - e, tile.originY + centre[1] - n) < 150;
  });
  assert.ok(eligible.length >= 75);
  const meshes = render(tile);
  const stats = sizes(meshes);
  assert.ok(stats.groups <= 4 && stats.triangles <= 75_000);
  const facade = meshes.find(m => m.key === 'bld.facade');
  const seeds = new Set(eligible.map(b => (b.seed >>> 8) & 65535));
  assert.equal(seeds.size, eligible.length);
  const colours = new Set(), rows = new Set(), balconies = new Set(), arcades = new Set();
  for (let i = 0; i < facade.positions.length / 3; i++) {
    const { aSeedGrade, aAppearance, aColor, aRoofline, aFloorH, aGroundFloorH } = facade.attrs;
    const seed = aSeedGrade.array[i * 3], bits = aAppearance.array[i * 4 + 3];
    if (!seeds.has(seed) || !(bits & PORTO_WALL.frontage)) continue;
    if (bits & PORTO_WALL.balcony) balconies.add(seed);
    if (bits & PORTO_WALL.arcade) arcades.add(seed);
    const colour = Array.from(aColor.array.subarray(i * 3, i * 3 + 3));
    assert.ok(saturation(colour) <= .34);
    colours.add(colour.join(','));
    rows.add(1 + Math.round(((aRoofline.array[i] - 16384) * .02 - aGroundFloorH.array[i]) / aFloorH.array[i]));
  }
  const pitched = eligible.filter(b => buildBuildings({ ...tile, buildings: [b] }, { detail: 0, synthetic: false })
    .some(m => m.key === 'bld.roof.tile.far')).length;
  assert.ok(pitched >= eligible.length * .8);
  assert.ok(balconies.size >= eligible.length * .5);
  assert.ok(arcades.size >= 10);
  assert.ok(colours.size >= 10 && rows.size >= 4);
  t.diagnostic(JSON.stringify({ houses: eligible.length, pitched, balconies: balconies.size, arcades: arcades.size,
    colours: colours.size, windowRows: [...rows].sort(), ...stats }));
});
