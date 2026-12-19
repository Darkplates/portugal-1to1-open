import { fortFootings } from './rampart-surveys.js';
import { masonry, pane, bay } from './frontages.js';
import { edgeFrame } from './civic.js';
import { shell, range } from './w346-rebuilt.js';
import { turned } from './w346-models.js';
import { crossAt } from './parish-fronts.js';
import { roof } from './w346-coast.js';

const stone='basalt', lime='white', trim='trim', tile='tile';
export const sites18={
  'teleferico-funchal-monte':[stations,['iron','blue','glass',lime]],
  'vila-baleira-igreja-e-largo':[piedade,[lime,trim,tile,'dark']],
  'fortaleza-do-pico':[pico,[stone,lime,'dark',tile]],
  'capela-dos-milagres-machico':[milagres,[lime,tile,stone,'dark']],
  'forte-de-nossa-senhora-do-amparo':[amparo,[lime,'concrete','ochre','dark',tile]],
};

const axis=(p,i)=>edgeFrame(p.rings[0],i,i+1);
const face=(b,a,d)=>b.face({at:(x,y,t)=>a.at(x,y,t-d)});
const world=b=>b.face({at:(x,y,t)=>[x,y,-t]});
const place=(a,x,d)=>{
  const [u,,v]=a.at(x,0,-d);
  return [u,v];
};
function rectangle(x,z,w,d) {
  return {rings:[[[x-w,z+d],[x+w,z+d],[x+w,z-d],[x-w,z-d]]]};
}

// Continuous recessed glazing between piers. The top course stays solid.
function glazing(f,w,y,h,n,depth,wall,frame) {
  const pitch=2*w/n;
  for(let j=0;j<n;j++) {
    const l=-w+j*pitch,r=l+pitch,a=l+pitch*.09,c=r-pitch*.09;
    f.rect(wall,l,a,y,h);
    pane(f,a,c,y,h,depth,frame,false,false);
    f.rect(wall,c,r,y,h);
  }
}

function stations(g,{parts,cable},entry,tier) {
  const b=masonry(g,'glass');
  for(const p of parts) {
    const lower=p.role==='lower', y=p.y,h=y+(lower?8.35:6.48);
    const [x,z]=lower?cable[0]:cable.at(-1);
    const saddle=cable[0][2]+8+(lower?0:entry.heightM);
    for(const s of [-1,1]) {
      const support=rectangle(x+s*2.75,z+(lower ? .81:-.81),.42,.39);
      shell(b,support,h,saddle+.15,'iron',(f,i,w)=>{
        f.rect('iron',-w,w,h,saddle-.13);
        f.rect('blue',-w,w,saddle-.13,saddle+.15);
      });
    }
    // The LOD anchor is at the waterfront, so Monte must retain glazing
    // even when the camera is three kilometres from the lower station.
    const line=lower?[20,21]:[9,10];
    shell(b,p,y-.5,h,'iron',(f,i,w,base)=>{
      const cable=line.includes(i);
      if(!cable && (w<1.38 || (tier===2 && lower))) return f.rect(lime,-w,w,base,h);
      f.rect('iron',-w,w,base,y+.51);
      f.rect('blue',-w,w,h-.39,h);
      if(!cable) f.rect(lime,-w,w,y+.51,y+1.89);
      glazing(f,w,cable?y+.51:y+1.89,h-.39,tier===2?1:Math.ceil(w/(tier?4:2.1)),
        tier?0:.32,cable?'iron':lime,'iron');
    });
    // The glazed upper machinery hall sits inside the surveyed station.
    const hall=lower?rectangle(2,-.18,11.6,9.96):rectangle(190.8,-3143.6,6.83,11.8);
    const top=y+(lower?10:8);
    shell(b,hall,h,top,'iron',(f,i,w)=>{
      if(tier===2 && lower) return f.rect(lime,-w,w,h,top);
      glazing(f,w,h,top-.31,tier===2?1:Math.ceil(w/(tier?4:2)),tier?0:.13,'iron','iron');
      f.rect(lime,-w,w,top-.31,top);
    });
  }
  b.finish();
}

