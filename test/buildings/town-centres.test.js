import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANGRA_CANTARIA_FINISH, ROOF_SURFACE, TOWN_BAY_FINISH, TOWN_SASH_FINISH } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { historicCentreAppearance } from '../../client/buildings/historic-centres.js';
import { partyWallIndex } from '../../client/buildings/party-walls.js';
import { cleanRing, containsPoint, signedArea } from '../../client/buildings/polygon.js';
import { townBayCount, townRoof } from '../../client/buildings/town-roofs.js';
import { ARCH, BF, LC, MAT, ROOF } from '../../shared/enums.js';
import { HISTORIC_CENTRES, historicCentresNearTile } from '../../shared/style-data.js';
import { survey, townWindow } from './town-centre-audit.mjs';
import { building } from './fixture.js';

const rect = (x, y, w, h) => Float32Array.of(x, y, x + w, y, x + w, y + h, x, y + h);
const make = (centre, buildings) => ({
  buildings, zone: centre.zone, originX: centre.e - 180, originY: centre.n - 180, detail: 1, level: 0,
  size: 512, landcover: { n: 1, cls: Uint8Array.of(LC.BUILTUP) },
});
const angle = Math.PI / 14;
const rotate = ([x, y]) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];

test('expanded appearance masks preserve the extent of the shared ground lookup', () => {
  const lamego = HISTORIC_CENTRES.find(row => row.name === 'Lamego');
  const { zone, e, n } = lamego;
  assert.equal(historicCentresNearTile(zone, e, n, 512).find(row => row.name === 'Lamego').radius, 245);
  assert.equal(historicCentresNearTile(zone, e, n, 512, true).find(row => row.name === 'Lamego').radius, 345);
  const tomar = HISTORIC_CENTRES.find(row => row.name === 'Tomar, medieval town');
  assert.ok(!historicCentresNearTile(tomar.zone, tomar.e, tomar.n, 512).includes(tomar));
  assert.ok(historicCentresNearTile(tomar.zone, tomar.e, tomar.n, 512, true).includes(tomar));
});

test('historic core roof bays cover rotated concave shells without covering courts', () => {
  const shell = [[0, 0], [45, 0], [45, 15], [21, 15], [21, 18], [0, 18]].map(rotate);
  const hole = [[6, 4], [6, 11], [14, 11], [14, 4]].map(rotate);
  const pitch = townRoof(shell, [hole], undefined, 0, 7.8, 10, 78, 900);
  assert.equal(pitch.townBays, 6);
  assert.ok(pitch.walls.length > shell.length);
  assert.ok(pitch.holeWalls[0].length > hole.length);
  const quadArea = pitch.faces.reduce((sum, face) => sum + signedArea(face), 0);
  assert.ok(Math.abs(quadArea - signedArea(shell) - signedArea(hole)) < .000001);
  assert.ok(pitch.faces.every(face => {
    const [x, y] = face.reduce(([sx, sy], [px, py]) => [sx + px / face.length, sy + py / face.length], [0, 0]);
    return containsPoint(shell, x, y) && !containsPoint(hole, x, y);
  }));
  const heights = new Set(pitch.faces.flat().map(p => Math.round(p[2] * 100)));
  assert.ok(heights.size > 4);
  assert.ok(Math.max(...heights) <= 1000);
  assert.deepEqual(townRoof(shell, [hole], undefined, 0, 7.8, 10, 78, 900).faces, pitch.faces);
  const merged = townRoof(shell, [hole], undefined, 0, 7.8, 10, 78, 900, true);
  assert.ok(merged.triangles <= pitch.triangles);
  assert.ok(Math.abs(merged.faces.reduce((sum, face) => sum + signedArea(face), 0) - quadArea) < .000001);
});

