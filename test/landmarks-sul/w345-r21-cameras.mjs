import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['falesia-do-peneco', -118.33, 59.33, 10.4, -0.37, 48, 15],
  ['enseada-do-carvoeiro', 22, -55, 9, -0.35, 69, 18],
  ['fortaleza-de-sagres', 20.97, 57.97, 4.65, 0.15, 39, 50],
  ['praca-gil-eanes', -2.72, 27.23, 1, 0.26, 28, 10],
  ['praca-da-republica-elvas', -27, 8, 1, 0.7, 35, 10],
  ['praca-da-republica-tavira', -8.13, 25.2, -1, 0.27, 32, 12],
  ['fortaleza-de-santa-catarina', -15, -23, 0, 1.1, 43, 20],
];

if (import.meta.main) generate(views);
