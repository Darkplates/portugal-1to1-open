import { archCurve } from '../geometry.js';
import { Masonry } from './w240-masonry.js';
import { baseOf } from './wave4-geometry.js';
import { arched, Face, rectangle, shellFaces } from './w345-faces.js';
import { block, course, panel } from './w345-monuments.js';
import { disc } from './w345-squares.js';

// Broad contrasting reveals stay legible through the middle tier.
function recess(f,outline,inside,trim,depth) {
  f.opening([[outline,0],[inside,.075,trim],[inside,depth,trim]],'dark');
}

function islandBay(f,x,y,w,h,door,fine) {
  const shape = rectangle(x-w/2,y,w,h);
  const lip = rectangle(x-w/2-.17,y-.14,w+.34,h+.31);
  if (!fine) f.opening([[lip,0],[shape,.16,'blue']],'dark');
  else {
    recess(f,lip,shape,'blue',.24);
    if (!door) f.bar('white',x-.053,y,.106,h,.24,.085);
  }
}

export function islandHouse(g,part,top,tier,chapel=false) {
  const y = part.center[2], rich = g.detail>=2, fine = !tier && rich;
  const ring = part.rings[0];
  // Use the seaward edge with enough clear frontage for a doorway.
  let front = -1, best = -Infinity;
  for (const [i,[x,z]] of ring.entries()) {
    const [u,v] = ring[(i+1)%ring.length];
    const score = z+v+.29*Math.hypot(u-x,v-z);
    if (u-x>3 && score>best) { best=score; front=i; }
  }
  shellFaces(g,part,baseOf(part),top,'white',(f,i) => {
    const x = f.w/2;
    if (front<0) {
      // Small polygonal kiosks have no uninterrupted flat frontage.
      if (rich && i%3===0 && f.w>.4) islandBay(f,x,y+.77,Math.min(.21,f.w-.38),.97,false,false);
      return;
    }
    if (f.w<3.05 || (i!==front && (!rich || f.w<6.4))) return;
    if (rich || !tier) course(f,top-.36,'blue',.25);
    if (chapel && i===front) {
      const door = r => arched(x,.16,r,2.01,r,tier ? 4 : 8);
      recess(f,door(1.34),door(.99),'blue',.41);
      if (fine) f.bar('white',x-.071,.16,.142,2.93,.41,.19);
      for (const s of [-1,1]) {
        islandBay(f,x+s*4.53,1.35,1.28,1.72,false,fine);
        if (rich) panel(f,'blue',x+s*6.86-.28,.12,.56,4.19);
      }
      return;
    }
    if (i===front) islandBay(f,x,y+.19,1.09,Math.min(1.86,top-y-.81),true,fine);
    if (rich && (i!==front || f.w>5.1)) {
      for (const s of [-1,1]) {
        const u = x+s*f.w*.282;
        islandBay(f,u,y+.87,.91,Math.min(1.04,top-y-1.48),false,fine);
        if (fine && f.w>7.5) {
          for (const dx of [-1.04,.7]) panel(f,'blue',u+dx,y+.87,.34,1.03);
        }
      }
    }
  });
}

// The survey already traces the gate towers. The original cylinders
// sit behind that wall. Cut only the exposed surveyed chords instead.
export function serpaWall(g,part,tier) {
  const mesh = new Masonry(g);
  function replace(ring,i) {
    if (ring!==part.rings[0] || !(i>=81 && i<=98 || i>=23 && i<=42)) return false;
    const a=ring[i], b=ring[i+1], f = new Face(mesh,a,b,-.45,6.7);
    const point=f.point;
    f.point=(u,h,d) => point(u,h+a[2]+(b[2]-a[2])*u/f.w,d);
    const first = i===89 || i===32, second = i===90 || i===33;
    if (first || second) {
      // The centre of each entrance lies on a survey vertex. Split
      // the arch into two leaves without cutting across the corner.
      const leaf = m => {
        const half=1.58+m;
        const path=[[.045,.04],[half,.04],...archCurve(2*half,1.51+m,false,12)
          .slice(6).reverse().map(([x,h])=>[.045+x*(half-.045)/half,2.52+h])];
        return first ? path.reverse().map(([x,y])=>[f.w-x,y]) : path;
      };
      recess(f,leaf(.39),leaf(0),'granite',.32);
      if (!tier) for (const h of [1.01,2.31]) {
        f.bar('granite',first ? f.w-1.54 : .09,h,1.45,.19,.32,.115);
      }
      panel(f,'granite',first ? f.w-1.39 : .07,4.75,1.32,.72);
    } else {
      const x=f.w/2;
      if (i%2===0) {
        recess(f,rectangle(x-.43,2.74,.86,2.36),rectangle(x-.17,3.01,.34,1.8),'granite',.3);
      }
      if (!tier) course(f,.31,'granite',.57);
    }
    course(f,5.83,'granite',.63);
    f.finish('sandstone');
    return true;
  }
  return {replace,finish:()=>mesh.finish()};
}

