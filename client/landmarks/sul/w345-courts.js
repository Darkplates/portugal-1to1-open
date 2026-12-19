import { archivolt, traceriedParapet } from './w345-r26.js';
import { archCurve } from '../geometry.js';
import { Masonry } from './w240-masonry.js';
import { baseOf } from './wave4-geometry.js';
import { Face, arched, rectangle, shellFaces } from './w345-faces.js';
import { block, course, panel } from './w345-monuments.js';
import { light } from './w345-towers.js';
import { slit } from './w345-watch.js';

// The relief sits inside a shallow stone bed cut out of the parent wall.
function diamond(f,x,y,r,material) {
  const shape = [[x-r,y],[x,y-r],[x+r,y],[x,y+r]];
  f.opening([[shape,0],[shape,.07,material==='azulejo' ? 'lioz' : material]],material);
}

function portal(f,x,y,pointed,fine) {
  const h = pointed ? 2.4 : 3.12, rise = pointed ? 2.75 : 1.26;
  const shape = m => [[x-1.42-m,y-m],[x+1.42+m,y-m],
    ...archCurve(2.84+2*m,rise+m,pointed,fine ? 16 : 8).reverse()
      .map(([u,v]) => [x+u,y+h+v])];
  const layers = [[shape(.45),0],[shape(.31),.09,'lioz']];
  if (fine) layers.push([shape(.2),.044,'lioz'],[shape(.12),.15,'lioz']);
  layers.push([shape(0),.18,'lioz'],[shape(0),.46,'lioz']);
  f.opening(layers,'dark');
  if (fine) {
    for (const side of [-1,1]) {
      const u = x+side*.69;
      for (let j=0; j<3; j++) f.bar('lioz',u-.5,y+.2+j*.71,1,.082,.46,.38);
    }
    f.bar('lioz',x-.055,y,.11,h+rise-.09,.46,.34);
  }
}

export function gracaFront(g,main,tier) {
  shellFaces(g,main,baseOf(main),8.5,'white',(f,i,k) => {
    if (k || f.w<6) return;
    course(f,8.08,'lioz',.24);
    // Ember R7: plinth course on the plain range faces and lioz
    // pilaster strips between the upper lights on those faces.
    if (i!==12) course(f,.5,'lioz',.34);
    if (i!==12) {
      const n = Math.floor(f.w/4.7);
      for (let j=0; j<n; j++) light(f,(j+.5)*f.w/n,5.05,1.08,1.68,!tier,'lioz','dark');
      if (!tier) for (let j=1; j<n; j++) panel(f,'lioz',f.w*j/n-.24,1.05,.48,3.7,.18);
      // Ember S0 R55: the same pilaster strips in the middle tier
      // on the two longest ranges, and dentils over alternate
      // upper lights under the eave course (near tier).
      if (tier===1 && f.w>40) for (let j=1; j<n; j++) panel(f,'lioz',f.w*j/n-.24,1.05,.48,3.7,.18);
      if (!tier && f.w>40) for (let j=0; j<n; j+=2) panel(f,'lioz',(j+.5)*f.w/n-.25,7.55,.5,.26,.18);
      return;
    }
    const x = f.w/2;
    portal(f,x,.82,false,!tier);
    for (const side of [-1,1]) {
      for (const offset of [2.41,4.52]) {
        const u = x+side*offset;
        panel(f,'lioz',u-.24,.77,.48,5.11);
        for (const y of [.23,5.92]) panel(f,'lioz',u-.37,y,.74,.45);
      }
      light(f,x+side*3.47,2.4,.75,1.52,!tier,'lioz','dark',true);
      // Ember S0 R55: sill panels under the front lights (near
      // and middle tiers), clear of the pilasters either side.
      if (tier<2) panel(f,'lioz',x+side*3.47-.65,2.0,1.3,.2,.18);
    }
    // Ember R7: dentils under the front string course, placed in the
    // gaps between the existing pilaster caps (near tier).
    if (!tier) for (const u of [1.7,4.3,5.375,6.45,8.85,10.45]) {
      if (u<f.w-.3) panel(f,'lioz',u-.16,6.08,.32,.26,.18);
    }
    course(f,6.45,'lioz',.23);
    const peak = m => [[x-3.92+m,6.75+m*.2],[x+3.92-m,6.75+m*.2],[x,7.99-m*.16]];
    f.opening([[peak(0),0],[peak(.5),.09,'lioz'],[peak(.86),.045,'lioz']],'white');
    if (!tier) f.bar('lioz',x-.39,7.06,.78,.42,.045,.009);
  });
}

