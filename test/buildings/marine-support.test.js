import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, AREA, BF, LC, RF, ROAD, ROOF, STYLE, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { marineBuildingSupports } from '../../client/buildings/marine-support.js';
import { building } from './fixture.js';
import { readTile, referenceBuildings } from './marine-support-audit.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

// Quarter offices (quarter-offices.js, covered by quarter-offices.test.js) are a later High/Ultra content pass:
// these recorded pins keep the buildings as the tile maps them.
globalThis.PORTUGAL_QUARTER_OFFICES = 0;

const v10 = 'data/tiles-v10';
// Preserve the pre-W348 dock snapshot, including the original inland roof finishes.
// Keep pre-polish dock hashes independent of W340 street finishes, eaves and dormers.
const opts = { detail: 1, quality: 'high', infillPlan: [], utilityDetails: false, modernPolish: false, roofFlight: false,
  houses: false, periodFronts: false, historicRowFinishes: false };
const rect = (x, y, w, h) => Float32Array.of(x, y, x + w, y, x + w, y + h, x, y + h);

function basin() {
  const tile = emptyTile(0, 0, 0, 0);
  tile.coastlines = [[256, -16, 256, 528]];
  tile.landcover.cls.fill(LC.SEA);
  tile.areas.push({ cls: AREA.MARINA, id: 11, rings: [rect(0, 0, 512, 512)], z: 0 });
  return tile;
}

function box(id, x, y, attributes = {}) {
  return building({ id, ring: rect(x, y, 7, 7), style: STYLE.DEFAULT,
    groundZ: 0, baseZ: 0, flags: BF.HEIGHT_ESTIMATED,
    minHeight: 0, levels: 2, height: 7, roofHeight: 0, roofShape: ROOF.FLAT, ...attributes });
}

function groups(build, tile) {
  const result = new Map(), spans = [];
  const meshes = build(tile, { ...opts, onGeometry(b, key, start, end) {
    spans.push({ id: b.id, key, start, end });
  } });
  const byKey = new Map(meshes.map(mesh => [mesh.key, mesh]));
  for (const { id, key, start, end } of spans) {
    const mesh = byKey.get(key);
    const fields = Object.fromEntries(Object.entries(mesh.attrs ?? {}).map(([name, { array, itemSize }]) =>
      [name, { data: [], array, itemSize }]));
    const positions = [], normals = [], colors = [], uvs = [];
    for (let i = start; i < end; i++) {
      const vertex = mesh.indices[i];
      positions.push(...mesh.positions.subarray(vertex * 3, vertex * 3 + 3));
      normals.push(...mesh.normals.subarray(vertex * 3, vertex * 3 + 3));
      if (mesh.colors) colors.push(...mesh.colors.subarray(vertex * 3, vertex * 3 + 3));
      if (mesh.uvs) uvs.push(...mesh.uvs.subarray(vertex * 2, vertex * 2 + 2));
      for (const { data, array, itemSize } of Object.values(fields)) {
        data.push(...array.subarray(vertex * itemSize, (vertex + 1) * itemSize));
      }
    }
    if (!result.has(id)) result.set(id, new Map());
    result.get(id).set(key, { positions, normals, colors, uvs,
      attrs: Object.fromEntries(Object.entries(fields).map(([name, { data }]) => [name, data])) });
  }
  return result;
}

function elevations({ positions }) {
  return positions.filter((_, i) => i % 3 === 1);
}

test('A harbour distinguishes open water, mapped moles, and real decks', () => {
  const tile = basin();
  const orphan = box(1, 352, 20);
  const kiosk = box(2, 352, 40, { archetype: ARCH.KIOSK });
  const mole = box(3, 184, 20);
  const shelter = box(4, 352, 60, { archetype: ARCH.ROOF_ONLY });
  const bridge = box(5, 352, 80);
  const narrowJetty = box(6, 352, 100);
  const named = box(7, 352, 120, { name: 'Historic tide gauge' });
  const seam = box(8, 508, 120);
  const onDryLand = box(9, 184, 60);
  tile.buildings.push(orphan, kiosk, mole, shelter, bridge, narrowJetty, named, seam, onDryLand);
  tile.areas.push({ cls: AREA.PIER, id: 12, rings: [rect(350, 58, 12, 12)], z: 0.80 });
  tile.roads.push(
    { id: 21, cls: ROAD.SERVICE, flags: RF.BRIDGE, width: 10, pts: Float32Array.of(350, 83.5, 365, 83.5),
      z: Float32Array.of(1.2, 1.2), layer: 0, surface: SURF.CONCRETE },
    { id: 22, cls: ROAD.FOOTWAY, flags: 0, width: 1.8, pts: Float32Array.of(350, 103.5, 365, 103.5),
      z: Float32Array.of(.5, .5), layer: 0, surface: SURF.WOOD },
  );
  for (let row = 15; row < 17; row++) tile.landcover.cls.fill(LC.BUILTUP, row * 128 + 46, row * 128 + 48);
  const plan = marineBuildingSupports(tile);
  assert.deepEqual([...plan].map(([b, p]) => [b.id, p.kind]), [
    [1, 'drop'], [2, 'pontoon'], [3, 'mole'], [4, 'deck'], [5, 'deck'],
  ]);
  const real = groups(buildBuildings, tile);
  assert.ok(!real.has(orphan.id));
  assert.ok(Math.max(...[...real.get(kiosk.id).values()].flatMap(elevations)) <= 3);
  assert.ok(real.get(kiosk.id).get('bld.facade').attrs.aAppearance.length > 0);
  assert.ok(Math.min(...elevations(real.get(mole.id).get('bld.roof.flat'))) < 0);
  const roofs = real.get(shelter.id);
  const rim = elevations(roofs.get('bld.facade'));
  assert.ok(Math.max(...rim) - Math.min(...rim) < .23);
  const supports = elevations(roofs.get('bld.roof.flat'));
  assert.ok(Math.abs(Math.min(...supports) - .835) < 1e-5);
  assert.ok(Math.abs(Math.min(...elevations(real.get(bridge.id).get('bld.facade'))) - 1.25) < 1e-5);
});

