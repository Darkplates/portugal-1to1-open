import { writeFileSync } from 'node:fs';
import { approach } from './w345-r26-cameras.mjs';
import { treeWorld, framing } from './w345-r28-framing.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

export const views = [
  ['museu-da-tapecaria-de-portalegre', 'main', 4, .5, 5],
  ['praca-de-touros-de-beja', 'main', 4, .5, 5],
  ['igreja-matriz-de-portimao', 'main', 0, .5, 7],
  ['sao-sebastiao-de-lagos', 'main', 10, .5, 6],
  ['mae-soberana-loule', 'main', 0, .5, 7],
  ['matriz-de-olhao', 'main', 0, .5, 8],
  ['matriz-de-santa-barbara-de-nexe', 'main', 0, .5, 7],
  ['igreja-de-sao-mamede-evora', 'main', 7, .5, 6],
];

const fallbacks = {
  'museu-da-tapecaria-de-portalegre': [
    ['museu-da-tapecaria-de-portalegre', 'main', 0, .5, 5],
    ['museu-da-tapecaria-de-portalegre', 'main', 7, .5, 5],
    ['museu-da-tapecaria-de-portalegre', 'main', 3, .5, 5],
  ],
  'praca-de-touros-de-beja': [
    ['praca-de-touros-de-beja', 'main', 12, .5, 5],
    ['praca-de-touros-de-beja', 'main', 19, .5, 5],
  ],
  'igreja-matriz-de-portimao': [
    ['igreja-matriz-de-portimao', 'main', 7, .5, 7],
    ['igreja-matriz-de-portimao', 'main', 1, .5, 7],
  ],
  'sao-sebastiao-de-lagos': [
    ['sao-sebastiao-de-lagos', 'main', 1, .5, 6],
    ['sao-sebastiao-de-lagos', 'main', 11, .5, 6],
    ['sao-sebastiao-de-lagos', 'main', 5, .5, 6],
  ],
  'mae-soberana-loule': [
    ['mae-soberana-loule', 'main', 5, .5, 7],
    ['mae-soberana-loule', 'main', 10, .5, 7],
    ['mae-soberana-loule', 'main', 15, .5, 7],
  ],
  'matriz-de-olhao': [
    ['matriz-de-olhao', 'main', 1, .5, 8],
    ['matriz-de-olhao', 'main', 7, .5, 8],
  ],
  'matriz-de-santa-barbara-de-nexe': [
    ['matriz-de-santa-barbara-de-nexe', 'main', 13, .5, 7],
    ['matriz-de-santa-barbara-de-nexe', 'main', 7, .5, 7],
  ],
  'igreja-de-sao-mamede-evora': [
    ['igreja-de-sao-mamede-evora', 'main', 1, .5, 6],
    ['igreja-de-sao-mamede-evora', 'main', 0, .5, 6],
  ],
};

if (import.meta.main) {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  const options = {
    suffix: '-ember-r8', min: 30, max: 60,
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
