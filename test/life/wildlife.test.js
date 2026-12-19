import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile,emptyTile} from '../../shared/tilecodec.js';
import {AREA,LC,ROAD,RF} from '../../shared/enums.js';
import {build} from '../../client/life/build.js';
import {roadWidth} from '../../client/ground/styles.js';
import {contains,ringBounds} from '../../client/ground/water-footprint.js';
import {OutdoorLife,gullPose} from '../../client/life/outdoor-runtime.js';
import {ANIMAL_MODELS} from '../../client/life/outdoor-geometry.js';
import {LifeModels} from '../../client/life/models.js';
import {marinaBoatColor} from '../../client/life/marina-geometry.js';
import {THREE} from './three.mjs';
import {wildlifeScene} from './wildlife-scene.mjs';
import {validateCameras} from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w358-r7.json' with {type:'json'};

const skip=!existsSync('data/tiles-v10/places.json') && 'Needs v10 tiles';
function tile(z,x,y) {
  return decodeTile(gunzipSync(readFileSync('data/tiles-v10/'+z+'/0/'+x+'/'+y+'.bin.gz')));
}

function offRoad(t,x,y,gap) {
  for(const r of t.roads){
    if(r.flags & RF.TUNNEL)continue;
    const w=r.cls<=16?roadWidth(r,'road')/2:Math.max(.5,(r.width||1)/2);
    for(let i=2;i<r.pts.length;i+=2){
      const a=r.pts[i-2],b=r.pts[i-1],dx=r.pts[i]-a,dy=r.pts[i+1]-b;
      const k=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
      assert.ok(Math.hypot(x-a-dx*k,y-b-dy*k)>=w+gap-.001,String(r.id));
    }
  }
}

test('round seven camera manifest and shared geometry limits',()=>{
  validateCameras(views,{complete:true});
  assert.equal(views.length,20);
  assert.ok(views.every(v=>Number.isFinite(v.h) && v.eye==null));
  const models=new LifeModels({THREE,scene:new THREE.Group(),uniforms:{},services:{}});
  try{
    for(const n of ANIMAL_MODELS) {
      const card=models.batch(n+'@card');
      assert.ok(card.triangles<=36 && card.triangles<models.batch(n+'@far').triangles);
    }
    for(const n of ['gull','gullUp','gullDown'])assert.ok(models.batch(n).triangles<=64);
    assert.equal(models.batch('gull@card').triangles,6);
    assert.ok(models.batch('pigeon').triangles<=200);
    assert.equal(models.batch('pigeon@card').triangles,4);
    const ship=models.batch('riverCruise');
    assert.ok(ship.triangles<=1024);
    const p=ship.mesh.geometry.attributes.position.array;
    const stem=h=>Math.min(...p.filter((v,i)=>i%3===2 && h(p[i-1])));
    assert.ok(stem(y=>y>1.3)<stem(y=>y<0)-1);
  }finally{models.dispose()}
});

test('gulls alternate glide and wing beats and both species switch at 150 metres',()=>{
  const models={put:n=>calls.push(n),putOutdoor:(animal,kind,far)=>calls.push(far)};
  const calls=[],outdoor=new OutdoorLife();
  const gulls={x:200,y:200,h:12,count:1,seed:0};
  const poses=Array.from({length:120},(_,i)=>gullPose(gulls,0,i/30));
  assert.equal(new Set(poses.map(p=>p.model)).size,3);
  assert.deepEqual(gullPose(gulls,0,1),poses[30]);
  outdoor.add('a',{zone:0,size:512,originX:0,originY:0,gulls,
    herds:Float32Array.of(210,200,12,0,1,0,3,0)});
  const run=e=>{
    calls.length=0;
    outdoor.submit(models,{e,n:200,h:12,zone:0},'high',()=>true,0,null,0);
    return calls;
  };
  assert.deepEqual(run(60),['gull',true]);
  assert.deepEqual(run(59),['gull@card','card']);
  outdoor.remove('a');
  assert.deepEqual(run(59),[]);
});