// Solid triangular end with a narrow stone coping and a closed rear face.
function gable(b,a,w,y,h,m) {
  const f=face(b,a,.035);
  for(const s of [-1,1]) {
    const l=s<0?-w:0,r=l+w,p=s<0?y:h,q=s<0?h:y;
    f.triangle(lime,[l,y],[r,y],[0,h]);
    f.triangle(lime,[r,y,.36],[l,y,.36],[0,h,.36]);
    f.quad(m,[l,p],[r,q],[r,q+.22],[l,p+.22]);
    f.quad(m,[r,q,.36],[l,p,.36],[l,p+.22,.36],[r,q+.22,.36]);
    f.quad(m,[l,p+.22],[r,q+.22],[r,q+.22,.36],[l,p+.22,.36]);
    const d=s<0 ? .36:0;
    f.quad(m,[s*w,y,d],[s*w,y,.36-d],[s*w,y+.22,.36-d],[s*w,y+.22,d]);
  }
}

function piedade(g,{parts},entry,tier) {
  const [p,square,...rest]=parts,b=masonry(g),a=axis(p,14);
  shell(b,p,-1.2,9.84,tile,(f,i,w,y,h)=>{
    if(i!==14 && (w<1.52 || tier===2)) return f.rect(lime,-w,w,y,h);
    f.rect(trim,-w,w,y,.33);
    f.rect(trim,-w,w,h-.35,h);
    if(i===14) {
      bay(f,{wall:lime,stone:trim},-w,w,.33,5.17,true,!tier,false,tier!==2);
      bay(f,{wall:lime,stone:trim},-w,w,5.17,h-.35,false,!tier);
    } else {
      const n=Math.ceil(w/3.95);
      for(let j=0;j<n;j++) bay(f,{wall:lime,stone:trim},w*(2*j/n-1),w*(2*(j+1)/n-1),
        .33,h-.35,false,!tier && w>3);
    }
  });
  range(b,p,14,-4,4,.02,28.28,9.84,12.76);
  range(b,p,19,-1.27,1.27,.1,3.8,9.84,11.2);
  gable(b,a,4,9.84,12.93,trim);
  crossAt(face(b,a,.12),trim,0,12.96,1.08);
  const t=axis(p,15), ring=[[-2,.08],[2,.08],[2,4.08],[-2,4.08]].map(([x,d])=>place(t,x,d));
  shell(b,{rings:[ring]},9.84,14.61,trim,(f,i,w,y,h)=>{
    f.rect(lime,-w,w,y,10.89);
    f.rect(trim,-w,w,10.89,11.19);
    bay(f,{wall:lime,stone:trim},-w,w,11.19,h-.31,false,!tier,false,!tier);
    f.rect(trim,-w,w,h-.31,h);
  });
  const [x,z]=place(t,0,2.08);
  turned(b,x,z,8,[[14.61,1.94],[16.36,.27,tile],[16.4,0,trim]]);
  crossAt(face(b,t,2.02),trim,0,16.3,entry.heightM-16.3);

  // The mapped square and garden beds are separate from the church.
  shell(b,square,square.y-.45,square.y+.06,trim,(f,i,w,y,h)=>f.rect(trim,-w,w,y,h));
  const f=world(b);
  for(const garden of rest.filter(p=>p.role==='garden')) {
    const {y,z}=garden,x=garden.x-(garden===rest[1]?2.1:0);
    for(const offset of [-2,2]) {
      const n=[9,6,4][tier],top=y+4.3;
      turned(b,x,z+offset,tier?5:8,[[y-.4,.19],[top,.13,trim],[top+.08,0,trim]]);
      const p=(a,r,h)=>[x+r*Math.cos(a),top+h,z+offset-r*Math.sin(a)];
      for(let i=0;i<n;i++) {
        const a=i*Math.PI*2/n;
        const base=p(a,0,0),tip=p(a,2.07,-.46),mid=p(a,1,.42);
        for(const s of [-1,1]) {
          const side=p(a+s*.32,1,.19);
          const [l,r]=s===1?[mid,side]:[side,mid];
          f.triangle('dark',base,l,r);
          f.triangle('dark',r,l,tip);
        }
      }
    }
  }
  const path=rest.at(-1).path;
  const stair=edgeFrame(path,0,1);
  for(let j=0;j<4;j++) {
    const h=path[0][2]+(path[1][2]-path[0][2])*(j+1)/4;
    const ring=[[-stair.w/2,0],[stair.w/2,0],[stair.w/2,.32],[-stair.w/2,.32]]
      .map(([u,d])=>place(stair,u,d+.32*j-.64));
    shell(b,{rings:[ring]},h-.6,h,trim,(f,i,w,y,h)=>f.rect(lime,-w,w,y,h));
  }
  b.finish();
}

