import { triangulateRings } from '../../ground/polygons.js';
import { prism, quad, triangle } from './geometry.js';
import { facades } from './wave4-architecture.js';
import { archedBay, bays, block, foundedStorey, storey } from './w343-recesses.js';
import { wallFoot, withWallFoot } from './wall-ground.js';
import { hip, turned } from './w343-orders.js';
import { curtain } from './wave8-masonry.js';

const steps=tier=>[16,10,6][tier];
const solid=()=>false;
const regular=(x,z,r,n)=>({rings:[Array.from({length:n},(_,i)=>{
  const a=i*2*Math.PI/n;
  return [x+r*Math.sin(a),z+r*Math.cos(a)];
})]});

function course(wall,y,h=.26) {
  wall.panel('granite',0,y,wall.width,h,.236);
}

function slit(wall,u,y,tier) {
  if (tier<2) wall.panel('granite',u,y-.16,.72,1.67,.11);
  wall.panel('dark',u,y,.26,1.36,.16);
}

// Raised doors and surviving irregular merlons on the keep. The clock
// tower nearby is a separate building outside this survey.
export function mogadouro(g,{parts:[keep,...walls]},{heightM:h},tier=0) {
  // Broken wall heads follow the two surveyed curtains. Stay on the
  // centre of each span and leave the mitred corners clear.
  for (const [i,{line}] of walls.entries()) {
    const top=i?1.55:2.7;
    const grade=line.map(([x,z])=>wallFoot(g,x,z,-.65)+.65);
    curtain(g,line,top,.52,-.65,grade);
    for (let j=1;j<line.length;j++) {
      const [x,z]=line[j-1],[a,b]=line[j];
      const length=Math.hypot(a-x,b-z);
      if (length<2.6) continue;
      const n=Math.ceil(length/2.63),angle=Math.atan2(z-b,a-x);
      bays(length-1.36,n,(u,p,k)=>{
        const t=.5+u/length, rise=[.28,.84,.53,.42,1.03][(j+k)%5];
        const crown=top+grade[j-1]+t*(grade[j]-grade[j-1]);
        g.box('granite',x+t*(a-x),crown,z+t*(b-z),p*.98,rise,.51,angle);
        if (!tier && p>1) g.box('granite',x+t*(a-x),crown+rise,z+t*(b-z),p*.62,.19,.39,angle);
      });
    }
  }
  foundedStorey(g,keep,'granite',-.4,9.12,wall=>{
    const {edge,width}=wall;
    if (edge.w>5 && (edge.x>3 || edge.z<-3)) {
      archedBay(g,wall,'granite','dark',0,2.96,1.29,1.98,.42,steps(tier),.32);
      wall.panel('granite',0,2.71,2.31,.27,.25);
    }
    slit(wall,width>4?1.53:0,6.54,tier);
    if (width>4) {
      // Continuous corbel table between the raised doors and broken crown.
      wall.panel('dark',0,8.07,width,.28,.05);
      bays(width,tier===2?3:6,(u,pitch)=>{
        wall.panel('granite',u,7.77,pitch*.45,.68,.23);
        if (!tier) wall.panel('granite',u,7.62,pitch*.32,.16,.17);
      });
      if (tier<2) for (const s of [-1,1]) {
        wall.panel('granite',s*(width/2-.23),.24,.44,7.39,.19);
      }
    }
    course(wall,8.48);
    if (!tier) course(wall,1.01,.36);
    return true;
  });
  for (const edge of facades(keep)) {
    if (edge.w<1.6) continue;
    bays(edge.w-1.08,Math.ceil(edge.w/1.82),(u,pitch,i)=>{
      if (edge.x<0 && i===1) return;
      edge.box(g,'granite',u,9.12,-.36,pitch*.68,i%3===0?h-9.12:.59,.68);
    });
  }
}

