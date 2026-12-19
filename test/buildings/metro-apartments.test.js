import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ARCH, BF, MAT, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { PATTERN_COUNT } from '../../client/buildings/appearance.js';
import { METRO, METRO_MASK, METRO_MOTIF, METRO_SHOPS, METRO_GARAGE, METRO_PLAIN, METRO_BITS,
  metroApartment, metroFront, metroWallCode, metroRoof, metroGLSL } from '../../client/buildings/metro-apartments.js';
import { beltGLSL } from '../../client/buildings/suburban-belts.js';
import { coastGLSL } from '../../client/buildings/coast-housing.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { building } from './fixture.js';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

const apartment = extra => building({
  archetype: ARCH.MODERN_APARTMENT, style: STYLE.LISBOA_MODERN, flags:0,
  roofShape: ROOF.FLAT, roofHeight:0, baseZ:20, groundZ:20, seed:415031,
  height:24, levels:8, tags:{building:'apartments',start_date:'1983'},
  caop:{municipalityCode:'1115'}, ...extra,
});
const geometry = {
  finish:{arch:ARCH.MODERN_APARTMENT, key:'bld.facade', appearance:[0,0,0,0], rawSeed:421111, material:MAT.PLASTER},
  area:216, ground:20, eave:44, ring:[[0,0],[24,0],[24,9],[0,9]], roofShape:ROOF.FLAT,
};

test('metro selection follows source date, building use, residential height and CAOP', () => {
  for (const municipalityCode of ['1115','1116','1107','1111','1503','1504','1510',
    '1506','1304','1308','1306','1317']) {
    assert.ok(metroApartment(apartment({caop:{municipalityCode}}),geometry),municipalityCode);
  }
  for (const levels of [undefined,0,4,5,12]) assert.ok(metroApartment(apartment({levels}),geometry));
  assert.ok(metroApartment(apartment({levels:5,height:14.65}),geometry));
  assert.ok(metroApartment(apartment({tags:{building:'residential','building:start_date':'1996'},
    archetype:ARCH.GENERIC}),{...geometry,finish:{...geometry.finish,arch:ARCH.GENERIC}}));
  for (const extra of [
    {height:13,levels:4},{levels:13},{height:52},{landmark:'replacement'},
    {flags:BF.PART},{flags:BF.OUTLINE_HAS_PARTS},{flags:BF.LANDMARK},{flags:BF.HISTORIC},
    {minHeight:2},{material:MAT.GLASS},{material:MAT.STONE},
    {caop:{municipalityCode:'1312'}},{userData:{synthetic:true}},
    {tags:{start_date:'1872'}},{tags:{start_date:'2000'}},{tags:{start_date:'1960',building:'office'}},
    {tags:{building:'school'}},{tags:{building:'commercial'}},{appearanceEra:'1930-1960',tags:{}},
  ]) assert.equal(metroApartment(apartment(extra),geometry),false,JSON.stringify(extra));
  assert.equal(metroApartment(apartment(),{...geometry,location:{centre:{}}}),false);
  assert.equal(metroApartment(apartment(),{...geometry,centre:{style:STYLE.PORTO_HISTORIC}}),false);
});

function facadeSlots(mesh) {
  const words = mesh.attrs.aAppearance.array;
  return new Set(mesh.indices.map(v=>words[v*4+2]).filter(v=>(v&METRO_MASK)===METRO));
}

test('metro markers keep the original frontage use, finish and shell positions', () => {
  assert.ok(PATTERN_COUNT<=METRO_MOTIF);
  for (const civic of [5,6,7,8,9,10,11]) assert.notEqual((3072+civic)&METRO_MASK,METRO);
  const opts={quality:'high',detail:1,infillPlan:[]};
  const base={
    zone:0,x:0,y:0,level:0,size:512,originX:0,originY:0,
    terrain:{n:2,heights:Float32Array.of(20,20,20,20)},
    roads:[{cls:ROAD.RESIDENTIAL,pts:Float32Array.of(-10,-8,40,-8),width:6,flags:0}],
  };
  for (const flags of [BF.HAS_SHOPS,0]) {
    const b=apartment({flags,facadeColor:0xe1c0aa});
    const tile={...base,buildings:[b]};
    const before=buildBuildings(tile,{...opts,metroApartments:false});
    const after=buildBuildings(tile,opts);
    assert.deepEqual(after,buildBuildings(tile,opts));
    const facade=after.find(m=>m.key==='bld.facade');
    const slots=facadeSlots(facade);
    assert.ok(slots.size>0);
    assert.ok([...slots].every(word=>!(word&METRO_PLAIN)));
    assert.ok([...slots].every(word=>!(word&(METRO_SHOPS|METRO_GARAGE))));
    assert.deepEqual(facade.attrs.aFinish.array,before.find(m=>m.key==='bld.facade').attrs.aFinish.array);
    for (const key of ['bld.facade','bld.roof.flat']) {
      const positions=meshes=>meshes.find(m=>m.key===key).positions;
      assert.deepEqual(positions(before),positions(after),key);
    }
    assert.deepEqual(after.map(m=>m.key),before.map(m=>m.key));
    const noRoad=buildBuildings({...tile,roads:[]},opts).find(m=>m.key==='bld.facade');
    assert.ok([...facadeSlots(noRoad)].every(word=>!(word&(METRO_SHOPS|METRO_GARAGE))));
  }
});

