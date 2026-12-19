import { writeFile } from 'node:fs/promises';
import { readCoastlines } from './coastline.js';

function simplified(chain, tolerance = 32) {
  const keep = new Uint8Array(chain.length / 2);
  keep[0] = keep[keep.length - 1] = 1;
  const stack = [[0, keep.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = chain[2 * a], ay = chain[2 * a + 1];
    const dx = chain[2 * b] - ax, dy = chain[2 * b + 1] - ay;
    const length = dx * dx + dy * dy;
    let furthest = -1, max = tolerance ** 2;
    for (let i = a + 1; i < b; i++) {
      const px = chain[2 * i] - ax, py = chain[2 * i + 1] - ay;
      const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
      const distance = (px - t * dx) ** 2 + (py - t * dy) ** 2;
      if (distance > max) { furthest = i; max = distance; }
    }
    if (furthest < 0) continue;
    keep[furthest] = 1;
    stack.push([a, furthest], [furthest, b]);
  }
  const coarse = chain.filter((_, i) => keep[i >> 1]);
  const closed = chain[0] === chain.at(-2) && chain[1] === chain.at(-1);
  return closed && coarse.length < 8 ? chain : coarse;
}

const [features, output] = process.argv.slice(2);
if (!features || !output) throw new Error('Usage: node pipeline/bake/export-client-coastline.mjs FEATURES OUTPUT.js');
const byZone = await readCoastlines(features);
const lines = [
  '// © OpenStreetMap contributors, ODbL.',
  '// Directed zone-metre coastline chains from features-v3. Regenerate with',
  '// pipeline/bake/export-client-coastline.mjs. See Ground NOTES for the data source.',
  '// Each chain starts with an absolute easting/northing, then metre deltas.',
  'export const COASTLINE = {',
];
let vertices = 0;
for (const [zone, chains] of Object.entries(byZone)) {
  lines.push(`  ${zone}: [`);
  for (const original of chains) {
    // The fallback is only for unclassified water. Keep exact small land
    // geometry in the bake, and let legacy elevations protect tiny stacks.
    const closed = original[0] === original.at(-2) && original[1] === original.at(-1);
    let area = 0;
    for (let i = 2; i < original.length; i += 2) {
      area += original[i - 2] * original[i + 1] - original[i] * original[i - 1];
    }
    if (closed && Math.abs(area) < 512) continue;
    const chain = simplified(original).map(Math.round);
    vertices += chain.length / 2;
    const deltas = chain.map((value, i) => i < 2 ? value : value - chain[i - 2]);
    lines.push('    [');
    for (let i = 0; i < deltas.length; i += 16) lines.push(`      ${deltas.slice(i, i + 16).join(', ')},`);
    lines.push('    ],');
  }
  lines.push('  ],');
}
lines.push('};', '');
await writeFile(output, lines.join('\n'), { flag: 'wx' });
console.log(`Wrote ${vertices} directed coastline vertices to ${output}`);
