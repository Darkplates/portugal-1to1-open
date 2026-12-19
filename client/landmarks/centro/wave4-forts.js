import { battlements, hipRoof, portal } from '../geometry.js';
import { wall } from './fortifications.js';
import { at, footprint, patternedFacade, ringPath } from './geometry.js';
import { openGate, pitched } from './wave4-geometry.js';

function quadrilateralWall(g, path, h, width, cordon=false, skirt=.85, sideFeet) {
  for (let i = 1; i < path.length; i++) {
    const [x0, y0, z0] = path[i - 1], [x1, y1, z1] = path[i];
    const span = Math.hypot(x1 - x0, z1 - z0);
    if (span < 0.04) continue;
    const edge = (x, y, z, t) => [x + (z1 - z0) / span * t, y, z - (x1 - x0) / span * t];
    const [a, b, c, d] = sideFeet?.[i - 1] ?? [y0, y1, y1, y0];
    const foot = [a, b, c, d].map((y,j)=>Math.min(y-skirt,(j===0||j===3 ? y0 : y1)+h-.10));
    const points = [edge(x0, foot[0], z0, width * 0.5), edge(x1, foot[1], z1, width * 0.5),
      edge(x1, foot[2], z1, -width * 0.5), edge(x0, foot[3], z0, -width * 0.5),
      edge(x0, y0 + h, z0, width * 0.36), edge(x1, y1 + h, z1, width * 0.36),
      edge(x1, y1 + h, z1, -width * 0.36), edge(x0, y0 + h, z0, -width * 0.36)];
    g.facets(points, [['stone', 0, 1, 5, 4], ['stone', 1, 2, 6, 5], ['stone', 2, 3, 7, 6],
      ['stone', 3, 0, 4, 7], ['trim', 4, 5, 6, 7]]);
    const lip = points.slice(4, 6).map(([x, y, z]) => [x, y + 0.23, z]);
    g.chain('trim', lip, 0.35, 0.43);
    if(cordon){
      // Solid seat beneath the coping, with a projecting cordon running
      // along the battered escarp. Follow grade at both ends of each run.
      const section=(x,y,z)=>[[.315,0],[.315,.23],[.392,.23],[.392,-.45],
        [.42,-.49],[.42,-.79],[.37,-.79]].map(([d,r])=>edge(x,y+h+r,z,d*width));
      const a=section(x0,y0,z0), b=section(x1,y1,z1);
      for(let j=1;j<a.length;j++){
        g.quad(j<=3?'stone':'trim',a[j-1],b[j-1],b[j],a[j]);
      }
    }
  }
}

function keep(g, p) {
  const f = at(g, p);
  const merlon = Math.min(1.0, p.h * 0.12), body = p.h - merlon - 0.5;
  footprint(g, p, 'stone', body, 'trim');
  if (p.w > 1 && p.d > 1) battlements(f, 'stone', 0, body, 0, p.w * 0.94, p.d * 0.94, g.quality < 2 ? 2.45 : 1.8, merlon);
  if (p.w > 2.5) f.box('detail', 0, body * 0.57, p.d / 2 + 0.035, 0.26, 1.25, 0.065);
}

function roundKeep(g, p) {
  const f = at(g, p), r = Math.min(p.w, p.d) / 2;
  footprint(g, p, 'stone', p.h - 0.65, 'trim');
  for (let i = 0; i < 9; i++) {
    const bearing = i * Math.PI * 2 / 9;
    f.box('stone', Math.sin(bearing) * r * 0.88, p.h - 0.65, Math.cos(bearing) * r * 0.88,
      0.61, 0.65, 0.39, bearing);
  }
}

function ruins(g, p, width = 0.7) {
  for (const ring of p.rings.slice(0, 1)) {
    const path = ringPath(p, ring);
    for (let i = 1; i < path.length; i++) {
      const profile = p.footing?.(ring[i - 1], ring[i % ring.length]) ?? [path[i - 1], path[i]];
      wall(g, profile, p.h * (i % 3 === 1 ? 1 : 0.63 + i % 3 * 0.09), { width, crenellated: false, continuous: Boolean(p.footing) });
    }
  }
  const f = at(g, p);
  for (const x of [-p.w * 0.23, p.w * 0.23]) f.box('detail', x, p.h * 0.44, p.d / 2 + 0.03, 0.48, 1.35, 0.07);
}

