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
import shots from '../../tools/qa/cameras/polish-w356-r10.json' with {type:'json'};

// Reference images contain the submitted round 9 kit. Re-running the current pass
// reads the original left half, so successive repairs never change the baseline.
const reference = process.argv.includes('--reference');
const selection = process.argv.slice(2).filter(s=>!s.startsWith('--'));
import {PILLORIES} from '../../client/heritage/source-features.js';
const ids = {
  'gate-evora':150704995,
  'gate-monsaraz':135069846,
  'obidos': 147555808,
  'monsaraz': 322438656,
  'marvao': 494050258,
  'evora': 150704995,
  'elvas': 1157657243,
  'braganca': 23753386,
  'mill-oeste': 7480334809,
  'mill-serpa': 1160743037,
  'mill-lagos': 460708234,
  'mill-graciosa': 3396837145,
  'pillory-monsaraz': 3995964203,
  'pillory-valenca': 2360583747,
  'pillory-braganca': 12591762124,
  'pillory-silves': 3995964421,
  'valenca': 110154942,
  'almeida': 491970379,
  'silves': 55470193,
};
function withoutTarget(tile,key,opts,after) {
  const id=ids[key];
  const kind=key.split('-')[0];
  const field=kind==='pillory'?'points':kind==='mill'?
    (tile.points.some(p=>p.kind===PT.WINDMILL && p.id===id)?'points':'buildings'):'roads';
  // Temporarily mask the one legacy-only row in this standalone CPU test.
  const rows=kind==='pillory'?PILLORIES[[tile.zone,tile.x,tile.y].join('/')]:null;
  const index=rows?.findIndex(row=>row[0]===id)??-1;
  if(index<0&&!tile[field].some(row=>row.id===id))return after;
  const removed=index<0?null:rows.splice(index,1)[0];
  try {return build({...tile,[field]:tile[field].filter(row=>row.id!==id)},opts);}
  finally {if(removed)rows.splice(index,0,removed);}
}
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
  // Named poses compare against removal of just the selected OSM object's kit.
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
  if(pose && visible<250) throw Error('Check sightline '+file+' '+visible);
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

const dir='test/heritage/r10';
mkdirSync(dir,{recursive:true});
for (const shot of shots) {
  const key=shot.name.slice('w356-r10-'.length);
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
      for(const [g,result] of [[old,withoutTarget(tile,key,opts,after)],[current,after]])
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
  const survey = key.startsWith('mill-') ? [100] : key.startsWith('pillory-') ? [30] : [100,400];
  const extra = ['pillory-braganca','pillory-silves'].includes(key) ? [30,50,200] :
    key==='mill-oeste' ? [50] : [];
  const ranges = key.startsWith('gate-') ? ['pose'] :
    process.argv.includes('--extra') ? [] : [10,50,200,...survey,'pose'];
  for(const label of [...ranges,...extra.map(d=>d+'-clear')]){
    const high=String(label).endsWith('-clear'), d=high?parseInt(label):label;
    const distance=d==='pose'?Math.hypot(e-x,n-y,shot.h-h):d;
    const view=[0,0,0,shot.yaw,high?(key==='mill-oeste'?.15:1.04):d==='pose'?-shot.pitch:d===10?.05:d===50?.29:.48];
    const layer=frame();
    raster(view,distance,background,true,layer);
    const a=raster(view,distance,old,false,{pixels:layer.pixels.slice(),depth:layer.depth.slice()});
    const b=raster(view,distance,current,false,layer);
    counts[label]=pair(a,b,dir+'/'+key+'-'+label+'.png');
  }
  console.log(key,counts);
}
