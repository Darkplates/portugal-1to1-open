import { at, pathLength, polylinePosition } from './geometry.js';
import { wall } from './fortifications.js';
import { shell, withRanges } from './w344-faces.js';
import { archCurve } from '../geometry.js';
import { quad } from '../lisboa/geometry.js';

const signs = [-1,1];
const up = ([x,y,z],h) => [x,y+h,z];

// Stations include the original bends as well as the architectural bays.
// A shared section at a corner closes both faces without projecting a
// square pier past the surveyed strip.
function alignment(path) {
  const knots = [0];
  for (let i=1;i<path.length;i++) knots.push(knots.at(-1)+pathLength(path.slice(i-1,i+1)));
  const length = knots.at(-1);
  function frame(t) {
    const [x,y,z] = polylinePosition(path,t);
    const a=polylinePosition(path,Math.max(0,t-.01)), b=polylinePosition(path,Math.min(length,t+.01));
    const yaw=Math.atan2(a[2]-b[2],b[0]-a[0]);
    return {y,yaw, point:(h,d)=>[x+d*Math.sin(yaw),h,z+d*Math.cos(yaw)]};
  }
  return {length,knots,frame};
}

function aqueduct(g,p,bay,width,rise) {
  const double=p.role==='pegoes-aqueduct', garden=p.role==='garden-aqueduct';
  const {length,knots,frame}=alignment(p.path);
  const count=garden ? 21 : Math.round(length/bay), pitch=length/count;
  // Sixteen pointed arches over the lowest continuous stretch of the valley.
  const lowerStart=8, lowerEnd=lowerStart+16;
  const piers=Array.from({length:count+1},(_,i)=>frame(i*pitch));
  // Reserve the top of the Coimbra envelope for the baldachin.
  const level=Math.max(...piers.map(f=>f.y))+rise+.7-(garden?2.86:0);
  const lowest=piers.reduce((a,b)=>a.y<b.y?a:b);
  const line=f=>double||garden ? level : f.y+rise;
  const leg=width*(garden ? .95 : .68);
  const [fine,mid]=g.ranges;
  const segments=[6,10,12,16][g.quality];
  for (let i=0;i<count;i++) {
    const a=piers[i], b=piers[i+1], top=(line(a)+line(b))/2;
    const floor=Math.max(a.y,b.y), high=double && i>=lowerStart && i<lowerEnd;
    const upperRise=Math.min((top-floor)*.72,bay*.47,top-floor-1.08);
    const lowerSpring=floor+(top-floor-8.3)*.47;
    const cuts=knots.filter(t=>t>i*pitch && t<(i+1)*pitch);
    // Intrados, spandrels and channel form one continuous section. The
    // lower pointed storey at Pegoes has its own wider imposts.
    function vault(lower) {
      const r=lower ? top-8.3-lowerSpring-.76 : upperRise;
      const span=pitch-leg, half=width/2+(lower ? .325 : 0);
      const curve=archCurve(span,r,lower,segments).map(([x,y])=>[x+pitch/2,y]);
      const profile=[[0,0],...curve,[pitch,0]];
      for (const t of cuts) {
        const x=t-i*pitch, j=profile.findIndex(q=>q[0]>x);
        if (j<1) continue;
        const [u,v]=profile[j-1], [w,h]=profile[j];
        if (Math.min(x-u,w-x)>.001) profile.splice(j,0,[x,v+(h-v)*(x-u)/(w-u)]);
      }
      const sections=profile.map(([x,y])=>{
        const f=frame(i*pitch+x);
        const cap=line(a)+(line(b)-line(a))*x/pitch-(lower?8.3:0);
        const intrados=cap-r-.76+y;
        return {x,base:d=>f.point(intrados,d), top:d=>f.point(cap,d),
          rim:(d,h)=>f.point(intrados+h,d)};
      });
      // Close the free ends where the vault meets open air.
      const first=sections[0],last=sections.at(-1);
      if(i===(lower ? lowerStart : 0)) g.quad('stone',first.base(-half),first.base(half),first.top(half),first.top(-half));
      if(i===(lower ? lowerEnd-1 : count-1)) g.quad('stone',last.base(half),last.base(-half),last.top(-half),last.top(half));
      for(let j=1;j<sections.length;j++) {
        const l=sections[j-1], u=sections[j];
        g.quad('stone',l.base(-half),u.base(-half),u.base(half),l.base(half));
        if(lower) g.quad('trim',l.top(half),u.top(half),u.top(-half),l.top(-half));
        for(const s of signs) {
          const [v,w]=s>0?[l,u]:[u,l], d=s*half;
          g.quad('stone',v.base(d),w.base(d),w.top(d),v.top(d));
          const e=d+s*.067;
          const key=Math.abs((l.x+u.x)/2-pitch/2)<span/segments*.51;
          const h=key ? .68 : lower ? .54 : .41;
          quad(mid,key?'detail':'trim',v.base(e),w.base(e),w.rim(e,h),v.rim(e,h));
          quad(mid,'trim',v.base(d),w.base(d),w.base(e),v.base(e));
          quad(mid,'trim',v.rim(e,h),w.rim(e,h),w.rim(d,h),v.rim(d,h));
        }
      }
    }
    if(high) vault(true);
    vault(false);
    const stations=[i*pitch,...cuts,(i+1)*pitch];
    // The local vertical is independent of bearing. Preserve the old
    // measured crests above the spandrels along the entire run.
    const crest=double ? 1.025 : garden ? .6035 : .8365;
    const edge=width/2+.067;
    const channel=stations.map(t=>{
      const f=frame(t), y=line(a)+(line(b)-line(a))*(t/pitch-i);
      return (d,h)=>f.point(y+h,d);
    });
    for(let j=1;j<channel.length;j++) {
      const l=channel[j-1],r=channel[j];
      g.quad('trim',l(edge,crest),r(edge,crest),r(-edge,crest),l(-edge,crest));
      for(const s of signs) {
        const [u,v]=s>0?[l,r]:[r,l], d=s*edge;
        g.quad('trim',u(d,0),v(d,0),v(d,crest),u(d,crest));
        g.quad('trim',u(d-s*.067,0),v(d-s*.067,0),v(d,0),u(d,0));
        quad(fine,'stone',u(d,.16),v(d,.16),v(d+s*.022,.3),u(d+s*.022,.3));
      }
    }
    for(const [f,s] of [[channel[0],-1],[channel.at(-1),1]]) {
      if(s<0? i!==0 : i!==count-1) continue;
      const d=s*edge;
      g.quad('trim',f(d,0),f(-d,0),f(-d,crest),f(d,crest));
    }
    for(const [f,s] of [[a,1],[b,-1]]) {
      // Retain the former foundation datum under the lowest pier.
      const base=garden && f===lowest ? -.9288 : f.y-.45, spring=line(f)-upperRise-.76;
      const block=(batch,key,y,h,w,d)=>{
        const [x,,z]=f.point(y,0);
        batch.box(key,x+s*w*.5*Math.cos(f.yaw),y,z-s*w*.5*Math.sin(f.yaw),w,h,d,f.yaw);
      };
      function support(y,end,d) {
        block(g,'stone',y,end-y+.24,leg*.51,d);
        block(mid,'trim',end-.29,.32,leg*.65,d+.16);
        block(fine,'stone',end-.46,.18,leg*.59,d+.09);
        if(end-y>1.8) block(g,'trim',y,.75,leg*.63,d+.14);
      }
      if(high) support(base,lowerSpring,width+.65);
      support(high?top-8.34:base,spring,width);
    }
    if (garden && i===0) {
      // Honour arch. The relief sits below the fixed channel datum.
      const f=frame((i+.5)*pitch);
      const crown=top+crest;
      const position=(x,d,y)=>[f.point(y,d)[0]+x*Math.cos(f.yaw),y,f.point(y,d)[2]-x*Math.sin(f.yaw)];
      g.box('trim',...position(0,0,crown-.04),2.37,.25,1.98,f.yaw);
      for(const s of signs) for(const t of signs)
        g.cylinder('stone',...position(.72*s,.61*t,crown+.2),.15,1.38,8);
      g.box('trim',...position(0,0,crown+1.55),2.05,.22,1.94,f.yaw);
      g.lathe('stone',...position(0,0,crown+1.77),[[.95,0],[.84,.36],[.54,.59],[.21,.71]],16);
      g.cylinder('trim',...position(0,0,crown+2.47),.22,.39,10,.66);
      for(const s of signs) {
        const face=(batch,key,y,w,h,d)=>batch.box(key,...f.point(top+y,s*(width/2-.05)),w,h,d,f.yaw);
        face(g,'trim',-1.42,2.1,1.52,.23);
        face(mid,'detail',-1.26,.94,1.16,.31);
        face(fine,'trim',-1.1,.39,.82,.39);
        face(mid,'trim',-.23,2.42,.3,.45);
      }
    }
  }
  if(double) for(const f of [piers[0],piers.at(-1)]) {
    const [x,y,z]=f.point(f.y,0);
    g.cylinder('stone',x,y,z,2.2,4.5,16);
    g.cylinder('trim',x,y+4.12,z,2.27,.38,16);
    g.lathe('trim',x,y+4.5,z,Array.from({length:7},(_,i)=>[2.28*Math.cos(i*Math.PI/12),1.3*Math.sin(i*Math.PI/12)]),16);
  }
}

