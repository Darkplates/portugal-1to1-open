import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import assert from 'node:assert/strict';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import { project } from '../../shared/geo.js';
import { AREA } from '../../shared/enums.js';
import { cliffMountInput } from '../../client/landscape/plugin.js';
import { prepareCliffMount } from '../../client/landscape/cliff-job.js';
import { createCliffMaterial, CLIFF_ROCK, TIDAL_SURFACE, TIDAL_COLOR_STEP,
  coastalRockPigment, tidalRockAppearance } from '../../client/landscape/cliff-lithology.js';
import { visualTide } from '../../client/ocean/waves.js';
import { loadHeadland, renderMeshes, hitHeadland } from './headland-audit.mjs';
import shots from '../../tools/qa/cameras/polish-w356-r16.json' with {type:'json'};
import contextShots from '../../tools/qa/cameras/polish-w356-r17.json' with {type:'json'};

onlyWithBake('W356 Odeceixe worker removes submerged area faces even with transparent sea',async()=>{
  const input=await loadHeadland(shots[0],0);
  const {tile,shards}=input.tiles.get('-116/-483');
  const payload=await buildTilePayload({zone:0,x:tile.x,y:tile.y,level:0,key:'ode',quality:'high'},tile,{ground});
  const objects=payload.meshes.map(m=>({userData:{meshKey:m.key},geometry:{
    getAttribute:k=>k==='position'?{array:m.positions}:undefined,index:m.indices&&{array:m.indices}}}));
  const job=cliffMountInput({traverse:fn=>objects.forEach(fn)},objects,payload,'high').input;
  const result=prepareCliffMount(job,shards);
  const pix=[[550,582],[573,558],[418,287],[800,535]];
  const check=meshes=>hitHeadland(input,pix,true,-100,()=>meshes).map(r=>r.key);
  const area=tile.areas.find(a=>a.id===1242990214);
  assert.equal(area.cls,AREA.SAND);
  assert.deepEqual(check(ground.buildAreas({...tile,areas:[area]})),['gnd.sand','gnd.sand','sea','sea']);
  assert.deepEqual(check(job.overlays),Array(4).fill('gnd.sand'));
  const overlay=result.overlays[0];
  assert.ok(overlay.indices.length<job.overlays[0].indices.length);
  assert.deepEqual(check([{...job.overlays[0],...overlay}]),['sea','sea','sea','gnd.sand']);
  assert.deepEqual(overlay.indices,prepareCliffMount(job,shards).overlays[0].indices);
  // Ground builds this separate narrow strip. Landscape only receives sand here.
  assert.deepEqual(job.overlays.map(m=>m.key),['gnd.sand']);
  assert.ok(['gnd.platform','sea'].includes(hitHeadland(input,[[702,437]],true,.7)[0].key));
});

test('W356 foam uses the live Ocean clock and tide without new samplers',()=>{
  const THREE={MeshStandardMaterial:class{constructor(p){Object.assign(this,p);}}};
  const coastalUniforms={oTime:{value:1},oTide:{value:-.88},oSwell:{value:2.5}};
  const material=createCliffMaterial({THREE,services:{ocean:{coastalUniforms}}},CLIFF_ROCK.SCHIST);
  const shader={vertexShader:'#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
    fragmentShader:'#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>'};
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.lsWaterLevel,coastalUniforms.oTide);
  assert.equal(shader.uniforms.lsWashTime,coastalUniforms.oTime);
  assert.equal(shader.uniforms.lsSwell,coastalUniforms.oSwell);
  assert.match(shader.vertexShader,/#include <project_vertex>\s+vLsCliffView =/);
  assert.match(shader.fragmentShader,/if \(lsPool\) roughnessFactor = .19/);
  assert.match(shader.fragmentShader,/runup \* lace/);
  assert.doesNotMatch(shader.fragmentShader,/sampler2D/);
});
function tidalTriangles(face) {
  const {positions:p,colors,normals}=face;
  const chains=[];
  let chain;
  for(let i=0;i<colors.length;i+=9) {
    const kind=Math.floor(colors[i]/TIDAL_COLOR_STEP);
    if(!kind) { chain=undefined; continue; }
    if(!chain || chain.blocks.length && kind!==TIDAL_SURFACE.BLOCK) {
      chain={deck:[],pools:[],blocks:[]};
      chains.push(chain);
    }
    const group=kind===TIDAL_SURFACE.ROCK ? chain.deck : kind===TIDAL_SURFACE.POOL ? chain.pools : chain.blocks;
    group.push({p:p.slice(i,i+9),normals:normals.slice(i,i+9)});
  }
  return chains;
}

