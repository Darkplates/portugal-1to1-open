import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['mae-soberana-loule', 1.52, 9.84, 6, .18, 19, 5],
  ['farol-da-ponta-do-altar', -2.6, 3.64, 3.85, .62, 15, 5.2],
  ['fortaleza-de-sagres', -7.38, -40, 6, 2.98, 21, 8],
  ['fortaleza-de-sagres', 66, 91.6, 3.78, 3.03, 20, 6.4, '-museum'],
  ['praca-marques-de-pombal-vrsa', -2, 37.4, 4.5, 3.04, 25, 5.4],
  ['praca-marques-de-pombal-vrsa', 33.6, -1, 5.9, -1.32, 18, 6.4, '-church'],
  ['castelo-de-evoramonte', -.05, -8.34, 12.3, 3.02, 24, 10.1],
  ['forte-da-ponta-da-bandeira', 0, 16.8, 3.15, -.17, 15, 4.4],
];

if (import.meta.main) generate(views);
