import { baseOf, roof, shell } from './wave4-geometry.js';
import { arched, rectangle, shellFaces } from './w345-faces.js';
import { block, course, panel } from './w345-monuments.js';
import { light } from './w345-towers.js';
import { disc, entrance, oculus, pier } from './w345-squares.js';

function lozenge(f,x,y,r) {
  const rim = [[x-r,y],[x,y-r],[x+r,y],[x,y+r]];
  f.opening([[rim,0],[rim,.074,'lioz']],'lioz');
}

// Flank a doorway with moulded capitals. Keep even the small bosses
// inset from the original plane of the wall.
function jambs(f,x,y,offset,h,fine) {
  for (const sign of [-1,1]) {
    const u = x+sign*offset;
    pier(f,u,y,h);
    if (!fine) continue;
    for (let j=0; j<3; j++) {
      f.relief('white',disc(u+(j-1)*.172,y+h-.18,.064,8),.06,.014);
    }
  }
}

function portimao(f,x,fine) {
  entrance(f,x,.55,3.04,3.1,1.93,true,fine);
  jambs(f,x,.11,2.44,3.75,fine);
  for (const sign of [-1,1]) {
    pier(f,x+sign*8.9,.13,8.94);
    light(f,x+sign*5.52,4.14,1.01,2.18,fine,'lioz','dark',true);
    if (fine) {
      panel(f,'lioz',x+sign*5.52-.87,3.72,1.74,.22);
      lozenge(f,x+sign*2.39,4.53,.39);
    }
  }
  light(f,x,6.86,1.51,1.86,fine,'lioz','dark',true);
  panel(f,'lioz',x-1.21,6.38,2.42,.25);
}

function chapel(f,x,fine) {
  // The plaque sits between the crown of the arch and the eaves.
  entrance(f,x,.47,1.55,1.68,.78,false,fine);
  const slab = rectangle(x-1.06,3.51,2.12,.51);
  f.opening([[slab,0],[slab,.11,'lioz']],'lioz');
  if (fine) {
    for (let i=0; i<2; i++) {
      const w = i ? 1.68 : 1.34;
      f.bar('white',x-w/2,3.64+i*.18,w,.058,.11,.025);
    }
    for (const s of [-1,1]) {
      pier(f,x+s*1.63,.18,3.13);
      lozenge(f,x+s*1.63,3.71,.23);
    }
  }
}

function querenca(f,x,fine) {
  entrance(f,x,.53,1.89,2.24,1.07,true,fine);
  jambs(f,x,.11,1.83,2.85,fine);
  light(f,x,4.86,1.02,1.66,fine,'lioz','dark');
  panel(f,'lioz',x-.92,4.39,1.84,.22);
  if (fine) for (const s of [-1,1]) {
    pier(f,x+s*2.79,.16,6.82);
    lozenge(f,x+s*1.71,3.84,.36);
  }
}

function office(f,i,site,base,fine) {
  const n = Math.max(1,Math.floor(f.w/3.65));
  for (let j=0; j<n; j++) {
    const door = !i && j===Math.floor(n/2);
    const x = f.w*(j+.5)/n;
    const y = base+(door ? .39 : 1.44);
    light(f,x,y,door ? 1.44 : .93,door ? 2.45 : 1.51,fine,'lioz','dark',door);
    if (door && site==='office') {
      panel(f,'lioz',x-1.14,base+3.72,2.28,.61,.09);
      if (fine) f.bar('white',x-.86,base+3.96,1.72,.1,.09,.015);
    } else if (fine && !door && f.w/n>3.1) {
      for (const dx of [-1.04,.74]) panel(f,'lioz',x+dx,y,.3,1.52);
    }
  }
}

function cacela(f,x,fine) {
  entrance(f,x,.48,1.97,2.46,.92,false,fine);
  jambs(f,x,.13,1.86,3.04,fine);
  panel(f,'lioz',x-2.27,4.39,4.54,.23);
  light(f,x,5.08,.79,1.12,fine,'lioz','dark');
  if (fine) for (const s of [-1,1]) lozenge(f,x+s*1.19,5.62,.31);
}

