import assert from 'node:assert/strict';
import test from 'node:test';
import { needsBake } from './bake.mjs';
import { project, tileOf } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS, bridgeDeckHeight, bridgeForLine } from '../../client/landmarks/bridge-decks.js';
import { roadSpans } from '../../client/landmarks/bridge-spans.js';
import { crossings } from '../../client/landmarks/river-crossings.js';
import { secondarySpans } from '../../client/landmarks/secondary-spans.js';
import reviewViews from '../../tools/qa/cameras/polish-w341-r17.json' with {type:'json'};
import spanViews from '../../tools/qa/cameras/polish-w341-r11.json' with {type:'json'};
import riverViews from '../../tools/qa/cameras/polish-w341-r9.json' with {type:'json'};
import { createBridgeNight } from '../../client/landmarks/bridge-night.js';
import { createLandmark, disposeLandmark, prepareLandmarkLevels } from '../../client/landmarks/models.js';
import { APRIL25_TOWER_STATION, april25CableHeight } from '../../client/landmarks/bridges.js';
import { adapter, bounds3, partsFor, meshStats } from './elevations.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w341-r8.json' with {type:'json'};

const THREE={...adapter,InstancedBufferGeometry:adapter.BufferGeometry};

// Clip against the actual lane prism. A single axis-aligned bounding
// box overestimates clearance intrusions on inclined braces and girders.
function crosses(part,lo,hi) {
  return part.triangles.some(triangle=>{
    let points=triangle;
    for (let k=0;k<3;k++) for(const sign of [-1,1]) {
      if (!points.length) return false;
      const plane=sign<0?lo[k]:hi[k],out=[];
      let a=points.at(-1);
      for (const b of points) {
        const left=sign*(a[k]-plane)<=0,right=sign*(b[k]-plane)<=0;
        if (left!==right) {
          const t=(plane-a[k])/(b[k]-a[k]);
          out.push(a.map((x,j)=>x+(b[j]-x)*t));
        }
        if (right) out.push(b);
        a=b;
      }
      points=out;
    }
    return points.length>0;
  });
}
function site(id){
  const overlay=roadSpans.find(s=>s.id===id) ?? crossings.find(s=>s.id===id) ?? secondarySpans.find(s=>s.id===id);
  if(overlay)return overlay;
  const [lat,lon]=BRIDGE_PLACEMENTS[id==='vasco-estuary'?'ponte-vasco-da-gama':id];
  const [e,n]=project(0,lon,lat);
  return {e,n};
}

function fixture(id) {
  const origin=site(id),scene=new adapter.Group(),camera=new adapter.Object3D();
  const runtime=createBridgeNight({THREE,scene,camera,origin,world:{zone:0},uniforms:{uNight:{value:0}}});
  const update=distance=>{
    camera.position.set(distance,50,0);
    runtime.update();
    return scene.children.find(c=>c.userData.landmark===id);
  };
  return {runtime,scene,update,camera};
}

test('round 17 review poses retain the Cristo Rei position and the two close views',()=>{
  const [cristo,almada,sand]=validateCameras(reviewViews,{complete:true}).slice(-3);
  assert.deepEqual([cristo.lat,cristo.lon,cristo.h],[38.687,-9.17,60]);
  for(const [pose,original] of [[almada,'almada-anchorage-50m'],[sand,'ponte-dom-luis-santarem-50m']]){
    const source=spanViews.find(p=>p.name===original);
    for(const key of ['lon','lat','h','yaw','pitch'])assert.equal(pose[key],source[key]);
  }
});

test('round 11 absolute bridge cameras have the required slant ranges',()=>{
  const cameras=validateCameras(spanViews,{complete:true});
  assert.equal(cameras.length,24);
  for(const id of [...secondarySpans.map(s=>s.id),'ponte-25-de-abril','almada-anchorage'])
    for (const distance of [50,300,1500]){
      const c=cameras.find(p=>p.name===id+'-'+distance+'m');
      assert.ok(c && Number.isFinite(c.h) && c.eye==null);
      const [x,y]=project(0,c.lon,c.lat),[a,b]=project(0,c.target.lon,c.target.lat);
      assert.ok(Math.abs(Math.hypot(a-x,b-y,c.target.h-c.h)-distance)<.01);
    }
});

