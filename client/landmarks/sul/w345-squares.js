import { archivolt, franciscanGalilee } from './w345-r26.js';
import { archCurve } from '../geometry.js';
import { baseOf, box } from './wave4-geometry.js';
import { arched, rectangle, shellFaces } from './w345-faces.js';
import { block, course, panel } from './w345-monuments.js';
import { light } from './w345-towers.js';

export function disc(x,y,r,n) {
  return Array.from({length:n},(_,i) => {
    const a = i*2*Math.PI/n;
    return [x+r*Math.cos(a),y+r*Math.sin(a)];
  });
}

// Each spoke starts at the back of the recess. Its outer corners
// stop inside the polygonal rim at both resolutions.
export function oculus(f,x,y,r,fine) {
  const shape = scale => disc(x,y,r*scale,fine ? 24 : 12);
  f.opening([[shape(1.25),0],[shape(1.12),.11,'lioz'],[shape(1),.065,'white'],
    [shape(1),.36,'lioz']],'dark');
  const count = fine ? 12 : 6;
  for (let i=0; i<count; i++) {
    const a = i*Math.PI*2/count;
    const p = (t,s) => [x+r*(t*Math.cos(a)-s*Math.sin(a)),y+r*(t*Math.sin(a)+s*Math.cos(a))];
    f.relief('lioz',[p(.14,-.034),p(.96,-.034),p(.96,.034),p(.14,.034)],.36,.17);
  }
  f.relief('lioz',shape(.16),.36,.09);
}

export function entrance(f,x,y,w,spring,rise,pointed,fine) {
  const path = m => [[x-w/2-m,y-m],[x+w/2+m,y-m],
    ...archCurve(w+2*m,rise+m,pointed,fine ? 14 : 8).reverse().map(([u,h]) => [x+u,y+spring+h])];
  const layers = [[path(.43),0],[path(.31),.105,'lioz']];
  if (fine) layers.push([path(.22),.056,'lioz'],[path(.11),.16,'lioz']);
  layers.push([path(0),.09,'lioz'],[path(0),.43,'lioz']);
  f.opening(layers,'dark');
  if (fine) {
    f.bar('lioz',x-.053,y,.106,spring+rise-.1,.43,.28);
    for (const sign of [-1,1]) {
      const u = x+sign*w*.25;
      for (let i=1; i<=3; i++) f.bar('lioz',u-w*.19,y+i*spring/4,w*.38,.083,.43,.34);
    }
  }
}

export function pier(f,x,base,h,trim='lioz') {
  panel(f,trim,x-.205,base+.42,.41,h-.84);
  for (const y of [base,base+h-.36]) panel(f,trim,x-.33,y,.66,.36);
}

export function portalegreFront(g,main,top,tier) {
  shellFaces(g,main,baseOf(main),top,'white',(f,i,k) => {
    if (k || f.w<6) return;
    if (i===6) {
      // The local origin of the triple portal is at z = -2.80.
      const x = 8.83;
      archivolt(f,{x,y:-6.37,half:1.85,spring:3.85,rise:1.37,depth:.74,tier});
      for (const s of [-1,1]) {
        entrance(f,x+s*6.17,-6.36,1.73,2.77,.84,false,!tier);
        pier(f,x+s*3.47,-6.71,17.92);
        light(f,x+s*6.17,4.42,1.67,3.03,!tier,'lioz','dark',true);
      }
      light(f,x,3.6,2.18,4.04,!tier,'lioz','dark',true);
      course(f,11.44,'lioz',.37);
      panel(f,'lioz',x-3.1,.14,6.2,.37);
      if (!tier) {
        for (const u of [x-6.17,x,x+6.17]) {
          const y = u===x ? 3.04 : 3.86;
          panel(f,'lioz',u-1.42,y,2.84,.28);
          panel(f,'lioz',u-1.51,8.91,3.02,.29);
        }
        // Ember R6: dentil row between the window heads and the
        // crown course, skipping the two pier panels (near tier).
        for (let u=.9;u<f.w-.8;u+=1.7) {
          if (Math.abs(u-(x-3.47))<.8 || Math.abs(u-(x+3.47))<.8) continue;
          panel(f,'lioz',u-.25,10.35,.5,.3);
        }
      }
    } else {
      const n = Math.floor(f.w/5.6);
      course(f,top-.64,'lioz',.29);
      // Ember R6: lioz plinth course under the arched upper windows
      // on the long faces.
      course(f,.15,'lioz',.45);
      for (let j=0; j<n; j++) {
        light(f,(j+.5)*f.w/n,6.53,1.31,3.55,!tier,'lioz','dark',true);
      }
      // Ember R51: lioz bay pilasters between the windows on the
      // long faces (middle tier, and near tier at high detail).
      // Trim panels only, so the Round 9 dark count of 32 is
      // unchanged.
      if (f.w>=12 && (tier===1 || (g.detail>=2 && f.w>=36)))
        for (let j=1; j<n; j++) panel(f,'lioz',f.w*j/n-.24,.8,.48,8.6,.16);
    }
  });
}

