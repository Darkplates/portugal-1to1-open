import { readFileSync } from 'node:fs';

if (!process.env.NODE_TEST_CONTEXT) {
  const places = JSON.parse(readFileSync(process.argv[2] ?? 'data/tiles-v8/places.json'));
  const ranks = { city: 2, town: 1, village: 0, hamlet: 0 };
  const groups = [0, 1, 2, 3, 4].map(zone => places
    .filter(p => p.z === zone && (zone === 0 ? p.k === 'city' : Object.hasOwn(ranks, p.k)))
    .map(p => [Math.round(p.x), Math.round(p.y), ranks[p.k]])
    .sort(([ax, ay, ar], [bx, by, br]) => br - ar || ax - bx || ay - by));
  const rows = groups.map((places, zone) =>
    `  ${zone}: [\n${places.map(row => `    [${row.join(', ')}],`).join('\n')}\n  ],`);
  process.stdout.write([
    '// Mainland city and island settlement anchors in zone metres from the v8 place index.',
    '// © OpenStreetMap contributors (ODbL), https://www.openstreetmap.org/copyright',
    '// Regenerate with test/buildings/generate-settlement-anchors.mjs.',
    'export const settlementAnchors = {',
    ...rows,
    '};',
    '',
  ].join('\n'));
}
