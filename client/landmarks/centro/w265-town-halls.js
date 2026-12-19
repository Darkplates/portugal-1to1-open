import { archCurve, portal } from '../geometry.js';
import { srgbToLinear } from '../stone-texture.js';
import { arcade, at, footprint } from './geometry.js';
import { gabledScreen, pitched } from './wave4-geometry.js';

const DEG = Math.PI / 180;
const TOMAR_PANE = [67, 97, 115].map((channel, i) => srgbToLinear(channel) / srgbToLinear([36, 30, 26][i]));

export function frontage(g, a, b, grade) {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const yaw = Math.atan2(dz, dx) / DEG;
  const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
  const width = Math.hypot(dx, dz);
  const along = ([u, v]) => ((u - x) * dx + (v - z) * dz) / width;
  const outward = ([u, v]) => (-(u - x) * dz + (v - z) * dx) / width;
  return { f: at(g, { x, y: grade, z, yaw }), x, z, yaw, width, along, outward };
}

export function sash(f, x, y, z, width, height, detailed = true, pane) {
  f.box('trim', x, y - .12, z + .025, width + .32, height + .25, .15);
  if (pane) pane(f, x, y, z + .113, width, height);
  else f.box('glazing', x, y, z + .10, width, height, .028);
  f.box('joinery', x, y, z + .119, .062, height, .043);
  f.box('joinery', x, y + height * .54, z + .119, width, .057, .043);
  if (detailed) sashTrim(f, x, y, z, width, height);
}

function sashTrim(f, x, y, z, width, height) {
  f.box('trim', x, y - .17, z + .105, width + .47, .12, .38);
  for (const side of [-1, 1]) f.box('joinery', x + side * (width / 2 - .022), y, z + .119, .047, height, .04);
  f.box('joinery', x, y + height * .79, z + .119, width, .04, .035);
}

function roofFrame(g, part, first, last) {
  const { f, yaw, width, outward } = frontage(g, first, last, part.grade);
  const depths = part.rings[0].map(outward);
  const min = Math.min(...depths), max = Math.max(...depths);
  const [x, , z] = f.pos([0, 0, (min + max) / 2]);
  return { x, z, yaw, w: width, d: max - min, rings: part.rings };
}

function clock(f, x, y, z, radius) {
  f.ball('trim', x, y, z, radius * 1.15, radius * 1.15, .16);
  f.ball('joinery', x, y, z + .105, radius, radius, .085);
  f.beam('detail', [x, y, z + .20], [x + radius * .15, y + radius * .67, z + .20], .045);
  f.beam('detail', [x, y, z + .20], [x - radius * .44, y - radius * .25, z + .20], .052);
}

