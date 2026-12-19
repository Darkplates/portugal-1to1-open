import { archCurve } from '../geometry.js';
import { quad } from '../lisboa/geometry.js';
import { shell, withRanges } from './w344-faces.js';
import { archivolts, band, bays, wheel } from './w344-round3.js';
import { pediment } from './w344-round6.js';

const sides = [-1, 1];

function verticalFace(g, key, a, b, c, d) {
  const dx = b[0] - a[0], dz = b[2] - a[2], width = Math.hypot(dx, dz);
  if (width < 0.001) return;
  const uv = [a, b, c, d].map(([x, y, z]) =>
    [((x - a[0]) * dx + (z - a[2]) * dz) / (3 * width), y / 3]);
  if (b.some((v, i) => v !== c[i])) g.triangle(key, a, b, c, uv.slice(0, 3));
  if (a.some((v, i) => v !== d[i])) g.triangle(key, a, c, d, [uv[0], uv[2], uv[3]]);
}

// Keep the full stone backing at every distance. The near layer carries
// the mortar strips, with the short vertical joints offset every other row.
function ashlar(g, courseHeight, blockWidth, eave, flush = () => false) {
  return ([x, z], [u, v], bottom, height, ridge, floor) => {
    const dx = u - x, dz = v - z, width = Math.hypot(dx, dz);
    if (width < 0.001) return;
    const point = (t, y, setback = 0) =>
      [x + dx * t + dz / width * setback, y, z + dz * t - dx / width * setback];
    const top = Math.min(height(0), height(1), eave);
    const bottomAt = (t, y, upper) => y === bottom && floor ? Math.min(floor(t), upper - .1) : y;
    const panel = (a, b, y, upperA, upperB = upperA, left = 0, right = left) =>
      verticalFace(g, 'stone', point(a, bottomAt(a, y, upperA), left),
        point(b, bottomAt(b, y, upperB), right), point(b, upperB, right),
        point(a, upperA, left));
    if (width < 2.3 || top < bottom + courseHeight) {
      if (ridge > 0 && ridge < 1) {
        panel(0, ridge, bottom, height(0), height(ridge));
        panel(ridge, 1, bottom, height(ridge), height(1));
      } else panel(0, 1, bottom, height(0), height(1));
      return;
    }

    // Close the edge of each plane with a stone return. This also keeps
    // the wall and mortar inside corners of the measured ring.
    const edge = 0.085 / width;
    const flushBacking = flush([x,z],[u,v]);
    const setback = flushBacking ? 0 : 0.022;
    const jointDepth = flushBacking ? -0.013 : 0.009;
    panel(0, edge, bottom, top, top, 0, setback);
    panel(1 - edge, 1, bottom, top, top, setback, 0);
    panel(edge, 1 - edge, bottom, top, top, setback);
    if (setback) {
      const start = bottomAt(edge, bottom, top), end = bottomAt(1 - edge, bottom, top);
      g.quad('stone', point(edge, start), point(1 - edge, end),
        point(1 - edge, end, setback), point(edge, start, setback));
      g.quad('stone', point(edge, top, setback), point(1 - edge, top, setback),
        point(1 - edge, top), point(edge, top));
    }
    const joint = (a, b, y, h) => quad(g.ranges[0], 'detail',
      point(a, y, jointDepth), point(b, y, jointDepth), point(b, h, jointDepth), point(a, h, jointDepth));
    const rows = Math.max(1, Math.round((top - bottom) / courseHeight));
    const step = (top - bottom) / rows;
    for (let row = 0; row < rows; row++) {
      const y = bottom + step * row;
      if (row) joint(edge, 1 - edge, y - 0.024, y + 0.024);
      for (let centre = row % 2 ? blockWidth / 2 : blockWidth; centre < width - 0.13; centre += blockWidth) {
        const a = (centre - 0.035) / width, b = (centre + 0.035) / width;
        joint(a, b, y + (row ? 0.024 : 0.004), y + step - 0.024);
      }
    }
    if (ridge > 0 && ridge < 1) {
      panel(0, ridge, top, height(0), height(ridge));
      panel(ridge, 1, top, height(ridge), height(1));
    } else panel(0, 1, top, height(0), height(1));
  };
}

