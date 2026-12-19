import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import plugin from '../../client/infrastructure/plugin.js';
import { sites } from '../../client/infrastructure/sites.js';
import { model } from '../../client/infrastructure/models.js';
import { fits, layout } from './layout.mjs';
import { sources } from './scan.mjs';

test('footprints reject holes, concave intrusions and edges outside the apron',()=>{
  const apron=[[[0,0],[30,0],[30,30],[16,30],[16,10],[14,10],[14,30],[0,30]],
    [[2,2],[4,2],[4,4],[2,4]]];
  assert.ok(fits([[5,5],[12,5],[12,25],[5,25]],apron));
  assert.ok(!fits([[1,1],[9,1],[9,9],[1,9]],apron));
  assert.ok(!fits([[5,5],[22,5],[22,25],[5,25]],apron));
  assert.ok(!fits([[-1,6],[9,6],[9,9],[-1,9]],apron));
});

test('v4 footprints and v10 surface checks reproduce the placement catalogue',{
  skip:!existsSync('data/features-v4/0')||!existsSync('data/tiles-v10/0')?'Needs local national data':false
},()=>{
  for(const src of sources()){
    const site=sites.find(s=>s.name===src.name);
    assert.deepEqual(layout(src),site);
    const types=site.objects.map(o=>o[0]);
    if(types.includes('ship')){
      assert.ok(types.includes('crane')&&types.includes('stack'));
      for(const [kind,x,y,a] of site.objects){
        if(!['crane','stack'].includes(kind))continue;
        const rings=src.all.filter(f=>f.t==='a'&&/Contentores|XXI|Multiusos Zona/.test(f.tags.name)).map(f=>f.rings);
        const point=(u,v)=>[x+u*Math.cos(a)-v*Math.sin(a),y+u*Math.sin(a)+v*Math.cos(a)];
        const [w,d]=kind==='stack'?[18.75,6.5]:[11,14];
        assert.ok(rings.some(r=>fits([point(w,d),point(-w,d),point(-w,-d),point(w,-d)],r)));
        if(kind==='crane'){
          const [e,n]=point(0,-45);
          assert.ok(!rings.some(r=>fits([[e,n],[e+.1,n],[e,n+.1]],r)));
        }
      }
    }else if(src.name==='oil')assert.equal(types.filter(k=>k==='tanker').length,2);
    else {
      assert.ok(types.some(k=>['jet','prop','wide'].includes(k)));
      if(/lisbon|porto-airport/.test(src.name))assert.ok(types.includes('wide'));
      for(const [kind,x,y] of site.objects){
        if(kind==='van')continue;
        assert.ok(src.all.some(f=>f.tags.aeroway==='apron'&&f.rings&&
          fits([[x,y],[x+1,y],[x,y+1]],f.rings)));
      }
    }
  }
});

test('generic liveries, deterministic finite geometry and lower distant aircraft cost',()=>{
  const files=['models.js','plugin.js','sites.js'].map(f=>readFileSync('client/infrastructure/'+f,'utf8'));
  assert.doesNotMatch(files.join(''),/\b(TAP|SATA|Ryanair|easyJet|Emirates|Lufthansa|Airbus|Boeing)\b/i);
  for(const kind of new Set(sites.flatMap(s=>s.objects.map(o=>o[0])))){
    const near=model(kind,1,true), far=model(kind,1,false);
    assert.deepEqual(near,model(kind,1,true));
    if(['prop','jet','wide','stack'].includes(kind))assert.ok(far.indices.length<near.indices.length);
    for(const g of [near,far]){
      assert.equal(g.positions.length,g.colors.length);
      assert.ok(g.positions.every(Number.isFinite)&&g.colors.every(Number.isFinite));
      assert.ok(g.indices.every(i=>i>=0&&i<g.positions.length/3));
      assert.equal(g.indices.length%3,0);
    }
  }
});

test('camera submissions, rebasing, zone changes, tide and disposal',()=>{
  const scene=new THREE.Group(), settings={date:new Date(10000000)};
  const ctx={THREE,scene,settings};
  plugin.init(ctx);
  const cameras=JSON.parse(readFileSync('tools/qa/cameras/tour-w79-infra.json'));
  for(const {name,lon,lat} of cameras.filter(c=>/airport|port|alcantara/.test(c.name))){
    const zone=zoneForLonLat(lon,lat), [e,n]=project(zone,lon,lat);
    ctx.player={zone,e,n};
    ctx.origin={e,n};
    plugin.update(0,ctx);
    assert.ok(scene.children.length);
    let tris=0;
    for(const m of scene.children){
      assert.ok(m.isInstancedMesh&&m.instanceMatrix.array.every(Number.isFinite));
      tris+=m.count*m.geometry.index.count/3;
      if(m.name.includes('ship'))assert.notEqual(m.position.y,0);
    }
    const mesh=scene.children[0], old=mesh.position.x;
    ctx.origin.e+=256;
    plugin.update(0,ctx);
    assert.equal(mesh.position.x,old-256);
    console.log(name,scene.children.length,'draws',tris,'triangles');
  }
  const last=scene.children[0];
  ctx.player={zone:0,e:0,n:0};
  plugin.update(0,ctx);
  assert.equal(scene.children.length,0);
  assert.ok(last.disposed);
  plugin.dispose();
  assert.ok(last.geometry.disposed&&last.material.disposed);
});

