import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { hasHistory, onlyWithBakeAndHistory } from '../bake.mjs';
import { ARCH, MAT, STYLE } from '../../shared/enums.js';
import { buildBuildings, isNorthernRenderedApartment } from '../../client/buildings/build.js';
import { facadeMapBytes, facadeMapsGLSL, generateFacadeMaps, packFacadeMaps } from '../../client/buildings/facade-maps.js';
import { round24Sources } from './round24-scene.mjs';
import { surfaceScene } from './round26-scene.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

// These recorded geometry pins predate wall clutter (a High/Ultra detail-2 feature with its own
// budget, covered by wall-clutter.test.js), so they build with clutter off.
globalThis.PORTUGAL_WALL_CLUTTER = 0;
// Wall trim (wall-trim.js, covered by wall-trim.test.js) is likewise a later High/Ultra detail-2 pass.
globalThis.PORTUGAL_WALL_TRIM = 0;

const revision='2b3c4fd9ffda7c402a5e9838d26d702b41b97467';
// The pre-change client sources come from Git history, which a copy with a fresh history does not have.
let old, buildBefore;
if (hasHistory) {
  const control=round24Sources(undefined,35,revision);
  try {
    old=await import(control.master('facade-maps.js'));
    ({buildBuildings:buildBefore}=await import(control.master('build.js')));
  }
  finally { control.deregister(); }
}
const maps=generateFacadeMaps();
const baseline=old?.generateFacadeMaps();
const {size}=maps;
const layerSize=size*size*4;
const digest=(bytes,layer) => createHash('sha256')
  .update(bytes.subarray(layer*layerSize,(layer+1)*layerSize)).digest('hex');
const texel=(data,layer,x,y,c=0) => data[(layer*size*size+((y+size)%size)*size+(x+size)%size)*4+c];

function normalCorrelation(data,dx,dy) {
  let energy=0, product=0;
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) for (const c of [0,1]) {
    const a=texel(data,0,x,y,c)-127.5;
    const b=texel(data,0,x+dx,y+dy,c)-127.5;
    energy+=a*a;
    product+=a*b;
  }
  return product/energy;
}