export function faroBells(g,t,tier) {
  block(g,{x:t.x,z:t.z,yaw:0},0,8.1,0,t.w,12.1,t.d,'lioz',(f,i) => {
    const x = f.w/2;
    course(f,19.56,'white',.23);
    course(f,14.01,'white',.22);
    if (!i) oculus(f,x,11.52,1.27,!tier);
    else light(f,x,10.43,.74,1.83,!tier,'white','dark',true);
    // The pair of street arches defines the original foremost extent.
    // Cut new bell recesses only on the other three faces.
    if (i) for (const s of [-1,1]) {
      const u = x+s*f.w*.213;
      const shape = r => arched(u,14.94,r,2.42,r,tier ? 6 : 12);
      f.opening([[shape(1.53),0],[shape(1.27),.1,'white'],[shape(1.27),.54,'lioz']],'dark');
      if (!tier) {
        f.bar('white',u-1.16,17.19,2.32,.19,.54,.28);
        const bell = [[-.88,0],[.88,0],[.88,.18],[.59,.49],[.43,1.35],[.2,1.53],
          [-.2,1.53],[-.43,1.35],[-.59,.49],[-.88,.18]];
        f.relief('lioz',bell.map(([a,b])=>[u+a,15.66+b]),.54,.21);
        f.relief('white',disc(u,15.57,.14,8),.54,.29);
      }
    }
    if (!tier) for (const sign of [-1,1]) for (let j=0; j<8; j++) {
      const w = j%2 ? .33 : .52;
      panel(f,'white',sign<0 ? .08 : f.w-.08-w,8.26+j*.7,w,.62);
    }
  });
}

// The original 13 bays on the quay side set the envelope. Each of the
// opposite and end elevations has its own surveyed edge and bay spacing.
export function hall(g,part,tier) {
  shellFaces(g,part,-.2,6,'brick',f => {
    if (f.w<7) return;
    const [x,,z] = f.point(f.w/2,0);
    course(f,5.53,'white',.19);
    course(f,.22,'white',.27);
    if (z>12 && Math.abs(x)<67) return;
    const n = Math.max(2,Math.round(f.w/4.7));
    const step = f.w/n;
    for (let j=0; j<n; j++) {
      const u = (j+.5)*step;
      const door = j===Math.floor(n/2);
      const y = door ? .64 : 1.33;
      const half = Math.min(1.41,step*.315);
      const shape = r => arched(u,y,half+r,3.85-y,1.04+r,tier ? 4 : 6);
      f.opening([[shape(.21),0],[shape(0),.077,'white'],[shape(0),.34,'brick']],'dark');
      if (!tier) {
        f.bar('white',u-half,3.69,2*half,.09,.34,.18);
        f.bar('white',u-.05,y,.1,4.83-y,.34,.145);
        if (!door) panel(f,'white',u-half-.24,1,2*half+.48,.19);
        else panel(f,'white',u-.14,5.17,.28,.24);
      }
    }
  });
}

export function lagosUpper(g,main,y,top,tier) {
  shellFaces(g,main,y,top,'white',(f,i) => {
    course(f,top-.36,'lioz',.18);
    if (!i || i===2) {
      // The short east return is split at the survey vertex. Centre
      // the arms on the street axis, away from both projecting sills.
      const x = i ? .83 : f.w/2;
      const shape = r => [[0,-.8],[.55,-.4],[.55,.55],[-.55,.55],[-.55,-.4]]
        .map(([u,v]) => [x+r*u,y+1.91+r*v]);
      f.opening([[shape(1.19),0],[shape(1),.115,'lioz']],'lioz');
      if (!tier) {
        for (const [a,b] of [[0,0],[.27,0],[-.27,0],[0,.28],[0,-.28]]) {
          f.relief('white',disc(x+a,y+1.91+b,.092,8),.115,.034);
        }
      }
    }
    if (i===0 || i===3) {
      for (const u of [.55,f.w-.55]) pier(f,u,y+.45,2.77);
    }
    if (i>=3) {
      const n = i===3 ? 4 : 2;
      for (let j=0; j<n; j++) light(f,(j+.5)*f.w/n,y+.94,1,1.43,!tier,'lioz','dark');
    }
  });
}

export function lagosWindow(g,f,u,y,v,tier) {
  // Retain the projecting surround and sill. The glazing and grille
  // are contained by the original 90 mm pane, including on the return.
  box(g,'lioz',f,u,y-.12,v,1.33,1.67,.14);
  box(g,'lioz',f,u,y-.15,v+.14,1.41,.13,.22);
  block(g,f,u,y,v+.09,1.05,1.43,.09,'lioz',(face,i) => {
    if (i) return;
    const pane = rectangle(.078,y+.08,.894,1.27);
    face.opening([[rectangle(.027,y+.03,.996,1.37),0],[pane,.042,'lioz']],'dark');
    if (!tier) {
      for (let j=1; j<=3; j++) face.bar('lioz',.078+.2235*j-.021,y+.08,.042,1.27,.042,.011);
      for (const h of [.48,.93]) face.bar('lioz',.078,y+h,.894,.04,.042,.018);
    }
  });
}