// Preserve each deck sample. Each diagonal ends at a post, including
// where a landing interrupts a flight. The walking surface is baked.
function crossing(g,p) {
  const ties=p.role==='ribbon-bridge', half=ties?1.4:1.225;
  const path=p.deckPath.map(q=>up(q,.11)), {frame,length}=alignment(path);
  const [fine,mid]=g.ranges;
  for(const s of signs) {
    const rail=path.map(([,y],i)=>frame(pathLength(path.slice(0,i+1))).point(y,s*half));
    g.chain('stone',rail,.24,.18);
    g.chain('detail',rail.map(q=>up(q,p.h)),.09);
    mid.chain('detail',rail.map(q=>up(q,p.h*.55)),.064);
    for(let i=1;i<rail.length;i++){
      const segment=rail.slice(i-1,i+1), span=pathLength(segment);
      const n=Math.ceil(span/(g.quality>1?1.26:1.68));
      for(let j=0;j<=n;j++){
        const a=polylinePosition(segment,j*span/n);
        if(j || i===1) g.box('detail',...a,.1,p.h,.1);
        if(!j) continue;
        const b=polylinePosition(segment,(j-1)*span/n);
        mid.beam('detail',up(b,.08),up(a,p.h*.55),.062);
        fine.beam('detail',up(a,.08),up(b,p.h*.55),.05);
        if(!ties) {
          for(const t of [.33,.67]){
            const q=polylinePosition(segment,(j-t)*span/n);
            fine.box('detail',...up(q,p.h*.55),.048,p.h*.45,.048);
          }
          continue;
        }
        // Knots clip into the continuous upper rail. Two loose ends
        // spread downwards, with a shorter folded loop at close range.
        for(let k=0;k<4;k++){
          const q=up(polylinePosition(segment,(j-(k+.5)/4)*span/n),p.h);
          const h=.29+.13*Math.sin(j*23+k*11), key=(k+j)%2?'trim':'roof';
          mid.beam(key,q,[q[0],q[1]-h,q[2]],.145,.083);
          fine.beam(key,q,[q[0]+.09,q[1]-h*.82,q[2]+s*.04],.078,.081);
        }
      }
    }
  }
  for(const f of [frame(0),frame(length)]){
    g.box('stone',...f.point(f.y-1.2,0),.82,1.19,2*half,f.yaw);
    mid.box('detail',...f.point(f.y-.32,0),.84,.19,2*half+.14,f.yaw);
  }
}

