import { cathedralRanges } from './w345-r18.js';
import { archCurve, portal, series } from '../geometry.js';
import { archBay, cross } from './structures.js';
import { Masonry } from './w240-masonry.js';

function westFront(g, tier) {
  const z = 20.86, x = -.7;
  const profile = [[-6.1, 0], [4.1, 0], [4.1, 11.6], [3.3, 11.9], [2.4, 12.62],
    [1.35, 14.3], [0, 15.06], [-1.4, 14.95], [-2.77, 14.19], [-3.7, 12.6], [-6.1, 11.6]];
  g.profile('redStone', profile, z + .02, .38);
  // The alfiz is flanked by two stepped sandstone buttresses.
  for (const u of [x - 3.4, x + 3.4]) {
    g.box('redStone', u, -1.65, z + .31, .82, 7.65, 1.18);
    g.box('redStone', u, 6, z + .19, .62, 5.85, .96);
  }
  g.box('redStone', x, -.62, z, 6.05, 6.62, .68);
  portal(g, 'redStone', 'dark', x, -.65, z + .37, 3.65, 2.19, 2.45, true, .23);
  if (tier < 2) {
    const trim = archCurve(4.62, 2.85, true, tier === 0 ? 14 : 8);
    g.chain('redStone', [
      [x - 2.31, -.65, z + .52], ...trim.map(([u, v]) => [x + u, 1.59 + v, z + .52]),
      [x + 2.31, -.65, z + .52],
    ], .19, .22);
    g.box('redStone', x, 5.58, z + .28, 6.38, .32, .94);
    for (const u of series(6, x - 2.25, .9)) g.box('redStone', u, 5.36, z + .63, .21, .24, .20);
  }
  // The Baroque gable has a plain oculus with a dressed surround.
  const oculus = (radius, offset) => series(tier === 2 ? 10 : 24, 0, 2 * Math.PI / (tier === 2 ? 10 : 24))
    .map(a => [x + radius * Math.cos(a), 10.77 + radius * Math.sin(a), z + offset]);
  g.profile('redStone', oculus(1.02, 0).map(([u, v]) => [u, v]), z + .19, .10);
  g.profile('dark', oculus(.76, 0).map(([u, v]) => [u, v]), z + .295, .035);
  cross(g, 'redStone', -1.02, 14.95, z - .13, 1.05);
}

function bellTower(g, tier) {
  const x = 9.02, z = 15.70, w = 9.1, d = 8.0;
  // The masonry shaft carries the whitewashed Baroque bell chamber.
  g.box('redStone', x, -3.2, z, w, 20.6, d);
  for (const y of [6.8, 12.7, 17.14, 21.05]) g.box('redStone', x, y, z, w + .23, .33, d + .23);
  const faces = [
    [x, z + d / 2 - .45, w, 0], [x, z - d / 2 + .45, w, Math.PI],
    [x + w / 2 - .45, z, d - 1.8, Math.PI / 2], [x - w / 2 + .45, z, d - 1.8, -Math.PI / 2],
  ];
  for (const [u, v, width, yaw] of faces) {
    archBay(g, 'white', { x: u, z: v, width, depth: .9, base: 17.4,
      span: 2.78, spring: 1.58, rise: .82, top: 3.75, yaw });
  }
  g.lathe('redStone', x, 18.62, z, [[.75, 0], [.69, .18], [.54, .34], [.48, 1.05], [.18, 1.24], [0, 1.24]],
    [16, 10, 8][tier]);
  g.box('white', x, 21.38, z, w - .2, .37, d - .19);
  g.lathe('white', x, 21.72, z, [[2.78, 0], [2.17, .45], [1.63, 1.18], [.96, 1.91],
    [.42, 2.31], [0, 2.41]], [20, 12, 8][tier]);
  cross(g, 'redStone', x, 24.05, z, .92);
  if (tier < 2) {
    const clock = radius => series(20, 0, Math.PI / 10)
      .map(a => [x + radius * Math.cos(a), 15.53 + radius * Math.sin(a)]);
    g.profile('redStone', clock(1.03), z + d / 2 + .035, .12);
    g.profile('white', clock(.85), z + d / 2 + .17, .04);
    g.beam('dark', [x, 15.53, z + d / 2 + .23], [x - .35, 15.98, z + d / 2 + .23], .055);
    g.beam('dark', [x, 15.53, z + d / 2 + .23], [x + .52, 15.48, z + d / 2 + .23], .045);
  }
  for (const zSide of [-1, 1]) for (const xSide of [-1, 1]) {
    g.box('redStone', x + xSide * (w / 2 - .36), 7.13, z + zSide * (d / 2 - .36), .74, 10.1, .74);
  }
}

export function silvesCathedral(g, { parts }, tier) {
  const stone = new Masonry(g), trace = parts.main.rings[0];
  cathedralRanges(stone,trace,tier);
  g.box('redStone', -11.2, -.6, 18.12, 8.05, 11.95, 6.34);
  g.box('redStone', -11.2, 11.31, 18.12, 8.11, .26, 6.4);

  // Three chapels form the east end. The central polygon follows the mapped apse.
  const apse = trace.slice(17, 21);
  const head = [[7.71, -15.0], ...apse, [-7.05, -15.0]];
  stone.solid('redStone', head, () => 8.0, 12.65);
  stone.hip('tile', -.2, 12.65, -19.32, 13.0, 10.0, 3.2, .4);
  stone.hip('tile', -10.0, 8.19, -17.14, 5.0, 8.58, 1.82, .56);
  stone.hip('tile', 9.01, 8.19, -17.14, 2.6, 5.15, 1.5, .6);
  stone.finish();

  westFront(g, tier);
  bellTower(g, tier);
  // The Porta do Sol frame and landing project by less than a metre.
  g.box('white', 16.56, -2.52, 4.65, .58, 6.55, 6.30);
  g.box('redStone', 16.45, -2.44, 4.65, 1.04, 4.65, 3.14);
  g.profile('dark', [[-1.11, -2.42], [1.11, -2.42], [1.11, 1.18], [.73, 1.63],
    [-.73, 1.63], [-1.11, 1.18]], 4.65, .095, Math.PI / 2, 17.03);
  g.box('redStone', 16.98, 2.2, 4.65, .57, .41, 3.77);
  if (tier < 2) {
    for (const [z, x] of [[-12.5, 10.25], [-5.7, 16.42], [11.0, 16.0]]) {
      g.box('redStone', x, -2.65, z, .85, 9.11, .78);
    }
    for (const [z, x] of [[-13, -15.23], [-3.4, -15.24], [6.3, -11.68]]) {
      g.box('redStone', x, -.25, z, .92, 7.12, .68);
    }
  }
}
