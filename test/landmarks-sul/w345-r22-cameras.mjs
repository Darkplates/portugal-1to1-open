import { generate } from './w345-r2-cameras.mjs';

// Complement the first approach with the adjoining volumes and returns.
export const views = [
  ['sao-sebastiao-de-lagos', -3, 10, 8, .26, 60, 16, '-chapel'],
  ['casino-de-troia', -10, -63, 6, -2.54, 100, 34, '-end'],
  ['camara-municipal-de-evora', -17, -11, 6, -2.18, 54, 18, '-corner'],
  ['camara-municipal-de-silves', -12, 8, 6, -.69, 53, 14, '-corner'],
  ['palacio-fialho', 3, 12, 9, -.42, 64, 24, '-wings'],
  ['matriz-de-santa-barbara-de-nexe', -8, 3, 10, -.45, 59, 18, '-tower'],
];

if (import.meta.main) generate(views);
