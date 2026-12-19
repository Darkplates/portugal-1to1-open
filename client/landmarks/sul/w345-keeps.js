import { archCurve } from '../geometry.js';
import { baseOf } from './wave4-geometry.js';
import { rectangle, shellFaces } from './w345-faces.js';
import { block, course, panel } from './w345-monuments.js';
import { light } from './w345-towers.js';
import { postern, slit } from './w345-watch.js';

// Cut the mouldings inward. A common spring line keeps successive orders
// concentric and lets the central pier carry both halves of a paired light.
function lancet(f, x, y, half, spring, rise, trim, fine, door = false) {
  const rim = door ? .46 : .23;
  const path = r => [[x-half-r,y-r*.34],[x+half+r,y-r*.34],
    ...archCurve(2*(half+r),rise+r,true,fine ? 10 : 4).reverse()
      .map(([u,h]) => [x+u,y+spring+h])];
  const inner = path(0), layers = [[path(rim),0]];
  if (fine) layers.push([path(rim*.67),.11,trim],[path(rim*.32),.036,trim]);
  layers.push([inner,.12,trim],[inner,.49,trim]);
  f.opening(layers,'dark');
  if (fine && door) {
    for (const sign of [-1,1]) {
      const centre = x+sign*half/2;
      for (const h of [.24,spring-.38]) f.bar(trim,centre-half*.42,y+h,half*.84,.095,.49,.42);
    }
  }
}

export function paired(f, x, y, trim, fine) {
  for (const sign of [-1,1]) lancet(f,x+sign*.82,y,.52,1.42,.84,trim,fine);
  panel(f,trim,x-1.81,y-.4,3.62,.24);
  if (!fine) return;
  panel(f,trim,x-.06,y,.12,1.48,.025);
  for (const dx of [-1.97,1.61]) panel(f,trim,x+dx,y+1.29,.36,.23);
}

function ashlar(f, low, top, trim, fine) {
  const n = Math.round((top-low)/(fine ? 1.14 : 3.1));
  for (let j=0; j<n; j++) {
    const w = j%2 ? .46 : .76, h = (top-low)/n;
    for (const x of [.09,f.w-w-.09]) panel(f,trim,x,low+j*h,w,h-.047,.05);
  }
}

// Narrow upper access and long slit windows on the marble tower;
// a higher landing, paired lights and a second tier of openings at Beja.
function marbleTower(f, i, beja, fine) {
  const x = f.w/2, level = beja ? 17.2 : 11.6, top = f.high-2.66;
  const trim = beja ? 'marble' : 'lioz';
  ashlar(f,f.low+.42,top-.24,'sandstone',fine);
  course(f,top,'sandstone',.24);
  if (!i) {
    const door = x+(beja ? -1.2 : .75), y = beja ? 8.1 : 4;
    lancet(f,door,y,beja ? 1 : .85,beja ? 2.88 : 2.1,beja ? 1.28 : 1.04,'sandstone',fine,true);
    for (const a of [-1,1]) {
      panel(f,trim,door+a*(beja ? 1.83 : 1.66)-.24,y,.48,beja ? 3.05 : 2.28);
    }
  } else slit(f,x,beja ? 9 : 5,2.1,fine);
  if (beja) {
    paired(f,x,level,'sandstone',fine);
    if (i%2) slit(f,x,27,2.64,fine);
    else paired(f,x,27,'sandstone',fine);
  } else {
    slit(f,x,level,2.37,fine);
    if (i%2) slit(f,x,18.64,1.88,fine);
    else lancet(f,x,18.1,.69,1.92,.88,'sandstone',fine);
  }
  if (fine) {
    for (const side of [-1,1]) {
      for (const y of [level-1.12,top-1.28]) {
        panel(f,'sandstone',x+side*2.9-1.28,y,2.56,.14);
      }
    }
    for (let j=1; j<=7; j++) panel(f,trim,j*f.w/8-.16,top-.82,.32,.49,.13);
  }
}

export function towerBody(site, tier) {
  return (g,stone,x,y,z,w,h,d) => {
    if (tier===2) return g.box(stone,x,y,z,w,h,d);
    const fine = tier===0;
    block(g,{x,z,yaw:0},0,y,0,w,h,d,stone,(f,i) => {
      const u = f.w/2;
      if (site==='marvao') {
        // The south wall walk meets an elevated entrance.
        if (i===3) postern(f,u,8.36,fine,true);
        else slit(f,u,8.65,1.95,fine);
        for (const side of [-1,1]) slit(f,u+side*2.09,14.18,1.65,fine);
        ashlar(f,5.3,17.33,'sandstone',fine);
        course(f,17.67,'schist',.31);
        if (fine) for (let j=1; j<=6; j++) panel(f,'schist',j*f.w/7-.14,18.32,.28,.32,.21);
      } else if (site==='sines') {
        if (!i) {
          paired(f,u,8.8,'sandstone',fine);
          for (const side of [-1,1]) light(f,u+side*2.06,5.11,.69,1.65,fine,'sandstone','dark');
        } else if (i===2) postern(f,u,5.3,fine,false);
        else slit(f,u,7.24,2.12,fine);
        course(f,11.67,'sandstone',.21);
        ashlar(f,3.2,11.44,'sandstone',fine);
      } else marbleTower(f,i,site==='beja',fine);
    });
  };
}