export function felgueiras(g,p,{heightM:h},tier=0) {
  const shaft=regular(0,0,2.02,6);
  prism(g,'granite',regular(0,0,3,6).rings,-2.16,.83);
  prism(g,'granite',regular(0,0,2.29,6).rings,.83,1.26);
  storey(g,shaft,'white',1.26,7.23,wall=>{
    const {edge,panel}=wall;
    if (edge.x>1.5) {
      archedBay(g,wall,'granite','glass',0,1.46,.75,1.79,.49,steps(tier),.22);
    } else {
      panel('granite',0,4.52,.87,1.56,.103);
      panel('glass',0,4.71,.59,1.13,.162);
    }
    if (!tier) for (const y of [2.31,4.09,6.41]) course(wall,y,.1);
    return true;
  });
  const gallery=regular(0,0,2.22,6);
  prism(g,'granite',regular(0,0,2.08,6).rings,7.23,7.51);
  prism(g,'white',gallery.rings,7.51,7.82);
  for (const edge of facades(gallery)) {
    for (const y of tier===2?[8.6]:[8.17,8.6]) edge.box(g,'red',0,y,-.15,edge.w-.12,.105,.12);
    bays(edge.w-.18,tier===2?2:4,u=>edge.box(g,'red',u,7.82,-.15,.095,.85,.095));
  }
  prism(g,'red',regular(0,0,1.24,12).rings,7.82,8.23);
  const light=regular(0,0,1.08,12);
  prism(g,'glass',light.rings,8.23,9.3);
  for (const edge of facades(light)) edge.box(g,'red',-edge.w/2,8.21,0,.105,1.11,.11);
  prism(g,'red',regular(0,0,1.31,12).rings,9.3,9.49);
  turned(g,'red',0,9.49,0,[[0,1.31],[.32,.82],[h-9.49,0]],12);
}

// An open barrel vault with an independently modelled stone surround.
export function arcoBraga(g,p,{heightM:h},tier=0) {
  const n=steps(tier)*2;
  for (const sign of [-1,1]) {
    const x=sign*3.2375;
    prism(g,'granite',block(x,0,2.125,2.6).rings,0,7.82);
  }
  const arc=(i,z,r=2.175)=>[r*Math.cos(i*Math.PI/n),3.25+r*Math.sin(i*Math.PI/n),z];
  for (let i=0;i<n;i++) {
    quad(g,'granite',arc(i,1.3),arc(i+1,1.3),arc(i+1,-1.3),arc(i,-1.3));
    for (const sign of [-1,1]) {
      const j=sign>0?i:i+1,k=j+sign,z=sign*1.3;
      const a=arc(j,z),b=arc(k,z);
      quad(g,'granite',a,[a[0],7.82,z],[b[0],7.82,z],b);
      const d=sign*1.51;
      quad(g,'lioz',arc(j,d),arc(j,d,2.53),arc(k,d,2.53),arc(k,d));
      quad(g,'lioz',arc(j,d,2.53),arc(j,z,2.53),arc(k,z,2.53),arc(k,d,2.53));
      quad(g,'lioz',a,arc(j,d),arc(k,d),b);
    }
  }
  prism(g,'lioz',block(0,0,8.8,3.31).rings,7.82,8.28);
  for (const sign of [-1,1]) {
    const west=sign<0;
    for (const s of [-1,1]) {
      g.box('lioz',s*2.35,0,sign*1.39,.35,3.25,.25);
      for (const u of west?[2.91,3.87]:[3.45]) {
        const x=s*u;
        g.box('lioz',x,.13,sign*1.42,.51,7.51,.44);
        for (const y of [0,7.19]) g.box('granite',x,y,sign*1.49,.81,.63,.47);
        if (tier<2) for (const y of [.64,3.14,6.96]) g.box('lioz',x,y,sign*1.5,.74,.19,.44);
      }
      const x=s*3.78,z=sign*1.05;
      prism(g,'granite',block(x,z,.81,.85).rings,8.28,8.91);
      turned(g,'lioz',x,8.91,z,west?[[0,.43],[1.54,0]]:[[0,.29],[.34,.19],[.71,.42],[1.01,.31],[1.17,0]],west?4:steps(tier));
    }
  }
  // Two curved shoulders leave the central crest and niche in relief.
  for (const s of [-1,1]) {
    const at=(i,z,dy=0)=>{
      const t=i/n;
      return [s*(3.28-2.03*t),8.28+dy+1.53*Math.sin(t*Math.PI/2),z];
    };
    for (let i=0;i<n;i++) {
      const j=s<0?i:i+1,k=j-s;
      for (const side of [-1,1]) {
        const z=side*1.28,a=at(side>0?j:k,z),b=at(side>0?k:j,z);
        const left=[a[0],8.28,z],right=[b[0],8.28,z];
        if (b[1]>8.28) triangle(g,'granite',left,right,b);
        if (a[1]>8.28) triangle(g,'granite',left,b,a);
        quad(g,'lioz',a,b,[b[0],b[1]+.27,z],[a[0],a[1]+.27,z]);
      }
      quad(g,'lioz',at(j,1.28,.27),at(k,1.28,.27),at(k,-1.28,.27),at(j,-1.28,.27));
    }
  }
  storey(g,block(0,0,2.5,2.56),'granite',8.28,10.64,wall=>{
    if (wall.edge.dx<-.9) {
      wall.panel('lioz',0,8.54,1.55,1.65,.21);
      wall.panel('granite',0,8.79,1.04,1.16,.25);
      if (tier<2) for (const u of [-.32,0,.32]) wall.panel('lioz',u,9.17,.19,.45,.27);
    } else if (wall.edge.dx>.9) {
      archedBay(g,wall,'lioz','dark',0,8.49,1.16,1.18,.56,steps(tier),.14);
      wall.panel('lioz',0,8.49,.49,1.06,.22);
      wall.panel('lioz',0,9.55,.31,.34,.21);
    } else return false;
    return true;
  });
  turned(g,'lioz',0,10.64,0,[[0,.62],[.27,.64],[.38,.29],[1.04,.21],[1.14,.28],[h-10.66,0]],steps(tier));
}

