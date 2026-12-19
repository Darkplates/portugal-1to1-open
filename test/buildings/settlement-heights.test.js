import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { FOOD_VENUE_FINISH } from '../../client/buildings/food-venues.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { buildingCentre, settlementBuildings, settlementDensity } from '../../client/buildings/settlement-heights.js';
import { urbanCentres } from '../../client/buildings/urban-centres.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { ARCH, BF, LC, PLACE, PT, ROAD, ROOF, STYLE, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { withoutCanopyPosts } from './fixture.js';
import { readUrbanTile, urbanAuditWindow } from './urban-audit.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

// Quarter offices (quarter-offices.js, covered by quarter-offices.test.js) are a later High/Ultra content pass:
// these recorded pins keep the buildings as the tile maps them.
globalThis.PORTUGAL_QUARTER_OFFICES = 0;

const root = 'data/tiles-v8';
const ring = (a, b, c, d) => Float32Array.of(a, b, c, b, c, d, a, d);
const estimated = (opts = {}) => ({ id: 1, ring: ring(100, 100, 115, 115), flags: BF.HEIGHT_ESTIMATED,
  archetype: ARCH.MODERN_APARTMENT, style: STYLE.ALENTEJO_WHITE, levels: 5, height: 18,
  roofHeight: 3, roofShape: ROOF.GABLED, groundZ: 5, baseZ: 4, minHeight: 0, ...opts });
const labelled = (attr, x = 120, y = 110) => ({ kind: PT.PLACE_LABEL, attr, x, y });
const line = (cls, ...pts) => ({ cls, pts: Float32Array.from(pts), z: new Float32Array(pts.length / 2),
  width: 4, flags: 0, layer: 0, surface: SURF.SETT });

test('only ordinary estimated buildings get capped, preserving the footprint, eave ratio and roof rise', () => {
  const tile = emptyTile(0, 0, 1, 1);
  tile.points.push(labelled(PLACE.VILLAGE));
  tile.buildings.push(estimated(), estimated({ flags: BF.HISTORIC }), estimated({ flags: BF.PART | BF.HEIGHT_ESTIMATED }),
    estimated({ minHeight: 4 }), estimated({ archetype: ARCH.CHURCH }), estimated({ archetype: ARCH.TOWER }),
    estimated({ userData: { synthetic: true } }),
    estimated({ height: NaN }), estimated({ ring: Float32Array.of(0, 0, NaN, 1, 1, 0) }));
  const buildings = settlementBuildings(tile);
  assert.notStrictEqual(buildings, tile.buildings);
  assert.deepEqual(buildings[0], { ...tile.buildings[0], levels: 2, height: 9 });
  assert.strictEqual(buildings[0].ring, tile.buildings[0].ring);
  assert.equal(tile.buildings[0].levels, 5);
  buildings.slice(1).forEach((b, i) => assert.strictEqual(b, tile.buildings[i + 1]));
});

test('rank-zero catalogue centres beat coincident town labels, and available halo labels count', () => {
  const [zone, e, n] = urbanCentres[9];
  const tile = emptyTile(zone, 0, Math.floor(e / 512), Math.floor(n / 512));
  const x = e - tile.originX, y = n - tile.originY;
  tile.points.push(labelled(PLACE.TOWN, x, y));
  tile.buildings.push(estimated({ ring: ring(x, y, x + 12, y + 9) }));
  assert.equal(settlementBuildings(tile)[0].levels, 2);

  const owner = emptyTile(0, 0, -1, -1), neighbour = emptyTile(0, 0, 0, -1);
  owner.buildings.push(estimated({ ring: ring(486, 100, 510, 110) }));
  neighbour.points.push(labelled(PLACE.HAMLET, 5, 110));
  assert.strictEqual(settlementBuildings(owner), owner.buildings);
  assert.equal(settlementBuildings(owner, [neighbour])[0].levels, 2);
});