function lookout(g,p) {
  const f=at(g,p), mid=at(g.ranges[1],p), fine=at(g.ranges[0],p);
  f.cylinder('stone',0,-.18,0,.26,.38,12,.87);
  f.cylinder('detail',0,.17,0,.1,.76,12);
  mid.cylinder('trim',0,.74,0,.15,.23,12);
  f.box('detail',0,.9,0,.32,.17,.22);
  for(const s of signs) {
    f.beam('detail',[s*.093,.98,-.21],[s*.093,1.09,.36],.147,.147,true);
    fine.beam('trim',[s*.093,1.07,.27],[s*.093,1.09,.36],.163,.163,true);
  }
}

function terrace(g,p,models) {
  models[p.role](g,p);
  for(let i=1;i<p.path.length;i++){
    const path=p.path.slice(i-1,i+1), {length,frame}=alignment(path);
    const count=Math.ceil(length/2.5);
    for(let j=0;j<count;j++){
      const t=(j+.5)*length/count,f=frame(t);
      g.ranges[1].box('trim',...f.point(f.y+.12,0),.24,.84,.69,f.yaw);
      for(const s of signs) {
        const a=frame(j*length/count), b=frame((j+1)*length/count);
        g.ranges[0].beam('detail',a.point(a.y+.825,s*.278),b.point(b.y+.825,s*.278),.055,.055);
      }
    }
  }
}

