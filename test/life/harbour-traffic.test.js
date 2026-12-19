import { prepare } from '../../client/life/build.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { waterSites } from '../../client/decor/water-sites.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { sites } from '../../client/infrastructure/sites.js';
import { planFishingBoats } from '../../client/life/fishing-boats.js';
import { fishingBoatColor } from '../../client/life/fishing-geometry.js';
import { apronRuns, circuits, berths, apronPose, circuitPose, planHarbourTraffic } from '../../client/life/harbour-traffic.js';
import { crowdWeatherInput,replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { LifeModels } from '../../client/life/models.js';
import { THREE } from './three.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w358-r6.json' with {type:'json'};
import { harbourCapture,expected } from './harbour-scene.mjs';

const skip=!existsSync('data/tiles-v10/places.json') && 'Needs v10 tiles';
const survey=skip || !existsSync('data/features-v4/4') && 'Needs features-v4';

function localTile(z,e,n) {
  const file='data/tiles-v10/'+z+'/0/'+Math.floor(e/512)+'/'+Math.floor(n/512)+'.bin.gz';
  return decodeTile(gunzipSync(readFileSync(file)));
}

function feature(z,e,n,id) {
  const file='data/features-v4/'+z+'/'+Math.floor(e/8192)+'_'+Math.floor(n/8192)+'.ndjson.gz';
  for(const line of gunzipSync(readFileSync(file)).toString().split('\n')) {
    if(line.includes('"id":'+id+','))return JSON.parse(line);
  }
  assert.fail('Missing survey feature '+id);
}

function inside([x,y],ring){
 let hit=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
 const [a,b]=ring[i],[c,d]=ring[j];
 if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit;
 }return hit;
}

test('aircraft follow the mapped centreline inside the apron and clear existing stands',{skip:survey},()=>{
  const models=new LifeModels({THREE,scene:new THREE.Group()});
  try {
    const {mesh,triangles}=models.batch('apronProp');
    assert.ok(triangles<=1024 && models.batch('mooredRabelo').triangles<=1024);
    const v=mesh.geometry.attributes.position.array;
    for(const run of apronRuns) {
      const area=feature(run.zone,...run.from,run.apron),way=feature(run.zone,...run.from,run.way);
      assert.equal(area.tags.aeroway,'apron');
      assert.ok(['taxilane','taxiway'].includes(way.tags.aeroway));
      const tile=localTile(run.zone,...run.from);
      const plan=planHarbourTraffic(tile,null,terrainSampler(tile));
      assert.ok(plan.some(p=>p.run?.way===run.way && p.profile.length===33));
      for(let j=0;j<=32;j++) {
        const t=36*j/32-run.phase;
        const p=apronPose(run,t);
        assert.deepEqual(p,apronPose(run,t+240));
        assert.ok(way.pts.some(([x,y],i)=>{
          if(!i)return false;
          const [a,b]=way.pts[i-1],dx=x-a,dy=y-b;
          const k=Math.max(0,Math.min(1,((p.e-a)*dx+(p.n-b)*dy)/(dx*dx+dy*dy)));
          return Math.hypot(p.e-a-k*dx,p.n-b-k*dy)<.1;
        }));
        for(const site of sites)if(site.z===run.zone)for(const [kind,e,n] of site.objects) {
          assert.ok(Math.hypot(p.e-e,p.n-n)>(kind==='wide'?55:kind==='van'?24:40));
        }
        const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
        for(let i=0;i<v.length;i+=3) {
          const point=[p.e+c*v[i]+s*v[i+2],p.n+s*v[i]-c*v[i+2]];
          assert.ok(inside(point,area.rings[0]) && !area.rings.slice(1).some(r=>inside(point,r)));
        }
      }
      const a=apronPose(run,0),b=apronPose(run,1);
      const distance=Math.hypot(a.e-b.e,a.n-b.n);
      assert.ok(distance>.5 && distance<4);
    }
  } finally {models.dispose();}
});

