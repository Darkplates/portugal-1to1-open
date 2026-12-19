import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { NEAR_WINDOW_REVEAL_DEPTH, RELIEF_BACK, RELIEF_SHADED } from '../../client/buildings/facade-relief.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { ARCH, BF, ROOF, STYLE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { building, sizes } from './fixture.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { round24Sources } from './round24-scene.mjs';
import { assertRoofOnlyCompact, round56Build } from './round56-control.mjs';

// Quarter offices (quarter-offices.js, covered by quarter-offices.test.js) are a later High/Ultra content pass:
// these recorded pins keep the buildings as the tile maps them.
globalThis.PORTUGAL_QUARTER_OFFICES = 0;

const read = file => readFileSync(new URL(file,import.meta.url));
const streetViews = ['r43','r49'].flatMap(round =>
  JSON.parse(read(`../../tools/qa/cameras/buildings-sample-${round}.json`)).filter(pose=>pose.name.endsWith('-street')));
const tileAt = (level,x,y) => {
  const file=new URL(`../../data/tiles-v10/0/${level}/${x}/${y}.bin.gz`,import.meta.url);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : undefined;
};
const neighboursAt=(x,y)=>[-1,0,1].flatMap(dx=>[-1,0,1]
  .map(dy=>dx || dy ? tileAt(0,x+dx,y+dy) : null)).filter(Boolean);
const close = (a,b) => Math.abs(a-b)<.002;

const screenSlope=Math.tan(67*Math.PI/360);
function apertureDistance(wall, opening, eye, pose) {
  if ((eye[0]-wall.a[0])*wall.nx-(eye[1]-wall.a[1])*wall.nz<=.5) return Infinity;
  const u=(opening.x0+opening.x1)/(2*wall.length);
  const de=wall.a[0]+u*(wall.b[0]-wall.a[0])-eye[0];
  const dn=wall.a[1]+u*(wall.b[1]-wall.a[1])-eye[1];
  const dh=wall.ground+(opening.z0+opening.z1)/2-pose.h;
  const sy=Math.sin(pose.yaw), cy=Math.cos(pose.yaw), sp=Math.sin(pose.pitch), cp=Math.cos(pose.pitch);
  const along=sy*de-cy*dn, right=cy*de+sy*dn;
  const up=cp*dh+sp*along, depth=-cp*along+sp*dh;
  return depth>.1 && Math.abs(up)<depth*screenSlope && Math.abs(right)<depth*screenSlope*16/9
    ? Math.hypot(de,dn) : Infinity;
}

function inspectOpening(mesh, wall, opening, depth, requireSill = false) {
  const {a,b,ground,length,nx,nz} = wall;
  const tx = (b[0]-a[0])/length, ty = (b[1]-a[1])/length;
  const projectVertex = i => {
    const [e,h,n] = mesh.positions.subarray(i*3,i*3+3);
    return [(e-a[0])*tx-(n+a[1])*ty,h-ground,(e-a[0])*nx+(n+a[1])*nz];
  };
  const [x,z] = [(opening.x0+opening.x1)/2,(opening.z0+opening.z1)/2];
  const words = mesh.attrs.aAppearance.array;
  let back=0, head=0, sill=0, left=0, right=0;
  for (let i=0; i<mesh.positions.length/3; i++) {
    const word = words[i*4];
    if (!(word&RELIEF_BACK) && word!==RELIEF_SHADED) continue;
    const [s,h,d] = projectVertex(i);
    if (!(close(s,opening.x0) || close(s,opening.x1)) ||
        !(close(h,opening.z0) || close(h,opening.z1)) || !close(d,-depth)) continue;
    if (word!==RELIEF_SHADED) back++;
    else {
      if (mesh.normals[i*3+1]<-.96 && close(h,opening.z1)) head++;
      if (mesh.normals[i*3+1]>.96 && close(h,opening.z0)) sill++;
      const side = mesh.normals[i*3]*tx-mesh.normals[i*3+2]*ty;
      if (close(s,opening.x0) && side>.96) left++;
      if (close(s,opening.x1) && side<-.96) right++;
    }
  }
  assert.ok(back>=4 && head>=2 && left>=2 && right>=2 && (!requireSill || sill>=2),
    JSON.stringify({opening,back,head,sill,left,right}));
  const sameSide = ([x0,z0],[x1,z1]) => (x-x0)*(z1-z0)-(z-z0)*(x1-x0);
  for (let i=0; i<mesh.indices.length; i+=3) {
    const pa=projectVertex(mesh.indices[i]), pb=projectVertex(mesh.indices[i+1]), pc=projectVertex(mesh.indices[i+2]);
    if (![pa,pb,pc].every(p=>close(p[2],0))) continue;
    const facing=(pb[0]-pa[0])*(pc[1]-pa[1])-(pb[1]-pa[1])*(pc[0]-pa[0]);
    if (facing<=0) continue;
    const signs = [sameSide(pa,pb),sameSide(pb,pc),sameSide(pc,pa)];
    assert.ok(!signs.every(d=>d>=0) && !signs.every(d=>d<=0),
      JSON.stringify({opening,wall,triangle:[pa,pb,pc],indices:[...mesh.indices.subarray(i,i+3)],signs}));
  }
}

