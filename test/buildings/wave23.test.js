import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildBuildings, planBuildingArcades } from '../../client/buildings/build.js';
import { PROFILES } from '../../client/buildings/appearance.js';
import { historicCentreAppearance } from '../../client/buildings/historic-centres.js';
import { cleanRing, signedArea } from '../../client/buildings/polygon.js';
import { buildingColliders, inPolygon } from '../../client/engine/collision.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { classifyBuilding } from '../../shared/archetypes.js';
import { ARCH, AREA, BF, LC, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { HISTORIC_CENTRES } from '../../shared/style-data.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { building } from './fixture.js';
import { siteTiles } from './infill-audit.mjs';
import { buildWindow, cameraRay, pixelHits } from './wave21-audit.mjs';

const rect = (x, y, w, d) => Float32Array.of(x, y, x + w, y, x + w, y + d, x, y + d);
const ring = rect(10, 10, 8, 14);
const plaza = name => ({ name, cls: AREA.PLAZA, rings: [rect(0, 0, 30, 10)] });
const getCentre = name => HISTORIC_CENTRES.find(centre => centre.name === name);
const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave23-W150.json', import.meta.url), 'utf8'));

function townTile(site, record, { areas = [], roads = [] } = {}) {
  const [e, n] = project(0, site.lon, site.lat);
  return {
    zone: 0, level: 0, size: 512, originX: e - 14, originY: n - 17, buildings: [record],
    landcover: { n: 1, cls: Uint8Array.of(LC.RESIDENTIAL) },
    terrain: { n: 2, heights: new Float32Array(4).fill(20) }, areas, roads,
  };
}

function makeRecord(style, overrides) {
  return building({ ring, style, roofShape: ROOF.FLAT, roofHeight: 0, groundZ: 20, baseZ: 20,
    archetype: ARCH.MODERN_APARTMENT, flags: 0, ...overrides });
}

function appearance(record, tile) {
  const ring = cleanRing(record.ring);
  return historicCentreAppearance(record, tile, ring, signedArea(ring));
}

function facadeProfile(meshes) {
  const facade = meshes.find(mesh => mesh.key === 'bld.facade');
  return PROFILES[facade.attrs.aAppearance.array[0]];
}

const geometry = (tile, opts) => buildBuildings(tile, { infillPlan: [], quality: 'high', ...opts });

for (const name of ['Viseu', 'Lagos']) {
  test(`${name} applies the regional typology on both new and old tiles and keeps modern evidence`, () => {
    const centre = getCentre(name);
    const { lat, lon, e, n, style } = centre;
    const record = makeRecord(style);
    const tile = townTile(centre, record);
    const classify = (tags = {}, context = {}) => classifyBuilding({
      id: record.id, area: 112, centroid: [e, n], rings: [ring],
      tags: { building: 'apartments', 'building:levels': 3, shop: 'books', ...tags },
    }, { zone: 0, lon, lat, ...context });
    const fresh = classify();
    assert.equal(fresh.archetype, ARCH.HISTORIC_TOWNHOUSE);
    assert.ok(fresh.flags & BF.HAS_SHOPS);
    const bakedAppearance = appearance(record, tile);
    assert.equal(bakedAppearance.arch, fresh.archetype);
    const meshes = geometry(tile);
    const profile = facadeProfile(meshes);
    assert.equal(profile, bakedAppearance.profile);
    if (name === 'Lagos') {
      assert.match(profile.door, /stone/);
      assert.equal(profile.cornice, 'painted-platibanda');
      assert.ok(profile.roof.options.some(option => option.shape === ROOF.FLAT && option.parapetHeight >= .8));
      const roofs = new Set(Array.from({ length: 32 }, (_, id) => appearance({ ...record, seed: id }, tile).roofShape ?? ROOF.FLAT));
      assert.deepEqual(roofs, new Set([ROOF.FLAT, ROOF.HIPPED]));
    } else {
      assert.match(profile.label, /Beira.*granite/);
      assert.ok(meshes.some(mesh => mesh.key === 'bld.roof.tile'));
      assert.ok(geometry(tile, { detail: 0 }).some(mesh => mesh.key === 'bld.roof.tile.far'));
    }
    assert.equal(classify({ 'roof:shape': 'flat' }).roofShape, ROOF.FLAT);
    assert.equal(classify({ start_date: '1984' }).archetype, ARCH.MODERN_APARTMENT);
    assert.equal(classify({ 'building:material': 'concrete' }).archetype, ARCH.MODERN_APARTMENT);
    assert.equal(classify({ 'building:levels': 6 }).archetype, ARCH.MODERN_APARTMENT);
    assert.equal(classify({ 'building:levels': undefined, height: 24 }).archetype, ARCH.MODERN_APARTMENT);
    assert.equal(classify({}, { landmark: 'test' }).archetype, ARCH.MODERN_APARTMENT);
    for (const attrs of [{ material: MAT.CONCRETE }, { appearanceCode: 4 }, { appearanceCode: 6 }, { levels: 6 },
      { flags: BF.PART }, { flags: BF.LANDMARK }, { minHeight: 1.5 }]) {
      assert.equal(appearance({ ...record, ...attrs }, tile), undefined);
    }
  });
}

test('Tavira uses a historic profile in the centre and keeps the existing modern Algarve path outside', () => {
  const record = makeRecord(STYLE.ALGARVE);
  const tile = townTile({ lat: 37.1263, lon: -7.6494 }, record);
  assert.equal(appearance(record, tile).centre.name, 'Tavira');
  const facade = geometry(tile).find(mesh => mesh.key === 'bld.facade');
  assert.equal(facade.attrs.aArch.array[0], ARCH.HISTORIC_TOWNHOUSE);
  const outside = { ...tile, originX: tile.originX + 500 };
  assert.equal(appearance(record, outside), undefined);
  assert.equal(geometry(outside).find(mesh => mesh.key === 'bld.facade').attrs.aArch.array[0], ARCH.MODERN_APARTMENT);
});

function trace(tile, x, h) {
  const ranges = [];
  const meshes = geometry(tile, { onGeometry(record, key, start, end) { ranges.push({ record, key, start, end }); } });
  const shot = { yaw: 0, pitch: 0, h };
  const px = 639, py = 359, d = cameraRay(shot, px, py);
  return pixelHits({ e: tile.originX + x - d[0] * 5, n: tile.originY + 5 }, shot,
    [{ tile, ranges, byKey: new Map(meshes.map(mesh => [mesh.key, mesh])) }],
    { crop: [px, py, px + 1, py + 1], step: 1 })[0];
}

test('Largo da Oliveira civic and hotel shells retain their uses and gain open sobrado arches', () => {
  const centre = getCentre('Guimarães');
  for (const [archetype, flags, levels, footprint] of [
    [ARCH.CIVIC, BF.HISTORIC, 2, rect(10, 10, 8, 27)],
    [ARCH.HOTEL, 0, 4, rect(10, 10, 8, 45)],
  ]) {
    const record = makeRecord(centre.style, { archetype, flags, levels, ring: footprint });
    const tile = townTile(centre, record, { areas: [plaza('Largo da Oliveira')] });
    const town = appearance(record, tile);
    assert.equal(town.arch, archetype);
    assert.match(facadeProfile(geometry(tile)).label, /Minho historic/);
    assert.ok(trace(tile, 12, 21.65).depth > 5.7);
    assert.ok(trace(tile, 14, 21.65).depth < 5.1);
    assert.equal(trace(tile, 12, 24.7).key, 'bld.facade');
    assert.equal(appearance({ ...record, levels: 5 }, tile), undefined);
    assert.equal(appearance({ ...record, material: MAT.GLASS }, tile), undefined);
  }
  const retail = makeRecord(centre.style, { archetype: ARCH.RETAIL_BOX, height: 22, levels: 4 });
  const inferred = appearance(retail, townTile(centre, retail));
  assert.equal(inferred.arch, ARCH.HISTORIC_TOWNHOUSE);
  assert.ok(inferred.height > 11 && inferred.height < 17);
  const fresh = classifyBuilding({ id: 8, area: 110, centroid: [centre.e, centre.n], rings: [ring],
    tags: { building: 'retail', 'building:levels': '4', height: '22' } }, { zone: 0 });
  assert.ok(fresh.flags & BF.HEIGHT_ESTIMATED);
  assert.equal(fresh.levels, 4);
  assert.ok(fresh.height < 17);
  const office = makeRecord(centre.style, { archetype: ARCH.OFFICE, levels: 3 });
  assert.equal(appearance(office, townTile(centre, office)).arch, ARCH.HISTORIC_TOWNHOUSE);
  const church = makeRecord(centre.style, { archetype: ARCH.CHURCH, flags: BF.HISTORIC, levels: 2 });
  assert.equal(appearance(church, townTile(centre, church)), undefined);
});

test('Giraldo bays expose the shop wall behind the opening and keep piers and upper floors solid', () => {
  const record = makeRecord(STYLE.EVORA_HISTORIC, { archetype: ARCH.HISTORIC_TOWNHOUSE, flags: BF.HISTORIC });
  const tile = townTile({ lat: 38.5709, lon: -7.9093 }, record, {
    areas: [plaza('Praça de Giraldo')],
    roads: [{ name: 'Arcadas', pts: Float32Array.of(9, 10, 19, 10) }],
  });
  const shot = trace(tile, 11.35, 21.65);
  assert.equal(shot.key, 'bld.facade');
  assert.ok(shot.flags & BF.HAS_SHOPS);
  assert.ok(shot.depth > 7.5 && shot.depth < 8.5);
  assert.ok(trace(tile, 12.667, 21.65).depth < 5.1);
  assert.ok(trace(tile, 11.35, 25).depth < 5.1);
  const plan = [];
  geometry(tile, { onOpenGallery: (_, gallery) => plan.push(gallery) });
  assert.equal(plan.length, 1);
  assert.equal(plan[0].bays, 3);
  assert.equal(plan[0].depth, 3.1);
  const arcadePlans = planBuildingArcades(tile);
  assert.deepEqual(arcadePlans.get(record.ring).fronts, plan);
  const [lower, upper, ...piers] = buildingColliders(tile, { arcadePlans });
  assert.equal(lower.topZ, plan[0].ceiling);
  assert.equal(upper.baseZ, plan[0].ceiling);
  assert.ok(!inPolygon(lower.ring, lower.holes, 11.35, 11.5));
  assert.ok(inPolygon(upper.ring, upper.holes, 11.35, 11.5));
  assert.equal(piers.length, plan[0].piers.length);
  for (const [i, pier] of piers.entries()) {
    const [left, right] = plan[0].piers[i];
    assert.deepEqual(pier.ring, Float32Array.of(10 + left, 10, 10 + right, 10,
      10 + right, 10 + plan[0].reveal, 10 + left, 10 + plan[0].reveal));
  }
  const withoutPath = { ...tile, roads: [] };
  assert.ok(trace(withoutPath, 11.35, 21.65).depth < 5.1);
  const courtyard = { ...record, holes: [rect(10.2, 11.2, 7.6, 4)] };
  assert.ok(trace({ ...tile, buildings: [courtyard] }, 11.35, 21.65).depth < 5.1);
});

test('Giraldo barrel vaults have white plaster, a curved underside and walk clearance', () => {
  const record = makeRecord(STYLE.EVORA_HISTORIC, { archetype: ARCH.HISTORIC_TOWNHOUSE, flags: BF.HISTORIC });
  const tile = townTile({ lat: 38.5709, lon: -7.9093 }, record, {
    areas: [plaza('Praça de Giraldo')],
    roads: [{ name: 'Arcadas', pts: Float32Array.of(9, 10, 19, 10) }],
  });
  const plans = [];
  const meshes = geometry(tile, { onOpenGallery(_, front) { plans.push(front); } });
  assert.equal(plans.length, 1);
  const mesh = meshes.find(({ key }) => key === 'bld.roof.flat');
  const whiteCeiling = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    if (mesh.normals[i + 1] < -.25 && mesh.colors[i] >= 200 && mesh.colors[i + 1] >= 190 &&
        mesh.positions[i + 1] >= plans[0].ceiling - .54) {
      whiteCeiling.push(mesh.positions[i + 1]);
    }
  }
  const lower = Math.min(...whiteCeiling), upper = Math.max(...whiteCeiling);
  assert.ok(upper - lower > .45 && upper - lower < .54, String([lower, upper]));
  assert.ok(lower >= 22.2);
  const colliders = buildingColliders(tile, { arcadePlans: planBuildingArcades(tile, { quality: 'high' }) });
  assert.ok(colliders.length > 1);
  assert.ok(colliders.some(({ baseZ }) => Math.abs(baseZ - plans[0].ceiling) < .01));
});

