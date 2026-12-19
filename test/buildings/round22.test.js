import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { NO_GROUND_ACCESS, PROFILES } from '../../client/buildings/appearance.js';
import { alentejoTrim, INLAND_FINISH, inlandSettlements } from '../../client/buildings/inland-towns.js';
import { METRO_MASK } from '../../client/buildings/metro-apartments.js';
import { NORTH_WALL, surveyPlaces } from '../../client/buildings/regional-roofscapes.js';
import { ARCH, BF, LC, MAT, PLACE, ROAD, STYLE } from '../../shared/enums.js';
import { building } from './fixture.js';
import { babeStairCamera, cameraCell, geometry, round20Cameras, stairFixture, triangles } from './round22-scene.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

const facade = meshes => meshes.find(m=>m.key==='bld.facade');
const close = (actual,expected,tolerance=.001) => assert.ok(Math.abs(actual-expected)<tolerance,`${actual} vs ${expected}`);
const hasTiles = existsSync('data/tiles-v10/manifest.json');
const controlCounts = [9894,3455,9478,13825,23727,4261,21287,6773,6773,5371,36272,23066,23066,7524,1902,36645];
const noStreetStairs = new Set(['braganca-street','miranda-do-douro-street','chaves-street','vila-real-street']);

function assertOpeningClearance(wall, start, end, site) {
  const {edge,u,width} = site;
  const {positions:p,attrs:a} = wall;
  const edgeVertex = [...new Set(wall.indices.subarray(start,end))].find(v =>
    Math.hypot(p[v*3]-edge.a[0],p[v*3+2]+edge.a[1]) < .02 &&
    Math.abs(a.aWallW.array[v]-edge.len) < .02 && wall.uvs[v*2] < .02);
  assert.notEqual(edgeVertex,undefined,'find the original bearing wall and its opening attributes');
  const vertex = edgeVertex;
  const span = a.aWallW.array[vertex], seed = a.aSeedGrade.array[vertex*3]/65536;
  const columns = Math.max(1,Math.floor(span/a.aBayW.array[vertex]+.5));
  assert.ok(columns>=2,'the bearing wall has existing openings');
  const pitch = span/columns, profile = PROFILES[a.aAppearance.array[vertex*4]];
  const entry = Math.min(columns-1,Math.floor(columns*(.34+seed*.32)));
  const frac = x => x-Math.floor(x);
  for (let column=0;column<columns;column++) {
    const x=frac(column*.1031), y=frac(seed*39*.1031);
    const h=x*(y+33.33)+y*(x+33.33)+x*(x+33.33);
    const shift=profile.bays.rhythm==='irregular' ? (frac((x+y+2*h)*(x+h))-.5)*.15 : 0;
    const centre=(column+.5-shift)*pitch;
    const upperScale=profile.decoration.includes('minho-town') ? 1.14 : 1;
    const opening=Math.max(profile.window.width*pitch*upperScale/2,column===entry ? Math.min(.24*pitch,.57) : 0);
    assert.ok(Math.abs(centre-u)>width/2+opening+.03,`unobstructed original opening ${column}`);
  }
}

test('a hamlet house receives an open, ground-seated flight and a door between independent window bays', () => {
  const tile = stairFixture();
  const result = geometry(tile), before = geometry(tile,{inlandTowns:false});
  assert.equal(result.stairs.length,1);
  assert.deepEqual(geometry(tile),result);
  const [{site,key,first,end}] = result.stairs;
  assert.ok(site.open);
  assert.ok(site.width>=1 && site.width<=1.2 && site.landing>=1.15);
  assert.ok(site.doorWidth>=.75 && site.doorHeight>=1.8);
  const wall = facade(result.meshes), control = facade(before.meshes);
  assert.deepEqual(wall,control,'emitting the stairs must leave the opening grid byte-identical');
  assert.equal(wall.attrs.aFlags.array[0] & NO_GROUND_ACCESS,0);
  const deck = tile.buildings[0].groundZ + wall.attrs.aGroundFloorH.array[0] - .045;
  close(site.deck,deck);
  close(site.foot,20);
  // The actual facade has two window columns, with a ground entrance in
  // the right bay. Reserve the entire reach of either opening at any row.
  const profile = PROFILES[wall.attrs.aAppearance.array[0]];
  const pitch = wall.attrs.aWallW.array[0]/2;
  assert.ok(wall.attrs.aWallW.array[0]/wall.attrs.aBayW.array[0] >= 1.5);
  const windowReach = (profile.window.width/2+.075)*pitch;
  const doorReach = .57+.075*pitch;
  assert.ok(site.u-site.width/2 > pitch*.5+windowReach);
  assert.ok(site.u+site.width/2 < pitch*1.5-Math.max(windowReach,doorReach));
  const mesh = result.meshes.find(m=>m.key===key);
  const stairVertices = mesh.indices.subarray(first,end);
  const points = [];
  for (const index of new Set(stairVertices)) {
    const [x,z,y] = mesh.positions.subarray(index*3,index*3+3);
    const dx=x-site.edge.a[0], dy=-y-site.edge.a[1];
    points.push({along:dx*site.edge.ux+dy*site.edge.uy,out:dx*site.edge.uy-dy*site.edge.ux,z});
  }
  const flight = points.filter(p=>p.out>=site.landing-.001);
  close(Math.max(...flight.map(p=>p.along))-Math.min(...flight.map(p=>p.along)),site.width);
  const lower = flight.filter(p=>p.out>1.3 && p.out<2);
  assert.ok(lower.length>0 && lower.every(p=>p.z>site.foot+1.5),'the flight has open air below it');
  const treads = new Set(flight.filter(p=>p.z>=site.foot+site.rise-.001 && p.z<=site.deck+.001)
    .map(p=>p.z.toFixed(3)));
  assert.ok(treads.size>=site.steps);
  assert.ok(points.some(p=>p.out<.09 && p.z>=site.deck+site.doorHeight-.001));
  assert.ok(points.some(p=>Math.abs(p.out-site.run)<.001 && Math.abs(p.z-site.foot)<.02));
});

