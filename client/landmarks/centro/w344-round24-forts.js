import { archCurve } from '../geometry.js';
import { mipmappedLandmarkTexture, srgbToLinear } from '../stone-texture.js';
import { cleanRing, triangulateRings } from '../../buildings/polygon.js';
import { quad } from '../lisboa/geometry.js';
import { at } from './geometry.js';
import { centumAshlarMipmaps } from './centum-ashlar.js';
import { openGate } from './wave4-geometry.js';
import { shell, withRanges } from './w344-faces.js';
import { band, bays } from './w344-round3.js';
import { crown } from './w344-round9.js';

const sides = [-1, 1];
const ashlar = ['stone', 'trim', 'trim', 'detail'];
const tiled = { palette: ['stone', 'trim', 'roof', 'detail'], roofAtEaves: true };
const earthTones = {
  bank: [133,139,86].map(srgbToLinear),
  ditch: [87,88,67].map(srgbToLinear),
};
const ringPart = (p, ring) => ({ ...p, rings: [ring] });
const rectangle = (p, x, z, w, d) => ringPart(p,
  [[x-w/2,z+d/2], [x+w/2,z+d/2], [x+w/2,z-d/2], [x-w/2,z-d/2]]);

function masonry(g, name, tint) {
  const { THREE } = g;
  const material = g.materials.stone;
  material.color.setHex(tint);
  if (!THREE.DataTexture && !THREE.CanvasTexture) return;
  const map = mipmappedLandmarkTexture(THREE, `landmarks-centro.${name}-masonry`,
    centumAshlarMipmaps(), [2,4,8,8][g.quality]);
  if (map) {
    material.map?.dispose();
    material.map = map;
  }
}

// Reproject the masonry of shells, arcades and towers by elevation. Swept
// walls already have station coordinates and are appended after this pass.
function courseShells(g) {
  const { positions, uvs } = g.surfaces.get('stone');
  for (let i=0; i<positions.length; i+=9) {
    const [a,b,c,d,e,f,h,j,k] = positions.slice(i,i+9);
    const nx = (e-b)*(k-c)-(f-c)*(j-b), nz = (d-a)*(j-b)-(e-b)*(h-a);
    const span = Math.hypot(nx,nz);
    if (span < 1e-8) continue;
    for (let vertex=0; vertex<3; vertex++) {
      const p=i+3*vertex, t=2*p/3;
      uvs[t] = (nz*positions[p]-nx*positions[p+2])/(5.6*span);
      uvs[t+1] = positions[p+1]/2.16;
    }
  }
}

const same = (a,b) => a[0] === b[0] && a[2] === b[2];

function chains(parts) {
  const pending = parts.map(p=>p.path.slice());
  const result = [];
  while (pending.length) {
    const path = pending.shift();
    while (!same(path[0],path.at(-1))) {
      const match = pending.findIndex(trace=>same(path.at(-1),trace[0]) || same(path.at(-1),trace.at(-1)));
      if (match < 0) break;
      const [next] = pending.splice(match,1);
      path.push(...(same(path.at(-1),next[0]) ? next : next.reverse()).slice(1));
    }
    result.push(path);
  }
  return result;
}