onlyWithBake('W356 each low-tide view frames a distinct connected bench chain within the tile budget',async t=>{
  assert.equal(contextShots.length,12);
  for(const [i,c] of contextShots.slice(0,6).entries()) assert.deepEqual(c,{...shots[i],name:shots[i].name.replace('r16','r17')});
  const shapes=new Set();
  for(const c of contextShots.slice(6)){
    assert.equal(c.eye,undefined);
    const tide=visualTide(new Date(Date.parse(c.date+'T00:00:00Z')+c.time*3600000));
    assert.ok(tide<-.8 && c.h-tide>=15 && c.h-tide<=30,c.name);
    const [e,n]=project(0,c.target.lon,c.target.lat);
    const [eyeE,eyeN]=project(0,c.lon,c.lat);
    const distance=Math.hypot(e-eyeE,n-eyeN);
    assert.ok(distance>=60 && distance<=120,c.name);
    const {tiles}=await loadHeadland(c.target,0);
    const entry=tiles.values().next().value;
    const {originX,originY,size}=entry.tile;
    const meshes=renderMeshes(entry);
    const rocks=meshes.filter(m=>m.rock!==undefined);
    const added=(meshes[0].indices.length-entry.mesh.indices.length)/3+
      rocks.reduce((sum,m)=>sum+m.positions.length/9,0);
    assert.ok(added<=3198,c.name);
    assert.deepEqual(renderMeshes(entry).filter(m=>m.rock!==undefined),rocks,c.name);
    let framed=0;
    for(const rock of rocks){
      for(const {deck,pools,blocks} of tidalTriangles(rock)){
        const bounds=[Infinity,-Infinity,Infinity,-Infinity];
        let near=Infinity, low=0, high=0;
        for(const {p,normals} of [...deck,...pools,...blocks]){
          for(let j=0;j<9;j+=3){
            assert.ok(p[j]>=0 && p[j]<=size && p[j+2]<=0 && p[j+2]>=-size,c.name);
            assert.ok(Math.abs(Math.hypot(...normals.slice(j,j+3))-1)<1e-5,c.name);
          }
        }
        for(const {p,normals} of deck){
          for(let j=0;j<9;j+=3){
            const [x,y,z]=p.slice(j,j+3);
            near=Math.min(near,Math.hypot(originX+x-e,originY-z-n));
            bounds[0]=Math.min(bounds[0],x);
            bounds[1]=Math.max(bounds[1],x);
            bounds[2]=Math.min(bounds[2],z);
            bounds[3]=Math.max(bounds[3],z);
            low+=Number(y<tide);
            high+=Number(y>tide && normals[j+1]>.8);
          }
        }
        if(near>7) continue;
        framed++;
        const extent=Math.hypot(bounds[1]-bounds[0],bounds[3]-bounds[2]);
        assert.ok(extent>=20,c.name);
        assert.ok(low>0 && high>0 && deck.length>=38,c.name);
        assert.ok(pools.length>=2 && pools.every(({p,normals})=>
          p[1]===p[4] && p[4]===p[7] && normals[1]>.99),c.name);
        assert.ok(blocks.length%3===0,c.name);
        const crowns=[],shape=[];
        let last;
        for(let i=0;i<blocks.length;i+=3){
          const p=blocks[i].p, xyz=p.slice(0,3);
          if(!last || !last.every((value,j)=>value===xyz[j])) {
            crowns.push(xyz);
            shape.push(Math.hypot(p[3]-p[6],p[4]-p[7],p[5]-p[8]).toFixed(3));
          }
          last=xyz;
        }
        assert.ok(crowns.length>=6 && crowns.length<=20,c.name);
        assert.ok(new Set(shape).size>=6 && crowns.some(v=>v[1]<.2) && crowns.some(v=>v[1]>.2),c.name);
        const positions=rock.positions;
        const seats=deck.some(({p})=>{
          for(let i=0;i<rock.cutTriangles*9;i+=3) {
            if(positions[i+1]<-.63 && Math.hypot(p[0]-positions[i],p[2]-positions[i+2])<=5) return true;
          }
          return false;
        });
        assert.ok(seats,c.name);
        const fingerprint=shape.join('/');
        assert.ok(!shapes.has(fingerprint),c.name);
        shapes.add(fingerprint);
        t.diagnostic(`${c.name}: ${extent.toFixed(1)} m apron, ${pools.length/2} pools, ${crowns.length} blocks, +${added} tile triangles`);
      }
    }
    assert.ok(framed>0,c.name);
  }
});

test('W356 platform pigment distinguishes the limestone and schist finish without changing cliff lithology',()=>{
  function tint(rock,e,n) {
    const sample=[];
    tidalRockAppearance(rock,e,-n,1,TIDAL_SURFACE.ROCK,sample);
    assert.equal(Math.floor(sample[0]/TIDAL_COLOR_STEP),TIDAL_SURFACE.ROCK);
    sample[0]-=TIDAL_COLOR_STEP;
    return sample.map((v,i)=>v*coastalRockPigment(rock)[i]);
  }
  const sagres=tint(CLIFF_ROCK.LIMESTONE,-72770,-296410);
  const vicente=tint(CLIFF_ROCK.LIMESTONE,-76640,-293355);
  const belixe=tint(CLIFF_ROCK.LIMESTONE,-75635,-292817);
  const carvoeiro=tint(CLIFF_ROCK.CALCARENITE,-30030,-285660);
  const odeceixe=tint(CLIFF_ROCK.SCHIST,-59525,-247786);
  assert.ok(Math.max(...sagres)-Math.min(...sagres)<.06);
  assert.ok(sagres[0]>vicente[0]+.10 && sagres[0]>odeceixe[0]+.10);
  assert.ok(belixe[0]>belixe[2]+.12 && carvoeiro[0]>carvoeiro[2]+.12);
});