test('a full street row, tight bays, mapped doors, roads and unsuitable grades each block a stair', () => {
  const blocked = [
    stairFixture({archetype:ARCH.TERRACED_HOUSE}),
    stairFixture({tags:{entrance:'yes'}}),
    stairFixture({flags:BF.HAS_SHOPS}),
    stairFixture({ring:Float32Array.of(245,253,249.65,253,249.65,257.1,245,257.1)}),
    {...stairFixture(),points:stairFixture().points.map(p=>({...p,attr:PLACE.TOWN}))},
    {...stairFixture(), roads:[{cls:ROAD.RESIDENTIAL,width:8,flags:0,pts:Float32Array.of(235,250,260,250)},
      {cls:ROAD.RESIDENTIAL,width:8,flags:0,pts:Float32Array.of(235,260,260,260)}]},
    {...stairFixture(), terrain:{n:2,heights:Float32Array.of(16,16,16,16)}},
  ];
  const attached = stairFixture();
  attached.buildings.push(
    building({id:42,ring:Float32Array.of(241,253,245,253,245,257.1,241,257.1)}),
    building({id:43,ring:Float32Array.of(251.4,253,255.4,253,255.4,257.1,251.4,257.1)}));
  blocked.push(attached);
  for (const [index,tile] of blocked.entries())
    assert.deepEqual(geometry(tile).stairs,[],`blocked case ${index}`);
});

test('inland trim reserves about one third for the three painted colours without Metro or island markers', () => {
  const style = STYLE.ALENTEJO_WHITE;
  const {e,n,code} = inlandSettlements.find(s=>s.name==='elvas');
  const tile = {...stairFixture(),originX:e-256,originY:n-256};
  tile.buildings.length = 384;
  const counts = [0,0,0,0];
  for (let i=0; i<384; i++) {
    const x=8+(i%24)*20,y=8+Math.floor(i/24)*16;
    tile.buildings[i] = building({id:1000+i,style,flags:0,levels:1,height:4,roofHeight:1.2,
      archetype:ARCH.DETACHED_HOUSE,caop:{municipalityCode:code},
      groundZ:20,baseZ:20,ring:Float32Array.of(x,y,x+8,y,x+8,y+6,x,y+6)});
  }
  const ranges = [];
  const result = geometry(tile,{onGeometry(b,key,start) { if (key==='bld.facade') ranges.push({b,start}); }});
  const wall = facade(result.meshes);
  assert.equal(ranges.length,384);
  for (const {b,start} of ranges) {
    const word = wall.attrs.aAppearance.array[wall.indices[start]*4+2];
    assert.equal(word & INLAND_FINISH,INLAND_FINISH);
    assert.equal(word & (METRO_MASK | 16 | 7),0);
    const index = ((word >> 3) & 1) + ((word >> 4) & 2);
    assert.equal(index,alentejoTrim(b.seed));
    counts[index]++;
  }
  assert.ok(counts[0]/384>.61 && counts[0]/384<.72);
  assert.ok(counts.slice(1).every(n=>n>8));
  assert.ok(counts[3]/384<.10);
});

