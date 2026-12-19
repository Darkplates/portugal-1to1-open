import { archCurve } from '../geometry.js';
import { Masonry } from './w240-masonry.js';
import { baseOf, position } from './wave4-geometry.js';
import { arched, Face, rectangle, shellFaces } from './w345-faces.js';
import { block, course, panel } from './w345-monuments.js';
import { light } from './w345-towers.js';
import { postern, slit } from './w345-watch.js';

// The bay is an extrusion of an open arch, not a closed doorway.
// Retain the original faceted intrados, including the odd Medium count.
export function seaGate(g, frame, tier) {
  const mesh = new Masonry(g), low = frame.y-.18, high = low+5.05;
  const x = 5.05, spring = low+2.35;
  const curve = archCurve(2.45,1.09,false,[6,9,14,20][g.detail]);
  const outline = [[0,low],[x-1.225,low],...curve.map(([u,h]) => [x+u,spring+h]),
    [x+1.225,low],[2*x,low],[2*x,high],[0,high]];
  for (const sign of [-1,1]) {
    const end = u => {
      const [px,,pz] = position(frame,sign*u,sign*1.305);
      return [px,pz];
    };
    const f = new Face(mesh,end(-x),end(x),low,high);
    if (sign===1) f.strip('sandstone',outline,2.61,outline,0);
    course(f,high-.48,'lioz',.18);
    // Each wedge sits beyond its own chord of the original arch.
    for (let j=1; j<curve.length; j++) {
      const [a,b] = curve[j-1], [c,d] = curve[j];
      const p = (t,s) => [x+s*(a+t*(c-a)),spring+s*(b+t*(d-b))];
      const r = Math.abs(a+c)<.2 ? 1.43 : 1.33;
      const stone = [p(.04,1.025),p(.96,1.025),p(.96,r),p(.04,r)];
      f.opening([[stone,0],[stone,.047,'sandstone']],'lioz');
    }
    for (const side of [-1,1]) {
      const n = tier ? 3 : 7;
      for (let j=0; j<n; j++) {
        const w = j%2 ? .39 : .49;
        panel(f,'lioz',x+side*(1.26+w/2)-w/2,low+.05+j*2.28/n,w,2.28/n-.025);
      }
      panel(f,'lioz',x+side*2.04-.21,spring-.1,.42,.18);
      if (!tier) {
        const left = side<0 ? .12 : x+2.4;
        for (let j=0; j<4; j++) panel(f,'lioz',left,low+.06+j*.31,2.52,.265);
        for (let j=0; j<5; j++) {
          const w = j%2 ? .4 : .62;
          panel(f,'lioz',side<0 ? .12 : f.w-w-.12,low+1.38+j*.61,w,.56);
        }
      }
    }
    if (sign<0) {
      panel(f,'lioz',x-.49,high-1.04,.98,.46,.085);
      if (!tier) for (const y of [high-.92,high-.76]) f.bar('sandstone',x-.36,y,.72,.05,.085,.023);
    }
    f.finish('sandstone',outline);
  }
  mesh.finish();
}

// Only replace long, exposed runs of the roofless power house. Every
// wall keeps its original local floor, broken crown and return depth.
export function industrialWall(g, tier) {
  return (i,frame,y,w,h,d) => {
    if (i!==0 && !(g.detail>=2 && [2,7,13].includes(i))) return false;
    block(g,frame,0,y,0,w,h,d,'brick',(f,edge) => {
      if (edge!==0) return;
      const n = Math.floor(w/4.7);
      course(f,f.high-.53,'schist',.18);
      for (let j=0; j<n; j++) {
        const x = (j+.5)*w/n;
        const path = r => arched(x,f.high-4.37-r,.89+r,2.41+r,.49+r,tier ? 4 : 8);
        const throat = path(0);
        f.opening([[path(.28),0],[throat,.09,'schist'],[throat,.41,'brick']],'dark');
        if (!tier) {
          panel(f,'schist',x-1.34,f.high-5.01,2.68,.22);
          if (j) panel(f,'schist',j*w/n-.22,y+.18,.44,h-.92);
          for (const a of [-1,1]) f.bar('brick',x+a*.78-.06,f.high-4.34,.12,2.34,.41,.13);
        }
      }
    });
    return true;
  };
}

