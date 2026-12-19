import { windRose } from './w345-r21.js';
import { castroTower } from './w345-courts.js';
import { bandeiraFaces, sagresGate, sagresMuseum, sentry } from './w345-coast.js';
import { archaeology, misericordia, schistBody } from './w345-arches.js';
import { museumFaces, towerBody } from './w345-keeps.js';
import { barracks, keepBody, postern, slit, videGate } from './w345-watch.js';
import { block, course, governor as residence, panel, redoubt } from './w345-monuments.js';
import { battlements, finial, hipRoof, portal, series } from '../geometry.js';
import { archBay, at, frame, merlonWall, outline, roundTower, squareKeep } from './structures.js';
import { Masonry } from './w240-masonry.js';

function ring(x, z, width, depth) {
  return [[x - width / 2, z - depth / 2, 0], [x + width / 2, z - depth / 2, 0],
    [x + width / 2, z + depth / 2, 0], [x - width / 2, z + depth / 2, 0]];
}

function curtain(g, material, part, options) {
  merlonWall(g, material, part.rings[0], options);
}

export function monsaraz(g, parts, tier = 0) {
  const { castle, villageGate, mercy } = parts;
  for (const name of ['south', 'bastion', 'east', 'west', 'north', 'villageWall']) {
    curtain(g, 'schist', parts[name], { height: 5.2, thickness: 2, relief: 0.62, crenels: false });
  }
  const keepPlan = castle.rings[0].filter(([x]) => x < -55);
  merlonWall(g, 'schist', keepPlan, { height: 7.7, thickness: 2.45, relief: 0.5 });
  const b = frame({ rings: [keepPlan] });
  for (const [x, z, width, h] of [[b.x0 + 10, b.z + 4, 9.5, 15], [b.x1 - 4, b.z - 13, 7, 11],
    [b.x - 7, b.z1 - 7, 6.4, 11], [b.x - 1, b.z0 + 4, 6.4, 11]]) {
    squareKeep(g, 'schist', 'sandstone', 'dark', x, -0.5, z, width, width, h, { machicolations: false, body: schistBody(tier,'monsaraz') });
  }
  const bullringZ = b.z - 3;
  for (let i = 0; i < 4; i++) {
    const r = 16.8 - i * 0.89;
    g.lathe('sandstone', b.x + 3, 0, bullringZ,
      [[r, i * 0.55], [r, (i + 1) * 0.55], [r - 0.89, (i + 1) * 0.55]], 32);
  }
  const gate = at(villageGate);
  archBay(g, 'schist', { foundation: true, x: gate.x, z: gate.z, base: gate.y * 0.62, width: 10.5, depth: 4.7,
    span: 3.2, spring: 2.8, rise: 1.6, top: 7.05 });
  for (const side of [-1, 1]) g.cylinder('schist', gate.x + side * 5, gate.y * 0.62, gate.z, 3.1, 8.3, 10);
  const church = frame(mercy);
  if (tier<2) misericordia(g,mercy,tier);
  else outline(g, 'white', mercy, -0.3, 6.8);
  hipRoof(g, 'sandstone', church.x, 6.5, church.z, church.w - 0.5, church.d - 0.8, 2.25);
}

function marvaoAshlar(f, low, top, trim, fine) {
  const n = Math.round((top - low) / (fine ? 1.14 : 3.1));
  for (let j = 0; j < n; j++) {
    const w = j % 2 ? .46 : .76, h = (top - low) / n;
    for (const x of [.09, f.w - w - .09]) panel(f, trim, x, low + j * h, w, h - .047, .05);
  }
}