function alvor(f,x,fine) {
  entrance(f,x,.53,2.58,2.47,1.62,true,fine);
  jambs(f,x,.12,2.18,3.19,false);
  oculus(f,x,6.73,.79,fine);
  if (!fine) return;
  for (const s of [-1,1])
    for (let j=0; j<4; j++) lozenge(f,x+s*2.16,3.76+j*.55,.21);
}

// The Carmo centre is a survey vertex.
export function parishNave(g,part,height,rise,site,tier) {
  const base = part.center[2], top = base+height, fine = tier===0;
  if (tier===2) shell(g,'white',part,top);
  else shellFaces(g,site==='alvor' ? {...part, coveredCaps:true} : part,baseOf(part),top,'white',(f,i) => {
    if (f.w<2.8) return;
    course(f,top-.43,'lioz',.18);
    if (site==='office' || site==='parish') return office(f,i,site,base,fine);
    if (site==='ossos') {
      if (i===5) chapel(f,4.42,fine);
      return;
    }
    if (site==='portimaoChurch' && !i) return portimao(f,10.95,fine);
    if (site==='querenca' && i===5) return querenca(f,6.66,fine);
    if (site==='cacelaChurch' && i===4) return cacela(f,3.71,fine);
    if (site==='alvor' && i===12) return alvor(f,3.52,fine);
    if (site==='alvor' && (i===10 || i===14)) {
      const x = i===10 ? 5.19 : 1.26;
      light(f,x,2.82,.91,1.64,fine,'lioz','dark');
      panel(f,'lioz',x-.85,2.4,1.7,.2);
      return;
    }
    if (site==='carmo' && (i===2 || i===3)) {
      const x = i===2 ? f.w-3.98 : 3.98;
      light(f,x,5.96,1.43,2.55,fine,'lioz','dark',true);
      panel(f,'lioz',x-1.13,5.51,2.26,.24);
      if (fine) {
        lozenge(f,x,9.96,.55);
        for (const s of [-1,1]) pier(f,x+s*1.25,1.18,3.98);
      }
      return;
    }
    if (f.w<5.4) return;
    const n = Math.floor(f.w/5.15);
    for (let j=0; j<n; j++) {
      const u = f.w*(j+.5)/n;
      if (site==='alvor' && i===9 && j===1) entrance(f,u,.51,1.75,2.13,1.05,true,fine);
      else light(f,u,top-4.1,1.03,1.94,fine,'lioz','dark',true);
    }
  });
  roof(g,'tile',part,top,rise);
  return top;
}

export function carmoBelfry(g,frame,u,y,v,w,h,tier) {
  block(g,frame,u,y,v,w,h,w,'white',(f,i) => {
    const x = f.w/2;
    if (i) {
      const shape = r => arched(x,y+h-3.28,r,1.4,.94,tier ? 5 : 10);
      f.opening([[shape(1.11),0],[shape(.86),.14,'lioz'],[shape(.86),.42,'lioz']],'dark');
      if (!tier) {
        f.bar('lioz',x-.78,y+h-1.92,1.56,.14,.42,.19);
        const bell = [[-.54,0],[.54,0],[.54,.12],[.36,.33],[.24,.92],[-.24,.92],[-.36,.33],[-.54,.12]];
        f.relief('lioz',bell.map(([a,b])=>[x+a,y+h-2.84+b]),.42,.13);
      }
    }
    if (i===2) return;
    light(f,x,y+12.56,.74,1.39,!tier,'lioz','dark',true);
    if (!i) {
      light(f,x,y+5.73,1.14,2.38,!tier,'lioz','dark');
      if (!tier) for (const s of [-1,1]) pier(f,x+s*1.4,y+.42,10.5);
    }
  });
}

export function lagosPortal(g,frame,y,tier) {
  block(g,frame,0,y,-.55,11.75,10.6,.95,'white',(f,i) => {
    if (i) return;
    const x = f.w/2;
    entrance(f,x,y+.48,2.14,2.9,.95,false,!tier);
    jambs(f,x,y+.08,1.92,3.54,!tier);
    panel(f,'lioz',x-2.38,y+4.98,4.76,.25);
    light(f,x,y+5.84,1.37,1.81,!tier,'lioz','dark',true);
    for (const sign of [-1,1]) {
      pier(f,x+sign*2.93,y+.18,9.31);
      if (!tier) lozenge(f,x+sign*1.68,y+6.84,.38);
    }
    course(f,y+9.65,'lioz',.2);
  });
}
