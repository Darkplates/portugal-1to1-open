// Opt-in replay. Set W356_CLIFFS to "all" or comma-separated camera suffixes.
// Real High tiles and cliff fragments with shared daylight and a depth buffer.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { LC } from '../../shared/enums.js';
import { createCliffMaterial, coastalRockPigment, CLIFF_ROCK, TIDAL_COLOR_STEP,
  jointedCapeWeight, vicentinaWeight } from '../../client/landscape/cliff-lithology.js';
import { cliffMeshNormals } from '../../client/landscape/cliff-job.js';
import { loadHeadland, renderMeshes } from './headland-audit.mjs';
import { buildRoads } from '../../client/ground/build.js';
import { build as buildHeritage } from '../../client/heritage/build.js';
import { build as landscape, AERIAL_MODELS, CROWN_MODELS } from '../../client/landscape/build.js';
import { crownColor } from '../../client/landscape/canopy.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter, scatterStemMatrix, scatterShaderModel, speciesFor } from '../../client/landscape/plugin.js';
import { sceneContent } from '../ground/w354-r5-scene.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import priorShots from '../../tools/qa/cameras/polish-w356-r13.json' with {type:'json'};
import round14 from '../../tools/qa/cameras/polish-w356-r14.json' with {type:'json'};
import round15 from '../../tools/qa/cameras/polish-w356-r15.json' with {type:'json'};
import round16 from '../../tools/qa/cameras/polish-w356-r16.json' with {type:'json'};
import round17 from '../../tools/qa/cameras/polish-w356-r17.json' with {type:'json'};
import round18 from '../../tools/qa/cameras/polish-w356-r18.json' with {type:'json'};
import currentShots from '../../tools/qa/cameras/polish-w356-r19.json' with {type:'json'};
import { visualTide } from '../../client/ocean/waves.js';
import { exposedSandIndices, headlandSurface } from '../../client/landscape/headlands.js';

const tidalView = camera => /^w356-r1[6789]-/.test(camera.name);
const foldedView = camera => /^w356-r1[89]-/.test(camera.name);
function waterLevel(camera) {
  if (!tidalView(camera)) return 0;
  return visualTide(new Date(Date.parse(camera.date+'T00:00:00Z') + camera.time*3600000));
}

const rocks = Object.values(CLIFF_ROCK);
const groups = ['scene', ...rocks.map(i=>'rock'+i)];
function shaders(save,camera) {
  for (const [k,name] of groups.entries()) {
    const rock = k-1;
    let glsl = '#include <common>\nvoid main(){ vec4 diffuseColor = vec4(albedo,1.);\n#include <color_fragment>\n';
    if (k) {
      const THREE = {MeshStandardMaterial:class {constructor(o){Object.assign(this,o);}}};
      const material = createCliffMaterial({THREE},rock);
      const shader = {vertexShader:'',fragmentShader:glsl};
      material.onBeforeCompile(shader);
      glsl = shader.fragmentShader.replaceAll('varying vec3','in vec3')
        .replace('uniform float lsWaterLevel, lsWashTime, lsSwell;',
          'const float lsWaterLevel='+waterLevel(camera).toFixed(6)+', lsWashTime=4.0, lsSwell=2.0;')
        .replaceAll('vColor.r','rockTint')
        .replace('varying float vLsCliffView;','in float vLsCliffView;')
        .replace('max(0.0, normalize(vLsCliffNormal).y), 0.0);','max(0.0, normalize(vLsCliffNormal).y), scarp);');
    }
    save(name+'0.vert.glsl', `#version 300 es
layout(location=0) in vec3 clip;
layout(location=1) in vec4 world;
layout(location=2) in vec4 direction;
layout(location=3) in vec4 pigment;
out vec3 vLsCliff, vLsCliffNormal, faceDirection, albedo;
out float scarp, depth, kind, rockTint, vLsCliffView;
void main(){
  gl_Position = vec4(clip.xy,clip.z-.32,clip.z);
  vLsCliff=world.xyz; vLsCliffNormal=faceDirection=direction.xyz;
  albedo=pigment.rgb; scarp=world.w; depth=clip.z; kind=direction.w; rockTint=pigment.w;
  vLsCliffView=(${camera.h.toFixed(5)}-world.y)/max(clip.z,.001);
}`);
    save(name+'0.frag.glsl', `#version 300 es
precision highp float;
precision highp int;
in vec3 faceDirection, albedo;
in float scarp, depth, kind, rockTint;
out vec4 result;
${glsl.replaceAll(/#include <[^>]+>/g,'')}
  vec3 n=normalize(faceDirection);
  vec3 light=normalize(vec3(-.48,.78,.56));
  float sun=.53+.56*max(dot(light,n),0.);
  vec3 shaded=diffuseColor.rgb * sun;
  if(kind<-.5) shaded *= .98+.02*sin(gl_FragCoord.y*.47+sin(gl_FragCoord.x*.1));
  float haze=smoothstep(90.,1450.,depth);
  result=vec4(pow(max(vec3(0.),mix(shaded,vec3(.50,.66,.80),haze)),vec3(.4545)),max(kind,0.));
}`);
  }
}