// Ember S1 R70: the near tier keeps every earlier tower opening and
// ashlar strip, and adds a sandstone string course across the slit
// stage and a row of five sandstone corbel blocks below the upper
// schist band on each face. All panels cut inward inside the keep box.
function marvaoKeep(tier) {
  if (tier !== 0) return towerBody('marvao', tier);
  return (g, stone, x, y, z, w, h, d) => {
    block(g, { x, z, yaw: 0 }, 0, y, 0, w, h, d, stone, (f, i) => {
      const u = f.w / 2;
      if (i === 3) postern(f, u, 8.36, true, true);
      else slit(f, u, 8.65, 1.95, true);
      for (const side of [-1, 1]) slit(f, u + side * 2.09, 14.18, 1.65, true);
      marvaoAshlar(f, 5.3, 17.33, 'sandstone', true);
      course(f, 17.67, 'schist', .31);
      for (let j = 1; j <= 6; j++) panel(f, 'schist', j * f.w / 7 - .14, 18.32, .28, .32, .21);
      panel(f, 'sandstone', .98, 12.35, f.w - 1.96, .26, .16);
      const span = f.w - 2.2;
      for (let j = 0; j < 3; j++)
        panel(f, 'sandstone', 1.1 + (j + .5) * span / 3 - .24, 17.38, .48, .24, .22);
    });
  };
}

export function marvao(g, parts, tier = 0) {
  for (const [part, height] of [['enclosure', 7.2], ['outer', 5.9], ['top', 8.0], ['gate', 7.0]]) {
    curtain(g, 'granite', parts[part], {
      height, thickness: 1.55, relief: 0.9, closed: parts[part].osm[0] === 'a', topLimit: 12,
    });
  }
  const cistern = frame(parts.cistern);
  g.box('granite', cistern.x, -1.2, cistern.z, cistern.w * 0.77, 3.2, cistern.d * 0.82);
  const keep = at(parts.keep);
  squareKeep(g, 'granite', 'sandstone', 'dark', keep.x, 0.7, keep.z, 10.9, 10.3, 20.3, { machicolations: false, body: marvaoKeep(tier) });
  // Narrow quartzite spurs provide a broken rock backing behind the higher enclosure.
  for (let i = 0; i < 11; i++) {
    const x = 56 + i * 7.4, z = 27 + Math.sin(i * 0.77) * 6.4;
    const low = -30 * Math.exp(-((i - 6) ** 2) / 22);
    g.cylinder('schist', x, low, z, 5 + 2.1 * Math.cos(i * 2.3), -low + 1.8, 5, 0.61, i * 0.73);
  }
}

export function casteloDeVide(g, parts, tier = 0) {
  for (const name of ['north', 'east', 'south', 'west']) {
    curtain(g, 'granite', parts[name], { height: 6.3, thickness: 1.7, relief: 0.52 });
  }
  const keep = frame(parts.keep);
  squareKeep(g, 'granite', 'sandstone', 'dark', keep.x, -1.1, keep.z, keep.w, keep.d, 14.25, { body: keepBody('vide', tier) });
  const gate = frame(parts.gate);
  if (tier<2) videGate(g, gate, tier);
  else g.cylinder('granite', gate.x, 0, gate.z, gate.w / 2, 8.3, 10);
}

// Offset corner salients sit outside each of the four curtain walls.
function bastionLoop(x, z, width, depth) {
  const points = [];
  for (const [sx, sz, flip] of [[1, -1, false], [1, 1, true], [-1, 1, false], [-1, -1, true]]) {
    const corner = [[0.59, 0.26], [0.83, 0.22], [1, 1], [0.22, 0.83], [0.26, 0.59]];
    for (const [dx, dz] of flip ? corner : corner.reverse()) {
      points.push([x + sx * dx * width / 2, z + sz * dz * depth / 2, 0]);
    }
  }
  return points;
}

function bastions(g, x, z, width, depth, base, height, thickness) {
  merlonWall(g, 'sandstone', bastionLoop(x, z, width, depth), {
    height, thickness, closed: true, base, crenels: false,
  });
}