function stepPier(g, f, x, height, width, back = 0.73) {
  const section = [[0, 1, 0.025], [0.42, 1, 0.025], [0.49, 0.80, 0.13],
    [0.72, 0.80, 0.13], [0.80, 0.61, 0.25], [1, 0.61, 0.25]];
  const point = ([t, w, front], side, setback = front) =>
    f.point(x + side * w * width / 2, 0.22 + t * height, setback);
  for (let i = 1; i < section.length; i++) {
    const a = section[i - 1], b = section[i];
    verticalFace(g, 'stone', point(a, -1), point(a, 1), point(b, 1), point(b, -1));
    verticalFace(g, 'stone', point(a, -1, back), point(a, -1), point(b, -1), point(b, -1, back));
    verticalFace(g, 'stone', point(a, 1), point(a, 1, back), point(b, 1, back), point(b, 1));
    if (a[2] !== b[2]) continue;
    for (let y = Math.ceil(a[0] * height + 0.09); y < b[0] * height - 0.09; y++) {
      const joint = (sign, offset) => point([(y + offset) / height, a[1] * 0.96, a[2] - 0.009], sign);
      quad(g.ranges[0], 'detail', joint(-1, -0.024), joint(1, -0.024),
        joint(1, 0.024), joint(-1, 0.024));
    }
  }
  const cap = section.at(-1);
  g.quad('stone', point(cap, -1), point(cap, 1), point(cap, 1, back), point(cap, -1, back));
}

function archedLight(f, x, y, width, height, rise, pointed = false, bell = false) {
  const segments = 4 + 2 * f.detail;
  const top = y + height;
  const curve = (margin = 0) => archCurve(width + 2 * margin, rise + margin, pointed, segments)
    .map(([u, v]) => [x + u, top + v]);
  const arch = curve(), lining = curve(0.15);
  f.ribbon(f.dark, [[x - width / 2, y], [x + width / 2, y]],
    [[x - width / 2, top], [x + width / 2, top]], 0.288);
  f.ribbon(f.dark, arch.map(([u]) => [u, top]), arch, 0.288);
  f.ribbon(f.stone, arch, lining, 0.143, false, 1);
  f.ribbon(f.stone, [[x - width * 0.65, y - 0.17], [x + width * 0.65, y - 0.17]],
    [[x - width * 0.65, y], [x + width * 0.65, y]], 0.079);
  if (bell) {
    f.ribbon(f.wall, [[x - width * 0.34, y + 0.36], [x + width * 0.34, y + 0.36]],
      [[x - width * 0.14, top - 0.12], [x + width * 0.14, top - 0.12]], 0.221);
  }
}

function stoneJambs(f, y, x, width, courses) {
  for (let i = 0; i < courses; i++) {
    const w = i % 2 ? width * 0.76 : width;
    f.box(f.stone, x, y + i * 0.91, w, 0.86, 0.075, 1);
  }
}

function manneristPortal(f) {
  const y = 0.43, width = 3.38, height = 4.59, rise = 1.69;
  f.box('detail', 0, y, width, height, 0.305);
  const curve = margin => archCurve(width + 2 * margin, rise + margin, false, 8 + f.detail * 2)
    .map(([u, v]) => [u, y + height + v]);
  const inner = curve(0), rim = curve(0.23);
  f.ribbon('detail', inner.map(([x]) => [x, y + height]), inner, 0.305);
  f.ribbon('trim', inner, rim, 0.146, false, 1);
  f.ribbon('trim', rim, curve(0.34), 0.082, false, 0);
  for (const sign of sides) f.box('trim', sign * (width + 0.22) / 2, y, 0.22, height, 0.141, 1);
  f.ribbon('detail', [[-0.045, y], [0.045, y]], [[-0.045, y + height], [0.045, y + height]],
    0.267, false, 0);
}

