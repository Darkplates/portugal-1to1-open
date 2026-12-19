import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bakeReader, test } from './bake.mjs';
import { project, tileOf } from '../../shared/geo.js';
import { createLandmarkBridgeService } from '../../client/engine/landmarks.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { buildRoads } from '../../client/ground/roads.js';
import { BRIDGE_PLACEMENTS, bridgeDeckHeight, bridgeForLandmark, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { bridgeTrafficProfile, bridgeTransitDatum } from '../../client/landmarks/bridge-line-profile.js';
import { bridgeLightPlan } from '../../client/landmarks/bridge-light-plans.js';
import { createBridgeNight } from '../../client/landmarks/bridge-night.js';
import { CARMONA_STEEL_START, EDGAR_GRADES } from '../../client/landmarks/bridge-crossing-surveys.js';
import { marechalCarmona } from '../../client/landmarks/carmona.js';
import { douroFoundations } from '../../client/landmarks/douro-foundations.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { createWorld } from '../../tools/qa/pose/world.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { decodePath } from '../../client/life/transit.js';
import routes from '../../client/life/routes.generated.js';
import { adapter, bounds3, meshStats, partsFor } from './elevations.mjs';

const bridges = ['ponte-do-infante','ponte-sao-joao','ponte-maria-pia','ponte-do-freixo',
  'ponte-edgar-cardoso','ponte-salgueiro-maia','ponte-marechal-carmona','ponte-da-leziria',
  'ponte-internacional-do-guadiana'];
const read = bakeReader(), world = createWorld(read);
const close = (a,b) => Math.abs(a-b) < .001;

function frame(id) {
  const [lat,lon,angle,length] = BRIDGE_PLACEMENTS[id], [e,n] = project(0,lon,lat);
  const a = angle * Math.PI / 180, c=Math.cos(a), s=Math.sin(a);
  return {e,n,length,world:(x,z=0)=>[e+c*x-s*z,n-s*x-c*z]};
}

test('round 22 covers each crossing with two absolute-altitude cameras', () => {
  const poses = validateCameras(JSON.parse(readFileSync(new URL(
    '../../tools/qa/cameras/polish-w341-r22.json',import.meta.url))),{complete:true});
  assert.equal(poses.length,18);
  for (const id of bridges) {
    const cameras=poses.filter(p=>p.name.startsWith(id+'-'));
    assert.equal(cameras.length,2);
    for (const p of cameras) assert.ok(p.target && Number.isFinite(p.h) && p.eye===undefined);
  }
});

for (const id of bridges) test(id+' follows its mapped span grades over the wet channel',t=>{
  const basis=frame(id), [tx,ty]=tileOf(0,basis.e,basis.n);
  const owner=bridgeForLandmark(id), seen=new Set(), raw=[], corrected=[];
  assert.ok(owner?.ids.length);
  assert.ok(Array.from({length:11},(_,i)=>(i-5)*basis.length/10).some(x=>
    world.ground(0,...basis.world(x)).water));
  for(let x=tx-2;x<=tx+2;x++)for(let y=ty-2;y<=ty+2;y++) {
    const tile=read(0,x,y);
    for(const source of tile?.roads??[]) {
      if(!owner.ids.includes(source.id))continue;
      const profile=bridgeTrafficProfile(0,source.id);
      assert.equal(profile.bridge,owner);
      const graded=profiledBridgeRoad(tile,source);
      assert.ok(graded.parts.some(part=>part.owner===owner) || graded.parts.every(part=>part.owner===undefined));
      const [lo,hi]=profile.range;
      for (const [i,z] of source.z.entries()) {
        const x=tile.originX+source.pts[2*i], y=tile.originY+source.pts[2*i+1];
        const u=bridgeStation(profile.axis,x,y);
        if(u>=lo && u<=hi)raw.push(z);
      }
      for (const { road, owner:mask } of graded.parts) {
        if (!mask) continue;
        seen.add(road.id);
        assert.equal(mask,owner);
        for (const [i,h] of road.z.entries()) {
          const x=tile.originX+road.pts[2*i], y=tile.originY+road.pts[2*i+1];
          const u=bridgeStation(profile.axis,x,y);
          assert.ok(u>=lo-.00001 && u<=hi+.00001, 'mask ends at the model');
          const expected=profile.height??bridgeDeckHeight(profile.profile,u);
          assert.ok(close(h,expected), road.id+' at '+u);
          corrected.push(h);
        }
      }
    }
  }
  if (id==='ponte-maria-pia') {
    assert.equal(raw.length,0,'historic deck has no active baked railway');
  } else {
    assert.ok(seen.size && raw.length>12 && corrected.length>=raw.length);
    const summary=arr=>[Math.min(...arr),Math.max(...arr)].map(h=>h.toFixed(2)).join('–');
    t.diagnostic('v10 way heights '+summary(raw)+' m, authored '+summary(corrected)+' m');
  }
});

test('fallback masking claims the old structure and leaves the running surfaces alone',()=>{
  const id='ponte-marechal-carmona', owner=bridgeForLandmark(id), basis=frame(id);
  const [tx,ty]=tileOf(0,basis.e,basis.n);
  const tile=read(0,tx,ty);
  const ground=buildRoads(tile);
  assert.ok(ground.some(mesh=>mesh.attrs?.[owner.attribute]),'Ground tags old supports');
  assert.ok(ground.some(mesh=>mesh.key==='gnd.asphalt' && !mesh.attrs?.[owner.attribute]),'pavement is untagged');
  const service=createLandmarkBridgeService(), scene=new adapter.Group(), camera=new adapter.Object3D();
  const THREE={...adapter,InstancedBufferGeometry:adapter.BufferGeometry};
  const world={zone:0};
  const runtime=createBridgeNight({THREE,scene,camera,world,origin:basis,uniforms:{uNight:{value:0}},
    services:{landmarks:service},settings:{quality:'high'}});
  const structure={visible:true,geometry:{attributes:{[owner.attribute]:{}}}};
  const pavement={visible:true,geometry:{attributes:{}}};
  service.onTileAdded('real',{children:[structure,pavement]},{zone:0,level:0});
  try {
    runtime.update();
    assert.ok(!structure.visible && pavement.visible);
    world.zone=1;
    runtime.update();
    assert.ok(structure.visible && pavement.visible);
  } finally { runtime.dispose(); service.dispose(); }
});

test('São João scheduled routes have a common contact datum while Maria Pia remains disused',()=>{
  const sao=frame('ponte-sao-joao'), maria=frame('ponte-maria-pia');
  for(const id of ['Alfa-Norte','CP-Porto-Aveiro']) {
    const route=routes.find(route=>route.id===id);
    for(const row of route.paths) {
      const {points}=decodePath(row);
      const profile=bridgeTrafficProfile(0,14262188);
      let inner=0;
      for(let i=0;i<points.length;i+=3) {
        const [e,n,h]=points.subarray(i,i+3);
        const station=bridgeStation(profile.axis,e,n), distance=Math.hypot(e-sao.e,n-sao.n);
        if(Math.abs(station)>sao.length/2-5 || distance>Math.abs(station)+1)continue;
        assert.ok(close(bridgeTransitDatum(0,id,e,n,h,true),64.975));
        inner++;
      }
      assert.ok(inner>8);
    }
    assert.equal(bridgeTransitDatum(0,id,maria.e,maria.n,47,true),47);
  }
});

test('Carmona retains five open 103.5 m spans within the indexed deck envelope',()=>{
  for(const detail of [0,1,2]) {
    const concrete=new adapter.MeshStandardMaterial({name:'concrete',color:0xbcb8af});
    const iron=new adapter.MeshStandardMaterial({name:'iron',color:0x573f3d});
    const bridgePavement=new adapter.MeshStandardMaterial({name:'bridgePavement',color:0x535350});
    const weatheredLimestone=new adapter.MeshStandardMaterial({name:'weatheredLimestone',color:0x8e877a});
    const g=new ModelBuilder(adapter,{concrete,iron,bridgePavement,weatheredLimestone},'Carmona');
    marechalCarmona(g,detail);
    const root=g.finish(), parts=partsFor(root);
    const {triangles,draws}=meshStats(root);
    assert.ok(triangles<10800 && draws<=4);
    for(let i=0;i<5;i++){
      const centre=CARMONA_STEEL_START+(i+.5)*103.5;
      const piers=parts.filter(p=>p.material==='concrete'&&p.points.some(pt=>pt[1]<2));
      assert.ok(piers.every(p=>p.points.every(pt=>Math.abs(pt[0]-centre)>3)));
      assert.ok(parts.some(p=>p.material==='iron'&&p.points.some(pt=>Math.abs(pt[0]-centre)<6 && pt[1]>17)));
    }
  }
});

test('the Douro footing additions extend the same shafts into sampled v10 terrain',()=>{
  for(const [id,count] of [['ponte-sao-joao',3],['ponte-do-freixo',11]]) {
    const concrete=new adapter.MeshStandardMaterial({color:0xbcb8af});
    const g=new ModelBuilder(adapter,{concrete},id);
    douroFoundations(g,id);
    const parts=partsFor(g.finish());
    assert.equal(parts.length,count);
    for(const part of parts) {
      const bounds=bounds3([part]), x=(bounds.minX+bounds.maxX)/2, z=(bounds.minY+bounds.maxY)/2;
      const h=world.ground(0,...frame(id).world(x,z)).h;
      assert.ok(bounds.bottom<h && bounds.top>bounds.bottom);
    }
  }
});

test('Edgar Cardoso places lamps on each corrected grade',()=>{
  const heads=bridgeLightPlan('ponte-edgar-cardoso').filter(p=>p.kind==='deck');
  assert.equal(heads.length,20);
  for(const head of heads) assert.ok(close(head.y,bridgeDeckHeight(EDGAR_GRADES[head.z<0?0:1],head.x)+7.05));
});