export function forteDaGraca(g, { outer, governor }, tier = 0) {
  curtain(g, 'sandstone', outer, { height: 5.3, thickness: 2.2, closed: true, relief: 0.95, crenels: false });
  const b = frame(outer), house = frame(governor);
  bastions(g, house.x, house.z, 153, 151, -7, 12.5, 5.1);
  bastions(g, house.x, house.z, 186, 197, -13.1, 8.0, 3.35);
  const gateZ = b.z0 + 8.5;
  archBay(g, 'sandstone', { foundation: true, footingDepth: [5.65, 4.9], x: b.x, z: gateZ, base: -8.5, width: 16, depth: 5.2,
    span: 3.8, spring: 4.45, rise: 1.9, top: 8.1 });
  g.cylinder('sandstone', house.x, -2.0, house.z, 17.8, 8.3, 8, 0.82, Math.PI / 8);
  if (tier<2) residence(g, house, tier===0);
  else g.cylinder('white', house.x, 6.3, house.z, 9.9, 9.5, 8, 1, Math.PI / 8);
  g.cylinder('sandstone', house.x, 15.8, house.z, 10.15, 0.56, 8, 1, Math.PI / 8);
  g.lathe('tile', house.x, 16.36, house.z, [[10.14, 0], [7, 1.95], [3.0, 3.65], [0, 4.2]], 8);
  for (const side of [-1, 1]) {
    const x = house.x + side * 34;
    g.box('white', x, -1, house.z + 1, 33, 3.62, 7.8);
    hipRoof(g, 'tile', x, 2.62, house.z + 1, 33.65, 8.4, 2.6);
  }
}

export function santaLuzia(g, { outer, earthwork }, tier = 0) {
  const b = frame(outer);
  curtain(g, 'sandstone', outer, { height: 6, thickness: 2.6, relief: 0.63, closed: true, crenels: false });
  curtain(g, 'sandstone', earthwork, { height: 4.5, thickness: 2.1, relief: 0.75, crenels: false });
  bastions(g, b.x - 4, b.z - 7, 113, 108, -3.1, 9.3, 4.1);
  if (tier<2) block(g, {...b,yaw:0}, -4,0,-7,30,8.8,22.1,'sandstone',(f,i) => redoubt(f,i,tier===0));
  else g.box('sandstone', b.x - 4, 0, b.z - 7, 30, 8.8, 22.1);
  battlements(g, 'sandstone', b.x - 4, 8.8, b.z - 7, 30, 22.1, 2.8);
  hipRoof(g, 'tile', b.x - 4, 8.8, b.z - 7, 24.7, 17.6, 3.2);
}

export function estremozKeep(g, { main }, tier = 0) {
  const b = frame(main);
  squareKeep(g, 'marble', 'lioz', 'dark', b.x, -0.1, b.z, b.w, b.d, 27.1, { body: towerBody('estremoz', tier) });
  for (const v of [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1]]) {
    g.cylinder('marble', v[0], 24.85, v[1], 0.7, 1.5, 8);
  }
}

export function bejaKeep(g, { main }, tier = 0) {
  const b = frame(main);
  squareKeep(g, 'lioz', 'marble', 'dark', b.x, 0, b.z, b.w, b.d, 40, { turrets: true, body: towerBody('beja', tier) });
  g.box('lioz', b.x - 1.2, 7.47, b.z1 + 0.55, 3.15, 0.63, 1.9);
}

export function mertolaCastle(g, { main }, tier = 0) {
  const b = frame(main);
  curtain(g, 'schist', main, { height: 7.8, thickness: 2.2, closed: true, relief: 0.56 });
  squareKeep(g, 'schist', 'sandstone', 'dark', b.x - 19, -0.3, b.z - 10.9, 12.5, 11.6, 29.5, { pyramids: true, body: keepBody('mertola', tier) });
  roundTower(g, 'schist', 'sandstone', b.x + 25, -0.9, b.z + 14.9, 4.4, 10.35);
  archBay(g, 'sandstone', { foundation: true, footingDepth: [2.65, 0], x: b.x + 18.5, z: b.z + 13.5, width: 9.6, depth: 2.0,
    span: 3.1, spring: 2.4, rise: 1.4, top: 5.3, pointed: true });
  for (const i of series(11, 0, 1)) g.box('schist', b.x - 10.5 + i * 0.4, i * 0.45, b.z - 4.5, 1.75, 0.45, 1.1);
}