test('A pier courtyard and a path outside the footprint leave the water building unsupported', () => {
  const tile = basin();
  const orphan = box(1, 352, 20);
  tile.buildings.push(orphan);
  tile.areas.push({ cls: AREA.PIER, id: 12, rings: [rect(340, 10, 30, 30), rect(350, 18, 11, 11)], z: 1.10 });
  tile.roads.push({ id: 22, cls: ROAD.FOOTWAY, width: 2, pts: Float32Array.of(352, 29, 359, 29),
    z: Float32Array.of(.5, .5), layer: 0, surface: SURF.WOOD });
  assert.equal(marineBuildingSupports(tile).get(orphan).kind, 'drop');
  tile.areas = [];
  assert.equal(marineBuildingSupports(tile), undefined);
  tile.level = 1;
  assert.equal(marineBuildingSupports(tile), undefined);
});

test('The two decoded Cascais boxes make solid contact with a landward foundation', t => {
  const cascais = [[-219, -211, 155209378], [-218, -210, 556173648]];
  for (const [x, y, id] of cascais) {
    const tile = readTile(v10, 0, 0, x, y);
    if (!tile) return t.skip('Local v10 Cascais tiles are unavailable');
    const b = tile.buildings.find(b => b.id === id);
    assert.ok(b);
    const { kind, z } = marineBuildingSupports(tile).get(b);
    assert.equal(kind, 'mole');
    const converted = groups(buildBuildings, tile).get(id);
    const wall = converted.get('bld.facade') ?? converted.get('bld.glass');
    assert.ok(Math.abs(Math.min(...elevations(wall)) - z) < 1e-5);
    const foundation = elevations(converted.get('bld.roof.flat'));
    assert.ok(foundation.some(y => y < 0) && foundation.some(y => Math.abs(y - z) < 1e-5));
  }
});

test('Cascais marina centre, Ribeira das Naus and Santo Amaro dock meshes retain their baseline geometry', async t => {
  const centre = readTile(v10, 0, 0, -219, -211);
  const naus = readTile(v10, 0, 0, -172, -208);
  const santoAmaro = readTile(v10, 0, 0, -178, -209);
  if (!centre || !naus || !santoAmaro) return t.skip('Local v10 Lisbon and Cascais tiles are unavailable');
  const reference = await referenceBuildings();
  const before = groups(reference, centre), after = groups(buildBuildings, centre);
  for (const id of [556173671, 556173672, 556173675]) {
    assert.ok(before.has(id));
    assert.deepEqual(after.get(id), before.get(id));
  }
  // W332 changes only the mapped chimney at Ribeira das Naus. Compare
  // every other building against the original dock buffers.
  const chimney = 678712136;
  const oldGroups = groups(reference, naus), newGroups = groups(buildBuildings, naus);
  assert.deepEqual([...newGroups.get(chimney).keys()], ['bld.roof.flat']);
  assert.ok(oldGroups.delete(chimney));
  newGroups.delete(chimney);
  // W340 adds a separate stream on modern blocks inland. Retain the
  // original per-building comparison for every wall, roof and foundation.
  const fittings = [...newGroups].filter(([, parts]) => parts.has('bld.detail'));
  assert.equal(fittings.length, 19);
  for (const [id, parts] of fittings) {
    const b = naus.buildings.find(b => b.id === id);
    assert.equal(b.style, STYLE.LISBOA_MODERN);
    assert.equal(b.archetype, ARCH.MODERN_APARTMENT);
    assert.ok(oldGroups.has(id));
    parts.delete('bld.detail');
  }
  assert.deepEqual(newGroups, oldGroups);
  for (const tile of [santoAmaro]) {
    const expected = reference(tile, opts);
    assert.ok(expected.length);
    assert.deepEqual(buildBuildings(tile, opts), expected);
  }
});
