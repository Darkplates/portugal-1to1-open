import { AREA, LC, RF, ROAD } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { contains, ringBounds } from '../ground/water-footprint.js';
import { roadWidth } from '../ground/styles.js';
import { roadClearance } from './civic-sites.js';

const cells = [
  ['alfama','lisbon',-9.12858,38.71124,335], ['mouraria','lisbon',-9.13566,38.71435,300],
  ['bica','lisbon',-9.14618,38.70993,275], ['madragoa','lisbon',-9.15680,38.70765,295],
  ['ribeira','porto',-8.61308,41.14059,380], ['fontainhas','porto',-8.60125,41.14040,370],
  ['miragaia','porto',-8.62319,41.14336,380], ['viana','viana',-8.82863,41.69329,375],
  ['tomar','tomar',-8.41527,39.60372,430],
].map(([place,festival,lon,lat,radius])=>({place,festival,radius,point:project(0,lon,lat)}));
const river = [[-8.6138,41.13879],[-8.6071,41.13842],[-8.6194,41.14120]].map(p=>project(0,...p));
const squareTypes = new Set([AREA.FOOTWAY_AREA,AREA.PLAZA]);
const feet = new Set([ROAD.PEDESTRIAN,ROAD.FOOTWAY,ROAD.PATH]);
const dryTypes = new Set([AREA.WATER,AREA.ROAD_AREA,AREA.PARKING,AREA.WETLAND,AREA.RAILWAY_YARD,AREA.CONSTRUCTION]);
const disk = [[0,0],[1,0],[-1,0],[0,1],[0,-1],[.71,.71],[-.71,.71],[.71,-.71],[-.71,-.71]];
const rnd = (id,i,j=0) => hash32(id,i,j)/2**32;
const gap = (p,q) => Math.hypot(p.x-q.x,p.y-q.y);
const around = (x,y) => x>2&&y>2&&x<510&&y<510;
const inTile = (x,y) => x>=0&&y>=0&&x<512&&y<512;
const yawOf = (dx,dy) => Math.atan2(-dx,dy);

function outlines(objects) {
  return objects.flatMap(({rings})=>{
    const box=ringBounds(rings);
    return box?[{...box,rings}]:[];
  });
}

function visitWays(roads) {
  const lines=[];
  for (const road of roads) {
    if (!feet.has(road.cls)||road.flags&(RF.BRIDGE|RF.TUNNEL|RF.AREA_EDGE)||road.layer) continue;
    for (let i=2;i<road.pts.length;i+=2) {
      const x=road.pts[i-2],y=road.pts[i-1],de=road.pts[i]-x,dn=road.pts[i+1]-y,len=Math.hypot(de,dn);
      if (len>=1.2) lines.push({x,y,de:de/len,dn:dn/len,len,half:roadWidth(road,'road')*.5,road});
    }
  }
  return lines;
}

function lineGap(p,x,y) {
  const s=Math.max(0,Math.min(p.len,(x-p.x)*p.de+(y-p.y)*p.dn));
  return Math.hypot(x-p.x-s*p.de,y-p.y-s*p.dn);
}

