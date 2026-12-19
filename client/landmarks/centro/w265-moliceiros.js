import { at } from './geometry.js';

// Station: longitudinal position, half-beam, sheer above the canal,
// and bottom of the visible side, relative to the waterline.
const HULL = [
  [-7.40, .045, 1.77, .98], [-6.91, .21, 1.47, .44],
  [-6.06, .48, .98, -.13], [-4.78, .89, .64, -.32],
  [-2.75, 1.16, .51, -.38], [0, 1.29, .46, -.39],
  [2.77, 1.14, .53, -.36], [4.78, .88, .66, -.28],
  [5.89, .58, .91, -.13], [6.79, .37, 1.36, .12],
  [7.39, .23, 1.91, .63], [7.62, .14, 2.44, 1.26],
  [7.52, .095, 2.76, 1.89], [7.27, .045, 2.85, 2.29],
];
const LIVERIES = [
  [[.53,.042,.024], [.091,.27,.15]], [[.025,.23,.38], [.64,.19,.037]],
  [[.081,.31,.16], [.52,.055,.032]], [[.42,.09,.19], [.50,.29,.048]],
  [[.069,.15,.37], [.54,.11,.038]],
];
const DARK = [.043,.031,.023], GOLD = [.82,.55,.105], IVORY = [.82,.75,.51];
const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);

function boat(g, berth, index, tier) {
  if (tier === 2) return;
  const [x, y, z, yaw, cleats] = berth;
  const f = at(g, { x, y, z, yaw });
  const [livery, accent] = LIVERIES[index];
  const top = ([x, w, y]) => [x, y, w];
  const bottom = ([x, w, , y]) => [x, y, w * .57];
  const face = (points, color, side = 1) => {
    const transformed = points.map(([x, y, z]) => f.pos([x, y, side * z]));
    if (side < 0) transformed.reverse();
    if (transformed.length === 4) g.quad('paint', ...transformed, undefined, color);
    else g.triangle('paint', ...transformed, undefined, color);
  };
  for (let i = 1; i < HULL.length; i++) {
    const a = HULL[i - 1], b = HULL[i];
    const upperA = top(a), upperB = top(b), lowerA = bottom(a), lowerB = bottom(b);
    const stripeA = mix(lowerA, upperA, .85), stripeB = mix(lowerB, upperB, .85);
    const end = i <= 3 || i >= 9;
    for (const side of [-1, 1]) {
      if (tier === undefined) {
        face([lowerA, lowerB, stripeB, stripeA], end ? accent : livery, side);
        face([stripeA, stripeB, upperB, upperA], end ? GOLD : DARK, side);
        continue;
      }
      if (!end || i === 1 || i === 13) continue;
      const panelPoint = (u, v, lift = .016) => {
        const [px, py, pz] = mix(mix(lowerA, lowerB, u), mix(stripeA, stripeB, u), v);
        return [px, py, pz + lift];
      };
      face([[.08,.16],[.92,.16],[.93,.89],[.07,.89]].map(p => panelPoint(...p)), IVORY, side);
      if (tier === 0) {
        const ink = [[.2,.25],[.8,.25],[.66,.47],[.5,.6],[.39,.53]];
        face([ink[0], ink[1], ink[2]].map(p => panelPoint(...p, .027)), livery, side);
        face([ink[0], ink[2], ink[3], ink[4]].map(p => panelPoint(...p, .027)), livery, side);
        face([[.48,.61],[.64,.69],[.51,.79],[.36,.70]].map(p => panelPoint(...p, .027)), accent, side);
      }
    }
    if (tier === undefined) {
      const flip = ([x, y, z]) => [x, y, -z];
      face([lowerA, flip(lowerA), flip(lowerB), lowerB], DARK);
      // Narrow, open boarding deck with a painted sheer above it.
      const insideA = mix(lowerA, upperA, .62), insideB = mix(lowerB, upperB, .62);
      face([insideA, insideB, flip(insideB), flip(insideA)], DARK);
    }
  }
  if (tier < 2) {
    for (const x of [-4.1, -2.52, -.95, .63, 2.21, 3.80]) {
      const w = 2.24 - .045 * x * x;
      f.box('timber', x, .29 + .012 * Math.abs(x), 0, .28, .09, w);
    }
    f.box('timber', -5.43, .48, 0, .74, .11, .96);
    f.box('timber', 5.4, .49, 0, .64, .1, .99);
  }
  if (tier === 0) {
    for (const [station, distance] of cleats) {
      f.beam('timber', [station, .64, -.91], [station, .39, -distance * .56], .032);
      f.beam('timber', [station, .39, -distance * .56], [station, .62, -distance], .032);
    }
  }
}

export function canalMoliceiros(g, site, tier) {
  site.berths.forEach((berth, i) => boat(g, berth, i, tier));
}
