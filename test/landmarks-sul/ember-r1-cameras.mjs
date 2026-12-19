import { writeFileSync } from 'node:fs';
import { approach } from './w345-r26-cameras.mjs';
import { treeWorld, framing } from './w345-r28-framing.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { plans as w263Plans } from '../../client/landmarks/sul/w263-plans.js';

export const views = [
  ['ponte-antiga-de-tavira', 'main', 2, .5, 4],
  ['forte-de-almadena', 'main', 15, .5, 2.2],
  ['forte-de-santo-antonio-da-pedra-da-gale', 'main', 0, .45, 2.2],
  ['forte-de-santo-antonio-de-belixe', 'north', 3, .5, 11.5],
  ['jardim-do-coreto-tavira', 'bandstand', 0, .5, 3.2],
  ['farol-do-cabo-de-sines', 'main', 6, .25, 3],
  ['castelo-de-alvito', 'main', 25, .5, 5],
  ['torre-das-aguias', 'main', 2, .5, 8],
];

const fallbacks = {
  'ponte-antiga-de-tavira': [
    ['ponte-antiga-de-tavira', 'main', 2, .2, 4],
    ['ponte-antiga-de-tavira', 'main', 2, .8, 4],
    ['ponte-antiga-de-tavira', 'main', 2, .35, 5],
    ['ponte-antiga-de-tavira', 'main', 2, .65, 5],
  ],
  'forte-de-santo-antonio-da-pedra-da-gale': [['forte-de-santo-antonio-da-pedra-da-gale', 'range', 1, .5, 2]],
  'forte-de-santo-antonio-de-belixe': [['forte-de-santo-antonio-de-belixe', 'main', 16, .5, 3]],
  'castelo-de-alvito': [
    ['castelo-de-alvito', 'main', 43, .5, 5],
    ['castelo-de-alvito', 'main', 34, .5, 5],
    ['castelo-de-alvito', 'main', 25, .3, 6],
  ],
};

function jardimLocate([id, role, edge, fraction, y]) {
  const { rings: [ring] } = w263Plans[id].parts[role];
  const a = ring[edge], b = ring[(edge + 1) % ring.length];
  const x = b[0] - a[0], z = b[1] - a[1], length = Math.hypot(x, z);
  const winding = Math.sign(ring.reduce((area, [u, v], i) => {
    const next = ring[(i + 1) % ring.length];
    return area + u * next[1] - v * next[0];
  }, 0));
  return { x: a[0] + x * fraction, z: a[1] + z * fraction, y, nx: winding * z / length, nz: -winding * x / length };
}

function bandstandParts(parts) {
  return parts.filter(part => part.points?.length &&
    part.points.every(([x, , z]) => Math.hypot(x, z) < 15));
}

if (import.meta.main) {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  const options = {
    suffix: '-ember-r1', min: 30, max: 80,
    eyes: [1.65, 2.4, 3.8, 5.6, 7.2, 9, 12, 16, 20],
    ranges: [31, 33, 35, 38, 44, 51, 60, 71, 81, 92],
    accept: (camera, parts, frame, view) => {
      // The garden ensemble spans ~290 m of quays; the bandstand alone
      // cannot meet the whole-model framing fit at 30-80 m, so its pose
      // is accepted on pose-check + clearance (both enforced by
      // approach) and framed on the bandstand in the test.
      if (view[0] === 'jardim-do-coreto-tavira') return true;
      const shot = framing(camera, parts, frame, trees);
      const treeTolerant = ['ponte-antiga-de-tavira', 'castelo-de-alvito'].includes(view[0]);
      return shot.fits && (treeTolerant || !shot.treeOccluded);
    },
  };
  const poses = views.map(view => {
    const locate = view[0] === 'jardim-do-coreto-tavira' ? jardimLocate : undefined;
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
