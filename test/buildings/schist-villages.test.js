import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROFILES, ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { building } from './fixture.js';
import { townWindow } from './town-centre-audit.mjs';

const piodao = { lat: 40.2295511, lon: -7.824757 };
const talasnal = { lat: 40.0917262, lon: -8.2259315 };
const belmonte = { lat: 40.359279, lon: -7.350576 };
const monsaraz = { lat: 38.44343, lon: -7.38074 };

function isVillageWall(facade, vertex) {
  const profile = PROFILES[facade.attrs.aAppearance.array[vertex * 4]];
  return profile.decoration.includes('dry-stone-schist');
}

function sampleTile({ lat, lon }, records, level = 0) {
  const [e, n] = project(0, lon, lat);
  return { zone: 0, level, originX: e - 80, originY: n - 80, size: level === 0 ? 512 : 2048, buildings: records };
}

function house(overrides = {}) {
  return building({ style: STYLE.BEIRA_SCHIST, archetype: ARCH.RURAL_HOUSE, levels: 2,
    roofShape: ROOF.GABLED, roofHeight: 1.6, height: 7.4,
    ring: Float32Array.of(74, 76, 86, 76, 86, 84, 74, 84), ...overrides });
}

const meshesAt = (site, record, detail = 1) =>
  buildBuildings(sampleTile(site, [record], detail === 0 ? 1 : 0), { detail, infillPlan: [] });

test('schist villages use the pitched batch and compact L1 keeps slate and stone colours', () => {
  const meshes = meshesAt(piodao, house());
  const facade = meshes.find(mesh => mesh.key === 'bld.facade');
  const roof = meshes.find(mesh => mesh.key === 'bld.roof.tile');
  assert.ok(isVillageWall(facade, 0));
  assert.ok(facade.attrs.aFinish.array.every(value => value === MAT.SCHIST));
  const profile = PROFILES[facade.attrs.aAppearance.array[0]];
  assert.ok(profile.window.width < .25 && profile.window.height < .35);
  assert.ok(profile.frameColors[0][0] % 256 > profile.frameColors[0][0] >> 16);
  assert.ok(roof.attrs.aRoofDetail.array.every(value => value & ROOF_SURFACE.schist && value & ROOF_SURFACE.slate));
  assert.ok(roof.attrs.aRoofFinish.array.every(value => value === 0));
  const far = meshesAt(piodao, house(), 0);
  const farRoof = far.find(mesh => mesh.key === 'bld.roof.tile.far');
  const farFacade = far.find(mesh => mesh.key === 'bld.facade.far');
  assert.deepEqual(farRoof.colors.slice(0, 3), roof.colors.slice(0, 3));
  assert.ok(farFacade.colors[0] > farFacade.colors[1] && farFacade.colors[1] > farFacade.colors[2]);
});

test('location and age exclude the granite and whitewashed controls and preserve mapped exceptions', () => {
  const slateSurface = meshes => meshes.find(mesh => mesh.key === 'bld.roof.tile')?.attrs.aRoofDetail.array[0] ?? 0;
  for (const [site, overrides] of [
    [belmonte, { style: STYLE.BEIRA_GRANITE }], [monsaraz, { style: STYLE.ALENTEJO_WHITE }],
    [belmonte, {}], [piodao, { appearanceEra: '1990+' }], [piodao, { tags: { start_date: '1983' } }],
    [piodao, { material: MAT.PLASTER }], [piodao, { facadeColor: 0xffffff }],
    [piodao, { flags: BF.PART }], [piodao, { archetype: ARCH.CHAPEL }],
  ]) {
    const meshes = meshesAt(site, house(overrides));
    const facade = meshes.find(mesh => mesh.key === 'bld.facade');
    assert.ok(!isVillageWall(facade, 0));
    assert.equal(slateSurface(meshes) & ROOF_SURFACE.schist, 0);
  }
  const retainedClay = meshesAt(piodao, house({ roofColor: 0xa65537, tags: { 'roof:material': 'roof_tiles' } }));
  assert.ok(isVillageWall(retainedClay.find(mesh => mesh.key === 'bld.facade'), 0));
  assert.ok(slateSurface(retainedClay) & ROOF_SURFACE.canal);
  assert.equal(slateSurface(retainedClay) & ROOF_SURFACE.schist, 0);
  assert.ok(slateSurface(meshesAt(talasnal, house({ roofColor: 0x55514f, tags: { 'roof:material': 'slate' } }))) &
    ROOF_SURFACE.schist);
  const flat = meshesAt(piodao, house({ roofShape: ROOF.FLAT, roofHeight: 0 }));
  assert.ok(flat.some(mesh => mesh.key === 'bld.roof.flat'));
  assert.ok(!flat.some(mesh => mesh.key === 'bld.roof.tile'));
});

test('decoded v10 Piódão and Talasnal emit dry stone and slate, with clay retained in Talasnal', t => {
  for (const [name, site] of [['Piódão', piodao], ['Talasnal', talasnal], ['Belmonte', belmonte], ['Monsaraz', monsaraz]]) {
    const { tiles, neighbours } = townWindow(site, 128);
    if (!tiles.length) return t.skip('The v10 village tiles are unavailable');
    const meshes = tiles.flatMap(tile => buildBuildings(tile, { detail: 1, quality: 'high', neighbours }));
    const walls = meshes.filter(mesh => mesh.key === 'bld.facade');
    const roofs = meshes.filter(mesh => mesh.key === 'bld.roof.tile');
    const hasWalls = walls.some(mesh => mesh.indices.some(vertex => isVillageWall(mesh, vertex)));
    const hasSlate = roofs.some(mesh => mesh.attrs.aRoofDetail.array.some(value => value & ROOF_SURFACE.schist));
    const historicallySchist = site === piodao || site === talasnal;
    assert.equal(hasWalls, historicallySchist, name);
    assert.equal(hasSlate, historicallySchist, name);
    if (site === talasnal) assert.ok(roofs.some(mesh => mesh.attrs.aRoofDetail.array.some(value =>
      (value & (ROOF_SURFACE.canal | ROOF_SURFACE.slate)) === ROOF_SURFACE.canal)));
  }
});
