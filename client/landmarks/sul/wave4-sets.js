import { penecoLift } from './w345-r21.js';
import { fountain } from './w345-r18.js';
import { clockStage } from './w345-courts.js';
import { pombaline } from './w345-coast.js';
import { block, panel } from './w345-monuments.js';
import { Masonry } from './w240-masonry.js';
import { Face } from './w345-faces.js';
import { light } from './w345-towers.js';
import { seaGate } from './w345-arches.js';
import { alfanzinaShaft, islandShaft, quarters } from './w345-watch.js';
import { finial } from '../geometry.js';
import { archBay, surface } from './structures.js';
import { axes, box, closestSegment, drapedSolid, pointFrame, position, roof, shell } from './wave4-geometry.js';

const TAU = Math.PI * 2;

function rail(g, material, points, { height = 0.96, step = 2.4 } = {}) {
  for (let i = 1; i < points.length; i++) {
    const [x, z, y] = points[i - 1], [ex, ez, ey] = points[i];
    g.beam(material, [x, y + height, z], [ex, ey + height, ez], 0.074, 0.074, true);
    if (g.detail >= 2) g.beam(material, [x, y + height * 0.52, z],
      [ex, ey + height * 0.52, ez], 0.052, 0.052, true);
    const count = Math.ceil(Math.hypot(ex - x, ez - z) / step);
    for (let k = 0; k < count; k++) {
      const t = k / count;
      g.cylinder(material, x + (ex - x) * t, y + (ey - y) * t, z + (ez - z) * t,
        0.045, height, 6);
    }
  }
}

export { elvasSquare, anta, portimaoRiver, foia } from './w345-r19.js';

function strata(g, edge, bottom) {
  const faces = [], uv = [];
  const profile = [[0, 0], [0.20, 0.46], [0.46, 1.63], [0.52, 1.38], [0.78, 3.1], [1, 5.65]];
  const emit = ([x, y, z]) => { faces.push(x, y, z); uv.push((x + z) / 19, y / 12); };
  for (let i = 1; i < edge.length; i++) {
    const a = edge[i - 1], b = edge[i];
    for (let j = 1; j < profile.length; j++) {
      const band = ([x, z, y], [t, dz], shift) => [x + shift * Math.sin(t * Math.PI),
        y + (bottom - y) * t, z + dz + Math.sin(x * 0.31 + t * 9) * (t > 0 ? 1.05 : 0)];
      const k = [band(a, profile[j - 1], -0.5), band(b, profile[j - 1], 0.45),
        band(a, profile[j], -0.5), band(b, profile[j], 0.45)];
      for (const index of [0, 2, 1, 2, 3, 1]) emit(k[index]);
    }
  }
  surface(g, 'strata', faces, uv);
}

export function peneco(g, p, tier) {
  const edge = p.promenade.rings[0];
  strata(g, edge, -12.0);
  rail(g, 'dark', edge, { height: 0.83, step: [3.7,6,10][tier] });
  penecoLift(g,p.lift,tier);
  rail(g, 'dark', p.lookout.rings[0].map(([x, z, y]) => [x, z, Math.max(10, y)]), { step: [3.3,5,8][tier] });
  const [a, b] = p.tunnel.rings[0];
  const end = a[1] > b[1] ? a : b;
  const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
  archBay(g, 'strata', { x: end[0], z: end[1], base: -11.85, width: 7.2, depth: 2.7,
    span: 3.12, spring: 2.73, rise: 1.52, top: 6.1, yaw });
}

