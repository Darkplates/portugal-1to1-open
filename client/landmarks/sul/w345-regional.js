import { archivolt } from './w345-r26.js';
import { bellRecess, sash } from './w345-r27.js';
import { stationShield } from './w345-r28.js';
import { carvedDoor, nicheFigure, steppedCap } from './w345-r27.js';
import { bernardasPortal } from './w345-r26.js';
import { Masonry, mix } from './w240-masonry.js';
import { body, section, frame, roof, pyramid, bays, at } from './w345-dedicated.js';
import { panel, course } from './w345-monuments.js';
import { entrance, oculus, pier } from './w345-squares.js';
import { light } from './w345-towers.js';
import { rectangle } from './w345-faces.js';

function sines(g,{main},tier) {
  // The geodetic mark sits on the west range, outside the light well.
  const x=-6.16,z=-2.08, sides=[20,14,10][tier];
  body(g,main,-1.05,4.62,'white',tier,(f,i,hole)=>{
    if (hole || f.w<4) return;
    course(f,3.98,'glass',.26);
    bays(f,f.w>20 ? 6 : 2,(u,j)=>{
      const door=i===6 && (j===1 || j===4);
      light(f,u,door ? .16 : 1.04,1.12,door ? 2.54 : 1.58,!tier,'glass','dark');
      // Ember R1: dark recessed pier panels frame the base-range doors.
      if (door && !tier) for (const s of [-1,1]) panel(f,'dark',u+s*1.05-.15,.16,.3,2.54,.1);
    });
  });
  const shaft=Array.from({length:12},(_,i)=>{
    const a=-i*Math.PI/6;
    return [x+2.18*Math.cos(a),z+2.18*Math.sin(a)];
  });
  body(g,section(shaft),4.62,21.92,'white',tier,(f,i)=>{
    if (i%3) return;
    for (let j=0;j<4;j++) light(f,f.w/2,6.1+3.9*j,.46,1.21,false,'glass','dark');
  });
  // Ember R1: instanced red string courses divide the white shaft; the
  // heavy band at the top reads as the gallery cornice. Existing red
  // box batch, so no new draw.
  if (tier<2) for (const y of [...(tier===0 ? [8.4,12.3,16.2,20] : [12.3,20]),21.2]) {
    const hh=y===21.2?.5:.35;
    for (let i=0;i<12;i++) {
      const mid=mix(shaft[i],shaft[(i+1)%12],.5);
      const dx=mid[0]-x, dz=mid[1]-z, dl=Math.hypot(dx,dz);
      g.box('red',x+dx/dl*(dl+.02),y,z+dz/dl*(dl+.02),1.24,hh,.22,Math.atan2(dx,dz));
    }
  }
  const drum=(m,y,r,h,ratio=1)=>g.cylinder(m,x,y,z,r,h,sides,ratio);
  drum('white',21.92,2.18,.87,2.46/2.18);
  drum('red',22.79,2.48,.25);
  drum('red',23.04,1.78,.76);
  drum('glass',23.8,1.72,2.12);
  drum('red',25.92,1.94,.26);
  drum('red',26.18,1.94,1.37,.19);
  drum('red',27.55,.28,.45,.48);
  if (tier===2) return;
  for (const [radius,base,height,w] of [[2.35,23.04,.98,.08],[1.73,23.8,2.12,.13]]) {
    const ring=[];
    for (let i=0;i<12;i++) {
      const a=i*Math.PI/6, px=x+radius*Math.cos(a), pz=z+radius*Math.sin(a);
      g.box('red',px,base,pz,w,height,w);
      ring.push([px,base+height,pz]);
    }
    if (!tier && radius>2) g.chain('red',[...ring,ring[0]],.09);
  }
}

