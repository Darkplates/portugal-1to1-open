import { AREA, PT, ROAD, RF } from '../../shared/enums.js';
import { inPolygon, sampleTerrain } from '../engine/collision.js';
import { box, point } from './geometry.js';
import { frame } from './site.js';

// A wayside cross missing from v10 may stand in the portal axis. Never move
// it onto that axis, synthesise one from a name or duplicate the Props model.
export function precinctCross(batch, tile, f, x, y, palette, roads) {
  const size = tile.size ?? 512;
  const ahead = (x-f.x)*f.nx + (y-f.y)*f.ny;
  const offset = (x-f.x)*f.tx + (y-f.y)*f.ty;
  if (!(ahead > 3 && ahead <= 28 && Math.abs(offset) < Math.min(5,f.width*.48) &&
      Math.min(x,y,size-x,size-y) > .85 && tile.terrain)) return;
  if (tile.points?.some(q => q.kind === PT.CROSS && Math.hypot(q.x-x,q.y-y)<4)) return;
  for (const r of roads.query(x-8,y-8,x+8,y+8)) {
    const t = Math.max(0,Math.min(1,((x-r.ax)*r.dx+(y-r.ay)*r.dy)/r.length**2));
    if (Math.hypot(x-r.ax-r.dx*t,y-r.ay-r.dy*t) < .84+r.width*.5) return;
  }
  const axis = frame(x,y,f.tx,f.ty);
  const ground = sampleTerrain(tile.terrain,size,x,y);
  for (const u of [-.6,0,.6]) for (const v of [-.6,0,.6]) {
    const [e,,s] = point(axis,u,0,v);
    if (Math.abs(sampleTerrain(tile.terrain,size,e,-s)-ground)>.28 ||
        tile.buildings?.some(b=>b.ring && inPolygon(b.ring,b.holes??[],e,-s))) return;
  }
  const slab = (w,depth,low,high,color) =>
    box(batch,axis,-w,w,ground+low,ground+high,-depth,depth,color);
  slab(.6,.6,-.36,.18,palette.stone);
  slab(.46,.46,.18,.36,palette.body);
  slab(.3,.3,.36,.83,palette.stone);
  slab(.36,.36,.83,.97,palette.body);
  slab(.105,.105,.97,3.54,palette.stone);
  slab(.64,.115,2.77,2.98,palette.stone);
}

