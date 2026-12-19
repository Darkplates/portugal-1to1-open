import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { NO_GROUND_ACCESS, profileRows, ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { INLAND_FINISH, inlandSettlements } from '../../client/buildings/inland-towns.js';
import { PERIOD_FRONT } from '../../client/buildings/period-fronts.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildingStyleProfile } from '../../shared/archetypes.js';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { building } from './fixture.js';

const cameraFile = 'tools/qa/cameras/polish-w340-r20.json';
const hasTiles = existsSync('data/tiles-v10/manifest.json');
const build = (tile, options) => buildBuildings(tile, {detail:1, quality:'high', infillPlan:[], ...options});
const previous = (tile, options) => build(tile, {inlandTowns:false, ...options});
const triangles = meshes => meshes.reduce((sum,m) => sum + m.indices.length/3,0);
const mesh = (meshes,key) => meshes.find(m=>m.key===key);
const marked = (m,v) => (m.attrs.aAppearance.array[4*v+2] & INLAND_FINISH) === INLAND_FINISH;
const views = file => JSON.parse(readFileSync(file,'utf8'));

function houseAt(name, changes) {
  const {style,code,e,n} = inlandSettlements.find(s=>s.name===name);
  const home = building({id:391,style,caop:{municipalityCode:code}, archetype:ARCH.TERRACED_HOUSE,
    levels:2,height:7.6,roofHeight:1.75,flags:BF.HEIGHT_ESTIMATED,roofShape:ROOF.GABLED,
    groundZ:20,baseZ:20,ring:Float32Array.of(123,125,137,125,137,134,123,134), ...changes});
  return {zone:ZONE.MAINLAND,level:0,size:512,originX:e-130,originY:n-130,
    roads:[],terrain:{n:2,heights:Float32Array.of(20,20,20,20)},buildings:[home]};
}

test('the facade pass is deterministic and keeps wall positions, storeys and ground anchors', () => {
  for (const [town, region] of [['montalegre',STYLE.TRAS_OS_MONTES],['guarda',STYLE.BEIRA_GRANITE],
    ['covilha',STYLE.BEIRA_GRANITE],['serpa',STYLE.ALENTEJO_WHITE]]) {
    const tile = houseAt(town,{levels:1,height:4.7,roofHeight:1.4});
    const a=previous(tile), b=build(tile), facade=mesh(b,'bld.facade'), old=mesh(a,'bld.facade');
    assert.equal(tile.buildings[0].style,region);
    assert.ok(marked(facade,0),town);
    assert.deepEqual(facade.positions,old.positions);
    assert.deepEqual(facade.indices,old.indices);
    for (const key of ['aFloorH','aRoofline','aSeedGrade'])
      assert.deepEqual(facade.attrs[key],old.attrs[key],key);
    if (region === STYLE.TRAS_OS_MONTES) {
      assert.equal(facade.attrs.aFinish.array[0] & 15,MAT.SCHIST);
      assert.equal(old.attrs.aFinish.array[0] & 15,MAT.GRANITE);
    } else if (region === STYLE.BEIRA_GRANITE) {
      assert.equal(facade.attrs.aFinish.array[0] & 15,MAT.PLASTER);
      assert.ok(facade.attrs.aAppearance.array[1] & PERIOD_FRONT);
      if (town==='covilha') {
        const profile = buildingStyleProfile(ARCH.TERRACED_HOUSE,region);
        assert.equal(facade.attrs.aAppearance.array[0],profileRows.get(profile));
      }
    } else assert.deepEqual(facade.attrs.aFinish,old.attrs.aFinish);
    assert.deepEqual(build(tile),b);
    for (const options of [{detail:0},{detail:2},{quality:'low'}])
      assert.deepEqual(build(tile,options),previous(tile,options));
    assert.deepEqual(build({...tile,level:1}),previous({...tile,level:1}));
  }
});

test('coded dates and explicit OSM uses and colours protect modern and special plots', () => {
  for (const changes of [
    {landmark:'site'}, {flags:BF.PART}, {flags:BF.OUTLINE_HAS_PARTS}, {flags:BF.UNDERGROUND},
    {archetype:ARCH.CIVIC}, {archetype:ARCH.MODERN_APARTMENT,levels:4}, {minHeight:2},
    {archetype:ARCH.PALACE}, {appearanceEra:'1990+'}, {material:MAT.AZULEJO},
    {facadeColor:0x9e8d76}, {tags:{start_date:'1974'}}, {tags:{building:'warehouse'}},
    {tags:{historic:'monument'}}, {tags:{amenity:'school'}}, {tags:{'building:material':'brick'}},
    {tags:{'building:colour':'#71859a'}}, {caop:{municipalityCode:'0000'}},
  ]) {
    const tile=houseAt('guarda',changes);
    assert.deepEqual(build(tile),previous(tile),JSON.stringify(changes));
  }
  const high = houseAt('serpa',{levels:3,height:10.4,tags:{height:'10.4','building:levels':'3'}});
  assert.deepEqual(build(high),previous(high));
});

test('authored masonry and roofs retain their material, footprint, height and roof structure', () => {
  const tile=houseAt('miranda-do-douro',{levels:1,height:5.1,material:MAT.SCHIST,roofColor:0x705952,
    tags:{building:'house','building:material':'schist','roof:material':'metal','roof:shape':'gabled','roof:height':'1.75'}});
  const a=previous(tile), b=build(tile);
  assert.deepEqual(b,a);
  const tagged=houseAt('miranda-do-douro',{levels:1,height:5.1,
    tags:{building:'house','roof:material':'slate','roof:shape':'gabled','roof:height':'1.75'}});
  const home=tagged.buildings[0];
  const slate=mesh(build(tagged),'bld.roof.tile');
  assert.deepEqual(slate.positions,mesh(previous(tagged),'bld.roof.tile').positions);
  assert.ok(slate.attrs.aRoofDetail.array.some(value=>value & ROOF_SURFACE.slate));
  home.tags['roof:material']='tiles';
  const clay=mesh(build(tagged),'bld.roof.tile');
  assert.deepEqual(clay.positions,slate.positions);
  assert.ok(!clay.attrs.aRoofDetail.array.some(value=>value & ROOF_SURFACE.slate));
});

test('the inland finish leaves a town-front ground door and roof details intact', () => {
  const seed = Array.from({length:500},(_,i)=>i).find(i=>hash32(i,0x76617261)%100<44);
  const tile=houseAt('montalegre',{seed});
  const options={periodFronts:false,houses:false,roofFlight:false};
  const a=previous(tile,options), b=build(tile,options);
  const roof=mesh(b,'bld.roof.tile'), old=mesh(a,'bld.roof.tile');
  assert.deepEqual(roof.positions,old.positions);
  assert.deepEqual(roof.indices,old.indices);
  const flags=mesh(b,'bld.facade').attrs.aFlags.array;
  assert.deepEqual(flags,mesh(a,'bld.facade').attrs.aFlags.array);
  assert.ok(flags.some(value=>(value & NO_GROUND_ACCESS)===0));
});

test('the 16 absolute daytime views cover each settlement and have clear terrain and building poses', {skip:!hasTiles}, () => {
  const poses=views(cameraFile), world=createWorld(tileReader('data/tiles-v10'));
  assert.equal(poses.length,16);
  assert.deepEqual(new Set(poses.map(p=>p.name.replace(/-(street|aerial)$/,''))),
    new Set(inlandSettlements.map(s=>s.name)));
  assert.equal(poses.filter(p=>p.name.endsWith('-aerial')).length,3);
  for (const p of poses) {
    const ground=world.ground(0,...project(0,p.lon,p.lat));
    const height=p.h-ground.h;
    assert.equal(p.eye,undefined,p.name);
    assert.ok(p.time>=10 && p.time<=16 && !ground.water,p.name);
    assert.ok(p.name.endsWith('-aerial') ? height>=55 && height<=92 && p.pitch<-.5 :
      height>=1.55 && height<=2.4,p.name);
    assert.equal(checkPose(world,p).before.bad,false,p.name);
  }
});

test('round 20 cell budgets against round 19 retain draw groups and far buffers', {skip:!hasTiles}, t => {
  const read=tileReader('data/tiles-v10'), budgets=new Map();
  for (const p of views(cameraFile)) {
    const [x,y]=tileOf(0,...project(0,p.lon,p.lat));
    const cell=`0/${x}/${y}`;
    if(budgets.has(cell)) continue;
    const tile=styleRuralBuildings(read(0,x,y)), neighbours=[];
    for (let dx=-1;dx<=1;dx++) for (let dy=-1;dy<=1;dy++) if(dx||dy) {
      const neighbour=read(0,x+dx,y+dy);
      if(neighbour) neighbours.push(neighbour);
    }
    const a=previous(tile,{neighbours}), b=build(tile,{neighbours});
    assert.deepEqual(b.map(m=>m.key),a.map(m=>m.key),cell);
    assert.deepEqual(build(tile,{neighbours,detail:0}),previous(tile,{neighbours,detail:0}),cell);
    const oldTriangles=triangles(a), newTriangles=triangles(b);
    assert.ok(newTriangles>=oldTriangles && newTriangles<=oldTriangles*1.05,cell);
    const roots=mesh(b,'bld.facade');
    let markedVertices=0;
    for(let i=0;i<roots.positions.length/3;i++) if(marked(roots,i)) markedVertices++;
    const result={view:p.name,cell,oldTriangles,newTriangles,drawCalls:b.length,markedVertices};
    budgets.set(cell,result);
    t.diagnostic(JSON.stringify(result));
  }
  assert.ok([...budgets.values()].every(row=>row.markedVertices>0));
});

test('round 19 coastal and island cells render byte-identically', {skip:!hasTiles}, () => {
  const read=tileReader('data/tiles-v10'), seen=new Set();
  for(const p of [...views('tools/qa/cameras/polish-w340-r19.json'),...views('test/buildings/r19/extra-cameras.json')]) {
    const zone=zoneForLonLat(p.lon,p.lat), [x,y]=tileOf(0,...project(zone,p.lon,p.lat));
    const key=`${zone}/${x}/${y}`;
    if(seen.has(key)) continue;
    seen.add(key);
    const tile=styleRuralBuildings(read(zone,x,y));
    assert.deepEqual(build(tile),previous(tile),p.name);
  }
});