test('the v8 Largo da Oliveira civic buildings and hotel have raised facade edges', t => {
  const shot = shots.find(shot => shot.name === 'guimaraes-oliveira-eye');
  const window = siteTiles(shot);
  if (!window.tiles.length) return t.skip('Baked Largo da Oliveira L0 tiles unavailable');
  const expected = new Set([255486350, 255614594, 255615075]);
  for (const { byKey, ranges } of buildWindow(window, shot)) for (const { record, key, start, end } of ranges) {
    if (key !== 'bld.facade' || !expected.delete(record.id)) continue;
    const mesh = byKey.get(key);
    const first = mesh.indices[start];
    assert.match(PROFILES[mesh.attrs.aAppearance.array[first * 4]].label, /Minho historic/);
    const wallBases = [];
    for (let i = start; i < end; i += 6) wallBases.push(mesh.positions[mesh.indices[i] * 3 + 1]);
    assert.ok(wallBases.some(base => base - record.groundZ > 2.45), record.id);
  }
  assert.equal(expected.size, 0);
});

test('the v8 Giraldo replay looks through a mapped arcade at eye height', t => {
  const shot = shots.find(shot => shot.name === 'evora-giraldo-open-gallery');
  const window = siteTiles(shot);
  if (!window.tiles.length) return t.skip('Baked Giraldo L0 tiles unavailable');
  const galleryPlan = [];
  const built = window.tiles.map(tile => {
    const ranges = [];
    const meshes = geometry(tile, {
      onOpenGallery(record, gallery) { galleryPlan.push({ id: record.id, ...gallery }); },
      onGeometry(record, key, start, end) { ranges.push({ record, key, start, end }); },
    });
    return { tile, ranges, byKey: new Map(meshes.map(mesh => [mesh.key, mesh])) };
  });
  assert.equal(galleryPlan.length, 12);
  assert.equal(galleryPlan.reduce((count, gallery) => count + gallery.bays, 0), 38);
  assert.ok(galleryPlan.every(({ depth }) => depth >= 2.5 && depth <= 3.5));
  const tile = window.tiles.find(tile => window.e >= tile.originX && window.e < tile.originX + 512 &&
    window.n >= tile.originY && window.n < tile.originY + 512);
  const grade = terrainSampler(tile)(window.e - tile.originX, window.n - tile.originY);
  assert.ok(Math.abs(shot.h - grade - 1.65) < .02);
  const [hit] = pixelHits(window, shot, built, { crop: [639, 359, 640, 360], step: 1 });
  assert.equal(hit.record.id, 471272162);
  assert.equal(hit.key, 'bld.facade');
  assert.ok(hit.depth > 9.5 && hit.depth < 10.5);
});

test('the Wave 23 replay has seven complete isolated-browser poses', () => {
  assert.equal(validateCameras(shots, { complete: true }).length, 7);
});