export function roqueta(g,tower,h,tier) {
  storey(g,tower,'granite',tower.at[1]-.35,11.86,wall=>{
    const {edge,width,panel}=wall;
    if (edge.dx>.8) {
      archedBay(g,wall,'granite','dark',0,.14,1.63,2.51,.79,steps(tier),.32);
      for (const u of [-.61,.61]) archedBay(g,wall,'granite','dark',u,6.53,.81,1.46,.52,steps(tier),.16);
      panel('granite',0,6.28,2.64,.26,.26);
    } else for (const s of [-1,1]) slit(wall,s*width*.26,6.7,tier);
    if (edge.dx<-.8) {
      // Stone escutcheon on the seaward elevation.
      panel('bronze',0,7.36,1.58,1.83,.19);
      panel('granite',0,7.59,1.09,1.38,.22);
      if (tier<2) for (const u of [-.32,0,.32]) panel('bronze',u,8.06,.21,.53,.26);
    }
    course(wall,10.49,.47);
    course(wall,4.69,.31);
    if (tier<2) bays(width,Math.floor(width/1.26),u=>panel('granite',u,9.87,.53,.67,.2));
    return true;
  });
  for (const edge of facades(tower)) edge.box(g,'granite',0,11.86,-.36,edge.w-.57,.77,.56);
  for (const s of [-1,1]) {
    const x=12.52+s*3.23,z=-109.37+s*1.41;
    const turret=regular(x,z,1.21,6);
    storey(g,turret,'granite',11.86,14.17,({panel})=>{
      panel('dark',0,12.92,.31,.74,.07);
      return true;
    },'granite',()=>.13,.91);
    turned(g,'granite',x,14.17,z,[[0,1.21],[.51,.72],[h-14.18,0]],6);
  }
}

