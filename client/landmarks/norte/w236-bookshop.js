import { archCurve } from '../geometry.js';
import { prism, quad, surfacePart, triangle } from './geometry.js';
import { triangulateRings } from '../../ground/polygons.js';

function paintedShape(g, material, points, z) {
  const { points: vertices, indices } = triangulateRings([points.flat()]);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(j => [...vertices[j], z]);
    triangle(g, material, a, b, c);
  }
}

function window(g, { x, y, z, width, spring, rise, frame, tier, pointed = true }) {
  const outline = [[x - width / 2, y],
    ...archCurve(width, rise, pointed, [12, 8, 4][tier]).map(([u, v]) => [x + u, y + spring + v]),
    [x + width / 2, y]];
  paintedShape(g, 'dark', outline, z);
  const rail = p => [p[0], p[1], z + .036];
  g.chain('white', outline.map(rail), frame, .14);
  g.beam('white', rail(outline[0]), rail(outline.at(-1)), frame, .14);
  if (tier < 2) {
    g.box('white', x, y, z + .047, .082, spring + rise * .81, .10);
    g.box('white', x, y + spring * .68, z + .047, width, .071, .09);
  }
}

const glyphs = {
  L: [[[0, 1], [0, 0], [.65, 0]]],
  E: [[[.65, 1], [0, 1], [0, 0], [.65, 0]], [[0, .52], [.55, .52]]],
  O: [[[.15, 0], [.50, 0], [.65, .15], [.65, .85], [.50, 1], [.15, 1], [0, .85], [0, .15], [.15, 0]]],
  '&': [[[.66, 0], [0, .73], [.15, 1], [.46, 1], [.55, .75], [0, .27], [.15, 0], [.43, .04], [.65, .42]]],
  I: [[[.32, 0], [.32, 1]], [[.14, 0], [.5, 0]], [[.14, 1], [.5, 1]]],
  R: [[[0, 0], [0, 1], [.5, 1], [.65, .83], [.65, .65], [.5, .52], [0, .52]], [[.28, .52], [.67, 0]]],
  M: [[[0, 0], [0, 1], [.33, .42], [.65, 1], [.65, 0]]],
  Ã: [[[0, 0], [.28, 1], [.37, 1], [.65, 0]], [[.13, .41], [.52, .41]],
    [[.11, 1.16], [.23, 1.26], [.43, 1.16], [.55, 1.25]]],
};

function inscription(g, x, y, z, width) {
  const text = 'LELLO & IRMÃO';
  const advance = width / text.length;
  for (const [i, letter] of [...text].entries()) {
    for (const path of glyphs[letter] ?? []) {
      const points = path.map(([u, v]) =>
        [x - width * .5 + advance * (i + .16 + u), y + v * .32]);
      for (let j = 1; j < points.length; j++) {
        const [ax, ay] = points[j - 1], [bx, by] = points[j];
        const scale = .017 / Math.hypot(bx - ax, by - ay);
        const dx = (by - ay) * scale, dy = (ax - bx) * scale;
        quad(g, 'dark', [ax + dx, ay + dy, z], [bx + dx, by + dy, z],
          [bx - dx, by - dy, z], [ax - dx, ay - dy, z]);
      }
    }
  }
}

