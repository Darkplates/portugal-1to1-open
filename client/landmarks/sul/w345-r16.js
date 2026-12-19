import { dormer, shoulderWindow } from './w345-r28.js';
import { bellRecess, carvedDoor, sash } from './w345-r27.js';
import { sertorioLoggia } from './w345-r26.js';
import { Masonry, mix } from './w240-masonry.js';
import { body, section, frame, roof, bays, at, centre } from './w345-dedicated.js';
import { panel, course } from './w345-monuments.js';
import { entrance, oculus, pier } from './w345-squares.js';
import { light } from './w345-towers.js';
import { rectangle, arched } from './w345-faces.js';

// Irregular gable outlines sit on the wall head and return into the roof.
function crest(mesh,edge,width,y,profile,trim='lioz') {
  for (let i=1;i<profile.length;i++) {
    const [u,h]=profile[i-1],[v,k]=profile[i];
    const [a,b,c,d]=edge.rect(u*width,v*width,.02,1.31);
    mesh.course('white',a,b,d,c,y,y,y+h,y+k,i===1||i===profile.length-1);
    mesh.course(trim,a,b,d,c,y+h,y+k,y+h+.32,y+k+.32,true);
  }
}

function pediment(f,x,y,w,h,trim='lioz') {
  const shape=[[x-w/2,y],[x+w/2,y],[x,y+h]];
  f.opening([[shape,0],[shape,.13,trim]],trim);
}

