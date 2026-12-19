export { ducalPalace, arcoDaVila } from './w345-r17.js';
import { mosqueWalls, marketHall, marketGate, marketCorner } from './w345-halls.js';
import { franciscan, faroBells, hall, taviraPair } from './w345-squares.js';
import { collegeCourt, collegeGalilee, taviraNave, taviraPortal } from './w345-courts.js';
import { block, course, panel } from './w345-monuments.js';
import { archCurve, finial, hipRoof, portal, series } from '../geometry.js';
import { archBay, at, belfry, cross, frame, outline, tallRoof, windowRow } from './structures.js';

export { evoraCathedral } from './evora-cathedral.js';

export function saoFrancisco(g, { main, chapel }, tier) {
  const naveX = -9.1, naveZ = 2.45;
  franciscan(g,main,naveX,naveZ,tier);
  tallRoof(g, 'tile', naveX, 22, naveZ, 24.1, 57.65, 5.3);
  for (const zz of series(6, naveZ - 22, 8.8)) {
    for (const dx of [-11.8, 11.8]) {
      g.box('lioz', naveX + dx, 1, zz, 1.8, 16, 0.85);
      finial(g, 'lioz', naveX + dx, 17, zz, 2.5, 0.64);
    }
  }
  const c = at(chapel);
  hipRoof(g, 'tile', c.x + 5.4, 10.0, c.z, 18.7, 11.63, 2.6);
  portal(g, 'lioz', 'dark', c.x + 6.9, 0.2, c.z + 7.64, 2.1, 2.5, 1.05, false);
  g.box('lioz', c.x + 6.9, 4.25, c.z + 7.67, 3.4, 0.33, 0.22);
  belfry(g, 'white', 'lioz', 'dark', 'tile', naveX + 12.35, 0, naveZ - 15, 6.6, 6.7, 31, { cap: 'flat' });
}

export { giraldo } from './w345-r19.js';

export function college(g, { main, church }, tier) {
  const { x, w, z0, z1 } = frame(main);
  if (tier<2) collegeCourt(g,main,tier);
  else outline(g, 'white', main, -1.3, 15.3);
  hipRoof(g, 'tile', x, 14, z0 + 9, w * 0.94, 15.9, 3.5);
  hipRoof(g, 'tile', x + w * 0.42, 14, (z0 + z1) * 0.5, 15.5, (z1 - z0) * 0.71, 3.5);
  for (const ring of main.rings.slice(1)) {
    const court = frame({ rings: [ring] });
    if (court.w < 18 || court.d < 14) continue;
    g.cylinder('lioz', court.x, 0, court.z, 2.35, 0.6, 12);
    g.cylinder('lioz', court.x, 0.6, court.z, 0.33, 1.2, 10);
  }
  const chapel = frame(church);
  if (tier<2) collegeGalilee(g,church,tier);
  else {
    outline(g, 'white', church, 0, 17, false);
    portal(g, 'lioz', 'dark', chapel.x - 8.5, 0, chapel.z1 - 4.3, 4.8, 5, 1.8, false);
  }
  hipRoof(g, 'tile', chapel.x, 17, chapel.z, chapel.w * 0.78, chapel.d * 0.7, 4.3);
  belfry(g, 'white', 'lioz', 'dark', 'tile', chapel.x + 14, 0, chapel.z + 8, 6, 6.4, 24, { cap: 'flat' });
}

export function mertolaChurch(g, { main, tower }, tier) {
  const b = frame(main), t = frame(tower);
  if (tier<2) mosqueWalls(g,main,tier);
  else outline(g, 'white', main, -0.3, 7.35);
  hipRoof(g, 'tile', b.x, 7.05, b.z, b.w * 0.81, b.d * 0.84, 3.0);
  for (const x of series(5, b.x - b.w * 0.41, b.w * 0.202)) {
    g.box('white', x, 0, b.z1 - 0.13, 1.12, 6.1, 0.85);
    g.cylinder('white', x, 6.1, b.z1 - 0.13, 0.78, 2.2, 5, 0);
  }
  belfry(g, 'white', 'lioz', 'dark', 'tile', t.x, 0, t.z, t.w, t.d, 12.5);
}