function guardaPinnacle(g, f, x, foot, height, width) {
  const at = (u, y, d) => f.point(x + u * width, foot + y * height, d);
  const ring = (w, y, front, back) => [at(-w,y,front),at(w,y,front),at(w,y,back),at(-w,y,back)];
  const plinth=ring(.5,0,.104,.60), shoulder=ring(.5,.19,.104,.60);
  const shaft=ring(.34,.32,.182,.53), neck=ring(.27,.59,.22,.49);
  for (const [a,b,key] of [[plinth,shoulder,'trim'],[shoulder,shaft,'trim'],[shaft,neck,'stone']]) {
    g.facets([...a,...b], [[key,0,1,5,4],[key,1,2,6,5],[key,2,3,7,6],[key,3,0,4,7]]);
  }
  g.facets([...neck,at(0,1,.355)],
    [['trim',0,1,4],['trim',1,2,4],['trim',2,3,4],['trim',3,0,4]]);
}

function guardaUpperPier(g, f, x) {
  const ring = y => [[-.31,.24],[.31,.24],[.31,.76],[-.31,.76]].map(([u,d])=>f.point(x+u,y,d));
  g.facets([...ring(14.12),...ring(17.79)],
    [['trim',0,1,5,4],['trim',1,2,6,5],['trim',2,3,7,6],['trim',3,0,4,7],['trim',4,5,6,7]]);
}

// Visit Guarda and the national inventory (71096) show polygonal
// battlemented towers, pointed openings and buttressed granite walls.
function guarda(g, [part]) {
  const ring = part.rings[0];
  const aisleEave = 17.75;
  // Keep the portal courses at the recess plane so the backs of the
  // archivolts and the carved reveals are seated in the wall behind them.
  const [a,b]=[ring[5],ring[7]], dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
  const portalBacking=([x,z])=>Math.abs(((x-a[0])*dz-(z-a[1])*dx)/length-.38)<.0001;
  const faces = {
    5: { span: 2, draw(f) {
      archivolts(f, 0.43, 3.54, 4.52, 2.64, 3, true);
      const hood = archCurve(4.49,2.88,true,8).map(([x,y])=>[x,4.95+y]);
      f.ribbon('trim',hood,hood.map(([x,y])=>[x,y+.13]),.04);
      band(f, 8.15, 0.31);
      archedLight(f, 0, 9.18, 3.25, 4.79, 2.14, true);
      // Dress the west portal with a central projecting canopy and
      // carved bands around its jambs, without changing either tower.
      f.box('trim',0,6.79,.43,.69,.07);
      f.box('trim',0,7.45,.65,.16,.045,1);
      for (const sign of sides) {
        f.box('trim',sign*2.15,1.04,.15,3.72,.083,1);
        f.box('trim', sign * 0.58, 9.18, 0.14, 5.79, 0.149, 1);
        const x=sign*2.88;
        stepPier(g,f,x,17.14,.81);
        guardaPinnacle(g,f,x,17.29,3.55,.59);
      }
      // Ember swarm R80 (Sé da Guarda west front): grounded threshold
      // steps, a dressed sill under the upper light, a keystone over its
      // arch and a stone cross crowning the gable.
      f.box('trim',0,0.02,4.6,0.18,0.07,1);
      f.box('trim',0,0.17,3.7,0.16,0.06,1);
      f.box('trim',0,9.0,4.2,0.2,0.08,1);
      f.box('trim',0,16.02,0.32,0.52,0.07,1);
      f.box('trim',0,18.55,0.22,1.15,0.08,1);
      f.box('trim',0,19.0,0.68,0.18,0.08,1);
    } },
  };
  for (const edge of [14, 23, 35, 37, 38]) faces[edge] = { recess: 0.71, draw(f) {
    bays(f, 7.3, (x, spacing) => {
      archedLight(f, x, 7.5, 1.23, 3.73, 1.02, true);
      if (spacing > 5) {
        const flank=x-spacing*.34;
        stepPier(g,f,flank,13.95,1.18,.76);
        // The tall stage continues the structural pier into the open
        // silhouette at the aisle eave, where the head tapers to a point.
        if ([14,35,37].includes(edge)) {
          guardaUpperPier(g,f,flank);
          guardaPinnacle(g,f,flank,17.72,2.38,.54);
        }
      }
    });
  } };
  for (const edge of [2,9]) faces[edge] = { recess:.71, draw(f) {
    stepPier(g,f,0,16.76,.94,.76);
    guardaPinnacle(g,f,0,16.91,2.54,.56);
  } };
  shell(g, part, aisleEave, 0.92, [0, 1], faces, f => {
    if (f.half < 2) return;
    archedLight(f, 0, 8.21, 0.89, 3.45, 0.88, true);
  }, { pointed: true, roofAtEaves: true,
    clad: ashlar(g,1.03,2.55,aisleEave-.24,(p,q)=>portalBacking(p)&&portalBacking(q)) });

  const nave = [[-7.9, 23.7], [8.62, 23.7], [8.62, -18.4], [-7.9, -18.4]];
  shell(g, { ...part, rings: [nave] }, 5.18, 4.22, [0, 1], {
    0: { draw(f) { wheel(f, 4.06, 1.08, 6); } },
    1: { draw(f) { bays(f, 8.7, x => archedLight(f, x, 1.24, 1.16, 1.68, 0.39, true)); } },
    3: { draw(f) { bays(f, 8.7, x => archedLight(f, x, 1.24, 1.16, 1.68, 0.39, true)); } },
  }, null, { lift: 16.8, roofAtEaves: true });

  const towers = [
    { plan: [...ring.slice(0, 6), [-3.22, 22.64], [-8.31, 22.64], ring[39]], exposed: [0, 1, 2, 3, 4] },
    { plan: [...ring.slice(7, 14), [10.23, 22.63], [4.71, 22.63]], exposed: [1, 2, 3, 4, 5] },
  ];
  for (const { plan, exposed } of towers) {
    const crownStart = 28.45;
    const towerFaces = Object.fromEntries(exposed.map(edge => [edge, { draw(f) {
      if (f.half > 0.78) {
        archedLight(f, 0, 7.45, 0.64, 1.61, 0.58, true);
        // Ember swarm R80 (Sé da Guarda towers): a dressed sill and
        // keystone frame every belfry light.
        f.box('trim', 0, 7.27, 0.98, 0.16, 0.08, 1);
        f.box('trim', 0, 9.58, 0.26, 0.46, 0.07, 1);
      }
      band(f, 10.77, 0.29);
      // Ember swarm R80: a cornice band below the crown and a corbel
      // block under the upper band on every exposed tower face.
      f.box('trim', 0, 11.36, 2*f.half, 0.18, 0.09, 1);
      bays(f, 3.4, x => f.box('trim', x, 10.42, 0.42, 0.32, 0.09, 1));
      bays(f, 1.22, (x, width) => {
        f.ribbon('stone', [[x - width * 0.35, 11.68], [x + width * 0.35, 11.68]],
          [[x - width * 0.35, 14.45], [x + width * 0.35, 14.45]], 0.088, true);
      });
    } }]));
    shell(g, { ...part, rings: [plan] }, crownStart - 16.55, 0, [1, 0], towerFaces, null, {
      lift: 16.55, margin: 0.31, palette: ['stone', 'trim', 'stone', 'detail'],
      clad: ashlar(g, 0.92, 1.65, crownStart - 0.3),
    });
  }
}