export function albufeiraClock(g, p, tier) {
  const f = axes(p.main);
  const y = p.tower.center[2], top = y + 16.9;
  const eaves = p.main.center[2] + 6.55;
  shell(g, 'white', p.main, eaves);
  roof(g, 'tile', p.main, eaves, 1.98);
  const b = pointFrame(p.tower.center, f.yaw);
  if (tier<2) clockStage(g,b,tier);
  else box(g, 'white', b, 0, y - 0.3, 0, 4.65, 17.12, 4.55);
  for (const v of [y + 6.5, y + 11.5, top - 0.42]) {
    box(g, 'white', b, 0, v, 0, 5.1, 0.35, 4.98);
  }
  for (let j = 0; j < 8; j++) {
    const a = j * TAU / 8;
    const profile = [[2.03, 0], [1.99, 0.95], [1.67, 2.17], [0.94, 3.2], [0.25, 3.56]];
    g.chain('dark', profile.map(([r, h]) => [b.x + r * Math.cos(a), top + h, b.z + r * Math.sin(a)]), 0.11, 0.11, true);
  }
  g.cylinder('dark', b.x, top + 0.95, b.z, 0.74, 0.72, 12, 0.64);
  finial(g, 'dark', b.x, top + 3.48, b.z, 1.15, 0.29);
}

export { carvoeiro } from './w345-r21.js';

export function portaNova(g, p, tier = 0) {
  const [a, b] = p.street.rings[0];
  const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
  const [x, z, y] = p.gate.center;
  if (tier<2) seaGate(g,pointFrame(p.gate.center,yaw),tier);
  else archBay(g, 'sandstone', { foundation: true, x, z, base: y - 0.18, width: 10.1, depth: 2.61,
    span: 2.45, spring: 2.35, rise: 1.09, top: 5.05, yaw });
  const f = pointFrame(p.gate.center, yaw);
  box(g, 'lioz', f, 0, y + 4.68, 0, 10.34, 0.28, 2.83);
}

function rayEnd(ring, cx, cz, dx, dz) {
  let length = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i], [ex, ez] = ring[(i + 1) % ring.length];
    const sx = ex - x, sz = ez - z, cross = dx * sz - dz * sx;
    if (Math.abs(cross) < 1e-6) continue;
    const t = ((x - cx) * sz - (z - cz) * sx) / cross;
    const u = ((x - cx) * dz - (z - cz) * dx) / cross;
    if (t > 0 && u >= 0 && u <= 1) length = Math.min(length, t);
  }
  return length;
}

export function vrsa(g, p, tier = 0) {
  const [x, z, y] = p.square.center;
  drapedSolid(g, 'lioz', p.square, h => h + 0.11, h => h + 0.04);
  const f = axes(p.square);
  const spokes = 32, positions = [], uvs = [];
  for (let i = 0; i < spokes; i++) {
    const angle = i * TAU / spokes - f.yaw;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const r = rayEnd(p.square.rings[0], x, z, dx, dz) - 0.7;
    if (!Number.isFinite(r)) continue;
    const edge = closestSegment(p.square.rings[0], [x + dx * r, z + dz * r], true);
    const w = i % 4 ? 0.10 : 0.17;
    const a = [x + dx * 3.1 - dz * w, y + 0.14, z + dz * 3.1 + dx * w];
    const b = [x + dx * 3.1 + dz * w, y + 0.14, z + dz * 3.1 - dx * w];
    const c = [x + dx * r + dz * w, edge.point[2] + 0.14, z + dz * r - dx * w];
    const d = [x + dx * r - dz * w, edge.point[2] + 0.14, z + dz * r + dx * w];
    for (const point of [a, c, b, a, d, c]) {
      positions.push(...point);
      uvs.push(point[0] / 4, point[2] / 4);
    }
  }
  surface(g, 'dark', positions, uvs);
  for (const [radius, bottom, height, ratio] of [[2.32, 0.09, 0.23, 1], [1.77, 0.32, 0.23, 1],
    [1.21, 0.55, 0.35, 1], [0.76, 0.9, 1.02, 0.9], [0.55, 1.92, 4.95, 0.46], [0.28, 6.87, 0.61, 0]]) {
    g.cylinder('lioz', x, y + bottom, z, radius, height, 4, ratio, f.yaw + Math.PI / 4);
  }
  for (const role of ['west0','west1','south','townHall','church']) {
    const part = p[role];
    const top = part.center[2]+(role==='church' ? 9.2 : role==='townHall' ? 7.7 : 6.3);
    if (tier<2) pombaline(g,part,role,top,tier);
    else shell(g,'white',part,top);
    roof(g,'tile',part,top,role==='church' ? 3.05 : 2.15);
  }
  const c = axes(p.church, Math.atan2(x - p.church.center[0], p.church.center[1] - z) * 180 / Math.PI);
  if (tier<2) block(g,c,c.w*.48,c.y,c.d/2-3.2,4.34,15.6,4.2,'white',f => {
    light(f,f.w/2,c.y+11.7,1.05,1.7,!tier,'lioz','dark',true);
  });
  else box(g, 'white', c, c.w * 0.48, c.y, c.d / 2 - 3.2, 4.34, 15.6, 4.2);
  box(g, 'lioz', c, c.w * 0.48, c.y + 15.1, c.d / 2 - 3.2, 4.68, 0.55, 4.55);
  const [tx, ty, tz] = position(c, c.w * 0.48, c.d / 2 - 3.2, c.y + 15.65);
  g.cylinder('tile', tx, ty, tz, 2.61, 2.7, 4, 0, c.yaw + Math.PI / 4);
}

