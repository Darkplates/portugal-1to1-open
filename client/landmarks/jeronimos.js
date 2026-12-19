import { figure } from './geometry.js';
import { arcade, buttress, volume } from './gothic.js';
import { along, dressedArch, facade, openArch, outerWalls, parapet } from './icon-geometry.js';
import { surfaceBatch } from './landmark-surfaces.js';
import { jeronimosBellTower, jeronimosChurch, jeronimosChurchFooting,
  jeronimosMonastery, jeronimosMonasteryFooting } from './w215-plans.js';

const STONE = 'lioz', TRIM = 'marble', TILES = 'tile';
const NAVE_EAVES = 24.9;
const RANGE_EAVES = 14.5;

function stripWall(batch, a, b, lowA, lowB, highA, highB) {
  batch.face([a[0], lowA, a[1]], [a[0], highA, a[1]], [b[0], highB, b[1]], [b[0], lowB, b[1]]);
}

function masonry(g, name, rings, footing, top, detail) {
  volume(g, name, STONE, rings, top - .38, top);
  const walls = surfaceBatch(), foundations = surfaceBatch();
  for (const [i, a] of footing.entries()) {
    const b = footing[(i + 1) % footing.length];
    const ah = a[2] + .16, bh = b[2] + .16;
    if (detail) {
      stripWall(walls, a, b, ah - .56, bh - .56, top, top);
    } else {
      stripWall(walls, a, b, ah, bh, top, top);
      stripWall(foundations, a, b, ah - .56, bh - .56, ah, bh);
    }
  }
  walls.finish(g, name, STONE);
  foundations.finish(g, name, TRIM);
}

// Each ridge ends inside the footprint of its wing. All roof faces share one batch.
function hip(batch, x0, x1, z0, z1, y, rise) {
  const a = [x0, y, z0], b = [x0, y, z1], c = [x1, y, z1], d = [x1, y, z0];
  const width = x1 - x0, depth = z1 - z0;
  let l, r;
  if (width >= depth) {
    const end = Math.min(depth * .42, width * .27);
    l = [x0 + end, y + rise, (z0 + z1) / 2];
    r = [x1 - end, y + rise, (z0 + z1) / 2];
  } else {
    const end = Math.min(width * .42, depth * .27);
    l = [(x0 + x1) / 2, y + rise, z0 + end];
    r = [(x0 + x1) / 2, y + rise, z1 - end];
  }
  if (width >= depth) {
    batch.face(a, b, l); batch.face(b, c, r, l);
    batch.face(c, d, r); batch.face(d, a, l, r);
  } else {
    batch.face(a, b, r, l); batch.face(b, c, r);
    batch.face(c, d, l, r); batch.face(d, a, l);
  }
}

function pinnacle(g, x, y, z, height, radius, detail) {
  g.cylinder(TRIM, x, y, z, radius, height, 4, .04, Math.PI / 4);
  if (detail) return;
  g.box(STONE, x, y, z, radius * 2.1, height * .38, radius * 2.1);
  g.box(TRIM, x, y + height * .32, z, radius * 2.4, .22, radius * 2.4);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (const t of [.46, .68, .84]) {
      g.beam(TRIM, [x + dx * radius * (1 - t), y + height * t, z + dz * radius * (1 - t)],
        [x + dx * radius * (1.3 - t), y + height * (t + .10), z + dz * radius * (1.3 - t)], .15);
    }
  }
}

function window(wall, x, y, width, spring, rise, detail) {
  dressedArch(wall, TRIM, 'dark', { x, y, depth: .12, width, spring, rise, pointed: true,
    trim: .14, segments: detail ? 4 : 8 });
  if (detail) return;
  for (const frac of [-.25, 0, .25]) {
    const u = x + width * frac;
    wall.box(TRIM, u, y + .07, .19, .095, spring + rise * (1 - 2 * Math.abs(frac)) - .1, .14);
  }
  wall.box(TRIM, x, y - .20, .06, width + .45, .22, .45);
}