export function gracaAttic(g,front,tier) {
  block(g,front,0,12.75,.02,5.7,4.65,.8,'lioz',(f,i) => {
    if (i) return;
    const x = f.w/2;
    light(f,x,13.19,1.42,1.45,!tier,'white','dark',true);
    for (const sign of [-1,1]) {
      const u = x+sign*1.98;
      panel(f,'white',u-.19,13.14,.38,2.24);
      if (!tier) diamond(f,x+sign*1.33,14.24,.29,'white');
    }
    course(f,15.46,'white');
    const peak = m => [[.11+m,15.77+m*.27],[f.w-.11-m,15.77+m*.27],[x,17.26-m*.35]];
    f.opening([[peak(0),0],[peak(.5),.09,'white'],[peak(.93),.04,'lioz']],'white');
  });
}

// Keep the four arcades on the actual inner ring of the Patio dos Gerais.
// The old axis-aligned rows crossed the courtyard at an angle.
export function collegeCourt(g,main,tier) {
  shellFaces(g,main,-1.3,14,'white',(f,i,k) => {
    if (k===1) {
      const n = Math.round(f.w/4.2), step = f.w/n;
      for (const y of [5.1,10.96,13.43]) course(f,y,'lioz',.29);
      for (let j=0; j<n; j++) {
        const x = (j+.5)*step;
        for (const y of [.31,6.04]) {
          const arch = r => [[x-r,y],[x+r,y],...archCurve(2*r,r,false,tier ? 5 : 10)
            .reverse().map(([u,h]) => [x+u,y+2.35+h])];
          const r = step*.36;
          f.opening([[arch(r+.23),0],[arch(r),.088,'lioz'],[arch(r),.84,'lioz']],'dark');
          if (tier) continue;
          for (const side of [-1,1]) panel(f,'lioz',x+side*(r+.34)-.084,y+2.19,.168,.27);
          if (y>5) {
            f.bar('lioz',x-r,y+.87,2*r,.13,.84,.16);
            for (let m=-2; m<=2; m++) f.bar('lioz',x+m*r*.35-.052,y,.104,.87,.84,.23);
          }
        }
      }
    } else if (!k && f.w>17) {
      course(f,13.41,'lioz',.29);
      const n = Math.floor(f.w/5.15);
      for (let j=0; j<n; j++) {
        const x = (j+.5)*f.w/n;
        casement(f,x,8.82,!tier);
        casement(f,x,2.44,false);
      }
    }
  });
}

function casement(f,x,y,fine) {
  const opening = rectangle(x-.55,y,1.1,1.79);
  f.opening([[rectangle(x-.72,y-.17,1.44,2.13),0],[opening,.19,'lioz']],'dark');
  if (fine) f.bar('lioz',x-.044,y,.088,1.79,.19,.04);
}

