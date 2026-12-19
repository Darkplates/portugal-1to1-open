import { along, dressedArch } from '../icon-geometry.js';
import { footprint } from './mesh.js';

export function angraTownHall(g, { parts: [part] }, { heightM }, detail) {
  const ring = part.rings[0];
  // The mapped west edge faces Praça Velha.
  const front = along(g, ring.at(-1), ring[0]);
  const eave = heightM * 0.78;
  const bay = front.width / 7.5;
  footprint(g, part, 'white', 'tile', -0.40, eave, heightM - eave);

  for (const height of [0.20, 5.85, eave - 0.21]) {
    front.box('trim', 0, height, 0.05, front.width, 0.22, 0.27);
  }
  for (const side of [-1, 1]) {
    for (const u of [side * bay * 1.53, side * (front.width / 2 - 0.32)]) {
      front.box('trim', u, -0.1, 0.06, 0.55, eave + 0.1, 0.32);
    }
  }
  for (let column = -3; column <= 3; column++) {
    const u = column * bay;
    const central = Math.abs(column) <= 1;
    dressedArch(front, 'trim', 'dark', { x: u, y: central ? 0.31 : 1.74, depth: 0.24,
      width: central ? 2.45 : 1.58, spring: central ? 2.97 : 1.93, rise: central ? 0.83 : 0.29,
      trim: 0.22, segments: detail ? 10 : 6 });
    if (central) {
      dressedArch(front, 'trim', 'dark', { x: u, y: 6.56, depth: 0.23,
        width: 2.18, spring: 2.47, rise: 0.65, trim: 0.20, segments: detail ? 10 : 6 });
      continue;
    }
    front.box('trim', u, 7.05, 0.06, 1.96, 2.98, 0.26);
    front.box('dark', u, 7.24, 0.19, 1.59, 2.60, 0.07);
  }
  front.box('trim', 0, 6.39, 0.42, bay * 2.86, 0.21, 0.98);
  if (detail) front.box('dark', 0, 6.62, 0.86, bay * 2.86, 0.49, 0.09);

  const halfPediment = bay * 1.59;
  front.profile('white', 0, eave, 0.24, [[-halfPediment, 0], [halfPediment, 0], [0, 2.65]], 0.44);
  const cornice = [[-halfPediment, eave, 0.47], [0, eave + 2.65, 0.47],
    [halfPediment, eave, 0.47], [-halfPediment, eave, 0.47]];
  for (let i = 1; i < cornice.length; i++) front.beam('trim', cornice[i - 1], cornice[i], 0.22);
}