function reguengos(g,{main},tier) {
  const mesh=new Masonry(g),r=main.rings[0];
  body(g,main,-1.85,11.42,'white',tier,(f,i)=>{
    if (f.w<2.2) return;
    course(f,10.64,'lioz',.42);
    // Ember R9: plinth course on every face, near-tier corner
    // quoins on the long faces and a dentil row under the eave
    // course, clear of the pier caps at the bay boundaries.
    if (tier<2) {
      course(f,-1.25,'lioz',.45);
      if (!tier && f.w>7) {
        for (const u of [.12,f.w-.6]) panel(f,'lioz',u,-.5,.48,10.85,.16);
        const nb=Math.max(1,Math.floor(f.w/4.42));
        for (let u=1.2;u<f.w-1.1;u+=1.5) {
          let nearPier=false;
          for (let j=1;j<nb;j++) if (Math.abs(u-j*f.w/nb)<.8) nearPier=true;
          if (nearPier) continue;
          panel(f,'lioz',u-.17,10.15,.34,.24,.14);
        }
      }
    }
    if (i===10) {
      archivolt(f,{x:f.w/2,y:-.44,half:Math.min(.88,f.w*.35),spring:3.05,rise:1.32,depth:.89,pointed:true,tier});
      oculus(f,f.w/2,7.36,.91,!tier);
    } else {
      const count=Math.max(1,Math.floor(f.w/4.42));
      bays(f,count,(x,j)=>{
        const lance=margin=>[[x-.62-margin,3.5-margin],[x+.62+margin,3.5-margin],
          [x+.62+margin,8.35],[x,9.47+margin],[x-.62-margin,8.35]];
        f.opening([[lance(.25),0],[lance(0),.15,'lioz'],[lance(0),.48,'lioz']],'dark');
        // Ember S0 R59: lioz sill panels under the lancets (near
        // tier on the longest faces, alternate bays in the middle
        // tier; clear of the lance feet and pier bases).
        if ((!tier && f.w>16 && !(j%2)) || (tier===1 && f.w>10 && !(j%2)))
          panel(f,'lioz',x-.85,2.82,1.7,.28,.12);
        if (!tier) f.bar('lioz',x-.065,3.5,.13,5.63,.48,.21);
        if (j>0) pier(f,j*f.w/count,2.48,7.74);
      });
    }
  });
  roof(mesh,[r[1],r[2],mix(r[3],r[2],.004),mix(r[0],r[1],.004)],11.42,16.42);
  const front=frame(r[7],r[15]);
  const w=front.w;
  roof(mesh,front.rect(1,w-1,5.55,16.91),11.42,15.32);
  const tower=front.rect(w/2-2.67,w/2+2.67,-.1,5.55);
  body(g,section(tower),11.42,22.64,'white',tier,f=>{
    course(f,11.85,'lioz',.43);
    course(f,21.74,'lioz',.53);
    oculus(f,f.w/2,14.33,1.13,!tier);
    bays(f,2,x=>bellRecess(f,x,16.55,.76,2.35,.86,tier));
    // Ember R9: mid string course between the oculus and the bell
    // recesses, and corbels under the top course (near tier).
    if (tier<2) {
      course(f,16.0,'lioz',.3);
      // Ember S0 R59: upper string course below the corbels
      // (middle tier; the near tier keeps the R9 corbel row).
      if (tier===1) course(f,20.2,'lioz',.28);
      if (!tier) for (let u=1.1;u<f.w-1;u+=1.6) panel(f,'lioz',u-.15,21.05,.3,.5,.14);
    }
  });
  if(tier<2) for(const [a,b] of [[r[0],r[1]],[r[2],r[3]]]) {
    const side=frame(a,b);
    for(const fraction of [.24,.49,.74]) {
      const u=side.w*fraction;
      const [p,q,s,t]=side.rect(u-.26,u+.26,.16,2.47);
      mesh.course('lioz',p,q,t,s,10.97,13.33,12.42,15.46,true);
      const cap=side.rect(u-.32,u+.32,.10,.78);
      mesh.solid('lioz',cap,()=>11.81,12.38);
      pyramid(mesh,cap,12.38,13.39,'lioz');
    }
  }
  const [x,z]=front.point(w/2,2.72);
  g.cylinder('lioz',x,22.64,z,2.6,.68,8);
  g.cylinder('tile',x,23.32,z,2.59,10.08,8,.06);
  g.cylinder('lioz',x,33.4,z,.12,.6,6);
  for (const p of tower) {
    const [a,b]=mix(p,[x,z],.17);
    g.cylinder('lioz',a,22.64,b,.36,2.18,4,.09);
  }
  // Ember R9: capped lioz chimney stacks breaking the main roof
  // slope, tops below the 16.42 m ridge (near and middle tiers).
  if (tier<2) {
    const side=frame(r[1],r[2]);
    for (const u of [side.w*.35,side.w*.7]) {
      mesh.solid('lioz',side.rect(u-.5,u+.5,4,5.5),()=>12.6,15.5);
      mesh.solid('lioz',side.rect(u-.62,u+.62,3.88,5.62),()=>15.5,15.68);
    }
  }
  mesh.finish();
}

