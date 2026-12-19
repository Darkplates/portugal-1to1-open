import {COASTAL_MODELS} from '../../client/props/coastal-furniture.js';
import {RAIL_MODELS} from '../../client/props/rail-furniture.js';
import { r7 } from './furniture-r7.mjs';
import { EQUIPMENT } from '../../client/props/equipment.js';
import { r5 } from './furniture-r5.mjs';
import { WAYS } from '../../client/props/wayfinding.js';
import { previous } from './furniture-r3.mjs';

// Run from the repository root. No browser, network or third-party packages.
import { readFileSync, writeFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { terrainSampler } from '../../client/ground/terrain.js';
import { buildProps } from '../../client/props/build.js';
import { staticPropKind, showStaticProp, propDetail, distanceToTileBounds } from '../../client/engine/prop-lod.js';
import { Mesh } from '../../client/props/mesh.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { STREET_MODELS } from '../../client/props/catalog.js';
import { original } from './furniture-r1.mjs';
import { NAMEPLATES } from '../../client/props/nameplates.js';
import { extraMeters, extraRacks } from '../../client/props/street-survey.js';

const second = process.argv.includes('--round2');
const third = process.argv.includes('--round3');
const fourth = process.argv.includes('--round4');
const fifth = process.argv.includes('--round5');
const tenth = process.argv.includes('--round10');
const ninth = tenth || process.argv.includes('--round9');
const eighth = process.argv.includes('--round8');
const seventh = process.argv.includes('--round7');
const sixth = process.argv.includes('--round6');
const replacements = sixth ? {'lisbon-kiosk':'kiosk'} : fifth ? {
  'lookout-rail':'viewpoint', 'crossing-signals':'traffic-signals', 'beach-kiosk':'kiosk'
} : fourth ? {
  'bus-stcp':'bus-shelter','bus-pole':'bus-shelter','bus-regional':'bus-shelter',
  'lamp-colonnade':'lamp-ornate','bench-aliados':'bench'
} : { 'bench-garden':'bench', 'lisbon-post':'bollard' };
const additions = eighth ? new Set(['stone-spout','public-clock']) : sixth ? new Set(Object.keys(NAMEPLATES).filter(k=>!r5[k])) : fifth ? new Set(Object.keys(WAYS).filter(k=>!replacements[k])) : fourth ? new Set(['hydrant','public-wc','terrace-set']) : new Set([...Object.keys(NAMEPLATES), 'drinking-fountain', 'tree-grate', 'tree-planter']);
const source = second || third || fourth || fifth || sixth || seventh || eighth || ninth ? '' : execFileSync('git', ['show', 'd885414:client/props/furniture.js'], { encoding: 'utf8' });
const before = tenth ? {'rail-barrier':RAIL_MODELS['rail-cross']} : ninth ? {} : eighth ? {...r7,'lamp-mast':r7['lamp-modern']} : seventh ? {} : sixth ? {...FURNITURE,...r5} : fifth ? {...FURNITURE} : fourth ? {...FURNITURE,...previous} : third ? {...FURNITURE, 'bench-garden':FURNITURE.bench, 'lisbon-post':FURNITURE.bollard}
  : second ? original : (await import('data:text/javascript,' + encodeURIComponent(source))).FURNITURE;
if (fourth || fifth || sixth) for (const [name,key] of Object.entries(replacements)) before[name]=before[key];
if (third || fourth || fifth || sixth) for (const key of additions) delete before[key];
const candidate = second || third || fourth || fifth || sixth || seventh || eighth || ninth ? FURNITURE : { ...FURNITURE, ...original };
const initial = ['lamp-ornate', 'lamp-modern', 'lamp-wall', 'bench', 'bus-shelter',
  'tram-stop', 'traffic-signals', 'bollard', 'post-box', 'waste-basket'];
const roundTwo = [...STREET_MODELS, 'lamp-ornate', 'lamp-porto', 'viewpoint']
  .filter(key => !additions.has(key) && !replacements[key]);
const names = tenth ? [...Object.keys(COASTAL_MODELS),'rail-barrier','rail-warning','rail-cross'] : ninth ? [...Object.keys(RAIL_MODELS),'public-clock','lamp-modern'] : eighth ? [...Object.keys(before),...additions] : seventh ? [...Object.keys(EQUIPMENT),'market-stall'] : sixth ? [...Object.keys(r5), ...additions, 'lisbon-kiosk', 'parking-meter', 'ecoponto',
  'waste-basket','lisbon-post','bollard-stone'] : fifth ? [...Object.keys(replacements), ...additions] : fourth ? [...Object.keys(previous), ...Object.keys(replacements), ...additions] : third ? [...Object.keys(replacements), ...additions] : second ? roundTwo : initial;
const replayNames = new Set([...names, ...initial, ...(third || fourth || fifth || sixth ? roundTwo : []), ...(fifth ? ['kiosk','lamp-colonnade'] : []), ...(fourth || fifth ? ["bench-garden","lisbon-post","tree-grate","tree-planter","drinking-fountain"] : [])]);
if (second) for (const key of initial) original[key] ??= FURNITURE[key];
function model(catalog, name, far) {
  const mesh = new Mesh();
  if (catalog[name]) catalog[name](mesh, far);
  else if (catalog !== original && !additions.has(name)) throw Error('Missing ' + name);
  return mesh;
}

// Central crop of a 2560 x 1440 perspective image. Reciprocal depth,
// back-face culling, flat directional light and approximate gamma 2.2.
function render(mesh, distance, offsetX, offsetY, {angle=.42,lookY=1.65,scale=1}={}) {
  const size = distance === 10 ? (lookY===6.2 ? 1792 : 1024) : (lookY===6.2 ? 384 : 256);
  const pixels = new Uint32Array(size ** 2), depth = new Float64Array(size ** 2);
  const focal = scale*720 / Math.tan(33.5 * Math.PI / 180);
  const c = Math.cos(angle), s = Math.sin(angle);
  function vertex(i) {
    const [x,y,z] = mesh.positions.slice(i,i+3);
    const w = 1 / (distance + c*z - s*x);
    return [size/2 + offsetX + focal*(c*x+s*z)*w, size/2 + offsetY - focal*(y-lookY)*w, w];
  }
  for (let i = 0; i < mesh.positions.length; i += 9) {
    const [x,y,z] = vertex(i), [a,b,d] = vertex(i+3), [e,f,g] = vertex(i+6);
    const area = (a-x)*(f-y)-(b-y)*(e-x);
    if (area <= 0) continue;
    const [nx,ny,nz] = mesh.normals.slice(i,i+3);
    const light = .4+.6*Math.max(0,.36*nx+.8*ny-.48*nz);
    const color = mesh.colors.slice(i,i+3).reduce((v,k) => (v << 8) | Math.round(255*(k*light)**(1/2.2)), 1);
    for (let j = Math.max(0, Math.floor(Math.min(y,b,f))); j < Math.min(size, Math.max(y,b,f)); j++) {
      for (let k = Math.max(0, Math.floor(Math.min(x,a,e))); k < Math.min(size, Math.max(x,a,e)); k++) {
        const u = ((k+.5-x)*(f-y)-(j+.5-y)*(e-x))/area;
        const v = ((j+.5-y)*(a-x)-(k+.5-x)*(b-y))/area;
        if (u < 0 || v < 0 || u+v > 1) continue;
        const inv = z+(d-z)*u+(g-z)*v, index = j*size+k;
        if (inv > depth[index]) {
          pixels[index] = color;
          depth[index] = inv;
        }
      }
    }
  }
  return pixels;
}

for (const name of names) {
  const values = [10,50,200].map(distance => {
    let union = 0, changed = 0;
    // Four view offsets prevent narrow posts from falling between pixel centres.
    for (const x of [-.25,.25]) for (const y of [-.25,.25]) {
      // For gap filling, compare an added instance with the empty pavement.
      const infill = (ninth && !before[name]) || seventh || sixth && ['waste-basket','lisbon-post','bollard-stone','ecoponto'].includes(name);
      const [a,b] = [before,candidate].map(dict =>
        render(dict===before && infill ? new Mesh() : model(dict,name,distance > 80),distance,x,y,
          eighth || ninth ? {lookY:name==='lamp-mast'?6.2:name==='lamp-modern'?2.9:1.65} : {}));
      for (let i = 0; i < a.length; i++) {
        if (a[i] || b[i]) union++;
        if (a[i] !== b[i]) changed++;
      }
    }
    return changed + '/' + union;
  });
  console.log(name, ...values);
}

const read = tileReader('data/tiles-v10');
if(ninth||eighth)process.exit(0);
if(seventh) {
  // Compare identical centres with and without the two flanking stalls.
  // Also record both removals with the original geometry as the baseline.
  for(const name of ['market-row','removed-stall','removed-rack']) {
    const values=[10,50,200].map(distance=>{
      const key=name==='removed-rack'?'bike-rack':'market-stall';
      const a=model(FURNITURE,key,distance>80), b=new Mesh();
      if(name==='market-row')for(const dx of [0,-3.36,3.36]) {
        b.positions.push(...a.positions.map((p,i)=>i%3===0?p+dx:p));
        b.normals.push(...a.normals);
        b.colors.push(...a.colors);
      }
      let union=0,changed=0;
      for(const x of [-.25,.25])for(const y of [-.25,.25]) {
        const [old,next]=[a,b].map(m=>render(m,distance,x,y,{angle:0}));
        for(let i=0;i<old.length;i++) {
          if(old[i] || next[i])union++;
          if(old[i]!==next[i])changed++;
        }
      }
      return changed+'/'+union;
    });
    console.log(name,...values);
  }
  process.exit(0);
}
const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w355' + (sixth ? '-r6' : fifth ? '-r5' : fourth ? '-r4' : third ? '-r3' : second ? '-r2' : '') + '.json'));

// Recreate the previous site set from matching mapped coordinates. R3
// replaces garden benches and Lisbon posts one for one, so merge their
// original batches before applying the previous High range.
function earlier(tile, instances) {
  const groups = new Map(), colored = new Set();
  for (const {model, matrices, colors} of instances) {
    if (additions.has(model)) continue;
    const key = replacements[model] ?? model;
    if (!replayNames.has(key)) continue;
    if ((fourth || fifth) && colors && key !== 'bench') colored.add(key);
    const ids = fourth || fifth ? null : key === 'parking-meter' ? extraMeters : key === 'bike-rack' ? extraRacks : null;
    for (let i=0; i<matrices.length; i+=16) {
      if (ids && tile.points.some(p => ids.has(p.id) &&
          Math.hypot(p.x-matrices[i+12],p.y+matrices[i+14]) < .001)) continue;
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(...matrices.subarray(i,i+16));
    }
  }
  return Array.from(groups, ([model, values]) => ({model,colors:colored.has(model),matrices:Float32Array.from(values)}));
}
function prepare(camera) {
  const { lat, lon, name, yaw, pitch, eye } = camera;
  const zone = zoneForLonLat(lon,lat), [e,n] = project(zone,lon,lat);
  const [tx,ty] = tileOf(0,e,n);
  const center = read(zone,tx,ty);
  const h = camera.h ?? terrainSampler(center)(e-center.originX,n-center.originY)+eye;
  const batches = [], prior = [];
  for (let x=tx-2; x<=tx+2; x++) for (let y=ty-2; y<=ty+2; y++) {
    const tile = read(zone,x,y);
    if (!tile) continue;
    const distance = distanceToTileBounds(e,n,tile);
    if (distance > 1200) continue;
    const { far } = propDetail('high',distance);
    const current = buildProps(tile,{quality:'high'}).instances;
    const previous = earlier(tile,current);
    if (third || fourth || fifth || sixth) for (const {model:name,matrices,colors} of previous) {
      if (!showStaticProp('high',staticPropKind(name,colors),distance)) continue;
      for (let i=0; i<matrices.length; i+=16) {
        matrices[i+12] += tile.originX-e;
        matrices[i+13] -= h;
        matrices[i+14] += n-tile.originY;
      }
      prior.push({name,far,matrices});
    }
    for (const {model:key,matrices,colors} of (third || fourth || fifth || sixth ? current : previous)) {
      const name = !second && !third && !fourth && !fifth && key === 'lamp-porto' ? 'lamp-ornate' :
        !second && !third && !fourth && !fifth && key === 'bollard-stone' ? 'bollard' : key;
      if (!replayNames.has(name)) continue;
      const oldName = name === 'bollard-stone' ? 'bollard' : name;
      const visibleBefore = before[name] && showStaticProp('high',staticPropKind(oldName,false),distance);
      if (!showStaticProp('high',staticPropKind(name,Boolean(colors)),distance)) continue;
      for (let i=0; i<matrices.length; i+=16) {
        matrices[i+12] += tile.originX-e;
        matrices[i+13] -= h;
        matrices[i+14] += n-tile.originY;
      }
      batches.push({name,far,matrices,visibleBefore});
    }
  }
  const passes = [third || fourth || fifth || sixth ? prior : batches.filter(b => b.visibleBefore), batches];
  const counts = [before,candidate].map((dict,i) => passes[i].reduce((n,b) =>
    n + model(dict,b.name,b.far).positions.length/9*b.matrices.length/16,0));
  const instances = batches.reduce((n,b) => n+b.matrices.length/16,0);
  console.log(name, passes[0].length, batches.length, instances, ...counts);
  return {name,yaw,pitch,passes,cost:counts[1]};
}

if (sixth && process.argv.includes('--angle')) throw Error('Round 6 is a pixel-only comparison');
if (process.argv.includes('--angle')) {
  const {name,yaw,pitch,passes} = cameras.map(prepare).sort((a,b) => b.cost-a.cost)[0];
  const folder = mkdtempSync('test/props/street-timing-');
  const files = [];
  function save(file,content) {
    files.push(join(folder,file));
    writeFileSync(files.at(-1),content);
  }
  try {
    const data = [Float32Array.of(Math.sin(yaw),Math.cos(yaw),Math.sin(pitch),Math.cos(pitch))];
    for (const [i,dict] of [before,candidate].entries()) {
      const batches = passes[i];
      data.push(Int32Array.of(batches.length));
      for (const {name,far,matrices} of batches) {
        const {positions} = model(dict,name,far);
        data.push(Int32Array.of(positions.length/3,matrices.length/16), Float32Array.from(positions), matrices);
      }
    }
    save(name+'.bin',Buffer.concat(data.map(item => Buffer.from(item.buffer))));
    if (process.argv.includes('--extended')) save('extended', '');
    if (process.argv.includes('--long-run')) save('long-run', '');
    // Reuse the native instanced geometry benchmark and its shader contract.
    save('furniture.vert.glsl', `#version 300 es
      precision highp float;
      layout(location=0) in vec3 position;
      layout(location=1) in mat4 instanceMatrix;
      uniform vec4 aim;
      out vec3 world;
      void main() {
        world = (instanceMatrix * vec4(position,1.0)).xyz;
        float forward = -dot(world.xz, aim.xy);
        float depth = forward * aim.w + world.y * aim.z;
        gl_Position = vec4(vec2(dot(world.xz, aim.yx * vec2(1,-1)), world.y * aim.w - forward * aim.z)
          / tan(radians(33.5)) * vec2(0.5625, 1.0), depth - 0.2, depth);
      }`);
    save('furniture.frag.glsl', `#version 300 es
      precision highp float;
      in vec3 world;
      out vec4 result;
      void main() {
        vec3 normal = normalize(cross(dFdx(world), dFdy(world)));
        result = vec4(vec3(0.3,0.4,0.32) * (0.6 + 0.4 * normal.y),1.0);
      }`);
    const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
      'client/render/AngleOcclusion.cs', 'client/props/CrownAngle.cs',
      'test/props/CrownFoliageAngle.cs', 'test/props/FurnitureTiming.cs'];
    const quote = path => "'" + resolve(path).replaceAll("'", "''") + "'";
    const dll = 'C:/Program Files/Mozilla Firefox';
    const rounds = process.argv.includes('--repeat') ? 3 : 1;
    const command = '$ErrorActionPreference="Stop"\nAdd-Type -Path @(' + sources.map(quote).join(',') +
      ')\n1..' + rounds + ' | ForEach-Object { [SkyAngleSmoke]::TimeFurniture(' + quote(dll) + ',' + quote(folder) + ') }';
    execFileSync('powershell.exe',['-NoProfile','-Command',command],{stdio:'inherit',windowsHide:true});
  } finally {
    for (const file of files) unlinkSync(file);
    rmdirSync(folder);
  }
}

