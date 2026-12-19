import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { PROFILES, usesTesouraRoof } from '../../client/buildings/appearance.js';
import { historicSlabPlan, historicStreetKind, OVAR_TILE_METRES, STREET_PERIOD, STREET_PERIOD_MASK,
  STREET_PERIOD_SHIFT } from '../../client/buildings/historic-streets.js';
import { cleanRing, signedArea } from '../../client/buildings/polygon.js';
import { tesouraRoof } from '../../client/buildings/roofs.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sizes } from './fixture.js';
import { round24Sources } from './round24-scene.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

// These recorded geometry pins predate wall clutter (a High/Ultra detail-2 feature with its own
// budget, covered by wall-clutter.test.js), so they build with clutter off.
globalThis.PORTUGAL_WALL_CLUTTER = 0;
// Wall trim (wall-trim.js, covered by wall-trim.test.js) is likewise a later High/Ultra detail-2 pass.
globalThis.PORTUGAL_WALL_TRIM = 0;

const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const views=json('../../tools/qa/cameras/buildings-sample-r48.json');
const ownerIds=[281346614,542351195,1012048250,245063956,473672489,527370852];
const tileAt=(level,x,y)=>{
  const path=new URL(`../../data/tiles-v10/0/${level}/${x}/${y}.bin.gz`,import.meta.url);
  if (existsSync(path)) return decodeTile(gunzipSync(readFileSync(path)));
};
const periodKind=word=>(word&STREET_PERIOD_MASK)>>STREET_PERIOD_SHIFT;

test('historic street profiles preserve authored colours, ordinary historic flags and protected exclusions',()=>{
  assert.ok(PROFILES.length<1<<STREET_PERIOD_SHIFT);
  const fixture={id:1,archetype:ARCH.HISTORIC_TOWNHOUSE,levels:3,flags:BF.HISTORIC,
    material:MAT.AUTO,facadeColor:-1};
  const finish={arch:ARCH.HISTORIC_TOWNHOUSE,key:'bld.facade',style:STYLE.AVEIRO_NOUVEAU,
    material:MAT.PLASTER,appearance:[1,0,0,0]};
  const geometry={finish,ring:[[0,0],[7,0],[7,10],[0,10]],area:70,min:0};
  const at=(lon,lat)=>{
    const [originX,originY]=project(ZONE.MAINLAND,lon,lat);
    return {zone:ZONE.MAINLAND,originX,originY};
  };
  const ovar=at(-8.6248,40.8584);
  const results=Array.from({length:60},(_,id)=>historicStreetKind({...fixture,id},geometry,ovar));
  assert.ok(results.filter(kind=>kind===STREET_PERIOD.tiles).length>24);
  assert.ok(results.includes(STREET_PERIOD.townhouse));
  assert.equal(historicStreetKind({...fixture,facadeColor:0xe98e6a},geometry,ovar),STREET_PERIOD.townhouse);
  assert.equal(historicStreetKind({...fixture,material:MAT.AZULEJO,facadeColor:0xdecfab},geometry,ovar),STREET_PERIOD.tiles);
  assert.equal(historicStreetKind(fixture,geometry,at(-8.4270,41.5503)),STREET_PERIOD.granite);
  assert.equal(historicStreetKind(fixture,geometry,at(-8.2931,41.4428)),STREET_PERIOD.timber);
  assert.equal(historicStreetKind(fixture,geometry,at(-7.6505,37.1263)),STREET_PERIOD.algarve);
  assert.equal(historicStreetKind({...fixture,facadeColor:0xde9969},geometry,at(-7.6505,37.1263)),
    STREET_PERIOD.paintedAlgarve);
  for (const change of [{flags:BF.LANDMARK},{landmark:3},{heritage:true},{flags:BF.PART},
    {tags:{heritage:'2'}},{tags:{start_date:'1974'}},{tags:{building:'church'}},
    {caop:{municipalityCode:'0000'}},{archetype:ARCH.MODERN_APARTMENT}])
    assert.equal(historicStreetKind({...fixture,...change},geometry,ovar),0);
  assert.equal(historicStreetKind(fixture,geometry,at(-7.1,39.0)),0);
});

