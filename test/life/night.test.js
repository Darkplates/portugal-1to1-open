import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {build} from '../../client/life/build.js';
import {fitRanks,isFeast,nightState,submitNight} from '../../client/life/night.js';
import {outdoorDemand,intensityAt} from '../../client/life/simulation.js';
import {LifeModels} from '../../client/life/models.js';
import {THREE} from './three.mjs';
import {validateCameras} from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w358-r9.json' with {type:'json'};
import {nightScene} from './night-scene.mjs';

const skip=!existsSync('data/tiles-v10/places.json') && 'Needs v10 tiles';
test('local feast days and venue closing times cross midnight without leaking into adjacent dates',()=>{
  for(const area of ['alfama','bica','mouraria','ribeira','fontainhas','alto','albufeira']){
    const days=['alfama','bica','mouraria'].includes(area)?[612,613]:
      ['ribeira','fontainhas'].includes(area)?[623,624]:[];
    for(let d=601;d<=630;d++)assert.equal(isFeast(area,d),days.includes(d));
    for(const day of [512,713,524,723])assert.ok(!isFeast(area,day));
  }
  for(const [amenity,close] of [['restaurant',0],['bar',2],['nightclub',4]]){
    const site={kind:'party',area:'alto',amenity};
    assert.equal(nightState(site,18.99,715),null);
    assert.equal(nightState(site,(close+23.95)%24,715),'social');
    assert.equal(nightState(site,close,715),null);
  }
  assert.equal(nightState({kind:'rank'},2,315),'taxi');
  assert.equal(nightState({kind:'rank'},4,315),null);
  assert.ok(intensityAt(23,true)<intensityAt(22,true)*.58);
  for(const month of [12,1,2])assert.ok(outdoorDemand(month)<outdoorDemand(7));
});

test('winter and rain use independent coats and canopies, festive instances stay bounded',()=>{
  const models=new LifeModels({THREE,scene:new THREE.Group(),uniforms:{},services:{}});
  try {
    const cost=role=>models.batch('local-'+role).triangles;
    assert.ok(cost('grill')+cost('lights')+cost('cook')+4*(cost('guest0')+cost('guest1'))<4100);
    assert.ok(models.batch('local-lights').mesh.geometry.attributes.lifeGlow.array.some(x=>x>1));
    assert.ok(cost('raincoat')<400 && cost('coat')<330 && cost('delivery')<350);
  } finally {models.dispose()}
  function draw(date,hour,opening,kind='party'){
    const calls=[];
    const site={kind,area:'alfama',amenity:'bar',c:1,d:0,h:0,x:0,y:0,id:123,yaw:0,grade:0};
    submitNight(site,{originX:0,originY:0},{weather:{opening},put:(name,...args)=>calls.push([name,...args])},
      {e:0,n:0},()=>true,hour,32,date);
    return calls;
  }
  assert.deepEqual(draw(118,12,0).map(a=>a[0]),['local-coat','local-coat']);
  assert.deepEqual(draw(118,12,1).map(a=>a[0]),['local-raincoat','local-raincoat']);
  assert.equal(draw(615,12,0).length,0);
  assert.equal(draw(611,22,0,'festival').length,0);
  assert.equal(draw(612,22,0,'festival').length,11);
  assert.equal(draw(613,11,0,'festival').length,0);
  assert.equal(draw(614,1,0,'festival').length,0);
  assert.deepEqual(draw(612,22,0,'festival'),draw(612,22,0,'festival'));
});

test('rank supports follow raised pavement on both axles without mutating tile data',()=>{
  const rank={x:6,y:1,h:.045,c:1,d:0,grade:0,kind:'rank'};
  const data={originX:0,originY:0,activities:[rank]};
  const mesh={key:'gnd.calcada',positions:[0,.3,0,12,.66,0,12,.66,-2,0,.3,-2],indices:[0,1,2,0,2,3]};
  const fitted=fitRanks(data,{originX:0,originY:0,meshes:[mesh]});
  assert.equal(rank.cars,undefined);
  const [front,back]=fitted.activities[0].cars;
  assert.ok(Math.abs(front.tilt-Math.atan(.03))<1e-6);
  assert.ok(Math.abs(front.h-back.h-5.04*.03)<1e-6);
  assert.equal(fitRanks(data,{meshes:[]}),data);
});

test('surveyed night sites resolve against the actual OSM way and amenity, reject missing references',{skip},()=>{
  const keys=["-172/-207","-172/-208","-79/319","-80/319","-79/320","-21/-560","-170/-207","-171/-206","-173/-207","-173/-208","-77/319","-77/320","-78/320"];
  const counts={};
  for(const key of keys){
    const tile=decodeTile(gunzipSync(readFileSync('data/tiles-v10/0/0/'+key+'.bin.gz')));
    const sites=t=>(build(t).data.activities??[]).filter(s=>s.area);
    const a=sites(tile);
    assert.deepEqual(a,sites(tile));
    for(const s of a){
      assert.ok(tile.roads.some(r=>r.id===s.path));
      if(s.poi)assert.ok(tile.points.some(p=>p.id===s.poi));
      counts[s.kind]=(counts[s.kind]??0)+1;
    }
    assert.ok(sites({...tile,points:[]}).every(s=>s.kind==='festival'));
  }
  assert.deepEqual(counts,{party:12,rank:5,festival:9});
});

test('round nine absolute poses include late and feast views',()=>{
  validateCameras(views,{complete:true});
  assert.ok(views.length>=16 && views.length<=20 && views.every(v=>Number.isFinite(v.h)));
  assert.ok(views.filter(v=>v.time>=22 || v.time<5).length>=6);
  assert.ok(views.filter(v=>v.name.startsWith('feast-') && isFeast(v.name.slice(6),Number(v.date.slice(5).replace('-','')))).length>=5);
});
for(const view of views)test('night depth pass '+view.name,{skip},async()=>{
  const {hits,guests,bulbs}=await nightScene(view);
  assert.ok(hits[0]?.pixels>1000,JSON.stringify(hits));
  if(view.name.startsWith('feast-'))assert.ok(guests>=4 && bulbs>1000);
  if(view.name.startsWith('night-'))assert.ok(guests>=3);
  if(/^(coat|taxi|rain)-/.test(view.name))assert.ok(hits[1]?.pixels>500);
});

