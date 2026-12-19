import { Mesh } from '../props/mesh.js';
import { hash32 } from '../../shared/hash.js';
import { EVENT } from './calendar.js';
import { ROW } from './build.js';
import { MOTIF } from './sites.js';

const PAPER = [0xd7263d, 0x1f8a4c, 0xffc74d, 0x2b7bba, 0xf58a58, 0xe8506e, 0x2f9e5b, 0xfff3d6, 0xb480c5];
const SEASON = [0x1f8a4c, 0xd7263d, 0xffc74d, 0x2f9e5b, 0xf2ece0];
const WARM = [0xffe6a3, 0xffbf57, 0xfff3c6];
const PETALS = [0x9a6fbc, 0xb98ed1, 0x795cae, 0xcda6dc];
const CABLE = 0x39362a;
const TAU = 2 * Math.PI;

function strip(mesh, point, steps, width, color) {
  for (let i = 0; i < steps; i++) {
    const a = point(i / steps), b = point((i + 1) / steps);
    mesh.beam(a, b, width, width, 3, color);
  }
}

function bulb(mesh, [x, y, z], r, color, sway = 0) {
  const top = [x, y + r, z], bottom = [x, y - r, z];
  const ring = [[x + r, y, z], [x, y, z - r], [x - r, y, z], [x, y, z + r]];
  for (let i = 0; i < ring.length; i++) {
    mesh.tri(top, ring[i], ring[(i + 1) % 4], color, sway);
    mesh.tri(bottom, ring[(i + 1) % 4], ring[i], color, sway);
  }
}

function motifLights(glow, at, motif, span, seed) {
  const color = WARM[seed % WARM.length], r = Math.min(.13, Math.max(.065, span * .009));
  const line = (shape, count, tint = color) => {
    for (let i = 0; i <= count; i++) {
      const [u, v] = shape(i / count);
      bulb(glow, at(u, v), r, tint);
    }
  };
  if (motif === MOTIF.snow || motif === MOTIF.star) {
    for (let spoke = 0; spoke < 6; spoke++) {
      const a = spoke * TAU / 6;
      line(t => [.5 + Math.cos(a) * t * .16, Math.sin(a) * t * 1.05 - .09], 4, spoke % 2 ? color : 0xe9f7ff);
      line(t => [.5 + Math.cos(a) * .082 + Math.cos(a + .8) * .062 * t,
        Math.sin(a) * .53 + Math.sin(a + .8) * .41 * t - .09], 3);
    }
  } else if (motif === MOTIF.dove) {
    for (const s of [-1, 1]) line(t => [.5 + s * t * .34, Math.sin(Math.PI * t) * 1.15 + .35 * t], 18, 0xfff0cc);
    line(t => [.44 + .21 * t, -.12 + .38 * Math.sin(Math.PI * t)], 11, 0xfff0cc);
  } else if (motif === MOTIF.mask) {
    for (const s of [-1, 1]) line(t => [.5 + s * (.14 + Math.cos(TAU * t) * .10),
      .28 * Math.sin(TAU * t) + .25], 18, s < 0 ? 0xf35ecd : 0x54f0ca);
    line(t => [.25 + .5 * t, -.58 * Math.sin(Math.PI * t)], 19, 0xffca4e);
  } else {
    line(t => [.07 + .86 * t, Math.sin(Math.PI * t) * (motif === MOTIF.arch ? 1.4 : .8)], 30);
    line(t => [.10 + .8 * t, (motif === MOTIF.arch ? 1.0 : -.62) * Math.sin(Math.PI * t) - .16],
      24, motif === MOTIF.ribbon ? 0xffcf79 : 0xf8f2de);
  }
}

