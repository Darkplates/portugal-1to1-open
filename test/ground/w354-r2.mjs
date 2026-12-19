// Depth-tested native ANGLE replay. Run from the repository root.
// The Round 1 shader snapshot was taken before editing the materials.
// Pass --preview to generate contact sheets in a clean output directory.
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { encodePng } from '../../tools/qa/png.mjs';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import { FILTER_GLSL } from '../../client/ground/paving.js';
import { roundTwo } from './w354-r2-reference.mjs';

import { embeddedRail } from '../../client/ground/street-profile.js';
import { embeddedRail as previousRail, roundThreeRoads } from './w354-r3-reference.mjs';

const keys = ['occluder', 'asphalt', 'sett', 'calcada', 'kerb', 'rail'];
const tenth = process.argv.includes('--round-ten');
const parents = tenth && process.argv.includes('--parents');
const workerRead = tenth && (await import('./w354-r10-client.mjs')).clientReader();
const previousRead = tenth && await (await import('./w354-r10-client.mjs')).previousReader();
const ninth = tenth || process.argv.includes('--round-nine');
const eighth = ninth || process.argv.includes('--round-eight');
const seventh = eighth || process.argv.includes('--round-seven');
const sixth = seventh || process.argv.includes('--round-six');
const fifth = sixth || process.argv.includes('--round-five');
const full = fifth && await import('./w354-r5-scene.mjs');
const fourth = fifth || process.argv.includes('--round-four');
const third = fourth || process.argv.includes('--round-three');
if (third) keys.push('dirt');
if (seventh) keys.push('bank');
const cache = tenth ? 'test/ground/w354-r9-shaders.json' : ninth ? 'test/ground/w354-r8-shaders.json' : eighth ? 'test/ground/w354-r7-shaders.json' : seventh ? 'test/ground/w354-r6-shaders.json' : sixth ? 'test/ground/w354-r5-shaders.json' : fifth ? 'test/ground/w354-r4-shaders.json' : fourth ? 'test/ground/w354-r3-shaders.json' : third ? 'test/ground/w354-r2-shaders.json' : 'test/ground/w354-r1-shaders.json';
const cameras = JSON.parse(readFileSync(tenth ? 'tools/qa/cameras/polish-w354-r10.json' : ninth ? 'tools/qa/cameras/polish-w354-r9.json' : eighth ? 'tools/qa/cameras/polish-w354-r8.json' : seventh ? 'tools/qa/cameras/polish-w354-r7.json' : sixth ? 'tools/qa/cameras/polish-w354-r6.json' : fifth ? 'tools/qa/cameras/polish-w354-r5.json' : fourth ? 'tools/qa/cameras/polish-w354-r4.json' : third ? 'tools/qa/cameras/polish-w354-r3.json' : 'tools/qa/cameras/polish-w354-r2.json'));
const hook = registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('wet-surface.js?streets')) return { format: 'module', shortCircuit: true,
      source: readFileSync(new URL(url), 'utf8') + '\nexport { PAVING, PAVING_FINISH };' };
    if (!url.endsWith('materials.js?streets')) return next(url, ctx);
    return { format: 'module', shortCircuit: true,
      source: readFileSync(new URL(url), 'utf8') +
        '\nexport { SURFACES, NOISE };' };
  },
});
const { SURFACES, NOISE } = await import('../../client/ground/materials.js?streets');
const finish = fourth && await import('../../client/ground/wet-surface.js?streets');
hook.deregister();
const shaders = ninth ? keys.map(key => {
  const { color, functions = '', shade = '' } = SURFACES[key] ?? { color: 0x777777 };
  const linear = [16,8,0].map(shift => (((color >> shift & 255) / 255 + 0.055) / 1.055) ** 2.4);
  return `#version 300 es
    precision highp float;
    precision highp int;
    #define GEOGRAPHIC_PAVING
    #define varying in
    in vec2 vGroundMetres;
    in vec4 vGroundData;
    in vec3 vGroundBank;
    in float vGroundStyle;
    out vec4 result;
    ${NOISE}${FILTER_GLSL}${functions}
    void main() {
      vec4 diffuseColor = vec4(${linear.join(',')},1.0);
      ${shade}
      result = vec4(diffuseColor.rgb, ${keys.indexOf(key)}.0);
    }`;
}) : JSON.parse(readFileSync(eighth ? 'test/ground/w354-r8-shaders.json' : seventh ? 'test/ground/w354-r7-shaders.json' : sixth ? 'test/ground/w354-r6-shaders.json' : fifth ? 'test/ground/w354-r5-shaders.json' : fourth ? 'test/ground/w354-r4-shaders.json' : third ? 'test/ground/w354-r3-shaders.json' : 'test/ground/w354-r2-shaders.json')).slice(0,keys.length);
const before = JSON.parse(readFileSync(cache));
// Isolate roughness under the same half-wet input. The output here is a
// material channel, separate from the dry colour comparisons above.
if (fifth) before[0]=shaders[0]=full.daylight;
else if (fourth) {
  const film = finish.PAVING_FINISH;
  const previous = film.slice(0,film.indexOf('// Regional drying')) + film.slice(film.indexOf('wetGroundPuddle ='));
  const material = source => `#version 300 es
    precision highp float;
    precision highp int;
    in vec2 vGroundMetres;
    out vec4 result;
    ${NOISE}
    ${finish.PAVING}
    void main() {
      float roughnessFactor=0.91, groundWetness=0.5, wetGroundGloss=0.0, wetGroundPuddle=0.0;
      vec4 diffuseColor=vec4(1.0);
      ${source.replace('inverseTransformDirection(normal, viewMatrix)','vec3(0,1,0)')}
      result=vec4(vec3(roughnessFactor),7.0);
    }`;
  keys.push('film');
  before.push(material(previous));
  shaders.push(material(film));
}
const r3 = third && { buildRoads: await roundThreeRoads(), buildAreas: ground.buildAreas };
const priorModule = fourth && await import('./w354-r4-reference.mjs');
const r4 = fourth && { buildRoads: await priorModule.roundFourRoads(), buildAreas: await priorModule.roundFourAreas() };
const r8 = fifth && {buildRoads:await (await import('./w354-r9-reference.mjs')).roundEightRoads(),buildAreas:ground.buildAreas};
const r6 = fifth && {buildRoads:r8.buildRoads,buildAreas:await priorModule.roundSixAreas()};
const r5 = fifth && {buildRoads: await priorModule.roundFiveRoads(),buildAreas:r6.buildAreas};
const r7 = seventh && {buildRoads:r8.buildRoads,buildAreas:await priorModule.roundSevenAreas()};
if (parents) cameras.splice(2);
const baseline = tenth ? {buildRoads: await (await import('./w354-r10-reference.mjs')).roundNineRoads(),buildAreas:ground.buildAreas} : ninth ? r8 : eighth ? r7 : seventh ? r6 : sixth ? r5 : fifth ? r4 : fourth ? r3 : await roundTwo(!third);
const candidate = ninth ? ground : eighth ? r8 : seventh ? r7 : sixth ? r6 : fifth ? r5 : fourth ? r4 : third ? r3 : await roundTwo();
const vertex = `#version 300 es
  layout(location=0) in vec3 clip;
  layout(location=1) in vec4 data;
  layout(location=2) in vec4 stone;
  layout(location=3) in vec4 tile;
  out vec4 vGroundData;
  out vec3 vGroundBank;
  out float vGroundStyle;
  out vec2 vGroundMetres, vPavingMetres, vPavingStones, vPavingEdges;
  flat out vec2 vPavingStoneOffset;
  void main() {
    gl_Position = vec4(clip.xy,clip.z-0.2,clip.z);
    vGroundData = data;
    vGroundBank = data.xyw;
    vGroundStyle = data.z;
    vGroundMetres = tile.xy + stone.xy;
    vPavingMetres = tile.zw + stone.xy;
    vPavingStones = stone.xy;
    vPavingEdges = stone.zw;
    vPavingStoneOffset = mod((tile.xy + 0.125 * vec2(-tile.y,tile.x)) * 16.0,49152.0);
  }`;
