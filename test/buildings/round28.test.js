import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { onlyWithFiles } from '../bake.mjs';
import { createFacadeMaps, facadeMapBytes, facadeMapLayers, generateFacadeMaps } from '../../client/buildings/facade-maps.js';
import { auditThree } from '../../client/render/program-audit.mjs';
import { measureRound28 } from './round28-proof.mjs';
import { assertPlasterTarget, isLimeControl, measureRound30 } from './round30-proof.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const lightness = value => {
  const c=value/255;
  return c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
};
const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));

test('all seven seeded wall materials contain stable, distinct albedo, normal and roughness channels', () => {
  const a=generateFacadeMaps(), same=generateFacadeMaps(), variant=generateFacadeMaps(1107);
  const {size,layers,albedo,normalRoughness}=a;
  assert.equal(layers,7);
  assert.equal(albedo.length,size*size*layers*4);
  assert.equal(normalRoughness.length,albedo.length);
  assert.equal(sha256(albedo),sha256(same.albedo));
  assert.equal(sha256(normalRoughness),sha256(same.normalRoughness));
  const albedos=new Set(), normals=new Set();
  for (const [layer,{name}] of facadeMapLayers.entries()) {
    const first=layer*size*size*4, end=first+size*size*4;
    const a=albedo.subarray(first,end), n=normalRoughness.subarray(first,end);
    const albedoHash=sha256(a), normalHash=sha256(n);
    albedos.add(albedoHash);
    normals.add(normalHash);
    assert.notEqual(albedoHash,sha256(variant.albedo.subarray(first,end)),name);
    assert.notEqual(normalHash,sha256(variant.normalRoughness.subarray(first,end)),name);
    let mean=0, maxSlope=0, lo=255, hi=0, seam=0, hops=0;
    for (let y=0; y<size; y++) for (let x=0; x<size; x++) {
      const i=4*(y*size+x);
      assert.equal(a[i],a[i+1]);
      assert.equal(a[i],a[i+2]);
      assert.equal(a[i+3],255);
      mean+=lightness(a[i]);
      const nx=n[i]/127.5-1, ny=n[i+1]/127.5-1,nz=n[i+2]/127.5-1;
      assert.ok(Math.abs(Math.hypot(nx,ny,nz)-1)<.01,name);
      maxSlope=Math.max(maxSlope,Math.hypot(nx,ny));
      lo=Math.min(lo,n[i+3]);
      hi=Math.max(hi,n[i+3]);
      seam+=x===0 ? Math.abs(a[i]-a[i+4*(size-1)]) : 0;
      seam+=y===0 ? Math.abs(a[i]-a[i+4*(size-1)*size]) : 0;
      if (x>0) hops+=Math.abs(a[i]-a[i-4]);
      if (y>0) hops+=Math.abs(a[i]-a[i-4*size]);
    }
    assert.ok(Math.abs(mean/(size*size)-.43)<.009,name);
    assert.ok(maxSlope>.07 && hi-lo>24,name);
    assert.ok(seam/(size*2)<2.3*hops/(2*size*(size-1)),name);
  }
  assert.equal(albedos.size,layers);
  assert.equal(normals.size,layers);
  const mipSizes=[256,128,64,32,16,8,4,2,1];
  assert.equal(facadeMapBytes(),mipSizes.reduce((sum,n)=>sum+n*n*layers*4,0));
  assert.ok(facadeMapBytes()<48_000_000);
});

