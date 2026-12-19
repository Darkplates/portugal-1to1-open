import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {ROAD,RF,AREA} from '../../shared/enums.js';
import {roadWidth} from '../../client/ground/styles.js';
import {waterSites} from '../../client/decor/water-sites.js';
import {contains,ringBounds} from '../../client/ground/water-footprint.js';
import {build,prepare} from '../../client/life/build.js';
import {activityOpen,activityPose,submitActivities} from '../../client/life/context-runtime.js';
import {OutdoorLife,beachTurnout} from '../../client/life/outdoor-runtime.js';
import {LifeModels} from '../../client/life/models.js';
import {THREE} from './three.mjs';
import {validateCameras} from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w358-r8.json' with {type:'json'};
import {activityScene} from './context-scene.mjs';

const skip=!existsSync('data/tiles-v10/places.json') && 'Needs v10 tiles';
async function read(x,y) {
  const tile=decodeTile(gunzipSync(readFileSync('data/tiles-v10/0/0/'+x+'/'+y+'.bin.gz')));
  await prepare(tile);
  return tile;
}

function safe(t,x,y,gap) {
  for(const r of t.roads){
    if(r.flags & RF.TUNNEL || r.cls>ROAD.SERVICE && r.cls!==ROAD.LINK)continue;
    const w=roadWidth(r,'road')/2;
    for(let i=2;i<r.pts.length;i+=2){
      const a=r.pts[i-2],b=r.pts[i-1],dx=r.pts[i]-a,dy=r.pts[i+1]-b;
      const k=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
      assert.ok(Math.hypot(x-a-dx*k,y-b-dy*k)>=w+gap-.001,String(r.id));
    }
  }
}

test('round eight manifest, pose budgets and independent activity batches',()=>{
  validateCameras(views,{complete:true});
  assert.equal(views.length,20);
  assert.ok(views.every(v=>Number.isFinite(v.h) && v.eye==null));
  const models=new LifeModels({THREE,scene:new THREE.Group(),uniforms:{},services:{}});
  try {
    const cost=role=>models.batch('local-'+role).triangles;
    assert.ok(cost('rack')+cost('mender-0')+cost('mender-1')<=1600);
    assert.ok(cost('table')+2*(cost('elder-0')+cost('elder-1'))<=1800);
    assert.ok([0,1,2,3].reduce((n,i)=>n+cost('customer-'+i),0)<=1250);
    for(let i=0;i<6;i++)assert.ok(cost('run-'+i)+cost('ride-'+i)<=1024);
    assert.ok(cost('surf')<350 && cost('paddle')<160);
    assert.ok(models.batch('parasol@reader').triangles<=232);
    assert.ok(![...models.batches.keys()].some(n=>n.startsWith('walker')));
  } finally {models.dispose()}
});

test('local time windows and tile retirement keep activities sparse',()=>{
  for(const [kind,start,end] of [['queue',7,11.5],['cards',14,18.5],['net',7,17],
    ['surf',7,19],['run',7,19],['ride',7,19]]){
    assert.equal(activityOpen(kind,start),true);
    assert.equal(activityOpen(kind,end-.01),true);
    for(const time of [0,start-.01,end,23])assert.equal(activityOpen(kind,time),false);
  }
  const life=new OutdoorLife(),calls=[];
  const data={zone:0,originX:0,originY:0,size:512,activities:[{kind:'cards',x:10,y:15,h:0,yaw:0,id:1}]};
  const run=h=>life.submit({put:n=>calls.push(n)},{zone:0,e:4,n:5,h:1},'high',()=>true,0,null,0,h);
  life.add('a',data);run(10);assert.equal(calls.length,0);
  run(15);assert.equal(calls.length,5);
  life.remove('a');run(15);assert.equal(calls.length,5);
});

test('mapped quays, shops and plaza footprints support every group off traffic lanes',{skip},async()=>{
  for(const [x,y,kind] of [[-159,-18,'net'],[-209,-67,'net'],[51,-573,'net'],
    [-48,407,'queue'],[38,-238,'queue'],[-50,117,'cards'],[-130,-248,'cards'],[-48,408,'cards'],[38,-238,'cards']]){
    const tile=await read(x,y),data=build(tile).data;
    assert.deepEqual(build(tile).data.activities,data.activities);
    const site=data.activities.find(a=>a.kind===kind);
    assert.ok(site);
    const water=waterSites(tile);
    if(kind==='queue'){
      assert.match(tile.points.find(p=>p.id===site.id).name,/pastelaria|confeitaria/i);
      assert.ok(tile.roads.some(r=>r.id===site.path && [ROAD.PEDESTRIAN,ROAD.FOOTWAY].includes(r.cls)));
    }else{
      // Clipped multipolygons can repeat the OSM ID (Olhao yard).
      assert.ok(tile.areas.some(a=>a.id===site.id && a.cls===(kind==='net'?AREA.INDUSTRIAL_YARD:AREA.PLAZA)
        && contains({...ringBounds(a.rings),rings:a.rings},site.x,site.y)));
    }
    const calls=[];
    submitActivities({...data,activities:[site]},{put:(name,p)=>calls.push(p)},
      {e:tile.originX+site.x,n:tile.originY+site.y},()=>true,kind==='queue'?9:15,10);
    assert.equal(calls.length,{queue:4,cards:5,net:x===51?2:x===-209?4:3}[kind]);
    for(const p of calls){
      const u=p.e-tile.originX,v=p.n-tile.originY;
      safe(tile,u,v,.45);
      assert.ok(!Number.isFinite(water?.level(u,v)));
    }
  }
});