export function alte(g, p, tier) {
  const sites = [[p.small, p.smallWater, 5.3, 1.85], [p.large, p.largeWater, 8.1, 2.5]];
  for (const [point, water, width, wallHeight] of sites) {
    const segment = closestSegment(water.rings[0], point.center, true);
    const f = pointFrame(point.center, segment.yaw);
    const facing = position(f, 0, 1);
    const centre = water.center;
    if (Math.hypot(facing[0] - centre[0], facing[2] - centre[1]) >
        Math.hypot(f.x - centre[0], f.z - centre[1])) f.yaw += Math.PI;
    fountain(g,(u,v)=>{
      const [x,,z]=position(f,u,v);
      return [x,z];
    },width,f.y,wallHeight,tier);
    box(g, 'sandstone', f, 0, f.y - 0.36, 0.65, width * 0.86, 0.49, 1.74);
    box(g, 'water', f, 0, f.y + 0.12, 0.66, width * 0.77, 0.055, 1.41);
    for (const u of [-width * 0.23, 0, width * 0.23]) {
      g.beam('dark', position(f, u, tier===2?-.07:-.42, f.y + 0.69), position(f, u, 0.28, f.y + 0.66), 0.07, 0.07, true);
      if (!tier) g.beam('water', position(f, u, 0.28, f.y + 0.66),
        position(f, u, 0.4, f.y + 0.16), 0.048, 0.048, true);
    }
  }
}

function lantern(g, x, top, z, r, h) {
  const sides = g.detail >= 2 ? 18 : 10;
  g.cylinder('red', x, top, z, r * 1.18, h * 0.14, sides);
  g.cylinder('glass', x, top + h * 0.13, z, r * 0.8, h * 0.47, sides);
  g.cylinder('red', x, top + h * 0.59, z, r * 0.96, h * 0.34, sides, 0.16);
  g.cylinder('red', x, top + h * 0.90, z, r * 0.12, h * 0.1, 8, 0.4);
  const count = g.detail >= 2 ? 12 : 8;
  for (let i = 0; i < count; i++) {
    const angle = TAU * i / count, sin = Math.sin(angle), cos = Math.cos(angle);
    g.cylinder('red', x + sin * r * 0.81, top + h * 0.12, z + cos * r * 0.81, 0.063, h * 0.47, 6);
    const next = angle + TAU / count;
    g.beam('red', [x + sin * r * 1.13, top + h * 0.27, z + cos * r * 1.13],
      [x + Math.sin(next) * r * 1.13, top + h * 0.27, z + Math.cos(next) * r * 1.13], 0.062);
  }
}