function rampart(g,p,width,h=p.h) {
  // Retain full width at grade, then step back to leave room for the moulding.
  wall(g,p.path,.57,{width,crenellated:false});
  wall(g,p.path.map(q=>up(q,.91)),h-.91,{width:width-.16,crenellated:false});
  const {length,frame}=alignment(p.path);
  const spacing=[3.2,2.5,2.15,1.7][g.quality];
  // The two sides of the chemin de ronde share the same ground sample.
  // Sink each merlon into the sloped walk and split the inner course off
  // at distance. Arrow loops face away from the centre of the walk.
  for(let t=.55,j=0;t<length-.55;t+=spacing,j++) {
    const f=frame(t), y=f.y+h;
    for(const s of signs) {
      if(s>0 && j%2) continue;
      const d=s*Math.min(width*.29,Math.sqrt((width/2)**2-.54**2)-.29), batch=s<0?g:g.ranges[1];
      batch.box('stone',...f.point(y-.32,d),1.08,s<0?1.07:.96,.56,f.yaw);
      if(j%6 || s>0) continue;
      g.ranges[0].box('detail',...f.point(y+.06,d-.273),.14,.47,.06,f.yaw);
      g.ranges[0].box('trim',...f.point(y+.54,d-.266),.42,.14,.12,f.yaw);
    }
  }
  for(let i=1;i<p.path.length;i++){
    const path=p.path.slice(i-1,i+1), run=alignment(path);
    if(run.length<.05) continue;
    const a=run.frame(0),b=run.frame(run.length);
    for(const s of signs){
      const d=s*width/2;
      const [u,v]=s>0?[a,b]:[b,a];
      // String course projects from the recessed curtain.
      const key='trim',y0=-.62,y1=-.36;
      const point=(f,y)=>f.point(f.y+h+y,d);
      const back=(f,y)=>f.point(f.y+h+y,d-s*.09);
      quad(g.ranges[1],key,back(u,y0),back(v,y0),point(v,y0),point(u,y0));
      quad(g.ranges[1],key,point(u,y1),point(v,y1),back(v,y1),back(u,y1));
      quad(g.ranges[1],key,point(u,y0),point(v,y0),point(v,y1),point(u,y1));
    }
  }
}

function castle(g,p,models) {
  if(p.role==='wall') return rampart(g,p,2.2);
  if(p.role==='town-gate') {
    models[p.role](g,p);
    const f=at(g,p), mid=at(g.ranges[1],p);
    for(const s of signs){
      f.box('trim',0,7.88,s*2.15,7,.46,.2);
      mid.box('detail',0,5.09,s*2.19,1.16,1.89,.12);
      mid.box('trim',0,6.93,s*2.17,1.57,.28,.16);
    }
    return;
  }
  rampart(g,p,3,7);
  // Palace set back from the southern curtain, inside the irregular keep.
  shell(g,{rings:[[[-9,0],[16,0],[16,9],[-9,9]]],y:0},10.8,2.68,[1,0],{},f=>{
    const n=f.half>6?4:1;
    for(let i=0;i<n;i++) {
      const x=(i-(n-1)/2)*5.42;
      f.opening(x,.58,1.23,2.54,.8,true);
      for(const s of signs) f.opening(x+s*.69,6.09,1.05,1.96,.79,false,true);
      f.box('trim',x,5.71,3.41,.34,.045,1);
      f.box('trim',x,9.17,3.15,.22,.07,1);
    }
    f.box('trim',0,10.19,f.half*2,.34,.06);
  },{pointed:true});
  for(const [x,z,r,h] of [[-8,7.9,3.42,14],[12,9.1,3.77,15],[2.65,-13.7,2.28,11.8]]) {
    g.cylinder('stone',x,0,z,r,h-1,20,.94);
    g.cylinder('trim',x,h-1.66,z,r,.61,20);
    g.cylinder('stone',x,h-1.07,z,r*.995,.14,20);
    for(let j=0;j<12;j++){
      const a=j*Math.PI/6;
      const place=(batch,key,y,w,height,d,rad)=>batch.box(key,x+Math.sin(a)*rad,y,z+Math.cos(a)*rad,w,height,d,a);
      place(g,'stone',h-1,.28*r,1,.54,r-.36);
      place(g.ranges[1],'stone',h-2.14,.38,.54,.35,r-.17);
      if(j%2===0) place(g.ranges[0],'detail',h-4.77,.23,1.54,.18,r*.96);
    }
  }
}

const courts={
  'roman-villa':[23,24.7], 'roman-house':[32,34],
  'roman-forum':[44,28], 'roman-baths':[29,35]
};