function bellTower(g, detail) {
  const [x, z, terrace] = jeronimosBellTower;
  const shaftTop = 34.2;
  g.box(STONE, x, terrace - .32, z, 10.1, shaftTop - terrace + .32, 10.1);
  g.box(TRIM, x, shaftTop - .6, z, 10.7, .60, 10.7);
  g.box(STONE, x, 40.1, z, 9.25, 1.55, 9.25);
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const wall = facade(g, x, z, yaw);
    if (detail < 2) {
      for (const y of [11.1, 23.8]) {
        dressedArch(wall, STONE, 'dark', { y, depth: 5.18, width: 2.8,
          spring: 4.2, rise: 1.3, pointed: false, trim: .23, segments: 8 });
        wall.box(TRIM, 0, y - .23, 5.03, 3.42, .24, .60);
        wall.box(TRIM, 0, y + .02, 5.24, .16, 5.22, .16);
      }
      openArch(wall, TRIM, { y: 37.5, depth: 4.45, width: 3.2, rise: 1.55, bay: 9.3,
        top: 2.6, thickness: .85, segments: 8 });
      for (const side of [-1, 1]) {
        wall.box(STONE, side * 3.125, shaftTop, 4.45, 3.05, 3.3, .88);
      }
    } else {
      wall.box(STONE, 0, shaftTop, 4.45, 9.3, 5.9, .88);
    }
  }
  const crown = detail === 2 ? [[4.65, 0], [3.8, 2.6], [1.35, 4.55], [1.35, 6], [.35, 7.7], [0, 7.8]]
    : [[4.65, 0], [4.3, .8], [4.27, 1.65], [3.8, 2.65], [2.83, 3.72], [1.55, 4.52],
      [1.32, 4.68], [1.32, 6.06], [1.57, 6.19], [1.32, 6.58], [.98, 7.09], [.37, 7.6], [0, 7.8]];
  g.lathe(TRIM, x, 41.65, z, crown, detail ? 12 : 24);
  g.group.children.at(-1).name = 'bell tower';
  const crossOutline = [[-.07, 0], [.07, 0], [.07, .83], [.41, .83], [.41, .99], [.07, .99],
    [.07, 1.55], [-.07, 1.55], [-.07, .99], [-.41, .99], [-.41, .83], [-.07, .83]];
  const cross = g.profile(TRIM, crossOutline.map(([u, y]) => [u, 49.45 + y]), z, .13, 0, x);
  cross.name = 'bell tower cross';
  if (detail === 2) return;
  for (const dx of [-4.3, 4.3]) for (const dz of [-4.3, 4.3]) {
    pinnacle(g, x + dx, 41.2, z + dz, 2.4, .51, detail);
  }
}

// Twisted stone shafts flank the twin entrances. The crossing circles
// of the armillaries pass through a short stone axle in the tympanum.
function portalCarving(g, wall, detail) {
  for (const sign of [-1,1]) {
    const u=sign*3.47;
    wall.box(STONE,u,2.85,1.66,.47,4.35,.61);
    wall.box(TRIM,u,7.17,1.71,.78,.28,.7);
    if(detail) continue;
    for (let strand=0;strand<3;strand++) {
      const points=Array.from({length:37},(_,i)=>{
        const t=i/36, a=Math.PI*(6*t+2*strand/3);
        return wall.point(u+.22*Math.cos(a),2.88+4.31*t,1.91+.22*Math.sin(a));
      });
      g.chain(TRIM,points,.16,.16);
    }
    const cx=sign*1.94, cy=11.67;
    wall.box(STONE,cx,cy-.11,1.79,1.74,.22,.71);
    for (const tilt of [0,1.16,-1.16]) {
      const ring=Array.from({length:25},(_,i)=>{
        const a=i*Math.PI/12;
        return wall.point(cx+.79*Math.cos(a),cy+.79*Math.sin(a)*Math.cos(tilt),2+.55*Math.sin(a)*Math.sin(tilt));
      });
      g.chain(TRIM,ring,.13);
    }
    wall.beam(TRIM,[cx-.4,cy-.94,2],[cx+.4,cy+.94,2],.14);
    for(let i=0;i<6;i++) {
      const h=7.45+3.05*i, x=sign*(4.17-Math.max(0,h-13)*.28);
      wall.box(STONE,x,h+1.62,1.84,1.48,.21,.65);
      for (const dx of [-.51,.51])
        wall.beam(TRIM,[x+dx,h+1.68,2.1],[x,h+2.36,2.1],.18);
    }
  }
}