for (const {id,e,n,yaw,ways,halfSpan} of secondarySpans)
  test(id+' retains one deterministic span and clears its v10 ways across three tiers',needsBake,t=>{
    const [tx,ty]=tileOf(0,e,n),s=Math.sin(yaw),c=Math.cos(yaw);
    const read=tileReader('data/tiles-v10'), samples=[], seen=new Set();
    for(let x=tx-2;x<=tx+2;x++)for(let y=ty-2;y<=ty+2;y++)
      for(const road of read(0,x,y)?.roads??[]) {
        const crossing=ways.length && [156254214,19850910,19854868,393135519,633313617,
          1207118575,1131616635,309999292,1111666523,1486266371].includes(road.id);
        if(!ways.includes(road.id) && !crossing)continue;
        assert.equal(bridgeForLine(0,road.id),undefined);
        for(const [k,h] of road.z.entries()){
          const dx=road.pts[2*k]+512*x-e,dy=road.pts[2*k+1]+512*y-n;
          const u=c*dx+s*dy,v=s*dx-c*dy;
          if(!crossing)seen.add(road.id);
          if(Math.abs(u)<=halfSpan && Math.abs(v)<16) samples.push([u,v,h,road.width/2-.15]);
        }
      }
    assert.deepEqual(seen,new Set(ways));
    const a=fixture(id),b=fixture(id);
    // Measure across the span, independent of its rotation in the map.
    const show=(f,d)=>{
      f.camera.position.set(s*d,50,c*d);
      f.runtime.update();
      return f.scene.children.find(m=>m.userData.landmark===id);
    };
    let previous=Infinity;
    try {
      for(const [tier,d] of [50,300,1500].entries()){
        const root=show(a,d),other=show(b,d);
        assert.equal(root.userData.spanDetail,tier);
        assert.equal(a.scene.children.filter(m=>m.visible && m.userData.landmark===id).length,1);
        const stats=meshStats(root);
        t.diagnostic(id+' '+tier+' '+JSON.stringify(stats));
        assert.ok(stats.triangles<previous && stats.triangles<=15000 && stats.draws<=4);
        previous=stats.triangles;
        const buffers=r=>r.children.map(m=>[m.geometry.attributes.position.array,m.instanceMatrix?.array]);
        assert.deepEqual(buffers(root),buffers(other));
        assert.equal(root.rotation.y,yaw);
        root.rotation.y=0;
        const boxes=partsFor(root).map(part=>({part,...bounds3([part])}));
        assert.ok(boxes.every(p=>p.part.points.every(v=>v.every(Number.isFinite))));
        for(const [u,v,h,half] of samples) {
          const blockage=boxes.find(p=>p.minX<=u && p.maxX>=u && p.top>h+.2 && p.bottom<h+5 &&
            p.minY<v+half && p.maxY>v-half && crosses(p.part,[u-.01,h+.2,v-half],[u+.01,h+5,v+half]));
          assert.ok(!blockage,'lane blocked '+[u,v,h,blockage?.part.material]);
        }
        if(id==='ponte-dom-luis-santarem'){
          // Ground owns the complete pier set. No freestanding masonry
          // below the lower chord, even on the exposed mid-river sand.
          for(const p of boxes) for(const [x,y,z] of p.part.points){
            assert.ok(y>=16.195-.0097*x-6.2,'orphan Santa Iria pier');
            assert.ok(Math.abs(z)<5,'outside the surveyed deck');
          }
        }
        if(!ways.length) {
          const base=boxes.find(p=>p.part.name==='Recessed soffit');
          assert.equal(base.part.material,'landmark.iron');
          assert.ok(base.bottom<49 && base.top>52 && base.top<64.8);
          const owner='ponte-sao-joao', key='0/0/'+[tx,ty].join('/');
          a.runtime.add(key,{children:[{visible:true,userData:{landmark:owner}}]});
          assert.equal(show(a,d),root);
          assert.equal(a.scene.children.find(m=>m.userData.landmark===owner)?.visible,false);
          a.runtime.remove(key);
          assert.equal(show(a,d),root);
          assert.ok(a.scene.children.find(m=>m.userData.landmark===owner)?.visible);
        }
      }
    } finally {a.runtime.dispose(); b.runtime.dispose();}
    assert.equal(a.scene.children.length,0);
  });

