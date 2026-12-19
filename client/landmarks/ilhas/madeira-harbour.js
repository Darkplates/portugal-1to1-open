import { harbour } from './madeira-survey.js';
import { emit } from './mesh.js';

const mix = (a, b, t) => a + (b - a) * t;
const pointBetween = (a, b, t) => a.map((value, i) => mix(value, b[i], t));

function quads(g, material, faces) {
  const positions = [], uv = [];
  for (const [a, ...rest] of faces) {
    for (let i = 1; i < rest.length; i++) for (const p of [a, rest[i - 1], rest[i]]) {
      positions.push(...p);
      uv.push((p[0] + p[2]) / 4, p[1] / 4 + p[2] / 8);
    }
  }
  return emit(g, material, positions, uv);
}

function pavedDeck(g, name, [a, b, c, d], footing, material = 'basalt') {
  const edges = [a, b, c, d];
  const faces = [edges];
  for (let i = 0; i < edges.length; i++) {
    const p = edges[i], q = edges[(i + 1) % edges.length];
    faces.push([q, p, [p[0], footing[i], p[2]], [q[0], footing[(i + 1) % edges.length], q[2]]]);
  }
  quads(g, material, faces).name = name;
}

function fishingBoats(g, boats, tier) {
  const hulls = { red: [], blue: [], white: [], yellow: [], basalt: [] };
  for (const [x, y, z, yaw, length, color] of boats) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const point = (station, beam, h) => [x + c * station + s * beam, y + h, z - s * station + c * beam];
    const profiles = [
      [-.50, .025, 1.01, .39], [-.36, .116, .78, .08], [.06, .147, .68, .04],
      [.35, .117, .72, .13], [.50, .058, .79, .33],
    ].map(([station, beam, sheer, keel]) => {
      const section = station * length, width = beam * length;
      return [
        point(section, 0, keel), point(section, -width * .94, sheer - .085),
        point(section, -width, sheer), point(section, width, sheer), point(section, width * .94, sheer - .085),
        point(section, -width * .71, mix(keel, sheer, .48)), point(section, width * .71, mix(keel, sheer, .48)),
      ];
    });
    for (let i = 1; i < profiles.length; i++) {
      const a = profiles[i - 1], b = profiles[i];
      for (const edge of [0, 1, 3, 4]) {
        const next = (edge + 1) % 5;
        const material = edge === 1 || edge === 3 ? (color === 'white' ? 'blue' : 'white') : color;
        hulls[material].push([a[edge], a[next], b[next], b[edge]]);
      }
      hulls[color].push([a[2], a[5], b[5], b[2]], [a[6], a[3], b[3], b[6]]);
      hulls.basalt.push([a[5], a[6], b[6], b[5]]);
    }
    const a = profiles[0], b = profiles.at(-1);
    hulls[color].push([a[0], a[4], a[3], a[2], a[1]], [b[0], b[1], b[2], b[3], b[4]]);
    if (tier === 0) {
      for (const offset of [-.24, .12]) {
        const [x0, h, z0] = point(length * offset, 0, .53);
        g.box(color === 'white' ? 'blue' : 'white', x0, h, z0, .31, .12, length * .21, yaw);
      }
    }
  }
  for (const [material, faces] of Object.entries(hulls)) {
    const mesh = quads(g, material, faces);
    if (mesh) mesh.name = 'harbour: xavelha ' + material;
  }
}

export function madeiraHarbour(g, layout, entry, tier) {
  const [e, n] = harbour.anchor;
  const local = ([x, y, h]) => [x - e, h, n - y];
  const ramp = harbour.ramp.map(local);
  const [a, b, c, d] = ramp;
  pavedDeck(g, 'harbour: slipway', [a, c, d, b], [1.40, -1.25, -1.25, 1.40], 'slipway');
  // The mapped seawall follows the neighbouring bay. Only the two edges of
  // the slipway need kerbs, leaving the water-facing entrance open.
  for (const [p, q] of [[a, c], [b, d]]) {
    g.beam('white', [p[0], p[1] + .13, p[2]], [q[0], q[1] + .13, q[2]], .45, .29);
  }
  const transverseJoints = [];
  const rampPoint = (u, v, lift = 0) => {
    const [x, y, z] = pointBetween(pointBetween(a, b, u), pointBetween(c, d, u), v);
    return [x, y + lift, z];
  };
  for (const v of [.15, .29, .43, .57, .71, .85]) {
    transverseJoints.push([rampPoint(.06, v, .016), rampPoint(.06, v + .011, .016),
      rampPoint(.94, v + .011, .016), rampPoint(.94, v, .016)]);
  }
  quads(g, 'basalt', transverseJoints).name = 'harbour: slipway joints';

  const terrace = harbour.terrace.map(([x, y]) => local([x, y, harbour.lookoutHeight]));
  pavedDeck(g, 'harbour: Churchill terrace', terrace, [19.9, 20.7, 18.6, 17.8]);
  for (const [i, j] of [[0, 1], [3, 0], [1, 2]]) {
    const p = terrace[i], q = terrace[j];
    g.beam('basalt', [p[0], p[1] + .42, p[2]], [q[0], q[1] + .42, q[2]], .30, .68);
    g.beam('white', [p[0], p[1] + .87, p[2]], [q[0], q[1] + .87, q[2]], .34, .12);
  }
  if (tier < 2) {
    for (const t of [.22, .76]) {
      const [p, q] = [terrace[0], terrace[3]];
      g.box('white', mix(p[0], q[0], t) + 1.18, p[1], mix(p[2], q[2], t), .66, .44, 1.65);
    }
  }

  const slipwayYaw = Math.atan2(a[2] - c[2], c[0] - a[0]);
  const hauled = [[.19, .43, 5.7, 'red'], [.50, .32, 6.1, 'yellow'], [.80, .49, 5.8, 'blue']]
    .map(([u, v, length, color], i) => [
      ...rampPoint(u, v, .12), slipwayYaw + (i - 1.5) * .05, length, color,
    ]);
  const afloat = [
    [-16452.0, -22424.5, .10, -.29, 6.4, 'blue'], [-16419.5, -22422.4, .10, 1.84, 6.2, 'red'],
    [-16431.7, -22439.6, .10, .73, 5.6, 'yellow'], [-16399.4, -22417.6, .10, 1.42, 5.2, 'white'],
    [-16408.2, -22446.3, .10, .36, 6.7, 'red'], [-16430.9, -22463.2, .10, -.64, 5.4, 'white'],
  ].map(([x, y, h, yaw, length, color]) => [...local([x, y, h]), yaw, length, color]);
  fishingBoats(g, tier === 2 ? [...hauled.slice(0, 2), ...afloat.slice(0, 2)] : [...hauled, ...afloat], tier);
}
