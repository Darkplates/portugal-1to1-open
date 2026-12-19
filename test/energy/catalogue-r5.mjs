// Sample a single unobstructed transformer bay pair per mapped enclosure.
// Restrict the full pad to one v10 tile to keep obstacle queries complete.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {sampleTerrain} from '../../client/engine/collision.js';
import grid from '../../client/energy/grid.json' with {type:'json'};

const shapes=JSON.parse(readFileSync('test/energy/survey-r5.json'));
const yards={},used=[];
const round=x=>Math.round(x*100)/100;
function inside(poly,x,y){
  let hit=false;
  for(let i=1;i<poly.length;i++){
    const [a,b]=poly[i-1],[u,v]=poly[i];
    if((b>y)!==(v>y)&&x<a+(u-a)*(y-b)/(v-b))hit=!hit;
  }
  return hit;
}
// A segment hits the padded rectangle iff both axis projections overlap
// and the rectangle straddles the segment's supporting line.
function cuts(poly,x,y,w,d){
  for(let i=1;i<poly.length;i++){
    const [a,b]=poly[i-1],[u,v]=poly[i];
    if(Math.min(a,u)>x+w||Math.max(a,u)<x-w||Math.min(b,v)>y+d||Math.max(b,v)<y-d)continue;
    if(Math.abs((x-a)*(v-b)-(y-b)*(u-a))<=w*Math.abs(v-b)+d*Math.abs(u-a))return true;
  }
  return false;
}
for(const [id,pts] of shapes){
  if(pts.some(p=>!p))continue;
  const [zone,e,n]=pts[0];
  let angle=0,longest=0;
  for(let i=1;i<pts.length;i++){
    const dx=pts[i][1]-pts[i-1][1],dy=pts[i][2]-pts[i-1][2],d=Math.hypot(dx,dy);
    if(d>longest){angle=Math.atan2(dy,dx);longest=d;}
  }
  const c=Math.cos(angle),s=Math.sin(angle);
  const local=(u,v)=>[c*(u-e)+s*(v-n),c*(v-n)-s*(u-e)];
  const poly=pts.map(([,u,v])=>local(u,v));
  const mid=i=>(Math.min(...poly.map(p=>p[i]))+Math.max(...poly.map(p=>p[i])))/2;
  const mx=mid(0),my=mid(1);
  let best;
  const cache=new Map();
  for(let i=-5;i<=5;i++)for(let j=-5;j<=5;j++){
    const x=mx+i*9,y=my+j*8;
    if(!inside(poly,x,y)||cuts(poly,x,y,17,12))continue;
    const u=round(e+c*x-s*y),v=round(n+s*x+c*y);
    const tx=Math.floor(u/512),ty=Math.floor(v/512),key=zone+'/'+tx+'/'+ty;
    const a=u-tx*512,b=v-ty*512;
    if(Math.min(a,b,512-a,512-b)<24)continue;
    if(!cache.has(key)){
      const path='data/tiles-v10/'+zone+'/0/'+tx+'/'+ty+'.bin.gz';
      if(!existsSync(path))continue;
      const tile=decodeTile(gunzipSync(readFileSync(path)));
      const pathOf=p=>Array.from({length:p.length/2},(_,k)=>local(tile.originX+p[k*2],tile.originY+p[k*2+1]));
      const obstacles=[];
      for(const {ring} of tile.buildings??[]){
        const path=pathOf(ring);
        obstacles.push([path.concat([path[0]]),1,true]);
      }
      for(const r of tile.roads??[])obstacles.push([pathOf(r.pts),1+(r.width||3)/2,false]);
      cache.set(key,{tile,obstacles});
    }
    const {tile,obstacles}=cache.get(key);
    if(!tile.terrain||obstacles.some(([p,m,closed])=>cuts(p,x,y,16+m,11+m)||closed&&inside(p,x,y)))continue;
    if(used.some(([z,E,N])=>zone===z&&Math.hypot(E-u,N-v)<42))continue;
    if(!zone&&grid.some(([E,N])=>Math.abs(E-u)<25&&Math.abs(N-v)<25))continue;
    let low=Infinity,high=-Infinity;
    for(let k=-8;k<=8;k++)for(let l=-6;l<=6;l++){
      const h=sampleTerrain(tile.terrain,512,a+c*2*k-s*1.84*l,b+s*2*k+c*1.84*l);
      low=Math.min(low,h);high=Math.max(high,h);
    }
    const score=high-low+.03*(Math.abs(i)+Math.abs(j));
    if(high-low<=1.2&&(!best||score<best.score))
      best={key,score,row:[u,v,round(high+.15),+angle.toFixed(6),id]};
  }
  if(best){
    (yards[best.key]??=[]).push(best.row);
    used.push([zone,...best.row.slice(0,2)]);
  }
}
if(!used.length)throw Error('Missing sites');
console.log(used.length);
writeFileSync('client/energy/substations.js','// OpenStreetMap contributors (ODbL). See test/energy/catalogue-r5.mjs.\nexport default '+JSON.stringify(yards)+';\n');