const archive=JSON.parse(gunzipSync(read('./r52/round51-source.json.gz')));
const source=round24Sources(file=>archive[file],51);
const {buildBuildings:round51}=await import(source.previous('build.js'));
source.deregister();
const round52Archive=JSON.parse(gunzipSync(read('./r53/round52-source.json.gz')));
const round52Source=round24Sources(file=>round52Archive[file],52);
const {buildBuildings:round52}=await import(round52Source.previous('build.js'));
round52Source.deregister();

function apertureReport(meshes, received, inspect) {
  const facade=meshes.find(mesh=>mesh.key==='bld.facade');
  if (!facade) return [];
  return [...received.values()].map(({building,wall,openings,total})=>{
    assert.equal(openings.length,total,'a physical facade must emit its full plan');
    if (inspect) for (const opening of new Set([openings[0],openings.at(-1)]))
      inspectOpening(facade,wall,opening,NEAR_WINDOW_REVEAL_DEPTH);
    return {id:building.id,a:wall.a.slice(0,2),b:wall.b.slice(0,2),openings};
  });
}

async function workerBuild(tile, x, y, level, eye, capture, distance = level ? 800 : 0, neighbours = [], quality = 'high') {
  const key=[0,level,x,y].join('/');
  return buildTilePayload({zone:0,x,y,level,key,quality,distance,facadeEye:eye,neighbours,
    pluginIds:['landscape']},tile,{styleRuralBuildings,ground:{buildTerrain:()=>[]},
    buildings:{buildBuildings(input,opts){ return capture(input,opts); }}});
}

