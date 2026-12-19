// Fit furniture to the current sand, quay and pier surfaces using the local extract.
import {readFileSync,writeFileSync} from 'node:fs';
import {tileReader} from '../../tools/qa/pose/world.mjs';
import {tileOf,project,unproject,zoneForLonLat} from '../../shared/geo.js';
import {AREA,ROAD,RF,LC} from '../../shared/enums.js';
import {makeSites,insidePolygon} from '../../client/decor/sites.js';
import {buildAreas,prepareWaterfront} from '../../client/ground/build.js';
import assert from 'node:assert/strict';

const data=JSON.parse(readFileSync('test/props/r10-source.json'));
const groups=new Map(),table={},read=tileReader('data/tiles-v10');
const walks=new Set(),piers=new Set();
for(const [kind,id,pts] of data){
  if(kind==='walk')walks.add(-id);
  if(kind==='pier'||kind==='quay')piers.add(-id);
  if(!['pier','quay','beach','marine-fuel','marina','flag','shower','rinse','ring'].includes(kind))continue;
  const keys=new Set(),zone=zoneForLonLat(...unproject(0,...pts.slice(0,2)));
  for(let i=0;i<pts.length;i+=2){
    let x=pts[i],y=pts[i+1];
    if(zone)[x,y]=project(zone,...unproject(0,x,y));
    pts[i]=x;pts[i+1]=y;
    keys.add([zone,...tileOf(0,x,y)].join('/'));
  }
  for(const key of keys){
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push({kind,id,pts});
  }
}

