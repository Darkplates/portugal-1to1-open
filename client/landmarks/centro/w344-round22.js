import { at } from './geometry.js';
import { shell, withRanges } from './w344-faces.js';
import { archivolts, band, bays } from './w344-round3.js';
import { cornice } from './w344-round4.js';
import { pediment } from './w344-round6.js';
import { inset } from './w344-round14.js';
import { cap } from './w344-round13.js';
import { almedina } from './w344-round8.js';
import { claraVelha } from './w344-round22-churches.js';
import { centumAshlarMipmaps } from './centum-ashlar.js';
import { mipmappedLandmarkTexture } from '../stone-texture.js';
import { quad } from '../lisboa/geometry.js';

const sides = [-1, 1];
const masonry = ['stone', 'trim', 'trim', 'detail'];
const plan = (part, rings) => ({ ...part, rings: [rings] });

function saint(f, x, y, width, stature) {
  f.opening(x, y, width, stature * .92, width * .46);
  f.box(f.stone, x, y + .02, width * .84, .2, .131);
  f.ribbon(f.stone, [[x-width*.34, y+.22], [x+width*.34, y+.22]],
    [[x-width*.19, y+stature*.73], [x+width*.19, y+stature*.73]], .174, true);
  f.box(f.stone, x, y + stature * .7, width * .29, stature * .2, .112);
  f.box(f.stone, x - width * .24, y + stature * .54, width * .5, .15, .12, 1);
  f.box(f.stone, x, y - .12, width * 1.24, .12, .078, 1);
}

