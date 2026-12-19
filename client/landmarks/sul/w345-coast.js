import { archCurve } from '../geometry.js';
import { Masonry } from './w240-masonry.js';
import { baseOf } from './wave4-geometry.js';
import { Face, arched, rectangle, shellFaces } from './w345-faces.js';
import { course, panel } from './w345-monuments.js';
import { light } from './w345-towers.js';
import { paired } from './w345-keeps.js';

// Use the same polygon stations and linear radius changes as the lathes.
// The jambs, transoms and shadow planes follow the slope of each facet.
export function sanctuary(g,x,z,r,steps,tier) {
  const mesh = new Masonry(g);
  const station = (i,radius) => [x+radius*Math.sin(i*2*Math.PI/steps),z+radius*Math.cos(i*2*Math.PI/steps)];
  for (let i=0; i<steps; i++) {
    const facet = (start,end,low,high) => {
      const f = new Face(mesh,station(i,start*r),station(i+1,start*r),low,high);
      const point = f.point;
      f.point = (u,h,d) => {
        const [px,,pz] = point(u,h,d);
        const scale = 1+(end/start-1)*(h-low)/(high-low);
        return [x+(px-x)*scale,h,z+(pz-z)*scale];
      };
      return f;
    };
    const base = facet(.58,.76,0,2.35);
    mesh.triangle('white',[x,0,z],base.point(base.w,0),base.point(0,0));
    const sector = i%(steps/4);
    if (sector===0 || sector===steps/4-1) {
      const door = rectangle(.08,.09,base.w-.16,2.12);
      base.opening([[door,0],[door,.17,'concrete']],'glass');
      if (!tier) base.bar('white',base.w/2-.035,.09,.07,2.12,.17,.04);
    } else if (!tier && i%2===0 || tier===1 && i%4===0) {
      // Ember R8: concrete rib pilasters on the sloped drum facets
      // between the glazed doors (recessed panels, existing batch).
      panel(base,'concrete',base.w/2-.15,.2,.3,1.9,.08);
    }
    base.finish('white');
    const slope = facet(.76,.93,2.35,4.1);
    if (!tier && i%2===0) panel(slope,'concrete',.07,2.44,.14,1.56);
    // Ember S0 R56: the edge ribs repeated on spaced facets in
    // the middle tier (concrete only, existing batch).
    if (tier===1 && i%(steps<32?4:8)===0) panel(slope,'concrete',.07,2.44,.14,1.56);
    if (!tier && i%2===0 || tier===1 && i%4===0) {
      panel(slope,'concrete',slope.w/2-.16,2.5,.32,1.45,.08);
    }
    slope.finish('white');
    const lip = facet(.93,1,4.1,5.45);
    panel(lip,'concrete',.025,4.92,lip.w-.05,.19);
    // Ember S0 R56: concrete dentil blocks on the lip, below the
    // course panel (spaced facets, wider at finer step counts;
    // no new glass, so the Round 7 count of 56 openings is
    // unchanged).
    if ((!tier && i%(steps<32?2:4)===0) || (tier===1 && i%8===0))
      panel(lip,'concrete',lip.w/2-.12,4.35,.24,.3,.08);
    // Ember S0 R60: interleaved concrete dentil blocks on the
    // lip between the Ember R56 row, below its course panel
    // (near tier at high detail only, spaced to eight facets at
    // both fine step counts; no new glass).
    if (!tier && g.detail >= 2 &&
        i % Math.max(6, Math.round(steps / 8)) === Math.round(steps / 16) + 2)
      panel(lip, 'concrete', lip.w / 2 - .17, 4.3, .34, .42, .08);
    lip.finish('white');
    const ribbon = facet(1,.982,5.3,6.55);
    const pane = rectangle(.076,5.57,ribbon.w-.152,.84);
    ribbon.opening([[pane,0],[pane,.105,'white']],'glass');
    if (!tier) {
      ribbon.bar('white',ribbon.w/2-.038,5.57,.076,.84,.105,.018);
      ribbon.bar('concrete',.076,6.15,ribbon.w-.152,.046,.105,.035);
    }
    ribbon.finish('concrete');
  }
  mesh.finish();
}