// Keep each outer span on the existing 1.2 m wide alignment.
export function lindoso(g,{parts:[wall,outer]},{heightM:h},tier=0) {
  for (let i=1;i<outer.line.length;i++) {
    const [edge]=facades({rings:[outer.line.slice(i-1,i+1)]});
    const r=edge.w/2;
    const ring=[edge.at(-r,.6),edge.at(r,.6),edge.at(r,-.6),edge.at(-r,-.6)];
    withWallFoot(g,-2.35,-.15,()=>prism(g,'granite',[ring],-2.35,-.15));
    bays(edge.w,Math.max(1,Math.round(edge.w/4.2)),u=>edge.box(g,'granite',u,-.15,0,.78,.82,.67));
  }
  // The main gate lies between the two square projections on the south.
  foundedStorey(g,wall,'granite',-.4,4.7,face=>{
    const {edge,width,panel}=face;
    if (edge.w<5.4) return false;
    const gate=edge.z<-14 && edge.z>-15;
    if (tier===2 && !gate) return false;
    if (gate) {
      archedBay(g,face,'granite','dark',0,.03,2.44,2.18,1.49,steps(tier),.33,true);
      if (tier<2) panel('granite',0,.03,.15,2.17,.16);
    } else {
      bays(width,Math.ceil(width/4.7),u=>{
        panel('dark',u,2.06,.24,1.13,.061);
        if (!tier) panel('granite',u,1.91,.61,.15,.22);
      });
    }
    course(face,4.07,.33);
    return true;
  });
  for (const [x,z] of [[-8.04,-15.31],[1.13,-16.31]]) {
    const tower=block(x,z,2.14,2.36);
    storey(g,tower,'granite',4.7,7.61,face=>{
      face.panel('dark',0,5.75,.24,1.05,.05);
      course(face,7.06,.28);
      return true;
    });
    for (const edge of facades(tower)) edge.box(g,'granite',0,7.61,-.3,1.02,.81,.55);
  }
  for (const edge of facades(wall)) {
    if (edge.w<4) continue;
    bays(edge.w-2.3,Math.round(edge.w/2.1),(u,pitch)=>{
      edge.box(g,'granite',u,4.7,-.41,Math.min(.86,pitch*.68),.85,.64);
    });
  }
  // The keep and tiled range retain their independent courtyard plans.
  const keep=block(5.9,4.5,9.4,9.1);
  storey(g,keep,'granite',-.42,11.56,wall=>{
    const {edge,panel}=wall;
    if (edge.dx>.9) {
      archedBay(g,wall,'granite','dark',0,2.8,1.39,1.99,.92,steps(tier),.33,true);
      panel('granite',0,2.52,2.55,.29,.26);
    } else slit(wall,0,3.54,tier);
    slit(wall,0,7.88,tier);
    course(wall,10.86,.45);
    if (tier<2) bays(wall.width,6,u=>panel('granite',u,10.25,.44,.63,.18));
    return true;
  });
  hip(g,5.9,4.5,7.55,7.24,11.56,1.38,.06);
  for (const edge of facades(keep)) {
    bays(edge.w-1.66,4,u=>{
      const [x,z]=edge.at(u,-.52);
      const merlon=block(x,z,.83,.83);
      prism(g,'granite',merlon.rings,11.56,12.44);
      for (const side of facades(merlon)) {
        const at=(s,y,r)=>{
          const [a,b]=side.at(s*r,r-.415);
          return [a,y,b];
        };
        quad(g,'granite',at(-1,12.44,.415),at(1,12.44,.415),at(1,h-2.01,.18),at(-1,h-2.01,.18));
      }
      quad(g,'granite',[x-.18,h-2.01,z-.18],[x-.18,h-2.01,z+.18],[x+.18,h-2.01,z+.18],[x+.18,h-2.01,z-.18]);
    });
  }
  storey(g,block(-9.1,-6.5,7.6,12),'granite',0,5.8,wall=>{
    bays(wall.width,wall.width>8?3:2,u=>archedBay(g,wall,'granite','dark',u,1.24,1.17,1.78,.57,steps(tier),.24));
    course(wall,5.11,.38);
    return true;
  });
  hip(g,-9.1,-6.5,7.6,12,5.8,2.7);
}

// The sheds are skewed and share walls. Fold the actual triangulated
// plan along its ridge rather than projecting a rectangular roof past
// the eaves. Both gables follow the same section as the roof.
function cellarRoof(g,part,base,rise,back,front) {
  const ring=part.rings[0];
  const midpoint=([i,j])=>ring[i].map((v,k)=>(v+ring[j][k])/2);
  const [x,z]=midpoint(back),[u,v]=midpoint(front);
  const d=([a,b])=>(a-x)*(v-z)-(b-z)*(u-x);
  const width=Math.max(...ring.map(p=>Math.abs(d(p))));
  const lift=([a,b])=>[a,base+rise*(1-Math.abs(d([a,b]))/width),b];
  const split=(a,b)=>a.map((value,i)=>value+(b[i]-value)*d(a)/(d(a)-d(b)));
  const {points,indices}=triangulateRings([ring.flat()]);
  for (let i=0;i<indices.length;i+=3) {
    const face=[indices[i],indices[i+2],indices[i+1]].map(j=>points[j]);
    for (const sign of [-1,1]) {
      const strip=[];
      for (let j=0;j<3;j++) {
        const a=face[j],b=face[(j+1)%3];
        if (sign*d(a)>=0) strip.push(lift(a));
        if (d(a)*d(b)<0) strip.push(lift(split(a,b)));
      }
      // Cut the weathered ridge capping into the pitch, without adding
      // any height or placing a long rectangular beam across skew roofs.
      const level=base+rise*.91;
      for (const upper of [false,true]) {
        const face=[];
        for (const [j,p] of strip.entries()) {
          const q=strip[(j+1)%strip.length];
          if (upper?p[1]>=level:p[1]<=level) face.push(p);
          if ((p[1]-level)*(q[1]-level)<0) {
            const t=(level-p[1])/(q[1]-p[1]);
            face.push(p.map((value,k)=>value+t*(q[k]-value)));
          }
        }
        for (let k=2;k<face.length;k++) triangle(g,upper?'dark':'tile',face[0],face[k-1],face[k]);
      }
    }
  }
  for (let i=0;i<ring.length;i++) {
    const a=ring[i],b=ring[(i+1)%ring.length];
    const chain=d(a)*d(b)<0?[a,split(a,b),b]:[a,b];
    for (let j=1;j<chain.length;j++) {
      const p=chain[j-1],q=chain[j];
      const a=[p[0],base,p[1]],b=[q[0],base,q[1]],c=lift(q),e=lift(p);
      // A contrasting bargeboard runs along each rake inside the gable.
      const toe=c.map((n,k)=>n*.84+b[k]*.16),heel=e.map((n,k)=>n*.84+a[k]*.16);
      if (c[1]>base+1e-6) {
        triangle(g,'white',a,b,toe);
        triangle(g,'dark',heel,toe,c);
      }
      if (e[1]>base+1e-6) {
        triangle(g,'white',a,toe,heel);
        triangle(g,'dark',heel,c,e);
      }
    }
  }
}

