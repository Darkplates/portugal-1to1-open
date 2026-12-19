import { generate } from './w345-r2-cameras.mjs';

// The generator resolves both camera and target to absolute heights.
export const views = [
  ['palacio-de-dom-manuel', 8, 3, 7.6, 1.27, 62, 16],
  ['castelo-de-alvito', -11, 14, 6, -.95, 56, 14],
  ['castelo-de-alvito', -12, -16, 11, .38, 77, 45, '-court'],
  ['forte-de-santo-antonio-de-belixe', -18.7, -13.6, 5.8, -2.05, 54, 15],
  ['forte-de-santo-antonio-de-belixe', 4, -4, 5.3, .39, 93, 52, '-battery'],
  ['santuario-do-senhor-jesus-da-piedade', 15.4, -6.8, 9.2, 1.92, 56, 14],
  ['teatro-das-figuras', -19, -.8, 7.8, -1.02, 89, 25],
  ['museu-da-tapecaria-de-portalegre', 5.4, 6.7, 4.7, 1.12, 50, 24],
];

if (import.meta.main) generate(views);