function lagos(g,{main,tower,chapel},tier) {
  const [r]=main.rings,mesh=new Masonry(g),front=frame(r[11],r[13]);
  // Keep the 5 mm survey kink at the plinth. Above it the inset chord
  // gives the portal one continuous seat across both street edges.
  body(g,main,-1.23,.99,'lioz',tier,()=>{});
  const nave=section(r.filter((_,i)=>i!==12));
  body(g,nave,.99,11.4,'white',tier,(f,i)=>{
    if (f.w<3) return;
    course(f,10.72,'lioz',.43);
    if (i===11) {
      const x=f.w/2;
      carvedDoor(f,{x,y:1.56,half:1.37,spring:2.79,rise:1.14,depth:.82,tier});
      for(const u of [x-1.83,x+1.83]) {
        panel(f,'lioz',u-.15,1.53,.30,4.13,.14);
        panel(f,'lioz',u-.29,5.73,.58,.34,.18);
      }
      panel(f,'lioz',x-2.37,6.17,4.74,.44,.17);
      sash(f,x,7.53,1.76,2.22,tier,{depth:.45});
      for (const u of [.75,f.w-.75]) pier(f,u,1.43,9.12);
      // Ember R8: dentil row under the eave course (near tier,
      // halved spacing in the middle tier), clear of the pier caps.
      if (tier<2) for (let u=1.5;u<f.w-1.5;u+=(tier?2.3:1.45)) {
        if (Math.abs(u-.75)<.8 || Math.abs(u-(f.w-.75))<.8) continue;
        panel(f,'lioz',u-.16,10.15,.32,.26,.14);
      }
    } else if (i===1) {
      const x=7;
      carvedDoor(f,{x,y:1.54,half:1.21,spring:2.58,rise:1.35,depth:.98,tier});
      for(const u of [x-1.74,x+1.74]) {
        panel(f,'lioz',u-.23,1.59,.46,3.98,.16);
        panel(f,'lioz',u-.34,5.63,.68,.38,.20);
      }
      panel(f,'lioz',x-2.17,6.09,4.34,.38,.18);
      bays(f,5,x=>light(f,x,7.21,1.07,1.76,!tier,'lioz','dark',true));
      // Ember R8: dentil row under the eave course (near tier).
      if (!tier) for (let u=1.8;u<f.w-1.8;u+=2.3) panel(f,'lioz',u-.16,10.15,.32,.26,.14);
    } else if (i===10||i===5) {
      const nb=Math.max(1,Math.floor(f.w/5));
      bays(f,nb,x=>light(f,x,7.61,1.09,1.8,!tier,'lioz','dark'));
      // Ember R8: ground floor under the upper lights on these
      // previously blank lower faces — plinth course, pilasters at
      // the bay boundaries and ground lights (alternating in the
      // middle tier).
      if (tier<2) {
        course(f,1.35,'lioz',.4);
        for (let j=1;j<nb;j++) {
          if (tier && j%2===0) continue;
          panel(f,'lioz',j*f.w/nb-.17,1.95,.34,8.4,.14);
        }
        bays(f,nb,(x,j)=>{
          if (tier && j%2) return;
          light(f,x,2.2,1.09,1.8,!tier,'lioz','dark');
        });
      }
    }
  });
  const w=front.w;
  crest(mesh,front,w,11.4,[[.01,.46],[.18,.88],[.31,2.34],[.5,3.8],[.69,2.34],[.82,.88],[.99,.46]]);
  roof(mesh,front.rect(.2,w-.22,1.31,27.19),11.4,14.23);
  roof(mesh,frame(r[5],r[6]).rect(.14,5.91,0,9),11.4,12.96);
  body(g,tower,.48,18.79,'white',tier,(f,i)=>{
    course(f,11.7,'lioz',.5);
    course(f,17.92,'lioz',.6);
    // Ember R8: mid-tower string course and corbels under the top
    // course (near tier), clear of the bell recess.
    if (tier<2) {
      course(f,5.2,'lioz',.32);
      for (const u of [1.55,f.w-1.55]) {
        if (u<1.2) continue;
        panel(f,'lioz',u-.15,17.15,.3,.5,.14);
      }
    }
    bellRecess(f,f.w/2,13.07,1.15,2.17,1.03,tier);
    if (i<2) light(f,f.w/2,7.39,.67,2.16,!tier,'lioz','dark');
    if (!tier) for (const x of [.48,f.w-.48]) pier(f,x,12.4,5.37);
  });
  const [x,z]=centre(tower.rings[0]),n=[16,10,8][tier];
  g.cylinder('lioz',x,18.79,z,2.34,.57,n,.9);
  g.cylinder('white',x,19.36,z,2.09,1.57,n,.69);
  g.cylinder('white',x,20.93,z,1.45,1.57,n,.08);
  body(g,chapel,-1.42,5.23,'white',tier,(f,i)=>{
    if (i===1) entrance(f,f.w/2,-.32,1.52,1.94,.83,false,!tier);
    if (i===2) {
      bays(f,3,u=>light(f,u,2.2,.73,1.23,!tier,'lioz','dark'));
      // Ember R8: pilasters between the chapel lights (near tier).
      if (!tier) for (let j=1;j<3;j++) panel(f,'lioz',j*f.w/3-.17,1.0,.34,3.5,.12);
    }
  });
  const [,a,b]=chapel.rings[0],end=frame(a,b);
  roof(mesh,end.rect(.17,end.w-.2,0,10.82),5.23,6.95);
  mesh.finish();
}

