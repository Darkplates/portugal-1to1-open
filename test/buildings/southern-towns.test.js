import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { TOWN_SASH_FINISH } from '../../client/buildings/appearance.js';
import { SOUTHERN_TOWN } from '../../client/buildings/southern-towns.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { building } from './fixture.js';

// Compare the original southern-town module while independently exercising
// the later Olhão roofscape and its mesh budget in the Round 25 suite.
const current = (tile, options) => buildBuildings(tile, {
  detail:1, quality:'high', infillPlan:[], olhaoRoofscape:false, ...options,
});
const previous = (tile, options) => current(tile, {southernTowns:false, ...options});
const marked = (mesh, i) => (mesh.attrs.aAppearance.array[4*i+2] & 15376) === (15360 | SOUTHERN_TOWN);
const triangles = buffers => buffers.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
const mesh = (buffers, key) => buffers.find(m => m.key === key);
const json = path => JSON.parse(readFileSync(path));

function townFixture(zone, style, code, lon, lat, changes = {}) {
  const [e,n] = project(zone,lon,lat);
  const home = building({style,caop:{municipalityCode:code},archetype:ARCH.TERRACED_HOUSE,
    levels:2, flags:BF.HEIGHT_ESTIMATED, roofHeight:2.2, height:8.6,
    ring:Float32Array.of(32,32,44,32,44,40,32,40), ...changes});
  return {zone,level:0,size:512,originX:e-38,originY:n-36,roads:[],
    terrain:{n:2,heights:Float32Array.of(18,30,18,30)},buildings:[home]};
}

test('Madeira and Azorean masonry follows measured grade and keeps the previous shell and opening grid', () => {
  for (const [zone,style,code,lon,lat] of [
    [ZONE.MADEIRA,STYLE.MADEIRA,'3103',-16.9182,32.6558],
    [ZONE.AZORES_C,STYLE.AZORES,'4701',-28.6287,38.5345],
  ]) {
    const tile = townFixture(zone,style,code,lon,lat);
    const a = previous(tile), b = current(tile);
    const before = mesh(a,'bld.facade'), after = mesh(b,'bld.facade');
    assert.deepEqual(after.positions,before.positions);
    assert.deepEqual(after.indices,before.indices);
    for (const key of ['aFloorH','aRoofline','aSeedGrade','aFinish'])
      assert.deepEqual(after.attrs[key],before.attrs[key],key);
    const grade = after.attrs.aSeedGrade.array;
    assert.ok(grade.some((v,i)=>i%3===1 && v<32768 && v!==grade[i+1]));
    for (let i=0;i<after.positions.length/3;i++) {
      assert.ok(marked(after,i));
      const {array} = after.attrs.aAppearance;
      assert.ok(array[4*i+1] & TOWN_SASH_FINISH);
      assert.equal(array[4*i+1] & ~TOWN_SASH_FINISH,before.attrs.aAppearance.array[4*i+1] & ~TOWN_SASH_FINISH);
      assert.equal(array[4*i+3],before.attrs.aAppearance.array[4*i+3]);
    }
    assert.deepEqual(current(tile,{islandPolish:false}).map(m=>m.positions),
      previous(tile,{islandPolish:false}).map(m=>m.positions));
    assert.deepEqual(current(tile,{detail:0}),previous(tile,{detail:0}));
    assert.deepEqual(current(tile,{detail:2}),previous(tile,{detail:2}));
    assert.deepEqual(current(tile),b);
  }
});

test('authored finishes, modern uses and protected footprints retain their rendering', () => {
  for (const changes of [
    {landmark:'site'}, {flags:BF.PART}, {flags:BF.OUTLINE_HAS_PARTS}, {minHeight:2},
    {material:MAT.AZULEJO}, {material:MAT.BASALT}, {appearanceEra:'1990+'},
    {archetype:ARCH.CHAPEL}, {name:'Império do Espírito Santo'},
    {tags:{start_date:'1974'}}, {tags:{building:'warehouse'}},
    {caop:{municipalityCode:'4301'}},
  ]) {
    const tile = townFixture(ZONE.AZORES_C,STYLE.AZORES,'4701',-28.6287,38.5345,changes);
    assert.deepEqual(current(tile),previous(tile),JSON.stringify(changes));
  }
  const tagged = townFixture(ZONE.MADEIRA,STYLE.MADEIRA,'3103',-16.9182,32.6558,{
    facadeColor:0x597cbe, roofColor:0x7d8c91, tags:{'roof:material':'metal'},
  });
  assert.deepEqual(current(tagged),previous(tagged));
  const retail = townFixture(ZONE.MAINLAND,STYLE.ALGARVE,'0807',-8.6741,37.1017,{
    archetype:ARCH.MODERN_APARTMENT, levels:4, flags:BF.HAS_SHOPS,
  });
  assert.deepEqual(current(retail),previous(retail));
});

