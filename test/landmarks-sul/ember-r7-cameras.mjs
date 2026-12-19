import { writeFileSync } from 'node:fs';
import { approach } from './w345-r26-cameras.mjs';
import { treeWorld, framing } from './w345-r28-framing.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

export const views = [
  ['sao-francisco-evora', 'main', 22, .5, 6.7],
  ['igreja-de-santa-maria-beja', 'main', 'front', .5, 5],
  ['convento-da-graca-evora', 'main', 'graca', .5, 11.8],
  ['forte-da-ponta-da-bandeira', 'main', 0, .5, 3],
  ['igreja-de-sao-clemente-loule', 'main', 'front', .5, 5],
  ['santa-maria-da-devesa', 'main', 1, .5, 6.3],
  ['se-catedral-de-beja', 'main', 5, .5, 5.9],
  ['mesquita-igreja-de-mertola', 'main', 0, .5, 4],
];

const fallbacks = {
  'igreja-de-santa-maria-beja': [
    ['igreja-de-santa-maria-beja', 'main', 0, .5, 5],
    ['igreja-de-santa-maria-beja', 'main', 'front', .5, 7],
  ],
  'igreja-de-sao-clemente-loule': [
    ['igreja-de-sao-clemente-loule', 'main', 0, .5, 5],
    ['igreja-de-sao-clemente-loule', 'main', 'front', .5, 7],
  ],
  'forte-da-ponta-da-bandeira': [
    ['forte-da-ponta-da-bandeira', 'main', 1, .5, 3],
  ],
  'mesquita-igreja-de-mertola': [
    ['mesquita-igreja-de-mertola', 'main', 1, .5, 4],
    ['mesquita-igreja-de-mertola', 'main', 2, .5, 4],
  ],
};

if (import.meta.main) {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  const options = {
    suffix: '-ember-r7', min: 30, max: 60,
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