test('the Guimarães v10 foreground terrace gets real ridges and keeps its open courtyards', t => {
  const window = townWindow(survey.find(shot => shot.name === 'guimaraes-oliveira-air'));
  const tile = window.tiles.find(tile => tile.x === -27 && tile.y === 385);
  if (!tile) return t.skip('Guimarães v10 owner tile unavailable');
  const row = tile.buildings.find(b => b.id === 257149957);
  assert.ok(row);
  let segment;
  const meshes = buildBuildings(tile, { infillPlan: [], neighbours: window.neighbours, quality: 'high',
    onGeometry(building, key, start, end) {
      if (building.id === row.id && key === 'bld.roof.tile') segment = { start, end };
    },
  });
  assert.ok(segment);
  const roof = meshes.find(mesh => mesh.key === 'bld.roof.tile');
  const ring = cleanRing(row.ring);
  let roofArea = 0, pitched = 0;
  const aspects = new Set();
  for (let i = segment.start; i < segment.end; i += 3) {
    const corners = [];
    for (let j = 0; j < 3; j++) {
      const v = roof.indices[i + j], p = v * 3;
      corners.push([roof.positions[p], -roof.positions[p + 2]]);
      assert.ok(roof.attrs.aRoofDetail.array[v] & ROOF_SURFACE.canal);
      assert.ok(roof.positions[p + 1] <= row.groundZ + row.height + .01);
    }
    const [x, y] = corners.reduce(([x, y], p) => [x + p[0] / 3, y + p[1] / 3], [0, 0]);
    assert.ok(containsPoint(ring, x, y), `roof crosses an open court at ${x},${y}`);
    roofArea += signedArea(corners);
    const p = roof.indices[i] * 3;
    if (roof.normals[p + 1] < .98) {
      pitched++;
      aspects.add(Math.sign(roof.normals[p + 2]));
    }
  }
  assert.ok(Math.abs(roofArea - signedArea(ring)) < .1);
  assert.ok(pitched >= 200 && aspects.has(-1) && aspects.has(1), `${pitched} steep faces`);
  t.diagnostic(`${pitched} steep roof faces, covering ${roofArea.toFixed(2)} m² of the surveyed outline`);
});

test('historic-centre bay plans use regional fronts and preserve explicit modern or specialised records', () => {
  const centre = HISTORIC_CENTRES.find(row => row.name === 'Lamego');
  const footprint = rect(150, 150, 56, 22);
  const row = building({ style: centre.style, archetype: ARCH.MODERN_APARTMENT, material: MAT.AUTO,
    levels: 3, ring: footprint, roofShape: ROOF.FLAT, flags: BF.HEIGHT_ESTIMATED });
  const tile = make(centre, [row]), ring = cleanRing(footprint), area = signedArea(ring);
  assert.equal(historicCentreAppearance(row, tile, ring, area).bays, true);
  for (const attrs of [{ material: MAT.GLASS }, { material: MAT.CONCRETE }, { appearanceCode: 6 },
    { tags: { start_date: '1984' } }, { flags: BF.PART }, { archetype: ARCH.SCHOOL }]) {
    assert.equal(historicCentreAppearance({ ...row, ...attrs }, tile, ring, area), undefined);
  }
  const [facade] = buildBuildings(tile, { infillPlan: [] });
  const { aAppearance, aWallW, aArch } = facade.attrs;
  assert.ok(aArch.array.every(arch => arch === ARCH.HISTORIC_TOWNHOUSE));
  assert.ok(aAppearance.array.every((bits, i) => i % 4 !== 1 || (bits & TOWN_BAY_FINISH) && (bits & TOWN_SASH_FINISH)));
  assert.ok(aWallW.array.every(w => w / townBayCount(w) <= 12));
});

