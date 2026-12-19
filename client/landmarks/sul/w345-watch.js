import { Masonry } from './w240-masonry.js';
import { baseOf, crown } from './wave4-geometry.js';
import { arched, Face, rectangle, shellFaces } from './w345-faces.js';
import { block, course, panel } from './w345-monuments.js';
import { light } from './w345-towers.js';

// All of the paired shutters, sills and transoms are seated in reveals.
// Keep the original ring, including the small returns beside each entrance.
export function quarters(g, part, top, site, tier) {
  const lagos = site==='piedade', island = site==='santaMaria';
  const trim = lagos ? 'white' : 'granite';
  const cut = island && g.detail >= 2 && tier === 0;
  shellFaces(g, part, baseOf(part), top, lagos ? 'ochre' : 'white', (f,i) => {
    const entrance = lagos ? i===2 || i===5 : island ? i===1 : i===3;
    const count = entrance ? (island ? 9 : i===2 ? 5 : 1) : Math.max(1, Math.floor(f.w/3.65));
    course(f, top-.29, trim, .16);
    if (!tier) {
      if (!cut) course(f, top-3.31, trim, .24);
      for (const x of [.09, f.w-.38]) panel(f,trim,x,top-3.02,.29,2.67);
    }
    for (let j=0; j<count; j++) {
      const door = entrance && j===(count-1)/2;
      const x = (j+.5)*f.w/count;
      const y = top-(door ? 2.85 : 2.32);
      const width = door ? 1.42 : .94;
      const near = !tier && !(cut && i===0 && j===0);
      light(f,x,y,width,door ? 1.82 : 1.54,near,trim,'glass',door);
      if (tier) continue;
      if (door) {
        for (const dx of [-.67,.04]) {
          f.bar(lagos ? 'ochre' : trim,x+dx,y+.13,.63,1.3,.29,.17);
        }
      } else if (lagos || island) {
        for (const dx of [-.96,.68]) {
          panel(f,lagos ? 'white' : 'granite',x+dx,y,.28,1.55);
        }
      }
    }
  });
}

export function alfanzinaShaft(g, frame, tier) {
  block(g, frame, 0,frame.y,0,5.58,18.9,5.58,'white', (f,i) => {
    const y = frame.y;
    for (const h of [6.75,10.6,14.15]) {
      if (i%2 && h!==10.6) continue;
      light(f,f.w/2,y+h,.74,1.3,!tier,'granite','glass');
      if (!tier) panel(f,'granite',f.w/2-.68,y+h-.38,1.36,.16);
    }
    course(f,y+18.12,'granite',.25);
    if (tier) return;
    for (const x of [.12,f.w-.44]) panel(f,'granite',x,y+5.88,.32,11.44);
    for (let j=0; j<7; j++) panel(f,'granite',.44+.74*j,y+17.6,.24,.4);
  });
}

// Santa Maria has eight external ribs. On the 24-sided shaft the middle
// facet of each group of three is clear of the ribs. Map the entire
// reveal through the original linear taper, including its backing.
export function islandShaft(g, x, y, z, tier) {
  const mesh = new Masonry(g), height = 42.24;
  const ring = Array.from({length:24}, (_,i) => {
    const a = i*Math.PI/12;
    return [x+4.04*Math.sin(a),z+4.04*Math.cos(a)];
  });
  ring.forEach((a,i) => {
    const f = new Face(mesh,a,ring[(i+1)%24],y,y+height);
    const point = f.point;
    f.point = (u,h,d) => {
      const [px,,pz] = point(u,h,d), ratio = 1-.42*(h-y)/height;
      return [x+ratio*(px-x),h,z+ratio*(pz-z)];
    };
    mesh.triangle('white',[x,y,z],f.point(f.w,y),f.point(0,y));
    mesh.triangle('white',[x,y+height,z],f.point(0,y+height),f.point(f.w,y+height));
    if (i%6===1) {
      for (const h of [1.32,6.43,11.93,17.43,22.93,28.43,33.93,38.52]) {
        light(f,f.w/2,y+h,.64,1.29,!tier,'granite','glass');
      }
    }
    f.finish('white');
  });
  mesh.finish();
}

export function barracks(f, i, tier) {
  const n = i%2 ? 3 : 7;
  course(f,4.03,'sandstone',.32);
  course(f,-.76,'sandstone',.55);
  for (let j=0; j<n; j++) {
    const x = f.w*(j+.5)/n;
    if (j===(n-1)/2 && !(i%2)) {
      light(f,x,.04,1.96,2.46,!tier,'sandstone','dark',true);
      panel(f,'sandstone',x-.76,3.3,1.52,.52);
      if (!tier) for (let k=0; k<2; k++) f.bar('dark',x-.56,3.45+.19*k,1.12,.045,.06,.02);
    } else {
      light(f,x,1.13,.97,1.35,!tier,'sandstone','dark');
      if (!tier) for (const dx of [-.26,.26]) f.bar('sandstone',x+dx-.03,1.13,.06,1.35,.29,.19);
    }
    if (!tier && j) panel(f,'sandstone',j*f.w/n-.18,-.12,.36,4.03);
  }
  if (!tier) for (const x of [.1,f.w-.62]) panel(f,'sandstone',x,-.12,.52,4.03);
}