// Ground owns both the square and the stair treads. Only dress the entrance end.
export function approach(batch, tile, f, ground, width, palette) {
  for (const road of tile.roads ?? []) {
    if (road.cls !== ROAD.STEPS || road.layer || road.flags & (RF.TUNNEL | RF.BRIDGE)
      || !(road.width >= 1.8) || !road.z || !road.pts || road.pts.length < 4) continue;
    for (const i of [0, road.pts.length - 2]) {
      const j = i ? i - 2 : 2;
      const x = road.pts[i], y = road.pts[i + 1], z = road.z[i / 2];
      const d = (x - f.x) * f.nx + (y - f.y) * f.ny;
      const dx = road.pts[j] - x, dy = road.pts[j + 1] - y, len = Math.hypot(dx, dy);
      if (!(d > .65 && d < 6 && Math.abs(z - ground) < .75 && len > .6 &&
        Math.abs((x - f.x) * f.tx + (y - f.y) * f.ty) < width / 2 &&
        (dx * f.nx + dy * f.ny) / len > .86)) continue;
      const s = frame(x, y, -dy / len, dx / len);
      for (const sign of [-1, 1]) {
        const u = sign * (road.width / 2 - .14);
        box(batch, s, u - .14, u + .14, z - .32, z + .55, 0, .38, palette.stone);
        box(batch, s, u - .18, u + .18, z + .55, z + .65, -.04, .42, palette.body);
      }
      return;
    }
  }

  // A bordered stone landing, entirely inside a mapped plaza. Reject holes
  // and re-entrant edges through the patch even when all corners are inside.
  const w = Math.min(f.width * .42, width * .85, 1.65);
  if (w < .6) return;
  const corners = (a, b, c) => [[-a,b],[-a,c],[a,c],[a,b]].map(([u,v]) => point(f,u,ground,v));
  const outer = corners(w, .42, 2.64);
  for (const { cls, rings } of tile.areas ?? []) {
    if (cls !== AREA.PLAZA || !rings?.length ||
      !outer.every(([x,,z]) => inPolygon(rings[0], rings.slice(1), x, -z))) continue;
    if (rings.some(ring => {
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const x = ring[i] - f.x, y = ring[i + 1] - f.y;
        const u = x*f.tx + y*f.ty, v = x*f.nx + y*f.ny;
        const a = (ring[j]-f.x)*f.tx + (ring[j+1]-f.y)*f.ty;
        const b = (ring[j]-f.x)*f.nx + (ring[j+1]-f.y)*f.ny;
        if (Math.min(u,a) >= w || Math.max(u,a) <= -w || Math.min(v,b) >= 2.64 || Math.max(v,b) <= .42)
          continue;
        // Intersect the open parameter intervals on the two local axes.
        const du = a - u, dv = b - v;
        const lo = du ? Math.min((-w-u)/du, (w-u)/du) : 0;
        const hi = du ? Math.max((-w-u)/du, (w-u)/du) : 1;
        if (!dv || Math.max(lo, 0, Math.min((.42-v)/dv, (2.64-v)/dv)) <
          Math.min(hi, 1, Math.max((.42-v)/dv, (2.64-v)/dv))) return true;
      }
      return false;
    })) continue;
    const inner = corners(w - .18, .60, 2.46);
    if (tile.terrain) {
      for (const p of [...outer, ...inner]) {
        const z = sampleTerrain(tile.terrain, tile.size ?? 512, p[0], -p[2]);
        if (Math.abs(z - ground) > 1.25) return;
        p[1] = z;
      }
      const centre = point(f, 0, ground, 1.53);
      const mid = sampleTerrain(tile.terrain, tile.size ?? 512, centre[0], -centre[2]);
      if (Math.abs(mid - (inner[0][1] + inner[2][1]) / 2) > .04) return;
    }
    const drop = outer[0][1] - outer[1][1];
    // On sloping squares replace the entrance patch with short stone risers.
    // Ground owns actual highway=steps. Never lay another flight over one.
    if (drop > .22 && drop <= .72 && Math.abs(outer[0][1]-ground) < .14 &&
        Math.abs(outer[0][1]-outer[3][1]) < .06 && Math.abs(outer[1][1]-outer[2][1]) < .06 &&
        !(tile.roads ?? []).some(r => r.cls === ROAD.STEPS && r.pts?.some((x,i) =>
          !(i%2) && Math.hypot(x-f.x,r.pts[i+1]-f.y) < 6))) {
      const n = Math.ceil(drop/.17);
      const start = Math.max(outer[0][1],outer[3][1]) + .085;
      const base = Math.min(outer[1][1],outer[2][1]) - .2;
      for (let i=0; i<n; i++) {
        const h = start-drop*i/n, v = .42+2.22*i/n, end = .42+2.22*(i+1)/n;
        box(batch,f,-w,w,base,h-.05,v,end,palette.stone);
        box(batch,f,-w,w,h-.05,h,v,end+.018,0xdacdb6);
      }
      if (f.width >= 7) yardReturns(batch,tile,f,rings,w,palette);
      return;
    }
    for (const p of [...outer, ...inner]) p[1] += .095;
    batch.face(0xdacdb6, inner);
    if (tile.terrain && f.width >= 7) yardReturns(batch, tile, f, rings, w, palette);
    for (let i = 0; i < 4; i++) {
      const j = (i+1)%4;
      batch.face(0x514b49, [outer[i], outer[j], inner[j], inner[i]]);
    }
    return;
  }
}

// Low flanking returns on the mapped landing only. Landscape already owns the
// perimeter walls. Keep their corridors and all through paths unobstructed.
function yardReturns(batch, tile, f, rings, w, palette) {
  const size = tile.size ?? 512;
  const planned = [];
  for (const sign of [-1, 1]) {
    const u = sign * (w + .52);
    const [x,,z] = point(f, u, 0, 1.53);
    const y = -z;
    if (!inPolygon(rings[0], rings.slice(1), x, y)) return;
    // A conservative clearance disc contains the whole parapet and coping.
    function near(pts, clearance, closed) {
      for (let i = closed ? 0 : 2, j = closed ? pts.length - 2 : 0; i < pts.length; j = i, i += 2) {
        const dx = pts[i] - pts[j], dy = pts[i+1] - pts[j+1];
        const a = x - pts[j], b = y - pts[j+1];
        const t = Math.max(0, Math.min(1, (a*dx + b*dy) / (dx*dx + dy*dy || 1)));
        if (Math.hypot(a-t*dx, b-t*dy) < clearance) return true;
      }
      return false;
    }
    if (rings.some(r => near(r, 1.12, true))) return;
    for (const road of tile.roads ?? []) {
      if (!road.pts || road.layer || road.flags & (RF.TUNNEL | RF.BRIDGE)) continue;
      if (near(road.pts, 1.12 + (road.width || 1) / 2, false)) return;
    }
    for (const b of tile.buildings ?? []) {
      if (b.ring && (near(b.ring, 1.12, true) || inPolygon(b.ring, b.holes ?? [], x, y))) return;
    }
    const heights = [.53, 1.53, 2.53].map(v => {
      const [e,,s] = point(f, u, 0, v);
      return sampleTerrain(tile.terrain, size, e, -s);
    });
    if (Math.max(...heights) - Math.min(...heights) > .42) return;
    planned.push({ u, base: Math.min(...heights) - .22, top: heights[1] + .82 });
  }
  for (const {u, base, top} of planned) {
    batch.withStone(palette.masonry, () =>
      box(batch, f, u-.19, u+.19, base, top, .53, 2.53, palette.body));
    box(batch, f, u-.24, u+.24, top, top+.15, .48, 2.58, palette.stone);
  }
}
