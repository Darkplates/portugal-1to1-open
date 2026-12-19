import { emit, footprint } from './mesh.js';

const GATE_X = -1.25, GATE_Z = 37.38;
const FLOOR = .36, GALLERY = 3.72, EAVE = 8.55;

function wall(g, a, b, base, height, material = 'white', depth = .34) {
  const [x, z] = a, [u, v] = b;
  g.box(material, (x + u) / 2, base, (z + v) / 2, Math.hypot(u - x, v - z), height, depth,
    -Math.atan2(v - z, u - x));
}

function exterior(g, outer, tier, fine) {
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    const throat = a[1] > 37 && b[1] > 37 && Math.abs(a[0]) < 5 && Math.abs(b[0]) < 5;
    wall(g, a, b, throat ? 3.95 : -3.4, throat ? EAVE - 3.95 : EAVE + 3.4);
    if (tier === 2 || length < 9) continue;
    const nx = -dz / length, nz = dx / length;
    const offset = p => [p[0] + nx * .20, p[1] + nz * .20];
    for (const [bottom, height] of [[.62, 1.50], [4.25, 1.85]]) {
      const bays = Math.round(length / 3.6), width = length / bays;
      for (let j = 0; j < bays; j++) {
        const start = (j + .13) / bays, end = (j + .87) / bays;
        const p = offset([a[0] + dx * start, a[1] + dz * start]);
        const q = offset([a[0] + dx * end, a[1] + dz * end]);
        wall(g, p, q, bottom, height, 'dark', .09);
        if (tier === 0) {
          wall(g, p, q, bottom - .15, .16, 'white', .20);
          if (fine) {
            const x = (p[0] + q[0]) / 2, z = (p[1] + q[1]) / 2;
            g.box('white', x, bottom, z, width < 3 ? .10 : .14, height, .14);
          }
        }
      }
    }
  }
}

function panel(g, x, y, z, width, height, tier) {
  g.box('white', x, y - .12, z - .04, width + .26, height + .25, .16);
  g.box('trim', x, y, z, width, height, .13);
  if (tier === 0) {
    // Cream reserves break up the cobalt field of the original procedural tile.
    for (const side of [-1, 1]) {
      g.box('white', x + side * (width / 2 - .09), y + .09, z + .08, .045, height - .18, .025);
      g.box('white', x, y + height / 2 + side * (height / 2 - .09), z + .08, width - .18, .045, .025);
    }
  }
}

function front(g, tier) {
  // Split the front of the stair block into piers and a recessed
  // tripartite light. The original surveyed volume contains the returns.
  g.box('white', 13.2, 7.75, 31.28, 8.6, 6.25, 9.26);
  g.box('white', 13.2, 7.75, 36.32, 8.6, 2.59, .82);
  for (const x of [10.01,16.39]) g.box('white', x, 10.34, 36.32, 2.22, 1.66, .82);
  g.box('white', 13.2, 12, 36.32, 8.6, 1.66, .82);
  g.box('white', 13.2, 13.66, 36.29, 8.6, .34, .78);
  g.box('dark', 13.2, 10.35, 36.01, 4.18, 1.64, .095);
  for (const x of [12.49,13.91]) g.box('white', x, 10.34, 36.24, .20, 1.66, .53);
  g.box('white', GATE_X, 4.12, GATE_Z + .40, 7.15, .23, 1.43);
  g.box('white', GATE_X, 4.35, GATE_Z + .32, 6.91, .20, 1.28);
  g.box('dark', GATE_X, 5.06, GATE_Z + .205, 4.95, .63, .075);
  for (const side of [-1, 1]) {
    g.box('white', GATE_X + side * 2.92, -2.40, GATE_Z + .12, .70, 6.73, .80);
    if (tier < 2) {
      panel(g, GATE_X + 1.60 * side, -.05, GATE_Z + .21, 1.34, 3.38, tier);
      g.box('white', GATE_X + 1.60 * side, 3.39, GATE_Z + .18, 1.65, .21, .22);
    }
  }
}

