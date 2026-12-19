import { archCurve } from '../geometry.js';
import { cross, dimensions, prism, quad, triangle } from './geometry.js';
import { facadeWindows, facades, frontOf, frontageBand, shell, templePediment } from './wave4-architecture.js';

function arch(g, edge, u, base, span, spring, rise, trim = 'granite', pane = 'dark') {
  const relief = (material, width, height, offset, depth) => {
    const profile = [[-width / 2, 0], ...archCurve(width, height, false, g.detail >= 2 ? 10 : 6)
      .map(([x, y]) => [x, spring + y]), [width / 2, 0]];
    const at = ([x, y], n) => {
      const [px, pz] = edge.at(u + x, n);
      return [px, y + base, pz];
    };
    const front = profile.map(p => at(p, offset));
    const back = profile.map(p => at(p, offset - depth));
    const center = at([0, spring * .5], offset);
    for (let i = 0; i < front.length; i++) {
      const j = (i + 1) % front.length;
      triangle(g, material, center, front[j], front[i]);
      quad(g, material, front[i], front[j], back[j], back[i]);
    }
  };
  relief(trim, span + .30, rise + .10, .22, .22);
  relief(pane, span, rise, .26, .04);
}

function pilasters(g, edge, width, base, height, material, count = 4) {
  for (let i = 0; i < count; i++) {
    const u = width * (i / (count - 1) - .5);
    edge.box(g, material, u, base, .15, .55, height, .49);
    edge.box(g, material, u, base, .20, .79, .35, .58);
    edge.box(g, material, u, base + height - .35, .22, .77, .35, .60);
  }
}

function finial(g, [x, z], top, width, material = 'granite') {
  g.cylinder(material, x, top - width * .8, z, width * .17, width * .8, 8, .14);
  g.ball(material, x, top - width * .79, z, width * .18);
}

function bellTower(g, edge, u, width, base, top, crown, wall, roof) {
  const [x, z] = edge.at(u, -width * .53);
  const stage = top - width * (crown === 'spire' ? 1.24 : .54);
  g.box(wall, x, base, z, width, stage - base, width, edge.yaw);
  for (const y of [stage - width * .91, stage - .25]) {
    g.box('granite', x, y, z, width * 1.09, .27, width * 1.09, edge.yaw);
  }
  for (const side of [-1, 1]) {
    const v = width * .507 * side;
    g.box('dark', x - edge.dz * v, stage - width * .78, z + edge.dx * v, width * .44, width * .53, .11, edge.yaw);
    g.box('dark', x + edge.dx * v, stage - width * .78, z + edge.dz * v, .11, width * .53, width * .44, edge.yaw);
  }
  if (crown === 'flat') {
    g.box('granite', x, stage, z, width * 1.09, .34, width * 1.09, edge.yaw);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        finial(g, [x + width * .41 * (side * edge.dx - end * edge.dz),
          z + width * .41 * (side * edge.dz + end * edge.dx)], top, width * .49);
      }
    }
  } else {
    const r = width * (crown === 'spire' ? .61 : .56);
    const span = top - stage;
    g.lathe(roof, x, stage, z, [[r, 0], [r * .94, span * .16], [r * .68, span * .38],
      [r * .40, span * .54], [r * .27, span * .76], [0, span * .89]], crown === 'spire' ? 8 : 16);
    cross(g, 'granite', x, top, z, span * .17);
  }
}

