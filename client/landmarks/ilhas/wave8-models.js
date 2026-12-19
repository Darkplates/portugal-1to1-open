import { picoDetails } from './civic.js';
import { axes, box, shell, window } from '../sul/wave4-geometry.js';
import { church, civic, court, lowWing } from '../sul/wave8-building.js';

const basaltChurch = ['white', 'basalt', 'dark', 'tile'];
const churchModel = options => [((g, { parts }) => church(g, parts, { trim: 'basalt', ...options })), basaltChurch];
const civicModel = (options, color) => [((g, { parts }) => civic(g, parts.main, {
  ...options, wall: 'accent', trim: 'white',
})), ['accent', 'white', 'tile', 'dark'], {}, { accent: color }];

function pico(g, { parts: { main } }, entry, tier) {
  picoDetails(g, main, tier);
  court(g, main, 'basalt', 4.3, 1.9, 8.1);
  const f = axes(main);
  box(g, 'basalt', f, f.w * 0.17, 0, 0, f.w * 0.26, 12.45, f.d * 0.43);
  box(g, 'white', f, f.w * 0.17, 12.38, 0, f.w * 0.27, 0.62, f.d * 0.44);
  for (const side of [-1, 1]) {
    for (const u of [-0.09, 0.03, 0.15, 0.27]) {
      box(g, 'basalt', f, u * f.w, 8.05, side * f.d * 0.28, 1.36, 0.9, 1.3);
    }
  }
}

function vigia(g, { parts: { main, pavilion } }) {
  civic(g, main, { height: 10, wall: 'accent', trim: 'white', rows: 2, bays: 5, style: 'veranda' });
  lowWing(g, pavilion, 'accent', 4.4, 1.28);
  const f = axes(pavilion);
  window(g, 'white', 'dark', f, 0, pavilion.center[2] + 0.6, f.d / 2, 1.7, 1.8);
}

function esperanca(g, { parts }) {
  const { convent, chapel, annex } = parts;
  lowWing(g, convent, 'white', 11.6, 2.31);
  lowWing(g, chapel, 'white', 10.2, 2.48);
  lowWing(g, annex, 'white', 7.3, 1.54);
  church(g, parts, { height: 18, eave: 10.5, rise: 2.6, trim: 'basalt', towers: [-1],
    towerStyle: 'dome', arch: 'square', sideWindows: 2 });
}

function horta(g, { parts: { main, rampart } }) {
  court(g, rampart, 'basalt', 4.15, 1.45, 1.65);
  civic(g, main, { height: 9.6, rise: 2.16, wall: 'white', trim: 'basalt', rows: 2, bays: 7,
    style: 'plain', allSides: true });
  const frame = axes(rampart);
  for (const u of [-0.24, 0.34]) {
    box(g, 'basalt', frame, frame.w * u, 0, frame.d * 0.33, 3.7, 5.75, 4.9);
  }
}

export const wave8Models = {
  'fortaleza-do-pico': [pico, ['basalt', 'white', 'dark']],
  'igreja-de-sao-pedro-funchal': churchModel({ height: 23, eave: 9.4, towerStyle: 'dome', towers: [-1],
    sideWindows: 2 }),
  'quinta-vigia': [vigia, ['accent', 'white', 'dark', 'tile'], {}, { accent: 0xd98985 }],
  'igreja-de-sao-salvador-santa-cruz': churchModel({ height: 25, eave: 10.7, arch: 'pointed',
    crest: 'gable', towerStyle: 'pyramid', towers: [1], portalWidth: 3.05 }),
  'igreja-matriz-de-sao-jorge-madeira': churchModel({ height: 24, eave: 10.5, towerStyle: 'dome', towers: [-1],
    sideWindows: 4 }),
  'reids-palace': civicModel({ height: 25, rows: 5, bays: 11, rise: 3.3, style: 'veranda', allSides: true }, 0xd8a09d),
  'palacio-de-santana': civicModel({ height: 15, rows: 2, bays: 7, rise: 2.7, style: 'baroque', doors: 3 }, 0xba5754),
  'igreja-de-sao-jose-ponta-delgada': churchModel({ height: 22, eave: 14.8, towers: [-1],
    towerStyle: 'flat', sideWindows: 4, portalWidth: 3.05 }),
  'convento-da-esperanca': [esperanca, basaltChurch],
  'igreja-de-sao-pedro-ponta-delgada': churchModel({ height: 21, eave: 10.9, towers: [1], towerStyle: 'dome',
    sideWindows: 2 }),
  'forte-de-santa-cruz-horta': [horta, ['white', 'basalt', 'dark', 'tile']],
  'igreja-do-santissimo-salvador-horta': churchModel({ height: 25, eave: 13.5, towers: [-1, 1],
    towerStyle: 'dome', sideWindows: 4, portalWidth: 3.15 }),
};
