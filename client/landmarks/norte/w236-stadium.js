import { prism, quad, surfacePart, triangle } from './geometry.js';

const HALF_PITCH = 44;
const HALF_ROOF = 62;
const HALF_SPAN = 101;
const roofHeight = x => 32.2 + 13.5 * (x / HALF_SPAN) ** 2 + .75 * (x / HALF_SPAN);

function grandstand(g, ring, side, y, tier) {
  const to = (x, h, z) => [side * x, y + h, z];
  const shell = (points, faces) => {
    const world = points.map(point => to(...point));
    const centre = [0, 1, 2].map(axis => world.reduce((sum, p) => sum + p[axis], 0) / world.length);
    for (const [material, ...indices] of faces) {
      const face = indices.map(i => world[i]);
      const [a, b, c] = face;
      const [u, v, w] = b.map((coordinate, i) => coordinate - a[i]);
      const [d, e, f] = c.map((coordinate, i) => coordinate - a[i]);
      const normal = [v * f - w * e, w * d - u * f, u * e - v * d];
      if (normal.reduce((sum, value, i) => sum + value * (centre[i] - a[i]), 0) > 0) face.reverse();
      if (face.length === 4) quad(g, material, ...face);
      else triangle(g, material, ...face);
    }
  };
  prism(g, 'concrete', [ring], y - 3.8, y + 1.25);
  const rows = [29, 13, 4][tier];
  const near = 37.5, back = 89;
  for (let i = 0; i < rows; i++) {
    const x = near + (i + .5) * (back - near) / rows;
    const t = (i + 1) / rows;
    const height = 1.7 + 25.1 * (t * .67 + t ** 2 * .33);
    g.box('concrete', side * x, y + height - 23 / rows - .2, 0,
      (back - near) / rows + .03, 23 / rows + .2, 121.5);
    if (tier === 2) continue;
    for (let bay = -2; bay <= 2; bay++) {
      g.box('red', side * (x + .16), y + height, bay * 24.3,
        tier === 0 ? .50 : .88, .26, 22.65);
    }
  }
  const b = side > 0 ? 112 : 102;
  // Open end cheeks and the raked structural fins under the rear concourse.
  for (const z of [-60.8, 60.8]) {
    shell([[41, 0, z - .47], [b, 0, z - .47], [88, 27, z - .47],
      [41, 0, z + .47], [b, 0, z + .47], [88, 27, z + .47]], [
      ['concrete', 0, 1, 2], ['concrete', 3, 5, 4], ['concrete', 0, 1, 4, 3],
      ['concrete', 0, 2, 5, 3], ['concrete', 2, 1, 4, 5],
    ]);
  }
  const fins = side > 0 ? [16, 8, 4][tier] : [10, 5, 3][tier];
  for (let i = 0; i < fins; i++) {
    const z = -56.25 + 112.5 * i / (fins - 1);
    const q = .52;
    shell([[b - 3, -1.6, z - q], [b, -1.6, z - q], [100.4, 45.7, z - q], [94.2, 44.6, z - q],
      [b - 3, -1.6, z + q], [b, -1.6, z + q], [100.4, 45.7, z + q], [94.2, 44.6, z + q]], [
      ['concrete', 0, 1, 2, 3], ['concrete', 4, 7, 6, 5], ['concrete', 0, 3, 7, 4],
      ['concrete', 1, 5, 6, 2], ['concrete', 2, 6, 7, 3],
    ]);
  }
  for (const floor of [7.6, 16.9, 26.5]) {
    g.box('concrete', side * (b - 6.6), y + floor, 0, 13.5, .61, 122);
  }
  // The press and hospitality rooms sit behind the open raked fins. Put
  // them on the rear galleries and keep the gaps between exposed fins.
  const bays = tier === 2 ? 3 : 7;
  for (const floor of [16.9, 26.5]) {
    for (let i = 0; i < bays; i++) {
      const pitch = 104 / bays, z = (i + .5) * pitch - 52;
      g.box('concrete', side * (b - 8.25), y + floor + .61, z, 7.1, 2.82,
        pitch - 1.7, 0, .48);
      if (tier < 2) {
        g.box('concrete', side * (b - 4.7), y + floor + 1.15, z,
          .27, .23, pitch - 1.55);
      }
    }
  }
  if (tier === 0) {
    for (const z of [-45, -15, 15, 45]) {
      for (let i = 0; i < 13; i++) {
        const height = .57 * (i + 1);
        g.box('concrete', side * (b + 3.5 - i * .78), y + height - .64, z, .84, .64, 3.2);
      }
    }
  }
}