// The face UV uses distance along the trace and vertical height. The walk
// and the coping instead use cross-section distance, so both axes survive.
function wall(g, source, profile, crest, crenellated) {
  const path = source.filter((p,i)=>!i || Math.hypot(p[0]-source[i-1][0],p[2]-source[i-1][2])>.039);
  const closed = same(path[0],path.at(-1));
  const segments = path.slice(1).map(([x,,z],i)=> {
    const dx=x-path[i][0], dz=z-path[i][2], length=Math.hypot(dx,dz);
    return { length, x:dz/length, z:-dx/length };
  });
  const frame = path.map(([x,y,z],i)=> {
    const before = segments[i-1] ?? segments[closed ? segments.length-1 : 0];
    const after = segments[i] ?? segments[closed ? 0 : segments.length-1];
    const u=before.x+after.x, v=before.z+after.z, length=Math.hypot(u,v);
    return (d,h)=>[x+d*(length<1e-5 ? after.x : u/length), y+h, z+d*(length<1e-5 ? after.z : v/length)];
  });
  if (!closed) {
    const shape=triangulateRings(cleanRing(profile.map(([d,y])=>[d,y])));
    for (let i=0; i<shape.indices.length; i+=3) {
      const triangle=shape.indices.slice(i,i+3).map(index=>shape.points[index]);
      for (const [end,reverse] of [[frame[0],true],[frame.at(-1),false]]) {
        const points=triangle.map(([d,y])=>end(d,y));
        if (reverse) points.reverse();
        g.triangle('stone',...points,points.map(([x,y,z])=>[(x+z)/5.6,y/2.16]));
      }
    }
  }
  let distance = 0;
  for (const [i,{ length }] of segments.entries()) {
    const point = (t,d,h)=>frame[i](d,h).map((a,j)=>a+(frame[i+1](d,h)[j]-a)*t);
    function strip(lo,hi,[d,y],[q,h,key]) {
      const points=[point(lo,d,y),point(lo,q,h),point(hi,q,h),point(hi,d,y)];
      const uvs=points.map((p,j)=>[(distance+(j<2?lo:hi)*length)/5.6,
        (y!==h ? p[1] : j===0 || j===3 ? d : q)/2.16]);
      const tint=earthTones[key];
      g.quad(tint ? 'earth' : key ?? 'stone', ...points, uvs, tint);
    }
    for (let j=1; j<profile.length; j++) strip(0,1,profile[j-1],profile[j]);
    if (crenellated) {
      const count = Math.floor(length/2.95+.19);
      for (let j=0; j<count; j++) {
        const centre=(j+.5)/count, lo=centre-.54/length, hi=centre+.54/length;
        const merlon=[[1.015,crest],[1.015,crest+.75],[.56,crest+.75,'trim'],[.56,crest]];
        for (let k=1; k<merlon.length; k++) strip(lo,hi,merlon[k-1],merlon[k]);
        for (const [end,reverse] of [[lo,true],[hi,false]]) {
          const cap=merlon.map(([d,y])=>point(end,d,y));
          if (reverse) cap.reverse();
          g.quad('stone',...cap,cap.map(([x,y,z])=>[(x+z)/5.6,y/2.16]));
        }
      }
    }
    distance += length;
  }
}

function curtain(g,path,h,width,crenellated=true) {
  wall(g,path,[[width,-.35],[width-.03,h],[.57,h,'trim'],[-width+.03,h,'trim'],[-width,-.35]],h,crenellated);
}

// A through arcade is a continuous perforated wall, not eight pairs of
// intersecting boxes. The soffits tie the faces to the full wall thickness.
function arcade(g, f, { width, depth, bottom, top, openings, pointed }) {
  const cuts=[-width/2,width/2];
  const lights=openings.map(([x,w,foot,spring,rise,profile])=>{
    const shape=profile ? profile.map(([u,y])=>[u*w,y*rise]) : archCurve(w,rise,pointed,8);
    const arch=shape.map(([u,y])=>[x+u,y+spring]);
    cuts.push(...arch.map(([u])=>u));
    return { arch,foot,profile };
  });
  cuts.sort((a,b)=>a-b);
  for (let i=1;i<cuts.length;i++) {
    const a=cuts[i-1], b=cuts[i], mid=(a+b)/2;
    const opening=lights.find(({arch})=>mid>arch[0][0] && mid<arch.at(-1)[0]);
    const face=(material,d,l,r,u,v)=> {
      if (Math.max(u-l,v-r)<1e-7) return;
      const q=[f(a,l,d),f(b,r,d),f(b,v,d),f(a,u,d)];
      if (d<0) q.reverse();
      g.quad(material,...q);
    };
    const sheet=(material,y,z,reverse=false)=> {
      const q=[f(a,y,-depth),f(b,z,-depth),f(b,z,depth),f(a,y,depth)];
      if (reverse) q.reverse();
      g.quad(material,...q);
    };
    sheet('trim',top,top,true);
    if (!opening) {
      for (const d of [-depth,depth]) face('stone',d,bottom,bottom,top,top);
      continue;
    }
    const next=opening.arch.findIndex(([u])=>u>mid);
    const [u,y]=opening.arch[next-1], [v,z]=opening.arch[next];
    const height=x=>y+(z-y)*(x-u)/(v-u);
    const [l,r]=[height(a),height(b)];
    for (const d of [-depth,depth]) {
      face('stone',d,bottom,bottom,opening.foot,opening.foot);
      // The exterior carved rim already closes and trims these two arches.
      const lift=opening.profile && d>0 ? 0 : .25;
      if (lift) face('trim',d,l,r,l+lift,r+lift);
      face('stone',d,l+lift,r+lift,top,top);
    }
    sheet('stone',l,r);
    if (opening.foot>bottom) sheet('trim',opening.foot,opening.foot,true);
    for (const [x,h,reverse] of [[a,l,false],[b,r,true]]) {
      if (Math.abs(x-opening.arch[reverse ? opening.arch.length-1 : 0][0])>1e-7) continue;
      const jamb=[f(x,opening.foot,-depth),f(x,opening.foot,depth),f(x,h,depth),f(x,h,-depth)];
      if (!reverse) jamb.reverse();
      g.quad('stone',...jamb);
    }
  }
  for (const sign of sides) {
    const x=sign*width/2;
    const face=[f(x,bottom,-depth),f(x,bottom,depth),f(x,top,depth),f(x,top,-depth)];
    if (sign>0) face.reverse();
    g.quad('stone',...face);
  }
}

