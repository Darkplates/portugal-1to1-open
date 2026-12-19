import { serpaWall } from './w345-halls.js';
import { evoramonteFaces } from './w345-coast.js';
import { alcaidaria, louleTower } from './w345-arches.js';
import { governorsPalace } from './w345-keeps.js';
import { noudarKeep } from './w345-watch.js';
import { block, churchFaces, course, panel, tapia } from './w345-monuments.js';
import { shellFaces } from './w345-faces.js';
import { earthwork } from './w345-earth.js';
import { gateWall } from './w345-gates.js';
import { aracoeli, light, mouraTowers } from './w345-towers.js';
import { archBay, merlonWall, outline, roundTower } from './structures.js';
import { axes, baseOf, box, closestSegment, crown, drapedSolid, pointFrame, position, roof, shell, squareTower, wall } from './wave4-geometry.js';
import { traceRingFootings } from './wall-foundations.js';
import { Masonry } from './w240-masonry.js';

function range(parts, prefix) {
  return Object.entries(parts).filter(([name]) => name.startsWith(prefix)).map(([, part]) => part);
}

function equalStations(path, count) {
  const distances = [0];
  for (let i = 1; i < path.length; i++) {
    distances.push(distances.at(-1) + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }
  const step = distances.at(-1) / count;
  const stations = [path[0]];
  let segment = 1;
  for (let i = 1; i < count; i++) {
    const station = i * step;
    while (distances[segment] < station) segment++;
    const t = (station - distances[segment - 1]) / (distances[segment] - distances[segment - 1]);
    stations.push(path[segment - 1].map((value, j) => value + t * (path[segment][j] - value)));
  }
  stations.push(path.at(-1));
  return stations;
}

export function evoramonte(g, p, tier = 0) {
  for (const section of [p.townWall, p.eastWall, p.southWall]) wall(g, 'sandstone', section, 4.2, 1.65);
  const y = p.main.center[2], top = y + 26;
  if (tier<2) evoramonteFaces(g,p.main,top-.7,tier);
  else shell(g, 'granite', p.main, top - 0.7);
  crown(g, 'granite', p.main, top - 0.7, false);
  const trace = p.main.rings[0];
  for (const floor of [7.6, 14.6, 22.1]) {
    g.chain('sandstone', [...trace, trace[0]].map(([x, z]) => [x * 1.007, y + floor, z * 1.007]),
      0.23, 0.23, true);
  }
  for (const x of [-8.7, 8.7]) for (const z of [-8.5, 8.5]) {
    g.cylinder('granite', x, y, z, 4.45, 24.9, g.detail >= 2 ? 24 : 12, 0.88);
    g.cylinder('sandstone', x, y + 24.65, z, 4.02, 0.48, g.detail >= 2 ? 24 : 12);
  }
}

export function arraiolos(g, p, tier = 0) {
  wall(g, 'granite', p.perimeter, 5.25, 1.8, true);
  wall(g, 'granite', p.palace, 5.5, 1.6, true);
  squareTower(g, p.keep, 'granite', 'sandstone', 12.5);
  squareTower(g, p.clock, 'granite', 'sandstone', 9.2, false);
  const churchTop = p.church.center[2] + 8.5;
  if (tier<2) churchFaces(g,p.church,churchTop,'salvador',tier===0);
  else shell(g, 'white', p.church, churchTop);
  roof(g, 'tile', p.church, churchTop, 2.5);
}

export function moura(g, p, tier = 0) {
  wall(g, 'sandstone', p.rampart, 4.3, 1.7);
  wall(g, 'sandstone', p.perimeter, 4.7, 1.85);
  if (tier < 2) mouraTowers(g, p, tier);
  else {
    squareTower(g, p.keep, 'ochre', 'sandstone', 12.8, false);
    squareTower(g, p.clock, 'sandstone', 'sandstone', 13.2);
  }
  squareTower(g, p.saluquia, 'ochre', 'sandstone', 11.6, false);
  const [x, z, y] = p.clock.center;
  g.cylinder('tile', x, y + 13.95, z, 1.75, 2.1, 8, 0.12);
  g.cylinder('sandstone', x, y + 12.5, z, 1.4, 1.55, 8);
  for (const [i, ruin] of range(p, 'ruin').entries()) {
    merlonWall(g, 'sandstone', ruin.rings[0], { height: 2.9 + i * 0.95,
      thickness: 0.96, relief: 1, closed: true, crenels: false });
  }
}

export function serpa(g, p, tier) {
  const facade = tier<2 ? serpaWall(g,p.perimeter,tier) : null;
  drapedSolid(g, 'sandstone', p.perimeter, y => y + 6.7, y => y - 0.45, facade?.replace);
  facade?.finish();
  for (const gate of [p.beja, p.moura]) {
    const segment = closestSegment(p.perimeter.rings[0], gate.center, true);
    const { x, y, z, yaw } = pointFrame(gate.center, segment.yaw);
    archBay(g, 'granite', { foundation: true, x, z, base: y - 0.12, width: 7.8, depth: 2.4,
      span: 3.2, spring: 2.65, rise: 1.4, top: 6.6, yaw });
    for (const side of [-1, 1]) {
      const [tx, ty, tz] = position(pointFrame(gate.center, yaw), side * 4.1, 0);
      roundTower(g, 'sandstone', 'granite', tx, ty, tz, 2.05, 8.25);
    }
  }
  const [startX, startZ, startY] = p.well.center;
  const westFace = p.perimeter.rings[0];
  // Follow the west curtain between the well and the corner that meets Ficalho.
  const route = [p.well.center, ...[134, 140, 144, 145, 147].map(i => westFace[i])];
  const stations = equalStations(route, 19);
  for (let i = 0; i < 19; i++) {
    const [x0, z0, y0] = stations[i], [x1, z1, y1] = stations[i + 1];
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, base = (y0 + y1) / 2 + 6.55;
    const yaw = -Math.atan2(z1 - z0, x1 - x0), bay = Math.hypot(x1 - x0, z1 - z0);
    archBay(g, 'sandstone', { x, z, base, width: bay + 0.15, depth: 1.28,
      span: bay * 0.76, spring: 1.33, rise: 1.48, top: 3.52, yaw });
    g.box('granite', x, base + 3.47, z, bay + 0.18, 0.23, 1.54, yaw);
  }
  g.cylinder('granite', startX, startY, startZ, 1.65, 1.3, 14);
}

export function santiago(g, p, tier = 0) {
  const gate = tier < 2 && gateWall(g, 'santiago', tier);
  wall(g, 'granite', p.perimeter, 6.9, 1.8, true, gate.replace);
  if (gate) gate.finish();
  wall(g, 'sandstone', p.barbican, 2.6, 1.4, true);
  wall(g, 'sandstone', p.northBarbican, 2.3, 1.3);
  for (const [i, tower] of range(p, 'tower').entries()) {
    squareTower(g, tower, 'granite', 'sandstone', i === 0 ? 11.6 : (i < 5 ? 8.7 : 6.3));
  }
}

export function alcacer(g, p, tier = 0) {
  for (const section of [p.north, p.west, p.south, p.east, p.upper]) wall(g, 'ochre', section, 5.4, 1.75);
  for (const keep of [p.keep0, p.keep1, p.clock]) squareTower(g, keep, 'ochre', 'white', 9.5, false);
  const top = p.convent.center[2] + 11.1;
  if (tier === 2) shell(g, 'white', p.convent, top);
  else aracoeli(g, p.convent, top, tier);
  roof(g, 'tile', p.convent, top, 3.4);
}

export function juromenha(g, p, tier = 0) {
  wall(g, 'schist', p.bastions, 6.2, 3.4);
  wall(g, 'ochre', p.medieval, 6.8, 1.65);
  wall(g, 'schist', p.outer, 3.2, 1.9);
  wall(g, 'sandstone', p.hornwork, 4.2, 2.6);
  wall(g, 'schist', p.redoubt, 2.9, 1.65);
  const point = p.medieval.rings[0].reduce((a, b) => a[2] > b[2] ? a : b);
  const [x, z, y] = point;
  if (tier<2) block(g,pointFrame(point,p.medieval.yaw*Math.PI/180),0,y,0,5.9,9.8,5.4,'ochre',f => tapia(f,tier===0));
  else g.box('ochre', x, y, z, 5.9, 9.8, 5.4, p.medieval.yaw * Math.PI / 180);
  g.box('schist', x, y + 9.6, z, 6.1, 0.3, 5.55, p.medieval.yaw * Math.PI / 180);
}

function miraFortWalls(g,part,tier) {
  shellFaces(g,part,baseOf(part),5.8,'white',(f,i,court) => {
    if (f.w<4) return;
    course(f,5.17,'sandstone',.24);
    const n = !court && i===4 ? 3 : Math.max(1,Math.floor(f.w/4.35));
    for (let j=0; j<n; j++) {
      const x = (j+.5)*f.w/n, door = !court && i===4 && j===1;
      if (door) {
        light(f,x,1.48,1.74,2.29,!tier,'sandstone','dark',true);
        for (const a of [-1,1]) panel(f,'sandstone',x+1.34*a-.14,1.19,.28,3.32);
        panel(f,'sandstone',x-1.67,4.63,3.34,.29);
      } else {
        light(f,x,2.52,.76,1.45,!tier,'sandstone','dark');
        if (!tier) panel(f,'sandstone',x-.68,2.02,1.36,.21);
      }
    }
  });
}

export function milfontes(g, p, tier = 0) {
  drapedSolid(g, 'granite', p.outer, y => Math.max(1.05, y + 0.55), y => y - 0.35);
  if (tier<2) miraFortWalls(g,p.main,tier);
  else shell(g, 'white', p.main, 5.8);
  crown(g, 'sandstone', p.main, 5.74);
  for (const [x, z, y] of [p.main.rings[0][0], p.main.rings[0][5], p.main.rings[0][10]]) {
    g.cylinder('white', x, Math.min(4.5, y + 0.3), z, 1.08, 7.35 - Math.min(4.5, y + 0.3), 12, 0.86);
    g.cylinder('sandstone', x, 7.25, z, 1.16, 1.05, g.rawFoundations ? 12 : 11, 0.15);
  }
}

export function lagosWalls(g, p, tier = 0) {
  for (const line of [p.coast, p.inland, p.south, p.northwest, p.north]) {
    wall(g, 'sandstone', line, 5.7, 2.1, line === p.coast);
  }
  const [a, b] = p.axis.rings[0];
  const road = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const gate = pointFrame(p.gate.center, -road + Math.PI / 2);
  archBay(g, 'sandstone', { foundation: true, x: gate.x, z: gate.z, base: gate.y - 0.18, width: 10.7,
    depth: 3.65, span: 3.1, spring: 2.55, rise: 1.25, top: 7.4, yaw: gate.yaw });
  for (const side of [-1, 1]) {
    const [x, y, z] = position(gate, side * 4.3, 0);
    roundTower(g, 'sandstone', 'lioz', x, y, z, 2.4, 9.15);
  }
  const top = p.palace.center[2] + 8.5;
  if (tier<2) governorsPalace(g, p.palace, top, tier);
  else shell(g, 'sandstone', p.palace, top);
  crown(g, 'lioz', p.palace, top - 0.08);
}

export function cacelaFort(g, p, tier = 0) {
  const gate = tier < 2 && gateWall(g, 'cacela', tier);
  merlonWall(g, 'sandstone', p.main.rings[0], { height: 5.8, thickness: 2.25, closed: true,
    relief: 0.7, crenels: false, replace: gate.replace });
  if (gate) gate.finish();
  const f = axes(p.main);
  box(g, 'white', f, 0, 0, -2.8, 16.4, 4.2, 8.6);
  box(g, 'tile', f, 0, 4.2, -2.8, 17.1, 0.42, 9.1);
  for (const i of [0, 2, 10, 13]) {
    const [x, z, y] = p.main.rings[0][i];
    g.cylinder('white', x, y * 0.7 + 4.35, z, 1.12, 2.35, 10);
    g.cylinder('sandstone', x, y * 0.7 + 6.68, z, 1.25, 0.72, 10, 0.07);
  }
}

export function noudar(g, p, tier = 0) {
  for (const section of [p.perimeter, p.inner, p.lower]) wall(g, 'schist', section, 4.4, 1.7, true);
  if (tier<2) noudarKeep(g, p.keep, tier);
  else squareTower(g, p.keep, 'schist', 'sandstone', 17.05);
  for (const [i, tower] of range(p, 'tower').entries()) {
    squareTower(g, tower, 'schist', 'sandstone', 4.4 + (i % 3) * 0.72, i % 2 === 0);
  }
}

export function viana(g, p, tier = 0) {
  wall(g, 'granite', p.perimeter, 5.6, 1.75, true);
  for (const [i, tower] of range(p, 'tower').entries()) {
    const [x, z, y] = tower.center;
    const r = (tower.width + tower.depth) * 0.24;
    const h = i === 2 ? 9.6 : 8.0;
    roundTower(g, 'granite', 'sandstone', x, y, z, r, h);
    g.cylinder('sandstone', x, y + h - 0.2, z, r * 0.75, 2.25, g.detail >= 2 ? 14 : 8, 0);
  }
  for (const [part, height] of [[p.church, 9.8], [p.chapel, 5.8], [p.mercy, 7.2]]) {
    const top = part.center[2] + height;
    if (tier<2) churchFaces(g,part,top,part===p.church ? 'matriz' : part===p.mercy ? 'mercy' : 'chapel',tier===0);
    else shell(g, 'white', part, top);
    roof(g, 'tile', part, top, 2.25);
  }
}

export function paderne(g, p, tier = 0) {
  if (tier < 2) earthwork(g, p, tier);
  wall(g, 'ochre', p.perimeter, 6.25, 1.65);
  squareTower(g, p.albarrana, 'ochre', 'sandstone', 9.35, false);
  const branch = closestSegment(p.perimeter.rings[0], p.albarrana.center, true);
  const [x, z, y] = p.albarrana.center;
  const [bx, bz, by] = branch.point;
  merlonWall(g, 'ochre', [[x, z, y], [bx, bz, by]], { height: 5.8, thickness: 1.35, relief: 1, crenels: false });
  for (const ruin of [p.eastRuin, p.westRuin]) {
    const path = ruin.rings[0].slice(0, -2);
    merlonWall(g, 'sandstone', path, { height: 1.15, thickness: 0.9, relief: 1, crenels: false });
  }
}

export function loule(g, p, tier = 0) {
  const top = p.main.center[2] + 7.6;
  const floor = baseOf(p.main) + (g.rawFoundations ? 0 : .54);
  traceRingFootings(g, 'alcaidaria plinth', p.main.rings[0], floor);
  if (tier<2) alcaidaria(g,p.main,top,tier,floor);
  else outline(g, 'sandstone', p.main, floor, top - floor);
  crown(g, 'lioz', p.main, top - 0.2);
  const f = axes(p.main);
  for (const [u, v, w, h] of [[-25, 19, 9, 10.8], [-22, -9, 8.2, 13.6], [21, -16, 8.8, 12.2]]) {
    if (tier<2) louleTower(g,f,u,v,w,h,tier);
    else box(g, 'sandstone', f, u, -1.5, v, w, h, w * 0.86);
    box(g, 'lioz', f, u, h - 1.55, v, w + 0.35, 0.58, w * 0.86 + 0.35);
    for (const side of [-1, 1]) for (const offset of [-0.33, 0, 0.33]) {
      box(g, 'sandstone', f, u + w * offset, h - 0.98, v + side * w * 0.42, 1.17, 0.96, 0.5);
    }
  }
}

export function tavira(g, p, tier = 0) {
  const gate = tier < 2 && gateWall(g, 'tavira', tier);
  wall(g, 'sandstone', p.perimeter, 5.5, 1.55, true, gate.replace);
  if (gate) gate.finish();
  wall(g, 'sandstone', p.inner, 2.6, 1.2);
  squareTower(g, p.albarrana, 'sandstone', 'lioz', 8);
  for (const tower of [p.southTower, p.westTower, p.northTower]) squareTower(g, tower, 'sandstone', 'lioz', 5.2);
}