export function sanctuary(g, part, h, style = {}) {
  const { wall = 'granite', roof = 'tile', top = .80, facade = 'granite', nave = .62,
    crown = 'spire', towers = 0, side = 1, doors = 1, tiled = false, window = 'arch',
    upper = 'pediment', frontage, width: fixedWidth, base = 0 } = style;
  const front = frontage ?? frontOf(part);
  const width = fixedWidth ?? front.w * .92;
  const eaves = h * nave + base;
  shell(g, part, wall, base, eaves, roof, base + h * Math.min(.86, nave + .17));
  for (const edge of facades(part)) {
    if (edge.w > 7 && (edge.x !== front.x || edge.z !== front.z)) {
      facadeWindows(g, edge, base + eaves * .46, 1, 6, Math.min(4.5, h * .21), 'granite', 'dark', { opening: .35 });
    }
  }
  front.box(g, facade, 0, base + .25, .055, width, eaves - base - .25, .17);
  if (tiled) front.box(g, 'azulejo', 0, base + .6, .16, width * .94, eaves - base - 1.20, .09);
  pilasters(g, front, width * .87, base + .26, eaves - base - .30, 'granite');
  for (const level of [.41, .98]) front.box(g, 'granite', 0, base + level * (eaves - base), .29, width * 1.03, .34, .62);
  const doorSpan = Math.min(2.8, width / (doors * 2.45));
  for (let door = 0; door < doors; door++) {
    const u = (door - (doors - 1) / 2) * width * .28;
    arch(g, front, u, base + .20, doorSpan, h * .104, doorSpan * .36);
  }
  if (window === 'rose') {
    const [x, z] = front.at(0, .28);
    const radius = Math.min(1.7, width * .17);
    const y = base + (eaves - base) * .68;
    g.ball('granite', x, y, z, radius, radius, radius * .44);
    const [gx, gz] = front.at(0, .54);
    g.ball('dark', gx, y, gz, radius * .75, radius * .75, radius * .39);
    if (g.detail >= 1) {
      for (const angle of [0, Math.PI / 3, 2 * Math.PI / 3]) {
        const [ax, az] = front.at(-Math.cos(angle) * radius * .74, .94);
        const [bx, bz] = front.at(Math.cos(angle) * radius * .74, .94);
        g.beam('granite', [ax, y - Math.sin(angle) * radius * .74, az],
          [bx, y + Math.sin(angle) * radius * .74, bz], .11);
      }
    }
  } else {
    arch(g, front, 0, base + (eaves - base) * .57, doorSpan * .79, h * .078, doorSpan * .28);
  }
  const crest = base + (towers ? h * top : h - .72);
  if (upper === 'curved') {
    const [x, z] = front.at(0, .21);
    const profile = [[-.5, 0], [-.38, .14], [-.26, .19], [-.15, .74], [0, 1],
      [.15, .74], [.26, .19], [.38, .14], [.5, 0]];
    g.profile('granite', profile.map(([a, b]) => [a * width, eaves + b * (crest - eaves)]), z, .55, front.yaw, x);
  } else {
    templePediment(g, front, 'granite', width * .94, eaves, crest - eaves);
  }
  const [cx, cz] = front.at(0, .18);
  cross(g, 'granite', cx, towers ? crest + .72 : base + h, cz, .85);
  if (towers) {
    const towerWidth = Math.min(7, width * (towers === 2 ? .27 : .45));
    for (const position of towers === 2 ? [-1, 1] : [side]) {
      bellTower(g, front, position * (width - towerWidth) * .49, towerWidth, eaves - .20,
        base + h - (towers === 2 && position > 0 ? .04 : 0), crown, wall, crown === 'spire' ? 'granite' : roof);
    }
  }
}

export function wing(g, part, base, height, wall = 'white', trim = 'granite', roof = 'tile', floors = 2) {
  const eaves = height * .81 + base;
  shell(g, part, wall, base, eaves, roof, base + height);
  const floor = (eaves - base) / (floors + .3);
  for (const edge of facades(part)) facadeWindows(g, edge, base + .55, floors, 3.9, floor, trim, 'dark');
  frontageBand(g, part, trim, eaves - .16, .29, .30);
}

export function cloister(g, part, base, height) {
  const eaves = base + height * .80;
  shell(g, part, 'granite', base, eaves, 'tile', base + height);
  for (const edge of facades(part)) {
    if (edge.w < 5) continue;
    const bays = Math.round(edge.w / 3.2);
    for (let i = 0; i < bays; i++) {
      arch(g, edge, edge.w * ((i + .5) / bays - .5), base + .25,
        edge.w / bays * .59, height * .22, height * .12);
    }
    facadeWindows(g, edge, base + height * .53, 1, 3.2, height * .22, 'granite', 'dark');
  }
}

export function keep(g, part, h, ruin = false) {
  const shaft = h - (ruin ? .32 : 1.3);
  prism(g, 'granite', part.rings, -.4, shaft);
  for (const edge of facades(part)) {
    if (edge.w < 1.6) continue;
    edge.box(g, 'granite', 0, shaft - .32, .20, edge.w + .30, .32, .65);
    arch(g, edge, 0, h * (ruin ? .17 : .29), Math.min(1.14, edge.w * .32), h * .075, .38);
    if (!ruin && g.detail >= 1) edge.box(g, 'dark', edge.w * .19, shaft * .68, .07, .16, 1.35, .13);
    const units = Math.max(2, Math.round(edge.w / 1.55));
    for (let i = 0; i < units; i++) {
      if (ruin && i % 3 === 1) continue;
      const u = edge.w * ((i + .5) / units - .5);
      edge.box(g, 'granite', u, shaft, .04, edge.w / units * .59, h - shaft, .65);
    }
  }
}

