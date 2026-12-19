import { quad, triangle } from './geometry.js';

// A roof range is confined to its wing. Leave the courtyard uncovered.
export function hip(g, x, z, width, depth, base, rise, ridge = .68) {
  const horizontal = width > depth;
  const radius = Math.max(width, depth) * ridge / 2;
  const at = (u, v) => [x + u * width / 2, base, z + v * depth / 2];
  const a = at(-1, -1), b = at(-1, 1), c = at(1, 1), d = at(1, -1);
  const end = sign => [x + (horizontal ? sign * radius : 0), base + rise, z + (horizontal ? 0 : sign * radius)];
  const p = end(-1), q = end(1);
  if (horizontal) {
    triangle(g, 'tile', a, b, p);
    quad(g, 'tile', b, c, q, p);
    triangle(g, 'tile', c, d, q);
    quad(g, 'tile', d, a, p, q);
  } else {
    quad(g, 'tile', a, b, q, p);
    triangle(g, 'tile', b, c, q);
    quad(g, 'tile', c, d, p, q);
    triangle(g, 'tile', d, a, p);
  }
}

// Connected courses [height above base, radius]. Shared vertices keep
// the sloping caps, collars and lanterns together at all resolutions.
export function turned(g, key, x, base, z, courses, sides) {
  const at = ([h, r], i) => {
    const angle = i * Math.PI * 2 / sides;
    return [x + r * Math.cos(angle), base + h, z + r * Math.sin(angle)];
  };
  for (let k = 1; k < courses.length; k++) {
    const low = courses[k - 1], high = courses[k];
    for (let i = 0; i < sides; i++) {
      const a = at(low, i), b = at(high, i), d = at(low, i + 1);
      if (!high[1]) triangle(g, key, a, b, d);
      else quad(g, key, a, b, at(high, i + 1), d);
    }
  }
}

export function finial(g, x, y, z, height, fine) {
  const shape = fine ? [[0,.39],[.16,.39],[.21,.26],[.32,.37],[.44,.22],[.79,.075],
    [.86,.18],[.93,.15],[1,0]] : [[0,.38],[.3,.33],[1,0]];
  turned(g, 'granite', x, y, z, shape.map(([v,r]) => [v * height, r]), fine ? 10 : 6);
}

// The outer face is depth zero. The field extends back to the wall and
// every bar engages either the field or a stone surround.
export function sash(wall, u, y, width, height, tier, fine, stone = 'granite') {
  const { panel } = wall;
  panel('dark', u, y, width, height, .035);
  if (tier === 2) return;
  for (const sign of [-1, 1]) panel(stone, u + sign * (width + .16) / 2, y, .18, height, .15);
  panel(stone, u, y - .17, width + .53, .18, .24);
  panel(stone, u, y + height, width + .46, .2, .19);
  if (fine) {
    panel(stone, u, y, .084, height, .12);
    panel(stone, u, y + height * .64, width, .085, .11);
  }
}

export function balcony({ panel }, u, y, w, fine) {
  panel('granite', u, y - .28, w + .24, .26, .265);
  panel('dark', u, y + .81, w, .085, .27);
  panel('dark', u, y + .07, w, .075, .26);
  const n = Math.ceil(w / (fine ? .21 : .52));
  for (let i = 0; i <= n; i++) panel('dark', u + w * (i / n - .5), y, .045, .84, .25);
}

export function crown(g, { at, panel }, u, y, w, rise, fine) {
  const segments = fine ? 8 : 3;
  for (const sign of [-1, 1]) {
    let prev;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const x = u + sign * w * (.5 - .42 * t), h = y + rise * (.5 - .5 * Math.cos(t * Math.PI));
      const next = [at(x, h, .055), at(x, h + .16, .055), at(x, h + .16, .28), at(x, h, .28)];
      if (prev) {
        const [a, b] = sign < 0 ? [prev, next] : [next, prev];
        for (let j = 0; j < 3; j++) quad(g, 'granite', a[j], b[j], b[j+1], a[j+1]);
      }
      prev = next;
    }
  }
  panel('granite', u, y + rise - .21, .29, .46, .25);
}
