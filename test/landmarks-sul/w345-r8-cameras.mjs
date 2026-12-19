import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['convento-da-graca-evora', -8.4, 17.9, 8.6, .18, 19, 8.5],
  ['castelo-de-castro-marim', -57, 16.7, 5.6, -.67, 11, 6.4],
  ['torre-do-relogio-albufeira', 0, 0, 12, -.46, 14, 11],
  ['colegio-do-espirito-santo', 12.1, 10.6, 6, .96, 19, 6.7],
  ['igreja-da-misericordia-de-tavira', .72, 11.7, 5, -.43, 13, 5.8],
  ['igreja-da-misericordia-de-tavira', -6.7, 1, 4.7, -1.32, 13, 6.8, '-nave'],
  ['convento-da-conceicao-beja', 16.2, 20.6, 6.6, .48, 20, 6.9],
];

if (import.meta.main) generate(views);
