import { archCurve, hipRoof } from '../geometry.js';
import { cross } from './buildings.js';
import { footprint } from './mesh.js';
import { arched, edgeFrame, flat, masonry, rect, stair } from './w289-masonry.js';
import { quad } from './w248-surfaces.js';
import { profile27 } from './facade-profiles-r27.js';
import { estrelaTower } from './ribeira-tower-plan.js';

const segments = [12, 8, 4];
const pin = (g, x, y, z, h, width) => {
  g.box('basalt', x, y, z, width, .22 * h, width);
  g.cylinder('basalt', x, y + .22 * h, z, width / Math.SQRT2, .78 * h, 4, 0, Math.PI / 4);
};

function roof(g, ring, box, eave, rise, axis, material = 'tile') {
  footprint(g, { rings: [ring], box, x: 0, z: 0 }, null, material, 0, eave, rise, axis);
}

function wall(m, at, shape, windows, surface = 'white') {
  m.panel(surface, at, shape, windows.map(window => window.inner));
  for (const { inner, outer, trim, fill } of windows) m.opening(at, inner, outer, trim, fill);
}

function bay(x, sill, width, height, tier, { spring = height, trim = 'basalt', fill = 'dark', pointed = false } = {}) {
  const half = width / 2, margin = Math.min(.25, width * .23), rise = height - spring;
  if (!rise) return { trim, fill, inner: rect(x - half, sill, x + half, sill + height),
    outer: rect(x - half - margin, sill - margin, x + half + margin, sill + height + margin) };
  return { trim, fill, inner: arched(x, sill, width, spring, rise, segments[tier], pointed),
    outer: arched(x, sill - margin, width + 2 * margin, spring + margin, rise + margin, segments[tier], pointed) };
}

function gableShell(m, ring, { bottom, eave, rise, axis, limit, skip = [], decorate, surface = 'white', survey }) {
  const middle = (limit[0] + limit[1]) / 2, half = (limit[1] - limit[0]) / 2;
  const top = p => eave + rise * (1 - Math.abs(p[axis] - middle) / half);
  for (let i = 0; i < ring.length; i++) {
    if (skip.includes(i)) continue;
    const a = ring[i], b = ring[(i + 1) % ring.length], { width, at } = edgeFrame(a, b);
    const cut = (middle - a[axis]) / (b[axis] - a[axis]);
    const crown = cut > 0 && cut < 1 ? [[width * cut, eave + rise]] : [];
    const [left,right]=survey?.[i] ?? [bottom,bottom];
    const profile = [[0,left], [width,right], [width,top(b)], ...crown, [0,top(a)]];
    wall(m, at, profile, decorate?.(i, width, at) ?? [], surface);
  }
}

function dressPilaster(m, at, x, bottom, top, width, tier) {
  m.relief('basalt', at, rect(x - width / 2, bottom, x + width / 2, top), .18);
  if (tier === 2) return;
  for (const y of [bottom + .16, top - .24]) {
    m.relief('basalt', at, rect(x - width * .70, y, x + width * .70, y + .22), .29);
  }
}

function circle(x, y, radius, sides) {
  return Array.from({ length: sides }, (_, i) => {
    const a = 2 * Math.PI * i / sides;
    return [x + radius * Math.cos(a), y + radius * Math.sin(a)];
  });
}

