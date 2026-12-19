import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { azulejoLayerSize, createCeramicAtlas } from '../../client/buildings/ceramic-atlas.js';
import { facadeMapBytes } from '../../client/buildings/facade-maps.js';
import { createAzulejoLibrary, PATTERNS } from '../../client/decor/azulejo.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { round24Sources } from './round24-scene.mjs';
import { round56Build } from './round56-control.mjs';

const archive = JSON.parse(gunzipSync(readFileSync(new URL('./r56/round55-source.json.gz', import.meta.url))));
const threeHook=registerHooks({resolve(specifier,context,next) {
  return specifier==='three' ? {url:'data:text/javascript,export%20%7B%7D',shortCircuit:true} : next(specifier,context);
}});
const {createBuildingMaterials} = await import('../../client/buildings/materials.js');
const control = round24Sources(file => archive[file], 55);
const {createBuildingMaterials: round55} = await import(control.previous('materials.js'));
const {buildBuildings: buildRound55} = await import(control.previous('build.js'));
control.deregister();
threeHook.deregister();
const renderer = {capabilities:{getMaxAnisotropy:()=>16}};

function facade(compile, settings, events) {
  const { 'bld.facade': material } = compile({THREE:auditThree,settings,renderer,events});
  const shader = standardShader();
  material.onBeforeCompile(shader);
  return {material,shader};
}

const samplerNames = shader => [...shader.matchAll(/\buniform\s+(?:highp\s+|mediump\s+|lowp\s+)?sampler\w+\s+(\w+)/g)]
  .map(match=>match[1]).sort();
const atlasDigest = texture => createHash('sha256').update(texture.image.data ?? texture.image).digest('hex');