export function postern(f, x, y, fine, pointed) {
  const path = r => {
    if (!pointed) return arched(x,y,.9+r,2.18,.88+r,fine ? 12 : 6);
    const w = .9+r;
    return [[x-w,y],[x+w,y],[x+w,y+2.18],[x+w*.74,y+2.72+r*.4],
      [x,y+3.33+r],[x-w*.74,y+2.72+r*.4],[x-w,y+2.18]];
  };
  const throat = path(0);
  f.opening([[path(.41),0],[path(.23),.13,'sandstone'],[throat,.05,'sandstone'],
    [throat,.55,'sandstone']], 'dark');
  if (fine) {
    for (const dx of [-.8,.06]) {
      for (const h of [.4,1.84]) f.bar('sandstone',x+dx,y+h,.74,.1,.55,.49);
    }
    for (const dx of [-1.52,1.35]) panel(f,'sandstone',x+dx,y+2,.17,.34);
  }
}

export function slit(f, x, y, h, fine) {
  const throat = rectangle(x-.105,y,.21,h);
  f.opening([[rectangle(x-.31,y-.19,.62,h+.38),0],
    [throat,.15,'sandstone'],[throat,.51,'sandstone']], 'dark');
  if (fine) for (const dy of [-.42,h+.25]) panel(f,'sandstone',x-.49,y+dy,.98,.17);
}

function returns(f, y, top, left, right, fine) {
  const count = fine ? Math.round((top-y)/.83) : 5;
  for (let j=0; j<count; j++) {
    const w = j%2 ? .46 : .83, h = (top-y)/count;
    for (const x of [left && .08,right && f.w-.08-w]) {
      if (x!==false) panel(f,'sandstone',x,y+j*h,w,h-.065);
    }
  }
}

export function keepBody(site, tier) {
  const tall = site==='mertola';
  return (g, stone, x, y, z, w, h, d) => {
    if (tier===2) return g.box(stone,x,y,z,w,h,d);
    block(g,{x,z,yaw:0},0,y,0,w,h,d,stone,(f,i) => {
      const u = f.w/2, top = f.high-2.62;
      const front = i===(tall ? 0 : 2);
      returns(f,y+.28,top-.24,true,true,!tier);
      course(f,top,'sandstone',.25);
      if (front) {
        const base = tall ? 4.65 : 3.13;
        postern(f,u,base,!tier,true);
        if (tall) {
          panel(f,'sandstone',u-1.11,base+4.11,2.22,.84);
          if (!tier) for (let j=0; j<3; j++) {
            f.bar('schist',u-.85,base+4.26+j*.2,1.7,.06,.06,.022);
          }
        }
      }
      if (tall) {
        for (let j=0; j<3; j++) {
          const offset = (j-1)*2.12;
          slit(f,u+offset,11.88+j*4.44,1.71,!tier);
        }
        if (!tier) for (let j=1; j<=6; j++) panel(f,'schist',j*f.w/7,23.53,.21,.23,.27);
      } else {
        for (const side of [-1,1]) slit(f,u+side*3.48,5.06,1.66,!tier);
        if (!front) light(f,u,2.18,.75,1.46,!tier,'sandstone','dark',true);
      }
    });
  };
}

export function noudarKeep(g, part, tier) {
  const top = part.center[2]+17.05-.46;
  shellFaces(g,part,baseOf(part),top,'schist',(f,i) => {
    // The survey splits two straight walls. Only dress actual corners.
    returns(f,3.46,top-1.12,i!==1 && i!==4,i!==0 && i!==3,!tier);
    course(f,top-.84,'sandstone',.31);
    const u = f.w/2;
    if (i===5) postern(f,u,4.14,!tier,false);
    if (i===2 || i===5) {
      for (const side of [-1,1]) slit(f,u+side*2.15,10.42,1.7,!tier);
    } else slit(f,u,8.35,2.23,!tier);
    if (!tier && f.w>5) for (let j=1; j<5; j++) {
      panel(f,'schist',j*f.w/5,top-1.95,.19,.23,.26);
    }
  });
  crown(g,'sandstone',part,top);
}

export function videGate(g, gate, tier) {
  const ring = Array.from({length:10}, (_,i) => {
    const a = i*Math.PI/5;
    return [gate.x+gate.w*.5*Math.sin(a),gate.z+gate.w*.5*Math.cos(a)];
  });
  shellFaces(g,{rings:[ring]},0,8.3,'granite',(f,i) => {
    if (i===0) light(f,f.w/2,.27,1.22,2.38,!tier,'sandstone','dark',true);
    if (i%2) slit(f,f.w/2,5.04,1.14,!tier);
    course(f,7.53,'sandstone',.29);
  });
}