test('W356 catalogue and submissions stay within the original batch envelope',()=>{
  const counts={};
  for(const {objects} of sites)for(const [kind] of objects)counts[kind]=(counts[kind]??0)+1;
  assert.deepEqual(counts,{jet:78,wide:3,prop:33,van:38,ship:8,tanker:2,crane:32,stack:407});
  const scene=new THREE.Group(), settings={date:new Date(0)};
  plugin.init({THREE,scene,settings});
  try {
    for(const {name,lon,lat} of JSON.parse(readFileSync('tools/qa/cameras/polish-w356.json'))){
      const zone=zoneForLonLat(lon,lat),[e,n]=project(zone,lon,lat);
      plugin.update(0,{player:{zone,e,n},origin:{e,n},settings});
      const triangles=scene.children.reduce((sum,m)=>sum+m.count*m.geometry.index.count/3,0);
      console.log(name,scene.children.length,triangles);
      assert.ok(scene.children.length<=12 && triangles<30000);
      if(!/ridge|cacilhas|funchal/.test(name))assert.ok(triangles>0);
    }
  } finally { plugin.dispose(); }
});

const roundTwo=JSON.parse(readFileSync('tools/qa/cameras/polish-w356-r2.json'));

test('Round 2 ISO boxes use supported 20 and 40 foot modules in all paint variants',()=>{
  for(let variant=0;variant<4;variant++){
    const mesh=model('stack',variant,true);
    assert.deepEqual(mesh,model('stack',variant,true));
    const sizes=new Set();
    for(let i=0;i<mesh.positions.length;i+=12){
      const quad=mesh.positions.slice(i,i+12);
      if(quad.some((v,j)=>j%3===1&&v<0)){
        assert.ok(quad.every((v,j)=>j%3!==1||v===-2.8||v===0));
        continue; // retaining edge below the ISO cells
      }
      for(let axis=0;axis<3;axis++){
        const values=quad.filter((_,k)=>k%3===axis);
        const mm=Math.round((Math.max(...values)-Math.min(...values))*1000);
        // Dark walls along the central slot span several whole layers.
        if(axis===1 && mm>2591)assert.equal(mm%2591,0);
        else sizes.add(mm);
      }
    }
    assert.deepEqual([...sizes].sort((a,b)=>a-b),[0,2438,2591,6058,12192]);
  }
});

test('Round 2 ferry fittings follow Life batches without sharing buffers or drawing stale vessels',()=>{
  const scene=new THREE.Group(), batches=new Map();
  const ctx={THREE,scene,player:{zone:0,e:0,n:0},origin:{e:0,n:0},services:{life:{models:{batches}}}};
  plugin.init(ctx);
  try{
    for(const kind of ['ferry','catamaran']){
      const mesh=new THREE.InstancedMesh({}, {}, 2);
      mesh.visible=true;
      mesh.instanceMatrix.array.set([1,0,0,0,0,1,0,0,0,0,1,0,14,1,34,1]);
      batches.set(kind,{mesh});
      const g=model(kind,0,true);
      assert.deepEqual(g,model(kind,0,true));
      assert.ok(g.indices.length/3<=200 && g.positions.every(Number.isFinite));
    }
    plugin.update(0,ctx);
    assert.equal(scene.children.length,2);
    const fitting=scene.children[0],source=batches.get('ferry').mesh;
    assert.notEqual(fitting.instanceMatrix.array,source.instanceMatrix.array);
    assert.deepEqual(fitting.instanceMatrix.array,source.instanceMatrix.array);
    source.instanceMatrix.array[12]=-88;
    source.count=1;
    batches.delete('catamaran');
    plugin.update(0,ctx);
    assert.equal(fitting.count,1);
    assert.equal(fitting.instanceMatrix.array[12],-88);
    assert.equal(scene.children[1].visible,false);
    plugin.update(0,{...ctx,services:{}});
    assert.equal(fitting.visible,false);
    assert.ok(!source.disposed);
  }finally{plugin.dispose();}
  assert.equal(scene.children.length,0);
});

test('Round 2 cameras retain bounded batches and target the Madeira apron and a scheduled ferry',async()=>{
  const {createService,decodePath,collectTransit,localServiceSeconds}=await import('../../client/life/transit.js');
  const route=(await import('../../client/life/routes.generated.js')).default.find(r=>r.id==='Cacilhas');
  const service=createService(route,route.paths.map(decodePath));
  const scene=new THREE.Group();
  plugin.init({THREE,scene});
  try{
    assert.equal(roundTwo.length,10);
    for(const c of roundTwo){
      const zone=zoneForLonLat(c.lon,c.lat),[e,n]=project(zone,c.lon,c.lat);
      plugin.update(0,{player:{zone,e,n},origin:{e,n},settings:{date:new Date(0)}});
      const tris=scene.children.reduce((sum,m)=>sum+m.count*m.geometry.index.count/3,0);
      console.log(c.name,scene.children.length,tris);
      assert.ok(scene.children.length<=12 && tris<30000);
      const [x,y]=project(zone,c.target.lon,c.target.lat);
      if(c.name==='w356-madeira-apron'){
        assert.ok(sites.some(s=>s.z===zone && s.objects.some(([kind,u,v])=>kind==='jet' && Math.hypot(u-x,v-y)<1)));
        assert.ok(scene.children.some(m=>m.name.includes('jet')));
      }
      if(c.name==='w356-cais-do-sodre'){
        const t=localServiceSeconds(Date.parse(c.date+'T00:00:00Z')/1000+3600*c.time);
        assert.ok(collectTransit([service],t,{zone,e,n},250).some(p=>Math.hypot(p.at.e-x,p.at.n-y)<5));
      }
    }
  }finally{plugin.dispose();}
});
