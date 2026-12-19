import { bands, quad } from './geometry.js';
import { frontOf } from './wave8-geometry.js';
import { circularRing, footing, frontAt, grade, pitched, wallTrace } from './w233-geometry.js';

const capitals = {
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6],
  E: [7, 4, 6, 4, 7], I: [7, 2, 2, 2, 7], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5],
  N: [5, 7, 7, 7, 5], O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4], Q: [2, 5, 5, 7, 3],
  R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7],
};

function engraving(g, face, text, y, size, offset) {
  const width = (text.length * 4 - 1) * size;
  for (const [i, letter] of [...text].entries()) {
    capitals[letter]?.forEach((bits, row) => {
      for (let col = 0; col < 3; col++) {
        if (!(bits & (4 >> col))) continue;
        const x = (i * 4 + col) * size - width / 2, h = y + (4 - row) * size;
        quad(g, 'granite', face.point(x, h, offset), face.point(x + size, h, offset),
          face.point(x + size, h + size, offset), face.point(x, h + size, offset));
      }
    });
  }
}

function cross(g, part) {
  const [x, z] = part.at, y = grade(g, part);
  const face = frontOf(g, part, { x, z, w: 1.65, yaw: -2.31 });
  const bottom = footing(g, part);
  g.box('granite', x, bottom, z, 2.45, y + .24 - bottom, 2.39, -2.31);
  g.cylinder('granite', x, y + .20, z, 1.14, 3.32, 8, .70, -2.31 + Math.PI / 8);
  g.cylinder('granite', x, y + 3.48, z, .77, .22, 8, .80, -2.31 + Math.PI / 8);
  face.box('white', 0, y + 3.69, .35, 1.72, .29, 0);
  face.box('white', 0, y + 4.64, 1.29, .30, .29, 0);
  face.box('white', 0, y + .48, 1.60, 1.47, .12, 1.00);
  if (!g.detail) return;
  face.box('granite', 0, y + 1.64, .19, .18, .025, 1.071);
  engraving(g, face, 'CABO DA ROCA', y + 1.39, .027, 1.066);
  if (g.detail === 2) {
    engraving(g, face, 'AQUI ONDE A TERRA', y + 1.20, .018, 1.066);
    engraving(g, face, 'SE ACABA E O MAR', y + 1.06, .018, 1.066);
    engraving(g, face, 'COMECA', y + .92, .018, 1.066);
    engraving(g, face, 'LUIS DE CAMOES', y + .71, .019, 1.066);
  }
}

function lantern(g, part) {
  const [x, z] = part.at, y = grade(g, part), bottom = footing(g, part);
  pitched(g, part, 'white', 'white', bottom, y + 16.97, 0);
  bands(g, part, 'white', [y + 15.32, y + 16.55], .28);
  g.box('white', x, y + 16.62, z, 7.18, .44, 6.63);
  g.cylinder('white', x, y + 17.04, z, 2.28, .53, 12, .89);
  g.cylinder('red', x, y + 17.54, z, 1.89, .23, 12);
  g.cylinder('glass', x, y + 17.76, z, 1.71, 2.34, 12);
  g.cylinder('red', x, y + 20.09, z, 1.92, .21, 12);
  g.cylinder('red', x, y + 20.29, z, 1.84, .66, 12, .74);
  g.cylinder('red', x, y + 20.95, z, 1.36, .64, 12, .38);
  g.cylinder('red', x, y + 21.59, z, .52, .23, 12, .42);
  g.cylinder('red', x, y + 21.81, z, .17, .19, 12, .42);
  if (!g.detail) return;
  for (const [px, pz] of circularRing(x, z, 1.72, 12)) g.box('red', px, y + 17.73, pz, .082, 2.38, .082);
  const guard = circularRing(x, z, 2.16, g.detail === 2 ? 16 : 8);
  g.chain('red', [...guard, guard[0]].map(([px, pz]) => [px, y + 18.21, pz]), .067);
  for (const [px, pz] of guard) g.box('red', px, y + 17.52, pz, .059, .72, .059);
  for (const index of [0, 1, 2, 3]) {
    const front = frontAt(g, part, index);
    for (const h of [7.0, 11.6]) {
      front.box('white', 0, y + h - .18, 1.06, 1.58, .24, .12);
      front.box('glass', 0, y + h, .67, 1.19, .09, .27);
    }
  }
}

function keepers(g, part) {
  const y = grade(g, part), central = part.role === 'house';
  pitched(g, part, 'white', 'tile', footing(g, part), y + (central ? 4.46 : 3.62), central ? 1.87 : 1.34);
  if (!g.detail) return;
  for (const [i, point] of part.points[0].entries()) {
    const front = frontAt(g, part, i);
    if (front.w < 3) continue;
    const count = Math.max(1, Math.round(front.w / (g.detail === 2 ? 3.6 : 5.2)));
    for (let k = 0; k < count; k++) {
      const u = ((k + .5) / count - .5) * front.w;
      const door = i === 0 && k === Math.floor(count / 2);
      front.box('tile', u, y + (door ? .05 : 1.22), door ? 1.18 : 1.05, door ? 2.35 : 1.39, .15, .12);
      front.box('glass', u, y + (door ? .08 : 1.36), door ? .89 : .76, door ? 2.03 : 1.06, .08, .23);
    }
    if (g.detail === 2) g.box('white', point[0], y + 3.36, point[1], .23, .42, .23);
  }
  if (!central) {
    const [x, z] = part.at;
    g.box('white', x + .85, y + 3.98, z - .35, .63, 1.02, .59);
  }
}

export function roca(g, parts) {
  for (const part of parts) {
    if (part.role === 'tower') lantern(g, part);
    else if (part.role === 'memorial') cross(g, part);
    else if (part.role === 'viewpoint-wall') {
      const line = g.geographicElevation ? part.line : part.line.map(([x, z]) => [x, z, 0]);
      wallTrace(g, line, 'granite', .58, .83, .78);
      wallTrace(g, line, 'granite', .65, .94, -.80);
    } else keepers(g, part);
  }
}
