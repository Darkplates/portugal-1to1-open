import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ROAD, STYLE } from '../../shared/enums.js';
import { LifeModels } from '../../client/life/models.js';
import { departureSkin, pendularRoll, roadSkin } from '../../client/life/transport-variants.js';
import { crowdWeatherInput, replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w358-r4.json' with {type:'json'};
import { THREE } from './three.mjs';
import { render } from './transport-raster.mjs';
import { captureFrame, inspectSubject, cameraProjector, targets } from './transport-capture.mjs';
import { sceneDepth, visibleSubject } from './transport-scene.mjs';

test('W358 regional skins preserve trip identity, street lengths and batch limits',()=>{
  validateCameras(views,{complete:true});
  assert.deepEqual(views.map(v=>v.name),Object.keys(targets));
  const models = new LifeModels({THREE,scene:new THREE.Group(),origin:{local:(e,n,h)=>[e,h,-n]}});
  const names = ['alfaCab','alfaCoach','intercityCab','intercityCoach','metroPortoCab','metroPortoCoach',
    'dieselCab','dieselCoach','tukTuk','compactTuk','expressBus','regionalBus','rabelo','riverCruise'];
  try {
    for(const name of names) {
      for(const metres of [10,20,50]) models.put(name,{e:0,n:metres,h:0},0,0);
      const b=models.batch(name);
      assert.equal(b.used,3);
      assert.ok(b.triangles<=1024,name);
      assert.equal(b.mesh.material,models.roadMaterial);
      if (name==='compactTuk') {
        const pos=b.mesh.geometry.attributes.position.array;
        assert.ok(pos.every((x,i)=>i%3!==2 || Math.abs(x)<=1.025));
      }
    }
    models.end();
    assert.equal(models.stats().instances,3*names.length);
    assert.equal(models.stats().draws,names.length);
  } finally { models.dispose(); }
  for(const [model,cls,style,seed,skin] of [
    ['motorbike',ROAD.RESIDENTIAL,STYLE.PORTO_HISTORIC,4,'compactTuk'],
    ['motorbike',ROAD.MOTORWAY,STYLE.PORTO_HISTORIC,4,'motorbike'],
    ['tukTuk',ROAD.TERTIARY,STYLE.LISBOA_BAIXA_CHIADO,1,'tukTuk'],
    ['bus',ROAD.MOTORWAY,STYLE.LISBOA_MODERN,3,'expressBus'],
    ['bus',ROAD.PRIMARY,STYLE.SUBURBAN_GENERIC,4,'regionalBus'],
  ]) {
    const car={model,seed,lane:{path:{cls,style}}};
    assert.equal(roadSkin(car),skin);
    car.lane={path:{cls:ROAD.LINK,style:STYLE.DEFAULT}};
    assert.equal(roadSkin(car),skin);
    assert.equal(car.model,model);
  }
  const trip=Array.from({length:6},(_,index)=>({id:'Alfa-Norte/0/20626/3',index,route:'Alfa-Norte',
    model:index===0||index===5?'alfaCab':'alfaCoach',speed:43,at:{e:0,n:-index*25.8},yaw:index===5?Math.PI:0}));
  assert.deepEqual(trip.map(departureSkin),['intercityCab',...Array(5).fill('intercityCoach')]);
  assert.ok(Math.abs(pendularRoll(trip,4))<1e-10);
  trip[0].yaw=.08;
  assert.ok(pendularRoll(trip,1)>0 && pendularRoll(trip,1)<=.085);
  trip[1].speed=0;
  assert.equal(pendularRoll(trip,1),0);
});

for (const view of views) test('W358 scene visibility '+view.name,{
  skip:!existsSync('data/tiles-v10/places.json') && 'Requires the v10 tile set',
},async t=>{
  const input=await crowdWeatherInput(view,'data/tiles-v10',{preset:'high',radius:760,includeDecor:true});
  const replay=await replayCrowdWeather(view,input,{preset:'high',inspect(life,sample,clear){
    const {hit,visible,total}=visibleSubject(view,input,life,sample,clear);
    return {hit,visible,total};
  }});
  try {
    const {hit,visible,total}=replay.snapshot;
    assert.ok(visible>=2000 && visible>=.7*total && hit.width>=100);
    if(view.name==='motorway-coach') assert.equal(hit.seed,4011953071);
    if(view.name==='regional-bus') assert.equal(hit.seed,837038506);
    t.diagnostic(hit.metres+' m, '+visible+'/'+total+' visible pixels');
  } finally {replay.dispose();}
});


// The normal High spawn exclusion is 192 m. Move the observing camera
// after warm-up, without teleporting the player or injecting any traffic.
for (const [name,lon,lat,seed] of [
  ['tukTuk',-9.138,38.71,1832416258],['compactTuk',-8.618,41.144,3086352044],
]) test('W358 moving observation '+name,{
  skip:!existsSync('data/tiles-v10/places.json') && 'Requires the v10 tile set',
},async t=>{
  const view={name,lon,lat,h:32,yaw:0,pitch:-.2,date:'2026-06-22',time:17,weather:'clear_nortada'};
  const input=await crowdWeatherInput(view,'data/tiles-v10',{preset:'high',radius:760,includeDecor:true});
  const replay=await replayCrowdWeather(view,input,{preset:'high',inspect(life,sample,clear){
    const car=life.simulation.vehicles.find(c=>c.seed===seed);
    assert.ok(car);
    assert.equal(roadSkin(car),name);
    const {camera,origin}=life.ctx;
    const saved={...life.ctx.player};
    const {at}=car;
    for(const angle of [.75,-.75,.33,-.33,1.27,-1.27]){
      const turn=car.yaw+angle;
      const eye={e:at.e-11*Math.sin(turn),n:at.n+11*Math.cos(turn),h:at.h+3.4};
      camera.position.set(...origin.local(eye.e,eye.n,eye.h));
      Object.assign(camera.matrixWorldInverse,{yaw:turn+Math.PI,pitch:Math.atan2(-2.5,11)});
      captureFrame(life,sample);
      Object.assign(life.ctx.player,eye);
      try {
        const hit=inspectSubject(life,clear,[name,.9]).find(q=>q.seed===seed);
        if (!hit?.clear || hit.edge>=.95) continue;
        const batch=life.models.batch(name);
        const project=cameraProjector(camera,batch.mesh.positions[hit.index]);
        const scene=sceneDepth(input,life,name,hit.index);
        const frame=new Uint32Array(scene.depth.length);
        render(batch.mesh,0,0,project,hit.color,{frame,depth:scene.depth});
        const pixels=frame.reduce((sum,c)=>sum+Number(Boolean(c)),0);
        if (pixels>2200) return pixels;
      } finally { Object.assign(life.ctx.player,saved); }
    }
    return 0;
  }});
  try {
    t.diagnostic(replay.snapshot+' visible pixels');
    assert.ok(replay.snapshot>2200);
  } finally {replay.dispose();}
});
