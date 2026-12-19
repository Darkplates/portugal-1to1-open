import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import assert from 'node:assert/strict';
import { project } from '../../shared/geo.js';
import { CLIFF_ROCK, createCliffMaterial, vicentinaFabric, vicentinaWeight } from '../../client/landscape/cliff-lithology.js';
import { vicentinaRelief } from '../../client/landscape/cliff-relief.js';
import { loadHeadland, renderMeshes } from './headland-audit.mjs';
import prior from '../../tools/qa/cameras/polish-w356-r17.json' with {type:'json'};
import shots from '../../tools/qa/cameras/polish-w356-r18.json' with {type:'json'};

const { SCHIST,LIMESTONE,CALCARENITE,MARL }=CLIFF_ROCK;

test('W356 fold contacts vary in width, turn through the hinges and retain a steep Odeceixe limb',()=>{
  let inside=0,crossings=0,steep=0;
  let previousBed,previousContact;
  // This transect crosses the broad central panel in the low-tide view.
  for(let n=-247809;n<=-247782;n+=.125){
    const e=-59524;
    const bed=vicentinaFabric(e,n,23).bed;
    assert.deepEqual(vicentinaFabric(e,n,23),vicentinaFabric(e,n,23));
    if(previousBed!==undefined && Math.floor(bed)!==Math.floor(previousBed)){
      if(previousContact!==undefined) {
        crossings++;
        if(n-previousContact>=2 && n-previousContact<=8) inside++;
      }
      previousContact=n;
    }
    previousBed=bed;
    const dH=vicentinaFabric(e,n,23.1).bed-bed;
    const dN=vicentinaFabric(e,n+.1,23).bed-bed;
    const angle=Math.atan(Math.abs(dN/dH))*180/Math.PI;
    if(angle>=55 && angle<=80) steep++;
    for(const f of [0,.08,.28,.46,.74,.92,1]) {
      const relief=vicentinaRelief(e,n,-1.7,30,f);
      assert.ok(Number.isFinite(relief) && Math.abs(relief)<4);
      if(f===0 || f===1)assert.equal(relief,0);
    }
  }
  assert.ok(crossings>=7 && crossings===inside);
  assert.ok(steep>=190);
  const relief=Array.from({length:40},(_,i)=>vicentinaRelief(-59524,-247800,-1.7,30,i/40));
  assert.ok(Math.max(...relief)>1 && Math.min(...relief)<-.5);
});

test('W356 local frequency blends without compressed contacts around the Odeceixe hinge',()=>{
  let maximum=0;
  for(let angle=0;angle<2*Math.PI;angle+=.1)for(let radius=42;radius<=112;radius+=2)for(const h of [6,23,41]){
    const e=-59524+Math.cos(angle)*radius/.78, n=-247795+Math.sin(angle)*radius;
    const bed=vicentinaFabric(e,n,h).bed;
    const dx=(vicentinaFabric(e+.1,n,h).bed-bed)*10;
    const dy=(vicentinaFabric(e,n+.1,h).bed-bed)*10;
    maximum=Math.max(maximum,Math.hypot(dx,dy));
  }
  assert.ok(maximum<1.68,'contact cycles per metre through the transition');
});

test('W356 west-cape mask remains continuous and excludes the south coast and other limestone cliffs',()=>{
  const [e,n]=project(0,shots[0].target.lon,shots[0].target.lat);
  assert.ok(vicentinaWeight(LIMESTONE,e,n)>.99);
  assert.equal(vicentinaWeight(LIMESTONE,-76640,-293845),0,'south of the turn');
  assert.equal(vicentinaWeight(LIMESTONE,-72770,-296410),0,'Sagres');
  assert.equal(vicentinaWeight(LIMESTONE,-30030,-285660),0,'central Algarve');
  assert.equal(vicentinaWeight(CALCARENITE,e,n),0);
  assert.equal(vicentinaWeight(MARL,e,n),0);
  const transition=Array.from({length:181},(_,i)=>vicentinaWeight(LIMESTONE,-76616+i,-293350));
  for(let i=1;i<transition.length;i++) {
    assert.ok(transition[i]<=transition[i-1]);
    assert.ok(transition[i-1]-transition[i]<.012);
  }
  for(const rock of [SCHIST,LIMESTONE,CALCARENITE]){
    const THREE={MeshStandardMaterial:class{constructor(p){Object.assign(this,p);}}};
    const material=createCliffMaterial({THREE},rock);
    const shader={vertexShader:'#include <common>\n#include <begin_vertex>',
      fragmentShader:'#include <common>\n#include <color_fragment>'};
    material.onBeforeCompile(shader);
    assert.doesNotMatch(shader.fragmentShader,/sampler2D/);
    if(rock===CALCARENITE){
      assert.doesNotMatch(shader.fragmentShader,/lsVicentinaTones/);
    } else {
      assert.match(shader.fragmentShader,/if \(lsSurface > 0\.0\)/);
      assert.match(shader.fragmentShader,/smoothstep\(\.54,\.91,cliffNormal.y\)/);
      assert.match(shader.fragmentShader,/lsVicentinaWeight\(vLsCliff\)/);
    }
  }
});

// The central Odeceixe wall now uses the R19 jointed mesh. Its ray-depth
// control against the R18 fold mesh is in cliffs-w356-jointed.test.js.

onlyWithBake('W356 reused camera poses and three new face views remain deterministic within the L0 limit',async()=>{
  assert.equal(shots.length,5);
  for(const c of shots.slice(0,2)) assert.deepEqual(c,{...prior.find(p=>p.name===c.name.replace('r18','r17')),name:c.name});
  for(const c of shots.slice(2)){
    const [e,n]=project(0,c.target.lon,c.target.lat), [x,y]=project(0,c.lon,c.lat);
    const distance=Math.hypot(e-x,n-y);
    assert.ok(c.h>=20 && c.h<=60 && c.eye===undefined && distance>=100 && distance<=200,c.name);
  }
  for(const c of shots){
    const [e,n]=project(0,c.target.lon,c.target.lat);
    const {tiles}=await loadHeadland(c.target,0);
    const entry=tiles.values().next().value;
    const meshes=renderMeshes(entry);
    const rocks=meshes.filter(m=>m.rock!==undefined);
    assert.deepEqual(renderMeshes(entry).filter(m=>m.rock!==undefined),rocks,c.name);
    const triangles=(meshes[0].indices.length-entry.mesh.indices.length)/3+
      rocks.reduce((sum,m)=>sum+m.positions.length/9,0);
    assert.ok(triangles<=3198,c.name);
    let near=0;
    for(const {rock,positions:p,normals,cutTriangles} of rocks){
      for(let i=0;i<cutTriangles*9;i+=9){
        const x=entry.tile.originX+p[i], y=entry.tile.originY-p[i+2];
        if(Math.hypot(e-x,n-y)<110 && vicentinaWeight(rock,x,y)>.7 &&
          p[i+1]>2 && normals[i+1]<.84) near++;
      }
    }
    assert.ok(near>60,c.name);
  }
});