test('a material, architectural band or plinth precludes new paint and street openings', () => {
  const b = apartment();
  const surface = {finish:{...geometry.finish, color:0xe5ddd0}, area:geometry.area};
  const street={a:[0,0],kind:2,len:16};
  const plan = metroFront(b,surface,[street],false);
  const shop = metroFront(b,surface,[street],true);
  const code = (material, bits=0, finish=0, wall=0) =>
    metroWallCode(plan, [0,0], 0, material, bits, finish, wall);
  assert.equal(code(MAT.PLASTER), METRO|METRO_PLAIN|METRO_GARAGE);
  assert.equal(metroWallCode(shop,[0,0],0,MAT.PLASTER,0,0,0),METRO|METRO_PLAIN|METRO_SHOPS);
  for (const material of [MAT.AZULEJO, MAT.BRICK, MAT.STONE, 54, 57, 82]) {
    assert.equal(code(material),METRO, String(material));
    assert.equal(metroWallCode(shop,[0,0],0,material,0,0,0),METRO,String(material));
  }
  assert.equal(code(MAT.PLASTER,256),METRO);
  assert.equal(code(MAT.PLASTER,0,0,2),METRO);
  for (const finish of [17, 4<<10, 12<<10, (4<<10)|0xc000]) {
    assert.equal(code(MAT.PLASTER,0,finish),METRO|finish);
  }
  for (const [extra, overrides] of [
    [{material:MAT.PLASTER},{}],
    [{tags:{'building:material':'tiles'}},{}],
    [{},{explicitColor:true}],
    [{},{color:0xb78f78}],
  ]) {
    const mapped=metroFront({...b,...extra},{...surface,finish:{...surface.finish,...overrides}},[],false);
    assert.equal(metroWallCode(mapped,[0,0],0,MAT.PLASTER,0,0,0),METRO);
  }
});