test('bridge views have three exact target ranges and absolute altitudes',()=>{
  const cameras=validateCameras(views,{complete:true});
  assert.equal(cameras.length,30);
  const seen=new Set();
  for (const [i,c] of cameras.entries()){
    const distance=[50,300,1500][i%3];
    assert.ok(c.name.endsWith('-'+distance+'m'));
    assert.equal(c.eye,undefined);
    seen.add(c.name.replace(/-\d+m$/,''));
    const [x,y]=project(0,c.lon,c.lat), [a,b]=project(0,c.target.lon,c.target.lat);
    assert.ok(Math.abs(Math.hypot(a-x,b-y,c.target.h-c.h)-distance)<.01);
  }
  assert.equal(seen.size,10);
});

for(const [id,count,grade] of [
  ['ponte-edgar-cardoso',48],['ponte-salgueiro-maia',72],['vasco-estuary',0],
  ['ponte-maria-pia',0,59.8],['ponte-sao-joao',0,64.8],['ponte-do-infante',0,73.8],
]) test(id+' has one deterministic structure and preserves the road or regional owner',t=>{
  const {runtime,scene,update}=fixture(id);
  const repeat=fixture(id);
  try {
    const root=update(50);
    const stats=meshStats(root);
    t.diagnostic(JSON.stringify(stats));
    const profiledStay = ['ponte-edgar-cardoso','ponte-salgueiro-maia'].includes(id);
    assert.ok(stats.triangles<=3600 && stats.draws<=(profiledStay?4:3));
    let cables=0;
    for (const m of root.children) {
      if (m.material.name==='landmark.roadStay') cables+=m.count;
      assert.ok(!m.material.transparent && m.material.depthWrite!==false);
      assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
      if (m.isInstancedMesh) assert.ok(m.instanceMatrix.array.every(Number.isFinite));
    }
    assert.equal(cables,count);
    const matrices=r=>r.children.map(m=>[m.instanceMatrix?.array,m.geometry.attributes.position.array]);
    assert.deepEqual(matrices(root),matrices(repeat.update(profiledStay?50:1500)));
    if(grade) {
      const {e,n}=site(id);
      const key='0/0/'+tileOf(0,e,n).join('/');
      // The deck, rather than the top of the new 1.2 m parapet, carries traffic.
      const parts=partsFor(root);
      assert.ok(Math.abs(bounds3(parts).top-grade-1.2)<.01);
      assert.ok(parts.some(p=>p.triangles.some(t=>t.every(v=>Math.abs(v[1]-grade)<.01)
        && Math.max(...t.map(v=>v[2]))-Math.min(...t.map(v=>v[2]))>3)),id+' rail/road datum');
      const owner={visible:true,userData:{landmark:id}};
      runtime.add(key,{children:[owner]});
      assert.equal(update(300).visible,false);
      owner.visible=false;
      assert.equal(update(300).visible,true);
      runtime.remove(key);
    }
    if(profiledStay) assert.equal(update(1500).userData.spanDetail,2);
    else assert.equal(update(1500),root);
    assert.equal(update(18001).visible,false);
  } finally {
    runtime.dispose(); repeat.runtime.dispose();
    assert.equal(scene.children.length,0);
  }
});

test('approach supports reach v10 ground or the waterline in all three tiers',needsBake,()=>{
  const world=createWorld(tileReader('data/tiles-v10'));
  const sites=[
    ['ponte-25-de-abril',[[-1090,8.6,40],[-982,9.2,40],[982,9.2,38]]],
    ['ponte-dom-luis-i',[-171,-96.5,-68.5,129.5,157.5,171].map(x=>[x,4.4,60])],
  ];
  for(const [id,stations] of sites){
    const [lat,lon,degrees]=BRIDGE_PLACEMENTS[id];
    const [e,n]=project(0,lon,lat),angle=-degrees*Math.PI/180;
    const c=Math.cos(angle),s=Math.sin(angle);
    const root=prepareLandmarkLevels(createLandmark(id,{THREE:adapter}));
    try {
      for(const {object} of root.levels){
        const masonry=partsFor(object,false).filter(p=>/\.(granite|concrete)$/.test(p.material))
          .map(p=>bounds3([p]));
        for(const [x,offset,head] of stations)for(const z of [-offset,offset]){
          const ground=world.ground(0,e+x*c+z*s,n+x*s-z*c).h;
          const shaft=masonry.find(b=>b.minX<x && b.maxX>x && b.minY<z && b.maxY>z &&
            b.top>=head-.01 && b.bottom<=Math.max(0,ground)+.01);
          assert.ok(shaft,id+' missing support at '+[x,z,ground]);
        }
      }
    } finally {disposeLandmark(root);}
  }
});