export function vitoriasChapel(g, { rings: [ring], box }, entry, tier) {
  const m = masonry(g), base = -3.72, eave = 6.10;
  const body = [ring[1], ring[2], ring[3], ring[4], ring[5], ring[6]];
  roof(g, body, box, eave, 4.65, 0, 'iron');
  gableShell(m, body, { bottom: -4.5, eave, rise: 4.65, axis: 0, limit: [box[0], box[2]], surface: 'basalt',
    decorate(i, width, at) {
      if (i === 0 || i === 4) return [];
      const count = tier === 2 ? 2 : 3;
      return Array.from({ length: count }, (_, j) => {
        const x = width * (j + 1) / (count + 1);
        const opening = bay(x, 1.65, i === 5 ? .93 : 1.19, 3, tier,
          { trim: 'white', spring: 1.94, pointed: true });
        if (tier === 0) m.relief('basalt', at, rect(x - .045, 1.72, x + .045, 4.15), -.13, -.20);
        return opening;
      });
    } });

  const x = .12, z = 9.0, left = ring[7][0], right = ring[0][0];
  const porch = [ring[1], ring[0], ring[7], ring[6]];
  for (const [j, [a, b]] of [[porch[1], porch[2]], [porch[0], porch[1]], [porch[2], porch[3]]].entries()) {
    // The local ring runs left-to-right towards the lake on the main front.
    const { width, at } = edgeFrame(b, a);
    const opening = bay(width / 2, base, width * (j === 0 ? .50 : .59), 4.08, tier,
      { trim: 'white', spring: 2.82, pointed: true, fill: null });
    wall(m, at, rect(0, base - .14, width, 2.0), [opening], 'basalt');
  }
  const porchZ = ring[0][1];
  g.box('basalt', x, 1.92, 8.53, right - left, .35, 4.56);
  const shaft = [[x - 1.65, z - 1.65], [x + 1.65, z - 1.65], [x + 1.65, z + 1.65], [x - 1.65, z + 1.65]].reverse();
  gableShell(m, shaft, { bottom: 1.96, eave: 13.65, rise: 0, axis: 0, limit: [x - 1.65, x + 1.65], surface: 'basalt',
    decorate(i, width, at) {
      m.relief('white', at, rect(0, 9.43, width, 9.65), .14);
      return [bay(width / 2, 10.11, .83, 2.81, tier, { trim: 'white', spring: 1.8, pointed: true })];
    } });
  g.box('basalt', x, 13.64, z, 3.73, .48, 3.73);
  g.cylinder('iron', x, 14.12, z, 1.83, 9.05, 8, .012, Math.PI / 8);
  cross(g, 'basalt', x, 23.45, z, .55);
  for (const dx of [-1.57, 1.57]) for (const dz of [-1.57, 1.57]) pin(g, x + dx, 14.12, z + dz, 2.45, .53);
  if (tier < 2) for (const [px, pz] of body.slice(1, 5)) {
    g.box('basalt', px, -.65, pz, .48, 7.15, .55);
    pin(g, px, 6.40, pz, 1.62, .55);
  }
  // The mapped footpath skims the porch. Keep the apron to the two short landings.
  stair(m.get('basalt'), (u, y, v) => [u + x, y, v], 4.8, porchZ + 1.38, porchZ + .63, -4.23, -3.99, tier ? 2 : 3);
  stair(m.get('basalt'), (u, y, v) => [u + x, y, v], 4.1, porchZ + .63, porchZ - .11, -3.99, base, tier ? 2 : 3);
  m.finish();
}

function balcony(g, m, x, y, z, width, tier, stone = 'basalt') {
  g.box(stone, x, y - .20, z + .34, width, .20, .79);
  g.box(stone, x, y + .77, z + .68, width, .095, .11);
  const at = flat(z + .68), count = tier === 0 ? Math.ceil(width / .32) : Math.ceil(width / .81);
  for (let i = 0; i <= count; i++) {
    const px = x + width * (i / count - .5);
    m.relief(stone, at, [[px - .045, y], [px + .045, y], [px + .08, y + .28],
      [px + .045, y + .78], [px - .045, y + .78], [px - .08, y + .28]], .047);
  }
}