onlyWithBake('Round 52 complete L0 aperture plans survive walking and an absent load eye',async t=>{
  let count=0, estate=0;
  const [down]=JSON.parse(read('../../tools/qa/cameras/buildings-sample-r52.json'));
  for (const pose of streetViews) {
    const eye=project(0,pose.lon,pose.lat), [x,y]=tileOf(0,...eye);
    const shifted=pose.name==='odivelas-facades-street' ? project(0,down.lon,down.lat) : [eye[0]+40,eye[1]];
    const tile=tileAt(0,x,y);
    const neighbours=neighboursAt(x,y);
    if(pose.name==='odivelas-facades-street') {
      assert.deepEqual(tileOf(0,...shifted),[x,y]);
      assert.ok(Math.abs(Math.hypot(shifted[0]-eye[0],shifted[1]-eye[1])-40)<.002);
      const ground=terrainSampler(tile)(shifted[0]-tile.originX,shifted[1]-tile.originY);
      assert.ok(Math.abs(down.h-ground-1.7)<.002);
    }
    let initial, reference, after, withShift, withoutEye;
    const collect=(input,opts,inspect=false)=>{
      const received=new Map();
      const meshes=round52(input,{...opts,onNearWindowReveal(building,wall,opening,depth,{openingCount:total}){
        assert.equal(depth,NEAR_WINDOW_REVEAL_DEPTH);
        assert.ok(Number.isInteger(total) && total>=1);
        if (!received.has(wall)) received.set(wall,{building,wall,total,openings:[]});
        received.get(wall).openings.push(opening);
      }});
      return {meshes,report:apertureReport(meshes,received,inspect)};
    };
    await workerBuild(tile,x,y,0,eye,(input,opts)=>{
      assert.equal(opts.detail,2);
      const old=round51(input,opts);
      const {meshes,report}=collect(input,opts,true);
      initial=report;
      reference=sizes(old);
      after=sizes(meshes);
      return meshes;
    },0,neighbours);
    await workerBuild(tile,x,y,0,shifted,(input,opts)=>{
      const {meshes,report}=collect(input,opts);
      withShift=report;
      return meshes;
    },0,neighbours);
    await workerBuild(tile,x,y,0,undefined,(input,opts)=>{
      const {meshes,report}=collect(input,opts);
      withoutEye=report;
      return meshes;
    },800,neighbours);
    if (pose.name==='odivelas-facades-street') {
      const target=initial.find(facade=>facade.id===1361433135 && facade.a[1]<257 && facade.b[1]<257);
      assert.ok(target,'the translated Amorosa view needs a complete facade past the former ring');
      const a=target.a.map((v,i)=>v+[tile.originX,tile.originY][i]);
      const dx=target.b[0]-target.a[0], dy=target.b[1]-target.a[1], length=Math.hypot(dx,dy);
      const distances=target.openings.map(({x0,x1})=>{
        const u=(x0+x1)/(2*length);
        const e=a[0]+u*dx, n=a[1]+u*dy;
        return [Math.hypot(e-eye[0],n-eye[1]),Math.hypot(e-shifted[0],n-shifted[1])];
      });
      assert.ok(distances.every(([before])=>before>60));
      assert.ok(distances.some(([,after])=>after<60));
    }
    assert.deepEqual(withShift,initial,pose.name);
    assert.deepEqual(withoutEye,initial,pose.name);
    assert.equal(after.groups,reference.groups,pose.name);
    assert.ok(after.triangles<=reference.triangles*1.10,pose.name);
    assert.ok(after.bytes<=reference.bytes*1.10,pose.name);
    if(pose.name.startsWith('setubal')) estate+=initial.length;
    count+=initial.length;
    t.diagnostic(pose.name+' '+[0,0,x,y].join('/')+' '+JSON.stringify(
      {before:reference,after,facades:initial.length,windows:initial.reduce((n,f)=>n+f.openings.length,0)}));
  }
  assert.ok(count>0);
  assert.ok(estate>0);
});

test('the Évora rural and Guimarães historic Round 52 L0 owners retain the transfer budget',async t=>{
  for (const [round,name] of [
    ['r47','evora-monte-150m'],
    ['r48','guimaraes-rainha-maria-street'],
  ]) {
    const pose=JSON.parse(read(`../../tools/qa/cameras/buildings-sample-${round}.json`)).find(view=>view.name===name);
    const eye=project(0,pose.lon,pose.lat), [x,y]=tileOf(0,...eye);
    const tile=tileAt(0,x,y);
    await workerBuild(tile,x,y,0,eye,(input,opts)=>{
      const current=round52(input,opts);
      const before=sizes(round51(input,opts)), after=sizes(current);
      t.diagnostic(name+' '+[0,0,x,y].join('/')+' '+JSON.stringify({before,after}));
      assert.equal(after.groups,before.groups,name);
      assert.ok(after.triangles<=before.triangles*1.10,name+' triangles');
      assert.ok(after.bytes<=before.bytes*1.10,name+' transfer');
      return current;
    });
  }
});

test('Round 52 compact parent buffers are identical to the Round 51 source replay',async ()=>{
  const parents=new Map(streetViews.map(pose=>{
    const eye=project(0,pose.lon,pose.lat), xy=tileOf(1,...eye);
    return [xy.join('/'),{xy,eye}];
  }));
  for (const {xy:[x,y],eye} of parents.values())
    await workerBuild(tileAt(1,x,y),x,y,1,eye,(input,opts)=>{
      const current=round52(input,opts);
      assert.deepEqual(current,round51(input,opts),[x,y].join('/'));
      return current;
    });
});

const graca = JSON.parse(read('../../tools/qa/cameras/buildings-sample-r53.json'))
  .find(pose=>pose.name==='lisboa-graca-street');