function troia(g,{main},tier) {
  const [r]=main.rings,west=frame(r[2],r[3]);
  // The neighbouring hotel shares the east edge. Keep its party wall blank.
  body(g,main,-6.64,6.54,'white',tier,(f,i)=>{
    if (i===0) return;
    course(f,5.38,'dark',.81);
    const count=Math.round(f.w/4.64), step=f.w/count;
    bays(f,count,x=>{
      const door=i===3 && Math.abs(x-f.w/2)<6;
      const bottom=door?-1.76:.18, span=step-.54;
      const pane=rectangle(x-span/2,bottom,span,4.93-bottom);
      f.opening([[pane,0],[pane,.56,'dark']],door?'dark':'glass');
      if (!tier) {
        f.bar('dark',x-.09,bottom,.18,4.93-bottom,.56,.11);
        f.bar('dark',x-span/2,3.54,span,.15,.56,.32);
      }
    });
    // Ember R5: a pale entrance canopy over the central door bays.
    if (i===3 && !tier) {
      f.bar('white',f.w/2-6,4.95,12,.22,.56,.1);
      for (const sign of [-1,1]) f.bar('white',f.w/2+sign*5.6-.11,-1.6,.22,6.55,.56,.02);
    }
    // Ember R52: a dark plinth band under the podium glazing on
    // the short faces, segmented clear of the entrance doors on
    // the door face (near and middle tiers). The long west face
    // keeps its existing bays untouched.
    if (tier<2 && i!==3 && f.w<=80) course(f,-.9,'dark',.7);
    if (tier<2 && i===3) {
      panel(f,'dark',.1,-.9,f.w/2-6.2,.7,.1);
      panel(f,'dark',f.w/2+6.1,-.9,f.w/2-6.2,.7,.1);
    }
    // Ember R52: dark pilaster strips between the podium bays on
    // the door face (near tier) and the short end faces
    // (alternate bays in the middle tier).
    if (!tier && i===3)
      for (let j=1;j<count;j+=2) panel(f,'dark',j*step-.17,.3,.34,4.4,.1);
    if (tier===1 && (i===1 || i===4))
      for (let j=1;j<count;j+=2) panel(f,'dark',j*step-.17,.3,.34,4.4,.1);
  });
  // Group the solar screens into alternating deep and shallow bays.
  const block=(l,h,d,top)=>body(g,section(west.rect(l,h,d,37.7)),6.54,top,'glass',tier,(f,i)=>{
    if (i===2) return;
    course(f,top-.63,'white',.48);
    const count=Math.floor(f.w/3);
    bays(f,count,(x,j)=>{
      const span=j%4<2?2.16:1.17;
      panel(f,'dark',x-span/2,6.79,span,top-7.66,.54);
      if (!tier) f.bar('white',x-.11,6.79,.22,top-7.66,.54,.035);
      if (!tier && j%4<2) f.bar('white',x+.37,6.79,.14,top-7.66,.54,.19);
      // Ember R5: a white fin in each front screen panel.
      if (!tier && i===0) f.bar('white',x-span/2,6.79+(top-7.66)*.55,span,.3,.54,.18);
      if (tier===1 && i===0) f.bar('white',x-span/2,6.79+(top-7.66)*.55,span,.3,.54,.18);
    });
  });
  block(1.42,44.3,1.24,10.31);
  block(44.3,103.7,2.68,12);
  block(103.7,124.4,1.34,9.57);
}

function evora(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g),front=frame(r[2],r[3]);
  body(g,main,-1.74,11.93,'white',tier,(f,i)=>{
    if (i>2) return;
    course(f,5.06,'lioz',.41);
    course(f,11.08,'lioz',.58);
    // Ember R6: lioz plinth course below the entrance and windows.
    course(f,-1.2,'lioz',.5);
    if (i!==2) {
      const n=Math.round(f.w/4);
      bays(f,n,x=>{
        for (const y of [.66,6.48]) light(f,x,y,1.42,2.71,!tier,'lioz','dark');
      });
      // Ember R6: inter-floor string course and pilasters between
      // the side windows (near tier; lower pilasters on the long side).
      course(f,4.6,'lioz',.3);
      if (!tier) {
        for (let j=1;j<n;j++) {
          const bx=j*f.w/n;
          if (i===0) panel(f,'lioz',bx-.17,.9,.34,2.2);
          panel(f,'lioz',bx-.17,6.7,.34,2.2);
        }
      }
      return;
    }
    const x=f.w/2;
    entrance(f,x,-.18,2.69,2.69,1.31,false,!tier);
    for (const u of [.69,x-6.02,x+6.02,f.w-.69]) pier(f,u,.17,4.67);
    sertorioLoggia(f,x,tier);
    // Ember R6: pilaster strips between the loggia bays (near tier).
    if (!tier) for (const s of [-1,1]) panel(f,'lioz',x+s*1.825-.17,5.9,.34,3.6);
    for (const side of [-1,1]) {
      for (const d of [4.08,7.97,11.59,15.14]) {
        const u=x+side*d;
        light(f,u,.76,1.57,2.96,!tier,'lioz','dark');
        if (d<6) continue;
        light(f,u,6.38,1.63,3.06,!tier,'lioz','dark');
        pediment(f,u,9.82,2.41,.7);
      }
    }
  });
  const [a,b,c,d]=front.rect(1.02,front.w-.36,.17,30.81);
  roof(mesh,[b,c,d,a],11.93,15.2);
  // Ember R6: capped tile chimney stack on the roof ridge, top held
  // below the registered 15.2 m peak (near and middle tiers).
  if (tier<2) {
    const m=mix(mix(b,c,.5),mix(d,a,.5),.5);
    const stack=half=>[[-half,-half],[half,-half],[half,half],[-half,half]]
      .map(([dx,dz])=>[m[0]+dx,m[1]+dz]);
    mesh.solid('tile',stack(.55),()=>13.9,14.85);
    mesh.solid('tile',stack(.75),()=>14.85,15.05);
  }
  mesh.finish();
}