function southPortal(g, detail) {
  const x = 76.4, z = 18.06, y = 2.85;
  const wall = facade(g, x, z);
  const stone = [[-6, 0], [6, 0], [6, 15.8], [4.6, 20.5], [2.8, 24.7], [1.3, 25.8],
    [0, 27.1], [-1.3, 25.8], [-2.8, 24.7], [-4.6, 20.5], [-6, 15.8]];
  const crown = g.profile(TRIM, stone.map(([u, h]) => [u, h + y]), z + .66, 1.65, 0, x);
  crown.name = 'portal crown';
  g.lathe(TRIM, x, y + 26.6, z + 1.4, [[.82, 0], [.65, 1], [.42, 2.7], [0, 5.4]], detail ? 6 : 12);
  g.group.children.at(-1).name = 'portal crown';
  if (detail === 2) {
    for (const s of [-1,1]) wall.box('dark',s*1.56,y,1.53,2.8,5.1,.24);
    wall.box('dark',0,y+10.9,1.53,2.88,8.35,.24);
    return;
  }
  portalCarving(g,wall,detail);
  for (const side of [-1, 1]) {
    dressedArch(wall, STONE, 'dark', { x: side * 1.56, y, depth: 1.61, width: 2.8,
      spring: 4.2, rise: 1.3, pointed: false, trim: .23, segments: 8 });
    wall.box(TRIM, side * 4.91, y, 1.29, .75, 15.2, .95);
    pinnacle(g, x + side * 4.91, y + 15.1, z + 1.6, 6.15, .55, detail);
    const tiers = detail ? [7, 12, 17] : [4.6, 7.65, 10.7, 13.75, 16.8, 20];
    for (const [i, h] of tiers.entries()) {
      const u = side * (4.17 - Math.max(0, h - 13) * .28);
      dressedArch(wall, STONE, 'dark', { x: u, y: y + h, depth: 1.58, width: 1.12,
        spring: 1.35, rise: .48, pointed: true, trim: .13, segments: 6 });
      wall.box(STONE, u, y + h - .18, 1.69, 1.35, .22, .5);
      if (!detail) figure(g, TRIM, ...wall.point(u, y + h, 1.91), 1.44, side * (i % 2));
      pinnacle(g, x + u, y + h + 1.88, z + 1.76, .86, .26, detail);
    }
  }
  dressedArch(wall, STONE, null, { y, depth: 1.68, width: 7.05,
    spring: 4.25, rise: 3.52, trim: .36, segments: 12 });
  wall.box(STONE, 0, y, 1.84, .33, 5.47, .45);
  window(facade(g, x, z + 1.62), 0, y + 10.9, 2.88, 6.6, 2.25, detail);
  if (!detail) {
    figure(g, TRIM, x, y + 2.5, z + 2.06, 1.75);
    for (const side of [-1, 1]) figure(g, TRIM, x + side * 1.53, y + 5.73, z + 1.88, 1.58);
    figure(g, TRIM, x, y + 24.7, z + 1.99, 1.72);
  }
}

function church(g, detail) {
  // The mapped cross plan includes the projecting south transept chapel.
  const [chancel, nave] = [true, false].map(east => clipX(jeronimosChurch, 119.85, east));
  const [chancelFooting, naveFooting] = [true, false].map(east => clipX(jeronimosChurchFooting, 119.85, east));
  masonry(g, 'church', [nave], naveFooting, NAVE_EAVES, detail);
  masonry(g, 'church', [chancel], chancelFooting, 17.4, detail);
  const roof = surfaceBatch();
  // Terracotta over the nave vault, with stone terraces over the shoulders.
  hip(roof, 46, 118.85, -8.0, 17.15, NAVE_EAVES, 2.5);
  hip(roof, 120.0, 139.35, -4.5, 11.6, 17.4, 2.35);
  roof.finish(g, 'church', TILES);
  if (detail < 2) {
    for (const wall of outerWalls(g, nave)) {
      wall.box(TRIM, 0, NAVE_EAVES - .25, 0, wall.width + .32, .88, .53);
      if (detail || wall.width < 5) continue;
      const count = Math.round(wall.width / 2.5);
      for (let i = 0; i < count; i++) {
        wall.box(TRIM, (i + .5) * wall.width / count - wall.width / 2, NAVE_EAVES + .62,
          0, .28, .53, .36);
      }
    }
    for (const [x, z, lateral] of [[55.49, 18.4, 0], [67.0, 18.0, 0], [85.4, 17.76, 0],
      [95.3, 18.3, 0], [100.43, 30.75, -1], [114.7, 30.73, 1], [119.9, 19.8, 1]]) {
      const foot = 2.3;
      buttress(g, x, z, foot, 25.5, lateral * Math.PI / 4, STONE);
      pinnacle(g, x, 25.5, z, 3.6, .69, detail);
    }
    for (const [x, z, w, yaw] of [[60.8, 18.06, 2.75, .014], [88.1, 17.74, 3, .014],
      [107.6, 31.79, 3.5, .014], [128.8, 12.11, 2.6, .014], [139.61, 3.55, 2.6, Math.PI / 2]]) {
      const chancelWindow = x > 120;
      window(facade(g, x, z, yaw), 0, chancelWindow ? 7.8 : 10.4, w,
        chancelWindow ? 5.55 : 7.9, chancelWindow ? 2 : 2.9, detail);
    }
  }
  southPortal(g, detail);
  bellTower(g, detail);
}

