import { writeFileSync } from 'node:fs';
import { approach } from './w345-r26-cameras.mjs';
import { treeWorld, framing } from './w345-r28-framing.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

export const views = [
  ['palacio-fialho', 'main', 6, .5, 6],
  ['santuario-do-senhor-jesus-da-piedade', 'main', 5, .5, 7],
  ['farol-de-alfanzina', 'main', 0, .5, 8],
  ['igreja-de-sao-lourenco-almancil', 'main', 0, .5, 4],
  ['igreja-de-santo-antonio-lagos', 'blockContext', 0, .5, 6.6],
  ['igreja-da-misericordia-de-tavira', 'main', 0, .5, 4.9],
  ['igreja-do-carmo-faro', 'main', 2, .5, 8],
  ['torre-do-relogio-albufeira', 'main', 0, .5, 8],
];

const fallbacks = {
  'palacio-fialho': [
    ['palacio-fialho', 'main', 0, .5, 6],
    ['palacio-fialho', 'main', 3, .5, 6],
  ],
  'santuario-do-senhor-jesus-da-piedade': [
    ['santuario-do-senhor-jesus-da-piedade', 'main', 0, .5, 7],
    ['santuario-do-senhor-jesus-da-piedade', 'main', 8, .5, 7],
  ],
  'farol-de-alfanzina': [
    ['farol-de-alfanzina', 'main', 2, .5, 8],
    ['farol-de-alfanzina', 'main', 4, .5, 8],
  ],
  'igreja-de-sao-lourenco-almancil': [
    ['igreja-de-sao-lourenco-almancil', 'main', 1, .5, 4],
    ['igreja-de-sao-lourenco-almancil', 'main', 3, .5, 4],
  ],
  'igreja-de-santo-antonio-lagos': [
    ['igreja-de-santo-antonio-lagos', 'blockContext', 1, .5, 6.6],
    ['igreja-de-santo-antonio-lagos', 'blockContext', 3, .5, 6.6],
  ],
  'igreja-da-misericordia-de-tavira': [
    ['igreja-da-misericordia-de-tavira', 'main', 1, .5, 4.9],
    ['igreja-da-misericordia-de-tavira', 'main', 4, .5, 4.9],
    ['igreja-da-misericordia-de-tavira', 'main', 7, .5, 4.9],
  ],
  'igreja-do-carmo-faro': [
    ['igreja-do-carmo-faro', 'main', 3, .5, 8],
    ['igreja-do-carmo-faro', 'main', 0, .5, 8],
  ],
  'torre-do-relogio-albufeira': [
    ['torre-do-relogio-albufeira', 'main', 1, .5, 8],
    ['torre-do-relogio-albufeira', 'main', 3, .5, 8],
  ],
};

if (import.meta.main) {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  const options = {
    suffix: '-ember-r10', min: 30, max: 60,
    eyes: [1.65, 2.4, 3.8, 5.6, 7.2, 9, 12, 16, 20, 26],
    ranges: [31, 33, 35, 38, 44, 51, 60],
    accept: (camera, parts, frame) => framing(camera, parts, frame, trees).fits,
  };
  const poses = views.map(view => {
    let lastError;
    for (const candidate of [view, ...(fallbacks[view[0]] ?? [])]) {
      try { return approach(world, candidate, options); }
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