function silves(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g);
  body(g,main,-3.04,9.92,'white',tier,(f,i)=>{
    course(f,3.51,'lioz',.4);
    course(f,9.09,'lioz',.57);
    const count=Math.max(1,Math.round(f.w/4.23));
    bays(f,count,(x,j)=>{
      if (i===3 || i===4 && j===0) {
        carvedDoor(f,{x,y:-1.23,half:1.24,spring:2.54,rise:.89,depth:.91,tier});
      } else if (i!==0) light(f,x,i===1?1.02:.04,1.51,i===1?1.86:2.55,!tier,'lioz','dark');
      shoulderWindow(f,x,4.67,.91,tier);
      const cap=arched(x,7.76,1.11,.16,.63,tier?6:11);
      f.opening([[cap,0],[cap,.11,'lioz']],'lioz');
      panel(f,'lioz',x-1.08,4.18,2.16,.24,.14);
    });
    // Ember R9: plinth course below the doors and ground lights,
    // upper pilasters between the hooded bays, and a dentil row
    // under the top course (near tier only, clear of the caps),
    // keeping the R28 budget against its recorded baseline.
    if (!tier) {
      course(f,-2.4,'lioz',.45);
      for (let j=1;j<count;j++) {
        panel(f,'lioz',j*f.w/count-.24,4.12,.48,4.38,.16);
      }
      for (let u=1.3;u<f.w-1.2;u+=1.7) {
        let nearCentre=false;
        for (let j=0;j<count;j++) if (Math.abs(u-f.w*(j+.5)/count)<1.35) nearCentre=true;
        if (nearCentre) continue;
        panel(f,'lioz',u-.17,8.62,.34,.24,.14);
      }
      // Ember S0 R58: interleaved dentils between the R9 row
      // (near tier, same bay-centre clearances).
      for (let u=2.15;u<f.w-1.2;u+=3.4) {
        let nearCentre=false;
        for (let j=0;j<count;j++) if (Math.abs(u-f.w*(j+.5)/count)<1.35) nearCentre=true;
        if (nearCentre) continue;
        panel(f,'lioz',u-.17,8.62,.34,.24,.14);
      }
    }
    // Ember S0 R58 (middle tier): plinth course and a spaced
    // dentil row under the top course, clear of the bay centres.
    if (tier===1 && f.w>9) {
      course(f,-2.4,'lioz',.45);
      for (let u=2.15;u<f.w-1.2;u+=6.8) {
        let nearCentre=false;
        for (let j=0;j<count;j++) if (Math.abs(u-f.w*(j+.5)/count)<1.35) nearCentre=true;
        if (nearCentre) continue;
        panel(f,'lioz',u-.17,8.62,.34,.24,.14);
      }
    }
  });
  const edge=frame(r[0],r[1]),[a,b,c,d]=edge.rect(.21,edge.w-.22,0,24.51);
  roof(mesh,[b,c,d,a],9.92,12.7);
  // Ember R9: capped lioz chimney stacks breaking the roof slope,
  // tops below the 12.7 m ridge (near and middle tiers).
  if (tier<2) for (const u of [edge.w*.3,edge.w*.7]) {
    mesh.solid('lioz',edge.rect(u-.55,u+.55,4,5.5),()=>10.3,12.1);
    mesh.solid('lioz',edge.rect(u-.68,u+.68,3.87,5.63),()=>12.1,12.28);
  }
  // Ember S0 R58: a third capped stack at the roof centre
  // (near tier only, to hold the R28 middle-tier cap).
  if (!tier) for (const u of [edge.w*.5]) {
    mesh.solid('lioz',edge.rect(u-.55,u+.55,4,5.5),()=>10.3,12.1);
    mesh.solid('lioz',edge.rect(u-.68,u+.68,3.87,5.63),()=>12.1,12.28);
  }
  mesh.finish();
}

