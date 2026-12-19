import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['matriz-de-olhao', -11, 10, 10, -.77, 54, 14],
  ['igreja-matriz-de-albufeira', 22, 5, 9, 1.36, 55, 11],
  ['estacao-ferroviaria-de-faro', 4, -2, 5.2, 2.2, 51, 11],
  ['praca-de-touros-de-beja', 1, 0, 7, .23, 71, 41],
  ['torre-das-aguias', 0, 1, 11, .33, 54, 16],
  ['cine-teatro-curvo-semedo', -17, 11, 7, -.97, 51, 12],
];

if (import.meta.main) generate(views);