function bellTower(g, part, { x, z, width, base, dome, peak, front }, draw, sideDraw = null) {
  const ring = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([u, v]) =>
    [x + u * width / 2, z + v * width / 2]);
  const faces = {
    [front]: { draw(f) { draw(f); } },
  };
  shell(g, { ...part, rings: [ring] }, dome - base, 0, [1, 0], faces, f => {
    const y = dome - base - 4.96;
    archedLight(f, 0, y, 1.38, 1.67, 0.67, false, true);
    band(f, dome - base - 0.55, 0.27);
    if (sideDraw) sideDraw(f, y);
  }, { lift: base });

  // Eight faces around the domes let the caps read from the square. A small
  // lantern has a separate vertical throat above the curved shoulder.
  const profile = [[0.94, 0, 'trim'], [0.94, 0.13, 'trim'], [0.83, 0.40, 'trim'],
    [0.62, 0.63, 'trim'], [0.34, 0.77, 'trim'], [0.20, 0.82, 'trim'],
    [0.20, 0.93, 'stone'], [0.11, 0.96, 'trim'], [0, 1, 'trim']];
  const rim = [[-0.45, -1], [-1, -0.45], [-1, 0.45], [-0.45, 1],
    [0.45, 1], [1, 0.45], [1, -0.45], [0.45, -1]];
  const point = (i, [r, h]) => {
    const [u, v] = rim[i % rim.length];
    return [x + u * width / 2 * r, part.y + dome + (peak - dome) * h, z + v * width / 2 * r];
  };
  for (let i = 0; i < rim.length; i++) {
    for (let j = 1; j < profile.length; j++) {
      const a = profile[j - 1], b = profile[j], key = b[2];
      const uv = (u, section) => [u * width / 8, (dome + (peak - dome) * section[1]) / 3];
      if (b[0]) g.quad(key, point(i, a), point(i + 1, a), point(i + 1, b), point(i, b),
        [uv(i, a), uv(i + 1, a), uv(i + 1, b), uv(i, b)]);
      else g.triangle(key, point(i, a), point(i + 1, a), point(i, b),
        [uv(i, a), uv(i + 1, a), uv(i + 0.5, b)]);
    }
  }
}