test('promenades follow their own mapped paths, including both turnarounds',{skip},async()=>{
  for(const [x,y] of [[-171,-208],[-172,-208],[-173,-208],[-181,-210],[-182,-211],[-183,-211],
    [-89,321],[-88,321],[-88,211],[-87,211],[-86,212]]){
    const t=await read(x,y),sites=build(t).data.activities.filter(a=>a.line);
    assert.ok(sites.length && sites.length<=2);
    for(const s of sites){
      const bike=s.kind==='ride', road=t.roads.find(r=>r.id===s.id);
      assert.ok(bike?road.cls===ROAD.CYCLEWAY:[ROAD.PEDESTRIAN,ROAD.FOOTWAY,ROAD.PATH].includes(road.cls));
      const water=waterSites(t);
      for(const p of s.line){
        safe(t,p.x,p.y,bike?1.35:1);
        assert.ok(!Number.isFinite(water?.level(p.x,p.y)));
      }
      const speed=bike?4.7:2.86,period=2*(1+s.length/speed);
      for(let i=0;i<period;i+=.25){
        const p=activityPose(s,i),q=activityPose(s,i+.25);
        assert.deepEqual(activityPose(s,i),p);
        assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<=speed*.25+.001);
        assert.ok(p.phase>=0 && p.phase<6 && Number.isFinite(p.yaw));
      }
    }
  }
});

test('three surf lanes stay on ocean, ride in and paddle back',{skip},async()=>{
  for(const [x,y] of [[-218,-147],[-208,-69],[-160,-13]]){
    const t=await read(x,y),s=build(t).data.activities.find(a=>a.kind==='surf'),w=waterSites(t);
    assert.ok(t.areas.some(a=>a.id===s.id && a.cls===AREA.BEACH));
    for(let i=0;i<42;i+=.5){
      const p=activityPose(s,i);
      assert.equal(p.back,i>=12);
      assert.ok(Math.abs(w.level(p.x,p.y))<.05);
      safe(t,p.x,p.y,.8);
    }
    assert.deepEqual(activityPose(s,0),activityPose(s,42));
  }
});

test('real beach guests need summer daylight, dry sand and mapped beach area',{skip},async()=>{
  const t=await read(-21,-560),data=build(t).data,life=new OutdoorLife();
  const fair={preset:'clear_nortada',rain:0,wind:4},w=waterSites(t);
  life.add('shore',data);
  const items=[];
  const draw=(month,hour)=>{
    items.length=0;
    life.submit({put(){},putOutdoor:(animal,k,l,p)=>{if(!animal && k===0)items.push([p.e-t.originX,p.n-t.originY])}},
      {zone:0,e:t.originX+381,n:t.originY+120,h:3},'high',()=>true,beachTurnout(month,hour,{},fair),null,0,hour);
    return items.length;
  };
  assert.equal(draw(1,13),0);assert.equal(draw(7,23),0);assert.equal(draw(7,6),0);
  assert.ok(draw(7,14)>2);
  for(const [x,y] of items){
    assert.ok(!Number.isFinite(w?.level(x,y)));
    assert.ok(t.areas.some(a=>a.cls===AREA.BEACH && contains({...ringBounds(a.rings),rings:a.rings},x,y)));
    safe(t,x,y,.5);
  }
});

for(const view of views)test('context depth pass '+view.name,{skip},async t=>{
  const {hits,props}=await activityScene(view);
  const kind=view.name.split('-')[0];
  t.diagnostic(JSON.stringify([hits.length,hits[0],props[0]]));
  assert.ok(hits.length>=({queue:3,cards:3,net:view.name==='net-olhao'?1:view.name==='net-peniche'?3:2,beach:3}[kind]??1));
  assert.ok(hits[0].pixels>500);
  if(kind==='cards'||kind==='net')assert.ok(props[0]?.pixels>150);
});