function tower(g,p,extent,rise=1.02) {
  const body=extent-rise;
  shell(g,p,body,0,[1,0],{},f=> {
    if (f.half<1) return;
    f.box('detail',0,body*.66,.32,1.58,.29);
    f.box('trim',0,body*.66-.14,.78,.15,.16,1);
    if (extent>=16) {
      f.opening(0,body*.31,1.48,2.1,.69,true);
    }
    band(f,body-.42,.22);
  },{ palette:ashlar,minFace:3.2 });
  crown(g,p,body,rise,false,null,2.22);
}

function leiriaPalace(g,p) {
  shell(g,p,12,0,[1,0],{},f=> {
    if (f.half>2.65) bays(f,7.8,(x,step)=>{
      f.box('detail',x,7.9,.37,1.58,.296);
    });
  },{palette:ashlar,minFace:4.7});
  const hall=rectangle(p,-.2,-2.07,30.6,14.18);
  shell(g,hall,6.83,3.04,[1,0],{},f=> {
    if (f.half>3.1) bays(f,6.5,(x,step)=>{
      f.opening(x,1.43,1.19,2.12,.84);
    });
  },{...tiled,lift:12,pointed:true});

  const y=p.y+12, openings=Array.from({ length:8 },(_,i)=>[(i-3.5)*2.6,2.02,.76,4.14,1.68]);
  arcade(g,(x,h,d)=>[x,y+h,8.37+d],{width:20.8,depth:.91,bottom:0,top:6.83,openings,pointed:true});
  const eave=rectangle(p,0,7.24,21.1,5.25);
  shell(g,eave,.31,.89,[1,0],{},null,{...tiled,lift:18.83});
  for (const sign of sides) {
    const corner=rectangle({...p,y:p.y+12},sign*12.98,6.08,5.35,5.32);
    tower(g,corner,11,.96);
  }
  const mid=g.ranges[1], fine=g.ranges[0];
  mid.box('trim',0,y+.61,9.28,20.78,.17,.22);
  fine.box('trim',0,y+6.05,9.28,20.78,.16,.22);
}

function santaPena(g,p) {
  const angle=p.yaw*Math.PI/180;
  // The nave is a ruin. The preserved polygonal chancel carries the roof.
  const r=p.rings[0];
  const outer=[...r.slice(0,5),r[15],r[16]];
  const [x,z]=[0,1].map(axis=>outer.reduce((sum,point)=>sum+point[axis],0)/outer.length);
  const inner=outer.map(([u,v])=>[x+(u-x)*.78,z+(v-z)*.78]).reverse();
  const nave={...p,rings:[outer,inner]};
  const choir=ringPart(p,[r[4],...r.slice(5,16)]);
  const ridge=[Math.cos(angle),Math.sin(angle)];
  shell(g,nave,5.76,0,ridge,{1:{draw(f){f.opening(0,.27,1.98,2.12,1.42,true);}}},null,
    {palette:ashlar,court:true,pointed:true});
  shell(g,choir,8.04,2.26,ridge,{},f=> {
    if (f.half>1.3) {
      f.opening(0,2.46,.92,3.07,1.35);
    }
  },{...tiled,pointed:true,minFace:3.2});
}

