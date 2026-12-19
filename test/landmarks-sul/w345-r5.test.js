import { checkModels, checkReveals } from './w345-checks.mjs';
import { beforeRound5 } from './w345-audit.mjs';
import { views } from './w345-r5-cameras.mjs';
import cameras from '../../tools/qa/cameras/polish-w345-r5.json' with { type: 'json' };

const openings = {
  'castelo-de-sao-joao-do-arade': 18,
  'castelo-de-marvao': 12,
  'muralhas-de-lagos': 43,
  'torre-de-beja': 18,
  'castelo-de-sines': 39,
  'torre-de-estremoz': 12,
};

checkModels(5, views, cameras, beforeRound5, () => '.dark',
  (...args) => checkReveals(...args, openings));
