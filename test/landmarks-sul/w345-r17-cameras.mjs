import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['paco-ducal-vila-vicosa', 16, 51, 9.5, 1.75, 96, 27],
  ['ermida-de-nossa-senhora-de-guadalupe', 9, .65, 3.8, 1.19, 50, 9],
  ['ermida-de-sao-bras-evora', -11, 0, 5, -1.15, 50, 10],
  ['palacio-de-estoi', -7, 11, 5.8, -.34, 55, 13],
  ['fortaleza-de-santa-catarina', -11, 3, 0, .13, 61, 20],
  ['se-de-elvas', -27, 6, 8.4, -1.22, 56, 13],
  ['misericordia-de-beja', 0, 9, 4.7, .04, 50, 9],
  ['arco-da-vila', -2, -6.5, 7.3, 3.07, 50, 10],
];

if (import.meta.main) generate(views);
