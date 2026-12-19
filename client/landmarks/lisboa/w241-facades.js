import { archCurve } from '../geometry.js';
import { quad, triangle } from './geometry.js';

function stroke(g, key, place, a, b, width, offset) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length < 1e-5) return;
  const dx = (b[1] - a[1]) * width / (2 * length), dy = (a[0] - b[0]) * width / (2 * length);
  quad(g, key, place(a[0] + dx, a[1] + dy, offset), place(b[0] + dx, b[1] + dy, offset),
    place(b[0] - dx, b[1] - dy, offset), place(a[0] - dx, a[1] - dy, offset));
}

/** Repeated openings use the surface batches so tracery adds no per-bay draw. */
export function archedBay(g, front, u, base, span, spring, rise, {
  shape = 'round', rim = 'lioz', mullion = false, offset = .07, surround = .14, detail = g.detail,
} = {}) {
  const place = (x, y, d) => front.point(u + x, base + y, offset + d);
  const segments = detail >= 2 ? 8 : 6;
  const arch = archCurve(span, rise, shape === 'pointed', segments).map(([x, y]) => {
    if (shape === 'ogee') {
      const t = 2 * Math.abs(x) / span;
      y = rise * (1 - t * t * (3 - 2 * t));
    }
    return [x, spring + y];
  });
  const opening = [[-span / 2, 0], ...arch, [span / 2, 0]];
  const panels = opening.map(([x, y]) => place(x, y, 0));
  const centre = place(0, spring * .6, 0);
  for (let i = 0; i < opening.length; i++) {
    const next = (i + 1) % opening.length;
    triangle(g, 'dark', centre, panels[next], panels[i]);
    if (next) stroke(g, rim, place, opening[i], opening[next], surround, .04);
  }
  if (mullion) {
    stroke(g, rim, place, [0, 0], [0, spring + rise * .75], .10, .05);
    for (const sign of [-1, 1]) {
      stroke(g, rim, place, [0, spring + rise * .56], [sign * span * .33, spring - .06], .075, .05);
      if (detail >= 2 && shape === 'ogee') {
        stroke(g, rim, place, [sign * span * .49, spring + rise * .20],
          [sign * span * .28, spring + rise * .64], .065, .065);
      }
    }
  }
  if (detail >= 2) front.box(rim, u, base - .13, span + .32, .15, .29, offset + .03);
}