export function taviraChurches(g, { santaMaria, santiago }, tier) {
  const maria = frame(santaMaria), next = frame(santiago);
  if (tier<2) taviraPair(g,santaMaria,santiago,tier);
  else {
    outline(g, 'white', santaMaria, 0, 12.8);
    outline(g, 'white', santiago, -2.6, 11.9);
  }
  hipRoof(g, 'tile', maria.x, 12.8, maria.z, 14.6, 36.2, 4.5);
  hipRoof(g, 'tile', next.x, 9.3, next.z, 12.5, 27.1, 3.7);
  for (const [b, dx, dy, start] of [[maria, 10.3, 29, 0], [next, -7, 19.5, -2.4]]) {
    belfry(g, 'white', 'lioz', 'dark', 'tile', b.x + dx, start, b.z + b.d * 0.33,
      6.6, 6.3, dy, { clock: b === maria, cap: b === maria ? 'flat' : 'dome' });
    cross(g, 'lioz', b.x, b === maria ? 16.1 : 12.1, b.z1 - 1.25, 1.2);
    for (const x of [b.x0 + 2.8, b.x1 - 2.8]) finial(g, 'lioz', x, start + 11.9, b.z1 - 2, 1.85, 0.55);
  }
}

export function faroCathedral(g, { main, tower }, tier) {
  const b = frame(main), t = frame(tower);
  outline(g, 'white', main, -0.3, 10.2);
  tallRoof(g, 'tile', b.x - 1, 9.9, b.z - 2.5, 19, 32.8, 4.9);
  for (const side of [-1, 1]) {
    hipRoof(g, 'tile', b.x + side * 11.3, 9.8, b.z - 5, 7.4, 27.1, 2.3);
  }
  archBay(g, 'lioz', { foundation: true, x: t.x, z: t.z, width: t.w, depth: t.d, span: 4.2,
    spring: 3.9, rise: 2.5, top: 8.1, pointed: true });
  if (tier<2) faroBells(g,t,tier);
  else g.box('lioz', t.x, 8.1, t.z, t.w, 12.1, t.d);
  g.box('lioz', t.x, 20.2, t.z, t.w + 0.66, 0.8, t.d + 0.66);
  windowRow(g, 'lioz', 'dark', t.x, 14.9, t.z1 + 0.08, t.w * 0.85, 2, 3.65, true);
  const mouldings = [.19,.44];
  for (const lip of mouldings) {
    const edge=t.z1+.023;
    g.chain('lioz',archCurve(4.2+2*lip,2.5+lip,true,9)
      .map(([u,y])=>[t.x+u,3.9+y,edge]),.14,.16);
    for(const s of [-1,1]) g.box('lioz',t.x+s*(2.1+lip),0,edge,.15,3.9,.16);
  }
}