function clockFace(f, y) {
  const ring = (radius, sign) => archCurve(radius * 2, radius, false, 10)
    .map(([x, h]) => [x, y + h * sign]);
  f.ribbon(f.dark, ring(0.99, -1), ring(0.99, 1), 0.223);
  f.ribbon(f.stone, ring(0.83, -1), ring(0.83, 1), 0.196);
  f.box(f.dark, 0.03, y - 0.25, 0.077, 0.77, 0.155, 1);
  f.box(f.dark, 0.25, y - 0.071, 0.46, 0.076, 0.151, 1);
}

function towerFront(f, height, clock) {
  const y = height - 4.96;
  archedLight(f, 0, y, 1.67, 1.84, 0.79, false, true);
  band(f, y - 0.64, 0.33);
  band(f, height - 0.55, 0.31);
  for (const sign of sides) {
    const x = sign * (f.half - 0.37);
    f.pilaster(x, 0.25, height - 0.94, 0.41);
    stoneJambs(f, 0.47, x, 0.55, 3);
  }
  if (clock) clockFace(f, y - 1.81);
}

// National inventory 70673 and the Viseu cathedral study (FLUP, p. 80):
// the Mannerist west front has three registers and a broken portal head.
function viseu(g, [part]) {
  const eave = 19.24;
  const wall = { recess: 0.71, draw(f) {
    bays(f, 7.7, (x, spacing) => {
      archedLight(f, x, 9.6, 1.26, 3.87, 0.85);
      if (spacing > 5) stepPier(g, f, x - spacing * 0.34, 12.86, 1.03);
      // Sills below the tall lights, blind lower panels between the
      // buttress piers and corbels under the eaves band. Surface
      // ribbons keep the recessed ashlar faces unbroken.
      f.ribbon('trim', [[x - 0.8, 9.3], [x + 0.8, 9.3]], [[x - 0.8, 9.48], [x + 0.8, 9.48]], 0.079, false, 1);
      if (f.detail) f.ribbon('trim', [[x - 0.2, 17.55], [x + 0.2, 17.55]], [[x - 0.2, 18.1], [x + 0.2, 18.1]], 0.12, false, 1);
    });
  } };
  shell(g, part, eave, 4.94, [1, 0], {
    0: { span: 5, draw(f) {
      manneristPortal(f);
      // Threshold steps below the portal opening.
      f.box('trim', 0, 0.1, 4.6, 0.16, 0.07, 1);
      f.box('trim', 0, 0.28, 3.8, 0.14, 0.08, 1);
      for (const sign of sides) {
        const shoulder = [[sign * 0.56, 7.34], [sign * 1.42, 7.21], [sign * 2.31, 6.71]];
        if (sign < 0) shoulder.reverse();
        f.ribbon('trim', shoulder, shoulder.map(([x, y]) => [x, y + 0.25]), 0.067, true);
        for (const y of [2.4, 10.02]) {
          archedLight(f, sign * 7.44, y, 1.28, 2.36, 0.52);
        }
        for (const y of [8.13, 13.62]) {
          const x = sign * 2.64;
          archedLight(f, x, y, 0.83, 1.38, 0.38);
          f.box('trim', x, y + 0.95, 0.22, 0.28, 0.192, 1);
          // Canopies hood the two niche openings on each side.
          const alb = [[x - 0.58, y + 1.5], [x, y + 1.92], [x + 0.58, y + 1.5]];
          f.ribbon('trim', alb, alb.map(([u, v]) => [u, v + 0.18]), 0.07, false, 1);
        }
        for (const x of [4.12, 9.34]) {
          f.pilaster(sign * x, 0.27, 17.52, 0.62);
          f.box('trim', sign * x, 0.1, 1.12, 0.42, 0.08, 1);
          f.box('trim', sign * x, 17.42, 1.08, 0.42, 0.09, 1);
        }
        // Full-height strips continue the pilaster order past the
        // side lights at the outer bays.
        f.box('trim', sign * 7.44, 0.35, 0.42, 12.6, 0.07, 1);
        // Keystones close the side lights and corbels carry the
        // crowning band at the outer bays.
        f.box('trim', sign * 7.44, 5.2, 0.3, 0.44, 0.09, 1);
        f.box('trim', sign * 7.44, 12.82, 0.3, 0.44, 0.09, 1);
        f.box('trim', sign * 7.44, 18.0, 0.42, 0.36, 0.09, 1);
        f.box('trim', sign * 2.1, 18.0, 0.42, 0.36, 0.09, 1);
      }
      archedLight(f, 0, 8.43, 1.63, 3.24, 0.82);
      band(f, 7.78, 0.31);
      band(f, 13.39, 0.36);
      band(f, 18.39, 0.41);
    // Ember s0-r62: corbels carry the crowning band at close
      // range and a plinth course grounds the west front.
      // Ember s1-r70: a stone cross crowns the broken pediment, a
      // third threshold step grounds the portal and dentil rows
      // carry the two lower string courses at close range.
      f.box('trim', 0, 21.82, 0.22, 1.05, 0.08, 1);
      f.box('trim', 0, 22.3, 0.72, 0.2, 0.08, 1);
      f.box('trim', 0, 0.02, 5.0, 0.14, 0.06, 1);
      band(f, 0.55, 0.28);
      pediment(f, 18.84, 10.74, 3.22);
    } },
    8: wall, 20: wall, 26: wall,
  }, f => {
    if (f.half < 2) return;
    archedLight(f, 0, 9.6, 1.13, 3.39, 0.74);
    f.box('trim', 0, 9.3, 1.45, 0.18, 0.1, 1);
    band(f, 0.5, 0.3);
  }, { roofAtEaves: true, clad: ashlar(g, 1.04, 2.5, part.y + eave - 0.31) });
  for (const z of [-5.24, 9.16]) {
    const dome = z < 0 ? 27.81 : 28.33;
      bellTower(g, part, { x: -21.24, z, width: 6.84, base: 18.55, dome,
        peak: z < 0 ? 31.3 : 32, front: 0 }, f => {
        const th = dome - 18.55;
        towerFront(f, th, z > 0);
        // Mullion cross inside the bell opening of each tower front.
        f.box('detail', 0, th - 4.96, 0.09, 1.84, 0.07, 1);
        f.box('detail', 0, th - 4.96 + 0.88, 1.67, 0.08, 0.07, 1);
      }, (f, y) => {
      });
  }
}