export function festivalFloor(tile,height,water) {
  const buildings=outlines((tile.buildings??[]).filter(o=>o.ring?.length>=6).map(o=>({rings:[o.ring,...(o.holes??[])]})));
  const blocked=buildings.concat(outlines((tile.areas??[]).filter(p=>dryTypes.has(p.cls))));
  const squares=(tile.areas??[]).filter(a=>squareTypes.has(a.cls)).flatMap(a=>{
    const b=ringBounds(a.rings);
    return b?[{...a,...b}]:[];
  });
  const roads=(tile.roads??[]).map(r=>r.flags&RF.BRIDGE?{...r,flags:r.flags&~RF.BRIDGE}:r);
  const lanes=roadClearance(roads,4);
  const lines=visitWays(roads);
  const {cls,n}=tile.landcover??{};
  const near=(b,x,y)=>x>=b.west&&x<=b.east&&y>=b.south&&y<=b.north;
  const building=(x,y)=>buildings.some(b=>near(b,x,y)&&contains(b,x,y));
  function foot(x,y,radius=.4,slope=.27) {
    if(!around(x,y)||lanes(x,y,radius+.18,true))return;
    const h=height(x,y);
    if(!Number.isFinite(h))return;
    for(const [a,b] of disk){
      const e=x+a*radius,k=y+b*radius,cover=cls?.[Math.floor(e*n/512)+n*Math.floor(k*n/512)];
      if(!around(e,k)||[LC.WATER,LC.SEA,LC.WETLAND,LC.ROCK].includes(cover)||Number.isFinite(water?.level(e,k))||
         Math.abs(height(e,k)-h)>slope||blocked.some(p=>near(p,e,k)&&contains(p,e,k)))return;
      if(!squares.some(p=>near(p,e,k)&&contains(p,e,k))&&!lines.some(p=>lineGap(p,e,k)<p.half-.09))return;
    }
    return h;
  }
  return {foot,squares,lines,building};
}

function candidates(rules,place,x,y,id) {
  const points=[];
  for(const s of rules.squares) {
    const width=s.east-s.west,depth=s.north-s.south;
    if(width<3||depth<3||width*depth>35000)continue;
    const q={x:(s.west+s.east)/2,y:(s.south+s.north)/2};
    if(Math.hypot(q.x-x,q.y-y)>place.radius+70)continue;
    points.push({...q,source:s.id,dx:1,dy:0,area:s});
    for(let i=0;i<30;i++)points.push({x:s.west+.08*width+.84*width*rnd(id,s.id,i),
      y:s.south+.07*depth+.86*depth*rnd(id,s.id,i+30),source:s.id,dx:1,dy:0,area:s});
  }
  for(const s of rules.lines) {
    if(s.len<3.6||s.half<.9)continue;
    for(let t=2;t<s.len-1.6;t+=3.8)points.push({x:s.x+t*s.de,y:s.y+t*s.dn,source:s.road.id,dx:s.de,dy:s.dn,half:s.half});
  }
  return points.filter(p=>Math.hypot(p.x-x,p.y-y)<place.radius).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y));
}

function item(role,p,q,u,z,r,hint=0) {
  const x=p.x+u*p.dx-z*p.dy,y=p.y+u*p.dy+z*p.dx;
  const h=q.foot(x,y,r);
  if(h===undefined||p.area&&!contains(p.area,x,y))return;
  return {role,x,y,h,yaw:yawOf(p.dx,p.dy)+hint,radius:r};
}

