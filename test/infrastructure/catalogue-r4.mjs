// Offline conversion of OSM tags missing from PTT1 to lazy regional lookups.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {turbine} from '../../client/energy/turbines.js';
import wind from '../../client/energy/wind-turbines.json' with {type:'json'};
const {points,shapes,rail}=JSON.parse(readFileSync('test/infrastructure/survey-r4.json'));
if(!rail.length || !points.length)throw Error('Missing local survey');
const round=x=>Math.round(x*100)/100;
const bands=new Map(), counts={};
function add([zone,x,y],kind,...args){
  const i=Math.floor(x/512),j=Math.floor(y/512), key=i+'/'+j;
  const band=zone===0?'pt'+Math.floor(j/256):'islands'+zone;
  if(!bands.has(band))bands.set(band,{});
  const group=bands.get(band);
  (group[key]??=[]).push([kind,round(x-i*512),round(y-j*512),...args]);
  counts[kind]=(counts[kind]??0)+1;
}
for(const {kind,t,p} of points){
  if(t.building || t.location==='roof' || t.location==='indoor')continue;
  if(kind==='mast'||kind==='waterTower'){
    if(/dish|indoor|dome/.test(t['tower:construction']))continue;
    const height=parseFloat(t.height);
    add(p,kind,Number.isFinite(height)&&height>=10?Math.min(kind==='mast'?90:45,height):kind==='mast'?34:22);
  }
  if(kind==='toll'){
    const via=t['payment:via_verde'];
    add(p,via==='only'||(via==='yes' && t['payment:cash']==='no')?'via':
      t.highway==='toll_gantry'?'gantry':'toll');
  }
  if(kind==='crossing' && /^(yes|full|half|double_half)$/.test(t['crossing:barrier']))add(p,kind);
}
for(const {kind,pts,t} of shapes){
  if(pts.length<2||pts.some(p=>!p))continue;
  if(kind==='platform' && (t.shelter==='yes'||t.covered==='yes')){
    // Choose the midpoint of the long axis, even for densified area ways.
    const [z,x,y]=pts[0];
    const far=pts.reduce((a,b)=>Math.hypot(b[1]-x,b[2]-y)>Math.hypot(a[1]-x,a[2]-y)?b:a);
    if(Math.hypot(far[1]-x,far[2]-y)<28)continue;
    const angle=Math.atan2(far[2]-y,far[1]-x),c=Math.cos(angle),s=Math.sin(angle);
    const along=pts.map(([,e,n])=>e*c+n*s),across=pts.map(([,e,n])=>n*c-e*s);
    const mid=v=>(Math.min(...v)+Math.max(...v))/2;
    add([z,mid(along)*c-mid(across)*s,mid(along)*s+mid(across)*c],kind);
  }
  if(kind==='screen')for(let i=1;i<pts.length;i++){
    const [z,x,y]=pts[i-1],dx=pts[i][1]-x,dy=pts[i][2]-y;
    const n=Math.ceil(Math.hypot(dx,dy)/6);
    for(let k=0;k<n;k++)add([z,x+dx*(k+.5)/n,y+dy*(k+.5)/n],kind,
      round(dx/n),round(dy/n),Math.min(6,parseFloat(t.height)||3));
  }
}
for(const row of wind.turbines){
  const {zone,e,n}=turbine(row);
  add([zone,e,n],'access');
}
const dir='client/infrastructure/survey';
mkdirSync(dir,{recursive:true});
const header='// Derived from OpenStreetMap contributors (ODbL). See infrastructure/NOTES.md.\nexport default ';
for(const [band,data] of bands)writeFileSync(dir+'/'+band+'.js',header+JSON.stringify(data)+';\n');
writeFileSync(dir+'/rail.js',header+JSON.stringify(rail)+';\n');
console.log(counts,[...bands.keys()]);
