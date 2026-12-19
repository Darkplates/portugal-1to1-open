import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['convento-do-espinheiro', -5, 16, 5, .08, 69, 25],
  ['santa-maria-da-devesa', -19, 12, 8, -1.03, 51, 12],
  ['forte-de-santo-antonio-da-pedra-da-gale', -9, 8, 8, .2, 55, 24],
  ['casino-de-monte-gordo', 6, 29, 5.5, .18, 58, 11],
  ['teatro-bernardim-ribeiro', 5, 7, 6, .68, 50, 12],
  ['forte-de-almadena', 0, -3, 4, 3.15, 50, 9],
];

if (import.meta.main) generate(views);