export function mineTower(g,part,top,tier) {
  shellFaces(g,part,baseOf(part),top,'schist',(f,i) => {
    const x = f.w/2;
    course(f,top-.49,'brick',.23);
    course(f,top-3.23,'brick',.24);
    if (i!==3) light(f,x,top-2.57,1.04,1.09,false,'brick','dark',true);
    if (!tier) {
      if (i!==3) for (let j=0; j<5; j++) f.bar('brick',x-.51,top-2.49+j*.21,1.02,.08,.29,.12);
      for (const u of [.09,f.w-.36]) panel(f,'brick',u,top-8.51,.27,5.08);
    }
    const door = i===3;
    light(f,x,top-(door ? 8.53 : 6.03),door ? 1.16 : .44,door ? 2.26 : 1.4,!tier,'brick','dark',door);
  });
}

export function schistBody(tier, site) {
  return (g,stone,x,y,z,w,h,d) => {
    if (tier===2) return g.box(stone,x,y,z,w,h,d);
    block(g,{x,z,yaw:0},0,y,0,w,h,d,stone,(f,i) => {
      const tall = h>12, top = f.high, u = f.w/2;
      // The three secondary turrets have much narrower faces than
      // the keep. Use a single high slit and a short run of quoins.
      const turret = site==='monsaraz' && !tall;
      if (turret) slit(f,u,top-3.45,1.35,!tier);
      else if (tall && i===1) postern(f,u,top-5.56,!tier,true);
      else if (site==='alcoutim' && i===0) light(f,u,1,1.53,2.2,!tier,'sandstone','dark',true);
      else for (const sign of [-1,1]) slit(f,u+sign*f.w*.19,top-3.45,1.35,!tier);
      course(f,top-.79,'sandstone',.26);
      if (tier) return;
      const n = tall ? 8 : turret ? 3 : 5;
      for (let j=0; j<n; j++) {
        const width = j%2 ? .67 : .43;
        for (const a of [.07,f.w-width-.07]) panel(f,'sandstone',a,top-1.61-j*.72,width,.65);
      }
      if (site==='alcoutim') for (let j=1; j<6; j++) panel(f,'schist',j*f.w/6-.1,top-1.26,.2,.24,.21);
    });
  };
}

export function archaeology(g,b,tier) {
  block(g,{...b,yaw:0},5,0,-7,19.5,3.75,8.1,'sandstone',(f,i) => {
    const n = i%2 ? 2 : 5;
    course(f,3.24,'schist',.24);
    for (let j=0; j<n; j++) {
      const x = (j+.5)*f.w/n, door = !i && j===2;
      light(f,x,door ? .24 : 1.02,door ? 1.82 : .98,door ? 2.01 : 1.44,!tier,'schist','dark',door);
      if (!tier && j) panel(f,'schist',j*f.w/n-.16,.12,.32,3.01);
      if (!tier && !door) panel(f,'schist',x-.75,.56,1.5,.19);
    }
  });
}

export function misericordia(g,part,tier) {
  shellFaces(g,part,-.3,6.5,'white',(f,i) => {
    if (f.w<2) return;
    const x = f.w/2;
    course(f,6.02,'sandstone',.24);
    if (!i) {
      light(f,x,.12,2.2,2.54,!tier,'sandstone','dark',true);
      for (const sign of [-1,1]) {
        const u = x+sign*1.57;
        panel(f,'sandstone',u-.16,.04,.32,3.37);
        light(f,x+sign*2.37,3.91,.73,1.04,!tier,'sandstone','dark');
      }
      panel(f,'sandstone',x-1.84,3.5,3.68,.23);
      const peak = [[x-1.74,3.79],[x+1.74,3.79],[x,4.87]];
      f.opening([[peak,0],[peak,.13,'sandstone']],'sandstone');
      if (!tier) {
        f.bar('white',x-.075,3.9,.15,.78,.13,.036);
        f.bar('white',x-.33,4.22,.66,.13,.13,.031);
      }
    } else {
      const n = Math.max(1,Math.floor(f.w/4.4));
      for (let j=0; j<n; j++) light(f,(j+.5)*f.w/n,3.61,.71,1.09,!tier,'sandstone','dark',true);
    }
    if (!tier && i) course(f,.09,'sandstone',.23);
  });
}

