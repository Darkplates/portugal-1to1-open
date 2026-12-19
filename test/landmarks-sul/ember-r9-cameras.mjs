import { writeFileSync } from 'node:fs';
import { approach } from './w345-r26-cameras.mjs';
import { treeWorld, framing } from './w345-r28-framing.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

export const views = [
  ['igreja-matriz-de-cacela-velha', 'main', 0, .5, 4.9],
  ['igreja-matriz-de-albufeira', 'main', 0, .5, 9],
  ['teatro-bernardim-ribeiro', 'main', 0, .5, 4.9],
  ['camara-municipal-de-silves', 'main', 0, .5, 4.445],
  ['palacio-de-estoi', 'main', 0, .5, 5.95],
  ['matriz-de-reguengos-de-monsaraz', 'main', 0, .5, 9],
  ['igreja-matriz-de-alvor', 'main', 0, .5, 5.775],
  ['ermida-de-nossa-senhora-de-guadalupe', 'main', 1, .35, 3.5],
];

const fallbacks = {
  'igreja-matriz-de-cacela-velha': [
    ['igreja-matriz-de-cacela-velha', 'main', 6, .5, 4.9],
    ['igreja-matriz-de-cacela-velha', 'main', 9, .5, 4.9],
  ],
  'igreja-matriz-de-albufeira': [
    ['igreja-matriz-de-albufeira', 'main', 4, .5, 9],
    ['igreja-matriz-de-albufeira', 'main', 8, .5, 9],
  ],
  'teatro-bernardim-ribeiro': [
    ['teatro-bernardim-ribeiro', 'main', 6, .5, 4.9],
    ['teatro-bernardim-ribeiro', 'main', 3, .5, 4.9],
  ],
  'camara-municipal-de-silves': [
    ['camara-municipal-de-silves', 'main', 1, .5, 4.445],
    ['camara-municipal-de-silves', 'main', 5, .5, 4.445],
  ],
  'palacio-de-estoi': [
    ['palacio-de-estoi', 'main', 13, .5, 5.95],
    ['palacio-de-estoi', 'main', 2, .5, 5.95],
  ],
  'matriz-de-reguengos-de-monsaraz': [
    ['matriz-de-reguengos-de-monsaraz', 'main', 1, .5, 9],
    ['matriz-de-reguengos-de-monsaraz', 'main', 2, .5, 9],
  ],
  'igreja-matriz-de-alvor': [
    ['igreja-matriz-de-alvor', 'main', 9, .5, 5.775],
    ['igreja-matriz-de-alvor', 'main', 4, .5, 5.775],
  ],
  'ermida-de-nossa-senhora-de-guadalupe': [
    ['ermida-de-nossa-senhora-de-guadalupe', 'main', 7, .5, 3.5],
    ['ermida-de-nossa-senhora-de-guadalupe', 'main', 10, .5, 3.5],
  ],
};

if (import.meta.main) {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  const options = {
    suffix: '-ember-r9', min: 30, max: 60,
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
