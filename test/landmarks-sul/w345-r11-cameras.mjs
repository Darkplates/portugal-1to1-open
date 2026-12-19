import { generate } from './w345-r2-cameras.mjs';

// Eye and target offsets are converted to absolute altitudes by generate.
export const views = [
  ['aldeia-da-armona', 4, 5, 1.94, -.16, 52, 10.1],
  ['aldeia-da-culatra', -.5, 3.8, 2.4, -.31, 51, 10],
  ['aldeia-da-culatra', 92, -3, 1.6, .39, 50, 9.5, '-houses'],
  ['muralhas-e-aqueduto-de-serpa', -138.17, 95.33, -3.4, -1.57, 50, 3.8],
  ['castelo-de-montemor-o-novo', 0, 3.8, 7.6, -.36, 52, 10],
  ['mesquita-igreja-de-mertola', 0, 7.8, 4.1, .34, 52, 11],
  ['mercado-de-loule', 0, 16.4, 5.3, .13, 74, 15.8],
  ['mercado-de-loule', 20, -16.3, 5.3, 2.77, 58, 12, '-north'],
];

if (import.meta.main) generate(views);
