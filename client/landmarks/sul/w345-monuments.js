import { arched, rectangle, shellFaces } from './w345-faces.js';
import { baseOf, position } from './wave4-geometry.js';

// Replace an existing box, including its caps, in the box's own frame.
export function block(g, frame, u, y, v, w, h, d, wall, decorate) {
  const ring = [[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,b]) => {
    const [x,,z] = position(frame, u+a*w/2, v+b*d/2, y);
    return [x,z];
  });
  shellFaces(g, {rings:[ring]}, y, y+h, wall, decorate);
}

export function panel(f, material, x, y, width, height, depth = .06) {
  const path = rectangle(x, y, width, height);
  f.opening([[path, 0], [path, depth, material]], material);
}

function bay(f, x, y, half, spring, rise, trim, back, fine, rim = .19) {
  const n = fine ? 10 : 5;
  const outer = arched(x, y, half+rim, spring, rise+rim, n);
  const inner = arched(x, y+.06, half, spring-.06, rise, n);
  const layers = [[outer,0]];
  if (fine) layers.push([arched(x, y+.03, half+rim*.45, spring-.03, rise+rim*.45, n), .095, trim]);
  layers.push([inner, .04, trim], [inner, .38, trim]);
  f.opening(layers, back);
  if (fine) {
    f.bar(trim, x-.045, y+.06, .09, spring+rise-.09, .38, .25);
    for (const sign of [-1,1]) panel(f, trim, x+sign*(half+rim+.13)-.09, y+spring-.1, .18, .2);
  }
}

export function course(f, y, material, h = .2) {
  panel(f, material, .09, y, f.w-.18, h);
}

export function governor(g, house, fine) {
  const ring = Array.from({length:8}, (_,i) => {
    const a = Math.PI/8+i*Math.PI/4;
    return [house.x+9.9*Math.sin(a), house.z+9.9*Math.cos(a)];
  });
  shellFaces(g, {rings:[ring]}, 6.3, 15.8, 'white', f => {
    const x = f.w/2;
    course(f, 14.85, 'sandstone', .43);
    course(f, 8.46, 'tile');
    for (const a of [-1,1]) {
      panel(f, 'sandstone', x+a*(x-.5)-.28, 6.46, .56, 1.86);
      panel(f, 'sandstone', x+a*(x-.5)-.28, 8.76, .56, 5.94);
      bay(f, x+a*1.52, 9.02, .87, 3.46, .84, 'sandstone', 'dark', fine, .32);
      if (fine) {
        const left = x+a*1.52-.87;
        f.bar('white', left, 11.86, 1.74, .11, .38, .2);
        f.bar('tile', left, 10.1, 1.74, .14, .38, .035);
        for (let j=1; j<=6; j++) f.bar('tile', left+j*.249-.04, 9.08, .08, 1.02, .38, .055);
        panel(f, 'tile', left-.26, 13.94, 2.26, .18);
      }
    }
    if (fine) course(f, 15.46, 'tile', .12);
  });
}

export function redoubt(f, i, fine) {
  const x = f.w/2;
  course(f, 8.08, 'white', .34);
  if (!i) {
    bay(f, x, .14, 1.6, 3.8, 1.5, 'white', 'dark', fine, .4);
    bay(f, x, 6.06, .55, .45, .55, 'white', 'dark', fine);
  }
  for (const a of [-1,1]) {
    const count = i%2 ? 2 : 3;
    for (let j=0; j<count; j++) {
      const centre = x+a*(4.6+j*3.75);
      bay(f, centre, .46, 1.04, 2.14, 1, 'white', 'dark', fine);
      if (fine) bay(f, centre, 5.13, .52, 1.16, .43, 'white', 'dark', false);
    }
    panel(f, 'white', x+a*2.7-.28, .15, .56, 7.72);
    if (fine) panel(f, 'white', x+a*(x/2+1.36)-(x-3.7)/2, 4.32, x-3.7, .2);
  }
}

export function tapia(f, fine) {
  const x = f.w/2, y = f.low;
  course(f, y+8.94, 'schist', .25);
  for (const a of [-1,1]) {
    const centre = x+a*.96;
    const slit = rectangle(centre-.105,y+6.28,.21,1.66);
    f.opening([[rectangle(centre-.38,y+6.06,.76,2.1),0], [slit,.12,'sandstone'], [slit,.52,'schist']], 'dark');
    for (let j=0; j<5; j++) {
      const width = j%2 ? .53 : .83;
      panel(f, 'schist', a<0 ? .08 : f.w-.08-width, y+5.23+j*.71, width, .66);
    }
  }
  if (fine) for (let j=0; j<3; j++) {
    for (const n of [-1,0,1]) panel(f,'dark',x+n*1.45-.08,y+5.55+j*.98,.16,.17,.23);
  }
}

