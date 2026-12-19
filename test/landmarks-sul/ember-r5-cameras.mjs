import { writeFileSync } from 'node:fs';
import { approach } from './w345-r26-cameras.mjs';
import { treeWorld, framing } from './w345-r28-framing.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

export const views = [
  ['teatro-das-figuras', 'main', 0, .30, 6.6],
  ['casino-de-troia', 'main', 2, .49, 5.1],
  ['teatro-garcia-de-resende', 'main', 4, .50, 6.0],
  ['teatro-pax-julia', 'main', 0, .50, 6.4],
  ['casino-de-monte-gordo', 'main', 8, .50, 4.7],
  ['mercado-de-loule', 'main', 0, .50, 6.0],
  ['convento-do-espinheiro', 'main', 14, .50, 5.85],
  ['cine-teatro-curvo-semedo', 'main', 2, .50, 6.6],
];

const fallbacks = {
  'teatro-das-figuras': [
    ['teatro-das-figuras', 'main', 0, .5, 6.6],
    ['teatro-das-figuras', 'main', 3, .5, 6.6],
  ],
  'casino-de-troia': [
    ['casino-de-troia', 'main', 3, .5, 5.1],
    ['casino-de-troia', 'main', 2, .35, 5.1],
    ['casino-de-troia', 'main', 2, .65, 5.1],
  ],
  'teatro-garcia-de-resende': [
    ['teatro-garcia-de-resende', 'main', 0, .5, 6.0],
    ['teatro-garcia-de-resende', 'main', 4, .35, 6.0],
  ],
  'teatro-pax-julia': [
    ['teatro-pax-julia', 'main', 1, .5, 6.4],
    ['teatro-pax-julia', 'main', 0, .35, 6.4],
  ],
  'casino-de-monte-gordo': [
    ['casino-de-monte-gordo', 'main', 15, .5, 4.7],
    ['casino-de-monte-gordo', 'main', 8, .35, 4.7],
  ],
  'convento-do-espinheiro': [
    ['convento-do-espinheiro', 'main', 14, .35, 5.85],
    ['convento-do-espinheiro', 'main', 0, .5, 5.85],
  ],
  'cine-teatro-curvo-semedo': [
    ['cine-teatro-curvo-semedo', 'main', 2, .35, 6.6],
    ['cine-teatro-curvo-semedo', 'main', 2, .65, 6.6],
  ],
};

function mercadoLocate() {
  // Gate front of the Loulé market hall, as in the Round 25 poses.
  return { x: 0, z: 16.4, y: 6, nx: 0, nz: 1 };
}

if (import.meta.main) {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  const options = {
    suffix: '-ember-r5', min: 30, max: 60,
    eyes: [1.65, 2.4, 3.8, 5.6, 7.2, 9, 12, 16, 20],
    ranges: [31, 33, 35, 38, 44, 51, 60],
    accept: (camera, parts, frame) => framing(camera, parts, frame, trees).fits,
  };
  const poses = views.map(view => {
    const locate = view[0] === 'mercado-de-loule' ? mercadoLocate : undefined;
    let lastError;
    for (const candidate of [view, ...(fallbacks[view[0]] ?? [])]) {
      try { return approach(world, candidate, { ...options, locate }); }
      catch (error) {
        lastError = error;
        console.log('no approach at', candidate.join('/'), '-', error.message);
      }
    }
    throw lastError;
  });
  writeFileSync(process.argv[2], JSON.stringify(poses, null, 2) + '\n');
  console.log('wrote', poses.length, 'poses to', process.argv[2]);
}
