import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w358-r5.json' with {type:'json'};
import { streetCapture } from './traffic-scene.mjs';
import { compactBody, fleetGeometry, movingPaint } from '../../client/life/traffic-finish.js';
import { bendSpeed } from '../../client/life/initial-traffic.js';
import { roadSkin } from '../../client/life/transport-variants.js';
import { carBody } from '../../client/props/vehicle-fleet.js';
import { THREE } from './three.mjs';

test('city fleet keeps a compact majority, commercial vehicles and subdued paint',()=>{
  let neutral=0,compact=0,vans=0,patrol=0;
  const colours=new Set();
  for(let seed=0;seed<10000;seed++) {
    const model=compactBody(carBody(seed),seed);
    if(model==='hatchback') compact++;
    if(model==='van') vans++;
    if(roadSkin({model,seed})==='patrol') patrol++;
    const paint=movingPaint(seed,model);
    colours.add(paint);
    const channels=[paint>>>16,paint>>8&255,paint&255];
    if(Math.max(...channels)-Math.min(...channels)<20) neutral++;
  }
  assert.ok(colours.size>=20 && neutral>7800 && neutral<8800);
  assert.ok(compact>4800 && vans>1000 && vans<1400 && patrol>40 && patrol<130);
  assert.notEqual(movingPaint(11,'patrol'),movingPaint(22,'patrol'));
});

test('taxi signs and patrol equipment stay attached across bounded fleet LODs',()=>{
  for(const name of ['patrol','taxiGreen','taxiBeige']) for(const lod of [0,1,2]) {
    const g=fleetGeometry(THREE,name,lod);
    assert.deepEqual(g.attributes,fleetGeometry(THREE,name,lod).attributes);
    g.computeVertexNormals();
    const p=g.attributes.position;
    assert.ok(p.count/3<=[543,380,190][lod]);
    if(!lod) {
      const top=Math.max(...p.array.filter((_,i)=>i%3===1));
      assert.ok(top>1.54 && top<1.65);
      if(name!=='patrol') assert.ok(p.array.slice(-44*9).filter((_,i)=>i%3===1).every(y=>y>1.41));
    }
  }
});

test('urban bends reduce the approach speed without accelerating slow vehicles',()=>{
  const north={de:0,dn:1},east={de:1,dn:0};
  assert.equal(bendSpeed(12,10,north,north),12);
  assert.ok(bendSpeed(12,10,north,east)<5);
  assert.equal(bendSpeed(3,10,north,east),3);
});

const buses={'lisbon-bus-stop':['bus',579609346],'porto-stcp':['busStcp',3087776594]};
const ferries={cacilhas:['ferry','Cacilhas'],barreiro:['catamaran','Barreiro']};
const junctions=['aliados','marques-de-pombal','rotunda-boavista'];
test('round five contains every required full scene',()=>{
  validateCameras(views,{complete:true});
  assert.deepEqual(views.map(v=>v.name).sort(),[...Object.keys(buses),...Object.keys(ferries),...junctions,'baixa-kerb'].sort());
});

for(const view of views) test('depth-tested traffic scene '+view.name,{
  skip:!existsSync('data/tiles-v10/places.json') && 'Requires the v10 tile set',
},async t=>{
  const bus=buses[view.name],ferry=ferries[view.name];
  for(const reverse of bus?[false,true]:[false]) {
    const {subjects,propsDrawn,services,routes}=await streetCapture(view,reverse);
    const close=subjects.filter(v=>v.d>=10 && v.d<=50);
    t.diagnostic(JSON.stringify(close));
    if(bus) {
      const [model,seed]=bus;
      assert.ok(propsDrawn>10);
      assert.ok(services.some(([name,id,speed])=>name===model && id===seed && speed>1));
      assert.ok(close.some(v=>v.name===model && v.d<=25 && v.pixels>18000));
    } else if(ferry) {
      assert.ok(routes.includes(ferry[1]));
      assert.ok(close.some(v=>v.name===ferry[0] && v.pixels>25000));
    } else if(view.name==='baixa-kerb') {
      assert.ok(close.some(v=>v.parked && v.pixels>2000));
      assert.ok(subjects.filter(v=>v.parked).length>=3);
    } else {
      assert.ok(close.filter(v=>!v.parked && v.pixels>500).length>=3);
      if(view.name==='marques-de-pombal') {
        assert.ok(close.some(v=>v.name==='taxiGreen'));
        assert.ok(close.some(v=>v.name==='patrol' && v.pixels>5000));
      }
    }
  }
});
