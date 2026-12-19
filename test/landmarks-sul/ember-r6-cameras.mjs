import { writeFileSync } from 'node:fs';
import { approach } from './w345-r26-cameras.mjs';
import { treeWorld, framing } from './w345-r28-framing.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

export const views = [
  ['forte-de-sao-clemente', 'main', 4, .5, 3],
  ['convento-das-bernardas', 'main', 4, .6818181818181818, 5.1],
  ['igreja-da-misericordia-evora', 'main', 3, .5, 4.4],
  ['camara-municipal-de-evora', 'main', 2, .5, 6.9],
  ['se-de-faro', 'tower', 'faro', .5, 11],
  ['convento-da-conceicao-beja', 'main', 1, .5, 4.5],
  ['se-de-portalegre', 'main', 6, .3897, 4.2],
  ['forte-de-cacela-velha', 'main', 1, .5, 0],
];

const fallbacks = {
  'forte-de-sao-clemente': [
    ['forte-de-sao-clemente', 'main', 2, .5, 3],
    ['forte-de-sao-clemente', 'main', 12, .5, 3],
  ],
  'igreja-da-misericordia-evora': [
    ['igreja-da-misericordia-evora', 'main', 'front', .5, 4.7],
    ['igreja-da-misericordia-evora', 'main', 0, .5, 4.4],
  ],
  'convento-da-conceicao-beja': [
    ['convento-da-conceicao-beja', 'main', 0, .5, 7.3],
    ['convento-da-conceicao-beja', 'main', 3, .5, 4.5],
  ],
  'forte-de-cacela-velha': [
    ['forte-de-cacela-velha', 'main', 13, .5, 2],
    ['forte-de-cacela-velha', 'main', 2, .5, 0],
  ],
};

if (import.meta.main) {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  const options = {
    suffix: '-ember-r6', min: 30, max: 60,
    eyes: [1.65, 2.4, 3.8, 5.6, 7.2, 9, 12, 16, 20],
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