test('Almada fallback carries its saddle without a concrete wall across the truss',()=>{
  const {runtime,update}=fixture('ponte-25-de-abril');
  try{
    const root=update(1200);
    root.rotation.y=0;
    const blocks=partsFor(root).filter(p=>p.material==='landmark.concrete')
      .map(p=>bounds3([p])).filter(b=>Math.abs((b.minX+b.maxX)/2-982)<.01);
    assert.ok(blocks.every(b=>b.top<=69.711));
    assert.ok(blocks.some(b=>Math.abs(b.top-69.71)<.001));
    const crosshead=partsFor(root).find(p=>p.material==='landmark.red' &&
      p.points.some(([x,y,z])=>Math.abs(x-977.35)<.001 && Math.abs(y-69.71)<.001 && Math.abs(z-14.76)<.001));
    assert.ok(crosshead,'fallback crosshead reaches the anchorage');
  }finally{runtime.dispose();}
});

test('25 de Abril side cables sag below the chord while both traffic portals remain open',()=>{
  const a=APRIL25_TOWER_STATION;
  assert.equal(april25CableHeight(0),90.4);
  assert.equal(april25CableHeight(a),185.8);
  assert.ok(april25CableHeight((982+a)/2)<(185.8+84)/2);
  const root=prepareLandmarkLevels(createLandmark('ponte-25-de-abril',{THREE:adapter}));
  try {
    for(const {object} of root.levels){
      const parts=partsFor(object,false).map(p=>({part:p,...bounds3([p])}));
      const south=parts.filter(p=>p.part.material==='landmark.concrete' &&
        Math.abs((p.minX+p.maxX)/2-982)<.01);
      assert.ok(south.every(p=>p.top<=69.711),'concrete in south truss');
      assert.ok(south.some(p=>Math.abs(p.top-69.71)<.001),'unseated crosshead');
      for(const x of [-a,a,982,-982]) for(const [low,high,half] of [[73.25,79,4],[82.1,88,10.5]]) {
        assert.ok(!parts.some(p=>p.minX<x+2 && p.maxX>x-2 && p.minY<half && p.maxY>-half &&
          p.bottom<high && p.top>low && crosses(p.part,[x-2,low,-half],[x+2,high,half])),
          'blocked portal '+[x,low]);
      }
    }
    for(const [id,y] of [[22286596,82],[10073105,82],[26739898,73],[22281159,73]])
      assert.equal(bridgeForLine(0,id).height,y);
  } finally { disposeLandmark(root); }
});

