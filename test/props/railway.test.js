import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,existsSync } from 'node:fs';
import { project,tileOf } from '../../shared/geo.js';
import { PT,ROAD,RF,ARCH } from '../../shared/enums.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { railData } from '../../client/props/rail-data.js';
import { railSites,localRail } from '../../client/props/rail-sites.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { streetSites } from '../../client/props/street-sites.js';
import { build,prepare } from '../../client/infrastructure/build.js';
import { buildRoads } from '../../client/ground/roads.js';
import { canopySupportPlanner } from '../../client/buildings/canopy-supports.js';
import { cleanRing } from '../../client/buildings/polygon.js';

const signals=['rail-cross','rail-barrier','rail-warning','rail-gate'];
const platform=['rail-shelter','rail-times','rail-seat','lamp-modern','public-clock'];
test('railway records have local positions and provenance, with no contact line duplicates',()=>{
  const models=new Set();
  for(const [key,rows] of Object.entries(railData)){
    const [zone,x,y]=key.split('/').map(Number);
    const tile={zone,x,y,level:0,roads:[{cls:ROAD.RAIL}]};
    assert.equal(localRail(tile),rows);
    for(const override of [{mock:true},{level:1},{roads:[]},{zone:2}])
      assert.deepEqual(localRail({...tile,...override}),[]);
    for(const [name,id,station,u,v,a,way,h] of rows){
      assert.ok((station?platform:signals).includes(name));
      assert.ok(id && way && [id,station,way].every(Number.isSafeInteger));
      assert.ok(u>0&&v>0&&u<512&&v<512&&[a,h].every(Number.isFinite));
      models.add(name);
    }
  }
  for(const model of [...signals.slice(0,3),...platform])assert.ok(models.has(model));
});

function fixture(flags=0,id=7,z=12,occupied=false){
  const tile={roads:[{cls:ROAD.RAIL,id,flags}],points:occupied?[{kind:PT.BENCH,x:4,y:9}]:[]};
  const placed=[];
  const rows=[['rail-seat',1,2,4,9,0,7,12.6],['lamp-modern',1,2,29,9,0,7,12.6]];
  const place=(model,x,y)=>{placed.push({model,x,y,z});return true;};
  for(let i=0;i<2;i++)railSites(rows,tile,{ground:()=>z},occupied?[{x:28,y:8}]:[],placed,place);
  return placed;
}
test('platform records require matching at-grade track, altitude and free sites',()=>{
  for(const args of [[RF.BRIDGE],[RF.TUNNEL],[0,8],[0,7,39],[0,7,12,true]])
    assert.deepEqual(fixture(...args),[]);
  assert.deepEqual(fixture().map(p=>[p.model,p.z]),[['rail-seat',12.6],['lamp-modern',12.6]]);
});

// Intersect the actual rendered deck, independently of the offline fitter.
function onDeck(tile,{x,y,z}){
  const m=buildRoads(tile).find(m=>m.key==='gnd.kerb');
  const p=m.positions,style=m.attrs.aGroundStyle.array;
  for(let i=0;i<m.indices.length;i+=3){
    const a=3*m.indices[i],b=3*m.indices[i+1],c=3*m.indices[i+2];
    if(style[a/3]!==29)continue;
    const dx=p[b]-p[a],dy=p[b+2]-p[a+2],ex=p[c]-p[a],ey=p[c+2]-p[a+2];
    const det=dx*ey-dy*ex;
    if(Math.abs(det)<1e-8)continue;
    const u=((x-p[a])*ey+(y+p[a+2])*ex)/det,v=(-(y+p[a+2])*dx-(x-p[a])*dy)/det;
    if(u>=0&&v>=0&&u+v<=1&&Math.abs(z-((1-u-v)*p[a+1]+u*p[b+1]+v*p[c+1]))<.03)return true;
  }
  return false;
}

const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w355-r9.json'));
const skip=!existsSync('data/tiles-v10/manifest.json');
test('real railway cameras resolve once, clear canopy columns and retain Infrastructure ownership',{skip},async()=>{
  const get=tileReader('data/tiles-v10');
  assert.equal(cameras.length,10);
  for(const {name,target,h} of cameras){
    assert.ok(Number.isFinite(h));
    const [e,n]=project(0,target.lon,target.lat),tile=get(0,...tileOf(0,e,n));
    await prepare(tile);
    const crossings=(build(tile).data??[]).filter(([k,a,b])=>k==='crossing'&&Math.hypot(a-e,b-n)<12);
    const lamps=planStreetLamps(tile).lamps;
    const sites=streetSites(tile,lamps);
    assert.deepEqual(streetSites(tile,lamps),sites);
    const distance=p=>Math.hypot(p.x+tile.originX-e,p.y+tile.originY-n);
    if(name==='existing-infra-crossing'){
      assert.ok(crossings.length);
      assert.ok(!sites.some(p=>signals.includes(p.model)&&distance(p)<12));
      continue;
    }
    const matches=sites.filter(p=>name.endsWith('-'+p.model)&&distance(p)<.08);
    assert.equal(matches.length,1,name);
    const item=matches[0];
    if(signals.includes(item.model)){
      assert.equal(crossings.length,0,name);
      continue;
    }
    assert.ok(onDeck(tile,item),name);
    const support=canopySupportPlanner(tile);
    for(const b of tile.buildings.filter(b=>b.archetype===ARCH.ROOF_ONLY)){
      const ring=cleanRing(b.ring);
      if(!ring||ring.length<3)continue;
      const holes=(b.holes??[]).map(h=>cleanRing(h,true)).filter(Boolean);
      for(const post of support(b,ring,holes,b.groundZ+b.minHeight))
        assert.ok(distance(post)>post.width*.72+(item.model==='rail-times'?1:.32),name);
    }
  }
});
