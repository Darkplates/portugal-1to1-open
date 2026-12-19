import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['se-de-portalegre', -38.5, -2.8, 3.8, -1.42, 23, 3.4],
  ['se-de-faro', .35, 25.8, 12.2, .55, 17, 10.1],
  ['mercados-de-olhao', -25, -14.8, 3.7, 2.85, 20, 5.2],
  ['mercados-de-olhao', 7.4, -.4, 3.2, -1.48, 12.3, 4.3, '-east'],
  ['mercado-de-escravos-lagos', 7.8, 1, 5.1, 1.15, 11, 6.3],
  ['sao-francisco-evora', -9, 32, 13.7, -.21, 25, 13.1],
  ['igrejas-do-castelo-de-tavira', -8.7, 2.45, 5, -.43, 13, 5.4],
  ['igrejas-do-castelo-de-tavira', 11.6, 42, 2.6, .24, 13, 4.5, '-santiago'],
];

if (import.meta.main) generate(views);
