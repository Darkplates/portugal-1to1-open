import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['igreja-matriz-de-portimao', 19.47, 1.5, 5.3, 1.38, 16, 5.5],
  ['capela-dos-ossos-faro', .15, 3, 2.25, .22, 6, 2.4],
  ['igreja-matriz-de-cacela-velha', -14.97, 1.04, 3.8, -1.32, 12, 4.2],
  ['largo-da-igreja-de-querenca', -13.51, 1.4, 4.4, -1.45, 13, 4.8],
  ['largo-da-igreja-de-querenca', 61, 15.9, 2.1, -.4, 14, 4.6, '-office'],
  ['igreja-matriz-de-alvor', -15.97, -.1, 4.65, -1.81, 14, 4.9],
  ['igreja-do-carmo-faro', 15.96, -1.5, 8.3, 1.34, 20, 7.9],
  ['igreja-de-santo-antonio-lagos', -8.1, -1.9, 5.6, -2.13, 11, 6.4],
];

if (import.meta.main) generate(views);
