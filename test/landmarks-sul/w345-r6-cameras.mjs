import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['mina-de-sao-domingos', 1, 28, 3.8, .26, 15, 5.4],
  ['mina-de-sao-domingos', 190.4, 72.16, 6, .61, 10, 7.3, '-tower'],
  ['porta-nova-faro', -1.12, .76, 2.45, -.88, 7.2, 2.05],
  ['castelo-de-alcoutim', 2.32, -2.22, 2.4, -.28, 14, 4.1],
  ['monsaraz', -.03, 4.14, 3.4, .26, 9.5, 3.8],
  ['monsaraz', -139, 9.68, 9.3, 1.28, 16, 10.2, '-keep'],
  ['castelo-de-loule', -5.7, 22.95, 4, .24, 21, 6.7],
  ['forte-de-sao-clemente', 4.46, 13.7, 2.4, .26, 19, 5.5],
];

if (import.meta.main) generate(views);