// Reuse the project's native EGL runner, omitting its timing pass and street uniforms.
function render(dir,save) {
  const cs=readFileSync('test/ground/AngleStreets.cs','utf8')
    .replace(/string\[\] keys =[\s\S]*?foreach \(string file/,'string[] keys = {' + groups.map(k=>JSON.stringify(k)).join(',')+'}; foreach (string file')
    .replace(/if \(j == 1 \|\| j == 3\)[\s\S]*?counts\[0\]\);/,'')
    .replace('i < 2; i++','i < 1; i++')
    .replace('glClearColor(0,0,0,0);','glClearColor(.64f,.78f,.91f,0);')
    .replace(/if \(!name\.StartsWith[\s\S]*?TimeDetail\(name, _ => {}, draw\);\s*}/,'');
  save('Coast.cs',cs);
  const quote=s=>"'"+s.replaceAll("'","''")+"'";
  const paths=['client/sky/tools/AngleSmoke.cs','client/sky/tools/AngleDaylight.cs','client/render/AngleOcclusion.cs',
    'test/landscape/AngleTerrainDetail.cs',join(dir,'Coast.cs')].map(p=>quote(resolve(p)));
  const angle=process.env.ANGLE_DIR??'C:/Program Files/Mozilla Firefox';
  const command="$ErrorActionPreference='Stop'\nAdd-Type -Path @("+paths.join(',')+')\n[SkyAngleSmoke]::RunStreets('+quote(angle)+','+quote(dir)+')';
  execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{stdio:['ignore','ignore','inherit']});
}

import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { coastalAppearance, weatherLimestone } from '../../client/landmarks/sul/coastal-finish.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { regionalMaterials } from '../../client/landmarks/sul/materials.js';
import { pontaDaPiedade, benagil, marinha, coastalPalette } from '../../client/landmarks/sul/geology.js';
import { layouts } from '../../client/landmarks/sul/wave8-survey.js';
import { LANDMARKS } from '../../client/landmarks/sul/registry.js';

function* seaLandmarks(camera) {
  const id=camera.name.endsWith('piedade')?'ponta-da-piedade':
    camera.name.endsWith('benagil')?'algar-de-benagil':camera.name.includes('marinha')?'praia-da-marinha':null;
  if(!id)return;
  const site=LANDMARKS.find(l=>l.id===id), cave=id==='algar-de-benagil';
  const angle=-site.rotationDeg*Math.PI/180, c=Math.cos(angle),s=Math.sin(angle);
  const ctx={THREE:adapter,settings:{quality:'high'},groundZ:0};
  const materials=regionalMaterials(ctx,cave?['coastalStone','sand']:coastalPalette);
  if(id!=='praia-da-marinha')weatherLimestone(materials.coastalStone);
  const builder=new ModelBuilder(adapter,materials,id);
  builder.detail=2;
  (cave?benagil:id==='praia-da-marinha'?marinha:pontaDaPiedade)(builder,(layouts[id]??SURVEY[id]).parts);
  const positions=[],colors=[];
  builder.finish().traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    for(const part of partsFor(mesh,false)){
      const tint=part.color.map(v=>(v/255)**2.2);
      for(const tri of part.triangles)for(const [x,y,z] of tri){
        positions.push(x*c+z*s,y,z*c-x*s);
        const rgb=[];
        if(mesh.material===materials.coastalStone)coastalAppearance(x,y,z,[],rgb);
        for(let i=0;i<3;i++)colors.push(tint[i]*(rgb[i]??1));
      }
    }
  });
  const [originX,originY]=project(0,site.lon,site.lat);
  yield [{originX,originY},{key:'landmark',positions,colors}];
}