function emblem(f, x, y, side) {
  const disc = Array.from({length:12}, (_,i) => [x+.55*Math.cos(i*Math.PI/6), y+.55*Math.sin(i*Math.PI/6)]);
  f.opening([[disc,0],[disc,.15,'sandstone']], 'sandstone');
  if (side) {
    f.bar('granite',x-.49,y-.06,.98,.12,.15,.02);
    f.relief('granite', [[x-.31,y-.36],[x-.2,y-.45],[x+.31,y+.36],[x+.2,y+.45]], .15,.03);
  } else {
    for (const [a,b] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]) {
      f.bar('granite',x+a*.26-.078,y+b*.28-.1,.156,.2,.15,.04);
    }
  }
}

export function churchFaces(g, part, top, kind, fine) {
  const salvador = kind==='salvador', royal = kind==='matriz';
  shellFaces(g,part,baseOf(part),top,'white',(f,i) => {
    if (f.w<3) return;
    const x = f.w/2, y = part.center[2]+.12;
    const front = salvador ? i===8 || i===13 : royal ? i===11 : i===1;
    course(f, top-.54, 'sandstone', .32);
    if (front) {
      const main = royal || salvador && i===8;
      bay(f,x,y,main ? 1.46 : 1.08, main ? 3 : 2.22,main ? 1.45 : 1.08,'sandstone','granite',fine,main ? .48 : .3);
      if (royal && fine) {
        for (const a of [-1,0,1]) emblem(f,x+a*1.34,y+5.73,a);
        f.opening([[rectangle(x-.66,y+6.56,1.32,1.48),0],
          [rectangle(x-.66,y+6.56,1.32,1.48),.17,'granite']], 'granite');
        f.bar('sandstone',x-.13,y+6.62,.26,1.36,.17,.03);
        f.bar('sandstone',x-.58,y+7.4,1.16,.22,.17,.03);
      } else if (main || kind==='mercy') {
        bay(f,x,top-2.67,.46,.74,.46,'sandstone','granite',fine);
      }
      for (const a of [-1,1]) {
        const u = x+a*(main ? 2.54 : 1.92);
        panel(f,'sandstone',u-.23,y,.46,top-y-1.42);
        if (fine) panel(f,'granite',u-.36,top-1.33,.72,.24);
      }
    }
    if (front && f.w<12) return;
    const n = Math.max(1,Math.floor(f.w/4.7));
    for (let j=0; j<n; j++) {
      const u = (j+.5)*f.w/n;
      if (front && Math.abs(u-x)<3.3) continue;
      bay(f,u,top-3.62,.42,1.53,.61,'sandstone','granite',fine);
      if (fine && j && !front) {
        const left = j*f.w/n-.38;
        panel(f,'sandstone',left,y,.76,top-y-1.24,.15);
        f.bar('white',left+.11,y,.54,top-y-1.45,.15,.01);
      }
    }
  });
}

// Alternating brick lifts and putlog holes in the standing cella walls.
export function cella(f, i, side, fine) {
  if (i!==(side>0 ? 1 : 3)) return;
  for (const h of [2.26, 4.65, 6.39]) {
    course(f, h, 'sandstone', .105);
    if (fine) {
      course(f, h-.2, 'sandstone', .055);
      for (let j=1; j<=6; j++) panel(f,'brick',j*f.w/7-.12,h-.67,.24,.21,.24);
    }
  }
}

export function mosaic(f, fine) {
  const panelPath = rectangle(.14,.04,f.w-.28,.75);
  const field = rectangle(.21,.12,f.w-.42,.59);
  f.opening([[panelPath,0],[field,.045,'blue']], 'sandstone');
  const count = fine ? Math.floor(f.w/2.5) : 3;
  for (let j=0; j<count; j++) {
    const x = (j+.5)*f.w/count, y = .4;
    const fish = [[-.6,0],[-.12,-.2],[.52,-.04],[.85,-.22],[.8,0],[.85,.22],[.52,.04],[-.12,.2]];
    f.relief(j%2 ? 'brick' : 'blue', fish.map(([u,v]) => [x+u,y+v]), .045,.018);
    if (fine) f.bar('sandstone',x-.28,y+.01,.08,.08,.018,.002);
  }
}