export function franciscan(g,main,x,z,tier) {
  shellFaces(g,main,-.5,10,'white',(f,i) => {
    if (i===22) franciscanGalilee(f,tier);
    else if (tier<2 && f.w>9) {
      const n = Math.floor(f.w/5.15);
      for (let j=0; j<n; j++) light(f,(j+.5)*f.w/n,5.21,1.1,2.08,!tier,'lioz','dark');
      // Ember R7: lioz pilaster strips between the galilee lights, a
      // plinth course under them and dentils under the eave course.
      for (let j=1; j<n; j++) panel(f,'lioz',f.w*j/n-.26,1.05,.52,7.55,.18);
      course(f,.48,'lioz',.34);
      if (!tier) for (let u=2.6; u<f.w-2.6; u+=3.8) panel(f,'lioz',u-.17,9.02,.34,.26,.18);
    }
    if (tier<2 && f.w>4) course(f,9.43,'lioz',.24);
  });
  if (tier===2) {
    g.box('white',x,0,z,23.2,22,56.9);
    return;
  }
  block(g,{x,z,yaw:0},0,0,0,23.2,22,56.9,'white',(f,i) => {
    course(f,21.13,'lioz',.41);
    // Ember R7: recessed plinth and sill courses on the nave block,
    // with corner quoins and dentils under the top course (near tier).
    course(f,.62,'lioz',.38);
    if (!tier && i!==2) {
      for (const u of [.22,f.w-.74]) panel(f,'lioz',u,1.15,.52,19.2,.14);
      for (let u=2.8; u<f.w-2.8; u+=3.6) panel(f,'lioz',u-.18,20.55,.36,.3,.18);
    }
    if (!i) {
      oculus(f,f.w/2+4,15.46,2.14,!tier);
      for (const u of [4.13,8.52]) {
        light(f,u,12.77,1.39,4.42,!tier,'lioz','dark',true);
        if (!tier) panel(f,'lioz',u-1.11,12.25,2.22,.25);
        // Ember S0 R55: the same sill panels in the middle tier.
        if (tier===1) panel(f,'lioz',u-1.11,12.25,2.22,.25);
      }
      // Ember S0 R54: lioz pilaster strips on the front face,
      // clear of the lights and oculus (near and middle tiers).
      if (tier<2) for (const u of [1.8,11.0,20.4])
        panel(f,'lioz',u-.26,11.2,.52,5.3,.18);
    } else if (i!==2) {
      for (let j=0; j<5; j++) {
        const u = f.w/2+(j-2)*8.8;
        light(f,u,13.19,1.7,4.06,!tier,'lioz','dark',true);
        if (!tier) for (const s of [-1,1]) pier(f,u+s*1.65,12.32,6.37);
      }
      // Ember S0 R54: lioz pilaster strips between the upper
      // windows on the long faces (near and middle tiers).
      if (tier<2) for (let j=0; j<4; j++)
        panel(f,'lioz',f.w/2+(j-1.5)*8.8-.26,11.2,.52,5.3,.18);
      // Ember S0 R55: segmented lioz sill panels under the upper
      // lights (middle tier throughout; near tier at high detail),
      // clear of the piers between the lights.
      if (tier===1 || (!tier && g.detail>=2))
        for (let j=0; j<5; j++) {
          const u = f.w/2+(j-2)*8.8;
          panel(f,'lioz',u-1.1,12.76,2.2,.22,.18);
        }
    }
  });
}

export function taviraPair(g,maria,santiago,tier) {
  for (const part of [maria,santiago]) {
    const gothic = part===maria, base = gothic ? 0 : -2.6, top = gothic ? 12.8 : 9.3;
    shellFaces(g,part,base,top,'white',(f,i) => {
      if (f.w<4) return;
      course(f,top-.54,'lioz',.23);
      if (i===(gothic ? 16 : 0)) {
        const x = f.w/2;
        entrance(f,x,base+.58,3.28,3.54,gothic ? 2.67 : 1.13,gothic,!tier);
        for (const s of [-1,1]) pier(f,x+s*3.44,base+.18,top-base-1.17);
        if (gothic) oculus(f,x,9.54,1.24,!tier);
        else {
          const field = r => disc(x,5.53,r,16).map(([a,b]) => [a,5.53+(b-5.53)*1.24]);
          f.opening([[field(1.68),0],[field(1.47),.12,'lioz'],[field(1.35),.061,'white']],'lioz');
          if (!tier) {
            f.bar('white',x-.115,4.36,.23,2.29,.061,.018);
            f.bar('white',x-.83,5.73,1.66,.19,.061,.011);
          }
          for (const s of [-1,1]) light(f,x+s*5.54,2.17,1.21,2.35,!tier,'lioz','dark');
        }
      } else {
        const n = Math.max(1,Math.floor(f.w/5));
        for (let j=0; j<n; j++) light(f,(j+.5)*f.w/n,top-5.01,1.16,2.44,!tier,'lioz','dark',true);
      }
    });
  }
}