export function alcaidaria(g,part,top,tier,floor=baseOf(part)) {
  shellFaces(g,part,floor,top,'sandstone',(f,i) => {
    if (f.w<5) return;
    course(f,top-.93,'lioz',.22);
    const n = Math.max(1,Math.floor(f.w/4.48));
    for (let j=0; j<n; j++) {
      const x = (j+.5)*f.w/n, entrance = i===20 && j===3;
      if (entrance) {
        const p = r => arched(x,.22-r*.35,1.26+r,2.69+r*.35,1.24+r,tier ? 6 : 12);
        const a = p(0);
        f.opening([[p(.49),0],[p(.33),.14,'lioz'],[a,.05,'lioz'],[a,.58,'sandstone']],'dark');
        panel(f,'lioz',x-1.81,4.93,3.62,.31);
        if (!tier) for (let k=0; k<9; k++) f.bar('sandstone',x-1.15+k*.28,.22,.061,2.78,.58,.43);
      } else {
        light(f,x,top-4.04,.85,1.52,!tier,'lioz','dark',i===20);
        if (!tier) panel(f,'lioz',x-.79,top-4.52,1.58,.22);
      }
    }
  });
}

export function louleTower(g,frame,u,v,w,h,tier) {
  block(g,frame,u,-1.5,v,w,h,w*.86,'sandstone',f => {
    const x = f.w/2;
    const outer = rectangle(x-.44,h-5,.88,1.79), inner = rectangle(x-.13,h-4.8,.26,1.37);
    f.opening([[outer,0],[inner,.14,'lioz'],[inner,.43,'sandstone']],'dark');
    course(f,h-2.41,'lioz',.22);
    if (!tier) {
      for (const a of [.08,f.w-.57]) panel(f,'lioz',a,h-5.36,.49,2.8);
      panel(f,'lioz',x-.64,h-5.28,1.28,.17);
    }
  });
}

export function miraFort(g,part,tier) {
  shellFaces(g,part,baseOf(part),5.8,'white',(f,i,court) => {
    if (f.w<4) return;
    course(f,5.17,'sandstone',.24);
    // Ember R6: sandstone plinth and inter-floor string courses, with
    // pilaster strips between the windows on the outer faces (near).
    // The mid course stops on the door face, whose side panels rise
    // into that band.
    if (!court) course(f,.55,'sandstone',.5);
    if (!court && i!==4) course(f,4.3,'sandstone',.26);
    const n = !court && i===4 ? 3 : Math.max(1,Math.floor(f.w/4.35));
    for (let j=0; j<n; j++) {
      const x = (j+.5)*f.w/n, door = !court && i===4 && j===1;
      if (door) {
        light(f,x,1.48,1.74,2.29,!tier,'sandstone','dark',true);
        for (const a of [-1,1]) panel(f,'sandstone',x+1.34*a-.14,1.19,.28,3.32);
        panel(f,'sandstone',x-1.67,4.63,3.34,.29);
      } else {
        light(f,x,2.52,.76,1.45,!tier,'sandstone','dark');
        if (!tier) panel(f,'sandstone',x-.68,2.02,1.36,.21);
      }
    }
    if (!tier && !court) for (let j=1;j<n;j++)
      panel(f,'sandstone',j*f.w/n-.14,1.25,.28,2.85);
  });
}