function ruins(g,p,models) {
  if(!courts[p.role]) return models[p.role](g,p);
  const [w,d]=courts[p.role], f=at(g,p), mid=at(g.ranges[1],p), fine=at(g.ranges[0],p);
  const baths=p.role==='roman-baths', forum=p.role==='roman-forum', house=p.role==='roman-house';
  const nx=forum?10:6;
  f.box('trim',0,0,0,w,.09,d);
  for(const s of signs) {
    // Uneven wall stubs, central thresholds and separate back rooms.
    f.box('stone',s*w/2,0,0,.7,p.h,d);
    for(const k of signs) {
      f.box('stone',k*(w+3)/4,0,s*d/2,(w-3)/2,p.h*.74,.7);
      mid.box('stone',s*w*.39,0,k*d*.21,w*.22,p.h*.58,.56);
    }
    for(let i=0;i<=nx;i++){
      const x=(i/nx-.5)*w*.65, z=s*d*.254;
      if(!baths){
        const h=p.h*((i+s)%3===0 ? .49 : 1);
        f.box('stone',x,.08,z,.9,.27,.9);
        f.cylinder('stone',x,.33,z,.316,h-.33,10,.89);
        mid.box('stone',x,h-.15,z,.76,.15,.76);
        // Ember s0 r54: a dressed plinth slab under every column
        // base along the villa, house and forum colonnades, and a
        // wider abacus slab on the full-height forum columns.
        mid.box('stone',x,.02,z,1.3,.1,1.3);
        if(forum) fine.box('trim',x,h-.3,z,1.04,.12,1.04);
      }
      if(!forum) f.box('stone',x,.07,s*d*.393,.49,p.h*.62,d*.21);
    }
    if(baths) {
      const z=s*d*.18;
      f.box('stone',0,.08,z,14,.62,9);
      f.box('detail',0,.7,z,12.76,.08,7.86);
      for(const k of signs) mid.box('stone',k*7.71,.08,z,1.52,.38,9);
      for(let j=0;j<7;j++) fine.box('trim',0,.77,z+j-3,12.6,.035,.07);
      // Ember s0 r54: raised trim coping along both long edges of
      // each bath pool, with dressed end slabs closing the rim.
      for(const k of signs){
        mid.box('stone',0,.72,z+k*4.35,13.6,.14,.62);
        mid.box('stone',k*6.55,.72,z,.62,.14,8.1);
      }
    } else if(!forum) {
      f.box('roof',0,.09,s*d*.162,w*.56,.08,d*.103);
      for(let i=-4;i<=4;i++) fine.box('stone',i*w*.059,.17,s*d*.162,1,.04,1,Math.PI/4);
      // Ember s0 r54: trim borders framing the impluvium mosaic
      // fields of the villa and the Casa das Figuras cage.
      for(const k of signs) fine.box('trim',0,.17,s*d*.162+k*d*.062,w*.58,.05,.2);
    } else {
      // Ember s0 r54: fallen architrave blocks lying beside the
      // forum colonnade, as excavated along the north and south
      // porticoes of the forum court.
      f.box('stone',-w*.14,.09,s*d*.305,w*.3,.32,.55);
      f.box('stone',w*.16,.09,s*d*.305,w*.24,.28,.5);
    }
  }
  if(forum) {
    for(let i=0;i<4;i++) f.box('stone',-w*.314,.09+i*.21,0,11-i, .21,12-i);
    for(const s of signs) mid.box('stone',s*w*.329,.09,0,.68,.2,d*.48);
    for(let i=-4;i<=4;i++) fine.box('stone',i*2.35,.09,0,.064,.03,12);
  } else if(!baths) {
    for(let i=-1;i<=1;i++) {
      const x=i*w*.16;
      f.cylinder('stone',x,.09,0,house?2.54:1.75,.28,16);
      mid.cylinder('detail',x,.37,0,house?2.11:1.38,.05,16);
      fine.cylinder('stone',x,.42,0,.26,.27,10);
    }
  }
}

export function quality18(models) {
  const compose=build=>withRanges((g,parts)=>{
    for(const p of parts) {
      if(p.role==='reference') continue;
      if(p.role==='lookout') lookout(g,p);
      else build(g,p,models);
    }
  });
  return {
    'miradouro-do-sitio-da-nazare':compose(terrace),
    'portas-do-sol-santarem':compose((g,p)=>rampart(g,p,1.95)),
    'castelo-e-muralhas-de-obidos':compose(castle),
    'pontes-do-forum-aveiro':compose(crossing),
    'aqueduto-dos-pegoes':compose((g,p)=>aqueduct(g,p,10.1,2.23,7.2)),
    conimbriga:compose(ruins),
    'aqueduto-de-sao-sebastiao':compose((g,p)=>aqueduct(g,p,15.4,2.05,4.7)),
    'aqueduto-da-usseira':compose((g,p)=>aqueduct(g,p,8.7,2.15,9))
  };
}