function spanMeshes(solid, glow, row) {
  const [, motif, xa, ya, ha, xb, yb, hb, ga, gb, seed] = row;
  const distance = Math.hypot(xb - xa, yb - ya);
  const sag = Math.min(.56, distance * .065);
  const at = (t, y = 0) => [xa + (xb - xa) * t, ha + (hb - ha) * t - 4 * sag * t * (1 - t) + y,
    -ya - (yb - ya) * t];
  const hash = i => hash32(seed, i);
  const sway = t => Math.sin(Math.PI * t) * .55;
  strip(solid, at, 6, .014, CABLE);
  if (motif === -2) {
    const rise = Math.min(1.25, distance * .12 + .55);
    const archAt = (t, y = 0) => at(t, y + Math.sin(Math.PI * t) * rise);
    strip(solid, archAt, 10, .024, CABLE);
    const archCount = Math.max(4, Math.floor(distance / .5));
    for (let i = 1; i < archCount; i++) {
      const u = i / archCount, w = .14 / distance, c = SEASON[i % 2];
      const left = archAt(u - w, -.02), right = archAt(u + w, -.02), tip = archAt(u, -.26);
      solid.tri(left, tip, right, c, sway(u));
      if (i % 2 === 0) bulb(glow, archAt(u, -.02), .055, WARM[i % WARM.length], sway(u));
    }
  }
  if (ga > -9_999) solid.cylinder(xa, ga, -ya, ha - ga, .055, .048, 5, 0x40473f);
  if (gb > -9_999) solid.cylinder(xb, gb, -yb, hb - gb, .055, .048, 5, 0x40473f);
  if (motif >= 0) {
    motifLights(glow, at, motif, distance, seed);
    return;
  }
  const count = Math.max(4, Math.floor(distance / .55));
  for (let i = 1; i < count; i++) {
    const u = i / count, w = .15 / distance, c = PAPER[hash(i) % PAPER.length];
    const left = at(u - w, -.015), right = at(u + w, -.015), tip = at(u + .036 / distance, -.31);
    if (hash(i + 100) % 5 === 0) {
      const ribbon = (offset, h, curl) => {
        const p = at(u + offset * w, h);
        p[2] += curl;
        return p;
      };
      solid.quad(ribbon(-.26, 0, 0), ribbon(.26, 0, 0), ribbon(.50, -.19, .06), ribbon(.04, -.19, .06),
        c, sway(u));
      solid.quad(ribbon(.04, -.19, .06), ribbon(.50, -.19, .06),
        ribbon(.21, -.37, .115), ribbon(-.19, -.40, .106), c, sway(u));
    } else solid.tri(left, tip, right, c, sway(u));
    bulb(glow, at(u + .24 / count, -.035), .043, i % 2 ? WARM[0] : PAPER[hash(i + 17) % PAPER.length], sway(u));
  }
  // Second diagonal strand in the green and red of the season for the dense zigzag.
  const shift = Math.min(1.05, distance * .085);
  const tx = -(yb - ya) / distance, tz = -(xb - xa) / distance;
  const a2 = [xa + tx * shift, ha, -ya + tz * shift];
  const b2 = [xb - tx * shift, hb, -yb - tz * shift];
  const at2 = (t, y = 0) => [a2[0] + (b2[0] - a2[0]) * t,
    a2[1] + (b2[1] - a2[1]) * t - 4 * (sag + .34) * t * (1 - t) + y,
    a2[2] + (b2[2] - a2[2]) * t];
  strip(solid, at2, 6, .011, CABLE);
  const lower = Math.max(4, Math.floor(distance / .72));
  for (let i = 1; i < lower; i++) {
    const u = i / lower, w = .13 / distance, c = SEASON[hash(i + 53) % SEASON.length];
    const left = at2(u - w, 0), right = at2(u + w, 0), tip = at2(u + .03 / distance, -.26);
    solid.tri(left, tip, right, c, sway(u));
    if (i % 3 === 0) bulb(glow, at2(u, -.04), .037, WARM[(i + seed) % WARM.length], sway(u));
  }
}

function manjerico(mesh, x, h, z, angle, scale = 1) {
  const r = .13 * scale;
  mesh.cylinder(x, h, z, r, .075 * scale, .105 * scale, 7, 0xb15b3e);
  mesh.cylinder(x, h + r * .885, z, .025 * scale, .108 * scale, .108 * scale, 7, 0xc96b45);
  const head = [x + Math.cos(angle) * .06 * scale, z - Math.sin(angle) * .06 * scale];
  mesh.crown(head[0], h + .196 * scale, head[1], .126 * scale, .16 * scale, .115 * scale, 6,
    [0x386634, 0x4b8c37, 0x78a747]);
  const p = [x, h + r * .96, z], q = [x, h + .35 * scale, z];
  mesh.beam(p, q, .006 * scale, .004 * scale, 3, 0xd7c7a2);
  const cx = head[0], cz = head[1];
  mesh.quad([cx - .045 * scale, h + .30 * scale, cz], [cx + .045 * scale, h + .30 * scale, cz],
    [cx + .032 * scale, h + .37 * scale, cz], [cx - .032 * scale, h + .37 * scale, cz], 0xd7263d);
  mesh.quad([cx, h + .30 * scale, cz - .045 * scale], [cx, h + .30 * scale, cz + .045 * scale],
    [cx, h + .37 * scale, cz + .032 * scale], [cx, h + .37 * scale, cz - .032 * scale], 0xe8506e);
  mesh.tri([x, h + .385 * scale, z], [x + Math.sin(angle) * .10 * scale, h + .33 * scale,
    z - Math.cos(angle) * .10 * scale], [x, h + .32 * scale, z], 0xf4eee2);
}