test('the Round 21 Minho farmhouse path uses the same open, opening-aware flight', () => {
  const amarante=surveyPlaces.find(s=>s.name==='amarante');
  const tile=stairFixture({style:STYLE.MINHO_GRANITE,archetype:ARCH.RURAL_HOUSE,
    caop:{municipalityCode:amarante.code}},480);
  tile.originX=amarante.e+280; tile.originY=amarante.n-256;
  tile.landcover={n:8,cls:new Uint8Array(64).fill(LC.FARMLAND)};
  const ranges=[];
  const opts={houses:false,onGeometry(b,key,start,end) {
    if(b.id===391 && key==='bld.facade') ranges.push({start,end});
  }};
  const result=geometry(tile,opts);
  assert.equal(result.stairs.length,1);
  const {site}=result.stairs[0];
  assert.ok(site.open);
  assert.ok(site.width>=1 && site.width<=1.2);
  assert.deepEqual(geometry(tile,{houses:false,regionalRoofscapes:false}).stairs,[]);
  const wall=facade(result.meshes), [{start,end}]=ranges;
  assert.ok(wall.attrs.aAppearance.array[wall.indices[start]*4+3]&NORTH_WALL);
  assertOpeningClearance(wall,start,end,site);
  tile.buildings[0].tags={entrance:'yes'};
  assert.deepEqual(geometry(tile,{houses:false}).stairs,[]);
});

test('the real Babé house has a clear opening grid and a stair within the cell draw budget', {skip:!hasTiles}, t => {
  const {tile,neighbours,cell}=cameraCell(babeStairCamera);
  const owners=[];
  const result=geometry(tile,{neighbours,onGeometry(b,key,start,end) {
    if(b.id===233106834 && key==='bld.facade') owners.push({start,end});
  }});
  assert.equal(cell,'0/243/469');
  assert.equal(result.stairs.length,1);
  assert.equal(result.stairs[0].building.id,233106834);
  const {site}=result.stairs[0];
  assert.ok(site.open && site.width>=1 && site.width<=1.2);
  const wall=facade(result.meshes), [{start,end}]=owners;
  assertOpeningClearance(wall,start,end,site);
  const before=geometry(tile,{neighbours,inlandTowns:false});
  assert.deepEqual(facade(before.meshes),wall);
  assert.deepEqual(result.meshes.map(m=>m.key),before.meshes.map(m=>m.key));
  assert.ok(triangles(result.meshes)<=triangles(before.meshes)*1.05);
  assert.ok(triangles(result.meshes)<=8710*1.05,'respect the original Round 21 cell budget');
  t.diagnostic(`Babé ${triangles(before.meshes)} -> ${triangles(result.meshes)} triangles`);
});

test('all unchanged Round 20 cameras meet the Round 21 budgets and the four urban cells contain zero stairs', {skip:!hasTiles}, t => {
  assert.equal(round20Cameras.length,16);
  const seen = new Map();
  for (const [index,camera] of round20Cameras.entries()) {
    const {tile,neighbours,cell} = cameraCell(camera);
    let result = seen.get(cell);
    if (!result) {
      result = geometry(tile,{neighbours});
      seen.set(cell,result);
      assert.deepEqual(geometry(tile,{neighbours}),result,camera.name);
    }
    const actual = triangles(result.meshes);
    assert.ok(actual <= controlCounts[index]*1.05,camera.name);
    assert.equal(result.meshes.length,[11,12,14].includes(index) ? 3 : 4,camera.name);
    if (noStreetStairs.has(camera.name)) {
      assert.deepEqual(result.stairs,[],`${camera.name} covers all stair emitters in ${cell}`);
      const flags = facade(result.meshes).attrs.aFlags.array;
      assert.ok(flags.some(f=>(f & NO_GROUND_ACCESS)===0),camera.name+' retains ground entrances');
    }
    t.diagnostic(`${camera.name} ${cell} ${controlCounts[index]} -> ${actual} triangles`);
  }
});

test('Trás-os-Montes suppresses domestic facade ceramics while Minho and protected buildings retain them', () => {
  for (const [style,flags,expected] of [
    [STYLE.TRAS_OS_MONTES,0,MAT.GRANITE],
    [STYLE.TRAS_OS_MONTES,BF.PART,MAT.AZULEJO],
    [STYLE.MINHO_GRANITE,0,MAT.AZULEJO],
  ]) {
    const result = geometry(stairFixture({style,flags,material:MAT.AZULEJO}),{houses:false,historicRowFinishes:false});
    const wall = facade(result.meshes);
    assert.equal(wall.attrs.aFinish.array[0],expected);
    if (expected===MAT.GRANITE) {
      assert.equal(wall.attrs.aAppearance.array[1]&256,0);
      assert.equal(wall.attrs.aAppearance.array[3]&7,0);
    }
  }
});