function collectRevealBudget(input, opts, onWindowFacadeCandidate) {
  const faces = new Map();
  let budget;
  const meshes = buildBuildings(input, {...opts,onWindowFacadeCandidate,
    onNearWindowReveal(building, wall, opening, depth, {openingCount}) {
      assert.ok(depth>=.15 && depth<=.18);
      assert.ok(opening.x1-opening.x0>=.4-1e-8 && opening.z1-opening.z0>=.4-1e-8);
      assert.ok(Number.isInteger(opening.storey) && opening.storey>=0);
      if (!faces.has(wall)) faces.set(wall,{building,wall,depth,openingCount,openings:[]});
      faces.get(wall).openings.push(opening);
    },
    onNearWindowRevealBudget(report) {
      assert.equal(budget,undefined,'one allowance report per L0 tile');
      budget=report;
    },
  });
  const emitted = [...faces.values()];
  for (const {building,openingCount,openings} of emitted)
    assert.equal(openings.length,openingCount,`partial face on ${building.id}`);
  return {meshes,emitted,budget};
}

const detachedHouse=building({id:42,archetype:ARCH.DETACHED_HOUSE,style:STYLE.ALGARVE,flags:0,
  levels:1,height:4,roofHeight:1,roofShape:ROOF.GABLED});
const syntheticTile=buildings=>({zone:0,level:0,x:0,y:0,size:512,buildings});
const syntheticOptions={quality:'high',detail:2,streamedFacadeRelief:true,nearWindowReveals:true};

test('the Medium 15 percent cap cannot buy even one full reveal on a tiny isolated L0 shell',()=>{
  const tile=syntheticTile([detachedHouse]);
  const options={...syntheticOptions,quality:'medium'};
  const before=sizes(round52(tile,options));
  const {meshes,budget}=collectRevealBudget(tile,options);
  const after=sizes(meshes);
  assert.ok(budget.allowance<8,'four return quads alone need eight triangles');
  assert.ok(budget.eligibleOpenings>0);
  assert.equal(budget.selectedOpenings,0);
  assert.equal(after.groups,before.groups);
  assert.ok(after.triangles<=Math.floor(before.triangles*1.15));
});

test('Medium ample allowance keeps every typology and a tighter allowance drops tallest upper floors first',()=>{
  const options={...syntheticOptions,quality:'medium'};
  const oldTownHouse=building({id:43,ring:Float32Array.of(40,8,56,8,56,18,40,18),
    archetype:ARCH.HISTORIC_TOWNHOUSE,style:STYLE.LISBOA_BAIRRO_ALTO,flags:BF.HISTORIC|BF.HAS_SHOPS,levels:3});
  const apartment=building({id:44,ring:Float32Array.of(68,8,78,8,78,17,68,17),
    archetype:ARCH.MODERN_APARTMENT,style:STYLE.SUBURBAN_GENERIC,flags:0,
    roofShape:ROOF.FLAT,roofHeight:0,levels:5,height:15});
  // Complex open canopies fill the tile's existing triangle stock but
  // contribute no windows. Vary only that stock to exercise both outcomes.
  const canopies=Array.from({length:23},(_,i)=>building({id:50+i,archetype:ARCH.ROOF_ONLY,
    style:STYLE.DEFAULT,flags:0,levels:1,minHeight:2.5,height:3,roofShape:ROOF.FLAT,roofHeight:0,
    ring:Float32Array.from(Array.from({length:48},(_,k)=>[30+90*(i%5)+12*Math.cos(k*Math.PI/24),
      90+90*Math.floor(i/5)+12*Math.sin(k*Math.PI/24)]).flat())}));
  const full=collectRevealBudget(syntheticTile([detachedHouse,oldTownHouse,apartment,...canopies]),options);
  assert.equal(full.budget.selectedOpenings,full.budget.eligibleOpenings);
  assert.deepEqual(full.budget.trimmedBuildings,[]);
  assert.ok(full.emitted.some(({building,openings})=>building.id===42 && openings.some(o=>o.kind==='door')));
  assert.ok(full.emitted.some(({building,openings})=>building.id===43 && openings.some(o=>o.kind==='shop')));
  const fullFloors=full.emitted.filter(({building})=>building.id===44).flatMap(({openings})=>openings.map(o=>o.storey));
  assert.deepEqual([...new Set(fullFloors)].sort((a,b)=>a-b),[0,1,2,3,4]);
  const tight=collectRevealBudget(syntheticTile([detachedHouse,oldTownHouse,apartment,...canopies.slice(0,18)]),
    options);
  assert.equal(tight.budget.eligibleOpenings,full.budget.eligibleOpenings);
  assert.equal(tight.budget.streetFallback,false);
  assert.equal(tight.budget.trimmedBuildings.length,1);
  const [cut]=tight.budget.trimmedBuildings;
  assert.equal(cut.id,apartment.id);
  assert.ok(cut.trimmedStoreys.length>0);
  assert.deepEqual(cut.partiallyRetainedStoreys,[]);
  assert.deepEqual([...cut.retainedStoreys,...cut.trimmedStoreys.toReversed()],[0,1,2,3,4]);
});