function leiria(g,parts) {
  masonry(g,'leiria',0xf3ebde);
  for (const p of parts) {
    if (p.role==='leiria-palace') leiriaPalace(g,p);
    else if (p.role==='leiria-church') santaPena(g,p);
    else if (p.role==='keep') tower(g,p,p.h-.5);
  }
  courseShells(g);
  for (const p of parts) if (p.role==='wall') curtain(g,p.path,p.h,1.1);
}

const portals={414028326:[3,17,-.5],414028325:[0,28,0],414028323:[0,22,0],491943195:[-8,18,-1]};

function guardhouseLights(f, side) {
  const windows=side<0 ? [[6.37,2.1,1.04,1.46],[1.92,2.12,.35,1.81],[-3.4,2.12,.34,1.76]]
    : [[-4.9,1.98,1.22,1.69],[-1.28,2.04,.36,1.72],[2.46,2.04,.36,1.72]];
  for (const [x,y,width,height] of windows) {
    const left=x-width/2, right=x+width/2, top=y+height;
    const edge=(a,b,h)=>[[a,h],[b,h]];
    // Both reveals carry a real stone return to the back of the recess.
    f.ribbon('detail',edge(left,right,y),edge(left,right,top),.44,false,1);
    const trim=width>.5 ? .19 : .127;
    for (const [a,b] of [[left-trim,left],[right,right+trim]]) {
      f.box('trim',(a+b)/2,y,b-a,height,.113,1);
    }
    f.box('trim',x,top,width+2*trim,trim,.097,1);
    f.box('trim',x,y-trim,width+2.7*trim,trim,.078,1);
    if (width>.5) f.box('trim',x,y+.05,.088,height-.07,.295,1);
  }
}

function almeidaGate(g,p) {
  const [offset,depth,z]=portals[p.id];
  const origin=at(g,p).pos([offset,0,z]);
  const centre={...p,x:origin[0],z:origin[2]};
  const f=at(g,centre), a=p.yaw*Math.PI/180, height=p.h-.64, width=8.6;
  for (const sign of sides) {
    const ring=p.rings[0], points=[];
    const edge=([x,z])=>sign*((x-centre.x)*Math.cos(a)+(z-centre.z)*Math.sin(a))-width/2;
    for (const [i,v] of ring.entries()) {
      const u=ring.at(i-1), m=edge(u), n=edge(v);
      if ((m>0)!==(n>0)) points.push(u.map((x,j)=>x+(v[j]-x)*m/(m-n)));
      if (n>0) points.push(v);
    }
    // The approach is along +Z and looks into the long guardhouse returns.
    const faces=p.id===414028326 ? {0:{recess:.56,draw:f=>guardhouseLights(f,sign)}} : {};
    shell(g,ringPart(p,points),height-.16,0,[1,0],faces,null,{palette:ashlar});
  }
  openGate(f,width,depth,height,4.12,height*.435,height*.29);
  f.box('trim',0,height,0,width,.24,depth+.34);
  for (const sign of sides) {
    const end=sign*(depth/2+.11);
    for (const x of [-3.23,3.23]) {
      f.box('trim',x,0,end,.86,height,.39);
      at(g.ranges[1],centre).box('trim',x,height-.55,end,1.19,.47,.45);
    }
    const stoneArms=p.id===414028326 || p.id===491943195;
    if (stoneArms) {
      // The double gateways have a low stone crest over the arch.
      // Cut the shield from the silhouette of the face relief so no
      // extra draw or projection into the actual passage is required.
      const z=end+sign*.122, top=height+.43, ledge=height-.29;
      const pts=[[-1.96,ledge],[-.9,ledge+.21],[-.45,top],
        [.45,top],[.9,ledge+.21],[1.96,ledge],[0,ledge]];
      for (let i=1;i<6;i++){
        const face=[pts[6],pts[i-1],pts[i]].map(([x,y])=>f.pos([x,y,z]));
        if (sign>0) face.reverse();
        g.triangle('trim',...face);
      }
    } else f.profile('trim',[[-1.95,height-.29],[0,height+.5],[1.95,height-.29]],end,.21);
    f.box('trim',0,height-.28,end,width,.25,.35);
    if(stoneArms){
      const y=height*.77, z=end+sign*.112;
      const pts=[[-.42,y+.57],[-.36,y+.15],[0,y],[.36,y+.15],[.42,y+.57]];
      const relief=([x,h])=>f.pos([x,h,z+sign*(x===0?.178:.085)]);
      for(let i=1;i<4;i++){
        const face=[relief(pts[0]),relief(pts[i]),relief(pts[i+1])];
        if(sign<0) face.reverse();
        g.triangle('trim',...face);
      }
    } else at(g.ranges[0],centre).box('detail',0,height*.77,end+sign*.17,.67,.67,.10);
  }
}