function allegory(g, x, y, z, side) {
  const at = (points) => points.map(([u, v]) => [x + u * side, y + v]);
  // Flat painted silhouettes, modelled as original pigment shapes in the
  // panels. The Art figure carries a palette, Science an open book.
  paintedShape(g, 'tile', at([[-.27, .12], [-.19, .49], [-.24, 1.05], [-.13, 1.36],
    [.04, 1.44], [.20, 1.22], [.16, .79], [.32, .19], [.13, 0], [-.19, -.04]]), z);
  paintedShape(g, 'red', at([[-.16, 1.27], [.08, 1.39], [.14, 1], [.04, .74], [.20, .14],
    [-.09, .11], [-.07, .71], [-.19, .96]]), z + .005);
  paintedShape(g, 'dark', at([[-.14, 1.36], [-.19, 1.56], [-.13, 1.78], [.07, 1.81],
    [.18, 1.66], [.10, 1.44], [.15, 1.35]]), z + .008);
  paintedShape(g, 'white', at([[-.10, 1.43], [-.11, 1.61], [-.04, 1.70], [.08, 1.64], [.09, 1.43]]), z + .012);
  paintedShape(g, 'tile', at([[.04, 1.27], [.15, 1.31], [.28, 1.03], [.39, 1.08],
    [.41, .98], [.24, .93], [.11, 1.04]]), z + .018);
  const prop = side > 0
    ? [[.26, 1.08], [.39, 1.04], [.51, 1.12], [.51, 1.27], [.38, 1.18], [.26, 1.25]]
    : [[.27, .98], [.31, .87], [.48, .90], [.51, 1.07], [.45, 1.16], [.32, 1.12]];
  paintedShape(g, 'dark', at(prop), z + .025);
  for (const dir of [-1, 1]) {
    const u = x + dir * .28;
    g.chain('tile', [[u, y + .14, z], [u + dir * .14, y + .55, z],
      [u + dir * .18, y + 1.26, z], [u + dir * .11, y + 1.91, z]], .031);
  }
}

function hip(g, ring, y) {
  const points = ring.map(([x, z]) => [x, y, z]);
  const midpoint = (a, b, t) => [
    (points[a][0] + points[b][0]) / 2, y + 2.0, (points[a][2] + points[b][2]) / 2 + t,
  ];
  points.push(midpoint(0, 1, 2.7), midpoint(2, 3, -2.7));
  g.facets(points, [['tile', 0, 1, 4], ['tile', 1, 2, 5, 4], ['tile', 2, 3, 5], ['tile', 3, 0, 4, 5]]);
}