function santarem(g, [part]) {
  const p = { ...part, y: -2, vertexGround: [.18 - part.foundation] };
  g.geographicElevation = true;
  // The mapped church stops at the programme of five vertical bays. The
  // markedly lower adjoining seminary wings are separate map buildings.
  shell(g, p, 18.42, 3.46, [1, .045], {
    2: { draw(f) {
      for (const [y, h] of [[.23, .42], [5.66, .58], [11.52, .48], [17.12, .66]]) band(f, y, h, .088);
      for (const sign of sides) {
        for (const x of [2.41, 5.57, 8.52]) {
          f.pilaster(sign * x, .67, 16.66, .54);
          for (const y of [5.49, 11.31, 16.89]) f.box(f.stone, sign * x, y, .83, .25, .055, 1);
        }
        f.opening(sign * 3.94, .64, 1.89, 3.26, 0, true);
        f.opening(sign * 7.09, 2.12, 1.04, 1.73);
        for (const y of [7.6, 12.77]) {
          saint(f, sign * 7.03, y + .03, 1.48, 1.99);
          f.opening(sign * 3.94, y, 1.58, 2.31, .49);
          f.box(f.stone, sign * 3.94, y - .17, 2.08, .18, .066, 1);
        }
      }
      f.opening(0, .48, 3.35, 3.88, 0, true);
      // Ember R4: threshold steps at the three portals of the
      // mannerist front, sills under its two central lights, and
      // corbels carrying the crowning cornice.
      f.box(f.stone, 0, .04, 5.4, .24, .08, 1);
      f.box(f.stone, 0, .24, 4.4, .18, .06, 1);
      for (const sign of sides) {
        f.box(f.stone, sign * 3.94, .26, 2.7, .2, .07, 1);
        f.box(f.stone, sign * 3.94, .44, 2.25, .16, .05, 1);
      }
      f.box(f.stone, 0, 4.42, 4.79, .29, .09);
      f.box(f.stone, 0, 4.7, 2.11, .65, .108, 1);
      pediment(f, 5.31, 5.05, .5);
      f.opening(0, 7.42, 2.16, 2.84, .84);
      f.box(f.stone, 0, 7.13, 2.6, .2, .07, 1);
      f.opening(0, 13.1, 1.87, 2.19, .62);
      f.box(f.stone, 0, 12.82, 2.3, .2, .07, 1);
      if (f.detail >= 2) bays(f, 1.65, x => f.box(f.stone, x, 16.58, .36, .3, .07, 0));
      cornice(f, 17.12);
    } },
  }, f => {
    bays(f, 5.72, (x, step) => {
      f.opening(x, 12.09, 1.34, 2.74, .41);
      f.pilaster(x - 1.24, .28, 16.89, .4);
      // Ember R4: sill under the nave light, a trim strip at the far
      // bay division, a plinth course and corbels under the top band.
      f.box(f.stone, x, 11.8, 1.8, .2, .07, 1);
      f.pilaster(x + step / 2 - .3, .3, 16.4, .42);
    });
    band(f, .3, .38, .08);
    if (f.detail >= 2 && f.half > 2) bays(f, 3.2, x => f.box(f.stone, x, 16.22, .36, .3, .07, 0));
    band(f, 16.76, .35);
  }, { roofAtEaves: true });

  const attic = inset(part, 2, 3, 8.57, 2.86, .12);
  shell(g, plan(part, attic), 5.88, 0, [0, 1], { 0: { draw(f) {
    saint(f, 0, .91, 1.71, 2.42);
    for (const side of sides) {
      f.pilaster(side * 2.56, .28, 4.65, .71);
      // Ember R4: dressed caps close the attic pilasters below the
      // broken pediment of the Sé front.
      f.box(f.stone, side * 2.56, 4.82, .98, .24, .06, 1);
    }
    pediment(f, 4.11, 4.56, .87);
    band(f, .28, .23);
  } } }, null, { lift: 16.34, palette: masonry });

  // Receding scrolls flank the attic. The bottom course is embedded in the
  // larger front so neither shoulder nor the iron cross can float.
  for (const sign of sides) {
    const shape = inset(part, 2, 3, 4.35, 1.94, .22, sign * 6.42);
    const [a, b, c, d] = shape;
    const start = sign > 0 ? [a, d] : [b, c];
    const end = sign > 0 ? [b, c] : [a, d];
    const profile = [[0, 21.18], [.18, 20.48], [.33, 19.7], [.52, 18.71], [.72, 18.08], [1, 17.98]];
    const point = (side, [t, y]) => [start[side][0] + (end[side][0] - start[side][0]) * t, y,
      start[side][1] + (end[side][1] - start[side][1]) * t];
    for (let i = 1; i < profile.length; i++) {
      const l = profile[i-1], r = profile[i];
      const high = [point(0,l), point(0,r), point(1,r), point(1,l)];
      const low = high.map(([x, , z]) => [x, 16.24, z]);
      g.facets([...low, ...high], [['trim', 0, 1, 5, 4], ['trim', 1, 2, 6, 5], ['trim', 2, 3, 7, 6],
        ['trim', 3, 0, 4, 7], ['trim', 4, 5, 6, 7]]);
    }
  }
  const [x, z] = inset(part, 2, 3, 0, 0, .81)[0];
  g.box('trim', x, 22.09, z, .45, .29, .52);
  g.box('detail', x, 22.32, z, .14, 1.18, .14);
  g.box('detail', x, 22.96, z, .14, .14, .81);
}