export function bejaConvent(g,main,tier) {
  const rich = g.detail>=2;
  shellFaces(g,main,baseOf(main),12.3,'white',(f,i,k) => {
    const x = f.w/2;
    if (!k && !i) {
      archivolt(f,{x,y:.59,half:2.06,spring:2.42,rise:2.78,depth:.91,pointed:true,tier:tier || !rich});
      if (rich) light(f,x,7.49,1.59,1.82,!tier,'lioz','dark',true);
      else if (!tier) casement(f,x,7.49,false);
    }
    if (!rich && (tier || !g.detail || k)) return;
    if (!k) course(f,10.87,'lioz',.24);
    // Ember R6: lioz plinth course on all faces and an inter-floor
    // string course on the outer faces away from the portal face.
    course(f,.08,'lioz',.38);
    if (!k && i) course(f,4.9,'lioz',.26);
    const n = Math.floor(f.w/(k ? 4.3 : 5.2));
    for (let j=0; j<n; j++) {
      const u = (j+.5)*f.w/n;
      if (!k && !i && (Math.abs(u-x)<3 || Math.abs(Math.abs(u-x)-9.17)<1.65)) continue;
      casement(f,u,6.87,rich && !tier);
      // Ember R6: ground-floor casements under the upper windows,
      // filling the previously blank lower storey (high-detail near).
      if (!k && rich && !tier) casement(f,u,1.55,true);
    }
    if (rich && !k && (i===0 || i===1 && !tier) && f.w>=3) traceriedParapet(f,tier);
    // Ember S0 R54: lioz pilaster strips between the ground-floor
    // lights and sill panels under the upper lights on the portal
    // face, clear of the archivolt (near tier).
    if (!tier && !k && i===0) {
      for (let j=1;j<n;j++) {
        const u = j*f.w/n;
        if (Math.abs(u-x)<3.4) continue;
        panel(f,'lioz',u-.09,1.0,.18,3.2,.16);
      }
      for (let j=0;j<n;j++) {
        const u = (j+.5)*f.w/n;
        if (Math.abs(u-x)<3 || Math.abs(Math.abs(u-x)-9.17)<1.65) continue;
        panel(f,'lioz',u-.55,6.15,1.1,.22,.16);
      }
    }
  });
}

export function castroTower(sx,sz,tier) {
  return (g,x,y,z,r,h,seats) => {
    const ring = Array.from({length:seats},(_,i) => {
      const a = i*2*Math.PI/seats;
      return [x+r*Math.sin(a),z+r*Math.cos(a)];
    });
    shellFaces(g,{rings:[ring]},y,y+h,'sandstone',(f,i) => {
      const a = (i+.5)*2*Math.PI/seats;
      if (sx*Math.sin(a)+sz*Math.cos(a)<.14) return;
      const u = f.w/2;
      slit(f,u,i%2 ? 3.52 : 6.32,1.11,!tier);
      if (!tier) {
        course(f,.65,'lioz',.31);
        course(f,8.58,'lioz',.17);
        for (const dx of [-.38,.38]) panel(f,'lioz',u+dx-.09,8.09,.18,.25);
      }
    });
  };
}

export function clockStage(g,b,tier) {
  block(g,b,0,b.y-.3,0,4.65,17.12,4.55,'white',f => {
    const x = f.w/2, y = b.y+13.77;
    const length = tier ? 16 : 32;
    const dial = r => Array.from({length},(_,i) => {
      const a = i*2*Math.PI/length;
      return [x+r*Math.cos(a),y+r*Math.sin(a)];
    });
    f.opening([[dial(1.23),0],[dial(1.08),.075,'iron'],[dial(.99),.19,'iron']],'white');
    function radial(a,start,end,w,depth) {
      const point = (r,d) => [x+r*Math.sin(a)+d*Math.cos(a),y+r*Math.cos(a)-d*Math.sin(a)];
      f.relief('iron',[point(start,-w),point(start,w),point(end,w),point(end,-w)],.19,depth);
    }
    radial(.93,-.105,.52,.056,.04);
    radial(-.12,-.11,.76,.038,.018);
    if (!tier) {
      for (let j=0; j<12; j++) radial(j*Math.PI/6,.79,.96,j%3 ? .032 : .062,.129);
      for (const sign of [-1,1]) {
        panel(f,'iron',x+sign*1.93-.057,b.y+12.02,.114,4.08);
        diamond(f,x+sign*1.46,b.y+15.53,.22,'iron');
      }
    }
    light(f,x,b.y+8.13,.87,1.66,!tier,'iron','dark',true);
    light(f,x,b.y+3.46,.65,1.22,!tier,'iron','dark');
  });
}