function almeida(g,parts) {
  masonry(g,'almeida',0xd3cbbd);
  for (const p of parts) if (p.role==='almeida-gate') almeidaGate(g,p);
  courseShells(g);
  const h=5.5;
  const section=[[2.8,-.85],[2.8,.14],[1.99,.16,'ditch'],[1.79,h-.65],
    [2.08,h-.49,'trim'],[2.05,h-.23,'trim'],[1.84,h+.4851],[1.37,h+.4851,'trim'],
    [.95,h+.11,'bank'],[-.95,h+.11,'bank'],[-1.37,h+.4851,'bank'],[-1.84,h+.4851,'trim'],
    [-2.05,h-.23],[-2.08,h-.49,'trim'],[-1.79,h-.65,'trim'],[-1.99,.16],[-2.8,.14,'ditch'],[-2.8,-.85]];
  const bastions=parts.filter(p=>p.role==='almeida-bastion');
  const graded=[[2.8,-.31],[2.25,.04,'ditch'],[1.79,h-.65],[2.05,h-.23,'trim'],
    [1.56,h+.4851,'trim'],[.98,h+.4851,'bank'],[-.98,h+.4851,'bank'],[-1.56,h+.4851,'bank'],
    [-2.05,h-.23,'trim'],[-1.79,h-.65,'trim'],[-2.25,.04],[-2.8,-.31,'ditch']];
  const profile=bastions.some(p=>p.fittedGround) ? graded : section;
  for (const path of chains(bastions)) wall(g,path,profile,h,false);
  if (!g.surfaces.get('detail')?.positions.length) g.surfaces.delete('detail');
}

function belmonteGate(g,p) {
  const [a,b]=[p.path[2],p.path[4]];
  const dx=b[0]-a[0], dz=b[2]-a[2], width=Math.hypot(dx,dz);
  const co=dx/width, si=dz/width, x=(a[0]+b[0])/2, z=(a[2]+b[2])/2;
  const y=(a[1]+b[1])/2;
  const f=(u,h,d)=>[x+co*u-si*d,y+h,z+si*u+co*d];
  arcade(g,f,{width,depth:.97,bottom:-.35,top:p.h,openings:[[0,2.92,-.35,2.49,1.42]],pointed:false});
  const trim=at(g.ranges[1],{x,y,z,yaw:Math.atan2(dz,dx)*180/Math.PI});
  trim.box('trim',0,4.78,.93,1.17,.77,.24);
}

const trefoil=[[-.5,0],[-.47,.28],[-.35,.49],[-.25,.41],[-.16,.54],[0,1],
  [.16,.54],[.25,.41],[.35,.49],[.47,.28],[.5,0]];