// The national inventory (70694) and REVIVE site plan distinguish the
// two-tower church, open cloister and lower rendered residential ranges.
function lorvao(g, [part]) {
  const range = f => {
    if (f.half < 1.92) return;
    bays(f, 7.55, x => {
      for (const y of [1.84, 6.44]) f.box('detail', x, y, 1.31, 2.06, 0.271);
      f.box('trim', x, 6.27, 1.53, 2.38, 0.317, 1);
      // The public eastern and southern wings retain window divisions at Low.
      if (f.edge >= 17 && f.edge <= 37) {
        f.box('trim', x, 6.44, 0.078, 2.06, 0.187, 0);
        // Ember swarm R80: a dressed lintel over each upper light of the
        // public wings, with a stone plinth course grounding their walls.
        f.box('trim', x, 8.55, 1.65, 0.22, 0.09, 1);
      }
    });
    band(f, 6.2, 0.22);
    band(f, 10.48, 0.31);
    if (f.edge >= 17 && f.edge <= 37) f.box('trim', 0, 0.25, 2*f.half, 0.42, 0.08, 1);
  };
  const cloister = f => {
    bays(f, 3.51, (x, spacing) => {
      archedLight(f, x, 0.51, spacing - 0.76, 2.31, (spacing - 0.76) / 2);
      f.box('detail', x, 5.73, 1.04, 1.51, 0.27);
      f.box('trim', x - spacing * 0.42, 0.26, 0.23, 2.78, 0.10);
      // Ember swarm R80: a moulded capital caps every cloister pier.
      f.box('trim', x - spacing * 0.42, 2.86, 0.38, 0.18, 0.10, 1);
    });
    band(f, 4.62, 0.3);
  };
  shell(g, part, 11.02, 2.87, [1, 0.2], { 25: { draw(f) {
    f.opening(0, 0.41, 3.84, 3.44, 1.81, true);
    for (const sign of sides) {
      archedLight(f, sign * 4.92, 0.49, 1.62, 2.49, 0.73);
      archedLight(f, sign * 4.92, 6.78, 1.52, 1.92, 0.46);
      f.pilaster(sign * 2.87, 0.28, 9.53, 0.59);
      stoneJambs(f, 0.32, sign * 6.53, 0.77, 10);
    }
    band(f, 6.12, 0.38);
    band(f, 10.36, 0.34);
  } } }, range, { court: cloister, roofAtEaves: true });

  const church = [[29.97, 39.68], [48.76, 39.68], [48.76, 31.48], [29.97, 31.48]];
  shell(g, { ...part, rings: [church] }, 10.71, 5.51, [0, 1], {
    0: { draw(f) {
      archedLight(f, 0, 2.46, 3.56, 3.28, 1.61);
      for (const sign of sides) {
        archedLight(f, sign * 5.49, 3.12, 0.82, 1.62, 0.49);
        // The tall paired orders stand on pronounced plinths, below the
        // moulded entablature of the Mafra-influenced church front.
        for (const x of [3.19, 3.96]) {
          f.box('trim', sign * x, 0.47, 0.6, 8.67, 0.22, 1);
          f.box('trim', sign * x, 0.47, 0.73, 0.82, 0.115, 1);
          f.box('trim', sign * x, 8.67, 0.74, 0.49, 0.079, 1);
        }
        stoneJambs(f, 0.43, sign * 7.7, 0.86, 11);
      }
      band(f, 9.18, 0.23, 0.155);
      band(f, 9.66, 0.19, 0.092);
      band(f, 9.94, 0.37, 0.058);
      pediment(f, 10.48, 16.91, 4.27);
      wheel(f, 11.92, 0.81, 8);
      // Ember swarm R80: a stone cross crowns the pediment, threshold
      // steps ground the portal, a keystone closes its arch and dressed
      // sills sit under the two flanking lights.
      f.box('trim', 0, 0.02, 4.4, 0.18, 0.07, 1);
      f.box('trim', 0, 0.17, 3.6, 0.16, 0.06, 1);
      f.box('trim', 0, 7.48, 0.46, 0.56, 0.08, 1);
      for(const sign of sides) f.box('trim', sign * 5.49, 2.87, 1.28, 0.2, 0.08, 1);
      f.box('trim', 0, 14.95, 0.2, 1.0, 0.08, 1);
      f.box('trim', 0, 15.4, 0.66, 0.18, 0.08, 1);
    } },
  }, null, { lift: 10.81, roofAtEaves: true });
  for (const x of [26.41, 52.26]) {
    const dome = 30.13;
    bellTower(g, part, { x, z: 36.57, width: 6.16, base: 10.78, dome, peak: 34, front: 1 },
      f => towerFront(f, dome - 10.78, x < 30));
  }
}

export const churches24 = {
  'se-da-guarda': withRanges(guarda, { materialBatches: true }),
  'se-de-viseu': withRanges(viseu, { materialBatches: true }),
  'mosteiro-de-lorvao': withRanges(lorvao, { materialBatches: true }),
};
