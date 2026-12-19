import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { PROFILES, vernacularIslandProfile } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { settlementAnchors } from '../../client/buildings/settlement-anchors.js';
import { buildingCentre } from '../../client/buildings/settlement-heights.js';
import { auxiliaryFootprintArea, auxiliaryHeightLimit,
  renderSettlementBuildings } from '../../client/buildings/settlement-vernacular.js';
import { classifyBuilding } from '../../shared/archetypes.js';
import { ARCH, BF, MAT, PLACE, PT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile, emptyTile, encodeTile } from '../../shared/tilecodec.js';
import { building } from './fixture.js';
import { readUrbanTile, urbanAuditWindow } from './urban-audit.mjs';

const root = 'data/tiles-v8';
const rect = (x, y, w, d) => Float32Array.of(x, y, x + w, y, x + w, y + d, x, y + d);
const estimated = { archetype: ARCH.MODERN_APARTMENT, height: 15, levels: 5, flags: BF.HEIGHT_ESTIMATED };
const high = { detail: 1, quality: 'high', infillPlan: [] };

function drawnBuildings(tile, opts = high) {
  const spans = new Map();
  const meshes = buildBuildings(tile, { ...opts, onGeometry(b, key, start, end) {
    if (!spans.has(b.id)) spans.set(b.id, []);
    spans.get(b.id).push({ key, start, end });
  } });
  return id => (spans.get(id) ?? []).map(({ key, start, end }) => {
    const mesh = meshes.find(entry => entry.key === key);
    return { mesh, vertices: mesh.indices.subarray(start, end) };
  });
}

test('rendered island profiles use existing basalt and shutter rows at high detail', () => {
  for (const [zone, style] of [[ZONE.MADEIRA, STYLE.MADEIRA], [ZONE.AZORES_C, STYLE.AZORES]]) {
    const tile = emptyTile(zone, 0, 100, 100);
    tile.points.push({ kind: PT.PLACE_LABEL, attr: PLACE.VILLAGE, x: 150, y: 120 });
    const source = building({ ...estimated, style, ring: rect(140, 115, 18, 12), roofShape: ROOF.GABLED,
      roofColor: 0x9b4422, facadeColor: 0xffcc88, material: MAT.PLASTER });
    tile.buildings.push(source);
    const [resolved] = renderSettlementBuildings(tile);
    assert.equal(resolved.levels, 2);
    assert.equal(resolved.height, 7.8);
    assert.equal(resolved.roofHeight, source.roofHeight);
    assert.equal(resolved.roofShape, source.roofShape);
    assert.equal(resolved.roofColor, source.roofColor);
    assert.equal(resolved.facadeColor, source.facadeColor);
    assert.equal(resolved.archetype, source.archetype);
    assert.strictEqual(resolved.ring, source.ring);
    assert.equal(source.levels, 5);
    const profile = vernacularIslandProfile(style);
    assert.ok(profile.decoration.includes('basalt-quoins') && profile.decoration.includes('basalt-surround'));
    assert.ok(profile.decoration.includes('island-town-cantaria'));
    if (style === STYLE.MADEIRA) assert.equal(profile.shutters.type, 'painted-louver');
    const facade = drawnBuildings(tile)(source.id).find(({ mesh }) => mesh.key === 'bld.facade');
    assert.ok(facade?.vertices.length);
    for (const i of facade.vertices) {
      assert.equal(facade.mesh.attrs.aArch.array[i], ARCH.HISTORIC_TOWNHOUSE);
      assert.strictEqual(PROFILES[facade.mesh.attrs.aAppearance.array[4 * i]], profile);
    }
  }
});