test('party walls resolve partial overlaps with a vertical intersection and keep neighbour priority stable', () => {
  const centre = HISTORIC_CENTRES.find(row => row.name === 'Vila Real');
  const first = building({ id: 1, ring: rect(500, 60, 16, 18), groundZ: 20, height: 12, flags: 0 });
  const second = building({ id: 2, ring: rect(-4, 60, 20, 7), groundZ: 20, height: 12, flags: BF.HEIGHT_ESTIMATED });
  const tile = make(centre, [first]);
  const neighbour = { ...tile, originX: tile.originX + 512, buildings: [second] };
  const a = [508, 60], b = [528, 60];
  assert.equal(partyWallIndex(tile, [first], [neighbour])(first, [500, 60], [516, 60], 20, 32), 0);
  const inset = partyWallIndex(neighbour, [second], [tile]);
  assert.ok(inset(second, [-4, 60], [16, 60], 20, 32) >= .055);
  assert.equal(inset(second, [-4, 60], [16, 60], 34, 48), 0);
  assert.equal(inset(second, [a[0] - 512, 60.3], [b[0] - 512, 60.3], 20, 32), 0);
});

test('Vila Real v10 hospital walls are separated in both street views', t => {
  const shot = survey.find(row => row.name === 'vila-real-eye1');
  const window = townWindow(shot);
  const tile = window.tiles.find(tile => tile.x === 63 && tile.y === 353);
  if (!tile) return t.skip('Vila Real v10 tile unavailable');
  const primary = tile.buildings.find(row => row.id === 802212076);
  const duplicate = tile.buildings.find(row => row.id === 854576224);
  assert.ok(primary && duplicate);
  const ranges = new Map();
  const mesh = buildBuildings(tile, { infillPlan: [], neighbours: window.neighbours,
    onGeometry(row, key, start, end) {
      if (key === 'bld.facade' && (row.id === primary.id || row.id === duplicate.id)) ranges.set(row.id, [start, end]);
    },
  }).find(m => m.key === 'bld.facade');
  const walls = id => {
    const output = [];
    const [start, end] = ranges.get(id);
    for (let i = start; i < end; i += 6) {
      const base = mesh.indices[i] * 3, next = mesh.indices[i + 1] * 3, upper = mesh.indices[i + 2] * 3;
      const p = mesh.positions;
      output.push([[p[base], -p[base + 2]], [p[next], -p[next + 2]], p[base + 1], p[upper + 1]]);
    }
    return output;
  };
  const outer = walls(primary.id), inner = walls(duplicate.id);
  let parallel = 0;
  for (const [[x, y], [ex, ey], low, high] of outer) {
    const length = Math.hypot(ex - x, ey - y), ux = (ex - x) / length, uy = (ey - y) / length;
    for (const [a, b, bottom, top] of inner) {
      if (Math.min(high, top) - Math.max(low, bottom) <= .05) continue;
      const [u, v] = [a, b].map(([px, py]) => [(px - x) * ux + (py - y) * uy, (py - y) * ux - (px - x) * uy]);
      if (Math.min(length, Math.max(u[0], v[0])) - Math.max(0, Math.min(u[0], v[0])) <= .10 ||
          Math.max(Math.abs(u[1]), Math.abs(v[1])) > .30) continue;
      parallel++;
      assert.ok(Math.max(Math.abs(u[1]), Math.abs(v[1])) > .025, String([u, v]));
    }
  }
  assert.ok(parallel > 0);
  t.diagnostic(`${parallel} vertically overlapping parallel wall pairs, none within 25 mm of coplanarity`);
});

test('Angra v10 uses the restricted cantaria and sash on the ground-floor subject', t => {
  const window = townWindow(survey.find(row => row.name === 'angra-praca-velha-eye2'));
  const tile = window.tiles.find(tile => tile.x === 132 && tile.y === 1);
  if (!tile) return t.skip('Angra v10 tile unavailable');
  const record = tile.buildings.find(b => b.id === 864657083);
  assert.ok(record);
  const mesh = buildBuildings({ ...tile, buildings: [record] }, { infillPlan: [] }).find(mesh => mesh.key === 'bld.facade');
  const finish = mesh.attrs.aAppearance.array[1];
  assert.ok(finish & ANGRA_CANTARIA_FINISH);
  assert.ok(finish & TOWN_SASH_FINISH);
  assert.ok(mesh.attrs.aFinish.array.every(material => material === MAT.PLASTER));
});