// A masonry strip follows every surveyed corner, including the re-entrant
// angles. The coping and each merlon share the strip's exact slope.
function enclosure(b,p,level,deck,wall,cap,tier,gate,scale) {
  const ring=p.rings[0], f=world(b);
  const lip=ring.map(([x,z],i)=>{
    if(gate>=0) return [x*scale,z*scale];
    // Follow the inward bisector at each bastion instead of scaling
    // through the re-entrant corners of this non-star-shaped plan.
    const a=axis(p,(i+ring.length-1)%ring.length),c=axis(p,i);
    const dx=-Math.sin(a.yaw)-Math.sin(c.yaw);
    const dz=-Math.cos(a.yaw)-Math.cos(c.yaw);
    const d=1.36/Math.hypot(dx,dz);
    return [x+dx*d,z+dz*d];
  });
  for(let i=0;i<ring.length;i++) {
    const j=(i+1)%ring.length, a=axis(p,i),w=a.w/2;
    const side=b.face(a),lower=k=>p.foot??ring[k][2]-1.4;
    const edge=(k,h)=>[ring[k][0],h,ring[k][1]];
    const inside=(k,h)=>[lip[k][0],h,lip[k][1]];
    const profile=gate<0 ? fortFootings['fortaleza-do-pico'][0][i] : undefined;
    if(i===gate) {
      const l=-2.31,r=2.31;
      side.rect(lime,-w,w,p.foot,.05);
      side.rect(lime,-w,l,.05,4.14);
      side.rect(lime,r,w,.05,4.14);
      bay(side,{wall:lime,stone:cap},l,r,.05,3.36,true,true,false,true);
      side.triangle(cap,[l,3.36],[r,3.36],[0,4.14]);
      side.triangle(lime,[l,3.36],[0,4.14],[l,4.14]);
      side.triangle(lime,[0,4.14],[r,3.36],[r,4.14]);
      side.rect(lime,-w,w,4.14,level-.31);
    } else {
      const [l,r,t,y]=profile??[lower(i),lower(j)];
      if(t===undefined) side.quad(wall,[-w,l],[w,r],[w,level-.31],[-w,level-.31]);
      else {
        const joint=[(2*t-1)*w,y],a=[-w,level],b=[w,level];
        side.triangle(wall,[-w,l],joint,a);
        side.triangle(wall,joint,b,a);
        side.triangle(wall,joint,[w,r],b);
      }
    }
    if(profile?.length!==4) side.rect(cap,-w,w,level-.31,level);
    f.quad(wall,inside(j,deck),inside(i,deck),inside(i,level),inside(j,level));
    const steps=tier===2?0:Math.floor(2*w/(tier?5.4:3.26));
    const at=(t,s,h)=>{
      const u=k=>(ring[i][k]*(1-t)+ring[j][k]*t)*(1-s)+(lip[i][k]*(1-t)+lip[j][k]*t)*s;
      return [u(0),h,u(1)];
    };
    if(!steps) f.quad(cap,edge(i,level),edge(j,level),inside(j,level),inside(i,level));
    for(let k=0;k<steps;k++) {
      const start=k/steps,l=(k+.21)/steps,r=(k+.79)/steps,end=(k+1)/steps;
      const panel=(a,c,h)=>f.quad(cap,at(a,0,h),at(c,0,h),at(c,1,h),at(a,1,h));
      panel(start,l,level);
      panel(r,end,level);
      const high=level+(gate<0 ? .83:.55);
      panel(l,r,high);
      for(const [a,c,u,v] of [[l,0,r,0],[r,0,r,1],[r,1,l,1],[l,1,l,0]])
        f.quad(wall,at(a,c,level),at(u,v,level),at(u,v,high),at(a,c,high));
    }
  }
  return lip;
}

