import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { belaVistaLots, belaVistaPaint, belaVistaRoof, belaVistaStoreys, BELA_VISTA_COMPACT,
  BELA_VISTA_PROFILE } from '../../client/buildings/bela-vista.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { BF, MAT, ROOF } from '../../shared/enums.js';
import { cleanRing } from '../../client/buildings/polygon.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sizes } from './fixture.js';
import { round24Sources } from './round24-scene.mjs';
import { assertRoofOnlyCompact, round56Build } from './round56-control.mjs';

const load=path=>readFileSync(new URL(path,import.meta.url));
const json=path=>JSON.parse(load(path));
const cameras=json('../../tools/qa/cameras/buildings-sample-r49.json');
const tileAt=(level,x,y)=>decodeTile(gunzipSync(load(`../../data/tiles-v10/0/${level}/${x}/${y}.bin.gz`)));
const target=384409353;
const street=cameras[0];

function envelopeTop(meshes, [key,first,end]) {
  const mesh=meshes.find(candidate=>candidate.key===key);
  let top=-Infinity;
  for (const vertex of mesh.indices.subarray(first,end)) top=Math.max(top,mesh.positions[vertex*3+1]);
  return top;
}

onlyWithBake('the estate bands and levels respect real tags and keep the same envelope',()=>{
  const tile=tileAt(0,-126,-248);
  const building=tile.buildings.find(b=>b.id===target);
  const ring=Array.from({length:building.ring.length/2},(_,i)=>building.ring.slice(i*2,i*2+2));
  const geometry={ring,area:800,finish:{arch:building.archetype,material:MAT.PLASTER}};
  assert.equal(building.facadeColor,-1);
  assert.ok(building.flags&BF.HEIGHT_ESTIMATED);
  assert.equal(belaVistaStoreys(building,building.height),3);
  assert.equal(belaVistaStoreys(building,5.9),building.levels);
  assert.equal(belaVistaStoreys({...building,flags:0},building.height),building.levels);
  assert.equal(belaVistaStoreys({...building,tags:{'building:levels':'4'}},building.height),4);
  const authored={...building,facadeColor:0x8c826d};
  assert.equal(belaVistaPaint(authored,geometry,tile,true),authored.facadeColor);
  assert.equal(belaVistaPaint({...building,flags:BF.LANDMARK},geometry,tile,true),undefined);
  assert.equal(belaVistaPaint(building,geometry,tile,true),belaVistaPaint({...building},geometry,tile,true));
  for (const width of [19,20,25.89,31.92,40.11,51.94,89.04]) {
    const span=width/belaVistaLots(width);
    if (width>=20) assert.ok(span>=10 && span<=16,width);
  }
  assert.deepEqual(street,json('../../tools/qa/cameras/buildings-sample-r47.json').find(p=>p.name===street.name));
});

onlyWithBake('mapped courtyard roofs use neutral flat decks while explicit roof inputs take priority',()=>{
  for (const [id,level,x,y] of [[-5718709,0,-126,-249],[-5718710,0,-126,-248],
    [target,0,-126,-248],[-5718709,1,-32,-63],[-5718710,1,-32,-62]]) {
    const tile=tileAt(level,x,y);
    const b=tile.buildings.find(building=>building.id===id);
    assert.ok(b,id);
    const geometry={ring:cleanRing(b.ring),holes:b.holes.map(hole=>cleanRing(hole,true))};
    const colour=belaVistaRoof(b,geometry,tile);
    assert.ok(colour!==undefined,id);
    const channels=[colour>>16,(colour>>8)&255,colour&255];
    assert.ok(Math.max(...channels)-Math.min(...channels)<16,id);
    for (const tagged of [{tags:{'roof:shape':'gabled'}},{roofColor:0x9b4427},{roofDirection:65},
      {flags:0},{flags:BF.HEIGHT_ESTIMATED|BF.LANDMARK},{roofShape:ROOF.NONE}])
      assert.equal(belaVistaRoof({...b,...tagged},geometry,tile),undefined,id);
  }
});