export function viseuTownHall(g, site, tier) {
  const p = site.parts[0], first = p.front[0], last = p.front.at(-1);
  const shell = tier === undefined;
  const { f, width, along, outward } = frontage(g, first, last, p.grade);
  const atFront = x => {
    for (let i = 1; i < p.front.length; i++) {
      const a = p.front[i - 1], b = p.front[i], left = along(a), right = along(b);
      if (x >= left && x <= right) return outward(a) + (outward(b) - outward(a)) * (x - left) / (right - left);
    }
    return 0;
  };
  if (shell) pitched(g, { ...roofFrame(g, p, first, last), y: p.foot },
    p.grade + p.eave - p.foot, 3.9, false);
  for (let i = 0; i < p.rings[0].length; i++) {
    const ring = p.rings[0], a = ring[i], b = ring[(i + 1) % ring.length];
    if (p.front.some((point, index) => point[0] === a[0] && point[1] === a[1] && index + 1 < p.front.length)) continue;
    const { f: side, width: run } = frontage(g, a, b, p.grade);
    if (run < 5) continue;
    if (shell) side.box('trim', 0, p.eave - .43, .12, run, .45, .43);
    if (shell || tier === 2) continue;
    const bays = Math.max(1, Math.round(run / 5.3));
    for (let bay = 0; bay < bays; bay++) {
      const x = run * ((bay + .5) / bays - .5);
      sash(side, x, 2.25, 0, 1.34, 2.17, false);
      sash(side, x, 6.7, 0, 1.42, 2.36, false);
      // Ember s0-r58: lioz sill lips under the upper sash row at
      // middle range, and under the ground row at close range.
      side.box('trim', x, 6.42, .20, 1.95, .22, .42);
      if (tier === 0) side.box('trim', x, 1.97, .20, 1.85, .22, .42);
    }
  }
  if (shell) for (let i = 1; i < p.front.length; i++) {
    const { f: section, width: run } = frontage(g, p.front[i - 1], p.front[i], p.grade);
    for (const [y, h] of [[.45,.42], [5.06,.37], [12.13,.25], [12.64,.42]]) {
      section.box('trim', 0, y, .125, run + .05, h, .39);
    }
  }
  // The mapped central projection carries three portals and a stone balcony.
  const centre = (along(p.front[2]) + along(p.front[3])) / 2;
  const dz = atFront(centre);
  if (shell) {
    const [pedimentX, , pedimentZ] = f.pos([centre, 0, dz]);
    const yaw = Math.atan2(last[1] - first[1], last[0] - first[0]) / DEG;
    const pediment = at(g, { x: pedimentX, y: p.grade, z: pedimentZ, yaw });
    gabledScreen(pediment, 12.7, 12.8, 15.65, .04, .66);
    clock(f, centre, 13.86, dz + .67, .69);
    f.box('trim', centre, 5.04, dz + .50, 11.6, .35, 1.47);
    f.box('trim', centre, 6.19, dz + 1.10, 11.6, .15, .24);
    // The central lower register is framed in rusticated granite. Shallow
    // joints retain the light and shadow of the cut courses at oblique views.
    for(let i=0;i<8;i++){
      const base=.49+i*.55;
      f.box('trim',centre,base,dz+.019,11.38,.50,.153);
    }
  }
  const spacing = 3.32;
  for (let bay = -1; bay <= 1; bay++) {
    const x = centre + bay * spacing;
    if (shell) portal(f, 'trim', 'detail', x, .30, dz + .07, 2.08, 2.58, .92, false, .24);
    else {
      sash(f, x, 6.33, dz, 1.66, 3.2, tier === 0);
      // Ember s0-r58: threshold steps at the three granite portals
      // and a sill lip under the central balcony sash.
      if (tier < 2) {
        f.box('trim', x, .02, dz + .45, 2.9, .20, .85);
        f.box('trim', x, 6.05, dz + .16, 2.15, .22, .45);
      }
      if (tier === 0) f.box('trim', x, .20, dz + .22, 2.5, .14, .5);
    }
  }
  if (!shell && tier === 0) for (const off of [-4.6, -1.5, 1.5, 4.6])
    f.box('trim', centre + off, 4.68, dz + .95, .34, .36, .5);
  if (!shell) {
    const balusters = tier < 2 ? 26 : 9;
    for (let i = 0; i <= balusters; i++) {
      f.box('trim', centre - 5.58 + 11.16 * i / balusters, 5.39, dz + 1.1, .14, .8, .18);
    }
    // Granite roof balustrades stop either side of the clock pediment.
    for(const i of [1,p.front.length-1]){
      const {f: section,width: run}=frontage(g,p.front[i-1],p.front[i],p.grade);
      section.box('trim',0,13.07,-.12,run-.1,.18,.39);
      section.box('trim',0,13.91,-.12,run-.1,.18,.39);
      const count=Math.floor(run/(tier===0?1.17:tier===1?1.51:2.28));
      for(let j=0;j<count;j++){
        const x=run*((j+.5)/count-.5);
        section.box('trim',x,13.24,-.12,.19,.68,.21);
      }
    }
  }
  // Ember s0-r58: a granite plinth course along the Rossio front.
  if (!shell && tier < 2) for (let i = 1; i < p.front.length; i++) {
    const { f: section, width: run } = frontage(g, p.front[i - 1], p.front[i], p.grade);
    section.box('trim', 0, .18, .10, run - .3, .42, .36);
  }
  for (const side of [-1, 1]) {
    if (shell) {
      const x = centre + side * 5.95;
      f.box('trim', x, .35, atFront(x) + .21, .53, 12.24, .45);
      continue;
    }
    const start = side < 0 ? -width / 2 : centre + 6.05;
    const end = side < 0 ? centre - 6.05 : width / 2;
    // Ember s0-r58: dressed bases and capitals closing the granite
    // pilasters that frame the central projection.
    if (tier < 2) {
      f.box('trim', centre + side * 5.95, .30, atFront(centre + side * 5.95) + .30, .78, .55, .62);
      f.box('trim', centre + side * 5.95, 11.75, atFront(centre + side * 5.95) + .30, .78, .5, .62);
    }
    for (let bay = 0; bay < 3; bay++) {
      const x = start + (end - start) * (bay + .5) / 3;
      const z = atFront(x);
      sash(f, x, 1.6, z, 1.59, 2.85, tier === 0);
      sash(f, x, 6.28, z, 1.70, 2.95, tier === 0);
      // Ember s0-r58: sill lips under both sash rows of the Rossio front.
      if (tier < 2) {
        f.box('trim', x, 1.32, z + .16, 2.1, .22, .45);
        f.box('trim', x, 6.0, z + .16, 2.2, .22, .45);
      }
    }
  }
}

