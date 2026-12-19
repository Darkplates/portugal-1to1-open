import { monteStair } from './madeira-survey.js';

export const MONTE_STAIR_DEPTH = .50;
const mix = (a, b, t) => a + (b - a) * t;
const between = (a, b, t) => a.map((value, i) => mix(value, b[i], t));

export function monteStairRows(tier) {
  const { stair, stairEdges } = monteStair;
  const ordered = stair.map((point, i) => [...point, ...stairEdges[i]]).reverse();
  const lower = ordered[0][2], upper = ordered.at(-1)[2];
  const rises = ordered.map(p => Math.round(68 * (p[2] - lower) / (upper - lower)));
  const edges = ([, z, y, west, east]) => [[west, y, z], [east, y, z]];
  const rows = [edges(ordered[0])];
  for (let i = 1; i < ordered.length; i++) {
    const a = ordered[i - 1], b = ordered[i], count = rises[i] - rises[i - 1];
    const landing = tier < 2 && (i === 1 || i === 2);
    if (tier === 0) {
      const run = landing ? 1 - .63 / Math.abs(b[1] - a[1]) : 1;
      for (let j = 1; j <= count; j++) {
        const p = between(a, b, (j - .5) / count * run);
        const from = [...p], to = [...p];
        from[2] = mix(a[2], b[2], (j - 1) / count);
        to[2] = mix(a[2], b[2], j / count);
        rows.push(edges(from), edges(to));
      }
    } else if (landing) {
      const p = between(a, b, 1 - .63 / Math.abs(b[1] - a[1]));
      p[2] = b[2];
      rows.push(edges(p));
    }
    rows.push(edges(b));
  }
  return rows;
}