export function clockWall(g,main,tier) {
  shellFaces(g,main,6.19,13.19,'granite',(f,i) => {
    if (f.w<2.1) return;
    course(f,6.45,'lioz',.39);
    const x = f.w/2;
    if (i===5) {
      // The centre line lies near a vertex. Seat the clock wholly
      // on the longer of the two segments over the passage.
      const u=1.65, y=11.15, n=tier ? 12 : 20;
      f.opening([[disc(u,y,1.48,n),0],[disc(u,y,1.27,n),.09,'lioz'],
        [disc(u,y,1.23,n),.24,'granite']],'dark');
      f.relief('white',disc(u,y,.96,n),.24,.19);
      f.bar('granite',u-.08,y-.11,.16,.94,.19,.04);
      f.bar('granite',u,y-.08,.68,.16,.19,.06);
      if (!tier) for (const s of [-1,1]) {
        f.bar('granite',u+s*.84-.055,y-.08,.11,.16,.19,.056);
      }
    } else course(f,12.41,'lioz',.44);
    const count=f.w>6 ? 2 : 1;
    for (let j=0; j<count; j++) {
      const u = i===5 ? x : f.w*(j+.5)/count;
      recess(f,rectangle(u-.51,7.36,1.02,1.97),rectangle(u-.21,7.6,.42,1.5),'lioz',.53);
      if (!tier) panel(f,'lioz',u-.69,7.01,1.38,.26);
    }
  });
}

// The horseshoe springs out beyond the line of its jambs.
export function horseshoe(f,x,y,scale,fine) {
  const shape = r => [[-.92,0],[.92,0],[.92,1.85],[1.27,2.37],[1.18,3.04],
    [.7,3.6],[0,3.82],[-.7,3.6],[-1.18,3.04],[-1.27,2.37],[-.92,1.85]]
    .map(([u,v])=>[x+scale*r*u,y+scale*r*v]);
  recess(f,shape(1.22),shape(1),'lioz',.53);
  if (fine) f.bar('lioz',x-.065,y,.13,3.69*scale,.53,.26);
}

export function mosqueWalls(g,part,tier) {
  shellFaces(g,part,-.3,7.05,'white',(f,i) => {
    if (f.w<3.4) return;
    course(f,6.26,'lioz',.46);
    if (i===3) {
      horseshoe(f,2.03,.14,.91,!tier);
      const x=11.1;
      const door = r => arched(x,.15,r,2.61,r,tier ? 6 : 12);
      recess(f,door(1.58),door(1.14),'lioz',.51);
      panel(f,'lioz',x-1.64,4.53,3.28,.39);
      if (!tier) f.bar('lioz',x-.07,.15,.14,3.69,.51,.19);
    } else if ([0,1,7].includes(i)) {
      horseshoe(f,f.w/2,.12,1,!tier);
      if (f.w>12) for (const s of [-1,1]) {
        const x=f.w*(.5+s*.31);
        recess(f,arched(x,3.42,.84,1.1,.84,6),arched(x,3.59,.55,.93,.55,6),'lioz',.46);
      }
    }
  });
}