// Surveyed sections share both bend vertices. The inner return, wall-walk and
// parapet are part of the continuous wall profile, with no hidden box faces.
function curtain(g, part, index) {
  const { path, h } = part;
  const outward = index === 0 || index === 1 || index === 6 ? -1 : 1;
  const mainApproach = index === 0 || index === 1;
  const width = 1.086;
  const foundation = -.35, walk = h - .22;
  const sections = path.slice(1).map(([x, , z], i) => {
    const dx = x - path[i][0], dz = z - path[i][2], length = Math.hypot(dx, dz);
    return { length, nx: outward * dz / length, nz: -outward * dx / length };
  });
  const frames = path.map(([x, y, z], i) => {
    const before = sections[Math.max(0, i - 1)], after = sections[Math.min(i, sections.length - 1)];
    const nx = before.nx + after.nx, nz = before.nz + after.nz;
    const scale = Math.hypot(nx, nz);
    const [u, v] = scale < 1e-6 ? [after.nx, after.nz] : [nx / scale, nz / scale];
    return (depth, rise) => [x + depth*u, y + rise, z + depth*v];
  });
  const profile = [[1.1, foundation], [width, h], [.49, h], [.49, walk],
    [-1.1, walk], [-1.1, walk-.19], [-.99, walk-.34], [-1.1, foundation]];

  let station = 0;
  for (const [i, { length, nx, nz }] of sections.entries()) {
    const a = frames[i], b = frames[i+1];
    // Keep a long face at full width. Only the short ends of these runs
    // taper into the shared corner rather than narrowing the whole curtain.
    const bevel = mainApproach && length > 3 ? .6/length : 0;
    const cuts = bevel ? [0,bevel,1-bevel,1] : [0,1];
    const mix = (a,b,t) => a.map((q,j) => q+(b[j]-q)*t);
    const straight = (t,d,rise) => {
      const [x,y,z] = mix(path[i],path[i+1],t);
      return [x+nx*d,y+rise,z+nz*d];
    };
    const section = t => (d, rise) => {
      if (!bevel) return mix(a(d,rise),b(d,rise),t);
      if (t < bevel) return mix(a(d,rise),straight(bevel,d,rise),t/bevel);
      if (t > 1-bevel) return mix(straight(1-bevel,d,rise),b(d,rise),(t-1+bevel)/bevel);
      return straight(t,d,rise);
    };
    function face(l, r, lower, upper, key = 'stone') {
      const start = section(l), end = section(r);
      const vertices = [start(...lower), start(...upper), end(...upper), end(...lower)];
      const horizontal = lower[1] === upper[1];
      const uvs = vertices.map((p,j) => [(station + (j < 2 ? l : r)*length) / 5.6,
        horizontal ? (j === 0 || j === 3 ? lower[0] : upper[0]) / 1.9 : p[1] / 1.9]);
      if (outward < 0) { vertices.reverse(); uvs.reverse(); }
      g.quad(key, ...vertices, uvs);
    }
    for (let k = 1; k < cuts.length; k++) {
      const l = cuts[k-1], r = cuts[k];
      for (let j = 1; j < profile.length; j++) {
        face(l, r, profile[j-1], profile[j], j >= 4 && j <= 6 ? 'trim' : 'stone');
      }
    }
    for (const [isEnd, f] of [[i === 0, a], [i === sections.length-1, b]]) {
      if (!isEnd) continue;
      // The short upper return closes the parapet without filling the open deck.
      for (const [lo, hi, top] of [[-1.1,1.1,walk], [.49,width,h]]) {
        const bottom = top === walk ? foundation : walk;
        const ring = [f(lo,bottom), f(hi,bottom), f(hi,top), f(lo,top)];
        if ((f === a) === (outward > 0)) ring.reverse();
        g.quad('stone', ...ring, ring.map(([x,y,z]) => [(x+z)/5.6, y/1.9]));
      }
    }

    const count = Math.floor(length / (mainApproach ? 2.5 : 3.2) + .25);
    for (let j = 0; j < count; j++) {
      const half = (mainApproach ? .63 : .55) / length;
      const l = (j+.5)/count - half, r = (j+.5)/count + half;
      const top = h + .75;
      face(l, r, [width,h], [width,top]);
      face(l, r, [width,top], [.49,top]);
      face(l, r, [.49,top], [.49,h]);
      for (const [t, reverse] of [[l, outward > 0], [r, outward < 0]]) {
        const f = section(t), points = [f(.49,h),f(width,h),f(width,top),f(.49,top)];
        if (reverse) points.reverse();
        g.quad('stone', ...points, points.map(([x,y,z]) => [(x+z)/5.6, y/1.9]));
      }
    }
    station += length;
  }
}