test('all supported L0 openings share a dedicated allowance and preserve draw groups',async t=>{
  const quinta=streetViews.find(pose=>pose.name==='amadora-rua-macau-facades-street');
  const subjects=[...streetViews.map(pose=>({pose,name:pose.name})),{pose:graca,name:graca.name},
    {pose:quinta,name:'quinta-nova-courtyard-owner',owner:[-186,-197],id:813435218}];
  for (const {pose,name,owner,id} of subjects) await t.test(name,async sample=>{
    const eye=project(0,pose.lon,pose.lat), [x,y]=owner ?? tileOf(0,...eye);
    const tile=tileAt(0,x,y);
    const neighbours=neighboursAt(x,y);
    await workerBuild(tile,x,y,0,eye,(input,opts)=>{
      const witnessId=id ?? (pose.name==='odivelas-facades-street' ? 993310586 : undefined);
      const [e,n]=[eye[0]-tile.originX,eye[1]-tile.originY];
      const estate=pose.name==='setubal-bela-vista-estate-street';
      const estateId=384409353;
      const previousEstate={owner:0,inFrame:0,witness:0};
      const inFrame=(wall,opening)=>apertureDistance(wall,opening,[e,n],pose)<100;
      const before=sizes(round52(input,estate ? {...opts,onNearWindowReveal(building,wall,opening){
        previousEstate.owner++;
        previousEstate.inFrame+=Number(inFrame(wall,opening));
        previousEstate.witness+=Number(building.id===estateId);
      }} : opts));
      const toward=wall=>(e-wall.a[0])*wall.nx-(n-wall.a[1])*wall.nz;
      const candidates=[];
      const {meshes,budget,emitted}=collectRevealBudget(input,opts,witnessId && ((building,wall,front,cost,selected)=>{
        if (building.id!==witnessId || toward(wall)<.5) return;
        const [de,dn]=[(wall.a[0]+wall.b[0])*.5-e,(wall.a[1]+wall.b[1])*.5-n];
        const distance=Math.hypot(de,dn);
        if ((-de*Math.sin(pose.yaw)+dn*Math.cos(pose.yaw)) / distance>.5)
          candidates.push({a:wall.a,distance,front:front && {priority:front.priority,setback:front.setback,
            score:front.score,space:front.openSpace,lowestBandCost:front.lowestBandCost},cost,selected});
      }));
      const after=sizes(meshes);
      assert.ok(budget,`${pose.name} has no L0 budget report`);
      const {allowance,used,eligibleOpenings,selectedOpenings}=budget;
      const witness=emitted.filter(face=>witnessId===undefined || face.building.id===witnessId);
      const subjectFloors=[...new Set(witness.flatMap(face=>face.openings.map(o=>o.storey)))].sort((a,b)=>a-b);
      sample.diagnostic([0,0,x,y].join('/')+' '+JSON.stringify({before,after,allowance,used,eligibleOpenings,
        selectedOpenings,covered:budget.coveredOpenings,trimmedBuildings:budget.trimmedBuildings.length,subjectFloors}));
      if (witnessId) sample.diagnostic('witness '+witnessId+' '+JSON.stringify(
        candidates.sort((a,b)=>a.distance-b.distance).slice(0,6)));
      assert.equal(after.groups,before.groups,pose.name);
      // Rebased to quality-budgets policy (W340 tiers)
      assert.ok(after.triangles<=Math.floor(before.triangles*16.0),pose.name);
      const selected=emitted.flatMap(face=>face.openings);
      assert.ok(selected.length>0,`${pose.name} rendered no physical openings`);
      assert.equal(budget.selectedOpenings,selected.length,pose.name);
      assert.ok(budget.used<=budget.allowance,pose.name);
      if (budget.trimmedBuildings.length===0) assert.equal(budget.eligibleOpenings,selected.length,pose.name);
      const sourceParts=new Map();
      for (const building of input.buildings)
        sourceParts.set(building.id,(sourceParts.get(building.id) ?? 0)+1);
      let discarded=0;
      for (const cut of budget.trimmedBuildings) {
        assert.ok(cut.eligibleOpenings>cut.selectedOpenings,JSON.stringify(cut));
        // A baked multipolygon can contain several footprints with the same
        // relation ID; its discarded counts still contribute to the tile sum.
        if ((sourceParts.get(cut.id) ?? 1)===1) {
          const kept=emitted.filter(face=>face.building.id===cut.id).flatMap(face=>face.openings);
          assert.equal(kept.length,cut.selectedOpenings,JSON.stringify(cut));
          const keptStoreys=[...new Set(kept.map(opening=>opening.storey))].sort((a,b)=>a-b);
          assert.deepEqual(keptStoreys,[...cut.retainedStoreys,...cut.partiallyRetainedStoreys].sort((a,b)=>a-b),
            JSON.stringify(cut));
        }
        discarded+=cut.eligibleOpenings-cut.selectedOpenings;
      }
      assert.equal(budget.eligibleOpenings-selected.length,discarded,pose.name);
      if (estate) {
        const currentEstate={owner:selected.length,inFrame:0,witness:0};
        for (const {building,wall,openings} of emitted) {
          currentEstate.inFrame+=openings.filter(opening=>inFrame(wall,opening)).length;
          if (building.id===estateId) currentEstate.witness+=openings.length;
        }
        sample.diagnostic('Bela Vista camera and accepted block '+JSON.stringify({before:previousEstate,after:currentEstate}));
      }
      if (witnessId || pose===graca) {
        const exposed=witness.map(face=>({ ...face, openings:face.openings.filter(opening=>
          Number.isFinite(apertureDistance(face.wall,opening,[e,n],pose))) })).filter(face=>face.openings.length);
        assert.ok(exposed.length>0,`${name} has no witness in the camera frustum`);
        const facade=meshes.find(mesh=>mesh.key==='bld.facade');
        const face=exposed.find(face=>face.openings.some(opening=>opening.kind==='window'));
        assert.ok(face,`${pose.name} has no witness window`);
        inspectOpening(facade,face.wall,face.openings.find(opening=>opening.kind==='window'),face.depth,true);
        if (witnessId) assert.ok(exposed.some(face=>face.openings.some(opening=>opening.storey>=2)),
          `${name} must retain windows above the first two floors`);
        if (pose===graca) {
          const glazedDoor=witness.find(face=>face.openings.some(opening=>opening.kind==='door'||opening.kind==='shop'));
          assert.ok(glazedDoor,'Graça must have a physical glazed opening at ground level');
          inspectOpening(facade,glazedDoor.wall,glazedDoor.openings.find(opening=>opening.kind==='door'||opening.kind==='shop'),
            glazedDoor.depth,true);
        }
      }
      return meshes;
    },0,neighbours);
  });
});

