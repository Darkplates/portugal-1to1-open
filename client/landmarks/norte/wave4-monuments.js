export { raio } from './w343-street.js';
import { battlements } from '../geometry.js';
import { archOpening, cross, dimensions, hipRoof, prism } from './geometry.js';
import { church, classical, columns, facadeWindows, frontOf, shell } from './wave4-architecture.js';

export { santaClara } from './w343-coast-and-abbeys.js';

export { casino } from './w343-fronts.js';

function throughGate(g, stone, x, y, z, w, d, h, opening, spring, rise, trim = stone) {
  const pier = (w - opening) / 2;
  for (const side of [-1, 1]) {
    g.box(stone, x + side * (opening + pier) / 2, y, z, pier, h, d);
  }
  archOpening(g, stone, x, y + spring, z, opening, rise, y + h, d, g.detail >= 2 ? 18 : 10);
  for (const side of [-1, 1]) {
    for (const u of [-1, 1]) g.box(trim, x + u * opening * .53, y, z + side * d * .50, .33, spring, .33);
  }
}

export { caminha } from './w343-profiles.js';

export function oliveira(g, { parts }, { heightM: h }) {
  const [churchPart, shelter] = parts;
  church(g, churchPart, h, { towers: [-1], towerType: 'battlements', opening: 'gothic', nave: .60 });
  const { x, z, w, d } = dimensions(shelter.bounds);
  const y = shelter.at[1];
  prism(g, 'granite', shelter.rings, y - .12, y + .32);
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    g.box('granite', x + side * w * .39, y + .27, z + end * d * .39, .50, 5.35, .50);
  }
  for (const end of [-1, 1]) {
    archOpening(g, 'granite', x, y + 3.3, z + end * d * .39, w * .70, 1.85, y + 5.66, .43, 14);
  }
  hipRoof(g, 'granite', x, y + 5.62, z, w * .94, d * .94, 1.11, .26);
  g.cylinder('granite', x, y + .33, z, .32, 1.02, 8, .74);
  cross(g, 'granite', x, y + 3.75, z, 2.42);
}

export { arcoBraga } from './w343-gates.js';

export { braga as pacoBraga } from './w343-orders-and-domes.js';

export { keepFront as medievalTower } from './w343-towers.js';

export { miranda } from './w343-silhouettes.js';

export { matosinhos as bomJesusMatosinhos } from './w343-avenues.js';

export { vila as matrizVilaConde } from './w343-squares.js';

export { viana as seViana } from './w343-squares.js';

export function pacosViana(g, { parts: [part] }, { heightM: h }) {
  const { x, z, w, d, front } = dimensions(part.bounds);
  const bay = w / 3;
  for (const position of [-1, 0, 1]) {
    throughGate(g, 'granite', x + position * bay, 0, z, bay, d * .91, 4.75, bay * .72, 2.05, 1.48);
  }
  prism(g, 'granite', part.rings, 4.73, h - 1.35);
  facadeWindows(g, frontOf(part), h * .51, 1, w / 3, h * .30, 'granite', 'dark');
  battlements(g, 'granite', x, h - 1.49, z, w * .99, d * .92, 1.8, .98);
  g.ball('granite', x, h * .72, front + .22, .45, .52, .16);
}

export { basilica as congregadosBraga } from './w343-towers.js';

export { barcelos as matrizBarcelos } from './w343-squares.js';