export function sinesCastle(g, { outer, north, east, south, keep, museum }, tier = 0) {
  const k = frame(keep), b = frame(museum);
  curtain(g, 'granite', outer, { height: 3.8, thickness: 1.45, closed: true, relief: 0.31, crenels: false });
  for (const part of [north, east, south]) curtain(g, 'granite', part, { height: 6.2, thickness: 2.2, relief: 0.41 });
  squareKeep(g, 'granite', 'sandstone', 'dark', k.x, 0.65, k.z, k.w, k.d, 13.15, { machicolations: false, body: towerBody('sines', tier) });
  if (tier<2) museumFaces(g, museum, tier);
  else outline(g, 'sandstone', museum, 0.6, 8.2);
  hipRoof(g, 'granite', b.x, 8.8, b.z, b.w * 0.8, b.d * 0.72, 2.8);
}

export function bandeira(g, { main }, tier = 0) {
  const b = frame(main);
  const ring = [[b.x0-.55,b.z0-.55], [b.x1+.55,b.z0-.55], [b.x1+.55,b.z1+.55], [b.x0-.55,b.z1+.55]];
  const grade = g.rawFoundations ? [-.45,-.45,-.45,-.45] : [-1.60,-1.07,-.78,.35];
  const toe = ring.map(([x,z],i) => [x,grade[i],z]);
  for (const [i,a] of toe.entries()) g.traceFoundation?.({
    role: 'coastal plinth', a, b: toe[(i+1)%toe.length],
  });
  if (tier<2) bandeiraFaces(g,main,tier);
  else outline(g, 'sandstone', main, -0.3, 5.95);
  if (g.rawFoundations) g.box('granite', b.x, -.45, b.z, b.w + 1.1, .9, b.d + 1.1);
  else {
    const points = [...toe, ...ring.map(([x,z]) => [x,.45,z])];
    const plinth = new Masonry(g);
    for (const face of [[0,1,2,3], [7,6,5,4], [0,4,5,1], [1,5,6,2], [2,6,7,3], [3,7,4,0]]) {
      plinth.quad('granite', ...face.map(i => points[i]));
    }
    plinth.finish('Terrain-seated wall');
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = b.x + sx * (b.w / 2 - 1.15), z = b.z + sz * (b.d / 2 - 1.55);
    if (tier<2) sentry(g,x,z,tier);
    else g.cylinder('sandstone', x, 4.65, z, 1.42, 3.02, 12);
    g.lathe('granite', x, 7.67, z, [[1.63, 0], [1.32, 0.74], [0.83, 1.54], [0, 1.83]], 12);
  }
  const gate = b.z1 - 0.18;
  g.box('dark', b.x, 0.2, gate + 4.1, 3.4, 0.38, 8.55);
  for (const side of [-1, 1]) {
    g.beam('granite', [b.x + side * 1.45, 0.6, gate], [b.x + side * 1.45, 0.6, gate + 8.3], 0.15);
  }
}