export function misericordia(g, { main }, tier) {
  const b = frame(main), front = b.z1 - 1.2, width = b.w * 0.75;
  outline(g, 'white', main, -0.4, 0.65);
  for (const side of [-1, 1]) {
    const x = b.x + side * width / 2;
    if (tier<2) taviraNave(g,x,b.z,b.d-2.1,side,tier);
    else g.box('white', x, 0, b.z, 0.67, 8, b.d - 2.1);
    g.box('azulejo', x - side * 0.37, 0.85, b.z + 0.75, 0.11, 2.7, b.d * 0.74);
  }
  // Ember R24 trim: the rear face keeps its plain white body so the
  // near and middle tiers return to the recorded triangle caps.
  if (tier<2) block(g, { x: b.x, z: b.z0 + 1.1, yaw: 0 }, 0, 0, 0, width, 8, .65, 'white', () => {});
  else g.box('white', b.x, 0, b.z0 + 1.1, width, 8, 0.65);
  tallRoof(g, 'tile', b.x, 8, b.z, b.w * 0.77, b.d * 0.9, 3.1);
  archBay(g, 'white', { foundation: true, x: b.x, z: front, width: width + 0.6, depth: 0.64,
    span: 3.9, spring: 3.9, rise: 1.95, top: 8.1 });
  if (tier<2) taviraPortal(g,b.x,front+.44,tier);
  else archBay(g, 'lioz', { foundation: true, x: b.x, z: front + 0.44, width: 7.5, depth: 0.54,
    span: 3.9, spring: 3.9, rise: 1.95, top: 8.1 });
  for (const side of [-1, 1]) {
    g.cylinder('lioz', b.x + side * 2.65, 0.8, front + 0.55, 0.37, 4.8, 12, 0.8);
    g.box('lioz', b.x + side * 2.65, 5.5, front + 0.65, 0.93, 0.55, 0.87);
    finial(g, 'lioz', b.x + side * 3.3, 8.1, front + 0.55, 1.55, 0.44);
  }
  cross(g, 'lioz', b.x, 10.5, front, 1.2);
  belfry(g, 'white', 'lioz', 'tile', 'tile', b.x + 6, 0, b.z - 5, 3.8, 3.5, 14, { cap: 'flat' });
}

export function olhaoMarkets(g, { west, east }, tier) {
  for (const part of [west, east]) {
    const b = frame(part);
    if (tier<2) hall(g,part,tier);
    else outline(g, 'brick', part, -0.2, 6.2);
    hipRoof(g, 'tile', b.x, 6, b.z, b.w - 6, b.d - 5.3, 4.1);
    g.box('brick', b.x, 6.05, b.z, b.w - 7, 0.7, b.d - 6.4);
    windowRow(g, 'white', 'dark', b.x, 1.8, b.z1 + 0.03, b.w * 0.75, 13, 3.2, true);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = b.x + sx * (b.w / 2 - 2.4), z = b.z + sz * (b.d / 2 - 2.35);
      g.cylinder('brick', x, 0, z, 2.25, 8.7, 16);
      g.cylinder('white', x, 8.15, z, 2.43, 0.31, 16);
      g.lathe('tile', x, 8.7, z, [[2.3, 0], [1.92, 0.76], [1.3, 1.9], [0.6, 2.62], [0, 3.3]],
        g.detail >= 2 ? 16 : 8);
    }
  }
}

export function louleMarket(g, { main }, tier) {
  const b = frame(main);
  if (tier<2) marketHall(g,main,tier);
  else outline(g, 'white', main, -0.25, 5.8);
  for (const dx of [-34, 34]) {
    const x = b.x + dx;
    hipRoof(g, 'tile', x, 5.55, b.z, 36, 24.5, 3.3);
  }
  for (const side of [-1, 1]) {
    const z = b.z + side * (b.d / 2 - 2.5);
    for (const dx of [-45, 45]) {
      const x = b.x + dx;
      if (tier<2) marketCorner(g,x,z,side,tier);
      else g.box('white', x, 0, z, 8.6, 7.6, 8.7);
      g.box('ochre', x, 6.6, z, 8.9, 0.42, 9);
      g.cylinder('white', x, 7.6, z, 3.5, 2.5, 8);
      g.lathe('tile', x, 10.1, z, [[3.48, 0], [3.51, 0.65], [2.48, 2.65], [0.9, 3.5], [0, 4.9]],
        g.detail >= 2 ? 16 : 8);
    }
  }
  const z = b.z1 + 0.31;
  if (tier<2) marketGate(g,b.x,z-1.95,tier);
  else g.box('white', b.x, 0, z - 1.95, 10, 9.3, 5.0);
  finial(g, 'ochre', b.x, 9.3, z - 0.8, 1.8, 0.56);
}
