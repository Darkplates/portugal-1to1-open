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
import shots from '../../tools/qa/cameras/polish-w356-r12.json' with {type:'json'};

// The supplied church sheets keep round 11 at left in rows 1–3. With no
// saved sheet, compare removal of just this kit object instead, as in row 4.
const reference = process.argv.includes('--reference');
const selection = process.argv.slice(2).filter(s=>s!=='--reference');
import { WATER, CROSSES } from '../../client/heritage/precinct-sites.js';
const siteIds = {tap:10876494295,roof:1280026375,point:9739730279,cruzeiro:14088623285};
const ids = {
  'lordelo-street':332660530,pacos:135264429,lousada:108102283,regua:257772661,guarda:125203021,braga:131237824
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
function pair(off,b,pose,prior,frames) {
  const a=pose?off:b.slice();
  let visible=0;
  for(let i=0;i<a.length;i++){
    const k=4*(i%640+1280*Math.floor(i/640))+frames.length*1280*360*4;
    if(prior && !pose) a[i]=0x1000000+prior[k]*65536+prior[k+1]*256+prior[k+2];
    if(off[i]!==b[i] && Math.abs(i%640-320)<130 && Math.abs(Math.floor(i/640)-180)<130) visible++;
  }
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
  frames.push(rgba);
  return changed+'/'+centre+'/'+visible;
}

const dir='test/heritage/r12';
mkdirSync(dir,{recursive:true});
for (const shot of shots) {
  const key=shot.name.slice('w356-r12-'.length);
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
      const table=key==='cruzeiro'?CROSSES:WATER;
      const siteKey=zone+'/'+i+'/'+j, sites=table[siteKey];
      let without=after;
      if(sites?.some(row=>row[0]===siteIds[key])){
        table[siteKey]=sites.filter(row=>row[0]!==siteIds[key]);
        try { without=build(tile,opts); } finally { table[siteKey]=sites; }
      } else if(tile.buildings.some(b=>b.id===ids[key]))
        without=build({...tile,buildings:tile.buildings.filter(b=>b.id!==ids[key])},opts);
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
  const file=dir+'/'+key+'.png', frames=[];
  const prior=existsSync(file)?decodePng(readFileSync(file)).rgba:null;
  if (reference && prior) throw Error('Existing reference: '+file);
  for(const d of [10,50,200,'pose']){
    const distance=d==='pose'?Math.hypot(e-x,n-y,shot.h-h):d;
    const view=[0,0,0,shot.yaw,d==='pose'?-shot.pitch:d===10?.05:d===50?.29:.48];
    const layer=frame();
    raster(view,distance,background,true,layer);
    const a=raster(view,distance,old,false,{pixels:layer.pixels.slice(),depth:layer.depth.slice()});
    const b=raster(view,distance,current,false,layer);
    counts[d]=pair(a,b,d==='pose'||!!siteIds[key]||(!prior && !reference),prior,frames);
    if(!reference && d==='pose' && Number(counts[d].split('/')[2])<500) process.exitCode=1;
  }
  writeFileSync(file,encodePng({width:1280,height:1440,rgba:Buffer.concat(frames)}));
  console.log(key,counts);
}