export function sagres(g, { walls, rose, museum }, tier = 0) {
  const b = frame(walls), m = frame(museum);
  curtain(g, 'sandstone', walls, { height: 6.9, thickness: 2.9, relief: 0.052, closed: true, crenels: false });
  const gateZ = b.z0 + 5.7;
  if (tier<2) sagresGate(g,b.x,gateZ,tier);
  else archBay(g, 'sandstone', { foundation: true, x: b.x, z: gateZ, width: 19, depth: 8.2,
    span: 4.05, spring: 4.0, rise: 2.1, top: 9.7 });
  g.box('white', b.x, 9.7, gateZ, 12.5, 2.5, 6.2);
  finial(g, 'sandstone', b.x, 12.2, gateZ, 1.8, 0.71);
  if (tier<2) sagresMuseum(g,museum,tier);
  else outline(g, 'white', museum, -0.5, 5.05, false);
  hipRoof(g, 'tile', m.x, 4.55, m.z, m.w * 0.83, m.d * 0.74, 2.35);
  const center = at(rose), r = 21.5, y = center.y + 0.05;
  g.cylinder('sandstone', center.x, y - 0.13, center.z, r, 0.14, 48);
  g.lathe('granite', center.x, y, center.z, [[r - 0.65, 0.01], [r, 0.01], [r, 0.11]], 48);
  windRose(g,center,y);
}

export function castroMarim(g, { core, outer }, tier) {
  const b = frame(core);
  curtain(g, 'sandstone', outer, { height: 5.5, thickness: 1.7, relief: 0.37 });
  merlonWall(g, 'sandstone', ring(b.x, b.z, b.w - 4.5, b.d - 5), { height: 8.15, thickness: 2.9, closed: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    roundTower(g, 'sandstone', 'lioz', b.x + sx * (b.w / 2 - 3.2), 0,
      b.z + sz * (b.d / 2 - 3.1), 3.65, 10.05, false, tier<2 ? castroTower(sx,sz,tier) : undefined);
  }
  portal(g, 'lioz', 'dark', b.x, 0, b.z + (b.d - 5) / 2 + 1.55, 2.9, 3.0, 1.4, true);
}

export function alcoutim(g, { main }, tier = 0) {
  const b = frame(main);
  curtain(g, 'schist', main, { height: 5.7, thickness: 1.9, closed: true, relief: 0.4 });
  squareKeep(g, 'schist', 'sandstone', 'dark', b.x - 21, -0.1, b.z - 13, 9.5, 8.6, 9.2, { machicolations: false, body: schistBody(tier,'alcoutim') });
  archBay(g, 'sandstone', { foundation: true, x: b.x + 9.5, z: b.z1 - 4.3, width: 8.3, depth: 3.2,
    span: 2.6, spring: 2.15, rise: 1.3, top: 5.8 });
  if (tier<2) archaeology(g,b,tier);
  else g.box('sandstone', b.x + 5, 0, b.z - 7, 19.5, 3.75, 8.1);
  hipRoof(g, 'tile', b.x + 5, 3.75, b.z - 7, 20, 8.6, 2.3);
}

export function saoSebastiao(g, { main }, tier = 0) {
  const b = frame(main);
  curtain(g, 'sandstone', main, { height: 6.2, thickness: 2.5, closed: true, relief: 0.58, crenels: false });
  for (const [x, z] of [[b.x0 + 33, b.z + 13], [b.x1 - 38, b.z - 24], [b.x + 5, b.z0 + 17]]) {
    merlonWall(g, 'sandstone', bastionLoop(x, z, 65, 49), { height: 5.2, thickness: 2.65, closed: true, crenels: false });
  }
  const x = b.x + 8, z = b.z - 9;
  if (tier<2) block(g, {x,z,yaw:0}, 0,-1,0,29,5.6,10.2,'white',(f,i) => barracks(f,i,tier));
  else g.box('white', x, -1, z, 29, 5.6, 10.2);
  hipRoof(g, 'tile', x, 4.6, z, 29.7, 10.9, 2.9);
  archBay(g, 'sandstone', { foundation: true, x: x + 24, z: z + 21, width: 10, depth: 4.2,
    span: 3.35, spring: 3.0, rise: 1.6, top: 7.2 });
  for (const dx of [-4.3, 4.3]) {
    g.cylinder('sandstone', x + 24 + dx, 5.2, z + 21, 0.95, 2.6, 8);
    finial(g, 'sandstone', x + 24 + dx, 7.8, z + 21, 1.4, 0.88);
  }
}