function potMesh(mesh, [, px, y, h, angle]) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const x = px + c * .095, z = -y - s * .095;
  const sill = (u, depth) => [px + u * s + depth * c, h, -y + u * c - depth * s];
  mesh.quad(sill(-.21, -.05), sill(.21, -.05), sill(.21, .22), sill(-.21, .22), 0xc3b293);
  manjerico(mesh, x, h, z, angle);
}

function stallMesh(mesh, glow, smoke, [, x, y, h, angle]) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const at = (u, v, t) => [x + u * s + t * c, h + v, -y + u * c - t * s];
  for (const u of [-1.22, 1.22]) {
    for (const t of [-.76, .76]) mesh.beam(at(u, 0, t), at(u, 2.24, t), .032, .032, 4, 0x594935);
  }
  for (let i = 0; i < 10; i++) {
    const u = -1.32 + i * .264, v = u + .264;
    const color = i % 2 ? 0xf5dfb6 : 0xad3f37;
    for (const t of [-.85, .85]) mesh.quad(at(u, 2.25, t), at(v, 2.25, t), at(v, 2.63, 0), at(u, 2.63, 0), color);
    mesh.quad(at(u, 2.25, .85), at(v, 2.25, .85), at(v, 2.08, .85), at(u, 2.08, .85), color);
    bulb(glow, at(u + .132, 2.07, .81), .039, WARM[0]);
  }
  for (const [low, high, color] of [[.28, .96, 0x826443], [.96, 1.03, 0xc6a06d]]) {
    mesh.quad(at(-1.22, low, .45), at(1.22, low, .45), at(1.22, high, .45), at(-1.22, high, .45), color);
    mesh.quad(at(-1.22, high, .45), at(1.22, high, .45), at(1.22, high, -.20), at(-1.22, high, -.20), color);
  }
  const grill = (u, v, t) => at(u + 1.57, v, t);
  mesh.quad(grill(-.28, .94, -.30), grill(.28, .94, -.30), grill(.28, .94, .30), grill(-.28, .94, .30), 0x403b35);
  for (let i = 0; i < 7; i++) {
    const t = -.25 + i / 12;
    mesh.beam(grill(-.29, .96, t), grill(.29, .96, t), .011, .011, 3, 0x6a6665);
    if (i % 2 === 0) mesh.beam(grill(-.16, .982, t), grill(.14, .982, t + .025), .023, .009, 4, 0xa39c86);
  }
  for (const u of [-.22, .22]) {
    for (const t of [-.23, .23]) mesh.beam(grill(u, 0, t), grill(u, .94, t), .024, .024, 3, CABLE);
  }
  smoke.push(grill(0, 1.01, 0));
  for (const u of [-.72, .62]) {
    const p = at(u, 1.035, .42);
    manjerico(mesh, p[0], p[1], p[2], angle, .82);
  }
}

function tableMesh(mesh, [, x, y, h, angle]) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const at = (u, v, t) => [x + u * s + t * c, h + v, -y + u * c - t * s];
  const wood = 0x9a7248, dark = 0x6d4f31, bench = 0xb88a58;
  mesh.quad(at(-1.2, .74, -.39), at(1.2, .74, -.39), at(1.2, .74, .39), at(-1.2, .74, .39), wood);
  mesh.quad(at(-1.2, .70, .39), at(1.2, .70, .39), at(1.2, .74, .39), at(-1.2, .74, .39), dark);
  mesh.quad(at(-1.2, .70, -.39), at(-1.2, .74, -.39), at(1.2, .74, -.39), at(1.2, .70, -.39), dark);
  for (const u of [-1.05, 1.05]) for (const t of [-.30, .30]) {
    mesh.beam(at(u, 0, t), at(u, .72, t), .032, .032, 4, dark);
  }
  for (const side of [-1, 1]) {
    const bt = side * .82;
    mesh.quad(at(-1.15, .44, bt - .17), at(1.15, .44, bt - .17), at(1.15, .44, bt + .17),
      at(-1.15, .44, bt + .17), bench);
    mesh.quad(at(-1.15, .40, bt + .17), at(1.15, .40, bt + .17), at(1.15, .44, bt + .17),
      at(-1.15, .44, bt + .17), dark);
    for (const u of [-.95, .95]) for (const t of [bt - .10, bt + .10]) {
      mesh.beam(at(u, 0, t), at(u, .42, t), .028, .028, 3, dark);
    }
  }
  const plastic = [0xd7263d, 0x1f8a4c, 0x2b7bba, 0xffc74d];
  const hash = hash32(Math.round(x * 100), Math.round(y * 100), 7);
  for (let k = 0; k < 2; k++) {
    const side = k ? -1 : 1, u = side * 1.62, t = k ? -.24 : .24;
    const color = plastic[(hash + k) % plastic.length];
    mesh.quad(at(u - .21, .43, t - .21), at(u + .21, .43, t - .21),
      at(u + .21, .43, t + .21), at(u - .21, .43, t + .21), color);
    mesh.quad(at(u + side * .20, .44, t - .20), at(u + side * .22, .88, t - .20),
      at(u + side * .22, .88, t + .20), at(u + side * .20, .44, t + .20), color);
    for (const du of [-.16, .16]) for (const dt of [-.16, .16]) {
      mesh.beam(at(u + du, 0, t + dt), at(u + du, .43, t + dt), .022, .022, 3, color);
    }
  }
}