export function alfanzina(g, p, tier = 0) {
  const f = axes(p.main);
  if (tier<2) quarters(g, p.main, p.main.center[2]+4.3, 'alfanzina', tier);
  else shell(g, 'white', p.main, p.main.center[2] + 4.3);
  roof(g, 'red', p.main, p.main.center[2] + 4.3, 1.72);
  const [x, z, y] = p.tower.center;
  if (tier<2) alfanzinaShaft(g, {x,y,z,yaw:f.yaw}, tier);
  else g.box('white', x, y, z, 5.58, 18.9, 5.58, f.yaw);
  g.box('granite', x, y + 18.72, z, 6.12, 0.68, 6.12, f.yaw);
  lantern(g, x, y + 19.3, z, 2.55, 3.7);
}

// Santa Maria's 24-sided shaft keeps the islandShaft lights and
// granite sills, plus a recessed granite plinth band on every facet
// (Ember S0 R72, near tier; existing granite batch).
function mariaShaft(g, x, y, z, tier) {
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

export function santaMaria(g, p, tier = 0) {
  const [x, z, y] = p.tower.center;
  if (tier<2) quarters(g, p.annex, p.annex.center[2]+3.6, 'santaMaria', tier);
  else shell(g, 'white', p.annex, p.annex.center[2] + 3.6);
  roof(g, 'red', p.annex, p.annex.center[2] + 3.6, 1.32);
  const sides = g.detail >= 2 ? 24 : 12;
  if (tier<2 && sides===24) mariaShaft(g, x,y,z,tier);
  else g.cylinder('white', x, y, z, 4.04, 42.24, sides, 0.58);
  for (let i = 0; i < 8; i++) {
    const a = TAU * i / 8, dx = Math.cos(a), dz = Math.sin(a);
    g.beam('white', [x + dx * 4.22, y + 0.25, z + dz * 4.22],
      [x + dx * 2.68, y + 41.52, z + dz * 2.68], 0.57, 0.53);
  }
  for (const h of [4.1, 9.5, 15, 20.5, 26, 31.5, 37, 41.2]) {
    g.cylinder('white', x, y + h, z, 4.33 - h * 0.039, 0.32, sides);
  }
  g.cylinder('white', x, y + 41.85, z, 2.94, 0.74, sides);
  lantern(g, x, y + 42.25, z, 2.25, 3.75);
}

export function piedade(g, { main }, tier = 0) {
  const f = axes(main), top = main.center[2] + 3.89;
  if (tier<2) quarters(g, main, top, 'piedade', tier);
  else shell(g, 'ochre', main, top);
  roof(g, 'red', main, top, 1.74);
  const [x, z, y] = main.center;
  if (tier<2) {
    // Ember R11: rebuild the plain tower box as recessed faces in
    // one masonry batch with the existing white gallery band
    // (two fewer draws; far tier keeps the original boxes below).
    const mesh = new Masonry(g);
    const frame = { x, z, yaw: f.yaw };
    const corners = (half) => [[-1,1],[1,1],[1,-1],[-1,-1]].map(([a,b]) => {
      const [px,,pz] = position(frame, a*half, b*half, y);
      return [px, pz];
    });
    const ring = corners(4.35/2);
    mesh.slab('ochre', ring, y);
    mesh.slab('ochre', ring, y+6.41);
    ring.forEach((a, i) => {
      const face = new Face(mesh, a, ring[(i+1)%ring.length], y, y+6.41);
      face.finish('ochre');
    });
    mesh.solid('white', corners(4.68/2), () => y+6.15, y+6.51);
    mesh.finish();
  } else {
    g.box('ochre', x, y, z, 4.35, 6.41, 4.35, f.yaw);
    g.box('white', x, y + 6.15, z, 4.68, .36, 4.68, f.yaw);
  }
  lantern(g, x, y + 6.5, z, 1.65, 2.32);
}