function ouremFrieze(f, w, d, y, quality) {
  f.box('roof', 0, y, 0, w + 0.52, 0.46, d + 0.52);
  f.box('trim', 0, y + 0.47, 0, w + 0.69, 0.24, d + 0.69);
  for (const side of [-1, 1]) {
    const bays = Math.ceil(w / (quality > 1 ? 0.85 : 1.25));
    for (let i = 0; i < bays; i++) {
      const x = w * ((i + 0.5) / bays - 0.5);
      f.box('roof', x, y - 0.54, side * (d / 2 + 0.09), 0.34, 0.57, 0.34, Math.PI / 4);
    }
  }
}

function ouremPalace(g, p) {
  const f = at(g, p);
  footprint(g, p, 'stone', p.h - 1.28, 'trim');
  ouremFrieze(f, p.w, p.d, p.h - 1.25, g.quality);
  for (const x of [-p.w * 0.31, 0, p.w * 0.31]) portal(f, 'trim', 'detail', x, p.h * 0.58, p.d / 2 + 0.04, 1.34, 1.56, 0.91, true);
  const trimP = { ...p, yaw: p.yaw + 180 };
  portal(at(g, trimP), 'trim', 'detail', -p.w * 0.28, 0.10, p.d / 2 + 0.04, 2.5, 2.65, 1.3, true);
}

function ouremTower(g, p) {
  const f = at(g, p);
  footprint(g, p, 'stone', p.h - 2.75, 'trim');
  ouremFrieze(f, p.w, p.d, p.h - 2.76, g.quality);
  hipRoof(f, 'roof', 0, p.h - 2.05, 0, p.w + 0.44, p.d + 0.42, 2.05, 0.04);
  portal(f, 'trim', 'detail', 0, p.h - 8.93, p.d / 2 + 0.05, 1.02, 1.28, 0.65, true);
}

function prison(g, p) {
  pitched(g, p, p.h * 0.78, p.h * 0.22);
  patternedFacade(g, p, p.h * 0.78, 2, 2.85);
}

function fortCourt(g, p) {
  footprint(g, { ...p, y: -0.6 }, 'stone', p.h + p.y + 0.6, 'trim');
  wall(g, ringPath({ ...p, y: p.y + p.h - 0.8 }), 0.79, { width: 0.52, crenellated: false });
  // Ember R7 (Berlenga fort): a projecting cordon course runs around
  // the polygonal curtain below the parapet, visible from the sea side.
  wall(g, ringPath({ ...p, y: p.y + p.h - 1.95 }), 0.42, { width: 0.98, crenellated: false });
  const f = at(g, p);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = p.w * ((i + 0.5) / 6 - 0.5);
      f.box('detail', x, p.h - 0.92, side * p.d * 0.39, 0.68, 0.23, 0.65);
      // Ember R7: dressed sills under the courtyard slits and corbel
      // blocks between them carry the parapet line.
      f.box('trim', x, p.h - 1.28, side * p.d * 0.39, 1.08, 0.2, 0.72);
      if (i < 4) f.box('trim', x + p.w / 6, p.h - 1.55, side * p.d * 0.39, 0.46, 0.42, 0.7);
    }
  }
  // Ember R7: dressed slit lights with sills and lintels pierce the
  // long outer curtain faces of the polygonal enclosure.
  const ring = p.rings[0];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 9) continue;
    const seg = at(g, { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, y: p.y,
      yaw: Math.atan2(dz, dx) * 180 / Math.PI });
    seg.box('detail', 0, p.h - 2.7, 0, 0.85, 1.5, 0.72);
    seg.box('trim', 0, p.h - 3.02, 0, 1.3, 0.22, 0.85);
    seg.box('trim', 0, p.h - 1.32, 0, 1.3, 0.24, 0.85);
  }
}

function almeidaGate(g, p) {
  const f = at(g, p);
  const depth = p.d, top = p.h - 0.62, span = Math.min(4.5, p.w * 0.29);
  openGate(f, p.w, depth, top, span, Math.min(2.8, top * 0.48), Math.min(1.65, top * 0.26));
  f.box('trim', 0, top, 0, p.w + 0.25, 0.29, depth + 0.22);
  f.box('stone', 0, top + 0.29, 0, p.w * 0.54, 0.33, depth * 0.91);
}

function romanGate(g, p) {
  const f = at(g, p);
  openGate(f, 9.5, 3.68, 6.05, 3.8, 2.44, 1.93);
  for (const side of [-1, 1]) {
    f.cylinder('stone', side * 4.65, -0.48, -0.51, 2.21, 6.86, 13, 0.95);
    f.cylinder('trim', side * 4.65, 6.38, -0.51, 2.17, 0.83, 13, 0.94);
  }
}