function fialho(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g);
  body(g,main,-1.94,11.55,'white',tier,(f,i)=>{
    course(f,5.59,'lioz',.39);
    course(f,10.71,'lioz',.64);
    const n=i===6?9:Math.max(1,Math.floor(f.w/4.1));
    bays(f,n,(x,j)=>{
      if (i===6 && j===4) {
        carvedDoor(f,{x,y:.13,half:1.39,spring:3.30,rise:1.05,depth:.98,tier});
        for(const u of [x-1.76,x+1.76]) panel(f,'lioz',u-.17,.13,.34,4.44,.15);
      }
      else {
        light(f,x,2.02,1.49,2.83,!tier,'lioz','dark');
        if (!tier) light(f,x,.07,1.18,.94,false,'lioz','dark');
      }
      if(i===6) shoulderWindow(f,x,6.59,.90,tier);
      else light(f,x,6.59,1.55,2.73,!tier,'lioz','dark');
      pediment(f,x,9.72,2.31,.68);
    });
    // Ember S0 R59: lioz plinth course along the foot of the
    // longest faces (clear of the door and ground lights);
    // middle-tier pilasters at alternate boundaries and sill
    // panels repeat the R10 near panels.
    if (tier<2 && f.w>20) course(f,-1.55,'lioz',.4);
    // Near-tier dentils under the top course at the front bay
    // boundaries (clear of the pilaster tops and pediments).
    if (!tier && i===6) for (let j=1;j<n;j++) {
      if (j===4 || j===5) continue;
      panel(f,'lioz',j*f.w/n-.17,10.2,.34,.3,.14);
    }
    if (tier===1 && f.w>5) {
      for (let j=1;j<n;j+=2) {
        if (i===6 && (j===4 || j===5)) continue;
        const x=j*f.w/n;
        panel(f,'lioz',x-.24,1.25,.48,3.55,.16);
        panel(f,'lioz',x-.24,6.15,.48,3.4,.16);
      }
      bays(f,n,(x,j)=>{
        if (j%2) return;
        if (i===6 && Math.abs(x-f.w*(4.5)/9)<1.3) return;
        panel(f,'lioz',x-1,6.05,2,.24,.14);
      });
    }
    // Ember R10: segmented pilasters at the bay boundaries (clear of
    // the lights, courses and pediments; the front door bay is
    // skipped), corner quoins on the plain faces, and sill panels
    // under the upper lights (near tier).
    if (!tier && f.w>5) {
      for (let j=1;j<n;j++) {
        if (i===6 && (j===4 || j===5)) continue;
        const x=j*f.w/n;
        panel(f,'lioz',x-.24,1.25,.48,3.55,.16);
        panel(f,'lioz',x-.24,6.15,.48,3.4,.16);
      }
      if (i!==6) for (const u of [.14,f.w-.5]) {
        panel(f,'lioz',u,1.25,.36,3.55,.16);
        panel(f,'lioz',u,6.15,.36,3.4,.16);
      }
      bays(f,n,x=>{
        if (i===6 && Math.abs(x-f.w*(4.5)/9)<1.3) return;
        panel(f,'lioz',x-1,6.05,2,.24,.14);
      });
    }
  });
  // Three adjoining mansards trace the U without bridging its courtyard.
  function mansard(plan) {
    const c=centre(plan);
    const ring=scale=>plan.map(p=>mix(c,p,scale));
    const a=ring(1),b=ring(.82),d=ring(.54);
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      mesh.quad('schist',at(a[i],11.55),at(a[j],11.55),at(b[j],15.54),at(b[i],15.54));
      mesh.quad('schist',at(b[i],15.54),at(b[j],15.54),at(d[j],16.48),at(d[i],16.48));
      if (tier===2) continue;
      const edge=frame(a[i],a[j]),n=Math.floor(edge.w/5.15);
      for (let k=0;k<n;k++) {
        const x=edge.w*(k+.5)/n;
        const housing=edge.rect(x-.89,x+.89,.38,2.85);
        body(g,section(housing),11.55,13.83,'lioz',tier,(f,m)=>{
          if (!m) sash(f,.89,12.16,.98,1.26,tier,{depth:.38});
        });
        dormer(mesh,housing,14.32,tier);
      }
    }
    mesh.slab('schist',d,16.48);
    const edge=frame(d[0],d[1]);
    mesh.solid('lioz',edge.rect(.54,1.82,.42,1.69),()=>16.48,17.4);
    // Ember R10: capped lioz chimney stacks on the long front
    // mansard top (tops below the 17.4 m peak).
    if (tier<2 && edge.w>7) for (const u of [edge.w*.42,edge.w*.78]) {
      mesh.solid('lioz',edge.rect(u-.5,u+.5,.42,1.69),()=>16.48,17.12);
      mesh.solid('lioz',edge.rect(u-.63,u+.63,.29,1.82),()=>17.12,17.3);
    }
  }
  const front=frame(r[6],r[7]);
  mansard(front.rect(.22,front.w-.25,.12,21.46));
  for (const i of [0,4]) {
    const end=frame(r[i],r[i+1]);
    mansard(end.rect(.19,end.w-.2,.09,i===0?9.77:8.39));
  }
  mesh.finish();
}