test('town density and city styles preserve an urban skyline; a local city wall tightens a historic cap', () => {
  const tile = emptyTile(0, 0, 1, 1);
  tile.landcover.cls.fill(LC.RESIDENTIAL);
  tile.points.push(labelled(PLACE.TOWN));
  tile.buildings.push(estimated());
  assert.equal(settlementBuildings(tile)[0].levels, 3);
  tile.roads.push(line(ROAD.CITY_WALL, 20, 85, 180, 85));
  assert.equal(settlementBuildings(tile)[0].levels, 2);
  for (let j = 0; j < 50; j++) for (let i = 0; i < 50; i++) {
    if (j % 5 === 0) tile.landcover.cls[j * 128 + i] = LC.ROAD_SURFACE;
  }
  tile.buildings.push(estimated({ ring: ring(30, 30, 175, 175), flags: 0, levels: 1 }));
  const local = settlementDensity(tile)(107.5, 107.5);
  assert.ok(local.streetEvidence && local.coverage >= .23);
  assert.strictEqual(settlementBuildings(tile), tile.buildings);
  tile.buildings[0] = estimated({ style: STYLE.PORTO_MODERN });
  tile.points[0] = labelled(PLACE.VILLAGE);
  assert.strictEqual(settlementBuildings(tile), tile.buildings);
});

const pos = mesh => Buffer.from(mesh.buffer, mesh.byteOffset, mesh.byteLength);
function digest(meshes) {
  const hash = createHash('sha256');
  for (const mesh of meshes) {
    hash.update(mesh.key);
    for (const key of ['positions', 'normals', 'uvs', 'colors', 'indices']) {
      if (mesh[key]) hash.update(pos(mesh[key]));
    }
    for (const [key, { array, itemSize }] of Object.entries(mesh.attrs ?? {})) {
      // W223 shade metadata is tested independently in roofscape.test.js.
      if (key === 'aRoofFinish') continue;
      const values = key === 'aAppearance'
        ? array.map((value, i) => i % 4 === 1 ? value & ~FOOD_VENUE_FINISH : value)
        : array;
      hash.update(key).update(String(itemSize)).update(pos(values));
    }
  }
  return hash.digest('hex');
}

test('Monsaraz emits the capped roof and retains the mapped Dom Nuno levels', {
  skip: !existsSync(`${root}/0/0/128/-266.bin.gz`) && 'v8 Monsaraz tile unavailable',
}, () => {
  for (const version of [5, 6, 7, 8]) {
    const tile = readUrbanTile(`data/tiles-v${version}`, 0, 128, -266);
    if (!tile) continue;
    const resolved = settlementBuildings(tile);
    assert.ok(resolved.filter(b => b.flags & BF.HEIGHT_ESTIMATED).every(b => b.levels <= 2));
    const target = resolved.find(b => b.id === 135069840);
    const domNuno = resolved.find(b => b.id === 330588644);
    assert.equal(target.levels, 2);
    assert.ok(Math.abs(target.height - 9.26) < .02);
    assert.strictEqual(domNuno, tile.buildings.find(b => b.id === 330588644));
    assert.equal(domNuno.levels, 6);
    const roof = [];
    const meshes = buildBuildings(tile, { detail: 0, onGeometry(b, key, start, end) {
      if (b.id === target.id && key.startsWith('bld.roof.')) roof.push({ key, start, end });
    } });
    assert.ok(roof.length > 0);
    let top = -Infinity;
    for (const { key, start, end } of roof) {
      const { positions, indices } = meshes.find(mesh => mesh.key === key);
      for (let i = start; i < end; i++) top = Math.max(top, positions[indices[i] * 3 + 1]);
    }
    assert.ok(Math.abs(top - (target.groundZ + target.height)) < .01);
  }
});

