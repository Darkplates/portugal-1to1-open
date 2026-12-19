import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {project} from '../../shared/geo.js';
import {build,prepare} from '../../client/life/build.js';
import {activityPose,submitActivities} from '../../client/life/context-runtime.js';
import {OutdoorLife,beachTurnout} from '../../client/life/outdoor-runtime.js';
import {crews} from '../../client/life/mender-offset.js';
import {LifeModels} from '../../client/life/models.js';
import {THREE} from './three.mjs';
import {validateCameras} from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w358-r11.json' with {type:'json'};
import previous from '../../tools/qa/cameras/polish-w358-r8.json' with {type:'json'};
import {coastScene,waveField} from './coast-scene.mjs';

const skip=!existsSync('data/tiles-v10/places.json') && 'Needs v10 tiles';

test('absolute altitudes, unchanged six review cameras and bounded coastal models',()=>{
  validateCameras(views,{complete:true});
  assert.deepEqual(views.slice(0,6),previous.slice(0,6));
  assert.equal(views.length,17);
  assert.ok(views.every(v=>Number.isFinite(v.h)&&v.eye==null));
  const models=new LifeModels({THREE,scene:new THREE.Group(),uniforms:{},services:{}});
  try{
    const cost=k=>models.batch('local-'+k).triangles;
    assert.deepEqual(crews.map(c=>c.length),[2,3,1]);
    for(const [i,crew] of crews.entries()){
      const seats=crew.map(([,,v])=>Math.max(cost('mender-'+(2*v)),cost('mender-'+(2*v+1))));
      assert.ok(seats.reduce((n,k)=>n+k,cost('rack-'+i))<=1600);
    }
    assert.ok(cost('surfFar')<=64 && cost('surfWaitFar')<=48 && cost('paddleFar')<=48);
    assert.ok(2*Math.max(cost('bat-0'),cost('bat-1'))+cost('ball')<=765);
    assert.ok(cost('parent')+cost('child')<=720);
    for(let i=0;i<6;i++)assert.ok(cost('stroll-'+i)<=340);
  }finally{models.dispose()}
});

function framed(v,e,n,h){
  const [x,y]=project(0,v.lon,v.lat);
  const c=Math.cos(v.yaw),s=Math.sin(v.yaw),cp=Math.cos(v.pitch),sp=Math.sin(v.pitch);
  const f=(n-y)*c-(e-x)*s,dy=h-v.h;
  const half=(f*cp+dy*sp)*Math.tan(33.5*Math.PI/180);
  return Math.abs(dy*cp-f*sp)<half && Math.abs((e-x)*c+(n-y)*s)<half*16/9;
}

for(const [i,[x,y]] of [[-218,-147],[-208,-69],[-160,-13]].entries()){
  const view=views[i+3];
  test(view.name+' stays wet and in frame across a full cycle and retires beyond 250 m',{skip},async()=>{
    const tile=decodeTile(gunzipSync(readFileSync('data/tiles-v10/0/0/'+x+'/'+y+'.bin.gz')));
    await prepare(tile);
    const field=waveField();
    try{
      await field.add(tile);
      const {originX,originY}=tile;
      field.atlas.update(0,originX+256,originY+256);
      const activities=build(tile).data.activities.filter(a=>a.kind==='surf');
      assert.equal(activities.length,7);
      assert.equal(activities.filter(a=>a.seated).length,3);
      for(let t=0;t<42;t+=.5){
        let riding=0,inView=0;
        for(const a of activities){
          const p=activityPose(a,t),e=originX+p.x,n=originY+p.y,h=field.sampleSurface(e,n);
          assert.ok(Number.isFinite(h));
          if(!p.back&&!a.seated)riding++;
          if(framed(view,e,n,h+.45))inView++;
        }
        assert.ok(riding && inView,'time '+t);
      }
      const a=activities[0];
      function actors(range,ocean=field,hour=11){
        const names=[];
        submitActivities({zone:tile.zone,originX,originY,activities:[a]},{put:k=>names.push(k)},
          {e:originX+a.x+range,n:originY+a.y,h:0},()=>true,hour,0,ocean);
        return names;
      }
      assert.deepEqual(actors(149),['local-surf']);
      for(const d of [151,248])assert.deepEqual(actors(d),['local-surfFar']);
      for(const d of [251,275,400,451])assert.deepEqual(actors(d),[]);
      assert.deepEqual(actors(30,{sampleSurface:()=>null}),[]);
      assert.deepEqual(actors(30,field,22),[]);
    }finally{field.atlas.dispose()}
  });
}

test('afternoon strips share the canopy budget, reject high water and respect season',()=>{
  const player={zone:0,e:100,n:100,h:3};
  const play=['walk','family','rally','rally','rally'].map((kind,i)=>({
    id:i,kind,half:7,x:100,y:100+10*i,dx:1,dy:0,heights:Array(15).fill(1)
  }));
  const beach=new Float32Array(4000*8);
  for(let i=0;i<4000;i++)beach.set([100+i%400,100,1,0,1,0,i,0],i*8);
  const runtime=new OutdoorLife();
  runtime.add('test',{zone:0,originX:0,originY:0,size:512,beach,play});
  const sample=(hour,month=7,water=null)=>{
    const rows=[];
    runtime.submit({put:(k,p)=>rows.push([k,p]),putOutdoor(){}},player,'high',()=>true,
      beachTurnout(month,hour,{},{}),{sampleSurface:()=>water},5,hour);
    return rows;
  };
  assert.deepEqual(sample(15),sample(15));
  assert.equal(sample(15).length,9);
  for(const rows of [sample(11),sample(19),sample(15,4),sample(15,10),sample(15,7,1)])assert.equal(rows.length,0);
  assert.equal(beachTurnout(5,15,{},{}),0);
  assert.equal(beachTurnout(9,15,{},{}),.48);
  const origin={local:(e,n,h)=>[e,h,-n]};
  const models=new LifeModels({THREE,scene:new THREE.Group(),player,origin,uniforms:{},services:{}});
  try{
    for(const quality of ['low','medium','high','ultra']){
      models.begin();
      runtime.submit(models,player,quality,()=>true,1,null,5,15);
      models.end();
      const {triangles,instances}=models.stats();
      assert.ok(triangles<=25100 && instances>300,quality+' '+triangles);
    }
  }finally{models.dispose()}
});

for(const [i,v] of views.entries())test('coast depth '+v.name,{skip},async()=>{
  const {hits}=await coastScene(v);
  const count=(prefix,min=400)=>hits.filter(s=>s.name.startsWith(prefix)&&s.pixels>=min).length;
  switch(v.name.split('-')[0]){
    case 'net':
      assert.equal(count('local-mender-'),crews[i].length);
      assert.equal(count('local-rack-'+i),1);
      break;
    case 'surf':
      assert.ok(count('local-surfWait') && hits.some(s=>s.name==='local-surf'&&s.pixels>1000));
      break;
    case 'far':
      assert.ok(hits.filter(s=>/^local-(surf|paddle)/.test(s.name)).every(s=>s.d<=250));
      break;
    case 'family': assert.ok(count('local-child')&&count('local-parent'));break;
    case 'walk': assert.ok(count('local-stroll-'));break;
    case 'rally': assert.ok(count('local-bat-')>=2&&count('local-ball',10));break;
    case 'swim': assert.equal(count('swimmer',1),0);break;
    default:assert.fail(v.name);
  }
});