test('25 de Abril keeps legible anchor setbacks and seated bearings across LODs',()=>{
  const id='ponte-25-de-abril';
  const root=prepareLandmarkLevels(createLandmark(id,{THREE:adapter}));
  const eps=.002, near=(a,b)=>Math.abs(a-b)<eps;
  const banks=[
    {x:982,base:38,width:39,depth:29,roof:69.71},
    {x:-982,base:40,width:35,depth:28.6,roof:69.95},
  ];
  try {
    for (const [level,{object}] of root.levels.entries()) {
      const parts=partsFor(object,false).map(p=>({material:p.material,...bounds3([p])}));
      for (const {x,base,width,depth,roof} of banks) {
        const centre=b=>near((b.minX+b.maxX)/2,x);
        const masonry=parts.filter(b=>b.material==='landmark.concrete' && centre(b) &&
          b.bottom>=base-eps && b.top<=roof+eps);
        const outline=masonry.filter(b=>b.maxY-b.minY>=15 && b.top-b.bottom<.7).sort((a,b)=>a.top-b.top);
        assert.ok(outline.length>=5,'concrete setbacks persist in the far silhouette');
        assert.ok(near(outline[0].maxX-outline[0].minX,width));
        assert.ok(near(outline[0].maxY-outline[0].minY,depth));
        assert.ok(near(outline.at(-1).top,roof));
        for(let i=1;i<outline.length;i++) {
          assert.ok(outline[i-1].maxY-outline[i].maxY>=1-eps,'lateral setback reads from oblique cameras');
        }
        assert.ok(masonry.some(b=>near(b.bottom,base) && b.minY<0 && b.maxY>0));
        assert.ok(parts.some(b=>b.material==='landmark.red' && centre(b) && near(b.bottom,roof) &&
          near(b.top,72.59) && b.maxY>14),'crosshead seated on the concrete and below the running rails');
        for (const side of [-1,1]) {
          assert.ok(parts.some(b=>b.material==='landmark.iron' && centre(b) &&
            b.minY<side*14.6 && b.maxY>side*14.6 && b.bottom<84 && b.top>84),'cable seated in dark saddle');
        }
        const access=parts.filter(b=>b.material==='landmark.iron' && b.minX>x-width/2 && b.maxX<x+width/2 &&
          b.bottom>base && b.top<base+7);
        if (level<2) {
          assert.ok(access.some(b=>near(b.top-b.bottom,2.45)),'recessed service door');
          assert.ok(access.some(b=>near(b.top-b.bottom,.86)),'recessed vent');
        } else assert.equal(access.length,0,'far tier drops service hardware');
      }
      for (const x of [-1090,1090]) for (const z of [-4.2,4.2]) {
        const stem=parts.filter(b=>b.material==='landmark.concrete' &&
          b.minX<x && b.maxX>x && b.minY<z && b.maxY>z && b.top<74);
        assert.ok(stem.some(b=>near(b.top,61.3) && b.bottom<=40+eps));
        assert.ok(stem.some(b=>near(b.bottom,61.2) && near(b.top,71.52)));
        assert.ok(stem.some(b=>near(b.bottom,71.52) && near(b.top,72.4)));
      }
    }
  }finally{disposeLandmark(root);}
});

test('central stays clear all four graded carriageways and claim only the structural mask',needsBake,()=>{
  const read=tileReader('data/tiles-v10');
  for (const [i,ids] of [[0,[278456056,278457026]],[1,[77344939,132475576]]]) {
    const {id,e,n,yaw}=roadSpans[i], {runtime,update}=fixture(id);
    const [tx,ty]=tileOf(0,e,n),s=Math.sin(yaw),c=Math.cos(yaw);
    const seen=new Set();
    try {
      const root=update(50);
      assert.equal(root.rotation.y,yaw);
      // The road samples below are projected into the bridge's local frame.
      root.rotation.y=0;
      const boxes=partsFor(root).map(p=>({part:p,...bounds3([p])}));
      for(let x=tx-1;x<=tx+1;x++)for(let y=ty-1;y<=ty+1;y++){
        for(const road of read(0,x,y)?.roads??[]) {
          if(!ids.includes(road.id))continue;
          const registered=bridgeForLine(0,road.id);
          assert.equal(registered.bridge.landmark,id);
          assert.equal(registered.modelSurface,false);
          for(let k=0;k<road.z.length;k++){
            const dx=road.pts[2*k]+512*x-e,dy=road.pts[2*k+1]+512*y-n;
            const u=c*dx+s*dy,v=s*dx-c*dy;
            if(Math.abs(u)>(i?285:202.5))continue;
            const h=bridgeDeckHeight(registered.profile,u)+.05;
            seen.add(road.id);
            const inside=road.width/2-.6;
            assert.ok(!boxes.some(b=>b.minX<=u && b.maxX>=u && b.minY<v+inside &&
              b.maxY>v-inside && b.top>h+.2 && b.bottom<h+5 &&
              crosses(b.part,[u-.01,h+.2,v-inside],[u+.01,h+5,v+inside])),id+' clearance '+[u,v,h]);
          }
        }
      }
      assert.deepEqual(seen,new Set(ids));
    } finally {runtime.dispose();}
  }
});

const routes = new Map([
  ['ponte-da-leziria',[346357916,346357917]],
  ['ponte-valenca-tui',[48258508,498946461,30641204,30641206]],
  ['ponte-de-santa-clara',[20001256,468418302,1009704334,1063184238]],
  ['ponte-rainha-santa-isabel',[286674764,642367218,641722254,641678769,641678768,891729312]],
]);