// Endpoints of the rear and quay gables in survey order.
const gables=[
  [[0,1],[2,4]],[[1,2],[3,0]],[[1,2],[3,0]],[[1,2],[3,0]],[[1,2],[3,0]],
  [[1,2],[3,0]],[[0,1],[2,3]],[[1,2],[4,8]],[[2,3],[5,0]],[[1,2],[3,4]],
];

export function cellars(g,warehouses,tier) {
  // Two lodges can share an entire party wall. Do not cut loading lights
  // into it, even where a higher neighbour would hide the openings.
  const sides=new Map();
  for (const part of warehouses) {
    const ring=part.rings[0];
    for (const [i,p] of ring.entries()) {
      const q=ring[(i+1)%ring.length];
      const key=[(p[0]+q[0])/2,(p[1]+q[1])/2].join();
      sides.set(key,(sides.get(key)??0)+1);
    }
  }
  for (const [i,part] of warehouses.entries()) {
    const front=facades(part).filter(e=>e.dx>.75).sort((a,b)=>b.w-a.w)[0];
    const y=part.at[1],eave=y+4.9+(i%4)*.68;
    foundedStorey(g,part,'white',y-.78,eave,wall=>{
      const {edge,width,panel}=wall;
      if (edge.dx<.75) {
        if (tier===2 || width<9 || sides.get([edge.x,edge.z].join())>1) return false;
        // Set the high loading lights above a continuous masonry plinth.
        panel('granite',0,y-.51,width,1.39,.21);
        bays(width,Math.ceil(width/5.5),(u,pitch)=>{
          panel('dark',u,eave-2.14,pitch*.57,1.06,.051);
          panel('granite',u,eave-1.08,pitch*.64,.22,.21);
          if (!tier) panel('granite',u,eave-2.14,.11,1.06,.16);
        });
        course(wall,eave-.54);
        return true;
      }
      if (edge.x!==front.x) {
        slit(wall,0,y+2.35,tier);
        course(wall,eave-.54);
        return true;
      }
      const w=Math.min(2.48,width-.46);
      archedBay(g,wall,'granite','dark',0,y+.07,w,2.52,w*.36,steps(tier),.2);
      if (tier<2) panel('granite',0,y+.08,.094,2.46,.133);
      if (!tier) for (const v of [.53,2.16]) panel('granite',0,y+v,w*.89,.12,.115);
      panel('dark',0,eave-1.38,Math.min(w,1.37),.73,.062);
      panel('granite',0,y-.51,width,.52,.24);
      if (width>4) for (const side of [-1,1]) {
        panel('granite',side*(width/2-.21),y+.01,.42,eave-y-.55,.21);
      }
      if (width>6) for (const sign of [-1,1]) slit(wall,sign*width*.36,y+1.81,tier);
      course(wall,eave-.54);
      return true;
    },'tile',()=>.32);
    cellarRoof(g,part,eave,3.5+(i%3)*.35,...gables[i]);
  }
}