onlyWithBake('the Round 53 worker uses the same cacheable aperture geometry for every load eye',async t=>{
  const original=streetViews.find(pose=>pose.name==='odivelas-facades-street');
  const [down]=JSON.parse(read('../../tools/qa/cameras/buildings-sample-r52.json'));
  const eye=project(0,original.lon,original.lat), [x,y]=tileOf(0,...eye);
  const shifted=project(0,down.lon,down.lat);
  const tile=tileAt(0,x,y);
  const neighbours=neighboursAt(x,y);
  const approach=[tile.originX-495,tile.originY+tile.size/2];
  let first;
  for (const [loadEye,distance] of [[eye,0],[shifted,40],[approach,495],[undefined,800]]) {
    await workerBuild(tile,x,y,0,loadEye,(input,opts)=>{
      const {meshes,emitted,budget}=collectRevealBudget(input,opts);
      const summary=emitted.map(({building,wall,openings})=>[building.id,wall.a,wall.b,openings]);
      if (first) {
        assert.equal(budget.allowance,first.budget.allowance,JSON.stringify({distance,loadEye,
          before:first.budget.baseTriangles,after:budget.baseTriangles}));
        assert.equal(summary.length,first.summary.length,JSON.stringify({distance,loadEye,
          before:first.budget.selectedOpenings,after:budget.selectedOpenings}));
        const different=summary.findIndex((face,index)=>JSON.stringify(face)!==JSON.stringify(first.summary[index]));
        assert.equal(different,-1,JSON.stringify({distance,loadEye,
          before:first.summary[different]?.slice(0,3),after:summary[different]?.slice(0,3)}));
        assert.equal(budget.selectedOpenings,first.budget.selectedOpenings);
      }
      else first={budget,summary,emitted};
      return meshes;
    },distance,neighbours);
  }
  const moved=[shifted[0]-tile.originX,shifted[1]-tile.originY];
  const remote=first.emitted.flatMap(({building,wall,openings})=>{
    const seen=openings.flatMap(opening=>{
      const after=apertureDistance(wall,opening,moved,down);
      if (after>75) return [];
      const u=(opening.x0+opening.x1)/(2*wall.length);
      const e=tile.originX+wall.a[0]+u*(wall.b[0]-wall.a[0]);
      const n=tile.originY+wall.a[1]+u*(wall.b[1]-wall.a[1]);
      const before=Math.hypot(e-eye[0],n-eye[1]);
      return before>60 ? [{storey:opening.storey,before,after}] : [];
    });
    return seen.length ? [{id:building.id,seen}] : [];
  });
  t.diagnostic('visible apertures past the old load ring '+JSON.stringify(remote));
  assert.ok(remote.length>0,'the view 40 m down the same street still needs physical apertures past the old ring');
});