test('livestock rejects forest, urban cover, orchard polygons and road corridors',()=>{
  const t=emptyTile(4,0,-70,64);
  t.terrain.heights.fill(70);
  for(const cover of [LC.FOREST_MIXED,LC.BUILTUP,LC.CORK_OAK,LC.ROAD_SURFACE]){
    t.landcover.cls.fill(cover);
    assert.equal(build(t).data.herds,undefined);
  }
  t.landcover.cls.fill(LC.GRASS);
  t.areas.push({cls:AREA.ORCHARD,rings:[Float32Array.of(0,0,0,512,512,512,512,0)]});
  assert.equal(build(t).data.herds,undefined);
  t.areas.length=0;
  t.roads.push({id:42,cls:ROAD.TRACK,flags:0,width:5,pts:Float32Array.of(0,230,512,230),z:Float32Array.of(70,70)});
  const rows=build(t).data.herds;
  for(let i=0;i<rows.length;i+=8)offRoad(t,rows[i],rows[i+1],7);
});

test('mapped pasture, montado margins and plaza birds stay off roads and reproduce exactly',{skip},()=>{
  for(const [z,x,y,kind] of [[4,-70,64,0],[3,118,16,0],[0,-75,455,5],[0,25,-251,2],
    [0,-145,-153,4],[0,24,-252,1],[0,90,152,1],[0,-171,-206],[0,-79,321],[0,-171,-208]]){
    const t=tile(z,x,y),d=build(t).data;
    if(kind===undefined){
      assert.deepEqual(d.pigeons,build(t).data.pigeons);
      assert.ok(d.pigeons.length>=6 && d.pigeons.length<=9);
      for(const b of d.pigeons){
        offRoad(t,b.x,b.y,.62);
        assert.ok(t.areas.some(a=>a.cls===AREA.PLAZA && contains({...ringBounds(a.rings),rings:a.rings},b.x,b.y)));
      }
    }else{
      const a=d.herds, {n,cls}=t.landcover;
      assert.deepEqual(a,build(t).data.herds);
      assert.ok(a.length>=40 && a.length<=96);
      const cover=(u,v)=>cls[Math.floor(v*n/512)*n+Math.floor(u*n/512)];
      for(let i=0;i<a.length;i+=8){
        const u=a[i],v=a[i+1];
        assert.equal(a[i+5],kind);
        offRoad(t,u,v,7);
        assert.ok([LC.GRASS,LC.FARMLAND].includes(cover(u,v)));
        if(kind===2)assert.ok([cover(u-24,v),cover(u+24,v),cover(u,v-24),cover(u,v+24)].includes(LC.CORK_OAK));
      }
    }
  }
});

test('fish markets need their mapped halls and use the roof datum',{skip},()=>{
  for (const [x,y] of [[-92,329],[-210,-66],[50,-574]]) {
    const t=tile(0,x,y);
    const {gulls}=build(t).data;
    assert.equal(gulls.count,9);
    assert.ok(Number.isFinite(gulls.h));
    t.buildings=[];
    assert.notEqual(build(t).data.gulls?.count,9);
  }
});

test('Cascais fleet has predominantly white hulls, coloured GRP and a few classics',{skip},t=>{
  const counts=[0,0,0];
  for(let x=-219;x<=-214;x++)for(let y=-215;y<=-209;y++){
    if(!existsSync('data/tiles-v10/0/0/'+x+'/'+y+'.bin.gz'))continue;
    const rows=build(tile(0,x,y)).data.marinaBoats;
    for(let i=7;i<rows?.length;i+=8){
      const paint=marinaBoatColor(rows[i]);
      counts[paint>0xef0000?0:paint===0x94502c?2:1]++;
    }
  }
  t.diagnostic(counts.join('/'));
  const total=counts.reduce((a,b)=>a+b);
  assert.ok(total>250 && counts[0]/total>.7 && counts[1]/total>.16 && counts[1]/total<.24);
  assert.ok(counts[2]>0 && counts[2]/total<.08);
});

for(const view of views)test('round seven depth pass '+view.name,{skip},async t=>{
  const {hits}=await wildlifeScene(view);
  t.diagnostic(JSON.stringify(hits[0] ?? null));
  assert.ok(hits.length && hits[0].pixels>=150,view.name);
});
