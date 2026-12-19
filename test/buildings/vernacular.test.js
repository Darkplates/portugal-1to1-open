import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { classifyBuilding, hash32 } from '../../shared/archetypes.js';
import { ARCH, BF, LC, MAT, ROAD, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { regionalChurchProfile, STYLE_VARIANTS } from '../../shared/style-data.js';
import { decodeTile, emptyTile, encodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { createCatalogue, REGIONAL_CATALOGUE } from '../../client/buildings/catalogue.js';
import { profileRows, ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { pitchedRoof, tesouraRoof } from '../../client/buildings/roofs.js';
import { cleanRing, signedArea, turn } from '../../client/buildings/polygon.js';
import { exteriorRunClear, hearthWall, stoneStairSite, wallPoint } from '../../client/buildings/vernacular-details.js';
import { building } from './fixture.js';

function rectangle(x, y, w, d) {
  return [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
}

function feature(lon, lat, w, d, tags, context = {}) {
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  return classifyBuilding({ id: 577, tags, rings: [rectangle(e - w / 2, n - d / 2, w, d)] },
    { zone, lon, lat, density: 5, landcover: LC.FARMLAND, ...context });
}

function tileAt(lon, lat, house) {
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  const tile = emptyTile(zone, 0, ...tileOf(0, e, n));
  const ring = Float32Array.from(rectangle(e - tile.originX - 6, n - tile.originY - 5, 12, 10).flat());
  tile.landcover.cls.fill(LC.GRASS);
  tile.buildings = [building({ ring, roofDirection: -1, ...house })];
  return tile;
}

test('regional worship profiles limewash untagged facades and preserve named materials and northern granite', () => {
  for (const [style, lon, lat] of [
    [STYLE.AZORES, -25.523, 37.821], [STYLE.MADEIRA, -16.9, 32.65],
    [STYLE.ALENTEJO_WHITE, -7.38, 38.443], [STYLE.ALGARVE, -8.175, 37.236],
    [STYLE.TRAS_OS_MONTES, -7.79, 41.825], [STYLE.MINHO_GRANITE, -8.58, 41.77],
  ]) {
    for (const [ archetype, tag ] of [[ARCH.CHURCH, 'church'], [ARCH.CHAPEL, 'chapel']]) {
      const generated = feature(lon, lat, 13, 9, { building: tag });
      assert.equal(generated.style, style);
      const profile = regionalChurchProfile(archetype, style);
      if (profile) assert.equal(generated.material, MAT.PLASTER);
      const tile = tileAt(lon, lat, { style, archetype, material: MAT.AUTO });
      const face = buildBuildings(tile, { detail: 1, infillPlan: [] })[0];
      assert.equal(face.attrs.aFinish.array[0] & 15, profile ? MAT.PLASTER : MAT.GRANITE);
      if (profile) {
        assert.equal(face.attrs.aAppearance.array[0], profileRows.get(profile));
        assert.ok(face.attrs.aColor.array[0] > 170);
        assert.ok(buildBuildings(tile, { detail: 0, infillPlan: [] })[0].colors[0] > 165);
        assert.ok(profile.decoration.includes(style === STYLE.AZORES || style === STYLE.MADEIRA ? 'basalt-quoins' : 'painted-barra'));
      }
      tile.buildings[0].material = MAT.BRICK;
      assert.equal(buildBuildings(tile, { infillPlan: [] })[0].attrs.aFinish.array[0] & 15, MAT.BRICK);
    }
  }
});

test('six vernacular profiles require the corresponding location, use and scale', () => {
  const cases = [
    ['alentejo-monte', -7.38, 38.432, 12, 8, { building: 'farm' }],
    ['sao-miguel-chimney', -25.51, 37.813, 12, 8, { building: 'house' }],
    ['terceira-imperio', -27.065, 38.733, 5, 6, { building: 'chapel', name: 'Império do Espírito Santo' }],
    ['minho-solar', -8.58, 41.77, 16, 11, { building: 'house', historic: 'manor', name: 'Solar de Crasto' }],
    ['funchal-quinta', -16.925, 32.645, 17, 12, { building: 'house', name: 'Quinta das Fontes' }],
    ['santana-thatch', -16.88, 32.804, 5.3, 6.6, { building: 'house', 'roof:material': 'thatch' }],
  ];
  for (const [variant, lon, lat, w, d, tags] of cases) {
    const actual = feature(lon, lat, w, d, tags);
    assert.equal(actual.appearanceVariant, variant);
    const tile = tileAt(lon, lat, actual);
    const decoded = decodeTile(encodeTile(tile));
    assert.equal(decoded.buildings[0].appearanceVariant, variant);
    const wall = buildBuildings(decoded, { infillPlan: [] })[0];
    assert.equal(wall.attrs.aAppearance.array[0], profileRows.get(STYLE_VARIANTS[variant]));
    assert.notEqual(feature(lon, lat, w, d, tags, { landmark: 'reserved' }).appearanceVariant, variant);
  }
  assert.equal(feature(-7.38, 38.432, 12, 8, { building: 'farm' }, { landcover: LC.RESIDENTIAL }).appearanceVariant, undefined);
  assert.equal(feature(-25.51, 37.813, 12, 8, { building: 'house' }, { density: 30 }).appearanceVariant, undefined);
  assert.equal(feature(-25.15, 36.97, 12, 8, { building: 'house' }).appearanceVariant, undefined);
  assert.equal(feature(-28.63, 38.53, 5, 6, { building: 'chapel', name: 'Império do Espírito Santo' }).appearanceVariant, undefined);
  assert.equal(feature(-27.065, 38.733, 15, 10, { building: 'church', name: 'Império do Espírito Santo' }).appearanceVariant, undefined);
  assert.equal(feature(-16.88, 32.804, 5.3, 6.6, { building: 'house' }).appearanceVariant, undefined);
  assert.equal(feature(-16.88, 32.804, 5.3, 6.6, { building: 'house', name: 'Casa Típica de Santana' })
    .appearanceVariant, 'santana-thatch');
  assert.equal(feature(-16.88, 32.804, 5.3, 6.6, { building: 'house', 'roof:material': 'thatch' }).roofShape, ROOF.GABLED);
  assert.deepEqual(createCatalogue(42, { regional: true }).slice(-6).map(row => row.appearanceVariant),
    REGIONAL_CATALOGUE.map(([variant]) => variant));
});

test('tesoura covers the whole measured roof with separate hips at L0 and L1', () => {
  const ring = rectangle(0, 0, 17, 8);
  const roof = tesouraRoof(ring, -1, 4, 2.8, false);
  assert.equal(roof.rooms, 3);
  assert.ok(Math.abs(roof.heightAt([17 / 3, 4]) - 4) < 1e-6);
  assert.ok(roof.heightAt([17 / 6, 4]) > 6.7);
  assert.ok(Math.abs(roof.faces.reduce((sum, face) => sum + signedArea(face), 0) - 17 * 8) < 1e-6);
  assert.equal(tesouraRoof(ring, -1, 4, 2.8, true), null);
  assert.equal(tesouraRoof([[0, 0], [17, 0], [17, 8], [5, 8], [5, 6], [0, 6]], -1, 4, 2.8, false), null);
  const tags = { building: 'house', 'building:levels': 2 };
  assert.equal(feature(-7.6505, 37.1265, 17, 8, tags).roofShape, ROOF.HIPPED);
  assert.equal(feature(-7.6505, 37.1265, 17, 8, { ...tags, 'roof:shape': 'flat' }).roofShape, ROOF.FLAT);
  const tile = tileAt(-7.6505, 37.1265, { style: STYLE.ALGARVE, archetype: ARCH.TERRACED_HOUSE, levels: 2,
    roofShape: ROOF.HIPPED, flags: BF.HEIGHT_ESTIMATED });
  const roofAt = (current, detail) => buildBuildings(current, { detail, infillPlan: [] })
    .find(mesh => mesh.key.startsWith('bld.roof.tile'));
  const roofL0 = roofAt(tile, 1);
  const roofL1 = roofAt(tile, 0);
  const ordinary = pitchedRoof(cleanRing(tile.buildings[0].ring), ROOF.HIPPED, -1, 30, 3, false);
  assert.ok(roofL1.indices.length / 3 > ordinary.faces.reduce((sum, face) => sum + face.length - 2, 0));
  assert.ok(roofL0.attrs.aRoofDetail.array.includes(ROOF_SURFACE.canal));
});

test('Barroso and Terra Fria supply slate even without the old village masks', () => {
  const sharedSeed = 17;
  for (const [lon, lat] of [[-7.79, 41.825], [-6.75, 41.833], [-8.611, 41.145]]) {
    const tile = tileAt(lon, lat, { style: STYLE.TRAS_OS_MONTES, archetype: ARCH.RURAL_HOUSE,
      roofShape: ROOF.GABLED, levels: 1, flags: BF.HEIGHT_ESTIMATED, seed: sharedSeed });
    const hasSlate = () => buildBuildings(tile, { detail: 1, infillPlan: [] })
      .find(mesh => mesh.key === 'bld.roof.tile').attrs.aRoofDetail.array.includes(ROOF_SURFACE.slate);
    const share = Array.from({ length: 64 }, (_, seed) => {
      tile.buildings[0].seed = seed;
      return hasSlate();
    }).filter(Boolean).length;
    if (lon === -8.611) assert.equal(share, 0);
    else assert.ok(share >= 8 && share <= 42, String(share));
    tile.buildings[0].roofColor = 0xc13e28;
    assert.equal(hasSlate(), false);
  }
});

test('pierced caps have through apertures and the hearth sits astride an eave wall', () => {
  const seed = Array.from({ length: 64 }, (_, i) => i).find(i => hash32(i, 0x6368696d) / 4294967296 < .42);
  const house = { ring: Float32Array.from(rectangle(20, 20, 16, 10).flat()), height: 7, roofHeight: 1.8,
    roofShape: ROOF.GABLED, archetype: ARCH.RURAL_HOUSE, groundZ: 0, baseZ: 0, flags: 0, levels: 2, seed };
  for (const style of [STYLE.ALGARVE, STYLE.ALENTEJO_WHITE]) {
    const tile = emptyTile(0, 0, 0, 0);
    tile.buildings = [building({ ...house, style })];
    const result = buildBuildings(tile, { infillPlan: [] });
    const mesh = result.find(group => group.key === 'bld.roof.tile');
    const overlay = mesh.attrs.aRoofDetail.array;
    const xyz = [];
    for (let i = 0; i < overlay.length; i++) {
      if (overlay[i] === ROOF_SURFACE.stack) xyz.push(Array.from(mesh.positions.subarray(i * 3, i * 3 + 3)));
    }
    const top = Math.max(...xyz.map(p => p[1]));
    if (style === STYLE.ALGARVE) {
      assert.ok(top - house.height >= 1.5 && top - house.height <= 2);
      const frontAt = (x, h) => {
        for (let i = 0; i < mesh.indices.length; i += 3) {
          const vertices = Array.from(mesh.indices.subarray(i, i + 3), index =>
            Array.from(mesh.positions.subarray(index * 3, index * 3 + 3)));
          if (!vertices.every(p => Math.abs(p[2] + 24.8) < .001)) continue;
          const signs = vertices.map((p, index) => turn(p, vertices[(index + 1) % 3], [x, h]));
          if (signs.every(sign => sign >= 0) || signs.every(sign => sign <= 0)) return true;
        }
        return false;
      };
      assert.equal(frontAt(28.07, top - .375), false);
      assert.equal(frontAt(28, top - .375), true);
      assert.equal(frontAt(28.185, top - .375), true);
    } else {
      assert.ok(xyz.some(p => -p[2] < 20) || xyz.some(p => -p[2] > 30));
      assert.ok(xyz.every(p => Math.min(Math.abs(-p[2] - 20), Math.abs(-p[2] - 30)) < 1.0));
    }
    tile.buildings[0].minHeight = 1;
    assert.ok(!buildBuildings(tile, { infillPlan: [] }).find(b => b.key === 'bld.roof.tile')
      .attrs.aRoofDetail.array.includes(ROOF_SURFACE.stack));
  }
});

test('exterior runs clear adjacent obstacles and a house without settlement evidence receives no stair', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  const ring = rectangle(10, 10, 13, 8);
  const seed = Array.from({ length: 64 }, (_, i) => i).find(i => hash32(i, 0x65737461) % 100 < 10);
  const house = building({ ring: Float32Array.from(ring.flat()), flags: 0, groundZ: 0, baseZ: 0, height: 7.5,
    roofHeight: 1.5, roofShape: ROOF.GABLED, levels: 2, style: STYLE.TRAS_OS_MONTES, archetype: ARCH.RURAL_HOUSE, seed });
  tile.buildings = [house];
  const ground = { ground: 0, eave: 6 };
  const environment = { tile, context: { street: () => ({ partyRanges: () => [] }) }, sampleSynthetic: () => 0 };
  const stair = stoneStairSite(ring, house, { ground: 2.9 }, ground, environment);
  assert.ok(stair.steps * .233 + stair.landing <= stair.edge.len);
  assert.equal(exteriorRunClear(stair.edge, 0, 7, 1.1, house, 0, tile, [],
    { partyRanges: () => [[1, 5]] }), false);
  tile.roads = [{ cls: ROAD.RESIDENTIAL, width: 4, pts: Float32Array.of(10, 8, 24, 8) }];
  assert.equal(exteriorRunClear(stair.edge, 0, 7, 1.1, house, 0, tile, [], environment.context.street()), false);
  tile.roads = [];
  const stairs = [];
  buildBuildings(tile, { infillPlan: [], onExteriorStair: (b, site) => stairs.push({ b, site }) });
  assert.deepEqual(stairs,[]);
});

test('the Olhão lookout sits on its azoteia and the São Miguel hearth wing stays clear of a road', () => {
  const miranteSeed = Array.from({ length: 64 }, (_, seed) => seed)
    .find(seed => hash32(seed, 0x6d697261) % 100 < 13);
  const olhao = tileAt(-7.8425, 37.0265, {
    archetype: ARCH.TERRACED_HOUSE, style: STYLE.ALGARVE, appearanceVariant: 'olhao-terrace',
    roofShape: ROOF.FLAT, roofHeight: 0, levels: 2, seed: miranteSeed,
  });
  const top = mesh => Math.max(...mesh.positions.filter((_, i) => i % 3 === 1));
  const roof = tile => buildBuildings(tile, { infillPlan: [] }).find(mesh => mesh.key === 'bld.roof.flat');
  const withLookout = roof(olhao);
  olhao.buildings[0].seed = Array.from({ length: 64 }, (_, seed) => seed)
    .find(seed => hash32(seed, 0x6d697261) % 100 >= 13);
  assert.ok(top(withLookout) - top(roof(olhao)) > .6);

  const hearthSeed = Array.from({ length: 64 }, (_, seed) => seed)
    .find(seed => hash32(seed, 0x6368696d) / 4294967296 < .84);
  const tile = emptyTile(ZONE.AZORES_E, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  const ring = rectangle(20, 20, 16, 10);
  tile.buildings = [building({ ring: Float32Array.from(ring.flat()),
    archetype: ARCH.RURAL_HOUSE, style: STYLE.AZORES, appearanceVariant: 'sao-miguel-chimney',
    roofShape: ROOF.GABLED, roofHeight: 1.8, height: 7, levels: 1, groundZ: 0, baseZ: 0, seed: hearthSeed })];
  const wallProjection = () => {
    const mesh = buildBuildings(tile, { infillPlan: [] }).find(group => group.key === 'bld.roof.tile');
    let reach = 0;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      if (mesh.positions[i + 1] < 2) reach = Math.max(reach,
        20 + mesh.positions[i + 2], -mesh.positions[i + 2] - 30);
    }
    return reach;
  };
  assert.ok(wallProjection() > .33);
  const { edge } = hearthWall(ring, [], pitchedRoof(ring, ROOF.GABLED, -1, 5.2, 1.8, false), 5.2, 1.55, .82);
  const lanes = [wallPoint(edge, 0, 2), wallPoint(edge, edge.len, 2)];
  tile.roads = [{ cls: ROAD.RESIDENTIAL, width: 4, pts: Float32Array.from(lanes.flatMap(([x, y]) => [x, y])) }];
  assert.equal(wallProjection(), 0);
});

test('the v10 unclaimed, source-tagged Santana footprint renders a low thatched eave', {
  skip: !existsSync(new URL('../../data/tiles-v10/manifest.json', import.meta.url)),
}, () => {
  const [x, y] = tileOf(0, ...project(ZONE.MADEIRA, -16.87937528, 32.80248629));
  const tile = decodeTile(gunzipSync(readFileSync(new URL(`../../data/tiles-v10/1/0/${x}/${y}.bin.gz`, import.meta.url))));
  const house = tile.buildings.find(b => b.id === 697199911);
  assert.ok(house);
  const output = buildBuildings({ ...tile, buildings: [house] }, { infillPlan: [] });
  const roof = output.find(mesh => mesh.key === 'bld.roof.tile');
  assert.ok(roof.attrs.aRoofDetail.array.includes(ROOF_SURFACE.thatch));
  const zs = Array.from(roof.positions).filter((_, i) => i % 3 === 1);
  assert.ok(Math.abs(Math.max(...zs) - house.groundZ - house.height) < .02);
  assert.ok(Math.min(...zs) - house.groundZ < .45);
});