export function ribeiraTownHall(g, { rings: [ring] }, entry, tier) {
  const m = masonry(g), [a, b, c, d, e, f] = ring;
  const z = b[1], at = flat(z), rear = f[1], base = -3.65, split = 1.65, towerLeft = e[0];
  const eave = 9.45, deck = 17.12, mainX = (b[0] + split) / 2;
  const frontWindows = [-1, 0, 1].flatMap(i => [bay(mainX + 2.88 * i, 3.08, i ? 1.10 : 1.36, 2.5, tier),
    bay(mainX + 2.88 * i, 6.53, 1.17, 1.78, tier)]);
  m.panel('white',at,rect(b[0],base,split,eave),frontWindows.map(o=>o.inner));
  for(const [i,{inner,outer,trim,fill}] of frontWindows.entries())
    m.opening(at,inner,outer,trim,fill,i===2 ? [.62,.45,.32][tier] : .26);
  for (const [p, q, count] of [[[a[0], a[1]], b, 3], [[split, rear], a, 2]]) {
    const side = edgeFrame(p, q);
    wall(m, side.at, rect(0, base, side.width, eave), Array.from({ length: count }, (_, i) =>
      bay(side.width * (i + 1) / (count + 1), 5.85, 1.23, 2.25, tier)));
    m.relief('basalt', side.at, rect(0, eave - .36, side.width, eave), .15);
  }
  hipRoof(g, 'tile', (split + b[0]) / 2, eave, (z + rear) / 2, split - b[0], z - rear, 2.35);
  m.relief('basalt',at,rect(b[0]+.1,eave-.43,split-.1,eave-.20),.16);
  m.relief('basalt',at,rect(b[0]+.1,eave-.20,split-.1,eave),.23,.15);
  dressPilaster(m, at, b[0] + .23, -1.98, eave, .47, tier);
  balcony(g, m, mainX, 6.40, z, 7.8, tier);
  m.relief('basalt',at,[[mainX-.47,5.67],[mainX+.47,5.67],[mainX+.37,6.1],
    [mainX,6.24],[mainX-.37,6.1]],.21);
  for(const sign of [-1,1]) {
    const x=mainX+sign*.71;
    m.relief('basalt',at,[[x-.14,5.95],[x,5.79],[x+.14,5.95],[x,6.11]],.17);
  }

  // Scissor stairs climb to a common landing, leaving the cellar passage open.
  const stairLength = 3.38, landingHalf = 1.1, railZ = z + 1.73;
  const stairCentre = z + .94, bottom = -.10, upper = 3.04;
  for (const side of [-1, 1]) {
    stair(m.get('basalt'), (u, y, v) => [mainX + side * v, y, stairCentre - side * u],
      1.62, landingHalf + stairLength, landingHalf, bottom, upper, [18, 12, 8][tier], -2.35);
    const sloped = [[mainX + side * landingHalf, upper + .77], [mainX + side * (landingHalf + stairLength), bottom + .77]];
    m.strip('basalt', flat(railZ), sloped, .18);
    for (let i = 0; i <= [11, 6, 3][tier]; i++) {
      const t = i / [11, 6, 3][tier];
      const px = mainX + side * (landingHalf + stairLength * t), y = upper + (bottom - upper) * t;
      g.box('basalt', px, y, railZ, .105, .78, .14);
    }
  }
  g.box('basalt', mainX, upper - .23, z + .89, 2.20, .23, 1.78);
  balcony(g, m, mainX, upper, z + 1.13, 2.20, tier);

  const archX = (split + towerLeft) / 2, span = towerLeft - split - 1.05;
  const spring = 3.22, rise = span / 2, bridgeRear = rear;
  const arch = archCurve(span, rise, false, segments[tier]).map(([u, v]) => [archX + u, spring + v]);
  const bridgeWall = [[split, base], [arch[0][0], base], ...arch, [arch.at(-1)[0], base],
    [towerLeft, base], [towerLeft, eave], [split, eave]];
  const bridgeWindows = [-1, 1].map(side => bay(archX + side * 1.22, 6.54, .89, 1.74, tier));
  wall(m, at, bridgeWall, bridgeWindows);
  wall(m, (x, y, dz = 0) => [-x, y, bridgeRear - dz], bridgeWall.map(([x, y]) => [-x, y]).reverse(), []);
  const vault = [[arch[0][0], base], ...arch, [arch.at(-1)[0], base]];
  for (let i = 1; i < vault.length; i++) {
    const [x, y] = vault[i - 1], [u, v] = vault[i];
    quad(m.get('basalt'), [x, y, bridgeRear], [u, v, bridgeRear], [u, v, z], [x, y, z]);
  }
  m.strip('basalt', at, vault, .40, .28);
  // The bridge is an open passage. Dress the crown outside the opening
  // without lowering its clearance or moving the stair below it.
  const keystone=spring+rise;
  m.relief('basalt',at,[[archX-.19,keystone+.12],[archX+.19,keystone+.12],
    [archX+.31,keystone+.56],[archX-.31,keystone+.56]],.28,.17);
  balcony(g, m, archX, 6.41, z, span * .90, tier);
  roof(g, [[split, z], [towerLeft, z], [towerLeft, rear], [split, rear]],
    [split, rear, towerLeft, z], eave, 1.32, 0);

  const towerRing = [[towerLeft, z], c, d, [towerLeft, e[1]]];
  const towerX = (towerLeft + c[0]) / 2, towerZ = (e[1] + z) / 2;
  for (let i = 0; i < 4; i++) {
    const { width, at: frame } = edgeFrame(towerRing[i], towerRing[(i + 1) % 4]);
    const windows = i === 0 ? [bay(width / 2, 5.92, .87, 2.11, tier), bay(width / 2, 9.49, .88, 1.52, tier)]
      : [bay(width / 2, 12.02, 1.17, 2.61, tier, { spring: 1.78 })];
    wall(m, frame, rect(0, base, width, deck), windows);
    for (const h of [11.77, 16.02]) m.relief('basalt', frame, rect(0, h, width, h + .33), .19);
    dressPilaster(m, frame, .24, 2.65, 16.3, .46, tier);
  }
  m.relief('basalt', at, circle(towerX, 13.79, 1.10, [32, 20, 12][tier]), .23);
  m.relief('white', at, circle(towerX, 13.79, .84, [32, 20, 12][tier]), .26, .21);
  m.strip('basalt', at, [[towerX - .38, 13.60], [towerX, 13.79], [towerX + .09, 14.35]], .079, .31);
  g.box('basalt', towerX, 16.30, towerZ, 4.19, .22, 4.22);
  for (const dx of [-1.84, 1.84]) for (const dz of [-1.78, 1.78]) pin(g, towerX + dx, deck - .42, towerZ + dz, 1.10, .45);
  m.finish();
}