function beja(g,{main},tier) {
  const mesh=new Masonry(g),r=main.rings[0],front=frame(r[5],r[0]),w=front.w;
  body(g,main,-4.67,10.82,'white',tier,(f,i)=>{
    course(f,10.05,'lioz',.45);
    if (i===5) {
      for (const s of [-1,0,1]) {
        const x=w/2+s*5.87;
        carvedDoor(f,{x,y:1.10,half:s ? 1.03 : 1.49,spring:s ? 2.73 : 3.20,
          rise:s ? .41 : .67,depth:s ? .58 : .85,tier});
        const beam=s ? 4.57 : 5.34;
        const span=s ? 1.49 : 2.06;
        const pediment=[[x-span,beam],[x+span,beam],[x,beam+.68]];
        f.opening([[pediment,0],[pediment,.145,'lioz']],'lioz');
        if (s) nicheFigure(f,x,6.12,.84,'lioz',tier);
        else sash(f,x,6.92,1.89,2.38,tier,{depth:.53,rail:true});
      }
      for (const u of [.98,7.65,w-7.65,w-.98]) pier(f,u,.92,8.88);
      // Ember S0 R56: lioz dentils under the front eave course,
      // clear of the pier capitals (near tier).
      if (!tier) for (let u=1.9; u<w-1.9; u+=3.1) {
        if ([.98,7.65,w-7.65,w-.98].some(px=>Math.abs(u-px)<.75)) continue;
        panel(f,'lioz',u-.17,9.55,.34,.3,.16);
      }
    } else {
      const count=Math.max(1,Math.floor(f.w/5));
      bays(f,count,x=>light(f,x,6.46,1.21,1.88,!tier,'lioz','dark',true));
      // Ember R7: on the long side faces, recessed ground-floor lights
      // under the upper windows, a sill course, and pilasters (near).
      if (f.w>20) {
        bays(f,count,x=>{
          const rect=rectangle(x-.55,1.2,1.1,1.9);
          f.opening([[rect,0],[rect,.34,'lioz']],'dark');
        });
        course(f,6.0,'lioz',.22);
        if (!tier) for (let j=1;j<count;j++) panel(f,'lioz',f.w*j/count-.25,2.2,.5,3.3,.18);
        // Ember S0 R56: the lower pilasters repeated in the middle
        // tier, upper pilasters continuing them between the upper
        // lights (near tier), and lower corner quoins (near tier).
        if (tier===1) for (let j=1;j<count;j+=2) panel(f,'lioz',f.w*j/count-.25,2.2,.5,3.3,.18);
        if (!tier) for (let j=1;j<count;j+=3) panel(f,'lioz',j*f.w/count-.25,6.3,.5,3.6,.18);
        if (!tier && f.w>38) for (const u of [.12,f.w-.6]) panel(f,'lioz',u,1.2,.48,4.6,.16);
      }
    }
  });
  const lantern=front.rect(.22,5.75,.24,5.82);
  body(g,section(lantern),10.82,17.35,'white',tier,f=>{
    course(f,11.17,'lioz',.4);
    course(f,16.6,'lioz',.46);
    light(f,f.w/2,12.41,2,2.76,!tier,'lioz','dark',true);
    // Ember R7: lantern corner quoins and dentils (near tier).
    if (!tier) {
      for (const x of [.18,f.w-.58]) panel(f,'lioz',x,11.75,.4,4.3,.14);
      for (let u=1.4; u<f.w-1.4; u+=2.4) panel(f,'lioz',u-.17,16.15,.34,.26,.18);
    }
    // Ember S0 R56: the lantern dentil row repeated in the
    // middle tier.
    if (tier===1) for (let u=1.4; u<f.w-1.4; u+=2.4) panel(f,'lioz',u-.17,16.15,.34,.26,.18);
  });
  steppedCap(mesh,lantern,17.35,20,'lioz');
  // Raised nave, with a triangular stone front and separate lean-to aisle.
  const [a,b,c,d]=front.rect(6.11,w-5.8,.09,43.72);
  const p=at(mix(a,b,.5),14.66),q=at(mix(c,d,.5),14.66);
  mesh.triangle('lioz',at(a,10.82),at(b,10.82),p);
  mesh.triangle('white',at(c,10.82),at(d,10.82),q);
  mesh.quad('tile',at(b,10.82),at(c,10.82),q,p);
  mesh.quad('tile',at(d,10.82),at(a,10.82),p,q);
  roof(mesh,front.rect(.29,6,6.14,43.66),10.82,12.09);
  roof(mesh,front.rect(w-5.65,w-.25,.25,43.66),10.82,12.09);
  mesh.finish();
}