test('round-tripped mapped apartments and mapped four-storey buildings keep their archetype and height', () => {
  const tile = emptyTile(ZONE.AZORES_W, 0, 100, 100);
  tile.points.push({ id: 100, kind: PT.PLACE_LABEL, attr: PLACE.VILLAGE, x: 150, y: 120, z: 20, dir: -1, name: 'Village' });
  const tags = [{ building: 'apartments', 'building:levels': '2' }, { building: 'yes', 'building:levels': '4' },
    { building: 'industrial', height: '14' }];
  for (const [i, t] of tags.entries()) {
    const id = i + 1;
    const ring = rect(110 + 35 * i, 115, 24, 19);
    const pairs = Array.from({ length: ring.length / 2 }, (_, j) => [ring[j * 2], ring[j * 2 + 1]]);
    const attrs = classifyBuilding({ id, tags: t, rings: [pairs] }, { zone: tile.zone, lat: 39.45, lon: -31.12 });
    tile.buildings.push(building({ id, ring, ...attrs }));
  }
  const decoded = decodeTile(encodeTile(tile));
  assert.deepEqual(decoded.buildings.map(b => b.archetype), [ARCH.MODERN_APARTMENT, ARCH.MODERN_APARTMENT, ARCH.INDUSTRIAL_SHED]);
  assert.deepEqual(decoded.buildings.slice(0, 2).map(b => b.levels), [2, 4]);
  assert.ok(decoded.buildings.every(b => !(b.flags & BF.HEIGHT_ESTIMATED)));
  assert.strictEqual(renderSettlementBuildings(decoded), decoded.buildings);
  const drawn = drawnBuildings(decoded);
  for (const id of [1, 2]) {
    const { mesh, vertices } = drawn(id).find(({ mesh }) => mesh.key === 'bld.facade');
    assert.ok(vertices.length > 0 && vertices.every(i => mesh.attrs.aArch.array[i] === ARCH.MODERN_APARTMENT));
  }
});

test('estimated mainland village auxiliaries stay under the net footprint bound, including the roof', () => {
  const tile = emptyTile(ZONE.MAINLAND, 0, 1, 1);
  tile.points.push({ kind: PT.PLACE_LABEL, attr: PLACE.VILLAGE, x: 120, y: 110 });
  const shed = { style: STYLE.MINHO_GRANITE, height: 7.8, roofHeight: 1.8, levels: 1,
    roofShape: ROOF.GABLED, flags: BF.HEIGHT_ESTIMATED };
  tile.buildings.push(
    building({ ...shed, id: 1, archetype: ARCH.INDUSTRIAL_SHED, ring: rect(100, 100, 6, 5) }),
    building({ ...shed, id: 2, archetype: ARCH.GARAGE_SHED, ring: rect(120, 100, 10, 5), holes: [rect(122, 101, 6, 3)] }),
    building({ ...shed, id: 3, archetype: ARCH.INDUSTRIAL_SHED, ring: rect(140, 100, 5, 6), flags: 0 }),
    building({ ...shed, id: 4, archetype: ARCH.INDUSTRIAL_SHED, ring: rect(185, 90, 20, 32) }),
    building({ ...estimated, id: 5, style: STYLE.MINHO_GRANITE, ring: rect(150, 100, 15, 10) }),
  );
  const render = renderSettlementBuildings(tile);
  const drawn = drawnBuildings(tile);
  for (const [i, area] of [[0, 30], [1, 32]]) {
    const b = render[i];
    assert.equal(auxiliaryFootprintArea(b), area);
    assert.equal(b.height, auxiliaryHeightLimit(area));
    assert.ok(b.height < 4 && b.roofHeight < tile.buildings[i].roofHeight);
    assert.strictEqual(b.ring, tile.buildings[i].ring);
    const parts = drawn(b.id);
    let top = -Infinity;
    for (const { mesh, vertices } of parts) {
      for (const v of vertices) top = Math.max(top, mesh.positions[v * 3 + 1]);
    }
    assert.ok(Math.abs(top - b.groundZ - b.height) < .001, `top of auxiliary ${b.id}: ${top}`);
  }
  assert.strictEqual(render[2], tile.buildings[2]);
  assert.strictEqual(render[3], tile.buildings[3]);
  assert.equal(render[4].facadeArchetype, ARCH.TERRACED_HOUSE);
  tile.points[0].attr = PLACE.CITY;
  assert.strictEqual(renderSettlementBuildings(tile), tile.buildings);
});