// High/detail 1 mesh buffers. W261 changes the Coimbra Baixa and Funchal centre
// controls. The Baixa and Boavista digests still guard the earlier output.
for (const [site, zone, x, y, expected] of [
  // W217 guards way 242696115; W223 adds Pombaline pitched-roof accents.
  // W332 restores bell towers 1225126338 and 1430313066 from the OSM tags.
  ['Baixa', 0, -172, -207, '3a94721c7161f21aee1e04b883e4e3cbe7768845df4d16341db24b121213a644'],
  ['Boavista', 0, -83, 323, '42a86d8d875ea2fd5f21fcb526967f4ec3cd17415673b3374373084bf055c1e8'],
  ['Coimbra', 0, -50, 116, '52a1e872c2171a17e6d66575f7b2f0bc09a17e4b606b40e4682cfb0e652963f6'],
  // W261 round 2 keeps facade bays and the compact island roof geometry.
  ['Funchal Sé', 1, -20, -44, '400a9e1dee774f43da9983496f71d203ae2562d57e5cc60836e6465434ef65c1'],
  ['Funchal Avenida Arriaga', 1, -21, -44, '62be911a5156d1cf5def7084fa60945055808ab982cf01031899838b57af256b'],
]) test(`${site} building surfaces and geometry match the reference buffers`, {
  skip: !existsSync(`${root}/${zone}/0/${x}/${y}.bin.gz`) && 'v8 city tile unavailable',
}, () => {
  const tile = styleRuralBuildings(readUrbanTile(root, zone, x, y));
  const spans = [];
  // The original shell hashes predate W340 finishes, including the Marselha
  // course bit on Madeira hips. regional-finish.test.js checks enabled roofs.
  const meshes = buildBuildings(tile, { detail: 1, quality: 'high', utilityDetails: false, modernPolish: false, roofFlight: false,
    houses: false, periodFronts: false, regionalFinish: false, historicRowFinishes: false, onCanopySupports(_building, _posts, span) {
    spans.push(span);
  } });
  // The Baixa tile includes a fringe of LISBOA_MODERN blocks. Check
  // the additive W340 stream separately and retain the original digest.
  const details = meshes.filter(m => m.key === 'bld.detail');
  assert.deepEqual(details.map(m => m.indices.length), site === 'Baixa' ? [5280] : []);
  const original = meshes.filter(m => m.key !== 'bld.detail');
  assert.equal(digest(withoutCanopyPosts(original, spans)), expected);
});

test('a rank-zero inferred frontage follows a capped mapped neighbour on its own side of the street', () => {
  const tile = emptyTile(0, 0, -86, -136);
  tile.landcover.cls.fill(LC.RESIDENTIAL);
  tile.roads.push(line(ROAD.RESIDENTIAL, 31, 231, 270, 231), line(ROAD.RESIDENTIAL, 31, 328, 270, 328),
    line(ROAD.RESIDENTIAL, 31, 231, 31, 328), line(ROAD.RESIDENTIAL, 270, 231, 270, 328));
  tile.roads.forEach((road, i) => { road.id = i + 1; });
  const neighbour = estimated({ ring: ring(89, 241, 97, 254), levels: 5, height: 15, roofHeight: 3 });
  tile.buildings.push(neighbour);
  const plan = planBuildingInfill(tile);
  const explicit = planBuildingInfill({ ...tile, buildings: [{ ...neighbour, flags: 0 }] });
  const before = new Map(explicit.map(b => [b.id, b]));
  const changed = plan.filter(b => b.height !== before.get(b.id)?.height);
  assert.deepEqual(plan.map(b => b.id), explicit.map(b => b.id));
  assert.ok(changed.length > 0);
  for (const b of changed) {
    const [x, y] = buildingCentre(b);
    assert.ok(y > 231 && Math.hypot(x - 93, y - 247.5) <= 34);
    assert.equal(b.levels, 2);
    assert.ok(b.height - b.roofHeight <= 5.2 + 1e-8);
  }
});

for (const [site, [z, x, y, rank]] of [
  ['Santarém', [0, -47796.54, -47804.67, 2]],
  ['Glória do Ribatejo', urbanCentres[9]],
  ['Ervedosa do Douro', urbanCentres[2]],
]) test(`${site} inferred street frontages keep the W162 settlement scale`, {
  skip: !existsSync(`${root}/${z}/0/${Math.floor(x / 512)}/${Math.floor(y / 512)}.bin.gz`) && 'v8 tiles unavailable',
}, () => {
  const { tiles, neighbours } = urbanAuditWindow(root, { z, x, y }, 300, 352);
  const plans = tiles.flatMap(tile => planBuildingInfill(tile, { neighbours }));
  assert.ok(plans.length > 100 && plans.every(b => b.levels <= (rank === 0 ? 2 : 4)));
  if (rank === 2) assert.ok(plans.some(b => b.levels === 4));
});