test('decoration keeps the original atlas, belt, estate and frontage shader paths', () => {
  const source=readFileSync(new URL('../../client/buildings/materials.js',import.meta.url),'utf8');
  assert.match(metroGLSL.material,new RegExp(`bool metroPlain=metro && \\(metroWord & ${METRO_PLAIN}\\)!=0;`));
  assert.match(metroGLSL.paint,/^\s*if \(metroPlain && !wantsAtlas && material==1\) \{[\s\S]*\}\s*$/);
  assert.match(metroGLSL.paint,/paint=mix\(paint,pastel,bldLess\(groundH,v,footprint.y\)\)/);
  assert.doesNotMatch(metroGLSL.weather,/\bpaint\s*=/);
  assert.match(beltGLSL.material,/bool belt = material >=/);
  assert.match(beltGLSL.paint,/if \(belt\) \{/);
  assert.match(coastGLSL.paint,/if \(estate\) \{/);
  assert.match(source,/int motifWord = metro \? metroWord & ~\$\{METRO_BITS\} : metroWord;/);
  assert.ok(source.indexOf('${metroGLSL.paint}') < source.indexOf('${beltGLSL.paint}'));
  assert.ok(source.indexOf('${metroGLSL.paint}') < source.indexOf('${coastGLSL.paint}'));
  assert.match(source,/BldSurface bld = bldModern\(bldFacade\(\)\);/);
  assert.match(beltGLSL.windows,/belt && \(!metro \|\| row < \.5\)/);
  assert.match(metroGLSL.windows,/metro && row>0\.5/);
  assert.match(metroGLSL.windows,/belt \? mod\(column,stackSize\)/);
});

test('roof equipment is supported by the lift lid and fits previous roof envelopes', () => {
  const site={x:1,y:3,ux:1,uy:0,width:4.8,depth:3.8};
  const lid=24;
  for (const [kind,limit,seed] of [[0,1.82,1],[1,4.1,1],[1,4.1,8192],[2,1.35,1],[3,1.09,1]]) {
    const points=[];
    let order=0;
    const mesh={};
    assert.equal(metroRoof(site,lid,kind,seed,(cost,render)=>{
      order=cost;
      render(mesh);
      return true;
    },(_,polygon)=>points.push(...polygon),(_,x,y,z,ux,uy,w,d,h)=>{
      points.push([x-w*.5,y-d*.5,z],[x+w*.5,y+d*.5,z+h]);
    }),true);
    assert.ok(order>=16 && order<=40);
    assert.ok(points.some(p=>Math.abs(p[2]-lid)<.02));
    assert.ok(points.every(p=>p.every(Number.isFinite) && p[2]<=lid+limit+.001 &&
      p[2]>=lid-.016 && Math.abs(p[0]-site.x)<=site.width*.5 &&
      Math.abs(p[1]-site.y)<=site.depth*.5));
  }
});

const directory='data/tiles-v10';
const hasTiles=existsSync(directory+'/manifest.json');
test('Round 18 preserves the Round 15 materials, bands and plinths of all 333 metro blocks', {skip:!hasTiles}, t => {
  const read=tileReader(directory), cache=new Map();
  function get(x,y) {
    const key=`${x}/${y}`;
    if (!cache.has(key)) {
      const tile=read(0,x,y);
      cache.set(key,tile && styleRuralBuildings(tile));
    }
    return cache.get(key);
  }
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r18.json','utf8'));
  assert.deepEqual(cameras,JSON.parse(readFileSync('tools/qa/cameras/polish-w340-r16.json','utf8')));
  const owners=new Map(), codes=new Set();
  assert.equal(cameras.length,16);
  for (const p of cameras) {
    assert.equal(zoneForLonLat(p.lon,p.lat),0);
    const [e,n]=project(0,p.lon,p.lat), [x,y]=tileOf(0,e,n);
    const tile=get(x,y);
    const above=p.h-terrainSampler(tile)(e-tile.originX,n-tile.originY);
    assert.ok(p.name.endsWith('street') ? Math.abs(above-1.7)<1e-4 : above>=60 && above<=120,p.name);
    owners.set(`${x}/${y}`,tile);
  }
  let totalBefore=0,totalAfter=0,maxDelta=0,maxPct=0,selected=0;
  let pastel=0,protectedBlocks=0,ceramicWalls=0,estateWalls=0,baseWalls=0;
  const equipmentOwners=new Set();
  // Detect emitted tanks and aerials by the vertex colours of the metro
  // fixtures. Solar and legacy fixture colours are different.
  const linear=c=>Math.round(255*(c<=10 ? c/255/12.92 : ((c/255+.055)/1.055)**2.4));
  const fixtureColors=new Set([0x3f515e,0x344653,0x353c3e].map(c=>
    linear(c>>16)*65536+linear(c>>8&255)*256+linear(c&255)));
  for (const [key,tile] of owners) {
    const neighbours=[-1,0,1].flatMap(dx=>[-1,0,1].filter(dy=>dx||dy)
      .map(dy=>get(tile.x+dx,tile.y+dy))).filter(Boolean);
    const opts={quality:'high',detail:1,neighbours,infillPlan:[]};
    const spans=[], roofSpans=[];
    const before=buildBuildings(tile,{...opts,metroApartments:false});
    const after=buildBuildings(tile,{...opts,onGeometry(b,key,start,end){
      if (key==='bld.facade') spans.push({b,start,end});
      if (key==='bld.roof.tile' || key==='bld.detail') roofSpans.push({b,key,start,end});
    }});
    assert.deepEqual(after,buildBuildings(tile,opts),key);
    assert.deepEqual(buildBuildings(tile,{...opts,detail:0}),
      buildBuildings(tile,{...opts,detail:0,metroApartments:false}),key);
    assert.deepEqual(after.map(m=>m.key),before.map(m=>m.key),key);
    const triangleCount=meshes=>meshes.reduce((n,m)=>n+m.indices.length/3,0);
    const n0=triangleCount(before), n1=triangleCount(after);
    const gained=n1-n0, pct=100*gained/n0;
    assert.ok(pct<=2,key);
    assert.ok(after.every(m=>m.positions.every(Number.isFinite)),key);
    for (const group of ['bld.facade','bld.roof.flat','bld.roof.tile']) {
      function shellPositions(meshes) {
        const mesh=meshes.find(m=>m.key===group);
        const detail=mesh?.attrs.aRoofDetail?.array;
        // The pitched roof batch can also carry anchored attachments.
        return detail ? mesh.positions.filter((_,i)=>detail[Math.floor(i/3)]<128) : mesh?.positions;
      }
      assert.deepEqual(shellPositions(after),shellPositions(before),key + ' ' + group);
    }
    const m=after.find(m=>m.key==='bld.facade');
    const original=before.find(m=>m.key==='bld.facade');
    assert.deepEqual(m.indices,original.indices,key);
    for (const [attr,{array}] of Object.entries(m.attrs)) {
      if (attr!=='aAppearance') assert.deepEqual(array,original.attrs[attr].array,key+' '+attr);
    }
    const appearance=m.attrs.aAppearance.array;
    const restored=appearance.map((value,i)=>i%4===2 && (value&METRO_MASK)===METRO ?
      value&~METRO_BITS : value);
    assert.deepEqual(restored,original.attrs.aAppearance.array,key+' profile, trims, motif and wall');
    const chosen=new Set();
    const pastels=new Set(), protectedFinishes=new Set();
    for (const {b,start,end} of spans) {
      let marked=false;
      const vertices=new Set(m.indices.subarray(start,end));
      for (const v of vertices) {
        const word=appearance[v*4+2];
        if ((word&METRO_MASK)!==METRO) continue;
        marked=true;
        const material=original.attrs.aFinish.array[v];
        const motif=restored[v*4+2];
        const legacyTile=appearance[v*4+1]&256;
        const atlas=appearance[v*4+3]&7;
        if (word&METRO_PLAIN) {
          assert.equal(material,MAT.PLASTER);
          assert.equal(motif|atlas|legacyTile,0);
          assert.ok(!b.material && !(b.facadeColor>=0));
          pastels.add(b.id);
        } else {
          protectedFinishes.add(b.id);
          assert.equal(word&(METRO_SHOPS|METRO_GARAGE),0,key+' protected street base');
        }
        if (atlas || legacyTile || material===MAT.AZULEJO) ceramicWalls++;
        if (material>=54 && material<=61 || material>=64 && material<208) baseWalls++;
        if ((motif>>10&15)>=4 && (motif>>10&15)<=6 || (motif>>10&15)>=12 && (motif>>10&15)<=14)
          estateWalls++;
      }
      if (marked) {
        assert.ok(!b.landmark && !(b.flags&(BF.HISTORIC|BF.PART|BF.LANDMARK)));
        assert.ok(b.levels>=5 || b.height>=15);
        chosen.add(b.id);
        codes.add(b.caop.municipalityCode);
      }
    }
    totalBefore+=n0;
    totalAfter+=n1;
    maxDelta=Math.max(maxDelta,gained);
    maxPct=Math.max(maxPct,pct);
    selected+=chosen.size;
    for (const {b,key,start,end} of roofSpans) {
      if (!chosen.has(b.id)) continue;
      const mesh=after.find(m=>m.key===key);
      for (const v of mesh.indices.subarray(start,end)) {
        const i=v*3;
        if (mesh.uvs[i/3*2]<=4096 || mesh.positions[i+1]<b.groundZ+b.height) continue;
        const rgb=mesh.colors[i]*65536+mesh.colors[i+1]*256+mesh.colors[i+2];
        if (fixtureColors.has(rgb)) {
          equipmentOwners.add(b.id);
          break;
        }
      }
    }
    pastel+=pastels.size;
    protectedBlocks+=protectedFinishes.size;
    assert.ok(chosen.size>=10,key);
    t.diagnostic(JSON.stringify({key,n0,n1,gained,pct,groups:after.length,selected:chosen.size}));
  }
  assert.equal(owners.size,8);
  assert.ok(codes.size>=7);
  assert.equal(selected,333);
  assert.equal(pastel+protectedBlocks,selected);
  assert.ok(ceramicWalls>0 && estateWalls>0 && baseWalls>0);
  assert.ok(equipmentOwners.size>0);
  t.diagnostic(JSON.stringify({totalBefore,totalAfter,maxDelta,maxPct,selected,pastel,protectedBlocks,
    ceramicWalls,estateWalls,baseWalls,equipped:equipmentOwners.size,municipalities:[...codes]}));
});
