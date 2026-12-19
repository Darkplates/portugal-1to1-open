// Keep the full set of dates and labels independent of facade revisions.
// An unsupported character leaves a blank cell in the masonry.
const glyphs = {
  B: [6,5,6,5,6], I: [7,2,2,2,7], L: [4,4,4,4,7], U: [5,5,5,5,7],
  G: [7,4,5,5,7], F: [7,4,6,4,4], P: [7,5,7,4,4], S: [7,4,7,1,7], ' ': [0,0,0,0,0],
  0: [7,5,5,5,7], 1: [2,6,2,2,7], 2: [7,1,7,4,7], 3: [7,1,7,1,7], 4: [5,5,7,1,1], 5: [7,4,7,1,7],
  6: [7,4,7,5,7], 7: [7,1,2,2,2], 8: [7,5,7,5,7], 9: [7,5,7,1,7],
  A: [2,5,7,5,5], C: [7,4,4,4,7], D: [6,5,5,5,6], E: [7,4,6,4,7],
  M: [5,7,7,5,5], N: [5,7,7,7,5], O: [7,5,5,5,7], R: [6,5,6,5,5], T: [7,2,2,2,2],
};

// Run-length strips form contrasting inlay in the frieze itself.
export function frieze({ rect }, l, r, bottom, top, text, base, ink, offset) {
  const step = (top - bottom) / 7, start = offset - text.length * 2 * step;
  rect(base, l, r, bottom, bottom + step);
  rect(base, l, r, top - step, top);
  for (let j = 0; j < 5; j++) {
    const y = top - (j + 2) * step;
    let last = l, on = false;
    for (let i = 0; i < text.length * 4; i++) {
      const x = Math.max(l, Math.min(r, start + i * step));
      const next = Boolean((glyphs[text[i >> 2]] ?? glyphs[' '])[j] & (4 >> (i % 4)));
      if (on !== next) {
        rect(on ? ink : base, last, x, y, y + step);
        last = x;
        on = next;
      }
    }
    rect(on ? ink : base, last, r, y, y + step);
  }
}
