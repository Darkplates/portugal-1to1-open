import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['farol-do-cabo-de-sines', -6, -2, 13, 1.53, 56, 14],
  ['matriz-de-reguengos-de-monsaraz', -6, -6, 14, -2.52, 61, 11],
  ['se-catedral-de-beja', -22, 7, 7.5, -.91, 51, 15],
  ['estacao-ferroviaria-de-evora', -3, -2, 4.35, -2.04, 52, 10],
  ['torre-do-esporao', 5, -4, 7.7, 2.12, 50, 9.5],
  ['convento-das-bernardas', 0, -26, 5, -2.81, 64, 32],
  ['igreja-matriz-de-alvor', -15.97, -.1, 4.65, -1.72, 50, 11],
  ['igreja-matriz-de-cacela-velha', -14.97, 1.04, 3.8, -1.46, 50, 10],
];

if (import.meta.main) generate(views);