async function scene(camera,save) {
  const {yaw,pitch,h}=camera;
  const zone=zoneForLonLat(camera.lon,camera.lat);
  const [e,n]=project(zone,camera.lon,camera.lat);
  const [tx,ty]=project(zone,camera.target.lon,camera.target.lat);
  const {tiles}=await loadHeadland(camera.target,1);
  const focal=1/Math.tan(67*Math.PI/360);
  const sx=Math.sin(yaw),cx=Math.cos(yaw),sy=Math.sin(pitch),cy=Math.cos(pitch);
  const batches=groups.map(()=>[]);
  const chunks=groups.map(()=>[]);
  function flush(j){
    const a=batches[j];
    if(a.length){chunks[j].push(Buffer.from(Float32Array.from(a).buffer));a.length=0;}
  }
  function submit(tile,m) {
    const {positions:p,indices,colors,key=''}=m;
    if(!p?.length)return;
    const terrain=key==='gnd.terrain',lc=tile.landcover;
    const normal=m.normals??cliffMeshNormals(p,indices);
    const rock=m.rock, sea=key==='sea'||key==='gnd.water', monument=key==='landmark';
    const base=sea?[.025,.156,.22]:monument?[.74,.34,.11]:
      /sand/.test(key)?[.80,.65,.41]:/water/.test(key)?[.023,.18,.26]:[.39,.34,.29];
    const count=indices?.length??p.length/3, a=[0,0,0];
    for(let i=0;i<count;i+=3){
      for(let j=0;j<3;j++)a[j]=3*(indices?.[i+j]??(i+j));
      // The tile worker separates the static marine batch. Ocean replaces
      // it with the moving tide. Retain the inland water triangles.
      if(tidalView(camera) && key==='gnd.water' &&
          m.attrs?.aWater?.array[a[0]+1]===0)continue;
      const k=a[0], dx=tile.originX-e+p[k], dy=tile.originY-n-p[k+2];
      if(!sea && (Math.abs(dx-tx+e)>680||Math.abs(dy-ty+n)>680||dy*cx-dx*sx< -100))continue;
      let pigment=base, code=rock, scarp=0;
      if(terrain && lc){
        const x=Math.min(lc.n-1,Math.max(0,Math.floor(p[k]*lc.n/512)));
        const y=Math.min(lc.n-1,Math.max(0,Math.floor(-p[k+2]*lc.n/512)));
        const cover=lc.cls[x+lc.n*y];
        const up=(normal[k+1]+normal[a[1]+1]+normal[a[2]+1])/3;
        pigment=cover===LC.SAND?[.76,.58,.35]:cover===LC.ROCK?[.22,.19,.16]:
          cover===LC.BUILTUP?[.34,.31,.27]:zone?[.11,.22,.056]:[.25,.25,.085];
        // The native diagnostic uses slope for the DEM rock mask. Production
        // additionally feathers it using the cover atlas and sea distance.
        if(zone && up<.68 && p[k+1]>0 && cover!==LC.BUILTUP){
          code=CLIFF_ROCK.BASALT;scarp=zone===1?1:0;
        }
      }
      const j=code===undefined?0:code+1;
      const out=batches[j],mul=code===undefined?null:coastalRockPigment(code);
      const intertidal=code!==undefined && colors ? Math.floor(colors[k]/TIDAL_COLOR_STEP) : 0;
      const folded=foldedView(camera) && !intertidal && code!==undefined && normal[k+1]<.84 &&
        vicentinaWeight(code,tile.originX+p[k],tile.originY-p[k+2])>.50;
      const jointed=folded && camera.name.startsWith('w356-r19-') &&
        jointedCapeWeight(code,tile.originX+p[k],tile.originY-p[k+2])>.50;
      const kind=sea?-1:intertidal?2+intertidal:monument?2:jointed?8:folded?7:j?1:0;
      for(const b of a){
        const X=tile.originX+p[b],Z=p[b+2]-tile.originY,Y=p[b+1];
        const east=X-e,north=-Z-n,up=Y-h,forward=north*cx-east*sx;
        out.push((east*cx+north*sx)*focal*9/16,(up*cy-forward*sy)*focal,forward*cy+up*sy,
          X,Y,Z,scarp,normal[b],normal[b+1],normal[b+2],kind);
        for(let l=0;l<3;l++)out.push((colors?colors[b+l]/(colors instanceof Uint8Array?255:1):mul?1:pigment[l])*(mul?.[l]??1));
        out.push(mul&&colors ? colors[b] : 0);
      }
      if(out.length>=180000)flush(j);
    }
  }
  const opts={quality:'high',level:0},stats={missing:new Set(),props:0};
  const entries=[];
  for(const entry of tiles.values()){
    const {tile}=entry;
    const data=landscape(tile,opts).data;
    if(data?.groups)entries.push(data);
    for(const m of renderMeshes(entry)){
      if (m.key==='gnd.sand' && tidalView(camera)) {
        const indices=exposedSandIndices(m.positions,m.indices,headlandSurface(tile,entry.shards));
        if(indices){submit(tile,{...m,indices});continue;}
      }
      submit(tile,m);
    }
    for(const m of buildRoads(tile,opts))submit(tile,m);
    for(const m of sceneContent(tile,opts,e,n,stats))submit(tile,m);
    for(const m of buildHeritage(tile,opts).meshes??[])submit(tile,m);
  }
  const catalogue=modelData(),anchor={e,n,h,zone};
  const scatter=planScatter(entries,anchor,'high',catalogue);
  for(const [model,items] of scatter.groups.entries()){
    if(!items.length)continue;
    const mesh=catalogue[model], p=mesh.positions;
    const positions=new Float32Array(p.length), transform={set(...m){this.m=m;}};
    const shaderModel=scatterShaderModel(model),aerial=AERIAL_MODELS.has(shaderModel);
    const colors=new Float32Array(mesh.colors);
    for(const item of items){
      const {values,i}=item;
      if(CROWN_MODELS.has(shaderModel)){
        const variant=item.variant??values[i+7];
        const tint=crownColor(speciesFor(shaderModel,variant),values[i+8],[]);
        for(let j=0;j<colors.length;j++)if(mesh.parts[Math.floor(j/3)]===1)
          colors[j]=mesh.colors[j]*tint[j%3];
      }
      scatterStemMatrix(transform,item,anchor,aerial);
      const m=transform.m;
      for(let i=0;i<p.length;i+=3){
        positions[i]=m[0]*p[i]+m[2]*p[i+2]+m[3];
        positions[i+1]=m[4]*p[i]+m[5]*p[i+1]+m[7];
        positions[i+2]=m[8]*p[i]+m[10]*p[i+2]+m[11];
      }
      submit({originX:e,originY:n},{key:'scatter',positions,colors});
    }
  }
  for(const [tile,m] of seaLandmarks(camera))submit(tile,m);
  const r=1700;
  const t=waterLevel(camera);
  submit({originX:e,originY:n},{key:'sea',positions:[-r,t,r,r,t,r,r,t,-r,-r,t,r,r,t,-r,-r,t,-r]});
  groups.forEach((_,i)=>flush(i));
  const header=new Int32Array(2*groups.length+1);
  chunks.forEach((parts,i)=>header[i+1]=parts.reduce((s,b)=>s+b.length,0)/60);
  save(camera.name+'.mesh',Buffer.concat([Buffer.from(header.buffer),...chunks.flat()]));
}