function tower(g, part) {
  const point = !part.rings;
  const angle = part.yaw * Math.PI / 180;
  const f = at(g, part);
  const ring = point ? [[-3.75, 3.75], [3.75, 3.75], [3.75, -3.75], [-3.75, -3.75]]
    .map(([x, z]) => { const [u, , v] = f.pos([x, 0, z]); return [u, v]; }) : part.rings[0];
  const p = plan(part, ring);
  if (part.role === 'clock-tower') {
    shell(g, p, part.h * .77, 0, [1, 0], {}, face => {
      face.box(face.dark, 0, 7.38, .68, 1.51, .28);
      face.box(face.stone, 0, 6.45, .95, .2, .08, 1);
      for (const s of sides) face.box(face.stone, s * (face.half - .3), .3, .38, part.h * .77 - 1.2, .09, 0);
    }, { palette: ['trim','trim','trim','detail'], minFace: 2.4, margin: .25 });
    cap(g, 'roof', ring, [[part.y + part.h*.77, 1], [part.y + part.h*.97, 0]]);
    return;
  }
  const body = part.h - 1.22;
  shell(g, p, body, 0, [Math.cos(angle), Math.sin(angle)], {}, face => {
    const count = point ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const x = (2 * (i + .5) / count - 1) * face.half;
      face.box(face.wall, x, body - .2, point ? 1.18 : .82, 1.42, .063);
    }
    face.box(face.dark, 0, body*.72, .29, 1.12, .284);
    if (point) band(face, body - .38, .25);
  }, { palette: ['trim','trim','trim','detail'], minFace: 2, margin: .25 });
}

function chapel(g, p) {
  const angle = p.yaw * Math.PI / 180;
  const eave = p.h - 2.65;
  shell(g, p, eave, p.h - eave, [-Math.sin(angle), Math.cos(angle)], { 4: { draw(f) {
    archivolts(f, .26, 2.39, 2.79, 1.08, 1, true);
    f.opening(0, 6.38, .92, 1.16, .43);
    f.box(f.stone, 0, .03, 3.4, .22, .07, 1);
    f.box(f.stone, 0, .21, 2.8, .17, .06, 1);
    f.box(f.stone, 0, 6.14, 1.35, .2, .08, 1);
    for (const s of sides) f.box(f.stone, s * 1.9, .3, .42, 5.4, .09, 1);
    if (f.detail >= 2) bays(f, 1.9, x => f.box(f.stone, x, eave - .85, .4, .32, .08, 0));
    // s2-r76: a sandstone string course under the chapel eaves at close range.
    f.box('stone', 0, eave - .28, 3.6, .2, .075, 0);
  } } }, f => {
    if (f.half > 2.45) bays(f, 5.9, x => {
      f.box(f.dark, x, 5.32, .89, 2.19, .289);
      f.box(f.stone, x, 4.08, 1.3, .2, .08, 1);
    });
    if (f.half > 1.2) f.box(f.stone, 0, .3, 2 * f.half, .42, .08, 1);
  }, { palette: ['trim','trim','roof','detail'], pointed: true, roofAtEaves: true });
}

function montemor(g, parts) {
  const limestone = g.materials.stone;
  const map = g.THREE.DataTexture || g.THREE.CanvasTexture
    ? mipmappedLandmarkTexture(g.THREE, 'landmarks-centro.montemor-limestone', centumAshlarMipmaps(), [2,4,8,8][g.quality])
    : null;
  if (map) {
    limestone.map?.dispose();
    limestone.map = map;
  }
  limestone.color.setHex(0xf0eee7);
  let wallIndex = 0;
  for (const p of parts) {
    if (p.role === 'wall') curtain(g, p, wallIndex++);
    else if (p.role === 'chapel') chapel(g, p);
    else tower(g, p);
  }
}

export const quality22 = Object.fromEntries(Object.entries({
  'arco-de-almedina': almedina,
  'se-de-santarem': santarem,
  'mosteiro-santa-clara-a-velha': claraVelha,
  'castelo-de-montemor-o-velho': montemor,
}).map(([id, build]) => [id, withRanges(build, { materialBatches: true })]));
