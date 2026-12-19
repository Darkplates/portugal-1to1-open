import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['farol-de-alfanzina', -.8, 4.1, 8.5, -.43, 26, 8.7],
  ['castelo-de-mertola', -15.65, -4.4, 12, .43, 25, 12],
  ['castelo-de-vide', -16.4, 10, 6, 2.85, 16, 8],
  ['castelo-de-noudar', 45.3, -10.9, 7, -1.32, 16, 9.5],
  ['farol-do-cabo-de-santa-maria', 1.4, 3.4, 20, .43, 34, 16],
  ['farol-do-cabo-de-santa-maria', -8, -12.4, 2.5, -.23, 18, 5, '-quarters'],
  ['forte-de-sao-sebastiao', 39.88, -27.3, 2, -.15, 20, 4.5],
  ['farol-da-ponta-da-piedade', .6, 8.45, 3.35, -.36, 15, 5.2],
];

if (import.meta.main) generate(views);
