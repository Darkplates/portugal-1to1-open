import { Masonry, distance } from './w240-masonry.js';
import { baseOf, crown } from './wave4-geometry.js';
import { rectangle, arched, shellFaces } from './w345-faces.js';

export function light(f, x, y, w, h, near, trim, shade, arch = false) {
  const shape = margin => arch
    ? arched(x, y-margin, w/2+margin, h+margin, .45+margin, near ? 10 : 6)
    : rectangle(x-w/2-margin, y-margin, w+2*margin, h+2*margin);
  const lip = shape(.15), inside = shape(0);
  f.opening([[lip, 0], [shape(.07), .022, trim], [inside, .075, trim], [inside, .29, trim]], shade);
  if (!near || w < .6) return;
  f.bar(trim, x-w/2, y+.57*h, w, .065, .29, .215);
  f.bar(trim, x-.033, y, .066, h, .29, .207);
  f.bar(trim, x-w/2, y, w, .095, .29, .012);
}

export function aracoeli(g, part, top, tier) {
  // The old OBB row missed both returning wings. Each bay now belongs
  // to a single edge of the convent or of the central court.
  shellFaces(g, part, baseOf(part), top, 'white', (f, i, court) => {
    if (f.w < 5.5) return;
    const count = Math.max(1, Math.floor(f.w/(court ? 3.2 : 3.75)));
    const main = !court && i === 3;
    const step = f.w/count;
    for (let j=0; j<count; j++) {
      const x = step*(j+.5);
      light(f, x, top-4.1, 1.04, 1.82, !tier, 'ochre', 'dark');
      const door = main && j === Math.floor(count/2);
      light(f, x, door ? 1.13 : 2.14, door ? 2.24 : 1.15, door ? 2.83 : 1.85, !tier,
        'ochre', 'dark', door || court);
      if (!tier && !court) {
        for (const sign of [-1, 1]) {
          const u = x + (sign < 0 ? -.99 : .73);
          const shutter = rectangle(u, top-4.1, .26, 1.82);
          f.opening([[shutter, 0], [shutter, .06, 'ochre']], 'ochre');
          for (let l=0; l<6; l++) f.bar('dark', u+.025, top-3.93+.26*l, .21, .036, .06, .02);
        }
      }
    }
    for (const [y, h] of [[top-.46, .28], [top-5.67, .17]]) {
      const belt = rectangle(.07, y, f.w-.14, h);
      f.opening([[belt, 0], [belt, .045, 'ochre']], 'ochre');
    }
    for (const u of [.11, f.w-.47]) {
      const pier = rectangle(u, .35, .36, top-6.12);
      f.opening([[pier, 0], [pier, .035, 'ochre']], 'ochre');
    }
  });
}

function dial(f, y, near) {
  const n = near ? 32 : 16;
  const circle = r => Array.from({length: n}, (_, i) => {
    const a = i*2*Math.PI/n;
    return [f.w/2+r*Math.cos(a), y+r*Math.sin(a)];
  });
  const rim = circle(.95);
  f.opening([[circle(1.13), 0], [circle(1.04), .026, 'ochre'], [rim, .026, 'dark'], [rim, .14, 'ochre']], 'sandstone');
  const hand = (angle, r0, r1, width, depth) => {
    const pt = (r, s) => [f.w/2+r*Math.cos(angle)-s*Math.sin(angle), y+r*Math.sin(angle)+s*Math.cos(angle)];
    f.relief('dark', [pt(r0, -width), pt(r1, -width), pt(r1, width), pt(r0, width)], .14, depth);
  };
  if (near) for (let i=0; i<12; i++) hand(i*Math.PI/6, .72, .87, .036, .087);
  hand(Math.PI*.8, -.08, .46, .05, .077);
  hand(Math.PI*.21, -.08, .69, .038, .06);
}

export function mouraTowers(g, {keep, clock}, tier) {
  const top = keep.center[2]+12.8-.46;
  shellFaces(g, keep, baseOf(keep), top, 'ochre', (f, i) => {
    const x = f.w/2;
    if (i===0) light(f, x, top-7.82, 1.64, 2.38, !tier, 'sandstone', 'dark', true);
    for (const offset of [-.22, .22]) light(f, x+offset*f.w, top-4.32, .29, 1.46, false, 'sandstone', 'dark');
    for (const sign of [-1, 1]) {
      const steps = tier ? 6 : 13;
      for (let k=0; k<steps; k++) {
        const w = k%2 ? .54 : .87, height = (top-keep.center[2]-1.12)/steps;
        const quoin = rectangle(sign<0 ? .08 : f.w-w-.08, keep.center[2]+.12+k*height, w, height-.035);
        f.opening([[quoin, 0], [quoin, .038, 'sandstone']], 'sandstone');
      }
    }
    const ledge = rectangle(.07, top-.87, f.w-.14, .34);
    f.opening([[ledge, 0], [ledge, .06, 'sandstone']], 'sandstone');
  });
  crown(g, 'sandstone', keep, top, false);
  const level = clock.center[2]+13.2-.46;
  shellFaces(g, clock, baseOf(clock), level, 'sandstone', (f, i) => {
    if (i===1 || i===5) dial(f, level-2.25, !tier);
    else light(f, f.w/2, level-3.38, .67, 1.53, !tier, 'ochre', 'dark', true);
    for (const y of [level-4.1, level-4.49]) {
      const course = rectangle(.055, y, f.w-.11, .19);
      f.opening([[course, 0], [course, .065, 'ochre']], 'ochre');
    }
  });
  crown(g, 'sandstone', clock, level);
}