export function altarFaces(g,main,quarters,tier) {
  const top = quarters.center[2]+5-1.53;
  const base = Math.min(...quarters.rings[0].map(p => p[2]))-.19;
  shellFaces(g,quarters,base,top,'white',(f,i) => {
    const n = i%2 ? 3 : 5;
    course(f,top-.31,'red',.16);
    // Ember R11: red plinth course at the foot of the keepers'
    // quarters and sill panels under the windows on the long
    // faces (trim only; no new glass, so the Round 7 count of
    // 20 openings is unchanged).
    course(f,base+.32,'red',.3);
    for (let j=0; j<n; j++) {
      const x = (j+.5)*f.w/n, door = i===1 && j===1;
      light(f,x,top-(door ? 3.04 : 2.26),door ? 1.34 : .96,door ? 1.92 : 1.39,!tier,'red','glass',door);
      if (!tier && !door && i%2===0) panel(f,'red',x-.72,top-2.66,1.44,.14,.12);
      if (!tier && !door) {
        for (const sign of [-1,1]) panel(f,'red',x+sign*.82-.12,top-2.27,.24,1.42);
      }
    }
    if (!tier) course(f,top-3.42,'red',.16);
  });
  shellFaces(g,main,-.2,7.82,'white',f => {
    light(f,f.w/2,4.73,.65,1.33,!tier,'red','glass');
    course(f,7.02,'red',.21);
    // Ember R11: red plinth and string courses, a sill panel under
    // the shaft light and dentils below the gallery course on the
    // tower faces (trim only, clear of the corner panels).
    course(f,.5,'red',.3);
    if (!tier) course(f,2.6,'red',.22);
    if (!tier) panel(f,'red',f.w/2-.6,4.28,1.2,.16,.12);
    if (!tier) for (const s of [-1,1]) panel(f,'red',f.w/2+s*f.w*.18-.13,6.68,.26,.2,.12);
    if (!tier) for (const u of [.09,f.w-.26]) panel(f,'red',u,3.52,.17,3.27);
  });
}

function roundDoor(f,x,y,half,spring,trim,shade,fine) {
  const shape = r => arched(x,y,half+r,spring,half+r,fine ? 12 : 6);
  const throat = shape(0);
  f.opening([[shape(.38),0],[shape(.24),.135,trim],[throat,.045,trim],[throat,.39,trim]],shade);
  if (!fine) return;
  for (let j=1; j<10; j++) {
    const dx = half*(j/5-1);
    const height = spring+Math.sqrt(half**2-(Math.abs(dx)+.04)**2)-.08;
    f.bar(trim,x+dx-.026,y+.04,.052,height,.39,.31);
  }
  for (const h of [.31,spring-.39]) f.bar(trim,x-half,y+h,half*2,.09,.39,.25);
}

