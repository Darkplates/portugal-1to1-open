import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ['ruinas-romanas-de-milreu', 0, 7.8, 2.4, -.52, 14, 4.1],
  ['forte-da-graca', -1.51, 45.2, 11.3, .24, 21, 14],
  ['forte-de-santa-luzia', 4.16, 7.99, 4, .18, 24, 8],
  ['fortaleza-de-juromenha', -60.77, -46.28, 8, -2.57, 14, 10.5],
  ['castelo-de-arraiolos', -20.9, -11.6, 6, -1.43, 14, 6.4],
  ['castelo-de-viana-do-alentejo', -11.4, 21, 5, -1.5, 12, 5],
  ['castelo-de-viana-do-alentejo', -16, -11.5, 2.1, .53, 14, 3.8, '-mercy'],
];

if (import.meta.main) generate(views);