test('a clear frontage can project slabs on every upper storey within its eave',()=>{
  const front={a:[0,0],len:6.4,eyeDistance:13};
  const finish={historicStreet:STREET_PERIOD.tiles,ground:3.26,floor:3.04,bay:2.5};
  const geometry={ground:18,eave:31};
  const building={levels:4};
  const street={partyRanges:()=>[]};
  const full=historicSlabPlan(front,finish,geometry,building,street);
  assert.equal(new Set(full.map(s=>s.z)).size,3);
  assert.ok(full.every(s=>s.z+1.74<=geometry.eave && s.u-s.width*.5>0 && s.u+s.width*.5<front.len));
  assert.deepEqual(historicSlabPlan(front,finish,geometry,building,{partyRanges:()=>[[0,6.4]]}),[]);
  assert.deepEqual(historicSlabPlan(front,{...finish,balcony:true},geometry,building,street),[]);
});

onlyWithBake('real Guimaraes arcade back wall has separate door and shop bays and a downward-facing soffit',async()=>{
  const pose=views.find(view=>view.name==='guimaraes-rainha-maria-street');
  const eye=project(ZONE.MAINLAND,pose.lon,pose.lat), [x,y]=tileOf(0,...eye);
  const tiles=[-1,0,1].flatMap(dx=>[-1,0,1].map(dy=>tileAt(0,x+dx,y+dy))).filter(Boolean);
  const id=473672489, tile=tiles.find(candidate=>candidate.buildings.some(b=>b.id===id));
  assert.ok(tile);
  const key=[0,0,tile.x,tile.y].join('/');
  await buildTilePayload({zone:0,x:tile.x,y:tile.y,level:0,key,quality:'high',distance:0,facadeEye:eye,
    pluginIds:['landscape'],neighbours:tiles.filter(t=>t!==tile)},
    tile,{styleRuralBuildings,ground:{buildTerrain:()=>[]},buildings:{buildBuildings(input,opts){
      let front;
      const ranges=new Map();
      const meshes=buildBuildings(input,{...opts,onArcades(building,plan){
        if(building.id===id) front=plan.fronts[0];
      },onGeometry(building,layer,first,end){
        if(building.id===id) {
          if(!ranges.has(layer)) ranges.set(layer,[]);
          ranges.get(layer).push([first,end]);
        }
      }});
      assert.equal(front?.kind,'sobrado');
      const atFront=(vertices,index)=>{
        const [px,h,pn]=vertices.subarray(index*3,index*3+3);
        const ax=px-front.a[0], ay=-pn-front.a[1];
        return {depth:front.ux*ay-front.uy*ax,along:front.ux*ax+front.uy*ay,h};
      };
      const indices=(mesh)=>[...new Set(ranges.get(mesh.key).flatMap(([first,end])=>
        [...mesh.indices.subarray(first,end)]))];
      const shell=meshes.find(mesh=>mesh.key==='bld.facade');
      const rear=indices(shell).filter(i=>{
        const {depth,along,h}=atFront(shell.positions,i);
        return Math.abs(depth-front.depth)<.01 && along>.32 && along<front.len-.32 && h<=front.ceiling+.01;
      });
      assert.equal(rear.length,front.bays*4);
      assert.ok(rear.some(i=>shell.attrs.aFlags.array[i]&BF.HAS_SHOPS));
      assert.ok(rear.some(i=>!(shell.attrs.aFlags.array[i]&BF.HAS_SHOPS)));
      const roof=meshes.find(mesh=>mesh.key==='bld.roof.tile');
      assert.ok(indices(roof).some(i=>{
        const {depth,along,h}=atFront(roof.positions,i);
        return depth>.55 && depth<=front.depth+.01 && along>.25 && along<front.len-.25 &&
          Math.abs(h-front.ceiling)<.01 && roof.normals[i*3+1]<-.9;
      }));
      return meshes;
    }}});
  assert.equal(OVAR_TILE_METRES,.14);
});

onlyWithBake('Tavira real parcel retains three seated tesoura room hips',()=>{
  const pose=views.at(-1),eye=project(ZONE.MAINLAND,pose.lon,pose.lat);
  const [x,y]=tileOf(0,...eye);
  const tiles=[-1,0,1].flatMap(dx=>[-1,0,1].map(dy=>tileAt(0,x+dx,y+dy))).filter(Boolean);
  const tile=tiles.find(t=>t.buildings.some(b=>b.id===527370852));
  const building=tile.buildings.find(b=>b.id===527370852);
  assert.equal(building.roofShape,ROOF.HIPPED);
  const ring=cleanRing(building.ring), top=building.groundZ+building.height;
  assert.ok(usesTesouraRoof(building,tile,ring,signedArea(ring),building.appearanceEra));
  const roof=tesouraRoof(ring,building.roofDirection,top-building.roofHeight,building.roofHeight,false);
  assert.equal(roof.rooms,3);
  assert.ok(Math.abs(Math.max(...roof.faces.flat().map(p=>p[2]))-top)<1e-6);
});