onlyWithBake('the street worker emits physical balconies, canopies and neutral courtyard decks',async t=>{
  const archive=JSON.parse(gunzipSync(load('./r49/round48-source.json.gz')));
  const links=round24Sources(file=>archive[file],48);
  const {buildBuildings:before}=await import(links.previous('build.js'));
  links.deregister();
  const estateArchive=JSON.parse(gunzipSync(load('./r51/round50-source.json.gz')));
  const estateLinks=round24Sources(file=>estateArchive[file],50);
  const {buildBuildings:approvedEstate}=await import(estateLinks.previous('build.js'));
  estateLinks.deregister();
  const revealArchive=JSON.parse(gunzipSync(load('./r53/round52-source.json.gz')));
  const revealLinks=round24Sources(file=>revealArchive[file],52);
  const {buildBuildings:legacyReveals}=await import(revealLinks.previous('build.js'));
  revealLinks.deregister();
  const eye=project(0,street.lon,street.lat);
  for (const [level,x,y,relation,front] of [[0,-126,-248,-5718710,true],[0,-126,-249,-5718709,false],
    [1,-32,-62,-5718710,true],[1,-32,-63,-5718709,false]]) {
    const tile=tileAt(level,x,y), key=[0,level,x,y].join('/');
    await buildTilePayload({zone:0,x,y,level,key,quality:'high',distance:level?800:0,facadeEye:eye,
      pluginIds:['landscape']},tile,{styleRuralBuildings,ground:{buildTerrain:()=>[]},buildings:{buildBuildings(input,opts){
      const ranges=[], courtyard=[], apertures=[], frozenRanges=[], frozenCourtyard=[];
      const meshes=buildBuildings(input,{...opts,onNearWindowReveal(b,wall,opening,depth){
        if (b.id===target) apertures.push({wall,opening,depth});
      },onGeometry(b,key,p,q){
        if (b.id===target) ranges.push([key,p,q]);
        if (b.id===relation) courtyard.push([key,p,q]);
      }});
      const frozen=round56Build(input,{...opts,onGeometry(b,key,p,q){
        if (b.id===target) frozenRanges.push([key,p,q]);
        if (b.id===relation) frozenCourtyard.push([key,p,q]);
      }});
      const approved=approvedEstate(input,opts);
      const a=sizes(meshes), b=sizes(approved), historical=sizes(before(input,opts));
      const round52=level ? undefined : sizes(legacyReveals(input,opts));
      t.diagnostic(key+' '+JSON.stringify({round48:historical,round50:b,round52,after:a}));
      assert.equal(b.groups,historical.groups);
      assert.ok(b.bytes<=1.1*historical.bytes && b.triangles<=1.1*historical.triangles,key);
      assert.equal(a.groups,b.groups);
      if (level) {
        assert.deepEqual(sizes(frozen),b,key);
        assertRoofOnlyCompact(meshes,approved,key);
      }
      // Round 53 has an independent L0 aperture allowance. Reproduce the
      // earlier ceiling before that allowance while testing active geometry below.
      else assert.ok(round52.bytes<=1.1*b.bytes && round52.triangles<=1.1*b.triangles,key);
      const shell=meshes.find(m=>m.key===(level?'bld.facade.far':'bld.facade'));
      const words=shell.attrs[level?'aBldLightGrid':'aAppearance'].array;
      if (front) assert.ok(words.some((word,i)=>level
        ? i%4===1 && (word>>>10)===BELA_VISTA_COMPACT
        : i%4===0 && (word&BELA_VISTA_PROFILE)!==0));
      const [roofKey,p,q]=courtyard.find(([key])=>key.startsWith('bld.roof.'));
      assert.equal(roofKey,'bld.roof.flat');
      const courtyardMesh=meshes.find(mesh=>mesh.key===roofKey);
      const courtyardBuilding=input.buildings.find(b=>b.id===relation);
      const courtyardTop=courtyardBuilding.groundZ+courtyardBuilding.height;
      const deck=courtyardTop-.52;
      let neutralDeck=0;
      for (const vertex of new Set(courtyardMesh.indices.subarray(p,q))) {
        const [r,g,b]=courtyardMesh.colors.subarray(vertex*3,vertex*3+3);
        const z=courtyardMesh.positions[vertex*3+1];
        if (Math.abs(z-deck)<.025 && Math.max(r,g,b)-Math.min(r,g,b)<16) neutralDeck++;
      }
      assert.ok(neutralDeck>=4,key);
      const frozenCourtyardTop=envelopeTop(frozen,frozenCourtyard.find(([key])=>key===roofKey));
      const cappedCourtyardTop=envelopeTop(meshes,[roofKey,p,q]);
      assert.ok(Math.abs(frozenCourtyardTop-courtyardTop)<.03,
        JSON.stringify({key,frozenCourtyardTop,courtyardTop}));
      // Check the coping on the base deck range, before resident equipment.
      assert.ok(cappedCourtyardTop>courtyardTop && cappedCourtyardTop-courtyardTop<=(level ? .12 : .10),
        JSON.stringify({key,cappedCourtyardTop,courtyardTop}));
      if (front && !level) {
        assert.equal(opts.detail,2);
        const building=input.buildings.find(b=>b.id===target);
        const [sx,sy,ex,ey]=building.ring.slice(12,16);
        const length=Math.hypot(ex-sx,ey-sy), ux=(ex-sx)/length,uy=(ey-sy)/length;
        const [roof,p,q]=ranges.find(([key])=>key.startsWith('bld.roof.'));
        const mesh=meshes.find(m=>m.key===roof);
        const depths=[1.52,1.621,1.62], points=depths.map(()=>new Set());
        const undersidePoints = new Set();
        const slabsOnUpperFloors=new Map();
        let condenserVertices=0;
        let tallest=-Infinity;
        for (const i of new Set(mesh.indices.subarray(p,q))) {
          const [e,h,n]=mesh.positions.subarray(i*3,i*3+3);
          assert.ok([e,h,n].every(Number.isFinite));
          tallest=Math.max(tallest,h);
          const along=(e-sx)*ux+(-n-sy)*uy, out=(e-sx)*uy-(-n-sy)*ux;
          if (along<=0 || along>=length) continue;
          if (Math.abs(out-.292)<.002 && h>building.groundZ+2) condenserVertices++;
          for (const [j,depth] of depths.entries()) {
            if (Math.abs(out-depth)<.008) points[j].add(along.toFixed(2));
          }
          if (depths.some(depth=>Math.abs(out-depth)<.008) && mesh.normals[i*3+1] < -.9)
            undersidePoints.add(along.toFixed(2));
          if (Math.abs(out-depths[2])<.002 && h>building.groundZ+2) {
            const floor=Math.round((h-building.groundZ)/3);
            if (!slabsOnUpperFloors.has(floor)) slabsOnUpperFloors.set(floor,new Set());
            slabsOnUpperFloors.get(floor).add(along.toFixed(2));
          }
        }
        assert.ok(points.every(set=>set.size>=6),points.map(set=>set.size));
        assert.ok(undersidePoints.size>=6,'photographed slabs and canopies have downward-facing soffits');
        assert.ok(slabsOnUpperFloors.get(1)?.size>=6 && slabsOnUpperFloors.get(2)?.size>=6);
        assert.deepEqual(slabsOnUpperFloors.get(1),slabsOnUpperFloors.get(2));
        assert.ok(condenserVertices>=4,'four condenser vent corners on the photographed frontage');
        const streetOpenings = apertures.filter(({ wall }) => Math.hypot(wall.a[0]-sx,wall.a[1]-sy)<.08);
        assert.ok(streetOpenings.length>=30,'photographed frontage contains real backing geometry');
        assert.deepEqual([...new Set(streetOpenings.map(({ opening })=>opening.storey))].sort(),[0,1,2]);
        assert.ok(streetOpenings.some(({ opening })=>opening.kind==='door' && opening.storey===0));
        assert.ok(streetOpenings.some(({ opening })=>opening.kind==='window' && opening.z1-opening.z0>1.2),
          'physical apartment stair-core window');
        assert.ok(streetOpenings.every(({ depth })=>Math.abs(depth-.18)<1e-5));
        const sourceTop=building.groundZ+building.height;
        const frozenTop=envelopeTop(frozen,frozenRanges.find(([key])=>key===roof));
        assert.ok(Math.abs(frozenTop-sourceTop)<.03,JSON.stringify({frozenTop,sourceTop}));
        assert.ok(tallest>sourceTop && tallest-sourceTop<=.10,JSON.stringify({tallest,sourceTop}));
      }
      return meshes;
    }}});
  }
});

