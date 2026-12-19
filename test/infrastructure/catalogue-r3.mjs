import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {sampleTerrain} from '../../client/engine/collision.js';
import {sites} from '../../client/infrastructure/sites.js';

const {shapes,lights}=JSON.parse(readFileSync('test/infrastructure/r3-source.json'));
const round=x=>Math.round(x*100)/100;
const cache=new Map();
function tile(z,e,n){
  const path='data/tiles-v10/'+z+'/0/'+Math.floor(e/512)+'/'+Math.floor(n/512)+'.bin.gz';
  if(!cache.has(path)){
    if(cache.size>64)cache.delete(cache.keys().next().value);
    cache.set(path,existsSync(path)?decodeTile(gunzipSync(readFileSync(path))):null);
  }
  return cache.get(path);
}
const towers=new Map(),edges=new Set(),rows=[];
function tower(id,[,x,y],angle){
  if(!towers.has(id)){
    towers.set(id,rows.length);
    rows.push([x,y,Math.round(angle*10000)/10000,[]]);
  }
  return towers.get(id);
}
for(const s of shapes.filter(s=>s.kind==='line')){
  let prev;
  for(let i=0;i<s.pts.length;i++){
    const p=s.pts[i];
    if(!p||p[0]!==0){prev=null;continue;}
    if(!p[3])continue;
    if(prev){
      const {id,q}=prev;
      const dx=p[1]-q[1],dy=p[2]-q[2],d=Math.hypot(dx,dy);
      if(d>=60 && d<=680){
        const a=Math.atan2(-dx,dy);
        const u=tower(id,q,a),v=tower(s.refs[i],p,a);
        const key=Math.min(u,v)+'/'+Math.max(u,v);
        if(!edges.has(key)){rows[u][3].push(v);edges.add(key);}
      }
    }
    prev={id:s.refs[i],q:p};
  }
}
console.log('towers',rows.length,'spans',edges.size);

const equipment=[];
for(const s of shapes){
  if(s.kind!=='tank'||s.pts.length<10||s.pts.some(p=>!p||p[0]!==0))continue;
  const xs=s.pts.map(p=>p[1]),ys=s.pts.map(p=>p[2]);
  const x=(Math.min(...xs)+Math.max(...xs))/2,y=(Math.min(...ys)+Math.max(...ys))/2;
  if(Math.min(Math.hypot(x+64000,y+190000),Math.hypot(x+46500,y-170000))>8000)continue;
  const radii=s.pts.map(p=>Math.hypot(p[1]-x,p[2]-y)), r=Math.max(...radii);
  if(r<9||r>62||Math.min(...radii)<.91*r)continue;
  const t=tile(0,x,y);
  if(!t)continue;
  const b=t.buildings.find(o=>o.id===s.id);
  if((s.t.building&&!b)||b?.landmark)continue;
  const ground=sampleTerrain(t.terrain,512,x-t.originX,y-t.originY);
  const bottom=(b?.baseZ??ground)-1.5;
  const top=Math.max(ground+Math.min(17,r*.82),b?b.groundZ+b.height+1.6:0);
  if(top-bottom>30)continue;
  equipment.push(['tank',round(x),round(y),0,round(bottom),0,round((r+.38)/Math.cos(Math.PI/12)),round(top-bottom),0,s.id]);
}
// Constrain adjacent shells, including their 2.2% projecting roof lips.
for(let i=0;i<equipment.length;i++)for(let j=0;j<i;j++){
  const a=equipment[i], b=equipment[j];
  const limit=(Math.hypot(a[1]-b[1],a[2]-b[2])-.08)/1.022;
  const factor=limit/(a[6]+b[6]);
  if(factor<1){
    a[6]=Math.floor(a[6]*factor*100)/100;
    b[6]=Math.floor(b[6]*factor*100)/100;
  }
}
const moles=shapes.filter(s=>s.kind==='mole').flatMap(s=>s.pts.filter(Boolean));
for(const {p:[z,x,y],t,id} of lights){
  const hue=t['seamark:light:colour']??t['seamark:beacon_lateral:colour'];
  if(t.man_made==='lighthouse'||!['green','red'].includes(hue))continue;
  if(!moles.some(([zone,u,v])=>zone===z && Math.hypot(x-u,y-v)<16))continue;
  if(lights.some(l=>l.t.man_made==='lighthouse' && l.p[0]===z && Math.hypot(x-l.p[1],y-l.p[2])<20))continue;
  const a=tile(z,x,y);
  if(!a)continue;
  const h=sampleTerrain(a.terrain,512,x-a.originX,y-a.originY);
  if(h>12||a.buildings.some(b=>b.ring.some((u,i)=>!(i%2)&&Math.hypot(u+a.originX-x,b.ring[i+1]+a.originY-y)<5)))continue;
  if(equipment.some(o=>o[8]===z && Math.hypot(x-o[1],y-o[2])<8))continue;
  equipment.push(['beacon',x,y,0,round(Math.max(0,h)),hue==='green'?1:0,1,1,z,id]);
}

// Match only the simple straight Lisbon jetways. The terminal pivot stays
// fixed, the telescoping end swings to the nearest occupied port-side door.
const planes=sites.find(s=>s.name==='x-lisbon-airport').objects.filter(o=>o[0]==='jet');
const used=new Set();
for(const s of shapes.filter(s=>s.kind==='bridge'&&s.pts.length===2)){
  const [[,x,y],[,u,v]]=s.pts;
  for(const [,e,n,a,h,,gx,gy] of planes){
    if(used.has(e))continue;
    const doorX=e-1.86*Math.cos(a)-11*Math.sin(a);
    const doorY=n-1.86*Math.sin(a)+11*Math.cos(a);
    const dx=x-doorX,dy=y-doorY,d=Math.hypot(dx,dy);
    if(Math.hypot(u-doorX,v-doorY)>18||d<15||d>40||dx*Math.cos(a)+dy*Math.sin(a)>-5)continue;
    const base=round(h-1.86*gx-11*gy);
    equipment.push(['jetway',round(doorX),round(doorY),Math.atan2(dy,dx),base,0,round(d),1,0,s.id]);
    used.add(e);
    break;
  }
}
for(const [kind,items] of Object.entries(Object.groupBy(equipment,o=>o[0])))console.log(kind,items.length,items.slice(0,2));
if(!rows.length || !['jetway','tank','beacon'].every(k=>equipment.some(o=>o[0]===k)))
  throw Error('Incomplete v10 or PBF inputs. Refusing to replace the catalogues.');
writeFileSync('client/energy/grid.json',JSON.stringify(rows)+'\n');
writeFileSync('client/infrastructure/equipment.js','// OpenStreetMap contributors (ODbL). Generated by test/infrastructure/catalogue-r3.mjs.\nexport const equipment = '+JSON.stringify(equipment).replaceAll('],["','],\n["')+';\n');