onlyWithBakeAndHistory('lime relief has no long directional correlation and is restrained in direct sun', t => {
  const lags=[[32,0],[0,32],[32,32],[32,-32],[64,0],[0,64],[64,64],[64,-64]];
  const peak=data=>Math.max(...lags.map(([x,y])=>Math.abs(normalCorrelation(data,x,y))));
  assert.ok(peak(maps.normalRoughness)<.18);
  assert.ok(peak(maps.normalRoughness)<peak(baseline.normalRoughness));
  t.diagnostic(`Peak long-lag relief correlation: ${peak(baseline.normalRoughness).toFixed(3)} -> ${peak(maps.normalRoughness).toFixed(3)}`);
  assert.match(facadeMapsGLSL,/incidence\*uBldSunIntensity/);
  assert.match(facadeMapsGLSL,/mix\(1\.0,\.55,smoothstep/);
  assert.equal(digest(generateFacadeMaps().normalRoughness,0),digest(maps.normalRoughness,0));
});

function spotSpread(data,layer,spots,width) {
  const means=spots.map(([ox,oy])=>{
    let total=0;
    for (let y=oy;y<oy+width;y++) for (let x=ox;x<ox+width;x++) total+=texel(data,layer,x,y);
    return total/(width*width);
  });
  return Math.max(...means)-Math.min(...means);
}

onlyWithBakeAndHistory('granite has a granular face and less large-scale variation inside a single stone', t => {
  const spots=[[44,40],[52,40],[60,40],[44,50],[52,50],[60,50]];
  const before=spotSpread(baseline.albedo,2,spots,7), after=spotSpread(maps.albedo,2,spots,7);
  assert.ok(after<before, `Granite within-block spread ${before} to ${after}`);
  assert.ok(after<16);
  t.diagnostic(`Granite within-block patch mean spread: ${before.toFixed(2)} -> ${after.toFixed(2)}/255`);
  const course=Array.from({length:42},(_,i)=>texel(maps.albedo,2,i+4,0));
  assert.ok(Math.max(...course)-Math.min(...course)>5);
  assert.equal(digest(packFacadeMaps(baseline).data,2),'66c33ffdee94f6c1d18dcf4b563f225efb471a9fc62c567903fad0cb52027f03');
});

onlyWithBakeAndHistory('modern render stays even between joints and other surface layers retain their bytes', t => {
  const spots=[[12,12],[44,64],[78,80],[103,145],[22,178],[69,222]];
  const spread=data=>spotSpread(data,1,spots,12);
  assert.ok(spread(maps.albedo)<spread(baseline.albedo)*.55);
  t.diagnostic(`Modern render between-joint patch mean spread: ${spread(baseline.albedo).toFixed(2)} -> ${spread(maps.albedo).toFixed(2)}/255`);
  for (const layer of [3,4,5,6]) {
    assert.equal(digest(maps.albedo,layer),digest(baseline.albedo,layer));
    assert.equal(digest(maps.normalRoughness,layer),digest(baseline.normalRoughness,layer));
  }
  assert.equal(digest(packFacadeMaps(baseline).data,1),'2f284d5085bd99b697cc2ee0273c8a57040f0ac988e60a9f9f7187a5b87b070c');
  assert.equal(facadeMapBytes(),2446668);
  assert.equal(facadeMapsGLSL.match(/textureGrad\(uBldMaterialMap/g).length,1);
});

onlyWithBakeAndHistory('granite-region high-rise residential inference preserves explicit stone and historic stone house eligibility', () => {
  const building={archetype:ARCH.MODERN_APARTMENT, material:MAT.AUTO, levels:6};
  assert.ok(isNorthernRenderedApartment(building,STYLE.BEIRA_GRANITE));
  assert.ok(isNorthernRenderedApartment({...building,levels:0,height:18},STYLE.MINHO_GRANITE));
  assert.ok(!isNorthernRenderedApartment({...building,material:MAT.GRANITE},STYLE.BEIRA_GRANITE));
  assert.ok(!isNorthernRenderedApartment({...building,tags:{'building:material':'stone'}},STYLE.BEIRA_GRANITE));
  assert.ok(!isNorthernRenderedApartment({...building,archetype:ARCH.HISTORIC_TOWNHOUSE,levels:3},STYLE.BEIRA_GRANITE));
  assert.ok(!isNorthernRenderedApartment({...building,archetype:ARCH.CIVIC},STYLE.BEIRA_GRANITE));
});

onlyWithBakeAndHistory('streamed Viseu apartment retains the regional style with a plaster wall field', () => {
  const cameras=JSON.parse(readFileSync(new URL('../../tools/qa/cameras/buildings-sample-r36.json',import.meta.url)));
  const camera=cameras.find(pose=>pose.name==='viseu-centro');
  const scene=surfaceScene(camera);
  const tile=scene.tiles.find(entry=>entry.buildings.some(b=>Number(b.id)===627837028));
  assert.ok(tile);
  const walls=[];
  const options={
    detail:2, quality:'high', streamedFacadeRelief:true, inlandTowns:true, regionalRoofscapes:true,
    detailCenter:[scene.e-tile.originX,scene.n-tile.originY],
    neighbours:scene.tiles.filter(entry=>entry!==tile),
  };
  const buffers=buildBuildings(tile,{
    ...options,
    onGeometry(b,key,first,end) {
      if (Number(b.id)===627837028 && key==='bld.facade') walls.push([first,end]);
    },
  });
  assert.ok(walls.length);
  const facade=buffers.find(mesh=>mesh.key==='bld.facade');
  for (const [first,end] of walls) for (let i=first;i<end;i++) {
    const vertex=facade.indices[i];
    assert.equal(facade.attrs.aFinish.array[vertex]&15,MAT.PLASTER);
    assert.equal(facade.attrs.aStyle.array[vertex],STYLE.BEIRA_GRANITE);
  }
  const counts=meshes=>meshes.map(({key,positions,indices})=>[key,positions.length/3,indices.length/3]);
  assert.deepEqual(counts(buffers),counts(buildBefore(tile,options)));
});
