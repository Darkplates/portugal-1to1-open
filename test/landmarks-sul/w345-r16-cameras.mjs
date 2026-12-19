import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['sao-sebastiao-de-lagos', -20, 6, 9.5, -1.23, 53, 14],
  ['casino-de-troia', -22, 19, 5, -1.01, 93, 26],
  ['camara-municipal-de-evora', -18, 7, 6.2, -1.03, 51, 11],
  ['camara-municipal-de-silves', 3, 8, 5, .31, 51, 12],
  ['palacio-fialho', 20, -5, 8, 1.53, 61, 18],
  ['matriz-de-santa-barbara-de-nexe', -16, -5, 9, -1.37, 54, 14],
];

if (import.meta.main) generate(views);