test('Madeira uses the existing shell for compact apartments on a grade cut', () => {
  const tile = townFixture(ZONE.MADEIRA,STYLE.MADEIRA,'3103',-16.9182,32.6558,{
    archetype:ARCH.MODERN_APARTMENT, roofShape:ROOF.FLAT, roofHeight:0, baseZ:17, groundZ:20,
  });
  const a = previous(tile), b = current(tile);
  const facade = mesh(b,'bld.facade');
  assert.ok(marked(facade,0));
  assert.deepEqual(facade.positions,mesh(a,'bld.facade').positions);
  assert.deepEqual(mesh(a,'bld.roof.flat'),mesh(b,'bld.roof.flat'));
  tile.buildings[0].baseZ = 20;
  assert.deepEqual(current(tile),previous(tile),'an otherwise identical level building is outside the hillside treatment');
});

test('Olhão mirantes retain a seated cube and guard, with a forward-facing access door', () => {
  const tile = townFixture(ZONE.MAINLAND,STYLE.ALGARVE,'0810',-7.8424,37.0253,{roofShape:ROOF.FLAT,roofHeight:0});
  const [home] = tile.buildings;
  for (let id=1; ;id++) {
    const seed = hash32(id);
    if (hash32(seed,0x6d697261)%100 >= 13) continue;
    Object.assign(home,{id,seed});
    break;
  }
  const a = mesh(previous(tile),'bld.roof.flat'), b = mesh(current(tile),'bld.roof.flat');
  assert.equal((b.indices.length-a.indices.length)/3,4);
  const [bottom,top] = [home.groundZ+home.height-.95,home.groundZ+home.height-.95+2.25];
  const door = [];
  for (let i=0;i<b.positions.length/3;i++) {
    const [x,y,z] = b.positions.subarray(i*3,i*3+3);
    if (x<38.34 || x>40.54 || z> -32.63 || z< -34.34) continue;
    assert.ok(y>=bottom-.021 && y<=top+.00001);
    if (Math.abs(y-bottom-1.6)<.00001) door.push(i);
  }
  assert.equal(door.length,4);
  for (const i of door) {
    assert.ok(b.normals[3*i+2] >= .9,'the door faces the terrace front');
    assert.ok(b.positions[3*i+2] >= -32.66 && b.positions[3*i+2] <= -32.64);
  }
});

test('compact Tavira hips gain two room ridges within the measured crown and eave', () => {
  const tile = townFixture(ZONE.MAINLAND,STYLE.ALGARVE,'0814',-7.6505,37.1263,{
    ring:Float32Array.of(34,33,42.15,33,42.15,39.6,34,39.6),
  });
  const [home] = tile.buildings;
  tile.buildings.push(...Array.from({length:31},(_,i)=>building({
    id:100+i,archetype:ARCH.GARAGE_SHED,style:STYLE.ALGARVE,
    ring:Float32Array.of(90+i*7,60,95+i*7,60,95+i*7,65,90+i*7,65),
  })));
  const heights = (build,owner) => {
    let span;
    const batch = mesh(build(tile,{onGeometry(b,key,start,end) {
      if (b.id === owner.id && key === 'bld.roof.tile') span ??= [start,end];
    }}),'bld.roof.tile');
    const roof = [...new Set(batch.indices.subarray(...span))].map(i=>[...batch.positions.subarray(i*3,i*3+3)]);
    const high = Math.max(...roof.map(p=>p[1]));
    return { roof,high,crowns:roof.filter(p=>Math.abs(p[1]-high)<.00001).map(p=>p[0]) };
  };
  const a = heights(previous,home), b = heights(current,home);
  assert.ok(b.roof.length>a.roof.length);
  assert.equal(a.high,b.high);
  assert.ok(b.crowns.some(x=>x<38) && b.crowns.some(x=>x>39));
  assert.deepEqual(mesh(previous(tile),'bld.facade').positions,mesh(current(tile),'bld.facade').positions);
  home.tags = {'roof:shape':'hipped','roof:height':'2.2'};
  assert.deepEqual(heights(previous,home),heights(current,home));
});