const pairs = new Map();
function png(dir,name) {
  const bytes=readFileSync(join(dir,name+'0.bin'));
  const pixels=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
  const width=960,height=540,rgba=Buffer.alloc(width*height*4,255);
  let cliff=0,centre=0,folded=0,foldedCentre=0,jointed=0;
  const intertidal=[0,0,0];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=4*((height-1-y)*width+x);
    if(pixels[i+3]>.5){cliff++;if(Math.abs(x-480)<210&&Math.abs(y-270)<160)centre++;}
    if(pixels[i+3]>=6.5){
      folded++;
      if(pixels[i+3]>=7.5)jointed++;
      if(Math.abs(x-480)<210&&Math.abs(y-270)<160)foldedCentre++;
    } else if(pixels[i+3]>=2.5) intertidal[Math.round(pixels[i+3])-3]++;
    for(let c=0;c<3;c++)rgba[4*(y*width+x)+c]=Math.min(255,Math.round(pixels[i+c]*255));
  }
  if (name.startsWith('w356-r19-')) {
    console.log(name,cliff,centre,folded,foldedCentre,jointed);
    if (/(low|far)-/.test(name) && jointed<2500) throw Error('Check jointed face framing '+name);
    if (!/(low|far)-/.test(name) && jointed!==0) throw Error('Approved face changed '+name);
  } else if (name.startsWith('w356-r18-')) {
    console.log(name,cliff,centre,folded,foldedCentre);
    if(foldedCentre<2500) throw Error('Check fold framing '+name);
  } else if (name.startsWith('w356-r17-')) {
    console.log(name,cliff,centre,...intertidal);
    if (name.includes('-low-') && (intertidal[0]<200 || intertidal[2]<30)) throw Error('Check bench framing '+name);
  } else console.log(name,cliff,centre);
  const folder='test/landscape/cliffs-w356-'+name.slice(5,8);
  mkdirSync(folder,{recursive:true});
  if (/^w356-r1[456789]-/.test(name) && (!centre || cliff<1000)) throw Error('Check sightline '+name);
  if (/-(water|rim)$/.test(name)) {
    const key=name.replace(/-(water|rim)$/,'');
    if (!pairs.has(key)) { pairs.set(key,rgba); return; }
    writeFileSync(join(folder,key+'-close.png'),encodePng({width,height:2*height,rgba:Buffer.concat([pairs.get(key),rgba])}));
    pairs.delete(key);
  } else writeFileSync(join(folder,name+'.png'),encodePng({width,height,rgba}));
}