function clockFace(f,fine) {
  const x=f.w/2,y=12.62,n=fine?24:12;
  const disc=r=>Array.from({length:n},(_,i)=>{
    const a=2*Math.PI*i/n;
    return [x+r*Math.cos(a),y+r*Math.sin(a)];
  });
  f.opening([[disc(1.16),0],[disc(.98),.09,'lioz'],[disc(.94),.19,'dark']],'white');
  f.bar('dark',x-.065,y-.09,.13,.87,.19,.09);
  f.bar('dark',x,y-.065,.63,.13,.19,.08);
  if (fine) for (const side of [-.84,.84]) {
    f.bar('dark',x+side-.06,y-.05,.12,.1,.19,.11);
    f.bar('dark',x-.05,y+side-.06,.1,.12,.19,.11);
  }
}

function nexe(g,{main},tier) {
  const [r]=main.rings,mesh=new Masonry(g),edge=frame(r[0],r[1]);
  body(g,main,-.69,10.91,'white',tier,(f,i)=>{
    if (f.w<2.8) return;
    course(f,10.21,'lioz',.51);
    // Ember R8: plinth course on every face but the piered front;
    // on the lit side faces, ground-floor lights under the upper
    // windows and pilasters at the bay boundaries.
    if (tier<2 && [3,6,12,13].includes(i) && f.w>4.5) {
      course(f,.55,'lioz',.42);
      // Ember S0 R57: string course below the eave course on
      // the two long lit faces, clear of the pilaster tops.
      if (i===12 || i===13) course(f,9.55,'lioz',.3);
      const nb=Math.max(1,Math.floor(f.w/5.6));
      bays(f,nb,(x,j)=>{
        if (j%2 || (i!==12 && i!==13)) return;
        light(f,x,1.55,1.17,1.9,!tier,'lioz','dark',true);
      });
      if (!tier) for (let j=2;j<nb;j+=2) panel(f,'lioz',j*f.w/nb-.2,1.25,.4,7.8,.12);
    }
    if (i===0) {
      const x=9.95;
      carvedDoor(f,{x,y:.39,half:1.40,spring:2.75,rise:.51,depth:.83,tier});
      for(const u of [x-1.81,x+1.81]) {
        panel(f,'lioz',u-.20,.37,.40,3.32,.19);
        panel(f,'lioz',u-.31,3.75,.62,.22,.21);
      }
      pediment(f,x,4.12,3.81,1.07);
      sash(f,x,5.86,1.78,2.57,tier,{depth:.55});
      pediment(f,x,8.77,2.86,.8);
      for (const u of [.66,19.05]) pier(f,u,.13,9.91);
      light(f,22.43,5.26,.62,1.52,!tier,'lioz','dark');
      // Ember R8: dentil row under the eave course (near tier),
      // clear of the pier capitals and the central pediment.
      if (!tier) for (let u=1.9;u<f.w-1.9;u+=3.2) {
        if (Math.abs(u-.66)<.8 || Math.abs(u-19.05)<.8 || Math.abs(u-x)<1.75) continue;
        panel(f,'lioz',u-.16,9.62,.32,.24,.12);
      }
      // Ember S0 R57: pilaster strips between the door jambs
      // and the front piers, stopping below the pediment
      // (near tier).
      if (!tier) for (const u of [x-4.6,x+4.6])
        panel(f,'lioz',u-.24,.45,.48,3.0,.14);
    } else if ([3,6,12,13].includes(i)) {
      bays(f,Math.max(1,Math.floor(f.w/5.6)),x=>light(f,x,6.31,1.17,2.13,!tier,'lioz','dark',true));
    }
  });
  crest(mesh,edge,19.82,10.91,[[0,.35],[.14,.66],[.28,1.62],[.41,3.2],[.5,3.63],
    [.59,3.2],[.72,1.62],[.86,.66],[1,.35]]);
  roof(mesh,edge.rect(.32,18.91,1.31,22.81),10.91,14.12);
  roof(mesh,frame(r[6],r[7]).rect(.26,10.04,0,9.54),10.91,12.7);
  const tower=edge.rect(20.21,25.08,.12,5.18);
  body(g,section(tower),10.91,19.43,'white',tier,f=>{
    clockFace(f,!tier);
    course(f,14.09,'lioz',.35);
    bellRecess(f,f.w/2,14.96,1.06,1.83,.85,tier);
    course(f,18.77,'lioz',.41);
    // Ember R8: corbels between the bell opening and the top
    // course (near tier).
    if (!tier) for (let u=1.2;u<f.w-1.2;u+=2.1) panel(f,'lioz',u-.15,17.95,.3,.45,.12);
  });
  // Ember R8: capped chimney stacks on the main nave roof slopes,
  // tops below the ridge (near and middle tiers).
  if (tier<2) for (const cu of [5.35,13.95]) {
    mesh.solid('lioz',edge.rect(cu-.55,cu+.55,10,11.4),()=>12.3,13.85);
    mesh.solid('lioz',edge.rect(cu-.68,cu+.68,9.87,11.53),()=>13.85,14.02);
  }
  // Ember S0 R57: a third capped stack between them (near tier).
  if (!tier) {
    mesh.solid('lioz',edge.rect(9.1,10.2,10,11.4),()=>12.3,13.85);
    mesh.solid('lioz',edge.rect(8.97,10.33,9.87,11.53),()=>13.85,14.02);
  }
  const [x,z]=centre(tower), n=[16,12,8][tier];
  g.cylinder('lioz',x,19.43,z,2.26,.62,n,.96);
  g.cylinder('white',x,20.05,z,2.17,1.44,n,.68);
  g.cylinder('white',x,21.49,z,1.48,.76,n,.25);
  g.cylinder('lioz',x,22.25,z,.29,.75,n,.09);
  for (const p of tower) {
    const [u,v]=mix(p,[x,z],.18);
    g.cylinder('lioz',u,19.43,v,.28,1.47,8,.12);
  }
  mesh.finish();
}

const classic=['white','tile','lioz','dark'];
export const thirdPassSouth = {
  'sao-sebastiao-de-lagos':[lagos,classic],
  'casino-de-troia':[troia,['white','glass','dark']],
  'camara-municipal-de-evora':[evora,classic],
  'camara-municipal-de-silves':[silves,classic],
  'palacio-fialho':[fialho,['white','schist','lioz','dark']],
  'matriz-de-santa-barbara-de-nexe':[nexe,classic],
};
