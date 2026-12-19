import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,existsSync } from 'node:fs';
import { project,tileOf,zoneForLonLat } from '../../shared/geo.js';
import { ROAD,AREA,RF } from '../../shared/enums.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { crossingType } from './crossing-type.mjs';
import { coastalData } from '../../client/props/coastal-data.js';
import { localShore,shoreSites } from '../../client/props/coastal-sites.js';
import { COASTAL_MODELS,beachMaterial } from '../../client/props/coastal-furniture.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { streetSites } from '../../client/props/street-sites.js';
import { railData } from '../../client/props/rail-data.js';
import { Mesh } from '../../client/props/mesh.js';

test('protection requires explicit evidence or main rail and a qualifying road',()=>{
  for(const cls of [ROAD.MOTORWAY,ROAD.TRUNK,ROAD.PRIMARY,ROAD.SECONDARY,ROAD.TERTIARY]){
    assert.equal(crossingType({},true,cls),'rail-barrier');
    assert.equal(crossingType({},false,cls),'rail-cross');
    assert.equal(crossingType({barrier:'no'},true,cls),'rail-cross');
    assert.equal(crossingType({crossing:'passive'},true,cls),'rail-cross');
    assert.equal(crossingType({barrier:'no',light:'yes'},true,cls),'rail-warning');
  }
  for(const cls of [ROAD.UNCLASSIFIED,ROAD.SERVICE,ROAD.TRACK]){
    assert.equal(crossingType({},true,cls),'rail-cross');
    assert.equal(crossingType({crossing:'half_barrier'},false,cls),'rail-barrier');
    assert.equal(crossingType({crossing:'lights'},false,cls),'rail-warning');
    assert.equal(crossingType({barrier:'full',light:'no'},false,cls),'rail-gate');
  }
  const rows=Object.values(railData).flat();
  assert.ok(rows.some(([model,id])=>id===25450759&&model==='rail-barrier'));
});

test('each shore item has a catalogue anchor, bounded local coordinates and two deterministic tiers',()=>{
  const names=new Set();
  for(const [key,rows] of Object.entries(coastalData)){
    const [zone,x,y]=key.split('/').map(Number),tile={zone,x,y,level:0};
    assert.equal(localShore(tile),rows);
    assert.deepEqual(localShore({...tile,mock:true}),[]);
    assert.deepEqual(localShore({...tile,level:1}),[]);
    for(const [model,id,anchor,u,v,a,h] of rows){
      names.add(model);
      assert.ok(id&&[id,anchor].every(Number.isSafeInteger));
      if(model.startsWith('beach-'))assert.ok(anchor);
      assert.ok(u>0&&u<512&&v>0&&v<512&&[a,h].every(Number.isFinite));
    }
  }
  assert.deepEqual(names,new Set(Object.keys(COASTAL_MODELS)));
  for(const make of Object.values(COASTAL_MODELS))for(const far of [false,true]){
    const a=new Mesh(),b=new Mesh();
    make(a,far);make(b,far);
    assert.deepEqual(a.positions,b.positions);
    assert.deepEqual(a.colors,b.colors);
    assert.ok(a.positions.length/9<=500);
  }
});

test('deck equipment cannot survive a missing pier or a bridge replacing a sand path',()=>{
  const rows=[['beach-ramp',5,9,10,10,0,1.3],['dock-cleat',9,9,10,10,0,.7]];
  const area={id:9,rings:[[5,5,15,5,15,15,5,15]]};
  const fit=(cls,flags=0)=>{
    const placed=[],tile={areas:[{...area,cls}],roads:[{id:5,flags}]};
    shoreSites(rows,tile,{inside:()=>true,buildingAt:()=>false},[],placed);
    return placed.map(p=>p.model);
  };
  assert.deepEqual(fit(AREA.BEACH),['beach-ramp']);
  assert.deepEqual(fit(AREA.BEACH,RF.BRIDGE),[]);
  assert.deepEqual(fit(AREA.PIER),['dock-cleat']);
  assert.deepEqual(fit(AREA.WATER),[]);
});

test('season uniform changes without a clock object',()=>{
  const season={value:.5},material=beachMaterial({},undefined,season);
  assert.equal(material.visible,true);
  season.value=.96;
  assert.equal(material.visible,false);
});

test('absolute round ten targets are unique and reproducible on v10',{skip:!existsSync('data/tiles-v10/manifest.json')},()=>{
  const get=tileReader('data/tiles-v10');
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w355-r10.json'));
  assert.equal(cameras.length,10);
  for(const {name,target,h,date} of cameras){
    assert.ok(Number.isFinite(h)&&!Number.isNaN(Date.parse(date)));
    const z=zoneForLonLat(target.lon,target.lat),[e,n]=project(z,target.lon,target.lat);
    const t=get(z,...tileOf(0,e,n)),lamps=planStreetLamps(t).lamps;
    const items=streetSites(t,lamps);
    assert.deepEqual(streetSites(t,lamps),items);
    assert.equal(items.filter(p=>name.endsWith('-'+p.model)&&Math.hypot(p.x+t.originX-e,p.y+t.originY-n)<.08).length,1,name);
  }
});