function arcade(f,x,y,r,h,fine) {
  const shape = m => arched(x,y,r+m,h,r*.84+m,fine ? 10 : 6);
  recess(f,shape(.32),shape(0),'ochre',.44);
  if (!fine) return;
  f.bar('ochre',x-.086,y,.172,h+r*.8,.44,.17);
  f.bar('ochre',x-r,y+h-.29,2*r,.15,.44,.22);
}

export function marketHall(g,part,tier) {
  shellFaces(g,part,-.25,5.55,'white',(f,i) => {
    if (f.w<4) return;
    course(f,4.92,'ochre',.46);
    course(f,.16,'ochre',.66);
    // Ember R52: a centred ochre pilaster with capital on each
    // short angled face, which carried only the two courses
    // (near tier; trim panels only).
    if (!tier && f.w<8) {
      panel(f,'ochre',f.w/2-.22,.9,.44,3.8,.1);
      panel(f,'ochre',f.w/2-.3,4.74,.6,.16,.14);
    }
    if (f.w<8) return;
    const count=Math.floor(f.w/4.61);
    for (let j=0; j<count; j++) {
      const x=f.w*(j+.5)/count;
      const [px] = f.point(x,1);
      if (Math.abs(px)>39 && f.w>20 || (i===9 || i===10) && Math.abs(px)<6.7) continue;
      arcade(f,x,1.14,1.53,1.93,!tier);
    }
    // Ember R5: ochre pilasters between the hall arcades.
    if (!tier) for (let j=1;j<count;j++) panel(f,'ochre',f.w*j/count-.22,.9,.44,3.8,.1);
    // Ember R51: capitals over the bay pilasters, just under the
    // ochre eave course on the long faces (near tier), and
    // alternate pilasters in the middle tier (trim panels only,
    // so the Round 11 dark-opening count of 55 is unchanged).
    if (!tier && f.w>40) for (let j=1;j<count;j++) panel(f,'ochre',f.w*j/count-.3,4.74,.6,.16,.14);
    if (tier===1) for (let j=1;j<count;j+=2) panel(f,'ochre',f.w*j/count-.22,.9,.44,3.8,.1);
    // Ember R52: capitals over the bay pilasters on the medium
    // faces (both tiers) and alternate long-face capitals in the
    // middle tier, matching the Ember R51 near-tier capitals.
    if (tier<2 && f.w<=40) for (let j=1;j<count;j++) panel(f,'ochre',f.w*j/count-.3,4.74,.6,.16,.14);
    if (tier===1 && f.w>40) for (let j=1;j<count;j+=2) panel(f,'ochre',f.w*j/count-.3,4.74,.6,.16,.14);
  });
}

export function marketCorner(g,x,z,side,tier) {
  block(g,{x,z,yaw:0},0,0,0,8.6,7.6,8.7,'white',(f,i) => {
    if (i!==(side===1 ? 0 : 2) && i!==(x>0 ? 1 : 3)) return;
    const u=f.w/2;
    for (const sign of [-1,1]) {
      panel(f,'ochre',u+sign*3.71-.35,.15,.7,5.51);
      arcade(f,u+sign*1.52,.47,1.02,3.8,!tier);
    }
    course(f,5.81,'ochre',.56);
  });
}

export function marketGate(g,x,z,tier) {
  block(g,{x,z,yaw:0},0,0,0,10,9.3,5,'white',(f,i) => {
    if (i) return;
    const n=tier ? 7 : 12;
    const arch=arched(5,.25,2.77,3.97,2.33,n);
    const outer=arched(5,.25,3.09,3.97,2.65,n);
    f.opening([[outer,0],[arch,.11,'ochre'],[arch,.84,'white']],'dark');
    for (let j=3;j<outer.length-1;j+=2) {
      f.relief('white',[outer[j],outer[j+1],arch[j+1],arch[j]],.105,.056);
    }
    for (const u of [.34,8.74]) panel(f,'ochre',u,.17,.92,8.25);
    panel(f,'ochre',1.64,7.24,6.72,.92,.16);
    if (!tier) {
      // Recessed grille above the central opening.
      for (let j=0; j<7; j++) f.bar('white',2.08+j*.89,7.36,.38,.67,.16,.045);
    }
    course(f,8.62,'ochre',.44);
  });
}