export function estrelaMatriz(g, { rings: [ring], box, controls }, entry, tier) {
  const m = masonry(g), base = -3.08, eave = 10.3, rise = 5.15;
  const z = ring[6][1], at = flat(z), left = ring[6][0], right = ring[7][0];
  roof(g, ring, box, eave, rise, 0);
  const survey=profile27[entry.id];
  gableShell(m, ring, { bottom: -4.7, eave, rise, axis: 0, limit: [box[0], box[2]], skip: [6], survey,
    decorate(i, width, frame) {
      if (width < 7) return [];
      const count = width > 17 ? 3 : 1;
      m.relief('basalt', frame, rect(0, eave - .34, width, eave - .08), .12);
      return Array.from({ length: count }, (_, j) => bay(width * (j + 1) / (count + 1), 5.1, 1.3, 2.24, tier));
    } });
  const front = [[left, Math.min(-3.45,survey[6][0])], [right, Math.min(-3.45,survey[6][1])],
    [right, eave], [10.22, 11.6], [7.6, 12.02], [5.8, 14.19],
    [3.65, 14.74], [1.73, 16.97], [0, 17.46], [-1.73, 16.97], [-3.65, 14.74], [-5.8, 14.19],
    [-7.6, 12.02], [-10.22, 11.6], [left, eave]];
  const openings = [-8.65, 0, 8.65].flatMap(x => [bay(x, base + .035, x ? 1.78 : 2.55, x ? 4.0 : 4.94, tier),
    bay(x, x ? 3.11 : 3.83, x ? 1.58 : 2.14, x ? 3.35 : 4.11, tier)]);
  for (const x of [-2.4, 2.4]) openings.push(bay(x, 11.27, 1.33, 2.42, tier, { spring: 1.79 }));
  openings.push(bay(0, 11.26, 1.08, 2.9, tier, { spring: 2.32 }));
  m.panel('white',at,front,openings.map(o=>o.inner));
  for (const [i,{inner,outer,trim,fill}] of openings.entries()) {
    const depth=i<6 && i%2===0 ? [.57,.44,.28][tier] : .26;
    m.opening(at,inner,outer,trim,fill,depth);
  }
  m.relief('basalt', at, rect(left, -3.18, right, base), .33);
  m.relief('basalt', at, rect(left+.1, 9.24, right-.1, 9.69), .36);
  m.relief('ruin', at, rect(left+.17, 9.69, right-.17, 9.88), .42);
  m.strip('basalt', at, front.slice(2), .36, .34);
  for (const x of [left + .37, -4.52, 4.52, right - .38]) {
    dressPilaster(m, at, x, base, Math.abs(x) < 10 ? 13.42 : 10.46, .74, tier);
    pin(g, x, Math.abs(x) < 10 ? 13.57 : 10.30, z, 1.44, .54);
  }
  if (tier < 2) for (const x of [-8.65, 0, 8.65]) {
    m.strip('basalt', at, [[x - 1.68, 2.52], [x - 1.44, 2.91], [x - .94, 3.19]], .22, .21);
    m.strip('basalt', at, [[x + 1.68, 2.52], [x + 1.44, 2.91], [x + .94, 3.19]], .22, .21);
  }
  const star = Array.from({ length: 12 }, (_, i) => {
    const a = i * Math.PI / 6, r = i % 2 ? .27 : .60;
    return [Math.sin(a) * r, 15.23 - Math.cos(a) * r];
  });
  m.relief('basalt', at, circle(0,15.23,.74,[20,12,8][tier]), .23);
  m.relief('ruin', at, star, .36,.22);
  // The pointed surround below the star breaks the skyline of the
  // dark stone ornament without moving the fronton or cross.
  if(tier!==2) for(const side of [-1,1]) {
    m.strip('basalt',at,[[side*.93,14.67],[side*1.41,14.98],[side*1.16,15.44]],.16,.22);
  }
  cross(g, 'basalt', 0, 17.75, z, 1.42);

  // The mapped tower projection belongs to the right of the entrance;
  // banked foundations continue to the lower, west-facing platform.
  const tx = 12.9, tz = 13.1, tower = estrelaTower;
  for (let i = 0; i < tower.length; i++) {
    const { width, at: frame } = edgeFrame(tower[i], tower[(i + 1) % tower.length]);
    const belfry = [14.2, 19.48].flatMap(y => [width * .30, width * .70].map(x =>
      bay(x, y, 1.57, 3.37, tier, { trim: 'ruin', spring: 2.44 })));
    const [south,north]=profile27.estrelaTower[i];
    wall(m,frame,[[0,south],[width,north],[width,24.79],[0,24.79]],belfry,'basalt');
    for (const h of [11.69, 18.18, 24.0]) m.relief('basalt', frame, rect(0, h, width, h + .33), .37);
    if (tier === 0) {
      for (let j = 1; j < 8; j++) {
        const x = width * j / 8, y = 17.81;
        m.relief('basalt', frame, [[x, y - .11], [x + .19, y], [x, y + .11], [x - .19, y]], .12);
      }
    }
  }
  g.box('basalt', tx + .16, 24.51, tz, 8.53, .28, 8.87);
  for (const x of [-3.9, 3.9]) for (const v of [-4, 4]) pin(g, tx + x, 24.74, tz + v, 1.43, .56);
  cross(g, 'basalt', tx, 25.69, tz + .10, 1.40);
  balcony(g, m, tx + .16, 24.72, tz + 3.71, 8.34, tier);

  const approach = controls.find(([id]) => id === 'l/1537681092')[1].at(-1);
  const flight = (x, y, v) => [x - .27, y, v];
  // Keep the square and the lower mapped access steps in Ground. Only the
  // flights immediately in front of the church belong to this model.
  stair(m.get('basalt'), flight, 27.1, approach[1] - 1.45, z + 3.78, approach[2] + .22, -4.20, [6, 4, 4][tier]);
  stair(m.get('basalt'), flight, 27.1, z + 3.78, z + 2.98, -4.20, -4.08, 1);
  stair(m.get('basalt'), flight, 27.1, z + 2.98, z - .02, -4.08, base, [7, 5, 5][tier]);
  m.finish();
}

