// Place equipment against decoded ground and rail elevations, without rebaking.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {sampleTerrain} from '../../client/engine/collision.js';
import {ROAD,RF,LC} from '../../shared/enums.js';
import {prepare,build} from '../../client/infrastructure/build.js';
import {sites} from '../../client/infrastructure/sites.js';

const survey=JSON.parse(readFileSync('test/infrastructure/survey-r6.json'));
const rows={},counts={},cache=new Map(),placed=[];
const round=v=>Math.round(v*100)/100;
function tileAt(zone,x,y){
  const i=Math.floor(x/512),j=Math.floor(y/512),key=zone+'/'+i+'/'+j;
  if(!cache.has(key)){
    const path='data/tiles-v10/'+zone+'/0/'+i+'/'+j+'.bin.gz';
    if(cache.size>48)cache.delete(cache.keys().next().value);
    cache.set(key,existsSync(path)?decodeTile(gunzipSync(readFileSync(path))):null);
  }
  return cache.get(key);
}
function height(tile,x,y){
  return sampleTerrain(tile.terrain,512,x-tile.originX,y-tile.originY);
}
function free(tile,x,y,d){
  x-=tile.originX;y-=tile.originY;
  if(Math.min(x,y,512-x,512-y)<d)return false;
  const land=tile.landcover;
  if(land&&[LC.SEA,LC.WATER].includes(land.cls[Math.floor(y*land.n/512)*land.n+Math.floor(x*land.n/512)]))return false;
  for(const {ring:r} of tile.buildings??[]){
    let left=true,right=true,above=true,below=true;
    for(let i=0;i<r.length;i+=2){
      left&&=r[i]<x-d;right&&=r[i]>x+d;above&&=r[i+1]>y+d;below&&=r[i+1]<y-d;
    }
    if(!(left||right||above||below))return false;
  }
  return true;
}
function nearest(tile,x,y,accept,limit){
  x-=tile.originX;y-=tile.originY;
  let hit;
  for(const r of tile.roads){
    if(!accept(r)||r.flags&(RF.BRIDGE|RF.TUNNEL))continue;
    const p=r.pts;
    for(let j=2;j<p.length;j+=2){
      const u=p[j-2],v=p[j-1],dx=p[j]-u,dy=p[j+1]-v,len=dx*dx+dy*dy;
      if(len<.001)continue;
      const t=Math.max(0,Math.min(1,((x-u)*dx+(y-v)*dy)/len));
      const d=Math.hypot(u+dx*t-x,v+dy*t-y);
      if(d>=limit)continue;
      const k=j/2;
      hit={d,a:Math.atan2(dy,dx),h:r.z[k-1]*(1-t)+r.z[k]*t,r};limit=d;
    }
  }
  return hit;
}
function add(zone,kind,x,y,h,a,spacing){
  if(!Number.isFinite(x+y+h+a))throw Error(kind);
  if(placed.some(([z,k,e,n])=>z===zone&&Math.hypot(x-e,y-n)<(k===kind?spacing:2.8)))return false;
  const key=zone+'/'+Math.floor(x/512)+'/'+Math.floor(y/512);
  (rows[key]??=[]).push([kind,round(x),round(y),round(h),+a.toFixed(5)]);
  placed.push([zone,kind,x,y]);
  counts[kind]=(counts[kind]??0)+1;
  return true;
}
const rail=r=>r.cls===ROAD.RAIL;
const road=r=>r.cls<=ROAD.SERVICE;
const air=r=>r.cls===ROAD.TAXIWAY||r.cls===ROAD.RUNWAY;
const clearGrade=(t,x,y,a,d,h)=>[-d,d].every(u=>Math.abs(height(t,x+u*Math.cos(a),y+u*Math.sin(a))-h)<.33);
const points=survey.filter(r=>r.p&&!r.t.disused&&!r.t.abandoned&&!r.t.building&&!r.t.tunnel)
  .sort((a,b)=>a.id-b.id);