test('the 16 main and two supplemental views use absolute daytime elevations and clear poses', {
  skip:!existsSync('data/tiles-v10/manifest.json'),
}, () => {
  const main = json('tools/qa/cameras/polish-w340-r19.json');
  const extra = json('test/buildings/r19/extra-cameras.json');
  const world = createWorld(tileReader('data/tiles-v10'));
  assert.equal(main.length,16);
  assert.deepEqual(extra.map(c=>c.name),['angra-street','angra-aerial']);
  const names = new Set();
  for (const [i,c] of [...main,...extra].entries()) {
    const zone = zoneForLonLat(c.lon,c.lat), [e,n] = project(zone,c.lon,c.lat);
    const {h,water} = world.ground(zone,e,n);
    const aerial = i%2 === 1;
    assert.equal(c.eye,undefined,c.name);
    assert.equal(c.name.endsWith(aerial ? '-aerial' : '-street'),true,c.name);
    assert.ok(!water && Number.isFinite(c.h) && c.time >= 10 && c.time <= 16,c.name);
    assert.ok(aerial ? c.h-h >= 50 && c.h-h <= 110 : c.h-h >= 1.5 && c.h-h <= 3.1,c.name);
    assert.equal(checkPose(world,c).before.bad,false,c.name);
    if (aerial) {
      assert.equal(c.name.replace(/-aerial$/,'-street'),[...main,...extra][i-1].name);
      assert.ok(c.pitch < -.5,c.name);
    }
    names.add(c.name);
  }
  assert.equal(names.size,18);
});

test('settlement cells retain draw groups, far buffers, plinth flags and the roof budget', {
  skip:!existsSync('data/tiles-v10/manifest.json'),
}, t => {
  const read = tileReader('data/tiles-v10'), seen = new Map(), changed = new Set();
  const poses = [...json('tools/qa/cameras/polish-w340-r19.json'),...json('test/buildings/r19/extra-cameras.json')];
  for (const c of poses) {
    const z = zoneForLonLat(c.lon,c.lat), [x,y] = tileOf(0,...project(z,c.lon,c.lat));
    const key = [z,x,y].join('/');
    const town = c.name.replace(/-(street|aerial)$/,'');
    let result = seen.get(key);
    if (!result) {
      const tile = styleRuralBuildings(read(z,x,y));
      const apartments = [];
      const a = previous(tile), b = current(tile,{onGeometry(owner,key,i) {
        if (key === 'bld.facade' && owner.archetype === ARCH.MODERN_APARTMENT) apartments.push(i);
      }});
      const facade = mesh(b,'bld.facade'), old = mesh(a,'bld.facade');
      let marks = 0;
      for (let i=0;i<facade.positions.length/3;i++) {
        const index = i*4;
        if (!marked(facade,i)) continue;
        marks++;
        assert.equal(facade.attrs.aAppearance.array[index+3],old.attrs.aAppearance.array[index+3],key);
        assert.equal(facade.attrs.aAppearance.array[index+1]&~TOWN_SASH_FINISH,
          old.attrs.aAppearance.array[index+1]&~TOWN_SASH_FINISH,key);
      }
      assert.deepEqual(a.map(m=>m.key),b.map(m=>m.key),key);
      assert.deepEqual(current(tile,{detail:0}),previous(tile,{detail:0}),key);
      assert.ok(triangles(b)<=triangles(a)*1.05,key);
      result = { before:triangles(a),after:triangles(b),drawGroups:b.length,marked:marks,
        hillsideApartments:apartments.filter(i=>marked(facade,facade.indices[i])).length };
      seen.set(key,result);
    }
    if (result.marked) changed.add(town);
    t.diagnostic(JSON.stringify({town,key,...result}));
  }
  assert.equal(changed.size,9);
  assert.ok([...seen].some(([key,result])=>key.startsWith('1/') && result.hillsideApartments>0));
});

test('Round 18 metropolitan tiles retain all buffers with the southern module enabled', {
  skip:!existsSync('data/tiles-v10/manifest.json'),
}, () => {
  const read = tileReader('data/tiles-v10'), checked = new Set();
  for (const c of json('tools/qa/cameras/polish-w340-r18.json')) {
    const [x,y] = tileOf(0,...project(ZONE.MAINLAND,c.lon,c.lat));
    const key = [x,y].join('/');
    if (checked.has(key)) continue;
    checked.add(key);
    const tile = read(ZONE.MAINLAND,x,y);
    assert.deepEqual(current(tile),previous(tile),c.name);
  }
});