if(process.env.W356_R19 || process.env.W356_R18 || process.env.W356_R17 || process.env.W356_R16 ||
  process.env.W356_R15 || process.env.W356_R14 || process.env.W356_CLIFFS) {
  const cameras=process.env.W356_R19 ? currentShots : process.env.W356_R18 ? round18 :
    process.env.W356_R17 ? round17 : process.env.W356_R16 ? round16 :
    process.env.W356_R15 ? round15 : process.env.W356_R14 ? round14 : priorShots;
  const selection=process.env.W356_R19 || process.env.W356_R18 || process.env.W356_R17 || process.env.W356_R16 ||
    process.env.W356_R15 || process.env.W356_R14 || process.env.W356_CLIFFS;
  // Always refresh both halves of a close-up sheet.
  const key=name=>name.replace(/-(water|rim)$/,'-close');
  const requested=selection.split(',').map(key);
  const chosen=cameras.filter(c=>selection==='all'||requested.includes(key(c.name.slice(9))));
  for(const camera of chosen){
    const dir=mkdtempSync(join(tmpdir(),'w356-coast-'));
    const save=(file,data)=>writeFileSync(join(dir,file),data);
    try {
      shaders(save,camera);
      await scene(camera,save);
      render(dir,save);
      png(dir,camera.name);
    } finally {
      for(const f of readdirSync(dir))unlinkSync(join(dir,f));
      rmdirSync(dir);
    }
  }
}
