import { writeFileSync } from 'node:fs';
import { approach } from './w345-r26-cameras.mjs';
import { treeWorld, framing } from './w345-r28-framing.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { layouts as wave8 } from '../../client/landmarks/sul/wave8-survey.js';
import { WAVE4_SURVEY } from '../../client/landmarks/sul/wave4-survey.js';
import { layouts as wave7 } from '../../client/landmarks/sul/wave7-survey.js';
import { plans } from '../../client/landmarks/sul/w345-plans.js';
import { plans as w263Plans } from '../../client/landmarks/sul/w263-plans.js';

// Same edge-target logic as w345-r26-cameras, extended with the
// w263 plans (Misericórdia de Beja) and a tower-centre target for
// Santa Maria, whose survey tower part is a single point.
function locate([id, role, edge, fraction, y]) {
  if (id === 'farol-do-cabo-de-santa-maria' && role === 'tower') {
    return { x: 0, z: 0, y, nx: -0.173, nz: -0.985 };
  }
  const parts = plans[id]?.parts ?? SURVEY[id]?.parts ?? WAVE4_SURVEY[id]?.parts
    ?? wave7[id]?.parts ?? wave8[id]?.parts ?? w263Plans[id]?.parts;
  const { rings: [ring] } = parts[role];
  const a = ring[edge], b = ring[(edge + 1) % ring.length];
  const x = b[0] - a[0], z = b[1] - a[1], length = Math.hypot(x, z);
  const winding = Math.sign(ring.reduce((area, [u, v], i) => {
    const next = ring[(i + 1) % ring.length];
    return area + u * next[1] - v * next[0];
  }, 0));
  return { x: a[0] + x * fraction, z: a[1] + z * fraction, y, nx: winding * z / length, nz: -winding * x / length };
}

export const views = [
  ['palacio-de-dom-manuel', 'main', 7, .5, 7.4],
  ['farol-da-ponta-do-altar', 'quarters', 2, .5, 2.8],
  ['misericordia-de-beja', 'church', 1, .5, 4.7],
  ['farol-da-ponta-da-piedade', 'main', 2, .5, 5.5],
  ['capela-dos-ossos-faro', 'main', 5, .68, 2.2],
  ['mercado-de-escravos-lagos', 'main', 3, .5, 5.5],
  ['farol-do-cabo-de-santa-maria', 'tower', 0, .5, 20],
  ['fonte-do-giraldo', 'main', 0, .5, 2.3],
];

const fallbacks = {
  'palacio-de-dom-manuel': [
    ['palacio-de-dom-manuel', 'main', 9, .5, 7.4],
    ['palacio-de-dom-manuel', 'main', 2, .5, 7.4],
  ],
  'farol-da-ponta-do-altar': [
    ['farol-da-ponta-do-altar', 'quarters', 0, .5, 2.8],
    ['farol-da-ponta-do-altar', 'main', 1, .5, 5],
  ],
  'misericordia-de-beja': [
    ['misericordia-de-beja', 'church', 0, .5, 4.7],
    ['misericordia-de-beja', 'church', 3, .5, 4.7],
  ],
  'farol-da-ponta-da-piedade': [
    ['farol-da-ponta-da-piedade', 'main', 7, .5, 5.5],
    ['farol-da-ponta-da-piedade', 'main', 0, .5, 5.5],
    ['farol-da-ponta-da-piedade', 'main', 1, .5, 5.5],
  ],
  'capela-dos-ossos-faro': [
    ['capela-dos-ossos-faro', 'main', 0, .5, 2.2],
    ['capela-dos-ossos-faro', 'main', 1, .5, 2.2],
  ],
  'mercado-de-escravos-lagos': [
    ['mercado-de-escravos-lagos', 'main', 0, .5, 5.5],
    ['mercado-de-escravos-lagos', 'main', 4, .5, 5.5],
  ],
  'farol-do-cabo-de-santa-maria': [
    ['farol-do-cabo-de-santa-maria', 'annex', 1, .5, 20],
  ],
  'fonte-do-giraldo': [
    ['fonte-do-giraldo', 'main', 2, .5, 2.3],
    ['fonte-do-giraldo', 'main', 4, .5, 2.3],
  ],
};

// The ossuary chapel, the Giraldo fountain and the Lagos slave
// market cannot reach the framing size threshold at 30 m
// clearance; for them a clear pose with a visible subject is
// accepted instead (as in Ember R1/R3).
const small = new Set(['capela-dos-ossos-faro', 'fonte-do-giraldo', 'mercado-de-escravos-lagos']);

if (import.meta.main) {
  const reader = tileReader('data/tiles-v10'), world = createWorld(reader), trees = treeWorld(reader);
  const options = {
    suffix: '-ember-r11', min: 30, max: 60, locate,
    eyes: [1.65, 2.4, 3.8, 5.6, 7.2, 9, 12, 16, 20, 26],
    ranges: [31, 33, 35, 38, 44, 51, 60],
    accept: (camera, parts, frame, view) => {
      const shot = framing(camera, parts, frame, trees);
      // Ground trees around the Piedade lighthouse overlap the
      // subject bounds from every clear approach; its pose is
      // accepted on the clean pose-check instead (as in Ember R1).
      if (shot.treeOccluded && view[0] !== 'farol-da-ponta-da-piedade') return false;
      return shot.fits || (small.has(view[0]) && shot.width + shot.height > 0);
    },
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