export function ribeiraMisericordia(g, { rings: [ring], box }, entry, tier) {
  const m = masonry(g), base = -1.02, eave = 8.72;
  const frame = edgeFrame(ring[4], ring[5]), { width } = frame;
  const at = (x, y, depth = 0) => frame.at(x, y, depth + .31 * Math.sin(Math.PI * x / width));
  const mid = width / 2;
  roof(g, ring, box, eave, 2.83, 1);
  const survey=profile27[entry.id];
  gableShell(m, ring, { bottom: -2.35, eave, rise: 2.83, axis: 1, limit: [box[1], box[3]], skip: [4], survey,
    decorate(i, w) {
      if (i !== 3 && i !== 5) return [];
      return [bay(w * .50, 3.2, 1.26, 2.97, tier, { spring: 2.08 })];
    } });
  const cap = [[width, eave], [width - .62, 9.23], [mid + 1.98, 9.37], [mid + 1.26, 10.47],
    [mid + .54, 10.89], [mid, 11.39], [mid - .54, 10.89], [mid - 1.26, 10.47],
    [mid - 1.98, 9.37], [.62, 9.23], [0, eave]];
  const portals = [width * .26, width * .74];
  const open = portals.flatMap(x => [bay(x, base + .035, 1.43, 3.31, tier, { spring: 2.86 }),
    bay(x, 3.56, 1.27, 2.48, tier)]);
  m.panel('white',at,[[0,Math.min(-1.32,survey[4][0])],[width,Math.min(-1.32,survey[4][1])],...cap],
    open.map(o=>o.inner));
  for(const [i,{inner,outer,trim,fill}] of open.entries())
    m.opening(at,inner,outer,trim,fill,i%2 ? .26 : [.52,.40,.30][tier]);
  m.strip('basalt', at, cap, .30, .32);
  for (const x of [.27, width - .27]) dressPilaster(m, at, x, base, eave, .47, tier);
  for (const x of portals) {
    for (const side of [-1, 1]) dressPilaster(m, at, x + side * 1.09, base, 3.14, .33, tier);
    m.relief('basalt', at, rect(x - 1.35, 2.92, x + 1.35, 3.18), .35);
    m.relief('basalt', at, rect(x - 1.20, 3.26, x + 1.20, 3.46), .24);
    if (tier < 2) for (const side of [-1, 1]) {
      m.strip('basalt', at, [[x + side * .67, 5.88], [x + side * 1.06, 5.61], [x + side * 1.28, 5.08],
        [x + side * 1.35, 4.47], [x + side * 1.12, 4.22], [x + side * .89, 4.41]], .17, .24);
    }
  }
  // The convex late Baroque front has a central vertical pier that
  // climbs into the shell between the two symmetrical door axes.
  dressPilaster(m,at,mid,base,7.77,.41,tier);
  m.relief('basalt',at,rect(mid-.46,7.72,mid+.46,7.93),.32);
  for (const [a, b] of [[0, mid - .53], [mid + .53, width]])
    m.relief('basalt', at, rect(a, 7.93, b, 8.47), .43);
  const shell = [[mid - .60, 8.40], [mid - .40, 8.71], [mid, 8.80], [mid + .40, 8.71],
    [mid + .60, 8.40], [mid + .47, 8.03], [mid, 7.80], [mid - .47, 8.03]];
  m.relief('basalt', at, shell, .44);
  if (tier === 0) for (const dx of [-.43, -.22, 0, .22, .43]) {
    m.strip('basalt', at, [[mid, 7.96], [mid + dx, 8.53]], .052, .48);
  }
  const [x, , z] = at(mid, 0);
  cross(g, 'basalt', x, 11.41, z, 1.08);
  stair(m.get('basalt'), (x, y, v) => at(mid + x, y, v), width, 1.68, -.02, -1.75, base, [5, 4, 3][tier], -2.63);
  m.finish();
}