export function taviraNave(g,x,z,d,side,tier) {
  block(g,{x,z,yaw:0},0,0,0,.67,8,d,'white',(f,i) => {
    if (i!==(side<0 ? 3 : 1)) return;
    course(f,7.56,'lioz');
    course(f,.59,'lioz',.37);
    for (let j=0; j<5; j++) {
      const u = (j+.5)*d/5;
      light(f,u,4.74,1.06,1.65,!tier,'lioz','azulejo',true);
      if (!tier) panel(f,'lioz',u-.86,4.32,1.72,.23);
    }
    for (let j=0; j<=5; j++) {
      const u = .38+j*(d-.76)/5;
      panel(f,'lioz',u-.18,1.42,.36,5.55);
      if (!tier) for (const y of [1.05,7.04]) panel(f,'lioz',u-.3,y,.6,.28);
    }
  });
}

// Preserve the through opening of the existing stone arch, down to its
// per-preset chord spacing. Both faces share one intrados.
export function taviraPortal(g,x,z,tier) {
  const mesh = new Masonry(g), c = 3.75;
  const curve = archCurve(3.9,1.95,false,[6,9,14,20][g.detail]);
  const outline = [[0,0],[1.8,0],...curve.map(([u,h]) => [c+u,3.9+h]),
    [5.7,0],[7.5,0],[7.5,8.1],[0,8.1]];
  for (const sign of [-1,1]) {
    const f = new Face(mesh,[x-sign*c,z+sign*.27],[x+sign*c,z+sign*.27],0,8.1);
    if (sign>0) {
      f.strip('lioz',outline,.54,outline,0);
      for (let j=1; j<curve.length; j++) {
        const [a,b] = curve[j-1], [u,v] = curve[j];
        const p = (t,r) => [c+r*(a+t*(u-a)),3.9+r*(b+t*(v-b))];
        const stone = [p(.04,1.02),p(.96,1.02),p(.96,1.21),p(.04,1.21)];
        f.opening([[stone,0],[stone,.065,'lioz']],j%2 ? 'white' : 'lioz');
      }
      for (const s of [-1,1]) {
        for (let j=0; j<(tier ? 3 : 8); j++) {
          const h = 3.89/(tier ? 3 : 8);
          panel(f,'white',c+s*2.15-.15,.025+j*h,.3,h-.045);
        }
        diamond(f,c+s*1.76,6.1,.38,'azulejo');
      }
      course(f,6.73,'white',.24);
      course(f,7.76,'white',.19);
      for (const u of [c-1.11,c,c+1.11]) {
        const plaque = rectangle(u-.37,7.07,.74,.56);
        f.opening([[plaque,0],[plaque,.11,'lioz']],'azulejo');
        if (!tier) f.bar('lioz',u-.095,7.14,.19,.42,.11,.016);
      }
    }
    f.finish('lioz',outline);
  }
  mesh.finish();
}

// The church entrance is on the narrow end of the survey facing the street.
// The three open bays are the front of the galilee rather than portals
// attached to the wall. The recessed plane simplifies its internal doors.
export function collegeGalilee(g, church, tier) {
  shellFaces(g,church,0,17,'white',(f,i)=>{
    if (i!==2) return;
    const step=f.w/4.15, center=f.w/2;
    course(f,6.27,'lioz',.46);
    course(f,12.76,'lioz',.38);
    for (const u of [-step,0,step]) {
      const n=tier ? 5 : 9;
      const shape=arched(center+u,.14,step*.39,3.52,1.22,n);
      const inner=arched(center+u,.17,step*.34,3.43,1.13,n);
      f.opening([[shape,0],[inner,.21,'lioz'],[inner,2.08,'white']],tier===2 ? 'lioz' : 'dark');
      if (tier===2) continue;
      const window=rectangle(center+u-.62,8.32,1.24,2.54);
      f.opening([[rectangle(center+u-.80,8.15,1.60,2.89),0],
        [window,.11,'lioz'],[window,.32,'lioz']],'dark');
    }
    for (const u of [center-step*1.53,center+step*1.53]) {
      panel(f,'lioz',u-.23,.11,.46,5.81,.074);
    }
  });
}