function station(g,{main},tier) {
  const mesh=new Masonry(g),r=main.rings[0],front=frame(r[7],r[0]),w=front.w;
  body(g,main,-.68,5.25,'white',tier,(f,i)=>{
    if (f.w<2) return;
    course(f,4.78,'blue',.21);
    bays(f,Math.max(1,Math.floor(f.w/3.37)),(x,j)=>{
      const door=i===9 || i===3 && j%3===1;
      if (door) carvedDoor(f,{x,y:.74,half:.86,spring:2.31,rise:.43,depth:.75,tier,stone:'white'});
      else sash(f,x,1.75,1.42,1.76,tier,{stone:'white',depth:.41});
      if (!door) {
        panel(f,'blue',x-1.17,.54,2.34,1.01,.105);
        if (!tier) {
          f.bar('white',x-.9,.74,1.8,.11,.105,.032);
          f.bar('white',x-.9,1.22,1.8,.11,.105,.032);
        }
      }
    });
  });
  const upper=front.rect(.1,w-.1,.11,9.34);
  body(g,section(upper),5.25,8.94,'white',tier,(f,i)=>{
    course(f,8.54,'blue',.22);
    const count=Math.max(1,Math.round(f.w/3));
    bays(f,count,(x,j)=>{
      if(i===0 && j===Math.floor(count/2)) {
        stationShield(f,x,7.23);
        panel(f,'blue',x-.77,6.26,1.54,.46,.12);
      } else sash(f,x,5.95,1.19,1.93,tier,{stone:'white',depth:.39});
    });
  });
  roof(mesh,[upper[1],upper[2],upper[3],upper[0]],8.94,10.8);
  roof(mesh,[r[1],r[2],front.point(w,8.77),r[0]],5.25,7.3);
  roof(mesh,[r[7],front.point(0,8.76),r[5],r[6]],5.25,7.3);
  mesh.finish();
}

function esporao(g,{main},tier) {
  const mesh=new Masonry(g),r=main.rings[0];
  body(g,main,-.8,13.93,'white',tier,(f,i)=>{
    const x=f.w/2;
    course(f,13.22,'granite',.4);
    if (i===2) entrance(f,x,.31,1.91,2.24,1.1,true,!tier);
    else for (const sign of [-1,1])
      light(f,x+sign*2.18,1.62,.24,1.34,false,'granite','dark');
    for (const y of [5.36,9.71]) {
      light(f,x,y,1.63,1.74,!tier,'granite','dark',true);
      panel(f,'granite',x-1.28,y-.61,2.56,.31);
    }
    for (const sign of [-1,1]) {
      const left=sign<0;
      if (tier===1) panel(f,'granite',left ? .08 : f.w-.68,.54,.6,12.41);
      else for (let j=0;j<16;j++) {
        const width=j%2 ? .59 : .88;
        panel(f,'granite',left ? .08 : f.w-.08-width,.51+j*.78,width,.74);
      }
    }
  });
  r.forEach((a,i)=>{
    const edge=frame(a,r[(i+1)%r.length]);
    const n=Math.round(edge.w/1.94);
    for (let j=0;j<n;j++) {
      const x=(j+.5)*edge.w/n;
      mesh.solid('white',edge.rect(x-.55,x+.55,0,.62),()=>13.93,14.81);
      mesh.solid('granite',edge.rect(x-.55,x+.55,0,.62),()=>14.81,15);
    }
  });
  mesh.finish();
}

