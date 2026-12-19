import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import assert from 'node:assert/strict';
import { project } from '../../shared/geo.js';
import { CLIFF_ROCK, JOINTED_BEDDING_SCALES, createCliffMaterial, jointedCapeField,
  jointedCapeWeight } from '../../client/landscape/cliff-lithology.js';
import { jointedCapeRelief } from '../../client/landscape/cliff-relief.js';
import { hitHeadland, loadHeadland, renderMeshes } from './headland-audit.mjs';
import prior from '../../tools/qa/cameras/polish-w356-r18.json' with {type:'json'};
import shots from '../../tools/qa/cameras/polish-w356-r19.json' with {type:'json'};

const { SCHIST,LIMESTONE,CALCARENITE }=CLIFF_ROCK;

test('W356 local fault sections contain three to six plates with independently stepped shoulders',()=>{
  for(const [rock,e,n,ux,uy] of [[SCHIST,-59524,-247795,.20,-.98],[LIMESTONE,-76640,-293340,.64,-.768]]){
    const sections=new Map(),plates=new Set();
    for(let d=-130;d<=130;d+=.125){
      const x=e+d*ux,y=n+d*uy;
      const field=jointedCapeField(rock,x,y,17);
      assert.deepEqual(field,jointedCapeField(rock,x,y,17));
      const {section,facet,offset,count}=field;
      assert.ok(count>=3 && count<=6);
      if(!sections.has(section))sections.set(section,new Map());
      const found=sections.get(section);
      found.set(facet,offset);
      plates.add(count);
    }
    assert.deepEqual([...plates].sort(),[3,4,5,6]);
    for(const row of sections.values()){
      for(const [facet,b] of row)if(row.has(facet-1)){
        const step=Math.abs(b-row.get(facet-1));
        assert.ok(step>=.5 && step<=2,step);
      }
    }
    assert.equal(jointedCapeRelief(rock,e,n,-1.6,32,0),0);
    assert.equal(jointedCapeRelief(rock,e,n,-1.6,32,1),0);
  }
});

test('W356 the two new finish regions exclude the approved schist and Algarve limestone controls',()=>{
  for(const c of shots.slice(2,5)){
    const [e,n]=project(0,c.target.lon,c.target.lat);
    assert.equal(jointedCapeWeight(SCHIST,e,n),0,c.name);
  }
  assert.equal(jointedCapeWeight(LIMESTONE,-72770,-296410),0);
  assert.equal(jointedCapeWeight(LIMESTONE,-76640,-293845),0);
  assert.equal(jointedCapeWeight(CALCARENITE,-59524,-247795),0);
  assert.ok(jointedCapeWeight(LIMESTONE,-76640,-293340)>.99);
  assert.ok(jointedCapeWeight(SCHIST,-59524,-247795)>.99);
  assert.deepEqual(JOINTED_BEDDING_SCALES,[3,1.14,.36]);
  const THREE={MeshStandardMaterial:class{constructor(p){Object.assign(this,p);}}};
  for(const r of [SCHIST,LIMESTONE,CALCARENITE]){
    const shader={vertexShader:'#include <common>\n#include <begin_vertex>',
      fragmentShader:'#include <common>\n#include <color_fragment>'};
    createCliffMaterial({THREE},r).onBeforeCompile(shader);
    assert.doesNotMatch(shader.fragmentShader,/sampler2D/);
    if(r===CALCARENITE)assert.doesNotMatch(shader.fragmentShader,/lsJointedCapeTones/);
    else {
      assert.match(shader.fragmentShader,/jointed >= \.999 \? lsJointedCapeTones/);
      assert.match(shader.fragmentShader,/jointed > 0\.0 && jointed < \.999/);
      assert.match(shader.fragmentShader,/previousRight\+left/);
      assert.match(shader.fragmentShader,/lsSlabTone\(q\+\.22\*along,1\.14/);
    }
  }
});

onlyWithBake('W356 the revised central Odeceixe wall moves in depth relative to the R18 fold mesh',async()=>{
  const baseline=[
    [576,-59525.95394,-247778.77424,23.22296],
    [611,-59524.94806,-247783.04150,23.20208],
    [646,-59525.64277,-247787.54575,23.24908],
    [681,-59523.56140,-247791.79686,23.18586],
    [716,-59523.96033,-247796.18656,23.22074],
    [751,-59523.43535,-247800.54619,23.21917],
    [786,-59522.88991,-247804.91363,23.21683],
  ];
  const camera=shots.find(c=>c.name.endsWith('low-odeceixe'));
  const input=await loadHeadland(camera,1);
  const hits=hitHeadland(input,baseline.map(([x])=>[x,220]),true,-.899);
  const shifts=hits.map((hit,i)=>{
    const [,e,n,h]=baseline[i];
    assert.equal(hit.key,'cliff.'+SCHIST);
    return Math.hypot(hit.east-e,hit.north-n,hit.h-h);
  });
  assert.ok(shifts.filter(d=>d>=.40).length>=5);
  assert.ok(Math.max(...shifts)<2);
});

onlyWithBake('W356 all camera controls and the 200 m face views stay in their High triangle allowance',async()=>{
  assert.equal(shots.length,7);
  for(const [i,c] of shots.slice(0,5).entries())assert.deepEqual(c,{...prior[i],name:prior[i].name.replace('r18','r19')});
  for(const c of shots.slice(5)){
    const [e,n]=project(0,c.target.lon,c.target.lat), [x,y]=project(0,c.lon,c.lat);
    assert.equal(c.h,40);
    assert.equal(c.eye,undefined);
    assert.ok(Math.abs(Math.hypot(e-x,n-y)-200)<.002,c.name);
  }
  for(const c of shots.slice(0,2)){
    const {tiles}=await loadHeadland(c.target,0);
    const entry=tiles.values().next().value;
    const meshes=renderMeshes(entry);
    const rocks=meshes.filter(m=>m.rock!==undefined);
    assert.deepEqual(renderMeshes(entry).filter(m=>m.rock!==undefined),rocks,c.name);
    const added=(meshes[0].indices.length-entry.mesh.indices.length)/3+
      rocks.reduce((sum,m)=>sum+m.positions.length/9,0);
    assert.ok(added<3199,c.name);
  }
});