function treeMesh(solid, glow, [x, y, h, height, width, style]) {
  const z = -y, radius = width / 2, bough = height - 2;
  const points = style ? 12 : 14;
  const base = (t, j) => {
    const a = j / points * TAU + t * (style ? .72 : .08);
    const r = radius * (1 - t);
    return [x + Math.cos(a) * r, h + 1 + t * (bough - 1), z + Math.sin(a) * r];
  };
  solid.cylinder(x, h, z, 1.25, radius * .91, radius * .91, 16, 0x213a31);
  for (let j = 0; j < points; j++) {
    strip(solid, t => base(t, j), 8, .044, style ? 0x26374a : 0x2d4d36);
    for (let i = 0; i < 34; i++) bulb(glow, base(i / 34, j), .102, style && j % 3 === 0 ? 0x99ccff : WARM[j % 3]);
  }
  for (let ring = 1; ring < 10; ring++) {
    const t = ring / 11, r = radius * (1 - t);
    for (let i = 0; i < 42; i++) {
      const a = (i / 42 + ring * .039) * TAU;
      bulb(glow, [x + r * Math.cos(a), h + 1 + t * (bough - 1) + .25 * Math.sin(3 * a), z + r * Math.sin(a)],
        .091, i % 5 === 0 ? (style ? 0x8dbdff : 0xed6255) : WARM[ring % 3]);
    }
  }
  for (const angle of [0, Math.PI / 2]) {
    const centre = [x, h + height - 1.15, z];
    const at = (a, r) => [x + Math.cos(angle) * Math.sin(a) * r, centre[1] + Math.cos(a) * r,
      z + Math.sin(angle) * Math.sin(a) * r];
    for (let i = 0; i < 10; i++) {
      const a = at(i * TAU / 10, i % 2 ? .46 : 1.15);
      const b = at((i + 1) * TAU / 10, i % 2 ? 1.15 : .46);
      if (i % 2 === 0) solid.tri(centre, a, b, 0xbe943f);
      for (let j = 0; j < 5; j++) bulb(glow, a.map((v, k) => v + (b[k] - v) * j / 5), .082, WARM[0]);
    }
  }
}

function pane(glow, [x, y, h, angle, width, height]) {
  const w = width * .28, dx = Math.sin(angle) * w, dz = Math.cos(angle) * w;
  const bottom = h + .19 * height, top = h + .74 * height;
  for (const [a, b] of [[-1, -.06], [.06, 1]]) {
    glow.quad([x + dx * a, bottom, -y + dz * a], [x + dx * b, bottom, -y + dz * b],
      [x + dx * b, top, -y + dz * b], [x + dx * a, top, -y + dz * a], 0xffb762);
  }
}

function petal(solid, [x, y, z, v]) {
  const a = v * TAU, r = .022 + v * .032;
  const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
  const h = z + .094;
  solid.quad([x - dx, h, -y + dy], [x - dy * .5, h, -y - dx * .5],
    [x + dx, h + .006, -y - dy], [x + dy * .6, h, -y + dx * .6], PETALS[Math.floor(v * PETALS.length)]);
}

export function scenery(data, mask) {
  const solid = new Mesh(), glow = new Mesh(), smoke = [];
  function add(name, draw, required) {
    const rows = data[name];
    for (let i = 0; rows && i < rows.length; i += ROW[name]) {
      if (mask & (required ?? rows[i])) draw(rows.subarray(i, i + ROW[name]));
    }
  }
  add('spans', row => spanMeshes(solid, glow, row));
  add('pots', row => potMesh(solid, row));
  add('stalls', row => stallMesh(solid, glow, smoke, row));
  add('tables', row => tableMesh(solid, row));
  add('trees', row => treeMesh(solid, glow, row), EVENT.christmas);
  add('panes', row => pane(glow, row), EVENT.christmas);
  add('petals', row => petal(solid, row), EVENT.bloom);
  return { solid, glow, smoke };
}