function strand(p,rules,side,id) {
  const anchors=[];
  const x=p.x+side*p.dx,y=p.y+side*p.dy;
  const de=-p.dy,dn=p.dx;
  for(const sign of [-1,1]){
    let hit=false;
    for(let d=.8;d<=5.2;d+=.22)if(rules.building(x+de*d*sign,y+dn*d*sign)){
      anchors.push({x:x+de*(d-.18)*sign,y:y+dn*(d-.18)*sign,wall:true});
      hit=true;break;
    }
    if(!hit){
      for(const d of [2.4,1.88,1.43,1.17]){
        const e=x+de*d*sign,n=y+dn*d*sign,h=rules.foot(e,n,.18);
        if(h!==undefined){anchors.push({x:e,y:n,h,wall:false});break;}
      }
    }
  }
  if(anchors.length!==2)return [];
  const [a,b]=anchors,h=rules.foot(x,y,.22);
  if(h===undefined||gap(a,b)<2.2)return [];
  for(let i=1;i<12;i++){
    const t=i/12;
    if(rules.building(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return [];
  }
  const span=gap(a,b), y0=(a.h??h)+3.79,y1=(b.h??h)+3.79;
  if(Math.abs(y0-y1)>1.2)return [];
  return [{role:'strand',x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,h:(y0+y1)*.5,
    yaw:yawOf(b.x-a.x,b.y-a.y),pitch:Math.atan2(y1-y0,span),length:Math.hypot(span,y1-y0),radius:span*.5,id,anchors},
  ...anchors.filter(s=>!s.wall).map(q=>({role:'pole',x:q.x,y:q.y,h:q.h,yaw:0,radius:.18}))];
}

function arraial(p,q,id) {
  const fixtures=[item('grill',p,q,-1.76,-.85,.85),item('table',p,q,1.7,-.82,1.31,Math.PI*.5),
    item('bench',p,q,1.73,.27,1.19,Math.PI*.5),item('basil',p,q,2.15,-.79,.26),item('basil',p,q,-2.8,-.25,.27)];
  if(!fixtures[0]||!fixtures[1]||!fixtures[2]||!fixtures[3])return;
  fixtures[3].h=fixtures[1].h+.882;
  const cords=[0,3.8,-3.85].flatMap((side,i)=>strand(p,q,side,hash32(id,i)));
  if(!cords.some(o=>o.role==='strand'))return;
  const poles=cords.filter(o=>o.role==='pole');
  if(poles.some(o=>fixtures.some((f,i)=>f&&([1,2].includes(i)?gap(o,f)<.82:gap(o,f)<f.radius+o.radius))))return;
  const people=[[-2.08,-1.94,'cook'],[-2.38,.67,'guest'],[-.63,.88,'guest'],[.93,1.04,'guest'],
    [1.71,-1.96,'guest'],[2.84,.92,'guest'],[3.32,-1.72,'guest'],[-.17,-2.17,'guest']]
    .map(([u,z,role],i)=>item(role,p,q,u,z,.34,i%2?Math.PI*.5:-Math.PI*.5))
    .filter(o=>o&&poles.every(f=>gap(o,f)>o.radius+f.radius));
  if(people.length<4||!people.some(o=>o.role==='cook'))return;
  const smoke={...fixtures[0],role:'smoke',h:fixtures[0].h+1.25};
  return [...fixtures.filter(Boolean),...people,...cords,smoke];
}

function saoJoao(p,q,id) {
  const people=[];
  for(let i=0;i<65&&people.length<13;i++) {
    const a=2*Math.PI*rnd(id,i,1),r=1.2+rnd(id,i,2)*4.9;
    const role=people.length%4===0?'leek':people.length%3===0?'guest':'hammer';
    const actor=item(role,p,q,Math.cos(a)*r,Math.sin(a)*r,.39,a+.42);
    if(actor&&!people.some(other=>gap(actor,other)<.81))people.push(actor);
  }
  if(people.length<7||!people.some(s=>s.role==='hammer')||!people.some(s=>s.role==='leek'))return;
  const h=q.foot(p.x,p.y,.3);
  return [...people,...(h!==undefined?[{role:'balloon',x:p.x,y:p.y,h:h+13,yaw:0,radius:1.55},
    {role:'balloon',x:p.x+4,y:p.y+6,h:h+24,yaw:.7,radius:1.55}]:[])];
}

function romaria(p,q) {
  const carpet=item('carpet',p,q,0,0,1.6);
  if(!carpet)return;
  const people=[[-1.9,-1.15],[-1.1,1.18],[1.68,-1.05],[2.25,1.02],[3.25,.04]].map(([u,z],i)=>
    item('lavradeira',p,q,u,z,.37,(i%3-1)*.39)).filter(Boolean);
  if(people.length<3)return;
  return [carpet,...people];
}

function routeFor(p,q) {
  let best;
  const lines=q.lines.filter(r=>r.road.id===p.source||lineGap(r,p.x,p.y)<9);
  const starts=lines.filter(r=>r.half>1.17&&(r.len>3.2||r.road.pts.length>8));
  for(const r of starts.slice(0,24)) {
    const line=[];
    for(let t=1;t<=r.len-1;t+=.42) {
      const x=r.x+t*r.de,y=r.y+t*r.dn,h=q.foot(x,y,1.08,.22);
      if(h===undefined||line.length&&Math.abs(line.at(-1).h-h)>.20) {
        if(line.length>=14&&(!best||line.length>best.length))best=line.slice();
        line.length=0;continue;
      }
      line.push({x,y,h,yaw:yawOf(r.de,r.dn)});
    }
    if(line.length>=14&&(!best||line.length>best.length))best=line;
  }
  if(!best&&p.area){
    for(const a of [0,Math.PI*.5,Math.PI*.25,Math.PI*.75]){
      const de=Math.cos(a),dn=Math.sin(a),line=[];
      for(let t=-8;t<=8;t+=.42){
        const x=p.x+t*de,y=p.y+t*dn,h=q.foot(x,y,1.15,.22);
        if(h!==undefined&&contains(p.area,x,y))line.push({x,y,h,yaw:yawOf(de,dn)});
        else if(line.length>=14)break;
        else line.length=0;
      }
      if(line.length>=14&&(!best||line.length>best.length))best=line;
    }
  }
  return best;
}

function fireworks(tile,height,water) {
  const out=[];
  for(const [i,[e,n]] of river.entries()){
    const x=e-tile.originX,y=n-tile.originY,h=water?.level(x,y);
    if(!inTile(x,y)||!Number.isFinite(h)||Math.abs(h)>3||height(x,y)>h+.6)continue;
    const id=hash32(tile.zone,tile.x,tile.y,74+i);
    const members=[{role:'burst',x,y,h:h+49,yaw:.3,radius:24},
      {role:'burst',x:x+14,y:y+7,h:h+69,yaw:1.38,radius:24},
      {role:'burst',x:x-10,y:y+2,h:h+57,yaw:2.41,radius:23}].filter(p=>
      inTile(p.x,p.y)&&Number.isFinite(water.level(p.x,p.y))&&height(p.x,p.y)<h+.6);
    out.push({kind:'fireworks',festival:'porto',place:'douro',id,x,y,source:i,members});
  }
  return out;
}

export function planFestivals(tile,height,water,legacy=[]) {
  if(tile.zone!==0||tile.level!==0||tile.sea)return;
  const local=cells.filter(s=>Math.hypot(s.point[0]-tile.originX-256,s.point[1]-tile.originY-256)<s.radius+355);
  const sites=fireworks(tile,height,water);
  if(!local.length)return sites.length?sites:undefined;
  const rules=festivalFloor(tile,height,water);
  const reservations=legacy.filter(s=>s.kind==='festival'||s.kind==='rank');
  for(const place of local){
    const {festival}=place,e=place.point[0]-tile.originX,n=place.point[1]-tile.originY;
    const seed=hash32(tile.x,tile.y,902,Math.round(e));
    const options=candidates(rules,place,e,n,seed).slice(0,315);
    const choices=[];
    for(const [i,p] of options.entries()){
      if(reservations.some(s=>gap(s,p)<(s.kind==='festival'?12:7))||
        sites.some(s=>gap(s,p)<15)||choices.some(s=>gap(s,p)<7))continue;
      const id=hash32(seed,p.source,i),h=rules.foot(p.x,p.y,.38);
      if(h===undefined)continue;
      const line=festival==='tomar'?routeFor(p,rules):undefined;
      const members=festival==='lisbon'?arraial(p,rules,id):festival==='porto'?saoJoao(p,rules,id):festival==='viana'?romaria(p,rules):[];
      if(festival==='tomar'?!line:!members)continue;
      choices.push({festival,place:place.place,kind:festival==='tomar'?'procession':'gathering',
        id,x:p.x,y:p.y,h,source:p.source,members,...(line?{line}:{})});
      if(choices.length===(festival==='lisbon'?4:1))break;
    }
    sites.push(...choices);
  }
  return sites.length?sites:undefined;
}