export function lelloFacade(g, { parts, facade, entry }, _, tier) {
  const ring = parts.building.rings[0];
  const [x, z, width] = facade;
  const y = entry;
  const wallTop = y + 10.77;
  prism(g, 'white', parts.building.rings, parts.building.foot, wallTop);
  hip(g, ring, wallTop);
  const front = z + .12;
  g.box('white', x, y + .08, front - .13, width * .98, wallTop - y - .08, .30);
  const shoulders = [[.50, 12.02], [.32, 12.02], [.32, 12.27], [.24, 12.27],
    [.24, 12.57], [.16, 12.57], [.16, 12.88], [.09, 12.88], [.09, 13.17]];
  const outline = [[x - width / 2, wallTop - .08],
    ...shoulders.map(([u, h]) => [x - u * width, y + h]), [x, y + 13.45],
    ...shoulders.slice().reverse().map(([u, h]) => [x + u * width, y + h]),
    [x + width / 2, wallTop - .08]];
  g.profile('white', outline, front, .26).name = 'Stepped Neo-Gothic crown';
  for (const side of [-1, 0, 1]) {
    const px = x + side * width * .46;
    const top = y + (side ? 12.29 : 14.45);
    g.box('white', px, side ? y : y + 10.49, front + .075, .23, side ? 12.31 : 3.64, .31);
    g.cylinder('white', px, top, front + .10, .22, .82, tier === 0 ? 8 : 4, .03);
  }
  surfacePart(g, 'Tudor arch and central lancet', () => {
    window(g, { x, y: y + .06, z: front + .029, width: width * .86,
      spring: 2.85, rise: .94, frame: .17, tier, pointed: false });
    window(g, { x, y: y + 6.26, z: front + .035, width: width * .39,
      spring: 2.71, rise: 1.53, frame: .15, tier });
    for (const side of [-1, 1]) {
      const u = x + side * width * .255;
      const foot = y + 6.34;
      if (tier === 2) {
        paintedShape(g, 'dark', [[u - .25, foot], [u - .25, foot + 2.03],
          [u, foot + 2.51], [u + .25, foot + 2.03], [u + .25, foot]], front + .034);
      } else {
        window(g, { x: u, y: foot, z: front + .034, width: .54, spring: 2.03,
          rise: .48, frame: .10, tier });
      }
    }
  });
  g.box('white', x, y + 4.07, front + .073, width * .93, .61, .22);
  g.box('dark', x, y + 3.96, front + .196, width * .91, .062, .05);
  g.box('dark', x, y + 4.69, front + .196, width * .91, .062, .05);
  if (tier === 2) return;
  // Ember r8: white cornice under the stepped crown, colonnettes
  // flanking the central lancet, a sill ledge under the three
  // lancets and the entrance threshold step. The far tier keeps
  // its Round 32 budget, so these stay at the nearer tiers.
  g.box('white', x, wallTop - .38, front + .02, width * .99, .34, .3);
  for (const side of [-1, 1])
    g.box('white', x + side * width * .21, y + 6.3, front + .06, .16, 4.15, .22);
  g.box('white', x, y + 6.08, front + .05, width * .5, .2, .22);
  g.box('white', x, y - .32, front + .06, width * .7, .3, .26);
  // Ember r8: dark sills under the side lancets and a dentil row
  // under the cornice at the near tier.
  for (const side of [-1, 1])
    g.box('dark', x + side * width * .255, y + 6.18, front + .05, .85, .18, .2);
  if (tier === 0) for (let i = -4; i <= 4; i++)
    g.box('white', x + i * .58, wallTop - .78, front + .04, .24, .3, .24);
  if (tier === 0) for (const side of [-1, 1])
    g.box('white', x + side * width * .46, y + 10.2, front + .1, .4, .3, .3);
  // Ember s0 r60: white pinnacle blocks on the stepped crown
  // shoulders, a dentil row under the lancet sill ledge, jamb
  // strips flanking the entrance arch and the side lancets
  // (near tier only; the far tier keeps its Round 32 budget).
  if (tier === 0) {
    for (const side of [-1, 1]) {
      g.box('white', x + side * width * .32, y + 12.17, front + .08, .18, .6, .22);
      g.box('white', x + side * width * .16, y + 12.78, front + .08, .18, .6, .22);
      g.box('white', x + side * width * .45, y + .06, front + .05, .18, 2.85, .2);
      g.box('white', x + side * width * .255 - .35, y + 6.34, front + .05, .14, 2.03, .18);
      g.box('white', x + side * width * .255 + .35, y + 6.34, front + .05, .14, 2.03, .18);
    }
    for (let i = -3; i <= 3; i++)
      g.box('white', x + i * .58, y + 5.78, front + .04, .24, .3, .2);
  }
  for (const side of [-1, 1]) {
    const px = x + side * width * .123;
    g.box('white', px, y + .1, front + .086, .071, 2.58, .08);
    g.box('dark', x + side * .51, y + .10, front + .10, .04, 1.90, .10);
    g.box('white', x + side * width * .352, y + 6.57, front + .04, .94, 2.34, .05);
    if (tier !== 0) continue;
    surfacePart(g, side < 0 ? 'Painted Art' : 'Painted Science',
      () => allegory(g, x + side * width * .35, y + 6.80, front + .077, side));
  }
  if (tier === 0) {
    inscription(g, x, y + 4.19, front + .184, width * .74);
    for (let i = -4; i <= 4; i++) {
      const u = x + i * .58;
      const h = Math.abs(i) < 3 ? 12.80 - .22 * Math.abs(i) : 11.96;
      g.chain('white', [[u - .16, y + h - .72, front + .11], [u, y + h - .43, front + .145],
        [u + .16, y + h - .72, front + .11]], .075);
      quad(g, 'dark', [u - .06, y + h - .52, front + .154], [u + .06, y + h - .52, front + .154],
        [u + .05, y + h - .74, front + .154], [u - .05, y + h - .74, front + .154]);
    }
  }
}