export const w289Models = {
  'capela-de-nossa-senhora-das-vitorias': [vitoriasChapel, ['basalt', 'white', 'dark', 'iron'], {},
    { basalt: 0x6a5551, white: 0xd4cab9, iron: 0x444c4d }],
  'pacos-do-concelho-da-ribeira-grande': [ribeiraTownHall, ['white', 'basalt', 'dark', 'tile']],
  'igreja-matriz-da-ribeira-grande': [estrelaMatriz, ['white', 'basalt', 'dark', 'tile', 'ruin'],{}, {dark:0x233d34}],
  'igreja-da-misericordia-da-ribeira-grande': [ribeiraMisericordia, ['white', 'basalt', 'dark', 'tile'],{}, {dark:0x283e36}],
};

// Small, untextured silhouettes give the streamed tile an immediate extent
// while the full camera tier is built by the shared island idle scheduler.
export const w289Bootstrap = {
  'capela-de-nossa-senhora-das-vitorias': [g => {
    g.box('iron', 0, -4.5, -1.32, 13.3, 10.6, 15.0);
    g.box('iron', .12, -3.72, 8.53, 6.8, 5.65, 4.55);
    g.box('iron', .12, 1.93, 9.0, 3.36, 12.19, 3.36);
    g.cylinder('iron', .12, 14.12, 9.0, 1.83, 9.88, 8, .01, Math.PI / 8);
  }, ['iron']],
  'pacos-do-concelho-da-ribeira-grande': [g => {
    g.box('white', -3.44, -3.65, -.34, 10.29, 13.1, 13.79);
    g.box('white', 4.43, 5.5, -.34, 5.56, 3.95, 13.79);
    g.box('white', 9.27, .7, 4.58, 4.13, 17.1, 3.97);
  }, ['white']],
  'igreja-matriz-da-ribeira-grande': [g => {
    g.box('white', -.27, -4.7, 3.42, 27.1, 15.0, 43.1);
    g.box('white', -3.96, -2.0, -23.09, 19.4, 12.3, 10.11);
    g.box('iron', 12.9, -3.50, 13.1, 8.57, 30.6, 8.66);
  }, ['white', 'iron']],
  'igreja-da-misericordia-da-ribeira-grande': [g => {
    g.box('white', -.37, -2.35, -1.01, 13.1, 11.07, 12.91);
    g.box('iron', 4.4, -2.35, 7.0, 8.26, 13.7, 1.1);
  }, ['white', 'iron']],
};