function roof(g, side, y, tier) {
  const steps = [9, 5, 2][tier];
  const at = (x, z, depth) => [side * x, y + roofHeight(side * x) - depth, z];
  const face = (a, b, c, d) => side > 0 ? quad(g, 'concrete', a, b, c, d) : quad(g, 'concrete', d, c, b, a);
  for (let i = 0; i < steps; i++) {
    const a = HALF_PITCH + i * (HALF_SPAN - HALF_PITCH) / steps;
    const b = HALF_PITCH + (i + 1) * (HALF_SPAN - HALF_PITCH) / steps;
    face(at(a, -HALF_ROOF, 0), at(a, HALF_ROOF, 0), at(b, HALF_ROOF, 0), at(b, -HALF_ROOF, 0));
    face(at(b, -HALF_ROOF, .28), at(b, HALF_ROOF, .28), at(a, HALF_ROOF, .28), at(a, -HALF_ROOF, .28));
    face(at(a, -HALF_ROOF, .28), at(a, -HALF_ROOF, 0), at(b, -HALF_ROOF, 0), at(b, -HALF_ROOF, .28));
    face(at(b, HALF_ROOF, .28), at(b, HALF_ROOF, 0), at(a, HALF_ROOF, 0), at(a, HALF_ROOF, .28));
  }
  g.box('concrete', side * HALF_SPAN, y + roofHeight(side * HALF_SPAN) - 1.75, 0, 2.4, 1.95, 125);
  g.box('concrete', side * HALF_PITCH, y + roofHeight(side * HALF_PITCH) - .68, 0, .73, .68, 124);
}

function cables(g, y, tier) {
  const step = [1, 2, 4][tier];
  for (let i = 0; i < 34; i += step) {
    for (const pair of tier === 0 ? [-.175, .175] : [0]) {
      const z = (i - 16.5) * 3.75 + pair;
      const points = Array.from({ length: 9 }, (_, j) => {
        const x = -HALF_PITCH + j * HALF_PITCH / 4;
        return [x, y + roofHeight(x) + .08, z];
      });
      g.chain('concrete', points, [.085, .12, .17][tier]);
    }
  }
}

function rockFace(g, ledge, y, tier) {
  surfacePart(g, 'South quarry cut', () => {
    const at = ([x, z, foot, brow, rim], i) => {
      const shift = Math.sin(i * 5.13) * 1.32;
      return [[x, Math.min(foot, 1.5) + y - 1.45, z - 7 + shift],
        [x + .63, y + Math.max(foot + 2.1, 8) * .63, z - 5.2 + shift],
        [x - .52, y + brow + Math.cos(i * 3.42) * 1.2, z + 4.5 + shift],
        [x, y + rim - .25, z + 30]];
    };
    const columns = ledge.map(at);
    const stride = tier === 2 ? 3 : 1;
    for (let i = stride; i < columns.length; i += stride) {
      const a = columns[i - stride], b = columns[i];
      for (let j = 1; j < a.length; j++) {
        triangle(g, 'granite', a[j - 1], a[j], b[j - 1]);
        triangle(g, 'granite', a[j], b[j], b[j - 1]);
      }
    }
  });
}

function markings(g, y, tier) {
  const x = 34, z = 52.5, w = .13;
  g.box('concrete', 0, y, 0, 2 * x, .026, w);
  for (const side of [-1, 1]) {
    g.box('concrete', side * x, y, 0, w, .026, 2 * z);
    g.box('concrete', 0, y, side * z, 2 * x, .026, w);
    if (tier === 2) continue;
    for (const [span, run] of [[40.32, 16.5], [18.32, 5.5]]) {
      g.box('concrete', 0, y, side * (z - run), span, .026, w);
      for (const edge of [-1, 1]) g.box('concrete', edge * span / 2, y, side * (z - run / 2), w, .026, run);
    }
    const post = a => [a * 3.66, y, side * (z + .18)];
    for (const a of [-1, 1]) {
      const [u, v, t] = post(a);
      g.box('concrete', u, v, t, .13, 2.44, .13);
    }
    g.box('concrete', 0, y + 2.44, side * (z + .18), 7.45, .13, .13);
  }
  if (tier < 2) {
    const ring = Array.from({ length: 25 }, (_, i) => {
      const a = 2 * Math.PI * i / 24;
      return [9.15 * Math.cos(a), y + .02, 9.15 * Math.sin(a)];
    });
    g.chain('concrete', ring, w, .025);
  }
}

export function bragaStadium(g, { parts, pitchY, ledge }, _, tier) {
  const y = pitchY;
  surfacePart(g, 'Two open-ended grandstands', () => {
    for (const ring of parts.stands.rings) grandstand(g, ring, Math.sign(ring[0][0]), y, tier);
  });
  surfacePart(g, 'Two suspended concrete canopies', () => {
    for (const side of [-1, 1]) roof(g, side, y, tier);
  });
  cables(g, y, tier);
  rockFace(g, ledge, y, tier);
  // The mapped area includes the grass run-off around the 105 × 68 m field.
  surfacePart(g, 'Open playing field', () => prism(g, 'turf', parts.pitch.rings, y - .12, y + .13));
  markings(g, y + .138, tier);
}