function bernardas(g,{main},tier) {
  const mesh=new Masonry(g),[outer,court]=main.rings;
  body(g,main,-2.62,8.34,'white',tier,(f,i,inner)=>{
    course(f,7.71,'tile',.3);
    const gate=!inner && i===4;
    const count=Math.max(1,Math.floor(f.w/(inner ? 4.75 : 5.48)));
    bays(f,count,(x,j)=>{
      if (gate && j===Math.floor(count*.7)) {
        bernardasPortal(f,x,tier);
        return;
      }
      for (const y of [1.71,5.15]) {
        const w=inner ? 1.69 : j%3===1 ? 1.22 : .91;
        const path=rectangle(x-w/2,y,w,1.86);
        f.opening([[path,0],[path,.43,'lioz']],'dark');
        if (!tier) {
          f.bar('lioz',x-w/2,y,w,.105,.43,.04);
          if (inner) f.bar('lioz',x-.05,y,.1,1.86,.43,.3);
        }
      }
    });
    // Ember R6: lioz plinth and inter-floor string courses, with
    // pilaster strips between the outer windows (near tier).
    course(f,.18,'lioz',.55);
    if (!gate) course(f,4.05,'lioz',.26);
    if (!tier && !inner) {
      const portalX=f.w*(Math.floor(count*.7)+.5)/count;
      for (let j=1;j<count;j++) {
        const bx=j*f.w/count;
        if (gate && Math.abs(bx-portalX)<3.4) continue;
        panel(f,'lioz',bx-.17,.85,.34,3.0);
        if (!gate && j%2 && f.w>=25) panel(f,'lioz',bx-.17,4.55,.34,2.35);
      }
    }
    // Ember R52: segmented lioz corner quoins on the gate face
    // (single run, no string course there) and the longest flank
    // (segmented at the string course), near tier; alternate-bay
    // lower pilasters on the long outer faces in the middle tier.
    if (!tier && !inner && (gate || i===1)) {
      for (const u of [.1,f.w-.44]) {
        if (gate) panel(f,'lioz',u,.85,.34,6.05,.14);
        else {
          panel(f,'lioz',u,.85,.34,3.0,.14);
          panel(f,'lioz',u,4.55,.34,2.35,.14);
        }
      }
    }
    if (tier===1 && !inner && !gate && f.w>60)
      for (let j=1;j<count;j+=2) panel(f,'lioz',j*f.w/count-.17,.85,.34,3.0,.14);
  });
  // Each hip spans only the wall thickness. The court stays open.
  const corners=[outer[2],outer[1],outer[0],mix(outer[9],outer[0],-.29)];
  court.forEach((p,i)=>{
    const j=(i+1)%4;
    roof(mesh,[corners[i],p,court[j],corners[j]],8.34,11);
  });
  // Ember R6: capped lioz chimney stacks on the four range ridges,
  // tops held below the registered 11 m peak (near and middle tiers).
  if (tier<2) court.forEach((p,i)=>{
    const j=(i+1)%4;
    const m=mix(mix(corners[i],corners[j],.5),mix(p,court[j],.5),.5);
    const stack=half=>[[-half,-half],[half,-half],[half,half],[-half,half]]
      .map(([dx,dz])=>[m[0]+dx,m[1]+dz]);
    mesh.solid('lioz',stack(.55),()=>9.7,10.7);
    mesh.solid('lioz',stack(.75),()=>10.7,10.85);
  });
  mesh.finish();
}

const church=['white','tile','dark','lioz'];
export const regional = {
  'farol-do-cabo-de-sines':[sines,['white','glass','red','dark']],
  'matriz-de-reguengos-de-monsaraz':[reguengos,church],
  'se-catedral-de-beja':[beja,church],
  'estacao-ferroviaria-de-evora':[station,['white','tile','blue','dark']],
  'torre-do-esporao':[esporao,['white','granite','lioz','dark']],
  'convento-das-bernardas':[bernardas,church],
};