test('opaque facade PBR uses repeatable sRGB and linear mip arrays with shared device filtering', async () => {
  class Texture {
    constructor(data,width,height,depth) { this.image={data,width,height,depth}; }
    dispose() { this.disposed=true; }
  }
  const three={...auditThree,DataArrayTexture:Texture,SRGBColorSpace:'srgb',NoColorSpace:'',
    RepeatWrapping:1000,LinearFilter:1006,LinearMipmapLinearFilter:1008};
  const maps=createFacadeMaps(three,{capabilities:{getMaxAnisotropy:()=>16}});
  const color=maps.uniforms.uBldMaterialMap.value;
  assert.equal(color.colorSpace,'srgb');
  assert.equal(color.image.depth,7);
  assert.equal(color.anisotropy,4);
  assert.equal(color.minFilter,three.LinearMipmapLinearFilter);
  assert.equal(color.magFilter,three.LinearFilter);
  assert.equal(color.wrapS,three.RepeatWrapping);
  assert.equal(color.wrapT,three.RepeatWrapping);
  assert.ok(color.generateMipmaps);
  maps.dispose();
  assert.ok(color.disposed);
  const hooks=registerHooks({resolve(specifier,ctx,next) {
    return specifier==='three' ? {url:'data:text/javascript,export%20%7B%7D',shortCircuit:true} : next(specifier,ctx);
  }});
  try {
    const {createBuildingMaterials}=await import('../../client/buildings/materials.js');
    const enabled=createBuildingMaterials({THREE:three});
    const disabled=createBuildingMaterials({THREE:three,settings:{buildingMaterialMaps:false}});
    const shaderFor=mat=>{
      const shader={uniforms:{},vertexShader:'',fragmentShader:
        '#include <color_fragment>\n#include <normal_fragment_maps>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>'};
      mat.onBeforeCompile(shader);
      return shader;
    };
    const wall=shaderFor(enabled['bld.facade']);
    const glass=shaderFor(enabled['bld.glass']);
    const far=shaderFor(enabled['bld.facade.far']);
    const off=shaderFor(disabled['bld.facade']);
    assert.match(wall.fragmentShader,/^#define BLD_MATERIAL_MAPS/);
    assert.match(wall.fragmentShader,/textureGrad\(uBldMaterialMap/);
    assert.match(wall.fragmentShader,/visiblePaint = .*casing,aperture/);
    assert.match(wall.fragmentShader,/normal = bldMapNormal/);
    assert.match(wall.fragmentShader,/roughnessFactor\+bldWallResponse\.z/);
    assert.match(wall.fragmentShader,/totalEmissiveRadiance \+= bld\.emission/);
    assert.doesNotMatch(glass.fragmentShader,/^#define BLD_MATERIAL_MAPS/m);
    assert.doesNotMatch(far.fragmentShader,/uBldMaterialMap/);
    assert.doesNotMatch(off.fragmentShader,/^#define BLD_MATERIAL_MAPS/m);
    assert.equal(glass.uniforms.uBldMaterialMap,undefined);
    assert.equal(far.uniforms.uBldMaterialMap,undefined);
    assert.equal(off.uniforms.uBldMaterialMap,undefined);
    assert.notEqual(enabled['bld.facade'].customProgramCacheKey(),disabled['bld.facade'].customProgramCacheKey());
  } finally { hooks.deregister(); }
});

onlyWithFiles(new URL('./r28/lisboa-alfama-sao-miguel-weather-panels.png',import.meta.url))('the archived Round 28 ANGLE controls and current smooth plaster meet the contrast calibration', async () => {
  const output=await measureRound28();
  const saved=JSON.parse(readFileSync(new URL('./r28/materials.json',import.meta.url)));
  const earlier=JSON.parse(readFileSync(new URL('./r27/weather.json',import.meta.url)));
  assert.deepEqual(output,saved);
  for (const [i,{name,owner,rect,R27,R28}] of output.views.entries()) {
    const control=earlier.views[i];
    assert.equal(control.owner,owner);
    assert.deepEqual(control.rect,rect);
    assert.ok(Math.abs(R27.sigma-control.R27.sigma)<.075,name);
    if (!isLimeControl(name)) assertPlasterTarget({name,R28},'R28');
    assert.ok(Math.abs(R28.mean-R27.mean)<20,name);
    assert.equal(clamp(R28.minimum,0,255),R28.minimum);
    assert.equal(clamp(R28.maximum,0,255),R28.maximum);
  }
  for (const view of measureRound30().views) assertPlasterTarget(view,'R30');
});
