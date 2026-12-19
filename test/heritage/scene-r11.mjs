// Run from the repository root. Optional arguments select camera suffixes.
import {existsSync, readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {project, zoneForLonLat} from '../../shared/geo.js';
import {PT} from '../../shared/enums.js';
import {buildTerrain, buildRoads, buildAreas} from '../../client/ground/build.js';
import {sceneContent} from '../ground/w354-r5-scene.mjs';
import {raster} from '../infrastructure/raster.mjs';
import {blank, context, frame} from '../infrastructure/scene-r6.mjs';
import {build, MATERIAL} from '../../client/heritage/build.js';
import {encodePng, decodePng} from '../../tools/qa/png.mjs';
import shots from '../../tools/qa/cameras/polish-w356-r11.json' with {type:'json'};

import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';
import {LANDMARKS,createLandmark,disposeLandmark} from '../../client/landmarks/ilhas/index.js';

// Existing replacement on Terceira, for the no-double-front control only.
function control(out,x,y,h) {
  const entry=LANDMARKS.find(l=>l.id==='imperio-do-espirito-santo-terceira-1086460225');
  const root=createLandmark(entry.id,{THREE,settings:{quality:'high'}},0);
  root.rotation.y=-entry.rotationDeg*Math.PI/180;
  root.updateMatrixWorld(true);
  const [originX,originY]=project(entry.zone,entry.lon,entry.lat);
  root.traverse(m=>{
    if(!m.geometry)return;
    const a=m.geometry.attributes, p=a.position.array, n=a.normal?.array;
    const positions=[],normals=[],colors=[];
    const mat=m.matrixWorld.elements, color=m.material.color.value;
    for(let i=0;i<p.length;i+=3)for(let k=0;k<3;k++){
      const mul=v=>mat[k]*v[i]+mat[k+4]*v[i+1]+mat[k+8]*v[i+2];
      positions.push(mul(p)+mat[k+12]+(k===1?entry.groundM:0));
      if(n)normals.push(mul(n));
      colors.push(((color>>((2-k)*8)&255)/255)**2.2);
    }
    context(out,{originX,originY},{positions,normals,colors,indices:m.geometry.index?.array},x,y,h);
  });
  disposeLandmark(root);
}

// Reference images contain the submitted round 10 kit. Re-running the current pass
// reads the original left half, so successive repairs never change the baseline.
const reference = process.argv.includes('--reference');
const selection = process.argv.slice(2).filter(s=>s!=='--reference');
const ids = {
  'terceira-control': 1086460225,
  'flores-node': 5042679776,
  'faial-nobres': 301461402,
  'sao-miguel-hortas': 990604850,
  'sao-miguel-mae': 1209175811,
  'graciosa-vitoria': 1507938909,
  'flores-fajazinha': 173755306,
  'pico-imperio': 740816938,

  'terceira-saude': 859307115,
  'faial-guia': 302411806,
  'sao-miguel-andre': 488935559,
  'madeira-machico': 557467944,
  'madeira-amparo': 436876245,
  'monsaraz-cristovao': 1149187931,
  'estremoz-inocentes': 645820986,
  'serpa-pedro': 583774977,
};
// Match the rotor shader at t=0 for positions and normals.
function rotate(mesh) {
  const pivot=mesh.attrs.aHeritagePivot.array, axis=mesh.attrs.aHeritageAxis.array;
  for (const a of [mesh.positions,mesh.normals]) for (let k=0;k<a.length;k+=3) {
    const i=k/3, x=axis[i*2], z=axis[i*2+1], c=Math.cos(pivot[4*i+3]), s=Math.sin(pivot[4*i+3]);
    const [u,v,w]=[0,1,2].map(j=>a[k+j]-(a===mesh.positions?pivot[4*i+j]:0));
    const dot=(x*u+z*w)*(1-c);
    a[k]+=u*(c-1)-z*v*s+x*dot;
    a[k+1]+=v*(c-1)+(z*u-x*w)*s;
    a[k+2]+=w*(c-1)+x*v*s+z*dot;
  }
}
function pair(off,b,file) {
  // Named poses compare against removal of just the selected OSM building's kit.
  const pose=file.endsWith('-pose.png') || file.includes('terceira-control') ||
    file.includes('flores-node') || file.includes('terceira-saude');
  const prior=!pose && existsSync(file)?decodePng(readFileSync(file)).rgba:null;
  if(reference && prior) throw Error('Existing reference: '+file);
  const a=pose?off:b.slice();
  let visible=0;
  for(let i=0;i<a.length;i++){
    const k=4*(i%640+1280*Math.floor(i/640));
    if(prior) a[i]=0x1000000+prior[k]*65536+prior[k+1]*256+prior[k+2];
    if(off[i]!==b[i] && Math.abs(i%640-320)<130 && Math.abs(Math.floor(i/640)-180)<130) visible++;
  }
  if(!pose && !prior && !reference) throw Error('Missing reference: '+file);
  if(file.endsWith('-pose.png') && !reference && visible<1200) throw Error('Check sightline '+file+' '+visible);
  const rgba=Buffer.alloc(1280*360*4);
  let changed=0, centre=0;
  for (let i=0;i<a.length;i++) {
    const x=i%640,y=Math.floor(i/640);
    if (a[i]!==b[i]) {
      changed++;
      if (Math.abs(x-320)<65 && Math.abs(y-180)<65) centre++;
    }
    for (let j=0;j<2;j++) {
      const col=j?b[i]:a[i], k=(x+640*j+1280*y)*4;
      rgba[k]=col>>16; rgba[k+1]=col>>8; rgba[k+2]=col; rgba[k+3]=255;
    }
  }
  writeFileSync(file,encodePng({width:1280,height:360,rgba}));
  return changed+'/'+centre+'/'+visible;
}

const dir='test/heritage/r11';
mkdirSync(dir,{recursive:true});
for (const shot of shots) {
  const key=shot.name.slice('w356-r11-'.length);
  if (selection.length && !selection.includes(key)) continue;
  const {lon,lat,h}=shot.target, zone=zoneForLonLat(lon,lat), [x,y]=project(zone,lon,lat);
  const [e,n]=project(zone,shot.lon,shot.lat);
  const background=blank(), old=blank(), current=blank(), stats={missing:new Set()};
  const opts={quality:'high',level:0};
  for(let i=Math.floor((x-360)/512);i<=Math.floor((x+360)/512);i++)
    for(let j=Math.floor((y-360)/512);j<=Math.floor((y+360)/512);j++){
      const path='data/tiles-v10/'+zone+'/0/'+i+'/'+j+'.bin.gz';
      if(!existsSync(path))continue;
      const tile=decodeTile(gunzipSync(readFileSync(path)));
      if(!tile.terrain)continue;
      const after=build(tile,opts);
      const rotated=new Set();
      const field=key==='flores-node'?'points':'buildings';
      const without=tile[field].some(b=>b.id===ids[key]) ?
        build({...tile,[field]:tile[field].filter(b=>b.id!==ids[key])},opts) : after;
      for(const [g,result] of [[old,without],[current,after]])
        for(const m of result.meshes??[]){
          if(m.key===MATERIAL.rotor && !rotated.has(m)){
            rotate(m);
            rotated.add(m);
          }
          context(g,tile,m,x,y,h);
        }
      if(after.data?.replacesWindmillProps)tile.points=tile.points.filter(p=>p.kind!==PT.WINDMILL);
      for(const group of [buildTerrain(tile,opts).meshes,buildRoads(tile,opts),buildAreas(tile,opts),sceneContent(tile,opts,x,y,stats)])
        for(const m of group)context(background,tile,m,x,y,h);
    }
  const counts={};
  if(key==='terceira-control')control(current,x,y,h);
  for(const d of [10,50,200,'pose']){
    const distance=d==='pose'?Math.hypot(e-x,n-y,shot.h-h):d;
    // Retain original angles for saved fixed-distance pairs when reframing the named poses.
    const fixedYaw={'flores-fajazinha':Math.atan2(.46,.89),
      'sao-miguel-hortas':Math.atan2(.87,-.50)-.28};
    const yaw=d==='pose'?shot.yaw:fixedYaw[key]??shot.yaw;
    const view=[0,0,0,yaw,d==='pose'?-shot.pitch:key==='flores-node'?.73:d===10?.05:d===50?.29:.48];
    const layer=frame();
    raster(view,distance,background,true,layer);
    const a=raster(view,distance,old,false,{pixels:layer.pixels.slice(),depth:layer.depth.slice()});
    const b=raster(view,distance,current,false,layer);
    counts[d]=pair(a,b,dir+'/'+key+'-'+d+'.png');
  }
  console.log(key,counts);
}