// The Porta da Pra?a remains open. Its soffit follows the original
// polyline even at Medium, where the crown lies between two samples.
export function sagresGate(g,x,z,tier) {
  const mesh = new Masonry(g), c = 9.5;
  const curve = archCurve(4.05,2.1,false,[6,9,14,20][g.detail]);
  const path = [[0,0],[c-2.025,0],...curve.map(([u,h]) => [c+u,4+h]),
    [c+2.025,0],[19,0],[19,9.7],[0,9.7]];
  for (const sign of [-1,1]) {
    const a = z+sign*4.1;
    const f = new Face(mesh,[x-sign*c,a],[x+sign*c,a],0,9.7);
    if (sign===1) f.strip('sandstone',path,8.2,path,0);
    course(f,9.03,'white',.36);
    for (let j=1; j<curve.length; j++) {
      const [u,h] = curve[j-1], [v,k] = curve[j];
      const p = (t,s) => [c+s*(u+t*(v-u)),4+s*(h+t*(k-h))];
      const stone = [p(.035,1.02),p(.965,1.02),p(.965,1.3),p(.035,1.3)];
      f.opening([[stone,0],[stone,.065,'granite']],'white');
    }
    for (const side of [-1,1]) {
      const n = tier ? 3 : 8;
      for (let j=0; j<n; j++) panel(f,'white',c+side*2.39-.31,.07+j*3.86/n,.62,3.86/n-.036);
      const u = c+side*3.76;
      panel(f,'white',u-.41,.26,.82,6.34);
      panel(f,'white',u-.64,6.67,1.28,.33);
      if (!tier) {
        panel(f,'granite',u-.63,.05,1.26,.17);
        for (const dx of [-.21,0,.21]) f.bar('sandstone',u+dx-.04,.6,.08,5.8,.06,.021);
        for (let j=0; j<3; j++) panel(f,'white',c+side*6.79-2.01,.36+j*1.8,4.02,.16);
      }
    }
    panel(f,'white',c-4.58,7.09,9.16,.33);
    const peak = [[c-4.43,7.52],[c+4.43,7.52],[c,8.89]];
    f.opening([[peak,0],[peak,.19,'white']],'white');
    if (!tier) {
      const shield = [[c,7.63],[c+.48,7.97],[c+.48,8.55],[c-.48,8.55],[c-.48,7.97]];
      f.relief('granite',shield,.19,.09);
      for (const [u,h] of [[0,0],[-1,0],[1,0],[0,-1],[0,1]]) {
        f.bar('white',c+u*.23-.067,8.07+h*.21,.134,.15,.09,.025);
      }
    }
    f.finish('sandstone',path);
  }
  mesh.finish();
}

export function sagresMuseum(g,part,tier) {
  shellFaces(g,part,-.5,4.55,'white',f => {
    if (f.w<4) return;
    const n = f.w>30 ? 11 : 1;
    course(f,3.99,'sandstone',.27);
    for (let j=0; j<n; j++) {
      const x = f.w*(j+.5)/n;
      if (j===5) roundDoor(f,x,.12,1,2,'sandstone','granite',!tier);
      else light(f,x,1.23,.96,1.46,!tier && j%2===0,'sandstone','granite',true);
      if (!tier && j) panel(f,'sandstone',f.w*j/n-.16,.11,.32,3.71);
    }
  });
}

export function evoramonteFaces(g,part,top,tier) {
  shellFaces(g,part,baseOf(part),top,'granite',(f,i) => {
    if (f.w<3) return;
    const x = f.w/2, y = part.center[2];
    if (i===0) roundDoor(f,x,y+.31,1.04,2.48,'sandstone','dark',!tier);
    else light(f,x,y+3.46,.44,1.94,false,'sandstone','dark');
    for (const level of [8.98,16.33]) {
      const h = y+level;
      if (f.w>6) paired(f,x,h,'sandstone',!tier);
      else light(f,x,h,.8,1.95,!tier,'sandstone','dark',true);
      if (!tier) {
        const w = Math.min(f.w-.52,4.1);
        panel(f,'sandstone',x-w/2,h+2.86,w,.26);
        for (const a of [-1,1]) panel(f,'sandstone',x+a*(w/2-.22)-.13,h+3.2,.26,.31);
      }
    }
    if (!tier) for (const floor of [7.6,14.6,22.1]) {
      const plaque = [[x-.56,y+floor+.02],[x,y+floor-.53],[x+.56,y+floor+.02],[x,y+floor+.57]];
      f.opening([[plaque,0],[plaque,.08,'sandstone']],'sandstone');
    }
  });
}