function fortifiedGate(g, p) {
  const f = at(g, p);
  openGate(f, p.w, p.d, p.h - 0.82, p.w * 0.45, p.h * 0.38, p.h * 0.23, true);
  battlements(f, 'stone', 0, p.h - 0.84, 0, p.w, p.d, 1.7, 0.34);
}

function clockKeep(g, p) {
  const f = at(g, p);
  footprint(g, p, 'stone', p.h - 1.8, 'trim');
  hipRoof(f, 'roof', 0, p.h - 1.82, 0, p.w + 0.22, p.d + 0.22, 1.82, 0.13);
  f.ball('trim', 0, p.h - 3.23, p.d / 2 + 0.11, p.w * 0.18, p.w * 0.18, 0.1);
  f.beam('detail', [0, p.h - 3.23, p.d / 2 + 0.2], [0.4, p.h - 2.93, p.d / 2 + 0.2], 0.095);
}

function greenSpire(g, p) {
  const f = at(g, p), h = p.h * 0.57;
  footprint(g, p, 'stone', h);
  f.box('trim', 0, h - 0.23, 0, p.w * 0.92, 0.4, p.d * 0.94);
  hipRoof(f, 'roof', 0, h, 0, p.w * 0.92, p.d * 0.93, p.h - h, 0.02);
  portal(f, 'trim', 'detail', 0, h * 0.63, p.d / 2 + 0.04, 0.68, 1.13, 0.47, true);
}

function fiveCorner(g, p) {
  const f = at(g, p), ring = p.rings[0];
  footprint(g, p, 'stone', p.h - 1.4, 'trim');
  wall(g, ringPath({ ...p, y: p.y + p.h - 1.28 }, ring), 0.55, { width: 0.48 });
  portal(f, 'trim', 'detail', 0, p.h * 0.59, p.d / 2 + 0.06, 1.49, 1.85, 0.8, true);
}

function perimeter(g, p, width) {
  const firstHole = p.rings.findIndex((ring, i) => i > 0 && ring.length >= 4);
  // The mapped curtain relation includes the inner court. Retain all voids in its cap.
  if (firstHole > 0) footprint(g, p, 'stone', p.h - 0.75, 'trim');
  wall(g, ringPath({ ...p, y: p.y + (firstHole > 0 ? p.h - 0.75 : 0) }), firstHole > 0 ? 0.73 : p.h,
    { width: firstHole > 0 ? width * 0.42 : width });
}

export const WAVE4_FORTS = {
  keep, 'round-keep': roundKeep, 'gate-tower': keep, 'trancoso-keep': keep, 'abrantes-keep': keep, 'novo-keep': keep,
  'five-corner-keep': fiveCorner, 'green-spire': greenSpire,
  'pinhel-clock': clockKeep, masonry: (g, p) => footprint(g, p, 'stone', p.h, 'trim'),
  'masonry-path': (g, p) => wall(g, p.path, p.h, { width: 1.45, crenellated: false, continuous: p.grounded27 }),
  'medieval-wall': (g, p) => wall(g, p.path, p.h, { width: 1.95, continuous: p.grounded27 }),
  'castelejo-ruin': (g, p) => ruins(g, p, 1.2), 'municipal-ruin': ruins,
  'ourem-palace': ouremPalace, 'ourem-tower': ouremTower,
  'peniche-block': prison, 'peniche-gate': almeidaGate, 'almeida-gate': almeidaGate,
  bastion: (g, p) => quadrilateralWall(g, p.path, p.h, 4.2, false, p.grounded27 ? .28 : undefined, p.sideFeet),
  'round-bastion': (g, p) => quadrilateralWall(g, p.path, p.h, 6.3, false, p.grounded27 ? .28 : undefined, p.sideFeet),
  'almeida-bastion': (g, p) => quadrilateralWall(g, p.path, p.h, 5.6, true),
  ravelin: (g, p) => quadrilateralWall(g, p.path, p.h, 3.8),
  'berlenga-fort': fortCourt, 'fort-lodging': (g, p) => prison(g, p),
  'trancoso-gate': fortifiedGate, 'roman-gate': romanGate,
  'porto-mos': (g, p) => perimeter(g, p, 2.2), sabugal: (g, p) => perimeter(g, p, 2.6),
  'novo-curtain': (g, p) => wall(g, p.path, p.h, { width: 1.6 }),
};
