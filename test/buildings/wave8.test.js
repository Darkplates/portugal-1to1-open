import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { decodeTile, emptyTile, encodeTile } from '../../shared/tilecodec.js';
import { styleAt } from '../../shared/regions.js';
import { PROFILES, ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { fineRepeat, periodicLine } from '../../client/buildings/pattern-filter.js';
import { building, denseTile, sizes } from './fixture.js';

function facade(tile, overrides) {
  const mesh = buildBuildings({ ...tile, buildings: [building(overrides)] }).find(batch => batch.key === 'bld.facade');
  const appearance = mesh.attrs.aAppearance.array;
  return { material: mesh.attrs.aFinish.array[0], profile: PROFILES[appearance[0]], motif: appearance[2] };
}

function anchored(zone, lon, lat) {
  const [e, n] = project(zone, lon, lat);
  return { zone, originX: e - 8, originY: n - 5, style: styleAt(zone, e, n) };
}

test('grille, slat and mullion masks retain their mean and converge before two pixels per period', () => {
  const count = 4096;
  const footprints = [.05, .125, .18, .24, .25, .5, 1, 2];
  for (const halfWidth of [.02, .077, .078, .215]) {
    for (const px of footprints) {
      const covered = Array.from({ length: count }, (_, i) => fineRepeat(4096 + i / count, halfWidth, px));
      const average = covered.reduce((sum, value) => sum + value, 0) / count;
      assert.ok(Math.abs(average - halfWidth * 2) < 1e-6);
      assert.ok(covered.every(value => value >= 0 && value <= 1));
      if (px >= .25) assert.ok(covered.every(value => value === halfWidth * 2));
    }
    assert.ok(fineRepeat(0, halfWidth, .005) > .999);
    assert.equal(fineRepeat(-.5, halfWidth, .005), 0);
  }
  // Compare the phase-shift energy of a grille moving by a quarter pixel.
  const motion = filter => {
    const footprint = .18, step = footprint / 4;
    return Array.from({ length: count }, (_, i) => {
      const phase = i / count;
      return (filter(phase + step, .077, footprint) - filter(phase, .077, footprint)) ** 2;
    }).reduce((sum, value) => sum + value, 0) / count;
  };
  assert.ok(motion(fineRepeat) < .6 * motion((phase, half, px) => periodicLine(phase, half, px, true, .25)));
});

test('the rendering profiles retain distinct regional archetypes and materials', () => {
  const rows = [
    [ZONE.MAINLAND, -8.29278, 41.44395, STYLE.MINHO_GRANITE, ARCH.RURAL_HOUSE, MAT.GRANITE, 'Minho granite house'],
    [ZONE.MAINLAND, -8.6125, 41.1405, STYLE.PORTO_HISTORIC, ARCH.HISTORIC_TOWNHOUSE, MAT.PLASTER, 'Porto tiled townhouse'],
    [ZONE.MAINLAND, -6.61651, 41.94040, STYLE.TRAS_OS_MONTES, ARCH.TERRACED_HOUSE, MAT.SCHIST, 'Montesinho schist house'],
    [ZONE.MAINLAND, -7.82490, 40.22942, STYLE.BEIRA_SCHIST, ARCH.RURAL_HOUSE, MAT.SCHIST, 'Beira schist village house'],
    [ZONE.MAINLAND, -7.11484, 40.03778, STYLE.BEIRA_GRANITE, ARCH.RURAL_HOUSE, MAT.GRANITE, 'Beira historic granite village house'],
    [ZONE.MAINLAND, -8.74964, 40.61498, STYLE.AVEIRO_NOUVEAU, ARCH.DETACHED_HOUSE, MAT.WOOD, 'Costa Nova palheiro'],
    [ZONE.MAINLAND, -9.13753, 38.71028, STYLE.LISBOA_BAIXA_CHIADO, ARCH.POMBALINE_BLOCK, MAT.PLASTER, 'Pombaline Baixa street block'],
    [ZONE.MAINLAND, -9.12923, 38.71106, STYLE.LISBOA_ALFAMA_MOURARIA, ARCH.HISTORIC_TOWNHOUSE, MAT.PLASTER, 'Alfama and Mouraria hillside house'],
    [ZONE.MAINLAND, -7.90803, 38.57136, STYLE.EVORA_HISTORIC, ARCH.HISTORIC_TOWNHOUSE, MAT.PLASTER, 'Évora intramuros frontage'],
    [ZONE.MAINLAND, -7.38067, 38.44332, STYLE.ALENTEJO_WHITE, ARCH.RURAL_HOUSE, MAT.PLASTER, 'Monsaraz historic townhouse'],
    [ZONE.MAINLAND, -7.65032, 37.12531, STYLE.ALGARVE, ARCH.TERRACED_HOUSE, MAT.PLASTER, 'Algarve house with platibanda'],
    [ZONE.MADEIRA, -16.90254, 32.64808, STYLE.MADEIRA, ARCH.TERRACED_HOUSE, MAT.PLASTER, 'Funchal historic frontage'],
    [ZONE.AZORES_C, -27.21504, 38.65364, STYLE.AZORES, ARCH.TERRACED_HOUSE, MAT.PLASTER, 'Angra historic frontage'],
  ];
  for (const [zone, lon, lat, style, archetype, material, label] of rows) {
    const tile = anchored(zone, lon, lat);
    assert.equal(tile.style, style, label);
    const appearance = facade(tile, { style, archetype, ...(material === MAT.WOOD && { material }) });
    assert.equal(appearance.profile.label, label);
    assert.equal(appearance.material, material, label);
    if (style === STYLE.PORTO_HISTORIC) {
      const ceramic = facade(tile, { style, archetype, material: MAT.AZULEJO });
      assert.ok(ceramic.motif > 0);
      assert.match(appearance.profile.balcony.type, /iron/);
    }
    if (style === STYLE.MADEIRA || style === STYLE.AZORES) {
      assert.ok(appearance.profile.decoration.some(type => /basalt|dark-stone/.test(type)));
      assert.equal(appearance.profile.roof.options[0].covering, 'clay-canal');
    }
  }
  const town = anchored(ZONE.AZORES_C, -27.21504, 38.65364);
  const chapel = { style: STYLE.AZORES, archetype: ARCH.CHAPEL, appearanceVariant: 'terceira-imperio' };
  assert.equal(facade(town, chapel).profile.label, 'Terceira império');
  assert.deepEqual(buildBuildings({ ...town, buildings: [building({ ...chapel, flags: BF.LANDMARK })] }), []);
});

test('slate keeps its roof shape, explicit colour and compact far buffers', () => {
  const tile = anchored(ZONE.MAINLAND, -6.61651, 41.9404);
  const house = building({ style: tile.style, archetype: ARCH.TERRACED_HOUSE, roofShape: ROOF.GABLED, roofColor: 0xffffff });
  const roofs = opts => buildBuildings({ ...tile, buildings: [house] }, opts).find(mesh => mesh.key.startsWith('bld.roof.'));
  const slateSeed = Array.from({ length: 64 }, (_, seed) => seed).find(seed => {
    house.seed = seed;
    return roofs({ detail: 1 }).attrs.aRoofDetail.array.every(word => word === ROOF_SURFACE.slate);
  });
  assert.notEqual(slateSeed, undefined);
  house.seed = slateSeed;
  const near = roofs({ detail: 1 });
  const far = roofs({ detail: 0 });
  assert.deepEqual(near.positions, far.positions);
  assert.deepEqual(near.colors, far.colors);
  assert.ok(near.colors.every(value => value === 255));
  assert.equal(far.normals.constructor, Int8Array);
  assert.equal(far.attrs, undefined);
  for (const material of [MAT.GRANITE, MAT.PLASTER, MAT.BRICK]) {
    assert.equal(facade(tile, { ...house, material }).material, material);
  }
  assert.equal(facade(tile, { ...house, style: STYLE.TRAS_OS_MONTES, appearanceCode: 6 }).material, MAT.PLASTER);
});

test('regional chimneys use the roof batch and have bounded geometry at live detail', () => {
  const seed = Array.from({ length: 32 }, (_, i) => i).find(i => hash32(i, 0x6368696d) / 4294967296 < .42);
  for (const [style, roofShape, extra] of [
    [STYLE.ALGARVE, ROOF.FLAT, 60], [STYLE.ALGARVE, ROOF.HIPPED, 60],
    [STYLE.ALENTEJO_WHITE, ROOF.GABLED, 26], [STYLE.EVORA_HISTORIC, ROOF.GABLED, 36],
  ]) {
    const tile = emptyTile(0, 0, 0, 0);
    const house = building({ style, roofShape, roofHeight: roofShape === ROOF.FLAT ? 0 : 1.8,
      archetype: ARCH.TERRACED_HOUSE, groundZ: .75, baseZ: .25, height: 7, levels: 2, seed });
    tile.buildings = [house];
    const decoded = decodeTile(encodeTile(tile));
    const actual = buildBuildings(decoded, { detail: 1 });
    decoded.buildings[0].levels = 4;
    const control = buildBuildings(decoded, { detail: 1 });
    assert.deepEqual(actual.map(batch => batch.key), control.map(batch => batch.key));
    assert.equal(sizes(actual).triangles - sizes(control).triangles, extra);
    const roof = actual.find(batch => batch.key.startsWith('bld.roof'));
    const roofHeights = roof.positions.filter((_, i) => i % 3 === 1);
    assert.ok(Math.max(...roofHeights) > house.groundZ + house.height + .55);
    if (roofShape === ROOF.FLAT) {
      const aboveParapet = Math.max(...roofHeights) - (house.groundZ + house.height);
      assert.ok(aboveParapet > .65 && aboveParapet < 1.4);
    }
    else assert.ok(roof.attrs.aRoofDetail.array.includes(ROOF_SURFACE.stack));
    const raised = buildBuildings({ buildings: [{ ...house, minHeight: 1 }] }, { detail: 1 });
    const raisedRoof = raised.find(batch => batch.key.startsWith('bld.roof'));
    assert.ok(raisedRoof.positions.every((value, i) => i % 3 !== 1 || value <= house.groundZ + house.height));
  }

  const tile = denseTile();
  for (const b of tile.buildings) Object.assign(b, {
    style: STYLE.ALGARVE, archetype: ARCH.TERRACED_HOUSE, material: MAT.AUTO, seed,
  });
  const regional = sizes(buildBuildings(tile));
  for (const b of tile.buildings) b.levels = 4;
  const control = sizes(buildBuildings(tile));
  assert.ok(regional.triangles <= 120_000);
  assert.ok(regional.triangles - control.triangles <= 180 * 60);
  assert.ok(regional.groups <= 4);
});