test('both leisure hulls and all three moorings remain over mapped water',{skip},()=>{
  for(const route of circuits) {
    const tile=localTile(0,route.e,route.n),water=waterSites(tile),height=terrainSampler(tile);
    assert.ok(planHarbourTraffic(tile,water,height).some(t=>t.route?.name===route.name));
    assert.equal(planHarbourTraffic(tile,null,height),undefined);
    for(const second of [false,true])for(let t=0;t<route.period;t++){
      const p=circuitPose(route,t,second);
      assert.deepEqual(p,circuitPose(route,t+route.period,second));
      const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
      for(const u of [-2,0,2])for(const v of [-6,0,6]){
        const x=p.e-tile.originX+u*c+v*s,y=p.n-tile.originY+u*s-v*c;
        assert.ok(x>0 && x<512 && y>0 && y<512 && Math.abs(water.level(x,y))<.25 && height(x,y)<.3);
      }
    }
  }
  const tile=localTile(0,...berths[0]);
  const plan=planHarbourTraffic(tile,waterSites(tile),terrainSampler(tile));
  assert.deepEqual(plan.map(t=>t.berth),berths);
  for(const [i,[x,y]] of berths.entries()) {
    assert.ok(Math.hypot(x+40239,y-163344)>100);
    for(const [a,b] of berths.slice(i+1))assert.ok(Math.hypot(a-x,b-y)>22);
  }
});

test('Rabo de Peixe uses the mapped fishing basin and deterministic regional paint',{skip:survey},async t=>{
  const area=feature(4,-16200,29445,1338615916);
  assert.equal(area.tags.water,'harbour');
  const tile=localTile(4,-16200,29445);
  await prepare(tile);
  const boats=planFishingBoats(tile);
  assert.deepEqual(boats,planFishingBoats(tile));
  assert.ok(boats.length>=40);
  for(let i=0;i<boats.length;i+=8){
    assert.ok(inside([boats[i]+tile.originX,boats[i+1]+tile.originY],area.rings[0]));
  }
  t.diagnostic(boats.length/8+' moorings');
  const families=['north','central','setubal','algarve','madeira','azores'];
  assert.equal(new Set(families.map(r=>fishingBoatColor(2,358,r))).size,6);
});

test('all twenty round six cameras declare absolute heights and complete settings',()=>{
  validateCameras(views,{complete:true});
  assert.equal(views.length,20);
  assert.ok(views.every(v=>Number.isFinite(v.h) && v.mode==='fly'));
});

test('taxiing continues under a frozen civil clock and restarts after teleport',{skip},async()=>{
  const view=views.find(v=>v.name==='lisbon-taxi');
  const input=await crowdWeatherInput(view,'data/tiles-v10',{preset:'high',radius:760,includeDecor:true});
  const replay=await replayCrowdWeather(view,input,{preset:'high',inspect(life,sample){
    const read=dt=>{
      sample(dt);
      const b=life.models.batches.get('apronProp');
      assert.ok(b.used);
      return b.mesh.positions[0].slice(0,3);
    };
    const a=read(0);
    assert.deepEqual(read(0),a);
    const b=read(.5);
    assert.ok(Math.hypot(a[0]-b[0],a[2]-b[2])>.25);
    life.teleport();
    read(0);
    for(let i=0;i<9;i++)sample(1);
    for(let i=0;i<16;i++)sample(.25);
    for(let i=0;i<8;i++)sample(1/30);
    assert.deepEqual(read(0),a);
  }});
  replay.dispose();
});

for(const view of views)test('harbour and apron depth pass '+view.name,{skip},async t=>{
  const {subjects}=await harbourCapture(view);
  const hits=subjects.filter(v=>expected(view).includes(v.name) && v.d>=15 && v.d<=300);
  t.diagnostic(JSON.stringify(hits.slice(0,2)));
  assert.ok(hits.length && hits[0].pixels>=(view.name==='gaia-quay'?100:1000));
  if(view.name==='peniche-basin')assert.ok(hits.some(v=>v.d>220));
  if(view.name.startsWith('gaia-'))assert.equal(hits.length,3);
  if(view.name.endsWith('airport'))assert.ok(hits.some(v=>v.parked));
});