test('a city anchor protects appearances and auxiliary heights without a local city label', () => {
  const [e, n] = settlementAnchors[ZONE.MAINLAND][0];
  const tile = emptyTile(ZONE.MAINLAND, 0, ...tileOf(0, e, n));
  const x = e - tile.originX, y = n - tile.originY;
  tile.points.push({ kind: PT.PLACE_LABEL, attr: PLACE.VILLAGE, x, y });
  tile.buildings.push(
    building({ ...estimated, id: 1, style: STYLE.ALGARVE, ring: rect(x - 6, y - 6, 12, 12), levels: 2 }),
    building({ id: 2, style: STYLE.ALGARVE, archetype: ARCH.GARAGE_SHED, ring: rect(x + 8, y, 4, 5),
      height: 7, levels: 1, flags: BF.HEIGHT_ESTIMATED }),
  );
  assert.strictEqual(renderSettlementBuildings(tile), tile.buildings);
});

test('the Flores core emits vernacular meshes and retains the mapped two-storey apartments', {
  skip: !existsSync(`${root}/2/0/3/-21.bin.gz`) && 'v8 Flores tile unavailable',
}, () => {
  const owner = readUrbanTile(root, ZONE.AZORES_W, 3, -21);
  const centre = owner.points.find(p => p.kind === PT.PLACE_LABEL && p.name === 'Santa Cruz das Flores');
  const e = owner.originX + centre.x, n = owner.originY + centre.y;
  for (const version of [5, 6, 7, 8]) {
    const tiles = urbanAuditWindow(`data/tiles-v${version}`, { z: ZONE.AZORES_W, x: e, y: n }).tiles;
    if (!tiles.length) continue;
    let tested = 0;
    for (const tile of tiles) {
      const render = renderSettlementBuildings(tile);
      const drawn = drawnBuildings(tile);
      for (const [i, b] of tile.buildings.entries()) {
        const [x, y] = buildingCentre(b);
        if (Math.hypot(tile.originX + x - e, tile.originY + y - n) > 300) continue;
        // The two mapped towers had been classified as tiny sheds.
        if (b.id === 173757374 || b.id === 173757375) {
          assert.equal(render[i].archetype, ARCH.TOWER);
          assert.equal(render[i].height, 15);
          continue;
        }
        if ([ARCH.INDUSTRIAL_SHED, ARCH.GARAGE_SHED].includes(b.archetype) && b.flags & BF.HEIGHT_ESTIMATED) {
          const area = auxiliaryFootprintArea(b);
          if (area > 0 && area < 40) assert.ok(render[i].height <= auxiliaryHeightLimit(area));
        }
        if (b.archetype !== ARCH.MODERN_APARTMENT || !(b.flags & BF.HEIGHT_ESTIMATED)) continue;
        assert.equal(render[i].facadeArchetype, ARCH.HISTORIC_TOWNHOUSE);
        const facade = drawn(b.id).find(({ mesh }) => mesh.key === 'bld.facade');
        assert.ok(facade?.vertices.length);
        assert.ok(facade.vertices.every(j => facade.mesh.attrs.aArch.array[j] === ARCH.HISTORIC_TOWNHOUSE));
        tested++;
      }
    }
    assert.ok(tested > 20, `v${version} Flores core covers ${tested} apartments`);
  }
  const [shed, apartment] = [1574472425, 680774770].map(id => owner.buildings.find(b => b.id === id));
  const render = renderSettlementBuildings(owner);
  assert.ok(shed.height > 7 && render[owner.buildings.indexOf(shed)].height < 4);
  assert.equal(apartment.levels, 2);
  assert.strictEqual(render[owner.buildings.indexOf(apartment)], apartment);
});
