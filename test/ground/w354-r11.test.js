import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {auditThree} from '../../client/render/program-audit.mjs';
import {createGroundMaterials} from '../../client/ground/materials.js';
import {validateCameras} from '../../tools/qa/cameras.mjs';
import {cameras,makeView,program} from './w354-r11-client.mjs';

function checkDirectives(material){
  const s=program(material);
  for(const src of [s.vertexShader,s.fragmentShader]){
    assert.match(src,/^[ \t]*#define STANDARD\s*$/m,material.name);
    assert.doesNotMatch(src,/[^\s][ \t]*#(?:include|define)\b/,material.name);
  }
  return s.fragmentShader;
}

test('standard shader directives start on their own lines after all Ground helper blocks',()=>{
  const materials=createGroundMaterials({THREE:auditThree,uniforms:{},services:{}});
  for(const m of Object.values(materials))if(m.isMeshStandardMaterial)checkDirectives(m);
});

test('Round 11 uses the original absolute viaduct poses',()=>{
  validateCameras(cameras,{complete:true});
  assert.equal(cameras.length,6);
  const old=JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r6.json'));
  for(const c of cameras)assert.ok(Number.isFinite(c.h)&&c.eye===undefined);
  for(const c of cameras.slice(0,2)){
    const name=c.name.replace('r11-','r6-');
    assert.deepEqual({...c,name},old.find(o=>o.name===name));
  }
});

test('visible deck and pier faces reach the mounted opaque material and its patched shader',{
  skip:!existsSync('data/tiles-v10/manifest.json') && 'No local v10 bake'
},async t=>{
  const view=await makeView();
  for(const c of cameras.slice(0,2)){
    let deck=0,pier=0;
    for(const {mesh,offset} of await view(c)){
      if(mesh.userData.meshKey!=='gnd.kerb')continue;
      const {geometry,material}=mesh;
      assert.equal(material.name,'gnd.kerb');
      assert.ok(mesh.visible && material.visible && material.depthWrite);
      assert.equal(material.opacity,1);
      assert.equal(material.transparent,false);
      const source=checkDirectives(material);
      assert.match(source,/stationSurface\(/);
      assert.match(source,/w13SunVisibility\(/);
      assert.match(source,/portugalCloudShadow\(/);
      assert.doesNotMatch(source,/\bdiscard\s*;/);
      const p=geometry.attributes.position.array,style=geometry.attributes.aGroundStyle.array;
      const indices=geometry.index.array;
      for(let j=0;j<indices.length;j+=3){
        const i=indices[j],s=style[i];
        if(s!==7 && s!==8)continue;
        const a=i*3,b=3*indices[j+1],d=3*indices[j+2];
        const e=p[a]+offset.x,n=-p[a+2]-offset.z,h=p[a+1]-c.h;
        const forward=Math.cos(c.yaw)*n-Math.sin(c.yaw)*e;
        const depth=forward*Math.cos(c.pitch)+h*Math.sin(c.pitch);
        const limit=depth*Math.tan(67*Math.PI/360);
        if(depth<0.1 || depth>200 || Math.abs(h*Math.cos(c.pitch)-forward*Math.sin(c.pitch))>limit ||
          Math.abs(e*Math.cos(c.yaw)+n*Math.sin(c.yaw))>limit*16/9)continue;
        const ys=[p[a+1],p[b+1],p[d+1]];
        if(s===8 && Math.max(...ys)-Math.min(...ys)>2)pier++;
        else if(s===7)deck++;
      }
    }
    t.diagnostic(c.name+' in-frustum deck and pier triangles '+deck+'/'+pier);
    assert.ok(deck>0 && pier>0,c.name);
  }
});