// Close inspection sheet. Screen right is local -X for the -Z viewer.
// Turn the camera around for the second column of the first two rows.
if (fourth && process.argv.includes('--sheet')) {
  const {encodePng} = await import('../../tools/qa/png.mjs');
  const width=1200, height=1340, rgba=Buffer.alloc(width*height*4);
  function panel(name,left,top,w,h,lookY,scale,angle=.32) {
    const mesh=model(candidate,name,false);
    const crop=render(mesh,10,0,0,{lookY,angle,scale});
    for(let j=0;j<h;j++) for(let i=0;i<w;i++){
      const index=((j+top)*width+i+left)*4;
      const pixel=crop[(512+j-h/2)*1024+511-i+w/2] || (i&&j?0xbcc4c6:0x273440);
      rgba[index]=pixel>>16&255;
      rgba[index+1]=pixel>>8&255;
      rgba[index+2]=pixel&255;
      rgba[index+3]=255;
    }
  }
  for(const [j,key] of ['plate-pio','plate-aliados'].entries()) for(const side of [0,1])
    panel(key,side*600,j*160,600,160,2.36,3.2,side*Math.PI);
  panel('wall-augusta',0,320,600,160,.22,3,0);
  panel('plate-keil',600,320,600,160,2.396,3,0);
  for(const [j,key] of ['bus-shelter','bus-stcp','bus-regional'].entries())
    panel(key,j*400,480,400,300,1.3,.91);
  for(const [i,[key,y,s]] of [['lamp-colonnade',2,1.13],['bench-aliados',.27,1.17],
      ['bus-pole',1.33,1.63],['post-box',.76,2.37],['hydrant',.45,3.4]].entries())
    panel(key,i*240,780,240,560,y,s);
  panel('public-wc',240,780,240,212,1.21,.68);
  panel('terrace-set',240,1110,240,230,1.34,.72);
  writeFileSync('test/props/evidence/w355-round4.png',encodePng({width,height,rgba}));
}