function clipX(ring, cut, east) {
  const inside = x => east ? x >= cut : x <= cut;
  return ring.flatMap((b, i) => {
    const a = ring[(i + ring.length - 1) % ring.length];
    const result = [];
    if (inside(a[0]) !== inside(b[0])) {
      const t = (cut - a[0]) / (b[0] - a[0]);
      result.push(a.map((value, j) => value + (b[j] - value) * t));
    }
    if (inside(b[0])) result.push(b);
    return result;
  });
}

function cloister(g, garth, external, detail) {
  const low = garth.map(([x, z]) => [73 + (x - 73) * 1.025, -38 + (z + 38) * 1.025]);
  const high = garth.map(([x, z]) => [73 + (x - 73) * 1.074, -38 + (z + 38) * 1.074]);
  volume(g, 'monastery', STONE, [external, high], 13.3, RANGE_EAVES);
  if (detail === 2) return;
  volume(g, 'monastery', TRIM, [external, garth], 6.4, 6.85);
  for (const [tier, ring] of [low, high].entries()) {
    for (const [index, a] of ring.entries()) {
      const b = ring[(index + 1) % ring.length];
      const wall = along(g, a, b);
      const base = tier ? 6.85 : .55, height = tier ? 6.45 : 5.85;
      const bays = wall.width > 18 ? 5 : 1;
      arcade(g, a, b, { base, height, bays, detail, screen: tier === 0, stone: STONE, depth: .86 });
      wall.box(TRIM, 0, base + height - .30, 0, wall.width + .28, .39, .94);
      if (tier) parapet(wall, TRIM, RANGE_EAVES, detail ? 6.8 : 3.4, .44, .29);
      if (!detail) {
        const step = wall.width / bays;
        for (let i = 0; i < bays; i++) {
          const u = (i + .5) * step - wall.width / 2;
          wall.box(TRIM, u, base + .61, .44, step * .70, .29, .27);
          if (!tier) {
            for (const side of [-1, 1]) {
              wall.beam(TRIM, [u + side * step * .22, base + 3.24, .45],
                [u + side * step * .12, base + 3.89, .45], .13);
              wall.beam(TRIM, [u + side * step * .12, base + 3.89, .45],
                [u, base + 3.34, .45], .13);
            }
          }
        }
      }
    }
  }
}

function museumTower(g, detail) {
  const x = -59.92, z = 7.3;
  g.box(STONE, x, RANGE_EAVES - .8, z, 20.6, 7.4, 15.05);
  g.box(TRIM, x, 20.65, z, 21.15, .76, 15.55);
  g.box(STONE, x, 21.4, z, 12.3, 3.82, 11.65);
  g.lathe(TRIM, x, 25.22, z, [[5.54, 0], [5.24, .36], [4.93, 1.47], [3.36, 3.0],
    [1.32, 4.21], [.32, 4.58], [0, 4.64]], detail ? 8 : 16);
  g.group.children.at(-1).name = 'museum tower';
  const front = facade(g, x, 14.99);
  if (detail < 2) {
    for (const u of [-5.7, 0, 5.7]) window(front, u, 15.45, 2.5, 2.3, 1.37, detail);
    g.beam('dark', [x, 23, z + 5.81], [x, 23, z + 5.91], 1.28, 1.28, true);
    g.beam(TRIM, [x, 23, z + 5.94], [x + .42, 23.27, z + 5.94], .076);
    g.beam(TRIM, [x, 23, z + 5.94], [x, 23.50, z + 5.94], .076);
    for (const dx of [-9.7, 9.7]) for (const dz of [-6.9, 6.9]) {
      pinnacle(g, x + dx, 20.9, z + dz, 4.75, .64, detail);
    }
  }
  pinnacle(g, x, 29.82, z, 2.35, .63, detail);
}