function pico(g,{parts:{main}},entry,tier) {
  const b=masonry(g);
  const inner=enclosure(b,main,8.1,6.91,stone,lime,tier,-1,.91);
  roof(b,[inner],()=>6.91,stone);
  for(const [x,z] of [[-36,-22.9],[-17,33.38],[34.6,26.06],[15.68,-35.92]]) {
    const n=[12,8,6][tier];
    turned(b,x,z,n,[[6.91,.54],[8.29,1.03,stone],[8.57,.96,lime]]);
    const ring=Array.from({length:n},(_,i)=>[x+.96*Math.cos(i*2*Math.PI/n),z-.96*Math.sin(i*2*Math.PI/n)]);
    for(let i=0;i<n;i++) {
      const a=edgeFrame(ring,i,i+1),f=b.face(a),w=a.w/2;
      if(i%(n/2)!==0 || tier===2) f.rect(lime,-w,w,8.57,10.11);
      else {
        f.rect(lime,-w,w,8.57,9.03);
        f.rect(lime,-w,w,9.57,10.11);
        f.rect(lime,-w,-.115,9.03,9.57);
        f.rect(lime,.115,w,9.03,9.57);
        pane(f,-.115,.115,9.03,9.57,tier?0:.19,stone,false,false);
      }
    }
    turned(b,x,z,n,[[10.11,.96],[10.34,1.06,stone],[11.03,0,stone]]);
  }
  const barracks=rectangle(4.9,-1.62,6.16,12.26);
  shell(b,barracks,6.91,12.39,tile,(f,i,w,y,h)=>{
    f.rect(stone,-w,w,y,8.18);
    f.rect(stone,-w,w,h-.29,h);
    const n=i%2?5:3;
    for(let j=0;j<n;j++)
      bay(f,{wall:lime,stone},w*(2*j/n-1),w*(2*(j+1)/n-1),8.18,h-.29,i%2===0&&j===1,!tier);
  });
  range(b,barracks,0,-6.16,6.16,0,24.52,12.39,entry.heightM);
  b.finish();
}

// Keep named components available to the Machico inspection tools.
function finishNamed(g,b,names) {
  const start=g.group.children.length;
  b.finish();
  for(const mesh of g.group.children.slice(start)) {
    const name=names[mesh.material.name.split('.').at(-1)];
    if(name) mesh.name=name;
  }
}

function amparo(g,{parts:{fort}},entry,tier) {
  const b=masonry(g), lip=enclosure(b,fort,4.62,3.55,lime,'ochre',tier,5,.91);
  roof(b,[lip],()=>3.55,'concrete');
  finishNamed(g,b,{white:'Triangular fort walls',concrete:'Fort terreplein',ochre:'Yellow wall coping',dark:'Landward arms gate'});
  const ranges=masonry(g);
  for(const [x,z] of [[-1.5,-3.2],[4.1,-10]]) {
    const house=rectangle(x,z,2.5,1.725);
    shell(ranges,house,3.55,5.93,tile,(f,i,w,y,h)=>{
      if(i && (tier || i!==2)) f.rect(lime,-w,w,y,h);
      else bay(f,{wall:lime,stone:'ochre'},-w,w,y,h,!i,!tier);
    });
    range(ranges,house,0,-2.5,2.5,0,3.45,5.93,entry.heightM);
  }
  ranges.finish();
}