function manuelineFrames(g, f, lights, depth) {
  const front=depth+.076;
  function moulding(a,b,c,d,reach=front,{batch=g,startCap=true,endCap=true}={}) {
    const outline=[a,b,c,d];
    const points=outline.flatMap(([x,y])=>[f(x,y,depth-.012),f(x,y,reach)]);
    const faces=[[1,3,5,7],[0,2,3,1],[4,6,7,5]];
    if (startCap) faces.push([6,0,1,7]);
    if (endCap) faces.push([2,4,5,3]);
    for (const face of faces) quad(batch,'trim',...face.map(index=>points[index]));
  }
  const bar=(a,b,foot,head,reach,options)=>moulding([a,foot],[b,foot],[b,head],[a,head],reach,options);
  const middle={batch:g.ranges[1]};
  for (const [x,width,y,spring,rise,profile] of lights) {
    const left=x-width/2, right=x+width/2;
    const lip=profile ? .20 : .24;
    for (const [a,b] of [[left-lip,left],[right,right+lip]]) bar(a,b,y,spring,front,profile ? undefined : middle);
    if (!profile) {
      bar(left-lip,right+lip,spring+rise,spring+rise+.23,front,middle);
      bar(left-.35,right+.35,y-.20,y,front+.014,middle);
      continue;
    }
    const arch=profile.map(([u,v])=>[x+u*width,spring+v*rise]);
    const rim=profile.map(([u,v])=>[x+u*(width+.38),spring+.125+v*(rise+.18)]);
    for (let i=1;i<arch.length;i++) moulding(arch[i-1],arch[i],rim[i],rim[i-1],front,
      {startCap:i===1,endCap:i===arch.length-1});
  }
  // Two trefoils share a single slender mullion, plinth and stepped crest.
  bar(-.194,.194,3.54,5.61,front+.012);
  bar(-1.92,1.92,3.34,3.55,front+.016);
  bar(-1.71,1.71,3.24,3.36,front,middle);
  moulding([-.58,6.51],[.58,6.51],[.45,7.36],[-.45,7.36],front,middle);
  moulding([-.58,6.48],[.58,6.48],[.36,6.63],[-.36,6.63],front+.014,middle);
}

function belmonte(g,[p]) {
  masonry(g,'belmonte',0xd0cbc1);
  const keep=rectangle(p,-12.6,-21,8.3,8.4);
  tower(g,keep,14.38,1.18);
  const house=rectangle(p,8.7,13.8,13,7.2);
  shell(g,house,9.5,0,[1,0],{},f=> {
    if (f.half>3.8) bays(f,4.8,x=>f.opening(x,4.72,.79,1.88,.59));
  },{palette:ashlar,pointed:true});

  const [,y,z]=p.path[21];
  const centre=(z+p.path[22][2])/2, bottom=y-.35;
  const wallFace=(u,h,d)=>[-21.77-d,bottom+h,centre+u];
  const lights=[[-8.24,2.11,3.53,5.49,.18],[-4.57,2.12,3.53,5.48,.23],[-.83,1.38,3.54,5.62,.83,trefoil],
    [.83,1.38,3.54,5.62,.83,trefoil],[4.57,2.12,3.53,5.48,.23],[8.24,2.11,3.53,5.49,.18]];
  arcade(g,wallFace,{width:23,depth:1.074,bottom:0,top:8.35,pointed:true,
    openings:lights});
  manuelineFrames(g,wallFace,lights,1.074);
  const front=ringPart({...p,y:bottom},[[-22.844,z],[-22.844,p.path[22][2]],
    [-20.696,p.path[22][2]],[-20.696,z]]);
  crown(g,front,8.35,.72,false,[0],2.65);
  // The heraldic surround and its finer relief are visible at different ranges.
  const med=g.ranges[1], close=g.ranges[0];
  med.box('trim',-22.924,bottom+6.82,centre,.028,.38,.77);
  close.box('detail',-22.928,bottom+6.94,centre,.024,.21,.51);
  belmonteGate(g,p);
  courseShells(g);
  curtain(g,p.path.slice(0,3),p.h,1.175);
  curtain(g,p.path.slice(4,22),p.h,1.175);
  curtain(g,p.path.slice(22),p.h,1.175);
}

export const forts24 = {
  'castelo-de-leiria': withRanges(leiria,{materialBatches:true}),
  'fortaleza-de-almeida': withRanges(almeida,{materialBatches:true}),
  'castelo-de-belmonte': withRanges(belmonte,{materialBatches:true}),
};