export function museumFaces(g, part, tier) {
  shellFaces(g,part,.6,8.8,'sandstone',(f,i) => {
    if (f.w<4) return;
    const count = Math.max(1,Math.floor(f.w/4));
    course(f,8.23,'granite');
    for (let j=0; j<count; j++) {
      const x = f.w*(j+.5)/count;
      const door = i===0 && j===1;
      light(f,x,5.21,1.06,1.81,!tier,'granite','dark');
      light(f,x,door ? .96 : 2,door ? 1.94 : .8,door ? 2.41 : 1.39,!tier,'granite','dark',door);
      if (!tier && j) {
        const pier = j*f.w/count-.15;
        panel(f,'granite',pier,1,.3,3.3);
        panel(f,'granite',pier,4.69,.3,3.33);
      }
    }
    if (!tier) course(f,4.39,'granite',.21);
  });
}

// Carved double ogee on the seaward elevation. The cusps and the
// moulded jambs belong to the same recessed stone surround.
function manueline(f, x, y, fine) {
  const path = r => {
    const w = 1.29+r, spring = y+1.49;
    const half = [[1,0],[.88,.18],[.68,.22],[.5,.58],[.32,.22],[.12,.18],[0,0]];
    const crest = half.concat(half.slice(0,-1).reverse().map(([a,b]) => [-a,b]));
    return [[x-w,y-r],[x+w,y-r],...crest.map(([u,h]) => [x+u*w,spring+r+h])];
  };
  const throat = path(0);
  const layers = [[path(.45),0],[path(.28),.13,'lioz']];
  if (fine) layers.push([path(.17),.025,'lioz']);
  f.opening([...layers,[throat,.18,'lioz'],[throat,.46,'sandstone']],'dark');
  f.bar('lioz',x-.065,y,.13,1.49,.46,.085);
  panel(f,'lioz',x-2.11,y-.81,4.22,.28);
  if (fine) {
    for (const sign of [-1,1]) {
      const u = x+sign*1.98;
      panel(f,'lioz',u-.14,y-.42,.28,2.67);
      panel(f,'lioz',u-.24,y+2.32,.48,.22);
      for (let j=0; j<5; j++) f.bar('sandstone',u-.14,y-.26+j*.49,.28,.08,.06,.015);
    }
    f.bar('lioz',x-1.29,y+.89,2.58,.075,.46,.26);
  }
}

export function governorsPalace(g, part, top, tier) {
  shellFaces(g,part,baseOf(part),top,'sandstone',(f,i) => {
    const x = f.w/2;
    if (f.w<5.4) return;
    course(f,top-.83,'lioz',.29);
    if (i===25) {
      manueline(f,x,top-4.52,!tier);
      for (const side of [-1,1]) slit(f,x+side*3.86,top-4.78,1.52,!tier);
      return;
    }
    const n = Math.max(1,Math.floor(f.w/5.5));
    for (let j=0; j<n; j++) {
      const u = (j+.5)*f.w/n;
      if (i===15 && j===1) postern(f,u,top-6.02,!tier,false);
      else light(f,u,top-4.1,.62,1.57,!tier,'lioz','dark');
      if (!tier && j) panel(f,'lioz',j*f.w/n-.19,top-5.67,.38,4.56);
    }
  });
}

export function aradeTower(g, frame, u, v, size, tier) {
  block(g,frame,u,-.6,v,size,14.45,size*.9,'ochre',(f,i) => {
    const n = size>8 && !(i%2) ? 3 : 2;
    for (let j=0; j<n; j++) {
      const x = (j+.5)*f.w/n;
      lancet(f,x,10.36,.41,1.27,.68,'sandstone',!tier);
      if (!tier) panel(f,'sandstone',x-.78,10.03,1.56,.17);
    }
    course(f,13.16,'sandstone',.27);
    course(f,9.42,'sandstone',.2);
    if (!tier) {
      for (const x of [.11,f.w-.46]) panel(f,'sandstone',x,9.79,.35,3.18);
      for (let j=1; j<=n*2; j++) panel(f,'sandstone',f.w*j/(n*2+1)-.14,12.76,.28,.26);
    }
  });
}