function milagres(g,{parts:{chapel}},entry,tier) {
  const b=masonry(g), a=axis(chapel,0),w=a.w/2;
  shell(b,chapel,chapel.foot,6.3,tile,(f,i,w,y,h)=>{
    f.rect(stone,-w,w,y,.03);
    if(!i) {
      for(const s of [-1,1]) {
        f.rect(stone,s<0?-w:w-.4,s<0?-w+.4:w,.03,h);
        f.rect(lime,s<0?-w+.4:1.55,s<0?-1.55:w-.4,.03,h);
      }
    } else if(tier===2 || w<1.6) f.rect(lime,-w,w,.03,h);
    else {
      const n=Math.ceil(w/3.36);
      for(let j=0;j<n;j++) bay(f,{wall:lime,stone},w*(2*j/n-1),w*(2*(j+1)/n-1),.03,h,false,!tier);
    }
  });
  const door=b.face(a),depth=tier===2 ? .1:.38;
  // Pointed arch and sloping stone reveals meet the recessed timber leaf.
  for(const sign of [-1,1]) {
    const l=sign<0?-1.55:1.24,r=l+.31;
    door.rect(lime,l,r,.03,3.76);
    const side=sign*1.24;
    door.triangle(stone,[sign<0?side:.96,2.12],[sign<0?-.96:side,2.12],[side,2.42]);
    door.rect(stone,sign<0?-1.24:.96,sign<0?-.96:1.24,.03,2.12);
    const x=sign*.96,d=sign<0?0:depth;
    door.quad(stone,[x,.03,d],[x,.03,depth-d],[x,2.12,depth-d],[x,2.12,d]);
  }
  door.rect('dark',-.96,.96,.03,2.08,depth);
  door.quad(stone,[-.96,.03],[.96,.03],[.96,.03,depth],[-.96,.03,depth]);
  const count=[12,8,4][tier];
  for(let j=0;j<count;j++) {
    const t=j/count*2-1,u=(j+1)/count*2-1, h=t=>2.12+1.18*(1-Math.abs(t))**.72;
    const l=[.96*t,h(t)],r=[.96*u,h(u)];
    const p=[1.24*t,h(t)+.3],q=[1.24*u,h(u)+.3];
    door.quad('dark',[l[0],2.08,depth],[r[0],2.08,depth],[...r,depth],[...l,depth]);
    door.quad(stone,[...l,depth],[...r,depth],r,l);
    door.quad(stone,l,r,q,p);
    door.quad(lime,p,q,[q[0],3.76],[p[0],3.76]);
  }
  range(b,chapel,1,-7.3,4.18,.04,11.76,6.3,8.82);
  range(b,chapel,4,-1.93,1.93,.06,5.41,6.3,7.53);
  gable(b,a,w-.24,6.3,8.88,stone);
  crossAt(face(b,a,.1),stone,0,9.01,entry.heightM-9.01);
  finishNamed(g,b,{white:'Surveyed chapel walls',basalt:'West gable and basalt doorway',dark:'Recessed doorway'});
  const o=masonry(g),f=o.face(a);
  const n=[24,16,8][tier];
  const pt=(i,r,z=0)=>[r*Math.cos(i*2*Math.PI/n),5.03+r*Math.sin(i*2*Math.PI/n),z];
  for(let i=0;i<n;i++) {
    const l=pt(i,.57),r=pt(i+1,.57);
    f.triangle('dark',[0,5.03,.22],[...l.slice(0,2),.22],[...r.slice(0,2),.22]);
    f.quad(stone,pt(i,.57,.22),l,r,pt(i+1,.57,.22));
    f.quad(stone,l,pt(i,.77),pt(i+1,.77),r);
    const outer=j=>pt(j,1/Math.max(Math.abs(Math.cos(j*2*Math.PI/n)),Math.abs(Math.sin(j*2*Math.PI/n))));
    f.quad(lime,pt(i,.77),outer(i),outer(i+1),pt(i+1,.77));
  }
  f.rect(lime,-1.55,1.55,3.76,4.03);
  f.rect(lime,-1.55,1.55,6.03,6.3);
  f.rect(lime,-1.55,-1,4.03,6.03);
  f.rect(lime,1,1.55,4.03,6.03);
  finishNamed(g,o,{dark:'Round glazed oculus'});
}