const root = mkdtempSync(resolve('test/ground/streets-'));
const names = [];
const focal = 1 / Math.tan(67 * Math.PI / 360);
function saveScene(name, zone, batches) {
  const header = new Int32Array([zone, ...batches.map(b => b.length / 15)]);
  writeFileSync(join(root, name + '.mesh'), Buffer.concat([Buffer.from(header.buffer),
    ...batches.map(b => Buffer.from(Float32Array.from(b).buffer))]));
  names.push(name);
}
function probe(distance, kind, mode) {
  const batches = keys.map(() => []);
  const half = kind === 'motorway' ? 4.5 : 3.5;
  for (const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
    const x = a*half, y = b*18;
    batches[1].push(x*focal*9/16, y*focal/Math.SQRT2, distance+y/Math.SQRT2,
      y+20,-x,mode,half,x,y,0,0,0,0,0,0);
  }
  saveScene('probe-'+kind+distance,0,[...batches,...batches]);
}

async function scene({name,lon,lat,h,yaw,pitch}) {
  const z = zoneForLonLat(lon,lat);
  const [e,n] = project(z,lon,lat), radius = 265;
  const level = parents ? 1 : 0;
  const [x0,y0] = tileOf(level,e-radius,n-radius), [x1,y1] = tileOf(level,e+radius,n+radius);
  const [ox,oy] = z === 1 ? [-10318,-22448] : z === 4 ? [-23649,21049] : z === 3 ? [68011,948] : [-87518,-105486];
  const batches = [...keys,...keys].map(() => []);
  const stats={props:0,missing:new Set()};
  if(fifth) full.sky(batches[0]);
  const cy=Math.cos(yaw), sy=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch);
  for (let x=x0;x<=x1;x++) for (let y=y0;y<=y1;y++) {
    const file = 'data/tiles-v10/'+z+'/'+level+'/'+x+'/'+y+'.bin.gz';
    if (!existsSync(file)) continue;
    const t = decodeTile(gunzipSync(readFileSync(file)));
    if(seventh) await (await import('../../client/ground/coast-source.js')).prepareCoast(t);
    else await ground.prepareWaterfront(t);
    const opts = {quality:'high',detail:level?0:1,level};
    const payload = tenth && await workerRead(x,y,level);
    const previous = tenth && await previousRead(x,y,level);
    const terrain = !tenth && ground.buildTerrain(t,opts).meshes;
    const areas = !tenth && candidate.buildAreas(t,opts);
    const prior = !tenth && third ? baseline.buildAreas(t,opts) : areas;
    const buildings = fifth ? full.sceneContent(t,opts,e,n,stats) : buildBuildings(t,{...opts,detail:0,infillPlan:[]});
    function* meshes(build,side) {
      if(tenth) {
        yield* (side ? payload : previous).meshes;
        if(!side && !parents) for(const mesh of buildings) if(mesh.key==='prop') yield mesh;
        return;
      }
      yield* terrain;
      yield* build(t,opts);
      yield* (side ? areas : prior);
      if(!fifth || !side) yield* buildings;
    }
    for (const [side, build] of [baseline.buildRoads, candidate.buildRoads].entries())
    for (const mesh of meshes(build,side)) {
      const {positions:p, indices, attrs} = mesh;
      const k = Math.max(0, keys.indexOf(mesh.key.replace(/^gnd\./,'')));
      if (fifth && side && !k) continue;
      const packed = attrs?.aGroundPacked?.array;
      const data = packed ?? attrs?.aGround?.array;
      const edges = attrs?.aPavingEdges?.array, style = attrs?.aGroundStyle?.array;
      const buf = batches[side*keys.length+k];
      const v = new Float32Array(p.length), mask = new Uint8Array(p.length/3);
      for (let j=0;j<p.length;j+=3) {
        const east=t.originX+p[j]-e, north=t.originY-p[j+2]-n, height=p[j+1]-h;
        const f=cy*north-sy*east;
        const u=(cy*east+sy*north)*focal*9/16, b=(height*cp-f*sp)*focal, w=f*cp+height*sp;
        v[j]=u; v[j+1]=b; v[j+2]=w;
        mask[j/3]=(u < -w ? 1:0)|(u>w ? 2:0)|(b < -w ? 4:0)|(b>w ? 8:0)|(w<0.1 ? 16:0)|(w>radius ? 32:0);
      }
      for (let j=0;j<(indices?.length??p.length/3);j+=3) {
        if (indices ? mask[indices[j]] & mask[indices[j+1]] & mask[indices[j+2]] : mask[j] & mask[j+1] & mask[j+2]) continue;
        for (let q=j;q<j+3;q++) {
          const i=indices?.[q]??q, a=3*i;
          if(fifth && !k) {full.contextVertex(buf,v,a,i,mesh,t);continue;}
          const bank=seventh && k===7, scale=mesh.normals instanceof Int8Array?127:1;
          buf.push(v[a],v[a+1],v[a+2],bank || sixth && k===4 ? p[a+1] : (data?.[4*i]??0)/(packed?16:1),
            bank?mesh.normals[a]/scale:(data?.[4*i+1]??0)/(packed?128:1),style?.[i]??(data?.[4*i+2]??0)/(packed?8:1),
            bank?mesh.normals[a+2]/scale:(data?.[4*i+3]??0)/(packed?128:1),p[a],-p[a+2],edges?.[2*i]??0,edges?.[2*i+1]??0,
            t.originX,t.originY,t.originX-ox,t.originY-oy);
        }
      }
    }
  }
  if(fifth) {
    batches[keys.length]=batches[0];
    console.log(name,'context triangles',batches[0].length/45,'props',stats.props,'unsupported',Array.from(stats.missing).join(','));
  }
  saveScene(name,z,batches);
}
const sheets = parents ? [cameras.map(c=>c.name)] : fifth ? [cameras.slice(0,4),cameras.slice(4,9),cameras.slice(9)].map(rows=>rows.map(c=>c.name)) : fourth ? [
  ['funchal-viewpoint','estatua-cristiano-ronaldo','r4-comercio','r4-comercio-80m','r4-chiado'],
  ['r4-liberdade','r4-ribeira','r4-braga','r4-guarda','r4-lima'],
  ['r4-tram-porto','r4-tram-lisboa','r4-minho','r4-faro','r4-zebra'],
] : third ? [
  ['r3-a1','r3-coimbra-trunk','r3-via-verde','r3-toll','r3-a1-65m'],
  ['r3-parking','r3-accessible','r3-cycle-green','r3-cycle-red','r3-parking-55m'],
  ['r3-odivelas-bed','r3-earth','r3-gravel','r3-quay'],
] : [
  ['r2-baixa-sapateiros','r2-avenida-liberdade','r2-porto-aliados','r2-ponte-de-lima-square'],
  ['r2-rossio','r2-arriaga','r2-ponta-delgada','r2-portas','r2-funchal-avenida-mar'],
  ['r2-zebra','r2-bus','r2-odivelas-roundabout','r2-a1-junction','r2-avenida-85m'],
];
const width=966, height=5*276;
const images = sheets.map(() => Buffer.alloc(width*height*4,255));
function preview(name, frames) {
  const sheet = sheets.findIndex(rows => rows.includes(name));
  if (sheet < 0) return;
  const row = sheets[sheet].indexOf(name);
  const rgba=images[sheet];
  for (const [side, data] of frames.entries()) {
    for (let y=0;y<270;y++) for (let x=0;x<480;x++) {
      const start=4*((538-2*y)*960+2*x), dest=4*((276*row+y)*width+486*side+x);
      for (let j=0;j<3;j++) {
        const i=start+j;
        const linear=(data[i]+data[i+4]+data[i+3840]+data[i+3844])/4;
        rgba[dest+j]=Math.round(255*Math.pow(Math.min(1,Math.max(0,linear)),1/2.2));
      }
    }
  }
}
function compare(name) {
  const pixels = i => new Float32Array(readFileSync(join(root,name+i+'.bin')).buffer);
  const a=pixels(0), b=pixels(1);
  if (process.argv.includes('--preview')) preview(name,[a,b]);
  let changed=0, strong=0, lit=0, priorLit=0;
  let oldFilm=0,newFilm=0;
  const covered=keys.map(()=>0);
  for (let i=0;i<a.length;i+=4) {
    covered[b[i+3]]++;
    if (!seventh && b[i+3]===7) { oldFilm+=a[i]; newFilm+=b[i]; }
    if (Math.max(a[i],a[i+1],a[i+2])>0.001) priorLit++;
    if (Math.max(b[i],b[i+1],b[i+2])>0.001) lit++;
    const d=Math.max(...[0,1,2].map(j=>Math.abs(a[i+j]-b[i+j])));
    if (!Number.isFinite(d)) throw Error('Non-finite pixel');
    if (d>=2/255) changed++;
    if (d>=0.04) strong++;
  }
  const pct = n => +(n/5184).toFixed(3);
  if (name.startsWith('probe-film')) {
    if (!covered[7] || !(name.includes('minho') ? oldFilm>newFilm : oldFilm<newFilm)) throw Error(name);
    console.log(name,'mean roughness',(oldFilm/covered[7]).toFixed(4),(newFilm/covered[7]).toFixed(4));
  }
  if (fourth && (name==='funchal-viewpoint' || name==='estatua-cristiano-ronaldo')) {
    if (!lit || !priorLit) throw Error('Black Madeira control');
    console.log(name,'nonblack%',pct(priorLit),pct(lit));
  }
  console.log(name, 'changed%',pct(changed),'strong%',pct(strong),'coverage%',covered.map(pct).join('/'));
}
try {
  for (const [i,key] of keys.entries()) for (const side of [0,1]) {
    writeFileSync(join(root,key+side+'.vert.glsl'),vertex);
    writeFileSync(join(root,key+side+'.frag.glsl'),(side?shaders:before)[i]);
  }
  for (const d of [10,50,200]) {
    if (sixth) continue;
    if (fifth) full.probeScenes(d,keys,saveScene,focal);
    else if (fourth) {
      for (const [kind,index,half,mode,e,n] of [
        ['film-minho',7,3.5,0,-24478,209002], ['film-algarve',7,3.5,0,17897,-294390],
        ['chiado',3,4,3,-87766,-105843], ['liberdade',3,4,4,-88013,-104760],
        ['comercio',3,5,17,-87293,-106115], ['ribeira',2,4,7,-40287,163598],
        ['granite',2,3,7,-24478,209002], ['gutter',1,3.5,34,-87518,-105486],
        ['minho',1,3.5,34,-24478,209002], ['algarve',1,3.5,34,17897,-294390],
      ]) {
        const batches=keys.map(()=>[]);
        for (const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
          const x=a*half, y=b*18;
          batches[index].push(x*focal*9/16, y*focal/Math.SQRT2,d+y/Math.SQRT2,
            y+20,-x,mode,half,x,y,0,0,e,n,e+87518,n+105486);
        }
        saveScene('probe-'+kind+d,0,[...batches,...batches]);
      }
      // Two mapped 900 mm gauge heads with their inner grooves and guard lips.
      const track=[...keys,...keys].map(()=>[]);
      for (const [side,profile] of [previousRail,embeddedRail].entries()) for (const sign of [-1,1]) {
        for (const [offset,half,style,rise] of [
          [0,0.035,0,profile.rise], [profile.groove,profile.halfSlot,1,profile.slotRise],
          [profile.guard,profile.halfLip,0,profile.rise],
        ]) {
          for (const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
            const x=sign*(0.45-offset)+a*half, y=b*18;
            track[side*keys.length+5].push(x*focal*9/16,(y+rise)*focal/Math.SQRT2,
              d+(y-rise)/Math.SQRT2,0,0,style,0,x,y,0,0,0,0,0,0);
          }
        }
      }
      saveScene('probe-tram'+d,0,track);
    } else if (third) {
      for (const [kind,index,half,old,mode] of [
        ['motorway',1,5,18,18], ['via-verde',1,2.25,0,3954.5], ['booth',1,2.25,0,3906.5],
        ['parking',1,5,0,4003], ['cycle',1,1.5,0,51], ['bed',4,3,2,5],
        ['dirt',6,1.5,0,64], ['gravel',6,1.5,1,192], ['quay',2,5,0,20],
      ]) {
        const batches=[...keys,...keys].map(()=>[]);
        for (const side of [0,1]) for (const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
          const x=a*half, y=b*18;
          const style=side ? mode+(index===6 ? x*16 : 0) : old;
          const data=kind==='parking' ? [x+5,y+13,style,4] : [y+20,-x,style,half];
          batches[side*keys.length+index].push(x*focal*9/16, y*focal/Math.SQRT2,
            d+y/Math.SQRT2,...data,x,y,0,0,0,0,0,0);
        }
        saveScene('probe-'+kind+d,0,batches);
      }
    } else for (const [k,m] of [['zebra',314],['bus',2234],['motorway',18]]) probe(d,k,m);
  }
  if (sixth && process.argv.includes('--ranges')) {
    const {atDistance}=await import(tenth?'./w354-r10-targets.mjs':ninth?'./w354-r9-targets.mjs':eighth?'./w354-r8-targets.mjs':seventh?'./w354-r7-targets.mjs':'./w354-r6-targets.mjs');
    for (const camera of cameras) for (const d of [10,50,200]) await scene(atDistance(camera,d));
  } else for (const camera of cameras) await scene(camera);
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs','client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs','test/landscape/AngleTerrainDetail.cs','test/ground/AngleStreets.cs'];
  const command = "$ErrorActionPreference='Stop'\nAdd-Type -Path @(" + sources.map(s=>quote(resolve(s))).join(',') +
    ')\n[SkyAngleSmoke]::RunStreets(' + quote(process.env.ANGLE_DIR??'C:/Program Files/Mozilla Firefox') + ','+quote(root)+')';
  console.log(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8'}));
  names.forEach(compare);
  if (process.argv.includes('--preview')) images.forEach((rgba,i) => {
    const h = 276*sheets[i].length-6;
    writeFileSync((tenth?(parents?'test/ground/r10/w354-parent-':'test/ground/r10/w354-view-'):ninth?'test/ground/r9/w354-view-':eighth?'test/ground/r8/w354-view-':seventh?'test/ground/r7/w354-view-':sixth?'test/ground/w354-r6-view-':fifth?'test/ground/w354-r5-view-':fourth?'test/ground/w354-r4-view-':third?'test/ground/w354-r3-view-':'test/ground/w354-preview-')+i+'.png',encodePng({width,height:h,rgba:rgba.subarray(0,width*h*4)}),{flag:'wx'});
  });
} finally {
  for (const f of readdirSync(root)) unlinkSync(join(root,f));
  rmdirSync(root);
}