test('all river sites have three measured camera ranges',()=>{
  const cameras=validateCameras(riverViews,{complete:true});
  assert.equal(cameras.length,3*crossings.length);
  for(const {id} of crossings) for (const distance of [50,300,1500]) {
    const c=cameras.find(v=>v.name===id+'-'+distance+'m');
    assert.ok(c && Number.isFinite(c.h) && c.eye==null);
    const [x,y]=project(0,c.lon,c.lat), [a,b]=project(0,c.target.lon,c.target.lat);
    assert.ok(Math.abs(Math.hypot(a-x,b-y,c.target.h-c.h)-distance)<.01);
  }
});

for (const {id,e,n,yaw,owner} of crossings) test(id+' preserves river geometry and lane clearance',needsBake,t=>{
  const a=fixture(id), b=fixture(id);
  try {
    const root=a.update(50);
    assert.equal(root.rotation.y,yaw);
    const stats=meshStats(root);
    t.diagnostic(JSON.stringify(stats));
    assert.ok(stats.triangles<=8500 && stats.draws<=6);
    const shape=object=>object.children.map(m=>[m.material.name,m.instanceMatrix?.array,m.geometry.attributes.position.array]);
    assert.deepEqual(shape(root),shape(b.update(1500)));
    assert.ok(root.children.every(m=>!m.material.transparent && m.material.depthWrite!==false));
    assert.equal(a.update(300),root);
    assert.ok(a.update(1500).visible);
    assert.equal(a.update(4501).visible,false);
    const key='0/0/'+tileOf(0,e,n).join('/');
    a.runtime.add(key,{children:[{visible:true,userData:{landmark:id}}]});
    assert.equal(a.update(50).visible,!owner && id!=='ponte-da-leziria');
    a.runtime.remove(key);
    assert.ok(a.update(50).visible);
    root.rotation.y=0;
    const boxes=partsFor(root).map(part=>({part,...bounds3([part])}));
    assert.ok(boxes.length && boxes.every(({part})=>part.points.every(p=>p.every(Number.isFinite))));
    if (owner) {
      assert.ok(boxes.some(({part})=>part.name==='35 arches and spandrels'));
      return;
    }
    if (id==='ponte-rainha-santa-isabel')
      assert.equal(boxes.filter(p=>p.part.material==='landmark.roadStay').length,56);
    const read=tileReader('data/tiles-v10'), ids=routes.get(id), seen=new Set();
    const [tx,ty]=tileOf(0,e,n),s=Math.sin(yaw),c=Math.cos(yaw);
    for(let x=tx-1;x<=tx+1;x++)for(let y=ty-1;y<=ty+1;y++) {
      const tile=read(0,x,y);
      if (!tile) continue;
      for (const road of [...tile.roads,...(tile.rails??[])]) {
        if (!ids.includes(road.id)) continue;
        seen.add(road.id);
        const registered=bridgeForLine(0,road.id);
        if(id==='ponte-da-leziria') {
          assert.equal(registered.bridge.landmark,id);
          assert.equal(registered.modelSurface,false);
        } else assert.equal(registered,undefined);
        const rail=road.width<1.7;
        const inside=rail?1.64:road.width/2-.35;
        for (const [k,raw] of road.z.entries()) {
          const dx=road.pts[2*k]+512*x-e,dy=road.pts[2*k+1]+512*y-n;
          const u=c*dx+s*dy,v=s*dx-c*dy;
          if(registered && (u<registered.range[0] || u>registered.range[1]))continue;
          const h=registered?registered.height+.05:raw, high=h+(rail?5.5:4.7);
          const hits=boxes.filter(p=>p.minX<=u && p.maxX>=u && p.minY<v+inside &&
            p.maxY>v-inside && p.top>h+.2 && p.bottom<high &&
            crosses(p.part,[u-.01,h+.2,v-inside],[u+.01,high,v+inside]));
          assert.equal(hits.length,0,'obstruction at '+[road.id,u,v,h,hits[0]?.part.material]);
        }
      }
    }
    assert.deepEqual(seen,new Set(ids));
  } finally { a.runtime.dispose(); b.runtime.dispose(); }
});