function court(g, opening, tier) {
  const [right, left] = opening;
  const [x0, x1] = [left[0], right[0]], z0 = -5.51, z1 = 20.25;
  const x = (x0 + x1) / 2, z = (z0 + z1) / 2, width = x1 - x0, length = z1 - z0;
  g.box('dark', x, FLOOR - .19, z, width + .20, .19, length + .15);
  for (const side of [-1, 1]) {
    const edge = x + side * width / 2;
    g.box('white', edge + side * 1.24, GALLERY - .22, z, 2.52, .22, length + 4.5);
    g.box('white', edge + side * .09, GALLERY, z, .24, .93, length);
    for (let i = 0; i <= 7; i++) {
      const p = z0 + length * i / 7;
      g.box('white', edge + side * .14, FLOOR, p, .58, GALLERY - FLOOR, .58);
      g.box('white', edge + side * .14, GALLERY + .90, p, .47, EAVE - GALLERY - .90, .47);
      if (tier === 0 && i < 7) {
        const stall = p + length / 14;
        g.box('dark', edge + side * 1.12, FLOOR, stall, 1.46, .84, 2.26);
        g.box(i % 2 ? 'tile' : 'white', edge + side * .97, FLOOR + .84, stall, 1.52, .20, 2.15);
      }
    }
  }
  for (const end of [z0, z1]) {
    g.box('white', x, GALLERY - .23, end + Math.sign(end - z) * 1.06, width + .2, .23, 2.20);
    g.box('white', x, GALLERY, end, width, .92, .22);
    for (const px of [x - width / 3, x + width / 3]) {
      g.box('white', px, FLOOR, end, .59, GALLERY - FLOOR, .59);
      g.box('white', px, GALLERY + .9, end, .48, EAVE - GALLERY - .9, .48);
    }
  }
  // A lower vestibule and a short flight meet the surveyed courtyard grade.
  for (let i = 0; i < 10; i++) {
    g.box('dark', GATE_X, -2.05, 36.55 - 1.63 * i, 4.8, .39 + .224 * i, 1.63);
  }
}

function fishHall(g, tier) {
  const width = 32, x = -3, z = -19.2;
  const floor = 1.60;
  g.box('dark', x, floor - .24, z, width, .24, 21.60);
  for (let i = 0; i < 6; i++) g.box('dark', x, FLOOR - .18, -5.75 - i * .42, 8.3, .23 * (i + 1), .43);
  g.box('white', x, 8.53, z, width, .50, 20.8);
  g.box('tile', x, 9.02, z, width - .55, .19, 20.25);
  g.box('white', x, 9.19, z, width - 2.3, .92, 3.3);
  if (tier === 2) return;
  for (const side of [-1, 1]) {
    const roofBands = [[], []];
    const wallZ = z + 1.67 * side;
    const length = width - 4.6;
    for (let i = 0; i < 12; i++) {
      const px = x + length * ((i + .5) / 12 - .5);
      g.box('dark', px, 9.40, wallZ, 1.34, .54, .09);
    }
    for (const [a, b] of [[z + 1.7 * side, z + 10 * side]]) {
      const y = 10.17, floor = 9.24, left = x - length / 2, right = x + length / 2;
      const face = [[left, y, a], [right, y, a], [right, floor, b], [left, floor, b]];
      for (const index of side > 0 ? [0, 3, 2, 0, 2, 1] : [0, 1, 2, 0, 2, 3]) {
        roofBands[0].push(...face[index]);
        roofBands[1].push(face[index][0] / 4, face[index][2] / 4);
      }
    }
    emit(g, 'tile', ...roofBands);
    for (let i = 0; i < (tier === 0 ? 6 : 3); i++) {
      const px = x - 11.5 + i * (tier === 0 ? 4.60 : 11.5);
      g.box('white', px, floor, z + side * 3.8, 3.35, .87, 1.66);
      g.box('dark', px, floor + .87, z + side * 3.8, 3.40, .12, 1.72);
    }
  }
}

export function madeiraMarket(g, { parts: [main] }, entry, tier, ctx) {
  const [outer, opening] = main.rings;
  exterior(g, outer, tier, ctx?.settings?.quality !== 'low');
  footprint(g, main, null, 'white', 0, EAVE);
  front(g, tier);
  court(g, opening, tier);
  fishHall(g, tier);
}
