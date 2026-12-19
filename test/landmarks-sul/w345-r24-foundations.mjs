import { writeFileSync } from 'node:fs';
import { adapter } from '../landmarks/elevations.mjs';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { wallKey } from '../../client/landmarks/sul/wall-foundations.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { placement } from './approach-distance.mjs';
import { footing, segmentSamples } from './w345-r24-audit.mjs';

function fittedProfile(a, b, frame, world) {
  const ground = p => world.ground(0, ...frame.world(p[0], p[2])).h - frame.base - .16;
  const axis = Math.abs(b[0] - a[0]) > Math.abs(b[2] - a[2]) ? 0 : 2;
  const samples = segmentSamples(a, b, frame).map(p => [(p[axis] - a[axis]) / (b[axis] - a[axis]), ground(p)]);
  const partition = (start, end) => {
    const [a, u] = samples[start], [b, v] = samples[end];
    let split = -1, worst = 1.65;
    for (let i = start + 1; i < end; i++) {
      const [x, h] = samples[i], error = Math.abs(h - (u + (v - u) * (x - a) / (b - a)));
      if (error <= worst) continue;
      split = i;
      worst = error;
    }
    return split < 0 ? [samples[start]] : [...partition(start, split), ...partition(split, end)];
  };
  return [...partition(0, samples.length - 1), samples.at(-1)].flat()
    .map(n => Math.round(n * 10000) / 10000);
}

if (import.meta.main) {
  const world = createWorld(tileReader('data/tiles-v10'));
  const data = {};
  for (const site of LANDMARKS) {
    const frame = placement(site, world);
    const profiles = {};
    const root = createLandmark(site.id, {
      THREE: adapter, settings: { quality: 'high' },
      rawFoundations: true,
      traceFoundation: (_tier, { role, a, b }) => {
        if (!['curtain', 'draped wall', 'court wall', 'ruined curtain'].includes(role)) return;
        const key = wallKey(a, b);
        if (Object.hasOwn(profiles, key)) return;
        const { high, low } = footing(a, b, frame, world);
        if (high > 1.94 || low < -1.94) profiles[key] = fittedProfile(a, b, frame, world);
      },
    });
    disposeLandmark(root);
    if (Object.keys(profiles).length) data[site.id] = profiles;
  }
  const rows = Object.entries(data).map(([id, profiles]) =>
    '  ' + JSON.stringify(id) + ': {\n' +
    Object.entries(profiles).map(([key, profile]) =>
      '    ' + JSON.stringify(key) + ': ' + JSON.stringify(profile)).join(',\n') + '\n  }');
  const source = '// Relative v10 terrain profiles for the affected surveyed wall spans.\n' +
    'export const foundations = {\n' + rows.join(',\n') + '\n};\n';
  writeFileSync(process.argv[2], source, { flag: 'wx' });
}
