import { trindade, aparicoes, carvoeiro, penedo, figueira } from './w344-round17.js';
import { machado, lousa } from './w344-round10.js';
import { viseu } from './w344-round4.js';
import { valega, capitania, guarda } from './w344-round3.js';
import { withRanges } from './w344-faces.js';
import { dome } from '../lisboa/geometry.js';

function manga(g, [p], h) {
  const { x, z, w, d } = p;
  const y = g.geographicElevation ? p.y : 0;
  const edges = 12 + g.detail * 4;
  g.cylinder('lioz', x, y, z, 2.65, 0.5, edges);
  g.cylinder('lioz', x, y + 0.49, z, 1.84, 0.52, edges);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const cx = x + Math.cos(a) * 1.65, cz = z + Math.sin(a) * 1.65;
    g.cylinder('lioz', cx, y + 1, cz, 0.23, 3.83, 8 + g.detail * 2, 0.84);
    g.box('sandstone', cx, y + 4.7, cz, 0.59, 0.3, 0.59);
    // Ember s0 r52: square sandstone plinths under the eight columns
    // of the Manga kiosk and wider abacus slabs over their capitals.
    g.box('sandstone', cx, y + 0.98, cz, 0.68, 0.2, 0.68);
    g.box('sandstone', cx, y + 4.98, cz, 0.76, 0.18, 0.76);
  }
  // Ember s0 r52: a moulded lioz ring crowning the drum below the
  // architrave, and a projecting base ring at the temple foot.
  g.cylinder('lioz', x, y + 4.78, z, 2.2, 0.22, edges);
  g.cylinder('lioz', x, y + 0.3, z, 2.74, 0.18, edges);
  g.cylinder('lioz', x, y + 5, z, 2.12, 0.62, edges);
  dome(g, 'sandstone', 'lioz', x, y + 5.62, z, 2.05, 2.75, { ribCount: 8 });
  g.cylinder('lioz', x, y + 8.29, z, 0.34, h - 8.29, 8, 0.37);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const cx = x + sx * w * 0.36, cz = z + sz * d * 0.36;
    g.cylinder('lioz', cx, y, cz, 1.46, 4.6, edges);
    dome(g, 'sandstone', undefined, cx, y + 4.6, cz, 1.57, 2.5);
    g.cylinder('dark', cx, y + 4.03, cz, 1.48, 0.13, edges);
    g.beam('lioz', [cx, y + 1.2, cz], [x + sx * 1.25, y + 1.1, z + sz * 1.25], 0.82, 0.51);
    // Ember s0 r52: sandstone plinth slabs at the feet of the four
    // corner turrets and a capital slab under each little dome.
    g.box('sandstone', cx, y + 0.1, cz, 3.3, 0.22, 3.3);
    g.box('sandstone', cx, y + 4.38, cz, 3.35, 0.2, 3.35);
  }
  for (const side of [-1, 1]) g.box('navy', x, y + 0.02, z + side * d * 0.33, w * 0.45, 0.10, d * 0.23);
  // Ember s0 r52: sandstone coping strips along the long edges of
  // the water mirror that carries the temple.
  for (const side of [-1, 1])
    g.box('sandstone', x, y + 0.14, z + side * d * 0.445, w * 0.48, 0.08, 0.3);
}

export const WAVE7_MODELS = {
  'basilica-da-santissima-trindade': [withRanges(trindade), 'white concrete glass dark'],
  'capelinha-das-aparicoes': [withRanges(aparicoes), 'white concrete glass tile'],
  'museu-nacional-de-machado-de-castro': [withRanges(machado), 'lioz tile white dark'],
  'claustro-da-manga': [manga, 'lioz sandstone dark navy'],
  'farol-do-cabo-carvoeiro': [withRanges(carvoeiro), 'white lioz glass red'],
  'igreja-matriz-de-valega': [withRanges(valega), 'white tile dark polychrome'],
  'castelo-da-lousa': [withRanges(lousa), 'granite lioz dark'],
  'igreja-da-misericordia-de-viseu': [withRanges(viseu), 'white granite tile dark'],
  'farol-do-penedo-da-saudade': [withRanges(penedo), 'white lioz glass red'],
  'forte-de-santa-catarina-figueira': [withRanges(figueira), 'white sandstone red dark'],
  'antiga-capitania-de-aveiro': [withRanges(capitania), 'white granite tile dark'],
  'torre-de-menagem-da-guarda': [withRanges(guarda), 'granite sandstone dark'],
};
