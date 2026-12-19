// Native ANGLE smoke test. Keep the actual client hooks and first directive,
// with the repository's reduced lighting template in place of Three's CDN chunks.
import {execFileSync} from 'node:child_process';
import {encodePng} from '../../tools/qa/png.mjs';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,readdirSync,unlinkSync,rmdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {cameras,makeView,program} from './w354-r11-client.mjs';

const prefix='#version 300 es\nprecision highp float; precision highp int;\n';
const strip=s=>s.replace(/#include <\w+>/g,'');
const keys=['context','kerb','rail','asphalt'];
const inputs=`layout(location=0) in vec4 clipTag;
layout(location=1) in vec3 position;
layout(location=2) in vec3 normal;
flat out float label;
`;
function source(material){
  const s=program(material);
  const vertex=prefix+'#define attribute in\n#define varying out\n'+inputs+strip(s.vertexShader
    .replace('in vec3 position, normal;','')
    .replace('attribute vec2 aGroundOrigin;', 'layout(location=3) in vec2 aGroundOrigin;')
    .replace('attribute vec4 aGround, aGroundPacked;', 'layout(location=4) in vec4 aGround; const vec4 aGroundPacked=vec4(0,0,0,-1);')
    .replace('attribute float aGroundStyle;', 'layout(location=5) in float aGroundStyle;')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normal;')
    .replace(/vec3 transformed = .*;/, 'vec3 transformed=position;')
    .replace('gl_Position = vec4(position, 1.0);','gl_Position=vec4(clipTag.xy,clipTag.z-0.2,clipTag.z); label=clipTag.w;'));
  const identity=material.name==='gnd.asphalt'?'(label==6.0 && vGroundData.x>1.35?7.0:label)':'label';
  const fragment=prefix+'#define varying in\n#define texture2D texture\nflat in float label;\n'+strip(s.fragmentShader
    .replace('#include <packing>','float unpackRGBAToDepth(vec4 c){return c.r;}')
    .replace('vec4 diffuseColor = vec4(1.0);','vec4 diffuseColor=vec4(0.13,0.12,0.11,1.0);vec3 totalEmissiveRadiance=vec3(0);')
    .replace('getDirectionalLightInfo( directionalLight, directLight );',
      'bool receiveShadow=true; vec3 geometryPosition=-vViewPosition; struct Light {vec3 direction;vec3 color;}; Light directLight=Light(vec3(0,1,0),vec3(1));')
    .replace('colour = vec4(outgoingLight * normal.y, roughnessFactor);',
      'colour=vec4(outgoingLight + totalEmissiveRadiance,2.0*'+identity+'+diffuseColor.a);'));
  return [vertex,fragment];
}

const angle=process.env.ANGLE_DIR??'C:/Program Files/Mozilla Firefox';
const root=mkdtempSync(resolve('test/ground/bridge-'));
const save=(name,data)=>writeFileSync(join(root,name),data);
function shader(key,vs,fs){
  save(key+'.vert.glsl',vs);
  save(key+'.frag.glsl',fs);
}
function native(){
  const quote=s=>"'"+s.replaceAll("'","''")+"'";
  const sources=['client/sky/tools/AngleSmoke.cs','client/sky/tools/AngleDaylight.cs','client/render/AngleOcclusion.cs',
    'test/landscape/AngleTerrainDetail.cs','test/ground/AngleBridge.cs'];
  const command="$ErrorActionPreference='Stop'\nAdd-Type -Path @("+sources.map(f=>quote(resolve(f))).join(',')+
    ')\n[SkyAngleSmoke]::BridgeViews('+quote(angle)+','+quote(root)+')';
  console.log(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8'}));
}
// The last channel stores an integer identity plus the material opacity.
// Depth testing, clipping and face culling precede the readback.
function scene(c,meshes){
  const lists=keys.map(()=>[]);
  const cy=Math.cos(c.yaw),sy=Math.sin(c.yaw),cp=Math.cos(c.pitch),sp=Math.sin(c.pitch);
  const focal=1/Math.tan(67*Math.PI/360);
  for(const {mesh,offset} of meshes){
    const {attributes:a,index}=mesh.geometry;
    const k=Math.max(0,keys.indexOf(mesh.userData.meshKey.slice(4)));
    const p=a.position.array,normal=a.normal.array,indices=index.array;
    const origin=a.aGroundOrigin?.array,style=a.aGroundStyle?.array;
    const packed=a.aGroundPacked?.array,data=packed??a.aGround?.array;
    const scale=packed?[16,128,8,128]:[1,1,1,1];
    const v=new Float32Array(p.length),out=new Uint8Array(p.length/3);
    for(let i=0;i<p.length;i+=3){
      const e=p[i]+offset.x,n=-p[i+2]-offset.z,h=p[i+1]-c.h;
      const front=cy*n-sy*e;
      const x=v[i]=(cy*e+sy*n)*focal*9/16,y=v[i+1]=(h*cp-front*sp)*focal,z=v[i+2]=front*cp+h*sp;
      out[i/3]=(x<-z?1:0)|(x>z?2:0)|(y<-z?4:0)|(y>z?8:0)|(z<0.1?16:0)|(z>200?32:0);
    }
    for(let j=0;j<indices.length;j+=3){
      const u=indices[j],b=indices[j+1],d=indices[j+2];
      if(out[u]&out[b]&out[d])continue;
      let id=0;
      const s=style?.[u];
      if(k===1){
        const h=[p[u*3+1],p[b*3+1],p[d*3+1]];
        if(s===8 && Math.max(...h)-Math.min(...h)>2)id=2;
        else if(s===7||s===8)id=1;
        else if(s===30||s===31)id=8;
      }
      if(k===2&&s<=2)id=3+s;
      if(k===3 && [54,55].includes(data?.[4*u+2]/scale[2]))id=6;
      for(const i of [u,b,d]){
        const q=i*3;
        lists[k].push(v[q],v[q+1],v[q+2],id,p[q],p[q+1],p[q+2],
          normal[q],normal[q+1],normal[q+2],origin?.[2*i]??0,origin?.[2*i+1]??0,
          (data?.[4*i]??0)/scale[0],(data?.[4*i+1]??0)/scale[1],
          (data?.[4*i+2]??0)/scale[2],(data?.[4*i+3]??0)/scale[3],style?.[i]??-1);
      }
    }
  }
  save(c.name+'.mesh',Buffer.concat([Buffer.from(Int32Array.from(lists,a=>a.length/17).buffer),
    ...lists.map(a=>Buffer.from(Float32Array.from(a).buffer))]));
}

// Export the unlabelled RGB channels. Other materials just write neutral
// depth occluders. These are inspection views, not production lighting.
function preview(c,pixels){
  const width=960,height=540,rgba=Buffer.alloc(width*height*4,255);
  for(let i=0;i<rgba.length;i+=4){
    const y=Math.floor(i/(4*width)),dest=(height-1-y)*width*4+i%(width*4);
    for(let k=0;k<3;k++){
      const value=pixels[i+3]===0 ? [0.48,0.65,0.84][k] : pixels[i+k];
      rgba[dest+k]=Math.round(255*Math.pow(Math.max(0,Math.min(1,value)),1/2.2));
    }
  }
  mkdirSync('test/ground/r11',{recursive:true});
  writeFileSync('test/ground/r11/'+c.name+'.png',encodePng({width,height,rgba}),{flag:'wx'});
}
function check(c){
  const bytes=readFileSync(join(root,c.name+'.mesh.bin'));
  const pixels=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
  const count=Array(9).fill(0);
  let yellow=0,far=0;
  for(let i=0;i<pixels.length;i+=4){
    const tag=Math.floor(pixels[i+3]/2);
    if(!tag)continue;
    assert.equal(pixels[i+3]-2*tag,1,c.name);
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
    assert.ok(Number.isFinite(r+g+b),c.name);
    if(r+g+b>0.001)count[tag]++;
    if((tag===6 || tag===7) && r>0.48 && g>0.24 && b<0.1){
      yellow++;
      if(tag===7)far++;
    }
  }
  if(process.argv.includes('--preview'))preview(c,pixels);
  console.log(c.name,JSON.stringify({deck:count[1],pier:count[2],head:count[3],groove:count[4],
    stone:count[5],garage:count[6]+count[7],yellow,far,safety:count[8]}));
  if(c.name.startsWith('r11-a'))assert.ok(count[1]>300 && count[2]>50,c.name);
  else if(c.name.endsWith('garage'))assert.ok(count[6]>0 && count[7]>500 && yellow>0 && far===0,c.name);
  else if(c.name.endsWith('cais'))assert.ok(count[8]>500,c.name);
  else assert.ok(count[3]>100 && count[4]>100 && count[5]>100,c.name);
}
shader('context',prefix+inputs+'void main(){gl_Position=vec4(clipTag.xy,clipTag.z-0.2,clipTag.z);label=0.0;}',
  prefix+'out vec4 colour;void main(){colour=vec4(0.25,0.25,0.25,1.0);}');

try{
  const view=await makeView();
  const compiled=new Set();
  for(const c of cameras){
    const ms=await view(c);
    for(const {mesh:m} of ms){
      const key=m.userData.meshKey.slice(4);
      if(!keys.includes(key)||compiled.has(key))continue;
      shader(key,...source(m.material));
      compiled.add(key);
    }
    if(process.argv.includes('--compile-only'))break;
    scene(c,ms);
  }
  native();
  if(!process.argv.includes('--compile-only'))for(const c of cameras)check(c);
}finally{
  for(const f of readdirSync(root))unlinkSync(join(root,f));
  rmdirSync(root);
}