onlyWithBake('six real worker frontages retain their original draw batches and budget',async t=>{
  assert.equal(views.length,6);
  const archive=JSON.parse(gunzipSync(readFileSync(new URL('./r48/round47-source.json.gz',import.meta.url))));
  const links=round24Sources(file=>archive[file],47);
  const {buildBuildings:before}=await import(links.previous('build.js'));
  links.deregister();
  for (const [i,pose] of views.entries()) {
    const eye=project(ZONE.MAINLAND,pose.lon,pose.lat), [x,y]=tileOf(0,...eye);
    const tiles=[-1,0,1].flatMap(dx=>[-1,0,1].map(dy=>tileAt(0,x+dx,y+dy))).filter(Boolean);
    const eyeOwner=tiles.find(tile=>tile.x===x && tile.y===y);
    const owner=tiles.find(tile=>tile.buildings.some(b=>b.id===ownerIds[i]));
    assert.ok(owner,pose.name);
    const grade=terrainSampler(eyeOwner)(eye[0]-eyeOwner.originX,eye[1]-eyeOwner.originY);
    assert.ok(Math.abs(pose.h-grade-1.7)<.03,pose.name);
    for (const tile of new Set([eyeOwner,owner])) {
      const {x,y}=tile,key=[0,0,x,y].join('/');
      await buildTilePayload({zone:0,x,y,level:0,key,quality:'high',distance:0,facadeEye:eye,
        pluginIds:['landscape'],neighbours:tiles.filter(t=>t!==tile)},
        tile,{styleRuralBuildings,ground:{buildTerrain:()=>[]},buildings:{buildBuildings(input,opts){
          const ranges=[], slabs=[];
          const historical={...opts,nearWindowReveals:false,roofDetail:false}; // Rounds 58-59 roof detail is High-tier extra (2x policy)
          const meshes=buildBuildings(input,{...historical,onHistoricSlabs(b,s){ slabs.push([b.id,s.length]); },
            onGeometry(b,key,p,q){ if (key==='bld.facade') ranges.push([b.id,p,q]); }});
          const a=sizes(meshes), b=sizes(before(input,historical));
          assert.equal(a.groups,b.groups,pose.name);
          assert.ok(a.triangles<=1.10*b.triangles && a.bytes<=1.10*b.bytes,pose.name);
          const facade=meshes.find(m=>m.key==='bld.facade');
          const words=facade.attrs.aAppearance.array;
          const marked=ranges.filter(([,p,q])=>facade.indices.subarray(p,q).some(v=>periodKind(words[v*4])));
          if (tile===owner) assert.ok(marked.some(([id])=>id===ownerIds[i]),pose.name+' target');
          assert.ok(slabs.reduce((sum,[,count])=>sum+count,0)<=18,pose.name);
          t.diagnostic(pose.name+' '+key+' '+JSON.stringify({before:b,after:a,marked:marked.length,slabs}));
          return meshes;
        }}});
    }
  }
});

test('720p comparisons expose period vocabulary in each requested street',()=>{
  const report=json('./r48/readback.json');
  for (const {name} of views) {
    assert.ok(report[name].moreThan20>1500,name);
    assert.ok(report[name].changedSurfaces['32']>10000,name);
  }
});

test('paired 1440p detailed and compact profiles retain the draw and p95 budgets',()=>{
  const control='lisboa-rua-augusta-200';
  for (const file of ['gpu','gpu-compact']) {
    const report=json(`./r48/${file}.json`);
    for (const {name} of views) assert.ok(report[name],name);
    for (const [name,{baseline,candidate,deltaP95}] of Object.entries(report)) {
      assert.equal(baseline.frames,120,name);
      assert.equal(candidate.frames,120,name);
      assert.equal(candidate.draws,baseline.draws,name);
      assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)),name);
      assert.ok(deltaP95<=.4,name);
    }
  }
  const first=json('./r48/gpu-optimized-first.json')[control];
  const repeat=json('./r48/gpu.json')[control];
  const trials=[...first.trials,...repeat.trials];
  assert.equal(trials.length,6);
  for (const {baseline,candidate,deltaP95} of trials) {
    assert.equal(baseline.frames,120);
    assert.equal(candidate.frames,120);
    assert.equal(candidate.draws,baseline.draws);
    assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)));
  }
  const sorted=trials.map(({deltaP95})=>deltaP95).sort((a,b)=>a-b);
  assert.ok((sorted[2]+sorted[3])*.5<=.4,control);
});