// Project a ruined wall line into a continuous capped masonry ribbon.
export function curtain(g, line, height, width, base = 0, grade = line.map(() => 0)) {
  const normals = line.map(([x, z], i) => {
    const [px, pz] = line[Math.max(0, i - 1)], [nx, nz] = line[Math.min(line.length - 1, i + 1)];
    const length = Math.hypot(nx - px, nz - pz) || 1;
    return [[x + (nz - pz) * width / length, z - (nx - px) * width / length],
      [x - (nz - pz) * width / length, z + (nx - px) * width / length]];
  });
  const rim = (p, y) => [p[0], y, p[1]];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = normals[i - 1], [c, d] = normals[i];
    const p = grade[i - 1], q = grade[i];
    g.wallBase?.(rim(a, base + p), rim(c, base + q));
    g.wallBase?.(rim(b, base + p), rim(d, base + q));
    quad(g, 'granite', rim(a, base + p), rim(c, base + q), rim(c, height + q), rim(a, height + p));
    quad(g, 'granite', rim(d, base + q), rim(b, base + p), rim(b, height + p), rim(d, height + q));
    quad(g, 'granite', rim(a, height + p), rim(c, height + q), rim(d, height + q), rim(b, height + p));
  }
  const [a, b] = normals[0], [c, d] = normals.at(-1);
  const p = grade[0], q = grade.at(-1);
  quad(g, 'granite', rim(b, base + p), rim(a, base + p), rim(a, height + p), rim(b, height + p));
  quad(g, 'granite', rim(c, base + q), rim(d, base + q), rim(d, height + q), rim(c, height + q));
}

export function civic(g, part, h, style) {
  const { floors, spacing, wall, trim = 'granite', pediment = false, gallery = false, eave = .83 } = style;
  const front = frontOf(part), top = h * eave;
  shell(g, part, wall, 0, top, 'tile', h);
  for (const edge of facades(part)) facadeWindows(g, edge, .66, floors, spacing, top / (floors + .27), trim, 'dark');
  frontageBand(g, part, trim, top - .38, .44, .54);
  for (let i = 1; i < floors; i++) frontageBand(g, part, trim, top * i / floors - .17, .24, .33);
  if (gallery) {
    const width = Math.min(front.w * .86, 15);
    for (const u of [-.32, 0, .32]) arch(g, front, u * width, .2, width * .22, h * .13, width * .087, trim);
    pilasters(g, front, width, .3, h * .70, trim);
  }
  if (pediment) templePediment(g, front, trim, Math.min(front.w * .76, 17), top - .2, h - top);
}

export function stoneChapel(g, part, h) {
  const eaves = h * .55;
  const [x, , z] = part.at;
  const front = frontOf(part);
  prism(g, 'granite', part.rings, -.28, eaves);
  for (const edge of facades(part)) {
    const [a, b] = edge.at(-edge.w / 2), [c, d] = edge.at(edge.w / 2);
    triangle(g, 'tile', [a, eaves, b], [c, eaves, d], [x, h - .75, z]);
  }
  arch(g, front, 0, .18, Math.min(2.2, front.w * .55), 1.78, .68);
  cross(g, 'granite', x, h, z, .87);
  frontageBand(g, part, 'white', eaves - .45, .34, .18);
}

export function frutuoso(g, part, h) {
  const { w, d } = dimensions(part.bounds);
  shell(g, part, 'granite', 0, h * .46, 'tile', h * .65);
  g.box('granite', 0, h * .46, 0, w * .46, h * .27, d * .45);
  const towerPart = { ...part, rings: [[[-w * .23, -d * .225], [-w * .23, d * .225],
    [w * .23, d * .225], [w * .23, -d * .225]]], at: [0, 0, 0] };
  shell(g, towerPart, 'granite', h * .70, h * .77, 'tile', h - .75);
  cross(g, 'granite', 0, h, 0, .77);
  for (const edge of facades(part).filter(edge => edge.w > 2.2)) {
    const count = edge.w > 4 ? 3 : 1;
    for (let i = 0; i < count; i++) arch(g, edge, edge.w * ((i + .5) / count - .5) * .8,
      h * .16, Math.min(1.05, edge.w / 2), h * .10, h * .075, 'granite', 'granite');
  }
  arch(g, frontOf(part), 0, .15, 1.35, 1.18, .66);
}

export function avelas(g, part, h) {
  shell(g, part, 'tile', 0, h * .71, 'granite', h - .52);
  const apses = facades(part).filter(edge => edge.z < -2 && edge.w > .85);
  for (const edge of apses) {
    for (const y of [h * .24, h * .44]) arch(g, edge, 0, y, Math.min(.9, edge.w * .63), .61, .45, 'tile', 'red');
    edge.box(g, 'red', 0, h * .672, .06, edge.w, .17, .18);
  }
  arch(g, frontOf(part), 0, .10, 1.76, 1.82, .70, 'granite');
  const [x, z] = frontOf(part).at(0, -.40);
  cross(g, 'granite', x, h, z, .64);
}
