import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { RICH_REVEAL_FRONT, RELIEF_BACK } from '../../client/buildings/facade-relief.js';
import { HERO_DETAIL_RADIUS, HERO_RADIUS, heroOpenings, heroOpeningsEnabled } from '../../client/buildings/hero-openings.js';
import { ARCH, BF, ROAD, STYLE } from '../../shared/enums.js';
import { building, sizes } from './fixture.js';

const options = { detail:2, streamedFacadeRelief:true, nearWindowReveals:true, detailCenter:[30,0] };
// A pedestrian street runs along the south fronts.
const street = () => ({ zone:0, level:0, x:0, y:0, size:512,
  roads:[{ cls:ROAD.PEDESTRIAN, width:8, flags:0, pts:Float32Array.of(0,4,80,4) }], buildings:[
  building({ id:7, ring:Float32Array.of(10,10,34,10,34,22,10,22), levels:5, height:19,
    archetype:ARCH.POMBALINE_BLOCK, flags:BF.HISTORIC | BF.HAS_SHOPS }),
  building({ id:8, ring:Float32Array.of(40,10,58,10,58,21,40,21), levels:4, height:15 }),
] });

function build(quality, extra = {}) {
  const built = [];
  const meshes = buildBuildings(street(), { ...options, quality, ...extra,
    onWindowSurround(b, wall, opening, result) { built.push({ b, wall, opening, result }); } });
  return { meshes, built };
}

function sameBuffers(a, b) {
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i].key, b[i].key);
    assert.deepEqual(a[i].positions, b[i].positions, a[i].key);
    assert.deepEqual(a[i].normals, b[i].normals, a[i].key);
    assert.deepEqual(a[i].indices, b[i].indices, a[i].key);
    for (const [name, { array }] of Object.entries(a[i].attrs ?? {}))
      assert.deepEqual(array, b[i].attrs[name].array, `${a[i].key} ${name}`);
  }
}

test('hero openings are a High and Ultra trial behind the switch', () => {
  assert.equal(heroOpeningsEnabled({ quality:'high' }), false);
  assert.equal(heroOpeningsEnabled({ quality:'high', heroDetail:true }), true);
  assert.equal(heroOpeningsEnabled({ quality:'ultra', heroDetail:true }), true);
  assert.equal(heroOpeningsEnabled({ quality:'medium', heroDetail:true }), false);
  assert.equal(heroOpeningsEnabled({ quality:'low', heroDetail:true }), false);
});

test('the switch off leaves every buffer as it was', () => {
  for (const quality of ['medium', 'high', 'ultra']) {
    sameBuffers(build(quality).meshes, build(quality, { heroDetail:false }).meshes);
  }
  // Medium ignores the switch.
  sameBuffers(build('medium').meshes, build('medium', { heroDetail:true }).meshes);
});

test('hero mode builds windows, doors and shopfronts deterministically', () => {
  const first = build('high', { heroDetail:true }), second = build('high', { heroDetail:true });
  sameBuffers(first.meshes, second.meshes);
  const kinds = new Set(first.built.map(({ opening }) => opening.kind));
  for (const kind of ['window', 'door', 'shop']) assert.ok(kinds.has(kind), kind);
  assert.ok(first.built.some(({ result }) => result.balcony), 'some balconies');
  for (const { opening, result } of first.built) {
    assert.ok(result.faces > 10, `${opening.kind} has geometry`);
    assert.ok(result.crown > opening.z1);
  }
  assert.ok(sizes(first.meshes).triangles > 4*sizes(build('high').meshes).triangles);
});

test('hero geometry is finite with unit normals, and its panes are marked as built', () => {
  const { meshes } = build('high', { heroDetail:true });
  let panes = 0;
  for (const mesh of meshes) {
    assert.ok(mesh.positions.every(Number.isFinite), mesh.key);
    for (let i = 0; i < mesh.normals.length; i += 3) {
      const length = Math.hypot(mesh.normals[i], mesh.normals[i+1], mesh.normals[i+2]);
      assert.ok(Math.abs(length-1) < 1e-3, mesh.key);
    }
    const words = mesh.attrs?.aAppearance?.array;
    if (!words) continue;
    for (let i = 0; i < words.length/4; i++)
      if ((words[i*4] & (RICH_REVEAL_FRONT | RELIEF_BACK)) === (RICH_REVEAL_FRONT | RELIEF_BACK)) panes++;
  }
  assert.ok(panes > 0);
});

test('tiles without a load eye are not built', () => {
  const built = [];
  buildBuildings(street(), { detail:2, streamedFacadeRelief:true, nearWindowReveals:true, quality:'high',
    heroDetail:true, onWindowSurround() { built.push(1); } });
  assert.equal(built.length, 0);
});

test('openings beyond the detail radius use plainer sections', () => {
  assert.ok(HERO_DETAIL_RADIUS < HERO_RADIUS);
  const f = { key:'bld.facade', seed:.31, style:STYLE.LISBOA_BAIXA_CHIADO, arch:ARCH.POMBALINE_BLOCK, ground:4.5,
    floor:3.6, balcony:true, profile:{ balcony:{ type:'iron' } }, appearance:[0,0,0,0] };
  const wall = { a:[0,0], b:[60,0], length:60, bottom:0, ha:20, hb:20 };
  const openings = [{ kind:'window', storey:1, x0:3, x1:4.3, z0:4.6, z1:7.2, bay:.5 },
    { kind:'window', storey:1, x0:55, x1:56.3, z0:4.6, z1:7.2, bay:.5 }];
  const hero = heroOpenings(f, wall, [.7,.65,.55], [3.6,-5]);
  const count = o => { let n = 0; hero.emit(o, openings, () => n++); return n; };
  const near = count(openings[0]), far = count(openings[1]);
  assert.ok(near > 2*far && far > 50, `${near} near, ${far} far`);
  const points = [];
  hero.emit(openings[0], openings, (...corners) => points.push(...corners.slice(0, 4).flat(), ...corners[4]));
  assert.ok(points.every(Number.isFinite));
});