function ranges(g, detail) {
  const [outline, garth] = jeronimosMonastery;
  const external = garth.map(([x, z]) => [73 + (x - 73) * 1.31, -38 + (z + 38) * 1.31]);
  masonry(g, 'monastery', [outline, external], jeronimosMonasteryFooting, RANGE_EAVES, detail);
  cloister(g, garth, external, detail);
  const roof = surfaceBatch();
  for (const dimensions of [
    [-154.6, -138.0, -.60, 10.45], [-137.75, -70.62, .20, 10.55],
    [-70.53, -49.30, -14.85, 10.53], [-49.14, 43.8, .26, 10.49],
    [-137.75, -125.6, -83.3, -1.12], [-137.75, 16.78, -94.45, -84.0],
    [-70.36, -49.46, -98.8, -79.45], [33.0, 45.2, -65.7, -6.4],
    [47.5, 110.6, -67, -65.0], [101.4, 115.8, -65.5, -20.6],
  ]) hip(roof, ...dimensions, RANGE_EAVES, 3.55);
  roof.finish(g, 'monastery', TILES);
  museumTower(g, detail);
  // The facade is on a rising plaza. Keep doors above their local thresholds
  // and align the upper floor and continuous cornice across the slope.
  for (const [x0, x1, z, low0, low1] of [
    [-144.9, -70.6, 10.718, -3.72, -3.65], [-70.55, -49.28, 15.00, -3.65, -3.70],
    [-49.23, -12, 10.753, -3.70, -3.99], [-12, 23.65, 10.772, -3.99, .10],
    [23.70, 30.15, 12.02, .10, .37], [30.40, 34.68, 13.00, .37, .49],
    [35, 43.9, 10.781, .49, 1.32],
  ]) {
    const length = x1 - x0;
    const wall = facade(g, (x0 + x1) / 2, z);
    if (detail<2) {
      wall.box(TRIM, 0, RANGE_EAVES - .4, .05, length, .40, .55);
      wall.box(TRIM, 0, 6.37, .04, length, .22, .34);
    }
    const bays = Math.max(1, Math.round(length / 6.15));
    for (let i = 0; i < bays; i++) {
      const t = (i + .5) / bays, u = (t - .5) * length;
      const portalBay = (i === 0 && x0 === -70.55) || (i === bays - 1 && x1 === 43.9);
      const floor = low0 + (low1 - low0) * t;
      if (detail===2) {
        for(const y of [floor+(portalBay ? .25 : 1.12),7.1]) wall.box('dark',u,y,.06,2.18,3.02,.16);
        continue;
      }
      if (!detail) for(const y of [floor+(portalBay ? .25 : 1.12),7.1]) {
        wall.box(STONE,u,y-.33,.17,2.97,.24,.63);
        for(const s of [-1,1]) {
          wall.box(STONE,u+s*1.31,y-.1,.15,.28,2.52,.62);
          wall.box(TRIM,u+s*1.31,y+2.33,.23,.47,.23,.72);
          wall.beam(TRIM,[u+s*1.32,y+2.52,.27],[u,y+3.98,.27],.24,.44);
        }
      }
      window(wall, u, floor + (portalBay ? .25 : 1.12), 2.18, 2.35, 1.16, detail);
      window(wall, u, 7.1, 2.18, 2.35, 1.16, detail);
      if (!detail) wall.box(TRIM, u - length / (2 * bays), floor + .20, .02, .38, 13.85 - floor, .48);
    }
  }
}

export function jeronimos(g, detail = 0) {
  g.weathering = { lioz:.25, marble:.17 };
  ranges(g, detail);
  church(g, detail);
}
