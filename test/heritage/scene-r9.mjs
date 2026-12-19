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
import shots from '../../tools/qa/cameras/polish-w356-r9.json' with {type:'json'};

// Reference images contain the submitted round 8 kit. Re-running the current pass
// reads the original left half, so successive repairs never change the baseline.
const reference = process.argv.includes('--reference');
const selection = process.argv.slice(2).filter(s=>s!=='--reference');
const ids = {
  lordelo:332660530,'lordelo-street':332660530,'lordelo-chapel':461288407,pacos:135264429,
  lousada:108102283,regua:257772661,guarda:121856156,lisboa:102019495,prado:163720614,
  braganca:218837768,piodao:491420575,oeste:1108299230,monsaraz:135069838,
  alentejo:-13056758,lagos:71621202,algarve:92690498,machico:557467944,
  'ribeira-grande':543339526,serpa:583774977,silves:717282325,'serpa-sebastiao':672531444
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
  const pose=file.endsWith('-pose.png');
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
  if(pose && visible<1800) throw Error('Check sightline '+file+' '+visible);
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

const dir='test/heritage/r9';
mkdirSync(dir,{recursive:true});
for (const shot of shots) {
  const key=shot.name.slice('w356-r9-'.length);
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
      for(const [g,result] of [[old,tile.buildings.some(b=>b.id===ids[key]) ?
        build({...tile,buildings:tile.buildings.filter(b=>b.id!==ids[key])},opts) : after],[current,after]])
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
  const survey = ['lordelo','pacos','alentejo','prado','piodao','ribeira-grande'].includes(key) ? [100,300] : [];
  for(const d of [10,50,200,...survey,'pose']){
    const distance=d==='pose'?Math.hypot(e-x,n-y,shot.h-h):d;
    const view=[0,0,0,shot.yaw,d==='pose'?-shot.pitch:d===10?.05:d===50?.29:.48];
    const layer=frame();
    raster(view,distance,background,true,layer);
    const a=raster(view,distance,old,false,{pixels:layer.pixels.slice(),depth:layer.depth.slice()});
    const b=raster(view,distance,current,false,layer);
    counts[d]=pair(a,b,dir+'/'+key+'-'+d+'.png');
  }
  console.log(key,counts);
}