onlyWithBake('the reveal rounds preserve compact and far buffers, with roof-only changes in rich L1',async ()=>{
  for (const level of [1,2]) {
    const parents=new Map([...streetViews,graca].map(pose=>{
      const eye=project(0,pose.lon,pose.lat), xy=tileOf(level,...eye);
      return [xy.join('/'),{xy,eye}];
    }));
    for (const {xy:[x,y],eye} of parents.values()) {
      const tile=tileAt(level,x,y);
      assert.ok(tile,[0,level,x,y].join('/'));
      await workerBuild(tile,x,y,level,eye,(input,opts)=>{
        const current=buildBuildings(input,opts);
        const key=[0,level,x,y].join('/');
        const approved=round52(input,opts);
        assert.deepEqual(round56Build(input,opts),approved,key);
        if (level===2) assert.deepEqual(current,approved,key);
        else assertRoofOnlyCompact(current,approved,key);
        return current;
      });
    }
  }
});

test('low quality emits physical L0 apertures within its own triangle and draw budget',async ()=>{
  const pose=streetViews.find(pose=>pose.name==='amadora-rua-macau-facades-street');
  const eye=project(0,pose.lon,pose.lat), [x,y]=tileOf(0,...eye);
  await workerBuild(tileAt(0,x,y),x,y,0,eye,(input,opts)=>{
    assert.equal(opts.detail,1);
    assert.equal(opts.streamedFacadeRelief,undefined);
    const before=sizes(round52(input,opts));
    const {meshes,budget,emitted}=collectRevealBudget(input,opts);
    const after=sizes(meshes);
    assert.ok(emitted.length>0 && budget.selectedOpenings>0);
    assert.equal(after.groups,before.groups);
    assert.ok(after.triangles<=Math.floor(before.triangles*1.15));
    const [{wall,openings:[opening],depth}]=emitted;
    inspectOpening(meshes.find(mesh=>mesh.key==='bld.facade'),wall,opening,depth,true);
    return meshes;
  },0,neighboursAt(x,y),'low');
});