function sliceBehind(ring, distance, limit) {
  const result = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const da = distance(a) - limit, db = distance(b) - limit;
    if (da <= 0) result.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      result.push(a.map((value, axis) => value + (b[axis] - value) * t));
    }
  }
  return result;
}

export function leiriaArcades(g, site, tier) {
  const shell = tier === undefined;
  for (const [index, p] of site.parts.entries()) {
    const first = p.front[0], last = p.front.at(-1);
    const { f, width, outward } = frontage(g, first, last, p.grade);
    const run = width / p.bays;
    const spring = 2.26, soffit = 3.50, back = 2.16;
    if (shell) {
      const roof = roofFrame(g, p, first, last);
      const plaster = index === 1 || index === 4 ? 'ochre' : 'plaster';
      const rear = sliceBehind(p.rings[0], outward, -back);
      footprint(g, { rings: [rear], y: p.foot }, plaster, p.grade + soffit - p.foot);
      pitched(g, { ...roof, y: p.grade + soffit }, p.eave - soffit, 2.2, false, plaster);
      f.box('trim', 0, soffit, .09, width, .20, .31);
      f.box('trim', 0, p.eave - .29, .10, width, .30, .34);
      f.box('trim', 0, soffit - .12, -back / 2, width, .16, back);
    }
    for (let i = 0; i <= p.bays; i++) {
      const x = -width / 2 + i * run;
      const centre = x + run / 2;
      if (shell) {
        const pier = run * .21;
        const boundary = i === 0 || i === p.bays;
        const pierCentre = x + (boundary ? (i === 0 ? 1 : -1) * pier / 4 : 0);
        f.box('stone', pierCentre, p.foot - p.grade,
          -.22, boundary ? pier / 2 : pier, spring - p.foot + p.grade, .61);
        // Ember R7 (Leiria arcades): dressed pier bases and capitals
        // carry the twelve stone arches of Praça Rodrigues Lobo.
        f.box('stone', pierCentre, p.foot - p.grade, -.22,
          (boundary ? pier / 2 : pier) * 1.45, .34, .74);
        f.box('trim', pierCentre, spring - .48, -.22,
          (boundary ? pier / 2 : pier) * 1.5, .4, .74);
        if (i < p.bays) {
          arcade(g, f.pos([x, 0, -.18]), f.pos([x + run, 0, -.18]), p.grade + soffit, p.grade + spring, .53);
          // Ember R7: a trim keystone closes each arcade arch.
          f.box('trim', centre, spring + (soffit - spring) * .62, -.10, .36, .78, .68);
          sash(f, centre, .24, -back, Math.min(2.28, run * .60), 2.15, false);
          sash(f, centre, 4.12, .015, 1.14, 1.83, false);
          sash(f, centre, p.eave - 2.54, .015, 1.05, 1.70, false);
        }
        continue;
      }
      if (i === p.bays) continue;
      if (tier === 0) {
        sashTrim(f, centre, .24, -back, Math.min(2.28, run * .60), 2.15);
        sashTrim(f, centre, 4.12, .015, 1.14, 1.83);
        // Ember R7: a threshold step at each recessed shopfront and
        // corbels under the eaves band at close range.
        f.box('trim', centre, .02, -back + .34, Math.min(2.28, run * .60) + .4, .16, .68);
        for (const s of [-1, 1]) f.box('trim', centre + s * run * .32, p.eave - .82, .20, .36, .34, .58);
        // Ember R7: an iron balcony dresses the top-floor sash.
        f.box('trim', centre, p.eave - 2.62, .19, 1.6, .13, .62);
        for (let j = 0; j <= 4; j++) f.box('detail', centre - .72 + j * .36, p.eave - 2.49, .50, .029, .78, .029);
      }
      if (tier < 2) {
        sashTrim(f, centre, p.eave - 2.54, .015, 1.05, 1.70);
        // Ember R7: lioz sills under the top-floor sash of every bay.
        f.box('trim', centre, p.eave - 2.82, .17, 1.48, .16, .52);
        f.box('trim', centre, 4.02, .19, 1.77, .14, .64);
        f.box('detail', centre, 4.96, .47, 1.58, .075, .057);
        const bars = tier === 0 ? 8 : 4;
        for (let j = 0; j <= bars; j++) f.box('detail', centre - .77 + j * 1.54 / bars, 4.16, .47, .029, .83, .029);
      }
    }
  }
}

