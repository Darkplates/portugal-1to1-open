import { checkModels, checkReveals } from './w345-checks.mjs';
import { beforeRound4 } from './w345-audit.mjs';
import { views } from './w345-r4-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r4.json' with { type: 'json' };

// Count complete aperture backs. Every vertex of the inset glass or
// shadow must also be a vertex of the surrounding masonry reveal.
const openings = {
  'farol-de-alfanzina': 43,
  'castelo-de-mertola': 13,
  'castelo-de-vide': 18,
  'castelo-de-noudar': 9,
  'farol-do-cabo-de-santa-maria': 55,
  'forte-de-sao-sebastiao': 20,
  'farol-da-ponta-da-piedade': 18,
};

checkModels(4, views, cameras, beforeRound4, id => id.startsWith('farol-') ? '.glass' : '.dark',
  (...args) => checkReveals(...args, openings));