export function bandeiraFaces(g,part,tier) {
  shellFaces(g,part,-.3,5.65,'sandstone',(f,i,court) => {
    if (f.w<4) return;
    const x = f.w/2;
    course(f,5.17,'granite',.21);
    if (!court && !i) {
      roundDoor(f,x,.4,1.55,2.43,'granite','dark',!tier);
      for (const sign of [-1,1]) {
        const u = x+sign*2.42;
        panel(f,'granite',u-.24,.51,.48,3.84);
        panel(f,'granite',u-.36,4.45,.72,.24);
      }
    }
    const n = Math.max(1,Math.floor(f.w/4.55));
    for (let j=0; j<n; j++) {
      const u = (j+.5)*f.w/n;
      if (!court && !i && Math.abs(u-x)<3.35) continue;
      if (court) light(f,u,1.25,.78,1.58,!tier,'granite','dark',true);
      else {
        const throat = rectangle(u-.47,3.59,.94,.46);
        f.opening([[rectangle(u-.84,3.31,1.68,1.02),0],[throat,.36,'granite']],'dark');
        if (!tier) panel(f,'granite',u-.94,3.02,1.88,.18);
      }
    }
  });
}

export function sentry(g,x,z,tier) {
  const ring = Array.from({length:12},(_,i) => [x+1.42*Math.sin(i*Math.PI/6),z+1.42*Math.cos(i*Math.PI/6)]);
  shellFaces(g,{rings:[ring]},4.65,7.67,'sandstone',(f,i) => {
    if (i%3===0) light(f,f.w/2,6.03,.16,.76,false,'granite','dark');
    if (!tier) course(f,7.27,'granite',.14);
  });
}

// The square's wings include many short returns. Work on individual
// street edges, leaving each return and the town hall recess intact.
export function pombaline(g,part,role,top,tier) {
  const y = part.center[2], church = role==='church', hall = role==='townHall';
  shellFaces(g,part,baseOf(part),top,'white',(f,i) => {
    const front = church ? i===12 : hall ? i===0 :
      role==='south' ? [7,10,14,16,18,22].includes(i) :
      role==='west0' ? [0,2,4,6,8,10,12,14,16,18].includes(i) : [12,16,18,20,22,24,26,28].includes(i);
    if (f.w<2.1 || (!front && f.w<6)) return;
    course(f,top-.56,'lioz',.29);
    if (church && front) {
      const x = f.w/2;
      roundDoor(f,x,y+.21,1.35,2.52,'lioz','dark',!tier);
      light(f,x,y+5.54,1.35,1.55,!tier,'lioz','dark',true);
      panel(f,'lioz',x-2.09,y+4.57,4.18,.32);
      for (const sign of [-1,1]) {
        for (const d of [2.67,6.53]) panel(f,'lioz',x+sign*d-.22,y+.12,.44,8.33);
        light(f,x+sign*4.52,y+4.66,1.16,1.95,!tier,'lioz','dark');
      }
      return;
    }
    const n = hall && front ? 15 : Math.max(1,Math.floor(f.w/(front ? 3.3 : 5.8)));
    const upper = hall ? 4.23 : 3.43;
    if (f.w>3) course(f,y+upper-.82,'lioz',.2);
    for (let j=0; j<n; j++) {
      const x = (j+.5)*f.w/n;
      if (!front) {
        // The narrow returns and rear service elevations use a single
        // bevel. Keep the two storeys legible without extra sash bars.
        for (const h of [y+.55,y+upper]) {
          const opening = rectangle(x-.48,h,.96,1.55);
          f.opening([[rectangle(x-.6,h-.12,1.2,1.79),0],[opening,.19,'lioz']],'dark');
        }
        continue;
      }
      const centre = hall && front && Math.abs(j-7)<=1;
      const door = centre || (!hall && front && j%3===0);
      light(f,x,y+(door ? .22 : .55),door ? 1.26 : .91,door ? 2 : 1.63,!tier,'lioz','dark',centre);
      light(f,x,y+upper,centre ? 1.34 : .96,centre ? 2.01 : 1.55,!tier,'lioz','dark');
      if (tier) continue;
      if (centre) {
        f.bar('lioz',x-.67,y+upper+.79,1.34,.09,.29,.04);
        for (let k=1; k<7; k++) f.bar('lioz',x-.67+k*1.34/7-.025,y+upper+.1,.05,.69,.29,.055);
      }
      if (f.w/n>2.65) for (const sign of [-1,1]) {
        panel(f,'lioz',x+sign*.99-.12,y+upper,.24,1.56);
      }
    }
  });
}