export function tomarHall(g, p) {
  // Keep the square within its four-material budget. Coloured pane faces
  // share the dark finish with the portals, bronze and balcony ironwork.
  const pane = (f, x, y, z, w, h) => {
    const corners = [[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]];
    g.quad('detail', ...corners.map(f.pos), undefined, TOMAR_PANE);
  };
  const h = p.h * .81;
  const ring = p.rings[0];
  // The three coplanar frontage segments have two survey intermediate vertices.
  const { f, width } = frontage(g, ring[2], ring[5], p.y);
  const impost = 2.91, sill = 5.13, archWidth = 3.63;
  const archCentres = [-4.6, 0, 4.6];
  // The documented three-bay gallery is open under the upper facade.
  // Retain the survey's upper outline, and build the lower piers separately.
  footprint(g, { ...p, y: p.y + sill, footing: undefined }, 'stone', h-sill);
  // Four pitched planes meet along the shorter ridge within the survey.
  const { f: roofFrameAt, outward } = frontage(g, ring[2], ring[5], p.y);
  const depth = Math.min(...ring.map(outward));
  const ridges = [-1,1].map(sign => roofFrameAt.pos([sign*width*.27,p.h,depth*.5]));
  const ridgesAt = [1,0,0,0,1,1].map(i => ridges[i]);
  for (const [i,a] of ring.entries()) {
    const j = (i+1) % ring.length, b = ring[j];
    const left = [a[0],p.y+h,a[1]], right = [b[0],p.y+h,b[1]];
    if (ridgesAt[i] === ridgesAt[j]) g.triangle('roof',left,right,ridgesAt[i]);
    else g.quad('roof',left,right,ridgesAt[j],ridgesAt[i]);
  }
  // Keep the vertex-colour attribute complete when dark masonry and coloured
  // glazing share a material surface.
  const dark = [1,1,1];
  const panel = (frame, left, right, bottom, top, depth, material) =>
    g.quad(material, ...[[left,bottom,depth], [right,bottom,depth],
      [right,top,depth], [left,top,depth]].map(frame.pos), undefined, material === 'detail' ? dark : undefined);
  const reveal = (a, b) => {
    g.quad('trim', ...[[...b,0], [...a,0], [...a,-1.42], [...b,-1.42]].map(f.pos));
  };
  // The square grades gently away from the mapped face at its east end.
  // Sink a short plinth under the arcades without lifting their sill or altering the roof.
  const plinth = -.74;
  let left = -width/2;
  for (const x of archCentres) {
    const edge = x - archWidth / 2;
    panel(f, left, edge, plinth, sill, 0, 'stone');
    const curve = archCurve(archWidth, archWidth / 2, false, 10)
      .map(([u, v]) => [x + u, impost + v]);
    for (let i = 1; i < curve.length; i++) {
      const a = curve[i - 1], b = curve[i];
      g.quad('stone', ...[[...a,0], [...b,0], [b[0],sill,0], [a[0],sill,0]].map(f.pos));
      reveal(a, b);
      const band = ([u,v]) => [x + (u-x)*1.108, impost + (v-impost)*1.108, .055];
      g.quad('trim', ...[[...a,.055], [...b,.055], band(b), band(a)].map(f.pos));
    }
    reveal([edge, plinth], [edge, impost]);
    reveal([x+archWidth/2, impost], [x+archWidth/2, plinth]);
    panel(f, edge, x + archWidth / 2, plinth, sill, -1.42, 'detail');
    left = x + archWidth / 2;
    f.box('trim', x, 5.31, .29, 2.16, .13, .57);
    f.box('detail', x, 6.12, .53, 2.08, .06, .05);
    for (let i = -3; i <= 3; i++) f.box('detail', x + i * .29, 5.44, .53, .035, .73, .04);
    g.triangle('trim', ...[[x-.98,7.83,.08], [x+.98,7.83,.08], [x,8.35,.08]].map(f.pos));
  }
  panel(f, left, width/2, plinth, sill, 0, 'stone');
  f.box('trim', 0, sill - .15, .02, width, .26, .21);
  // Ember s1 r71: dressed limestone corner pilasters with caps, engaged
  // pilasters and capitals on the two arcade piers, a corbel course below
  // the eaves, and dressed hoods, keystones and sills on the upper lights.
  for (const s of [-1, 1]) {
    const x = s * (width / 2 - .62);
    f.box('trim', x, -.50, .14, .74, h - .28, .28);
    f.box('trim', x, h - .78, .16, .78, .30, .34);
  }
  for (const s of [-1, 1]) {
    const px = s * 2.3;
    f.box('trim', px, -.50, .05, .62, sill + .55, .24);
    f.box('trim', px, sill - .34, .06, .82, .28, .30);
  }
  for (let i = 0; i < 18; i++) {
    const x = -width / 2 + .9 + i * (width - 1.8) / 17;
    f.box('trim', x, h - .62, .15, .38, .30, .40);
  }
  gabledScreen(f, 9.1, p.h * .77, p.h, 0, .62);
  f.ball('trim', 0, p.h * .83, .37, .62, .75, .14);
  for (let i = 0; i < 9; i++) {
    const x = width * ((i + .5) / 9 - .5);
    sash(f, x, 5.50, .045, 1.31, Math.abs(x) < 6.8 ? 2.1 : 1.79, g.quality >= 1, pane);
    if (Math.abs(x) > 6.8) sash(f, x, 1.52, .03, 1.13, 1.75, g.quality >= 1, pane);
    const top = 5.50 + (Math.abs(x) < 6.8 ? 2.1 : 1.79) + .12;
    f.box('trim', x, top, .12, 1.72, .22, .40);
    f.box('trim', x, top - .06, .20, .34, .34, .34);
  }
  f.box('trim', 0, h - .32, .03, width, .31, .31);
  for (const [i, j] of [[0, 1], [1, 2], [5, 0]]) {
    const { f: side, width: w } = frontage(g, ring[i], ring[j], p.y);
    panel(side, -w/2, w/2, i === 5 ? plinth : 0, sill, 0, 'stone');
    const bays = Math.max(1, Math.round(w / 4.15));
    side.box('trim', 0, h - .32, .02, w, .29, .30);
    side.box('trim', 0, .20, .06, w, .28, .28);
    for (let bay = 0; bay < bays; bay++) {
      const x = w * ((bay + .5) / bays - .5);
      if (i !== 0) for (const y of [1.50, 5.40]) {
        sash(side, x, y, 0, 1.16, 1.74, false, pane);
        side.box('trim', x, y - .24, .16, 1.55, .16, .40);
      }
    }
    // The rear elevation of the hall has seven round-headed bays per floor.
    if (i === 0) for (let k = 0; k < 7; k++) for (const y of [.72, 3.53, 6.48]) {
      const x = w * ((k + .5)/7 - .5), opening = Math.min(2.40, w/10);
      const head = archCurve(opening, opening*.5, false, 6).map(([u,v]) => [x+u,y+1.23+v]);
      panel(side, x-opening*.5, x+opening*.5, y, y+1.23, .047, 'detail');
      for (let a = 1; a < head.length; a++) {
        const [u,v] = head[a-1], [right,q] = head[a];
        g.quad('detail', ...[[u,y+1.23,.047], [right,y+1.23,.047], [right,q,.047], [u,v,.047]].map(side.pos), undefined, dark);
        g.quad('trim', ...[[u,v,.062], [right,q,.062], [x+(right-x)*1.13,q+.10,.062],
          [x+(u-x)*1.13,v+.10,.062]].map(side.pos));
      }
    }
  }
}