for(const {t,p:[zone,x,y]} of points){
  if(!['buffer_stop','switch'].includes(t.railway))continue;
  const tile=tileAt(zone,x,y);
  if(!tile?.terrain)continue;
  const track=nearest(tile,x,y,rail,.65);
  if(!track)continue;
  if(t.railway==='buffer_stop'){
    const p=track.r.pts;
    if(!free(tile,x,y,2.4)||nearest(tile,x,y,road,3))continue;
    const end=Math.hypot(tile.originX+p.at(-2)-x,tile.originY+p.at(-1)-y)<.65;
    if(!end&&Math.hypot(tile.originX+p[0]-x,tile.originY+p[1]-y)>=.65)continue;
    add(zone,'buffer',x,y,track.h,track.a+(end?Math.PI:0),3);
  }else{
    await prepare(tile);
    const existing=build(tile).data??[];
    for(const s of [-1,1]){
      const e=x-s*5.6*Math.sin(track.a),n=y+s*5.6*Math.cos(track.a);
      if(!free(tile,e,n,2)||nearest(tile,e,n,rail,3.8)||nearest(tile,e,n,road,5))continue;
      const h=height(tile,e,n);
      if(Math.abs(h-track.h)>1.2||!clearGrade(tile,e,n,track.a,1.3,h))continue;
      if(existing.some(([k,u,v])=>k==='platform'&&Math.hypot(e-u,n-v)<13))continue;
      add(zone,'relay',e,n,h,track.a,110);break;
    }
  }
}
// Match covered platform midpoints to the accepted Round 4 canopy axis.
for(const band of ['pt-3','pt-2','pt-1','pt0','pt1','pt2']){
  const data=(await import('../../client/infrastructure/survey/'+band+'.js')).default;
  for(const [key,items] of Object.entries(data)){
    if(!items.some(r=>r[0]==='platform'))continue;
    const [i,j]=key.split('/').map(Number),tile=tileAt(0,i*512,j*512);
    if(!tile?.terrain)continue;
    await prepare(tile);
    for(const [kind,x,y,h,a] of build(tile).data??[]){
      if(kind!=='platform')continue;
      const e=x+3.5*Math.cos(a),n=y+3.5*Math.sin(a);
      if(!free(tile,e,n,2.7)||nearest(tile,e,n,rail,2.7)||nearest(tile,e,n,road,3))continue;
      const base=height(tile,e,n);
      if(Math.abs(base-h)<.28&&clearGrade(tile,e,n,a,2.5,base))add(0,'seating',e,n,base,a,15);
    }
  }
}
for(const {t,p:[zone,x,y]} of points){
  if(t.aeroway!=='windsock'||t.location==='roof')continue;
  const tile=tileAt(zone,x,y);
  if(!tile?.terrain||!free(tile,x,y,5)||nearest(tile,x,y,road,4)||nearest(tile,x,y,air,9))continue;
  if(!sites.some(s=>s.z===zone&&s.objects.some(([k,e,n])=>['jet','wide','prop'].includes(k)&&Math.hypot(e-x,n-y)<3800)))continue;
  add(zone,'sock',x,y,height(tile,x,y),-Math.PI/4,18);
}
// Only tagged edge fixtures. Never turn flush centreline lights into raised obstacles.
const thresholds=points.filter(o=>o.t.aeroway==='threshold');
for(const {t,p:[zone,x,y]} of points){
  if(!['rwe','txe','als'].includes(t.navigationaid)||t.location==='holding_position')continue;
  if(zone===1&&Math.abs(x)<10000)continue; // Madeira's raised runway belongs to Landmarks.
  const tile=tileAt(zone,x,y);
  if(!tile?.terrain||!free(tile,x,y,1))continue;
  const h=height(tile,x,y);
  if(t.navigationaid==='als'){
    const dist=({p:[z,e,n]})=>z===zone?Math.hypot(e-x,n-y):Infinity;
    const near=thresholds.filter(o=>dist(o)<1000).sort((a,b)=>dist(a)-dist(b))[0];
    if(!near||dist(near)<300||!free(tile,x,y,3)||nearest(tile,x,y,r=>air(r)||road(r)||rail(r),12))continue;
    const a=Math.atan2(near.p[2]-y,near.p[1]-x);
    if(clearGrade(tile,x,y,a+Math.PI/2,1.3,h))add(zone,'approach',x,y,h,a,12);
  }else{
    const hit=nearest(tile,x,y,air,42);
    if(!hit||hit.d<.5*hit.r.width-.1||hit.d>.5*hit.r.width+12||Math.abs(h-hit.h)>1.2)continue;
    const taxi=t.navigationaid==='txe'&&t['light:colour']!=='white';
    add(zone,taxi?'taxilight':'runlight',x,y,h,hit.a,6);
  }
}
console.log(counts);
writeFileSync('client/infrastructure/survey/fittings.js','// OpenStreetMap contributors (ODbL). See test/infrastructure/catalogue-r6.mjs.\nexport default '+JSON.stringify(rows)+';\n');
