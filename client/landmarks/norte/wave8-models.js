import { francisco, corpus, trindade, salzedas } from './w343-ranges.js';
import { infante, grijo, frutuoso } from './w343-profiles.js';
import { keepFront, nicolau } from './w343-towers.js';
import { brejoeira, episcopal } from './w343-orders-and-domes.js';
import { marinha, lapela } from './w343-silhouettes.js';
import { passos, lamego } from './w343-squares.js';
import { clara, moncorvo } from './w343-fronts.js';
import { museum } from './w343-modern.js';
import { columns, frontOf, templePediment } from './wave4-architecture.js';
import { mogadouro } from './w343-gates.js';
import { civic } from './wave8-masonry.js';
import { avelas, rendufe, foz } from './w343-coast-and-abbeys.js';
import { leixoes, senhorDaPedra } from './wave8-waterfront.js';

function misericordia(g, { parts: [church] }, { heightM: height }) {
  civic(g, church, height, { floors: 3, spacing: 4.1, wall: 'granite', trim: 'lioz', eave: .87 });
  const front = frontOf(church);
  const width = Math.min(front.w * .58, 18);
  const facade = { ...front, x: front.at(-front.w * .23)[0], z: front.at(-front.w * .23)[1] };
  for (const y of [5.1, 9.5]) {
    facade.box(g, 'lioz', 0, y, .64, width * .91, .39, 1.25);
    facade.box(g, 'dark', 0, y + .42, .24, width * .86, 2.5, .15);
    columns(g, facade, 'lioz', 5, width * .79, y + .38, 2.79, .29);
    for (let i = -6; i <= 6; i++) facade.box(g, 'granite', i * width / 15, y + .40, 1.15, .16, .63, .18);
  }
  templePediment(g, front, 'lioz', front.w * .36, height * .86, height * .13);
}




const masonry = 'granite tile dark';
const plaster = 'white granite tile dark';
const civicStone = 'granite tile dark lioz';

export const WAVE8_MODELS = {
  'forte-de-sao-joao-da-foz': [foz, masonry, [180, 520]],
  'terminal-de-cruzeiros-de-leixoes': [leixoes, 'white concrete glass', [225, 660]],
  'museu-de-serralves': [museum, 'white concrete glass turf', [170, 480]],
  'igreja-de-santa-clara-porto': [clara, 'granite lioz tile dark', [115, 340]],
  'casa-do-infante': [infante, plaster, [145, 430]],
  'igreja-da-trindade-porto': [trindade, civicStone, [170, 520]],
  'igreja-de-sao-nicolau-porto': [nicolau, 'granite tile dark azulejo', [110, 340]],
  'paco-episcopal-do-porto': [episcopal, plaster, [165, 470]],
  'capela-do-senhor-da-pedra': [senhorDaPedra, plaster, [90, 260]],
  'convento-de-corpus-christi': [corpus, plaster, [140, 410]],
  'mosteiro-de-grijo': [grijo, civicStone, [175, 510]],
  'igreja-de-santa-marinha-gaia': [marinha, plaster, [145, 420]],
  'capela-de-sao-frutuoso': [frutuoso, masonry, [110, 340]],
  'mosteiro-de-rendufe': [rendufe, plaster, [165, 480]],
  'torre-de-lapela': [lapela, 'granite dark', [135, 420]],
  'palacio-da-brejoeira': [brejoeira, plaster, [170, 490]],
  'igreja-dos-santos-passos': [passos, 'granite lioz tile dark', [155, 450]],
  'convento-de-sao-francisco-guimaraes': [francisco, civicStone, [145, 440]],
  'misericordia-de-viana': [misericordia, civicStone],
  'castelo-de-lamego': [keepFront, masonry, [125, 380]],
  'se-de-lamego': [lamego, 'granite lioz tile dark', [170, 480]],
  'igreja-de-castro-de-avelas': [avelas, 'granite tile dark red', [110, 325]],
  'basilica-de-torre-de-moncorvo': [moncorvo, 'granite lioz tile dark', [150, 440]],
  'castelo-de-mogadouro': [mogadouro, 'granite dark', [125, 365]],
  'mosteiro-de-salzedas': [salzedas, plaster, [165, 480]],
};