test('street surface tiers keep reduced maps exact and use denser mipmapped arrays in the existing facade sampler', () => {
  const legacy = facade(round55,{quality:'high'}).shader;
  const legacyMap = legacy.uniforms.uBldMaterialMap.value;
  const legacyDigest = atlasDigest(legacyMap);
  for (const [quality,size,ceramicSize] of [['low',256,128],['medium',256,128],['high',512,256],['ultra',1024,512]]) {
    const {shader,material} = facade(createBuildingMaterials,{quality});
    const map = shader.uniforms.uBldMaterialMap.value;
    assert.equal(map.width,size,quality);
    assert.equal(azulejoLayerSize(quality),ceramicSize,quality);
    assert.equal(map.anisotropy,4,quality);
    assert.equal(map.generateMipmaps,true,quality);
    assert.equal((map.image.data ?? map.image).byteLength,size*size*4*7,quality);
    assert.equal(facadeMapBytes(size,7),7*4*(size*size*4-1)/3,quality);
    // The mirror glass of High and Ultra reads one sampler more: the cube of the real street (sky/street-probe.js).
    const probe = quality === 'high' || quality === 'ultra' ? ['uBldGlazeProbe'] : [];
    assert.deepEqual(samplerNames(shader.fragmentShader),[...samplerNames(legacy.fragmentShader),...probe].sort(),quality);
    if (size===256) {
      assert.equal(atlasDigest(map),legacyDigest,quality);
      assert.doesNotMatch(shader.fragmentShader,/^#define BLD_STREET_SURFACE/m,quality);
      assert.doesNotMatch(material.customProgramCacheKey(),/street-surface/,quality);
    } else {
      assert.match(shader.fragmentShader,/^#define BLD_STREET_SURFACE/m,quality);
      assert.match(material.customProgramCacheKey(),/street-surface/,quality);
    }
  }
});

test('tier changes switch the procedural program and reuse the facade binding', () => {
  const settings = {quality:'medium'};
  const events = new EventTarget();
  const {shader,material} = facade(createBuildingMaterials,settings,events);
  const binding = shader.uniforms.uBldMaterialMap;
  settings.quality='high';
  events.dispatchEvent(new Event('qualitychange'));
  assert.equal(material.needsUpdate,true);
  assert.match(material.customProgramCacheKey(),/street-surface/);
  assert.equal(binding.value.width,512);
  const richShader = standardShader();
  material.onBeforeCompile(richShader);
  assert.equal(richShader.uniforms.uBldMaterialMap,binding);
  settings.quality='low';
  events.dispatchEvent(new Event('qualitychange'));
  assert.doesNotMatch(material.customProgramCacheKey(),/street-surface/);
  assert.equal(binding.value.width,256);
});

test('stock ceramic layers are rerastered at each tier, with mip metadata and anisotropy', () => {
  const sizesPainted = new Set();
  const paintMethods = {}, noop = () => {};
  for (const method of ['beginPath','clip','fill','fillRect','rect','restore','save','scale','stroke','strokeRect',
    'translate','arc','bezierCurveTo','closePath','ellipse','lineTo','moveTo','quadraticCurveTo']) paintMethods[method]=noop;
  function canvasFactory(width,height) {
    sizesPainted.add(width);
    return {width,height,getContext:()=>({ ...paintMethods,getImageData(left=0,top=0,w=width,h=height) {
      const data=new Uint8ClampedArray(w*h*4);
      for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
        const i=(y*w+x)*4;
        const u=width===792 ? ((left+x)%132-2)/128 : (left+x)/width;
        const v=width===792 ? ((top+y)%132-2)/128 : (top+y)/height;
        data[i]=128+Math.floor(70*Math.sin(u*19+v*13));
        data[i+1]=170+Math.floor(30*Math.cos(v*18));
        data[i+2]=240;
        data[i+3]=255;
      }
      return {data};
    }})};
  }
  class CanvasTexture { constructor(image) { this.image=image; } }
  const three={...auditThree,CanvasTexture};
  const library=createAzulejoLibrary(three,canvasFactory);
  for (const [quality,size,lastMipWord] of [['low',128,1],['medium',128,1],['high',256,2],['ultra',512,3]]) {
    const {uniforms,dispose}=createCeramicAtlas({settings:{quality},renderer,services:{azulejo:library}},three,canvasFactory);
    const layers=uniforms.uBldCeramicLayers.value;
    assert.equal(layers.width,size,quality);
    assert.equal(layers.image.byteLength,size*size*4*PATTERNS.length,quality);
    assert.equal(layers.generateMipmaps,true,quality);
    assert.equal(uniforms.uBldAtlasDimensions.value[2],lastMipWord,quality);
    if (size>128) assert.equal(layers.anisotropy,4,quality);
    dispose();
  }
  assert.deepEqual([...sizesPainted].sort((a,b)=>a-b),[256,512,792]);
});

function meshDigest(meshes) {
  const digest=createHash('sha256');
  for (const mesh of meshes) {
    digest.update(mesh.key);
    for (const field of ['positions','normals','uvs','colors','indices']) {
      if (mesh[field]) digest.update(Buffer.from(mesh[field].buffer,mesh[field].byteOffset,mesh[field].byteLength));
    }
    for (const [name,{array,itemSize}] of Object.entries(mesh.attrs ?? {}).sort(([a],[b])=>a.localeCompare(b))) {
      digest.update(`${name}:${itemSize}`).update(Buffer.from(array.buffer,array.byteOffset,array.byteLength));
    }
  }
  return digest.digest('hex');
}

onlyWithBake('the material-only comparison can replay exact R55 worker geometry in every tier', async () => {
  const review = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/buildings-sample-r54.json',import.meta.url)));
  for (const camera of review.filter(({name})=>['amadora-rua-macau-facades-street','setubal-bela-vista-estate-street'].includes(name))) {
    const zone=zoneForLonLat(camera.lon,camera.lat);
    const facadeEye=project(zone,camera.lon,camera.lat);
    const [x,y]=tileOf(0,...facadeEye);
    function tileAt(tx,ty) {
      const file=new URL(`../../data/tiles-v10/${zone}/0/${tx}/${ty}.bin.gz`,import.meta.url);
      return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : undefined;
    }
    const tile=tileAt(x,y);
    assert.ok(tile,camera.name);
    const neighbours=[-1,0,1].flatMap(dx=>[-1,0,1].map(dy=>dx || dy ? tileAt(x+dx,y+dy) : undefined)).filter(Boolean);
    for (const quality of ['low','medium','high','ultra']) await buildTilePayload({
      zone,x,y,level:0,key:[zone,0,x,y].join('/'),quality,distance:0,facadeEye,neighbours,pluginIds:['landscape'],
    },tile,{styleRuralBuildings,ground:{buildTerrain:()=>[]},buildings:{buildBuildings(input,opts) {
      const before=meshDigest(buildRound55(input,opts));
      assert.equal(meshDigest(round56Build(input,opts)),before,`frozen Round 56 ${camera.name} ${quality}`);
      const after=buildBuildings(input,opts);
      if (quality==='low' || quality==='medium') assert.equal(meshDigest(after),before,`${camera.name} ${quality}`);
      return after;
    }}});
  }
});