test('720p paired worker readbacks distinguish the estate at the street and at 150 metres',()=>{
  const original=json('./r49/readback.json');
  const review=json('./r50-estate/readback.json');
  const windows=json('./r51/readback.json');
  assert.ok(original[street.name].moreThan20>150000);
  assert.ok(original[cameras[1].name].moreThan20>10000);
  assert.ok(review[street.name].moreThan20>250000);
  assert.ok(review[cameras[1].name].moreThan20>150000);
  assert.ok(review[cameras[1].name].changedSurfaces['64']>150000);
  assert.ok(windows[street.name].moreThan20>20000);
  const streets=json('../../tools/qa/cameras/buildings-sample-r43.json')
    .filter(pose=>pose.name.endsWith('-street'));
  for (const pose of [...cameras,...streets]) assert.ok(windows[pose.name],pose.name);
});

test('1440p detailed and compact GPU proofs retain draw and p95 budgets',()=>{
  const views=['lisboa-rua-augusta-200','porto-santa-catarina-200','amadora-suburb-200',...cameras.map(p=>p.name)];
  const windowViews=[...views.slice(0,4),'amadora-rua-macau-facades-street','odivelas-facades-street'];
  for (const directory of ['r49','r50-estate','r51']) {
    const names=directory==='r51' ? windowViews :
      directory==='r50-estate' ? [...views,'aveiro-beira-mar-street','lisboa-graca-street'] : views;
    for (const file of ['gpu','gpu-compact']) {
      const report=json(`./${directory}/${file}.json`);
      for (const name of names) {
        const {baseline,candidate,deltaP95}=report[name];
        assert.equal(baseline.frames,120,name);
        assert.equal(candidate.frames,120,name);
        if (directory==='r50-estate') assert.ok(candidate.draws<=baseline.draws,name);
        else assert.equal(candidate.draws,baseline.draws,name);
        assert.equal(deltaP95,Number((candidate.p95-baseline.p95).toFixed(4)),name);
        assert.ok(deltaP95<=.4,name);
      }
    }
  }
});
