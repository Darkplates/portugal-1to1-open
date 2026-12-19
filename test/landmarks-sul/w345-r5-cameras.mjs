import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['castelo-de-sao-joao-do-arade', 3, -1, 10.1, 2.92, 26, 13],
  ['castelo-de-marvao', 92.74, 17.53, 12, -1.87, 19, 13],
  ['muralhas-de-lagos', -53.1, -26, 2.4, 3.02, 14, 4],
  ['torre-de-beja', -.9, 6.62, 20, .36, 34, 17],
  ['castelo-de-sines', .47, -19, 7.6, -.25, 16, 8],
  ['castelo-de-sines', 37.8, -11.28, 4.7, .27, 16, 6, '-museum'],
  ['torre-de-estremoz', .6, 6.05, 13.4, -.35, 24, 10],
];

if (import.meta.main) generate(views);