// Eroded schist curtain. Preserve the old box at the toe and cut the
// upper beds back from both faces, including on the inner survey trace.
export function brokenCurtain(g, tier) {
  const mesh = new Masonry(g);
  function span(a, b, base, top, thickness) {
    const length = distance(a, b);
    if (length < 1.9) return false;
    const dx = (b[0]-a[0])/length, dz = (b[1]-a[1])/length;
    const count = Math.ceil(length/(tier ? 2.75 : 1.16));
    const station = i => {
      const u = (length+thickness*.25)*i/count-thickness*.125;
      const x = a[0]+u*dx, z = a[1]+u*dz;
      const fall = .47*Math.sin(x*1.72+z*.66)**2 + .28*Math.sin(z*1.19-x*.32)**2;
      const point = (side, inset, y) => [x-side*dz*(thickness/2-inset), y, z+side*dx*(thickness/2-inset)];
      const face = side => [
        point(side, 0, base), point(side, 0, top-1.08-fall*.19),
        point(side, .06, top-.99-fall*.18), point(side, .035, top-.90-fall*.17),
        point(side, .09+fall*.2, top-fall),
      ];
      return [...face(1), ...face(-1).reverse()];
    };
    let left = station(0);
    for (let i=1; i<=count; i++) {
      const right = station(i);
      for (let k=0; k<left.length; k++) {
        const j = (k+1)%left.length;
        const seam = k===1 || k===7 || (k===4 && i%4===0);
        mesh.quad(seam ? 'ochre' : 'sandstone', left[k], right[k], right[j], left[j]);
      }
      for (let k=0; k<4; k++) {
        if (i===1) mesh.quad('sandstone', left[k], left[k+1], left[8-k], left[9-k]);
        if (i===count) mesh.quad('sandstone', right[k], right[9-k], right[8-k], right[k+1]);
      }
      left = right;
    }
    return true;
  }
  return {span, finish:() => mesh.finish()};
}

// Keep the exact polygonal base and taper. The broken rim and stepped
// courses are cut inward, with a continuous cap and no added battlements.
export function aljezurTower(g, tower, tier) {
  const [x, z] = tower.center, radius = Math.min(tower.width, tower.depth)*.5;
  const mesh = new Masonry(g);
  const sides = g.detail < 2 ? 10 : 16;
  const steps = tier ? 6 : 14;
  function point(i, y, inset) {
    const a = (i%sides)*Math.PI*2/sides;
    const r = radius*(1-.02*(y+3.2)/10.2)-inset;
    return [x+r*Math.sin(a), y, z+r*Math.cos(a)];
  }
  const crest = i => 7-.63*Math.sin((i%sides)*1.89)**2;
  for (let i=0; i<sides; i++) {
    let a = point(i, -3.2, 0), b = point(i+1, -3.2, 0);
    mesh.triangle('sandstone', [x, -3.2, z], b, a);
    for (let j=1; j<=steps; j++) {
      const y = k => -3.2+(crest(k)+3.2)*j/steps;
      const c = point(i, y(i)-.065, .022), d = point(i+1, y(i+1)-.065, .022);
      mesh.quad('sandstone', a, b, d, c);
      const e = point(i, y(i)-.034, .066), h = point(i+1, y(i+1)-.034, .066);
      mesh.quad('ochre', c, d, h, e);
      a = point(i, y(i), 0);
      b = point(i+1, y(i+1), 0);
      mesh.quad('sandstone', e, h, b, a);
    }
    const c = point(i, crest(i)-.05, .51), d = point(i+1, crest(i+1)-.05, .51);
    mesh.quad('ochre', a, b, d, c);
    const e = point(i, 5.86, .51), h = point(i+1, 5.86, .51);
    mesh.quad('sandstone', c, d, h, e);
    mesh.triangle('ochre', [x, 5.86, z], e, h);
  }
  mesh.finish();
}