function surface(mesh){
  if(!mesh)return ()=>NaN;
  const {indices,positions:p}=mesh;
  return (x,y)=>{
    let h=-Infinity;
    for(let i=0;i<indices.length;i+=3){
      const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
      if(x<Math.min(p[a],p[b],p[c])||x>Math.max(p[a],p[b],p[c]))continue;
      const dx=p[b]-p[a],dy=p[a+2]-p[b+2],ex=p[c]-p[a],ey=p[a+2]-p[c+2],D=dx*ey-dy*ex;
      if(Math.abs(D)<1e-8)continue;
      const u=((x-p[a])*ey-(y+p[a+2])*ex)/D,v=((y+p[a+2])*dx-(x-p[a])*dy)/D;
      if(u>=0&&v>=0&&u+v<=1)h=Math.max(h,p[a+1]*(1-u-v)+u*p[b+1]+v*p[c+1]);
    }
    return h;
  };
}
const round=x=>Math.round(x*100)/100||0;
for(const [key,items] of groups){
  if(!items.some(p=>['pier','quay','beach','marine-fuel'].includes(p.kind)))continue;
  const tile=read(...key.split('/').map(Number));
  if(!tile)continue;
  const beaches=tile.areas.filter(a=>a.cls===AREA.BEACH&&items.some(p=>p.kind==='beach'&&p.id===-a.id));
  const docks=tile.areas.filter(a=>a.cls===AREA.PIER&&piers.has(a.id));
  if(!beaches.length&&!docks.length&&!items.some(p=>p.kind==='marine-fuel'||p.kind==='quay'))continue;
  await prepareWaterfront(tile);
  const meshes=buildAreas(tile),sites=makeSites(tile),rows=[],X=tile.originX,Y=tile.originY;
  const deck=surface(meshes.find(g=>g.key==='gnd.sett')),sand=surface(meshes.find(g=>g.key==='gnd.sand'));
  const dry=(x,y)=>{
    const {cls,n}=tile.landcover;
    return ![LC.WATER,LC.SEA,LC.WETLAND].includes(cls[Math.floor(y*n/512)*n+Math.floor(x*n/512)]);
  };
  function add(name,id,anchor,x,y,yaw,h,space){
    if(!Number.isFinite(h)||!sites.inside(x,y,2.4)||sites.buildingAt(x,y)||
      rows.some(([m,,,u,v])=>Math.hypot(u-x,v-y)<(m===name?space:1.75)))return false;
    rows.push([name,id,anchor,round(x),round(y),+yaw.toFixed(5)||0,round(h)]);
    return true;
  }
  const access=tile.roads.filter(r=>[ROAD.FOOTWAY,ROAD.PATH,ROAD.PEDESTRIAN,ROAD.CYCLEWAY].includes(r.cls)&&!(r.flags&(RF.BRIDGE|RF.TUNNEL|RF.AREA_EDGE)));
  for(const beach of beaches){
    const inside=(x,y)=>insidePolygon(beach.rings,x,y)&&dry(x,y);
    function equipment(name,id,x,y,yaw,space){
      if(!inside(x,y))return;
      const h=sand(x,y);
      if(h<.95||Math.abs(sites.ground(x,y,NaN)-h)>.22)return;
      return add(name,id,beach.id,x,y,yaw,h,space);
    }
    for(const {kind,id,pts} of items){
      const name={flag:'beach-flag',shower:'beach-shower',rinse:'beach-rinse'}[kind];
      if(name)equipment(name,id,pts[0]-X,pts[1]-Y,0,20);
    }
    for(const r of access){
      const p=r.pts;
      for(let i=2;i<p.length;i+=2){
        const dx=p[i]-p[i-2],dy=p[i+1]-p[i-1],len=Math.hypot(dx,dy);
        if(len<5)continue;
        const a=Math.atan2(dy,dx),c=dx/len,s=dy/len;
        const wood=walks.has(r.id);
        for(const d of [2.6,len-2.6,len/2]){
          const x=p[i-2]+c*d,y=p[i-1]+s*d;
          if(!inside(x,y)||!sites.inside(x,y,4))continue;
          const h=r.z[i/2-1]+d/len*(r.z[i/2]-r.z[i/2-1]);
          if(wood&&r.width>=1.45&&h>1&&Math.abs(r.z[i/2]-r.z[i/2-1])/len<.024&&
            [-2,0,2].every(u=>[-.72,.72].every(v=>Math.abs(sand(x+u*c-v*s,y+u*s+v*c)-h)<.105)))
            add('beach-ramp',r.id,beach.id,x,y,a,h,80);
          const served=wood||items.some(q=>['shower','flag','rinse'].includes(q.kind)&&Math.hypot(q.pts[0]-X-x,q.pts[1]-Y-y)<90);
          if(!served)continue;
          for(const [name,u,v,spacing] of [['beach-bin',0,1.28,85],['beach-shower',0,-1.55,145],['beach-rinse',2.45,-1.46,145],['beach-flag',4.4,1.68,180]]){
            if(name==='beach-flag'&&!items.some(q=>q.kind==='flag'&&Math.hypot(q.pts[0]-X-x,q.pts[1]-Y-y)<100))continue;
            const side=v+Math.sign(v)*r.width/2;
            equipment(name,r.id,x+u*c-side*s,y+u*s+side*c,a+(side>0?Math.PI:0),spacing);
          }
        }
      }
    }
  }
  for(const {kind,id,pts} of items){
    if(kind!=='marine-fuel'&&kind!=='ring')continue;
    const x=pts[0]-X,y=pts[1]-Y;
    const pier=docks.find(a=>insidePolygon(a.rings,x,y));
    const h=pier?deck(x,y):dry(x,y)?sites.ground(x,y,NaN):NaN;
    if(h>.35)add(kind==='ring'?'life-ring':'dock-fuel',id,pier?.id??0,x,y,0,h,35);
  }
  // Linear OSM quays do not necessarily have an AREA.PIER. Require a
  // dry backing strip and water on the opposite side of the measured edge.
  for(const {kind,id,pts:p} of items){
    if(kind!=='quay')continue;
    const wet=(x,y)=>!dry(x,y)||tile.areas.some(a=>a.cls===AREA.WATER&&insidePolygon(a.rings,x,y));
    for(let i=2;i<p.length;i+=2){
      const dx=p[i]-p[i-2],dy=p[i+1]-p[i-1],len=Math.hypot(dx,dy);
      if(len<10)continue;
      const a=Math.atan2(dy,dx),c=dx/len,s=dy/len;
      for(let d=5;d<len-2;d+=16)for(const side of [-1,1]){
        const x=p[i-2]-X+c*d-s*side*1.1,y=p[i-1]-Y+s*d+c*side*1.1;
        if(!sites.inside(x,y,7)||wet(x,y)||wet(x-3*s*side,y+3*c*side)||!wet(x+6*s*side,y-6*c*side))continue;
        const h=sites.ground(x,y,NaN);
        if(h<.9||h>7||rows.filter(r=>r[1]===id).length>=14)continue;
        const name=d<10?'life-ring':d%32>16?'dock-bollard':'dock-cleat';
        add(name,id,0,x,y,a+(side<0?Math.PI:0),h,name==='life-ring'?85:11);
      }
    }
  }
  for(const pier of docks){
    const p=pier.rings[0];
    for(let i=2;i<p.length;i+=2){
      const dx=p[i]-p[i-2],dy=p[i+1]-p[i-1],len=Math.hypot(dx,dy);
      if(len<9)continue;
      const a=Math.atan2(dy,dx),c=dx/len,s=dy/len;
      for(let d=4;d<len-2;d+=14)for(const side of [-1,1]){
        const x=p[i-2]+c*d-s*side*.62,y=p[i-1]+s*d+c*side*.62;
        if(!insidePolygon(pier.rings,x,y)||!sites.inside(x,y,2))continue;
        const h=deck(x,y);
        if(h<.42||![-.32,.32].every(u=>Math.abs(deck(x+c*u,y+s*u)-h)<.05))continue;
        const name=h>=.95?'dock-bollard':'dock-cleat';
        if(rows.filter(r=>r[0]===name).length<16)add(name,pier.id,pier.id,x,y,a,h,11);
        const u=x+c*1.95-s*side*.48,v=y+s*1.95+c*side*.48;
        if(len>18&&insidePolygon(pier.rings,u,v)&&Math.abs(deck(u,v)-h)<.09)
          add('life-ring',pier.id,pier.id,u,v,a+(side<0?Math.PI:0),deck(u,v),85);
      }
    }
  }
  if(rows.length)table[key]=rows;
}
console.log(Object.keys(table).length,Object.fromEntries(Object.entries(Object.groupBy(Object.values(table).flat(),a=>a[0])).map(([k,a])=>[k,a.length])));
if(process.argv.includes('--generate'))writeFileSync('client/props/coastal-data.js','// OSM contributors (ODbL). Model, feature, surface, local x/y, yaw, elevation.\nexport const coastalData = {\n'+Object.entries(table).map(([k,v])=>'  '+JSON.stringify(k)+': '+JSON.stringify(v)+',').join('\n')+'\n};\n');
assert.deepEqual((await import('../../client/props/coastal-data.js')).coastalData,table);
