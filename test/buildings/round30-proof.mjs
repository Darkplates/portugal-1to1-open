import { hasReplayControls } from './historical-control.mjs';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildBuildings } from '../../client/buildings/build.js';
import { facadeMapBytes, generateFacadeMaps, packFacadeMaps } from '../../client/buildings/facade-maps.js';
import { decodeRegionalRow, ROW_KIND } from '../../client/buildings/regional-row-finishes.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { MAT, STYLE } from '../../shared/enums.js';
import { round26Cameras, surfaceScene } from './round26-scene.mjs';
import { cameraRay, facadeHit, sceneFacades } from './round27-scene.mjs';
import { weatherPanels } from './round27-weather.mjs';
import { round24Sources } from './round24-scene.mjs';

const directory=new URL('./r30/',import.meta.url);
const source=new URL('../../client/buildings/',import.meta.url);
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export const isLimeControl = name=>name==='lisboa-alfama-sao-miguel' || name==='porto-santa-catarina';

export function assertPlasterTarget(view, label) {
  const {name}=view;
  const {sigma}=view[label];
  if (isLimeControl(name)) assert.ok(sigma>=5 && sigma<=7, `${name}: ${sigma} outside 5–7`);
  else assert.ok(sigma>=(name==='amadora-suburb' ? 6 : 12),name);
}

export function measureRound30(snapshot=process.env.W340_ROUND30) {
  const views=weatherPanels(directory,'R29','R30','-raking-weather-panels');
  const solar11=weatherPanels(directory,'R29','R30');
  if (!snapshot) return {...JSON.parse(readFileSync(new URL('materials.json',directory))),views,solar11};
  return materialReport(snapshot,views,solar11);
}

function materialReport(snapshot,views,solar11) {
  const map=packFacadeMaps(generateFacadeMaps());
  const shaderFiles=['materials.js','facade-maps.js','island-houses.js','regional-row-finishes.js'];
  return {
    shaderSHA256:Object.fromEntries(shaderFiles.map(file=>[file,sha256(
      readFileSync(snapshot ? resolve(snapshot,file) : new URL(file,source),'utf8').replace(/\r\n/g,'\n'))])),
    textures:{bytesWithMips:facadeMapBytes(map.size,map.layers),packedSHA256:sha256(map.data)},
    views,solar11,
  };
}

export function inspectSouthernFacades(build=buildBuildings) {
  const [ ,boa]=JSON.parse(readFileSync(new URL('close-poses.json',directory)));
  const cities = round26Cameras.filter(p=>['faro-cidade-velha','funchal-santa-maria'].includes(p.name)).concat(boa);
  const draw=(tile,options)=>build(styleRuralBuildings(tile),options);
  return cities.map(camera=>{
    const scene=surfaceScene(camera);
    const facades=sceneFacades(scene,draw);
    const owners=new Map();
    for(let i=0;i<5;i++) for(let j=0;j<13;j++){
      const x=.1 + j*.07, y=.4 + i*.1;
      const hit=facadeHit(scene,facades,cameraRay(scene.pose,x,y),true);
      if (!hit || hit.distance>65 || owners.has(hit.id)) continue;
      if (hit.style !== STYLE.ALGARVE && hit.style !== STYLE.MADEIRA) continue;
      const first=facades.flatMap(f=>f.records).find(r=>r.owner.id===hit.id);
      owners.set(hit.id,{id:hit.id,style:hit.style,input:hit.material,sourceTag:first.owner.tags?.['building:material'] ?? null,
        output:hit.materialWord & 15,finish:hit.finish,rgb:hit.rgb,screen:[Number(x.toFixed(2)),Number(y.toFixed(2))]});
    }
    return {name:camera.name,owners:[...owners.values()]};
  });
}

// Historic byte controls allow only the approved removal of inferred
// masonry from southern main walls and the Round 34 clay covering bit.
// Every other attribute and bit is still compared byte for byte.
export function assertSouthernWhitewash(actual, expected, name) {
  let converted=0;
  const normalised=actual.map((mesh,index)=>{
    const before=expected[index];
    if (mesh.key==='bld.roof.tile' && before?.key===mesh.key) {
      const current=mesh.attrs.aRoofDetail, historic=before.attrs.aRoofDetail;
      assert.equal(current.array.length,historic.array.length,name);
      for(let i=0;i<current.array.length;i++)
        assert.equal((current.array[i]^historic.array[i]) & ~ROOF_SURFACE.marselha,0,
          name + ' preserves all other roof detail bits');
      return {...mesh,attrs:{...mesh.attrs,aRoofDetail:{...current,array:historic.array}}};
    }
    if (mesh.key!=='bld.facade' || before?.key!==mesh.key) return mesh;
    const attrs={...mesh.attrs};
    for (const key of ['aAppearance','aColor']) attrs[key]={...attrs[key],array:attrs[key].array.slice()};
    const words=attrs.aAppearance.array, colors=attrs.aColor.array;
    const oldWords=before.attrs.aAppearance.array, oldColors=before.attrs.aColor.array;
    for (let vertex=0;vertex<words.length/4;vertex++) {
      const i=vertex*4+3;
      if (words[i]===oldWords[i]) continue;
      assert.ok([STYLE.ALGARVE,STYLE.MADEIRA].includes(attrs.aStyle.array[vertex]),name);
      const prior=decodeRegionalRow(oldWords[i],oldWords[i-1]);
      const after=decodeRegionalRow(words[i],words[i-1]);
      assert.equal(prior?.kind,ROW_KIND.stone,name);
      assert.deepEqual(after,{...prior,kind:ROW_KIND.white},name);
      assert.equal(words[i] ^ oldWords[i],1 << 12,name);
      const [red,green,blue]=colors.subarray(vertex*3,vertex*3+3);
      assert.ok(red>=green && green>=blue && blue>150,'warm limewash on the converted facade');
      words[i]=oldWords[i];
      colors.set(oldColors.subarray(vertex*3,vertex*3+3),vertex*3);
      converted++;
    }
    return {...mesh,attrs};
  });
  assert.ok(isDeepStrictEqual(normalised,expected),name + ' preserves every other mesh byte');
  return converted;
}

if (import.meta.main && hasReplayControls('W340_ROUND29')) {
  const snapshot=process.env.W340_ROUND29;
  const control=round24Sources(snapshot,29);
  let original;
  try { original=(await import(control.previous('build.js'))).buildBuildings; }
  finally { control.deregister(); }
  const report=materialReport(undefined,weatherPanels(directory,'R29','R30','-raking-weather-panels'),
    weatherPanels(directory,'R29','R30'));
  writeFileSync(new URL('materials.json',directory),JSON.stringify(report,null,2)+'\n');
  const audit=inspectSouthernFacades();
  writeFileSync(new URL('paint-owners.json',directory),JSON.stringify({R29:inspectSouthernFacades(original),R30:audit},null,2)+'\n');
  console.log(report.views.map(({name,R29,R30})=>[name,R29.sigma,R30.sigma]));
  console.log(audit.map(({name,owners})=>[name,owners.map(({id,output})=>[id,output===MAT.PLASTER])]));
}
