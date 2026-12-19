import { ARCH, LC, MAT, ROOF, STYLE, ZONE } from './enums.js';
import { project, zoneForLonLat } from './geo.js';

export const ERA_BANDS = Object.freeze([
  'pre-1755', '1755-1880', '1880-1930', '1930-1960', '1960-1990', '1990+',
]);

const [early, rebuilding, industrial, interwar, apartment, contemporary] = ERA_BANDS;

// Every weight table sums to 100. Colours are sRGB, dimensions are in metres,
// and opening ratios are fractions of a facade bay and storey respectively.
const lime = [[0xf1eddf, 72], [0xe8e3d3, 28]];
const limestone = [[0xd4c5aa, 75], [0xbbae98, 25]];
const granite = [[0x8c867c, 62], [0xa6a090, 38]];
const basalt = [[0x494647, 75], [0x6a6561, 25]];
const timber = [[0x355448, 42], [0xf1ede3, 35], [0x653f33, 23]];
const aluminium = [[0xdedbd3, 48], [0x8c8d88, 30], [0x535751, 22]];
const clay = [[0xa4543d, 55], [0xb3674c, 28], [0x884735, 17]];
const slate = [[0x555357, 70], [0x706769, 30]];
const concrete = [[0xaaa49a, 60], [0x858580, 40]];
const noTiles = { probability: 0, placement: 'none', families: [] };

function tiles(probability, placement, families) {
  return { probability, placement, families };
}

function roof(shape, pitch, covering, { weight = 100, eaves = 'plain-clay', parapetHeight = 0, dormerProbability = 0, colors } = {}) {
  return { shape, pitch, covering, weight, eaves, parapetHeight, dormerProbability, ...(colors && { colors }) };
}

const gable = roof(ROOF.GABLED, [21, 33], 'clay-canal');
const hip = roof(ROOF.HIPPED, [24, 34], 'clay-canal', { eaves: 'portuguese-double' });
const slab = roof(ROOF.FLAT, [0, 0], 'membrane', { eaves: 'none', parapetHeight: 0.65 });

const house = {
  label: 'Rendered town house',
  massing: { type: 'small-rectangular', storeys: [1, 3] },
  floors: { ground: 3.1, upper: 2.85 },
  bays: { width: 2.75, rhythm: 'regular' },
  window: { type: 'vertical-sash', width: 0.38, height: 0.57 },
  door: 'panelled-timber',
  balcony: { type: 'iron-guard', probability: 0.24 },
  cornice: 'simple-moulding',
  roof: { options: [hip], colors: clay },
  chimney: { type: 'brick-stack', probability: 0.55 },
  wall: { finish: 'lime-render', colors: [[0xece6d6, 60], [0xe3c7a2, 24], [0xd9ac9c, 16]] },
  trimColors: limestone,
  frameColors: timber,
  shutters: { type: 'painted-louver', probability: 0.26, colors: timber },
  azulejo: noTiles,
  groundFloors: [['residential', 85], ['shopfront', 15]],
  decoration: ['stone-surround'],
};

const oldLisbon = {
  ...house, label: 'Alfama and Mouraria hillside house',
  massing: { type: 'stepped-terrace', storeys: [2, 4] },
  floors: { ground: 3, upper: 2.75 },
  bays: { width: 2.45, rhythm: 'irregular' },
  window: { type: 'vertical-casement', width: 0.36, height: 0.51 },
  roof: { options: [gable], colors: clay },
  wall: { finish: 'lime-render', colors: [[0xf0e9d8, 41], [0xe1b4a1, 24], [0xe3c38a, 23], [0xb6c4b8, 12]] },
  decoration: ['stone-surround', 'shallow-plinth'],
};

const bairroAlto = {
  ...oldLisbon, label: 'Bairro Alto row house',
  massing: { type: 'attached-townhouse', storeys: [2, 4] },
  floors: { ground: 3.35, upper: 3 },
  bays: { width: 2.75, rhythm: 'regular' },
  balcony: { type: 'iron-sacada', probability: 0.42 },
  roof: { options: [hip], colors: clay },
  groundFloors: [['residential', 65], ['shopfront', 35]],
};

const pombaline = {
  ...house, label: 'Pombaline Baixa street block',
  massing: { type: 'aligned-perimeter-block', storeys: [4, 5] },
  floors: { ground: 4.5, upper: 3.6 },
  bays: { width: 3.2, rhythm: 'regular-ranked' },
  window: { type: 'sash-and-first-floor-sacada', width: 0.48, height: 0.67 },
  door: 'stone-framed-tall',
  balcony: { type: 'iron-sacada', probability: 0.72 },
  cornice: 'continuous-stone',
  roof: { options: [
    roof(ROOF.HIPPED, [26, 36], 'clay-canal', { weight: 85, dormerProbability: 0.45 }),
    roof(ROOF.MANSARD, [54, 68], 'clay-canal', { weight: 15, dormerProbability: 0.85 }),
  ], colors: clay },
  wall: { finish: 'lime-render', colors: [[0xe5bd73, 36], [0xe6cc98, 28], [0xdcae9c, 20], [0xece3cf, 16]] },
  groundFloors: [['shopfront', 70], ['residential', 30]],
  decoration: ['lioz-surround', 'storey-band', 'stone-plinth', 'party-wall-firebreak'],
};

const industrialTiles = tiles(0.38, 'field', [['industrial', 100]]);
const gaioleiro = {
  ...pombaline, label: 'Lisbon gaioleiro tenement',
  massing: { type: 'deep-urban-tenement', storeys: [4, 6] },
  floors: { ground: 3.85, upper: 3.2 },
  bays: { width: 2.95, rhythm: 'regular-ranked' },
  window: { type: 'tall-casement', width: 0.44, height: 0.65 },
  balcony: { type: 'iron-sacada', probability: 0.63 },
  cornice: 'projecting-moulding',
  roof: { options: [
    roof(ROOF.HIPPED, [24, 33], 'clay-interlocking', { weight: 76, dormerProbability: 0.26 }),
    roof(ROOF.MANSARD, [53, 67], 'clay-canal', { weight: 24, dormerProbability: 0.85 }),
  ], colors: clay },
  azulejo: industrialTiles,
  groundFloors: [['residential', 60], ['shopfront', 40]],
  decoration: ['stone-surround', 'iron-bracket', 'tile-frieze'],
};

const azulejoTownhouse = {
  ...house, label: 'Lisbon industrial-azulejo townhouse',
  massing: { type: 'attached-townhouse', storeys: [2, 5] },
  floors: { ground: 3.45, upper: 3.1 },
  window: { type: 'tall-casement', width: 0.43, height: 0.62 },
  balcony: { type: 'iron-sacada', probability: 0.5 },
  azulejo: industrialTiles,
  decoration: ['stone-surround', 'patterned-field', 'tile-frieze'],
};

const deco = {
  ...gaioleiro, label: 'Avenidas Novas Art Deco building',
  massing: { type: 'aligned-urban-apartment', storeys: [3, 6] },
  floors: { ground: 3.95, upper: 3.25 },
  bays: { width: 3.45, rhythm: 'grouped-vertical' },
  window: { type: 'grouped-rectangular', width: 0.56, height: 0.63 },
  door: 'geometric-metal-and-glass',
  balcony: { type: 'projecting-slab', probability: 0.58 },
  cornice: 'stepped-attic',
  roof: { options: [
    roof(ROOF.HIPPED, [20, 32], 'clay-interlocking', { weight: 65, eaves: 'concealed' }),
    roof(ROOF.FLAT, [0, 0], 'membrane', { weight: 35, eaves: 'none', parapetHeight: 0.8, colors: concrete }),
  ], colors: clay },
  wall: { finish: 'fine-render', colors: [[0xe4d3b9, 43], [0xd3c3b0, 28], [0xd6ac91, 17], [0xece0ca, 12]] },
  azulejo: noTiles,
  shutters: { type: 'roller', probability: 0.16, colors: timber },
  decoration: ['vertical-fin', 'stepped-relief', 'geometric-ironwork'],
};

const interwarUrban = {
  ...deco, label: 'Interwar urban apartment building',
  bays: { width: 3.2, rhythm: 'regular' },
  window: { type: 'rectangular-casement', width: 0.47, height: 0.57 },
  door: 'panelled-timber-or-glass',
  cornice: 'simple-moulding',
  decoration: ['stone-surround', 'shallow-relief'],
};

const casaPortuguesa = {
  ...house, label: 'Casa Portuguesa villa',
  massing: { type: 'asymmetric-villa', storeys: [1, 3] },
  floors: { ground: 3.25, upper: 2.95 },
  bays: { width: 2.8, rhythm: 'irregular' },
  window: { type: 'vertical-casement', width: 0.39, height: 0.54 },
  door: 'recessed-timber',
  balcony: { type: 'arcaded-veranda', probability: 0.38 },
  cornice: 'projecting-tiled-eaves',
  roof: { options: [roof(ROOF.HIPPED, [28, 38], 'clay-canal', { eaves: 'portuguese-double' })], colors: clay },
  chimney: { type: 'rendered-stack', probability: 0.7 },
  azulejo: tiles(0.23, 'accent', [['blue-white-panel', 65], ['padrao', 25], ['figura-avulsa', 10]]),
  groundFloors: [['residential', 80], ['porch', 20]],
  decoration: ['porch-arch', 'small-tile-panel', 'stone-quoins'],
};

const civicInterwar = {
  ...casaPortuguesa, label: 'Estado Novo public building',
  massing: { type: 'symmetrical-civic-block', storeys: [2, 5] },
  floors: { ground: 4.35, upper: 3.55 },
  bays: { width: 3.4, rhythm: 'axial' },
  window: { type: 'tall-casement', width: 0.46, height: 0.62 },
  door: 'monumental-stone-portal',
  balcony: { type: 'stone-balustrade', probability: 0.2 },
  cornice: 'continuous-stone',
  shutters: { type: 'none', probability: 0, colors: timber },
  groundFloors: [['civic-entrance', 100]],
  decoration: ['axial-portal', 'stone-quoins', 'rusticated-plinth'],
};

const apartmentBlock = {
  ...house, label: 'Post-war apartment block',
  massing: { type: 'apartment-slab', storeys: [3, 9] },
  floors: { ground: 3.25, upper: 2.85 },
  bays: { width: 3.45, rhythm: 'repeated-structural-module' },
  window: { type: 'aluminium-slider', width: 0.64, height: 0.51 },
  door: 'glazed-lobby',
  balcony: { type: 'open-or-glazed-loggia', probability: 0.68 },
  cornice: 'slab-edge',
  roof: { options: [
    roof(ROOF.FLAT, [0, 0], 'membrane', { weight: 72, eaves: 'none', parapetHeight: 0.65 }),
    roof(ROOF.HIPPED, [18, 30], 'clay-interlocking', { weight: 28, colors: clay }),
  ], colors: concrete },
  chimney: { type: 'service-vent', probability: 0.65 },
  wall: { finish: 'cement-render', colors: [[0xe5ddd0, 39], [0xd7c3ad, 26], [0xb8afa5, 20], [0xb78f78, 15]] },
  trimColors: concrete,
  frameColors: aluminium,
  shutters: { type: 'roller', probability: 0.56, colors: aluminium },
  azulejo: tiles(0.23, 'band', [['plain-ceramic-grid', 100]]),
  groundFloors: [['lobby', 60], ['shopfront', 30], ['pilotis', 10]],
  decoration: ['marquise', 'ceramic-spandrel', 'exposed-slab-edge'],
};

const modern = {
  ...apartmentBlock, label: 'Contemporary housing',
  massing: { type: 'offset-volumes', storeys: [2, 7] },
  floors: { ground: 3.45, upper: 2.95 },
  bays: { width: 3.6, rhythm: 'repeated-structural-module' },
  window: { type: 'wide-recessed-glazing', width: 0.66, height: 0.64 },
  balcony: { type: 'recessed-loggia', probability: 0.5 },
  cornice: 'flush-parapet',
  roof: { options: [slab], colors: concrete },
  chimney: { type: 'service-vent', probability: 0.4 },
  wall: { finish: 'fine-render', colors: [[0xedece3, 56], [0xc6c0b5, 22], [0xa29d94, 14], [0x837566, 8]] },
  shutters: { type: 'external-screen', probability: 0.28, colors: aluminium },
  azulejo: noTiles,
  groundFloors: [['lobby', 74], ['shopfront', 26]],
  decoration: ['deep-reveal', 'shadow-joint', 'screen'],
};

const ruralModern = {
  ...modern, label: 'Late-century detached infill',
  massing: { type: 'detached-house', storeys: [1, 3] },
  floors: { ground: 3.1, upper: 2.8 },
  bays: { width: 3.1, rhythm: 'irregular' },
  door: 'recessed-timber',
  balcony: { type: 'projecting-slab', probability: 0.28 },
  roof: { options: [roof(ROOF.HIPPED, [19, 30], 'clay-interlocking')], colors: clay },
  groundFloors: [['residential', 85], ['garage', 15]],
};

const porto = {
  ...house, label: 'Porto narrow-lot townhouse',
  massing: { type: 'deep-narrow-lot', storeys: [3, 5] },
  floors: { ground: 3.75, upper: 3.2 },
  bays: { width: 2.35, rhythm: 'two-or-three-axes' },
  window: { type: 'tall-sash', width: 0.48, height: 0.68 },
  door: 'granite-framed-tall',
  balcony: { type: 'iron-sacada', probability: 0.66 },
  cornice: 'deep-stone-eaves',
  roof: { options: [gable], colors: clay },
  wall: { finish: 'lime-render', colors: [[0xddc59b, 30], [0xb76954, 19], [0xa5bbc4, 20], [0xe1d7c0, 23], [0xcb9e9c, 8]] },
  trimColors: granite,
  groundFloors: [['shopfront', 45], ['residential', 38], ['workshop', 17]],
  decoration: ['granite-surround', 'granite-plinth', 'iron-bracket'],
};

const portoTile = {
  ...porto, label: 'Porto tiled townhouse',
  azulejo: tiles(0.54, 'field', [['industrial', 72], ['porto-blue', 28]]),
};

const portoRiverside = {
  ...porto, label: 'Porto historic granite-framed row house',
  massing: { type: 'deep-narrow-lot', storeys: [3, 6] },
  bays: { width: 2.45, rhythm: 'two-or-three-axes' },
  window: { type: 'tall-french-sash', width: .43, height: .75 },
  wall: { finish: 'lime-render', colors: [[0xd4c09c, 16], [0xb69b77, 12], [0xbe9b92, 12], [0xaab8bc, 12],
    [0xdad1be, 15], [0xb7bdad, 9], [0xc5aaa1, 10], [0xc3b093, 8], [0xc5c5b9, 6]] },
  frameColors: [[0xe1ded2, 67], [0x43574c, 20], [0x635049, 13]],
  balcony: { type: 'iron-sacada', probability: .83 },
  groundFloors: [['shopfront', 52], ['residential', 32], ['workshop', 16]],
  decoration: [...porto.decoration, 'porto-street-house'],
  roof: {
    options: [
      roof(ROOF.GABLED, [25, 34], 'clay-marselha', { weight: 67, dormerProbability: .23 }),
      roof(ROOF.HIPPED, [25, 35], 'clay-marselha', { weight: 33, dormerProbability: .17 }),
    ],
    colors: [[0x9b624b, 35], [0xa76b53, 28], [0x8c5847, 23], [0xb07c60, 14]],
  },
};

const portoRiversideTile = {
  ...portoRiverside, label: 'Porto tiled townhouse',
  azulejo: tiles(.58, 'field', [['industrial', 74], ['porto-blue', 26]]),
};

const coimbra = {
  ...bairroAlto, label: 'Coimbra Alta street house',
  massing: { type: 'stepped-terrace', storeys: [2, 4] },
  bays: { width: 2.55, rhythm: 'irregular' },
  wall: { finish: 'lime-render', colors: [[0xeee7d6, 62], [0xe3c790, 23], [0xd7a895, 15]] },
  groundFloors: [['residential', 79], ['shopfront', 21]],
};

const graniteHouse = {
  ...house, label: 'Minho granite house',
  massing: { type: 'two-storey-farmhouse', storeys: [1, 2] },
  floors: { ground: 2.65, upper: 2.75 },
  bays: { width: 2.75, rhythm: 'irregular' },
  window: { type: 'small-deep-casement', width: 0.35, height: 0.5 },
  door: 'plank-in-stone-reveal',
  balcony: { type: 'stone-landing', probability: 0.23 },
  cornice: 'plain-eaves',
  wall: { finish: 'granite-rubble', colors: [[0x938d80, 57], [0xaaa191, 30], [0xbcb2a2, 13]] },
  trimColors: granite,
  chimney: { type: 'stone-stack', probability: 0.44 },
  groundFloors: [['storage', 58], ['residential', 42]],
  decoration: ['dressed-stone-reveal', 'external-stair'],
};

const solar = {
  ...graniteHouse, label: 'Minho solar',
  massing: { type: 'manor-and-wings', storeys: [2, 3] },
  floors: { ground: 3.3, upper: 3.45 },
  bays: { width: 3.1, rhythm: 'axial' },
  window: { type: 'tall-sash', width: 0.42, height: 0.61 },
  door: 'monumental-stone-portal',
  balcony: { type: 'stone-balustrade', probability: 0.38 },
  cornice: 'continuous-stone',
  wall: { finish: 'lime-render', colors: lime },
  decoration: ['external-stair', 'stone-quoins', 'armorial-panel'],
};

const minhoTown = {
  ...graniteHouse, label: 'Minho historic street house',
  massing: { type: 'narrow-street-house', storeys: [2, 4] },
  floors: { ground: 3.28, upper: 3.02 },
  bays: { width: 2.40, rhythm: 'irregular' },
  window: { type: 'tall-sash', width: .43, height: .61 },
  wall: { finish: 'lime-render', colors: [[0xf1e8d8, 41], [0xe3c184, 24], [0xd9b7a4, 17], [0xc6ced1, 18]] },
  door: 'deep-granite-framed-tall',
  trimColors: [[0x827b71, 50], [0xa29a88, 34], [0x6e6a62, 16]],
  frameColors: [[0xe5ddd0, 60], [0x3e5142, 23], [0x754836, 17]],
  azulejo: tiles(.15, 'field', [['industrial', 100]]),
  balcony: { type: 'iron-guard', probability: .78 },
  cornice: 'continuous-stone',
  roof: { options: [roof(ROOF.HIPPED, [25, 34], 'clay-canal', { weight: 67, eaves: 'portuguese-double' }),
    roof(ROOF.GABLED, [22, 32], 'clay-canal', { weight: 33, eaves: 'portuguese-double' })], colors: clay },
  groundFloors: [['residential', 56], ['shopfront', 44]],
  decoration: ['dressed-stone-reveal', 'stone-quoins', 'minho-town'],
};

const minhoTimber = {
  ...minhoTown, label: 'Minho historic street house with timber sacada',
  balcony: { type: 'timber-gallery', probability: .88 },
};

const minhoStone = {
  ...minhoTown, label: 'Minho historic granite street house',
  wall: graniteHouse.wall, azulejo: noTiles,
};

const beiraGranite = {
  ...graniteHouse, label: 'Beira historic granite village house',
  massing: { type: 'rock-adapted-house', storeys: [1, 3] },
  bays: { width: 2.45, rhythm: 'irregular' },
  roof: { options: [gable], colors: clay },
  balcony: { type: 'timber-gallery', probability: 0.15 },
  decoration: ['dressed-stone-reveal', 'exposed-lintel'],
};

const schistHouse = {
  ...beiraGranite, label: 'Beira schist village house',
  floors: { ground: 2.55, upper: 2.65 },
  bays: { width: 2.4, rhythm: 'irregular' },
  window: { type: 'small-deep-casement', width: 0.32, height: 0.46 },
  roof: { options: [
    roof(ROOF.GABLED, [21, 35], 'clay-canal', { weight: 60, colors: clay }),
    roof(ROOF.GABLED, [24, 36], 'stone-slab', { weight: 40, eaves: 'flush-stone' }),
  ], colors: slate },
  wall: { finish: 'schist-coursing', colors: [[0x675a50, 45], [0x817060, 30], [0x544d4b, 25]] },
  trimColors: [[0x9c8974, 60], [0x665954, 40]],
  frameColors: [[0x694635, 55], [0x406658, 30], [0x426b86, 15]],
  decoration: ['exposed-lintel', 'stepped-plinth'],
};

const transmontano = {
  ...beiraGranite, label: 'Trás-os-Montes house',
  massing: { type: 'storehouse-under-dwelling', storeys: [1, 2] },
  bays: { width: 2.6, rhythm: 'irregular' },
  balcony: { type: 'timber-gallery', probability: 0.45 },
  decoration: ['external-stair', 'balcao-porch', 'timber-gallery', 'dressed-stone-reveal'],
};

const transmontanoSchist = {
  ...schistHouse, label: 'Montesinho schist house',
  massing: transmontano.massing,
  balcony: transmontano.balcony,
  decoration: ['external-stair', 'balcao-porch', 'timber-gallery', 'exposed-lintel'],
};

const litoral = {
  ...house, label: 'Central coast low courtyard house',
  massing: { type: 'low-house-and-courtyard', storeys: [1, 2] },
  bays: { width: 2.9, rhythm: 'regular' },
  door: 'panelled-timber-and-cart-gate',
  balcony: { type: 'iron-guard', probability: 0.11 },
  wall: { finish: 'lime-render', colors: [[0xeee9da, 64], [0xe7c59d, 23], [0xdcb49c, 13]] },
  decoration: ['painted-plinth', 'yard-gate'],
};

const oeste = {
  ...litoral, label: 'Oeste and Ribatejo rendered house',
  wall: { finish: 'lime-render', colors: [[0xf2eee0, 72], [0xe5d5b8, 18], [0xdcb99c, 10]] },
  trimColors: [[0xc0974e, 41], [0x698399, 33], [0xcfc0a4, 26]],
  decoration: ['painted-plinth', 'painted-surround', 'farm-gate'],
};

const alentejo = {
  ...oeste, label: 'Alentejo whitewashed town house',
  floors: { ground: 2.95, upper: 2.7 },
  bays: { width: 2.8, rhythm: 'sparse' },
  window: { type: 'small-deep-casement', width: 0.33, height: 0.49 },
  balcony: { type: 'none', probability: 0 },
  cornice: 'plain-eaves',
  roof: { options: [roof(ROOF.GABLED, [15, 25], 'clay-canal')], colors: clay },
  wall: { finish: 'limewash-on-masonry', colors: lime },
  trimColors: [[0x356696, 39], [0xc39543, 41], [0x889577, 10], [0xe8e3d3, 10]],
  chimney: { type: 'massive-whitewashed', probability: 0.63 },
  groundFloors: [['residential', 95], ['shopfront', 5]],
  decoration: ['painted-barra', 'painted-surround'],
};

const monte = {
  ...alentejo, label: 'Alentejo monte farmhouse',
  massing: { type: 'farmstead-cluster', storeys: [1, 2] },
  floors: { ground: 2.8, upper: 2.6 },
  door: 'recessed-timber',
  groundFloors: [['residential', 65], ['storage', 35]],
  decoration: ['painted-barra', 'deep-kitchen-hearth', 'hearth-wing'],
};

const alentejoTown = {
  ...alentejo, label: 'Alentejo historic town house',
  massing: { type: 'attached-townhouse', storeys: [1, 3] },
  floors: { ground: 3.03, upper: 2.79 },
  bays: { width: 2.76, rhythm: 'irregular' },
  window: { type: 'small-deep-casement', width: .36, height: .49 },
  door: 'deep-recessed-timber',
  balcony: { type: 'iron-sacada', probability: .27 },
  roof: { options: [roof(ROOF.GABLED, [17, 25], 'clay-canal', { eaves: 'plain-clay' })], colors: clay },
  chimney: { type: 'tall-whitewashed-hearth', probability: .71 },
  trimColors: [[0xc8923d, 48], [0xd9a941, 28], [0x59748b, 16], [0x92908a, 8]],
  groundFloors: [['residential', 82], ['shopfront', 18]],
  decoration: [...alentejo.decoration, 'alentejo-town'],
};

const ochre = 0xc8923d, yellow = 0xd9a941, blue = 0x59748b, gray = 0x92908a;
const warmBarra = [ochre, yellow, blue, gray];
const evoraTown = {
  ...alentejoTown, label: 'Évora intramuros frontage', floors: { ground: 3.35, upper: 2.97 },
  trimColors: warmBarra.map((color, i) => [color, [51, 35, 6, 8][i]]),
  groundFloors: [['residential', 74], ['shopfront', 26]],
};
const evora = {
  ...alentejo, label: 'Évora intramuros townhouse',
  massing: evoraTown.massing,
  floors: { ground: 3.4, upper: 3.05 },
  bays: { width: 2.9, rhythm: 'regular' },
  balcony: { type: 'iron-sacada', probability: .22 },
  trimColors: [[0xc59b49, 55], [0xbca381, 24], [0xd4c5aa, 21]],
  groundFloors: evoraTown.groundFloors,
};

// Approximate historic core radii in PT-TM06. These are colour priors centred
// on the baked place labels; the weights describe an authored palette.
const alentejoCores = [
  ['Beja', 23540, -183449, 385, [56, 20, 17, 7]],
  ['Estremoz', 47420, -91446, 360, [41, 45, 4, 10]],
  ['Elvas', 84116, -86998, 480, [59, 24, 6, 11]],
  ['Monsaraz', 65714, -135646, 235, [46, 23, 23, 8]],
  ['Mértola', 41699, -224823, 245, [43, 26, 22, 9]],
].map(([name, e, n, radius, weights]) => [e, n, radius, {
  ...alentejoTown, label: `${name} historic townhouse`,
  trimColors: warmBarra.map((color, i) => [color, weights[i]]),
}]);

const algarve = {
  ...alentejo, label: 'Algarve house with platibanda',
  bays: { width: 2.85, rhythm: 'regular' },
  roof: { options: [
    roof(ROOF.HIPPED, [19, 30], 'clay-canal', { weight: 58, eaves: 'concealed', parapetHeight: 0.45 }),
    roof(ROOF.FLAT, [0, 0], 'terrace-paving', { weight: 42, eaves: 'none', parapetHeight: 0.9, colors: lime }),
  ], colors: clay },
  wall: { finish: 'limewash-on-masonry', colors: [[0xf3efe4, 76], [0xe9dfca, 17], [0xe9c5ac, 7]] },
  trimColors: [[0xe2caa4, 40], [0x75939d, 35], [0xc3a162, 25]],
  chimney: { type: 'pierced-whitewashed', probability: 0.42 },
  cornice: 'painted-platibanda',
  decoration: ['painted-surround', 'parapet-geometric-band'],
};

const olhao = {
  ...algarve, label: 'Olhão stepped terrace house',
  massing: { type: 'stacked-terrace-volumes', storeys: [1, 3] },
  door: 'panelled-timber',
  roof: { options: [roof(ROOF.FLAT, [0, 0], 'terrace-paving', { eaves: 'none', parapetHeight: 0.95 })], colors: lime },
  chimney: { type: 'rendered-stack', probability: 0.34 },
  decoration: ['acoteia', 'mirante', 'parapet-band'],
};

const lagosTown = {
  ...algarve, label: 'Lagos limewashed street frontage',
  massing: { type: 'attached-townhouse', storeys: [1, 4] },
  window: { type: 'deep-stone-framed-sash', width: .38, height: .58 },
  door: 'deep-stone-framed-tall',
  balcony: { type: 'iron-sacada', probability: .38 },
  trimColors: [[0xd3c2a2, 60], [0xbbaa8f, 27], [0x78949b, 13]],
  decoration: [...algarve.decoration, 'stone-surround'],
};

const aveiro = {
  ...azulejoTownhouse, label: 'Aveiro Art Nouveau townhouse',
  massing: { type: 'narrow-decorated-front', storeys: [2, 4] },
  bays: { width: 2.8, rhythm: 'grouped-vertical' },
  window: { type: 'curved-head-casement', width: 0.45, height: 0.63 },
  door: 'curved-stone-and-iron',
  balcony: { type: 'curved-iron-sacada', probability: 0.56 },
  cornice: 'sculpted-parapet',
  wall: { finish: 'lime-render', colors: [[0xece7d7, 45], [0xa5bcb4, 24], [0xe2bf97, 19], [0xc59088, 12]] },
  azulejo: tiles(0.62, 'frieze', [['art-nouveau', 82], ['industrial', 18]]),
  decoration: ['floral-stonework', 'curved-ironwork', 'tile-frieze'],
};

const costaNova = {
  ...litoral, label: 'Costa Nova palheiro',
  massing: { type: 'narrow-gable-cottage', storeys: [1, 2] },
  floors: { ground: 2.65, upper: 2.45 },
  bays: { width: 2.15, rhythm: 'two-or-three-axes' },
  window: { type: 'vertical-casement', width: 0.43, height: 0.53 },
  door: 'plank-door',
  balcony: { type: 'timber-gallery', probability: 0.34 },
  roof: { options: [gable], colors: clay },
  chimney: { type: 'brick-stack', probability: 0.2 },
  wall: { finish: 'timber-striped-on-white', colors: [[0xb4463e, 30], [0x3e668c, 29], [0x39725a, 22], [0xdbad49, 19]] },
  trimColors: lime,
  groundFloors: [['residential', 81], ['storage', 19]],
  decoration: ['contrasting-board-stripes', 'painted-bargeboard'],
};

const madeira = {
  ...house, label: 'Madeiran rendered house',
  massing: { type: 'slope-adapted-house', storeys: [1, 3] },
  bays: { width: 2.7, rhythm: 'regular' },
  wall: { finish: 'lime-render', colors: [[0xf0eadc, 64], [0xe3bc9c, 22], [0xd8d2c8, 14]] },
  trimColors: basalt,
  decoration: ['dark-stone-surround', 'corner-stones'],
};

const quinta = {
  ...madeira, label: 'Funchal quinta',
  massing: { type: 'garden-manor', storeys: [2, 3] },
  floors: { ground: 3.35, upper: 3.15 },
  bays: { width: 3.1, rhythm: 'axial' },
  window: { type: 'tall-sash', width: 0.46, height: 0.64 },
  balcony: { type: 'garden-veranda', probability: 0.43 },
  door: 'stone-framed-tall',
  decoration: ['garden-stair', 'dark-stone-surround', 'veranda'],
};

const santana = {
  ...madeira, label: 'Santana thatched house',
  massing: { type: 'steep-a-frame', storeys: [1, 1] },
  floors: { ground: 2.35, upper: 2.15 },
  bays: { width: 1.65, rhythm: 'axial' },
  window: { type: 'small-shuttered-casement', width: 0.38, height: 0.37 },
  door: 'painted-plank',
  balcony: { type: 'none', probability: 0 },
  cornice: 'none',
  roof: { options: [roof(ROOF.GABLED, [52, 65], 'thatch', { eaves: 'near-ground' })], colors: [[0x87674a, 65], [0x654e3a, 35]] },
  chimney: { type: 'none', probability: 0 },
  wall: { finish: 'painted-timber', colors: lime },
  trimColors: [[0xb8423d, 58], [0x34678c, 28], [0xded9ca, 14]],
  frameColors: [[0x34678c, 62], [0xb8423d, 38]],
  groundFloors: [['residential', 100]],
  decoration: ['contrasting-painted-edge', 'gable-access'],
};

const azores = {
  ...house, label: 'Azorean limewashed house',
  massing: { type: 'low-linear-house', storeys: [1, 2] },
  floors: { ground: 2.95, upper: 2.75 },
  bays: { width: 2.75, rhythm: 'regular' },
  window: { type: 'vertical-casement', width: 0.41, height: 0.55 },
  roof: { options: [roof(ROOF.GABLED, [25, 37], 'clay-canal')], colors: clay },
  chimney: { type: 'rendered-stack', probability: 0.45 },
  wall: { finish: 'limewash-on-masonry', colors: [[0xf2eee0, 84], [0xd8dbd2, 10], [0xe5ceb5, 6]] },
  trimColors: basalt,
  decoration: ['basalt-quoins', 'basalt-surround'],
};

const azoresChimney = {
  ...azores, label: 'São Miguel kitchen-chimney house',
  chimney: { type: 'azorean-hearth-stack', probability: 0.84 },
  decoration: ['basalt-quoins', 'basalt-surround', 'hearth-wing', 'ornate-chimney-cap'],
};

const imperio = {
  ...azores, label: 'Terceira império',
  massing: { type: 'small-single-room', storeys: [1, 1] },
  floors: { ground: 4.1, upper: 3 },
  bays: { width: 1.7, rhythm: 'axial' },
  window: { type: 'paired-flank-window', width: 0.42, height: 0.45 },
  door: 'central-ceremonial-door',
  balcony: { type: 'none', probability: 0 },
  cornice: 'shaped-frontispiece',
  chimney: { type: 'none', probability: 0 },
  trimColors: [[0x3f79ab, 34], [0xc86964, 27], [0xe1b656, 23], [0x689976, 16]],
  groundFloors: [['ceremonial', 100]],
  decoration: ['dated-inscription', 'painted-pilaster', 'crown-and-cross'],
};

const sintra = {
  ...casaPortuguesa, label: 'Sintra Romantic villa',
  massing: { type: 'picturesque-villa', storeys: [2, 4] },
  floors: { ground: 3.55, upper: 3.2 },
  window: { type: 'tall-casement', width: 0.42, height: 0.64 },
  balcony: { type: 'garden-veranda', probability: 0.43 },
  wall: { finish: 'lime-render', colors: [[0xe9dfc9, 40], [0xe2bc76, 25], [0xd4a39d, 20], [0xbac5a5, 15]] },
  decoration: ['projecting-bay', 'garden-stair', 'stone-surround'],
};

const belem = {
  ...house, label: 'Belém and Junqueira street house',
  massing: { type: 'attached-townhouse', storeys: [2, 4] },
  floors: { ground: 3.55, upper: 3.15 },
  bays: { width: 3.0, rhythm: 'regular-ranked' },
  window: { type: 'vertical-sash', width: 0.45, height: 0.61 },
  balcony: { type: 'iron-sacada', probability: 0.46 },
  decoration: ['lioz-surround', 'stone-plinth'],
};

const church = {
  ...house,
  massing: { type: 'nave-and-chancel', storeys: [1, 1] },
  floors: { ground: 8, upper: 3 },
  bays: { width: 3.5, rhythm: 'liturgical-bays' },
  window: { type: 'small-round-headed', width: 0.24, height: 0.35 },
  door: 'round-arch-portal',
  balcony: { type: 'none', probability: 0 },
  cornice: 'stone-corbels',
  roof: { options: [gable], colors: clay },
  chimney: { type: 'none', probability: 0 },
  shutters: { type: 'none', probability: 0, colors: timber },
  groundFloors: [['worship', 100]],
};

function limewashedChurch(label, trimColors, decoration) {
  return {
    ...church, label, trimColors, decoration,
    wall: { finish: 'limewash-on-masonry', colors: [[0xf5f2e9, 75], [0xeae6da, 25]] },
    frameColors: trimColors,
  };
}

const islandChurch = limewashedChurch('Island church with basalt dressings',
  [[0x3e3b3b, 70], [0x514b49, 30]], ['basalt-quoins', 'basalt-surround']);
const southernChurch = limewashedChurch('Southern church with painted dressings',
  [[0xc8923d, 45], [0xd9a941, 30], [0x426b91, 25]], ['painted-barra', 'painted-surround']);

export function regionalChurchProfile(archetype, style) {
  if (archetype !== ARCH.CHURCH && archetype !== ARCH.CHAPEL) return;
  if (style === STYLE.AZORES || style === STYLE.MADEIRA) return islandChurch;
  if (style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC || style === STYLE.ALGARVE) return southernChurch;
}

const romanesque = {
  ...church, label: 'Romanesque church',
  wall: { finish: 'granite-ashlar', colors: granite },
  trimColors: granite,
  decoration: ['recessed-archivolts', 'corbel-table', 'narrow-splayed-light'],
};

const gothic = {
  ...church, label: 'Gothic church',
  massing: { type: 'tall-buttressed-nave', storeys: [1, 1] },
  floors: { ground: 13, upper: 3 },
  bays: { width: 4.2, rhythm: 'liturgical-bays' },
  window: { type: 'gothic-lancet', width: 0.46, height: 0.6 },
  door: 'pointed-arch-portal', cornice: 'stone-drip-course',
  roof: { options: [roof(ROOF.GABLED, [28, 45], 'clay-canal')], colors: clay },
  wall: { finish: 'limestone-ashlar', colors: limestone },
  decoration: ['buttress', 'tracery', 'gargoyle'],
};

const manueline = {
  ...gothic, label: 'Manueline church',
  massing: { type: 'wide-vaulted-nave', storeys: [1, 1] },
  floors: { ground: 11, upper: 3 },
  window: { type: 'carved-traceried-opening', width: 0.46, height: 0.52 },
  door: 'deep-carved-portal',
  decoration: ['carved-vegetal-relief', 'rope-moulding', 'pinnacle'],
};

const mannerist = {
  ...church, label: 'Mannerist church',
  floors: { ground: 9.5, upper: 3 },
  bays: { width: 3.7, rhythm: 'axial' },
  window: { type: 'axial-rectangular', width: 0.39, height: 0.42 },
  door: 'classical-stone-portal',
  cornice: 'straight-entablature',
  decoration: ['pilaster', 'triangular-pediment', 'axial-window'],
};

const baroque = {
  ...mannerist, label: 'Baroque church',
  massing: { type: 'monumental-nave-and-towers', storeys: [1, 1] },
  floors: { ground: 12, upper: 3 },
  window: { type: 'arched-or-oculus', width: 0.45, height: 0.47 },
  door: 'pedimented-stone-portal',
  cornice: 'projecting-entablature',
  decoration: ['pilaster', 'sculpted-pediment', 'bell-tower'],
};

const modernChurch = {
  ...church, label: 'Modern church',
  massing: { type: 'sculpted-assembly-hall', storeys: [1, 1] },
  window: { type: 'clerestory-slot', width: 0.55, height: 0.22 },
  door: 'recessed-modern-portal', cornice: 'flush-parapet',
  roof: { options: [slab], colors: concrete },
  wall: { finish: 'exposed-concrete', colors: concrete },
  trimColors: concrete,
  decoration: ['deep-reveal', 'integral-cross', 'daylight-slot'],
};

const fortress = {
  ...church, label: 'Medieval castle wall and tower',
  massing: { type: 'curtain-wall-and-tower', storeys: [1, 2] },
  floors: { ground: 5.2, upper: 4.0 },
  bays: { width: 4.2, rhythm: 'sparse' },
  window: { type: 'arrow-slit', width: 0.06, height: 0.25 },
  door: 'fortified-arched-gate', cornice: 'crenellated-coping',
  roof: { options: [roof(ROOF.FLAT, [0, 0], 'stone-walkway', { eaves: 'none', parapetHeight: 1 })], colors: granite },
  wall: { finish: 'stone-rubble', colors: [[0xa29983, 54], [0x928576, 29], [0xb4a68e, 17]] },
  groundFloors: [['guarded-gate', 100]],
  decoration: ['merlon', 'batter', 'dressed-gate-jamb'],
};

const bastion = {
  ...fortress, label: 'Early modern bastioned fortification',
  massing: { type: 'low-angular-earthwork', storeys: [1, 1] },
  floors: { ground: 7, upper: 4 },
  bays: { width: 5, rhythm: 'blind' },
  window: { type: 'embrasure', width: 0.12, height: 0.15 },
  cornice: 'stone-cordon',
  roof: { options: [roof(ROOF.FLAT, [0, 0], 'earth-parade', { eaves: 'none', parapetHeight: 1.1 })], colors: [[0x797b53, 70], [0x9d8c6f, 30]] },
  decoration: ['angled-bastion', 'scarp', 'stone-cordon'],
};

function eras(before, after, nineteenth, twentieth, postwar, current) {
  const profiles = [before, after, nineteenth, twentieth, postwar, current];
  return Object.fromEntries(ERA_BANDS.map((era, i) => [era, profiles[i]]));
}

function freezeData(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeData(child);
    Object.freeze(value);
  }
  return value;
}

export const ALENTEJO_TOWN_PROFILES = freezeData([evoraTown, ...alentejoCores.map(([, , , profile]) => profile), alentejoTown]);

export function alentejoTownProfile(style, e, n, settledHistoric = false) {
  if (style === STYLE.EVORA_HISTORIC) return evoraTown;
  if (style === STYLE.ALENTEJO_WHITE) {
    return alentejoCores.find(([x, y, radius]) => (x - e) ** 2 + (y - n) ** 2 <= radius ** 2)?.[3]
      ?? (settledHistoric ? alentejoTown : undefined);
  }
}

const alentejoTownArchetypes = new Set([ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE,
  ARCH.RURAL_HOUSE, ARCH.GENERIC, ARCH.HOTEL, ARCH.CIVIC]);

export function alentejoTownBuilding(archetype, material, era) {
  return alentejoTownArchetypes.has(archetype) && (material == null || material === MAT.AUTO || material === MAT.PLASTER) &&
    era !== apartment && era !== contemporary;
}

// Appearance masks centred on historic streets and squares, in metres. The
// radii are compact typology catchments, independent of protection boundaries.
export const MINHO_TOWN_PROFILES = freezeData([minhoTown, minhoTimber, minhoStone]);
export const HISTORIC_CENTRE_PROFILES = freezeData([lagosTown]);
const formerModern = new Set([ARCH.MODERN_APARTMENT, ARCH.RETAIL_BOX, ARCH.CONTEMPORARY]);
const minhoTownHouses = new Set([ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE,
  ARCH.GENERIC, ARCH.HOTEL]);
const modernMaterials = new Set([MAT.CONCRETE, MAT.GLASS, MAT.METAL]);
const civicAreas = new Map([[ARCH.CIVIC, 600], [ARCH.HOTEL, 420], [ARCH.OFFICE, 320]]);
const townCover = new Set([LC.DEFAULT, LC.BUILTUP, LC.RESIDENTIAL, LC.PLAZA, LC.ROAD_SURFACE]);
const centreRows = [
  [STYLE.MINHO_GRANITE, [
    ['Braga', -8.4270, 41.5503, 280],
    ['Guimarães', -8.29284, 41.44297, 270, { civicRadius: 65 }],
    ['Guimarães, Toural', -8.2952, 41.4430, 290, { appearanceOnly: true }],
    ['Viana do Castelo', -8.8282, 41.6934, 235],
    ['Viana do Castelo, Praça da República', -8.8326, 41.6935, 245, { appearanceOnly: true }],
    ['Ponte de Lima', -8.5838, 41.7672, 175],
    ['Barcelos', -8.6215, 41.5297, 210],
    ['Valença', -8.6448, 42.0307, 200],
  ]],
  [STYLE.BEIRA_GRANITE, [
    ['Viseu', -7.9122, 40.6603, 250],
    ['Viseu, Rossio', -7.9125, 40.6566, 310, { appearanceOnly: true }],
    ['Lamego', -7.8095, 41.0975, 245, { appearanceRadius: 345 }],
    ['Guarda', -7.2676, 40.5373, 230],
    ['Trancoso', -7.3505, 40.7790, 230],
    ['Almeida', -6.9051, 40.7258, 190],
    ['Belmonte', -7.3513, 40.3583, 160],
    ['Castelo Mendo', -6.9471, 40.5946, 115],
    ['Castelo Novo', -7.4954, 40.0780, 125],
    ['Castelo Rodrigo', -6.9633, 40.8761, 120],
    ['Idanha-a-Velha', -7.1441, 39.9970, 125],
    ['Linhares da Beira', -7.4613, 40.5404, 140],
    ['Marialva', -7.2320, 40.9128, 115],
    ['Monsanto', -7.1150, 40.0385, 140],
    ['Sortelha', -7.2139, 40.3290, 120],
  ]],
  [STYLE.BEIRA_SCHIST, [['Piódão', -7.8245, 40.2293, 115]]],
  [STYLE.TRAS_OS_MONTES, [
    ['Chaves', -7.4705, 41.7400, 250],
    ['Bragança', -6.7486, 41.8031, 180],
    ['Vila Real', -7.7408, 41.2952, 220],
    ['Vila Real, Avenida Carvalho Araújo', -7.7464, 41.2959, 285, { appearanceOnly: true }],
  ]],
  [STYLE.COIMBRA, [['Coimbra Baixa', -8.4291, 40.2081, 255, { appearanceOnly: true }]]],
  [STYLE.AVEIRO_NOUVEAU, [['Aveiro', -8.6537, 40.6413, 275, { appearanceOnly: true }]]],
  [STYLE.CENTRO_LITORAL, [['Leiria', -8.8070, 39.7436, 240]]],
  [STYLE.OESTE_RIBATEJO, [
    ['Tomar', -8.4116, 39.6034, 220],
    ['Tomar, medieval town', -8.4151, 39.6036, 285, { appearanceOnly: true }],
    ['Óbidos', -9.1571, 39.3606, 270],
    ['Santarém', -8.6867, 39.2365, 240],
    ['Mafra', -9.3295, 38.9378, 180],
    ['Alcobaça', -8.9808, 39.5485, 200],
    ['Batalha', -8.8255, 39.6595, 140],
  ]],
  [STYLE.ALENTEJO_WHITE, [
    ['Beja', -7.8632, 38.0146, 280],
    ['Castelo Branco', -7.4951, 39.8257, 220],
    ['Castelo Branco, civic centre', -7.4913, 39.8222, 260, { appearanceOnly: true }],
    ['Portalegre', -7.4310, 39.2901, 220],
    ['Elvas', -7.1630, 38.8812, 275, { appearanceOnly: true }],
    ['Setúbal', -8.8926, 38.5244, 290, { appearanceOnly: true }],
    ['Estremoz', -7.5892, 38.8438, 220],
    ['Mértola', -7.6644, 37.6385, 190],
    ['Marvão', -7.3767, 39.3938, 115],
    ['Monsaraz', -7.3804, 38.4440, 170],
    ['Castelo de Vide', -7.4554, 39.4152, 165],
  ]],
  [STYLE.ALGARVE, [
    ['Lagos', -8.6741, 37.1017, 290],
    ['Faro', -7.9348, 37.0132, 180],
    ['Faro, Baixa', -7.9350, 37.0157, 255, { appearanceOnly: true }],
    ['Tavira', -7.6505, 37.1263, 250, { appearanceOnly: true }],
    ['Olhão', -7.8424, 37.0248, 170],
    ['Silves', -8.4393, 37.1882, 180],
  ]],
  [STYLE.SINTRA_ROMANTIC, [['Sintra', -9.3907, 38.7972, 160]]],
  [STYLE.MADEIRA, [
    ['Funchal', -16.9002, 32.6480, 180],
    ['Funchal, Sé', -16.9086, 32.6488, 285, { appearanceOnly: true }],
  ]],
  [STYLE.AZORES, [
    ['Angra do Heroísmo', -27.2196, 38.6552, 255],
    ['Horta', -28.6294, 38.5344, 170],
    ['Ponta Delgada', -25.6681, 37.7392, 235],
  ]],
];
const centresByStyle = new Map(centreRows.map(([style, rows]) => [style, rows.map(([name, lon, lat, radius, options]) => {
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  return { name, style, zone, lat, lon, e, n, radius, ...options };
})]));
export const HISTORIC_CENTRES = freezeData([...centresByStyle.values()].flat());
const groundCentres = HISTORIC_CENTRES.filter(centre => !centre.appearanceOnly);
const appearanceCentres = HISTORIC_CENTRES.map(centre => centre.appearanceRadius
  ? Object.freeze({ ...centre, radius: centre.appearanceRadius }) : centre);
export const MINHO_TOWN_CENTRES = freezeData(groundCentres.filter(centre => centre.style === STYLE.MINHO_GRANITE).map(
  ({ name, lat, lon, e, n, radius }) => ({ name, lat, lon, e, n, radius })));

export function historicCentresNearTile(zone, e, n, size, includeAppearance = false) {
  // The margin includes footprints assigned to this tile by their bbox centre.
  // Ground uses the original extent for settled frontage paving.
  return (includeAppearance ? appearanceCentres : groundCentres).filter(centre => centre.zone === zone &&
    centre.e + centre.radius + 32 >= e && centre.e - centre.radius - 32 <= e + size &&
    centre.n + centre.radius + 32 >= n && centre.n - centre.radius - 32 <= n + size);
}

export function historicCentreAt(style, zone, e, n, cover, candidates = centresByStyle.get(style)) {
  if (cover != null && !townCover.has(cover)) return;
  return candidates?.find(centre => centre.style === style && centre.zone === zone &&
    (e - centre.e) ** 2 + (n - centre.n) ** 2 <= (centre.appearanceRadius ?? centre.radius) ** 2);
}

export function minhoTownCentre(style, e, n, cover) {
  if (style !== STYLE.MINHO_GRANITE || cover != null && !townCover.has(cover)) return;
  return MINHO_TOWN_CENTRES.find(centre => (e - centre.e) ** 2 + (n - centre.n) ** 2 <= centre.radius ** 2);
}

export function historicCentreArchetype(archetype, material, { area, levels, year, era, historic = false,
  minho = false, square = false }) {
  if (!(area >= 25) || levels > 5 || year > 1950 || era === apartment ||
      era === contemporary || modernMaterials.has(material)) return;
  if (formerModern.has(archetype) && area <= (square && archetype === ARCH.RETAIL_BOX ? 360 : 320)) {
    if (era !== interwar || Number.isFinite(year) || historic) return ARCH.HISTORIC_TOWNHOUSE;
  }
  if ((!minho || square) && civicAreas.has(archetype) && levels <= 4 && area <= civicAreas.get(archetype) &&
      (era !== interwar || Number.isFinite(year) || historic)) {
    return archetype === ARCH.OFFICE ? ARCH.HISTORIC_TOWNHOUSE : archetype;
  }
  if (minho && area <= 320 && minhoTownHouses.has(archetype)) return archetype;
  if (!minho && archetype === ARCH.HISTORIC_TOWNHOUSE && area <= 320) return archetype;
}

export function minhoTownArchetype(archetype, material, evidence) {
  return historicCentreArchetype(archetype, material, { ...evidence, minho: true });
}

export function historicCentreEvidence(centre, e, n) {
  return {
    minho: centre.style === STYLE.MINHO_GRANITE,
    square: centre.civicRadius !== undefined && (e - centre.e) ** 2 + (n - centre.n) ** 2 <= centre.civicRadius ** 2,
  };
}

const bayBuildings = new Set([...formerModern, ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE,
  ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE, ARCH.OFFICE]);

export function historicCentreBays(archetype, material, { area, levels, era, year, estimated }) {
  return area > 320 && bayBuildings.has(archetype) && levels <= (estimated ? 7 : 6) &&
    !(year > 1950) && !modernVernacularEra(era) && !modernMaterials.has(material);
}

export function historicCentreHeightDisagrees(height, levels) {
  return levels > 0 && height > levels * 4.8 + .5;
}

export function minhoTownProfile(material, seed) {
  if (material === MAT.GRANITE || material === MAT.STONE || (material === MAT.AUTO && seed % 100 < 15)) return minhoStone;
  return material === MAT.WOOD || (seed >>> 12) % 100 < 32 ? minhoTimber : minhoTown;
}

export function historicCentreProfile(centre, material, seed, e, n) {
  switch (centre.style) {
    case STYLE.MINHO_GRANITE: return minhoTownProfile(material, seed);
    case STYLE.ALENTEJO_WHITE:
      return centre.name.startsWith('Castelo Branco') ? beiraGranite : alentejoTownProfile(centre.style, e, n, true);
    case STYLE.ALGARVE:
      return centre.name === 'Lagos' ? lagosTown : centre.name === 'Olhão' ? olhao : algarve;
    default: return STYLE_DATA[centre.style][STYLE_DEFAULT_ERA[centre.style]];
  }
}

export const STYLE_DATA = freezeData({
  [STYLE.DEFAULT]: eras(house, house, azulejoTownhouse, house, apartmentBlock, modern),
  [STYLE.LISBOA_BAIXA_CHIADO]: eras(oldLisbon, pombaline, gaioleiro, interwarUrban, apartmentBlock, modern),
  [STYLE.LISBOA_ALFAMA_MOURARIA]: eras(oldLisbon, oldLisbon, { ...oldLisbon, azulejo: tiles(0.26, 'field', [['industrial', 100]]) }, oldLisbon, ruralModern, ruralModern),
  [STYLE.LISBOA_BAIRRO_ALTO]: eras(bairroAlto, bairroAlto, { ...bairroAlto, azulejo: industrialTiles }, bairroAlto, ruralModern, ruralModern),
  [STYLE.LISBOA_AVENIDAS]: eras(oeste, house, gaioleiro, deco, apartmentBlock, modern),
  [STYLE.LISBOA_MODERN]: eras(oeste, house, gaioleiro, interwarUrban, apartmentBlock, modern),
  [STYLE.PORTO_HISTORIC]: eras(portoRiverside, portoRiverside, portoRiversideTile, portoRiversideTile, apartmentBlock, modern),
  [STYLE.PORTO_MODERN]: eras(graniteHouse, porto, portoTile, house, apartmentBlock, modern),
  [STYLE.COIMBRA]: eras(coimbra, coimbra, { ...coimbra, azulejo: tiles(0.20, 'field', [['industrial', 100]]) }, coimbra, apartmentBlock, modern),
  [STYLE.MINHO_GRANITE]: eras(graniteHouse, graniteHouse, graniteHouse, graniteHouse, ruralModern, ruralModern),
  [STYLE.TRAS_OS_MONTES]: eras(transmontano, transmontano, transmontano, transmontano, ruralModern, ruralModern),
  [STYLE.BEIRA_SCHIST]: eras(schistHouse, schistHouse, schistHouse, schistHouse, ruralModern, ruralModern),
  [STYLE.BEIRA_GRANITE]: eras(beiraGranite, beiraGranite, beiraGranite, beiraGranite, ruralModern, ruralModern),
  [STYLE.CENTRO_LITORAL]: eras(litoral, litoral, litoral, litoral, ruralModern, ruralModern),
  [STYLE.OESTE_RIBATEJO]: eras(oeste, oeste, oeste, oeste, ruralModern, ruralModern),
  [STYLE.ALENTEJO_WHITE]: eras(alentejo, alentejo, alentejo, alentejo, { ...ruralModern, wall: alentejo.wall, trimColors: alentejo.trimColors }, { ...modern, massing: alentejo.massing, wall: alentejo.wall, trimColors: alentejo.trimColors }),
  [STYLE.ALGARVE]: eras(algarve, algarve, algarve, algarve, { ...apartmentBlock, wall: algarve.wall }, { ...modern, wall: algarve.wall }),
  [STYLE.MADEIRA]: eras(madeira, madeira, madeira, madeira, { ...ruralModern, wall: madeira.wall, trimColors: madeira.trimColors }, { ...modern, wall: madeira.wall, trimColors: madeira.trimColors }),
  [STYLE.AZORES]: eras(azores, azores, azores, azores, { ...ruralModern, wall: azores.wall, trimColors: azores.trimColors }, { ...modern, massing: azores.massing, wall: azores.wall, trimColors: azores.trimColors }),
  [STYLE.SINTRA_ROMANTIC]: eras(house, house, sintra, casaPortuguesa, ruralModern, modern),
  [STYLE.SUBURBAN_GENERIC]: eras(house, house, house, casaPortuguesa, apartmentBlock, modern),
  [STYLE.AVEIRO_NOUVEAU]: eras(litoral, litoral, aveiro, { ...azulejoTownhouse, azulejo: tiles(0.23, 'field', [['industrial', 100]]) }, apartmentBlock, modern),
  [STYLE.EVORA_HISTORIC]: eras(evora, evora, evora, evora, { ...ruralModern, wall: evora.wall, trimColors: evora.trimColors }, { ...ruralModern, wall: evora.wall, trimColors: evora.trimColors }),
  [STYLE.BELEM]: eras(belem, belem, { ...belem, azulejo: tiles(0.24, 'field', [['industrial', 100]]) }, casaPortuguesa, apartmentBlock, modern),
});

// Appearance priors for undated fabric. These values are not inferred construction dates.
export const STYLE_DEFAULT_ERA = freezeData({
  [STYLE.DEFAULT]: rebuilding,
  [STYLE.LISBOA_BAIXA_CHIADO]: rebuilding,
  [STYLE.LISBOA_ALFAMA_MOURARIA]: early,
  [STYLE.LISBOA_BAIRRO_ALTO]: industrial,
  [STYLE.LISBOA_AVENIDAS]: interwar,
  [STYLE.LISBOA_MODERN]: apartment,
  [STYLE.PORTO_HISTORIC]: industrial,
  [STYLE.PORTO_MODERN]: apartment,
  [STYLE.COIMBRA]: rebuilding,
  [STYLE.MINHO_GRANITE]: rebuilding,
  [STYLE.TRAS_OS_MONTES]: rebuilding,
  [STYLE.BEIRA_SCHIST]: rebuilding,
  [STYLE.BEIRA_GRANITE]: rebuilding,
  [STYLE.CENTRO_LITORAL]: rebuilding,
  [STYLE.OESTE_RIBATEJO]: rebuilding,
  [STYLE.ALENTEJO_WHITE]: rebuilding,
  [STYLE.ALGARVE]: rebuilding,
  [STYLE.MADEIRA]: rebuilding,
  [STYLE.AZORES]: rebuilding,
  [STYLE.SINTRA_ROMANTIC]: industrial,
  [STYLE.SUBURBAN_GENERIC]: apartment,
  [STYLE.AVEIRO_NOUVEAU]: industrial,
  [STYLE.EVORA_HISTORIC]: rebuilding,
  [STYLE.BELEM]: rebuilding,
});

// Stable content identifiers for opt-in typologies that need evidence beyond style and era.
export const STYLE_VARIANTS = freezeData({
  pombaline, gaioleiro, 'lisbon-azulejo': azulejoTownhouse, 'art-deco': deco,
  'casa-portuguesa': casaPortuguesa, 'estado-novo-civic': civicInterwar,
  'postwar-apartment': apartmentBlock, contemporary: modern, 'porto-townhouse': portoTile,
  'minho-solar': solar, 'montesinho-schist': transmontanoSchist, 'alentejo-monte': monte,
  'olhao-terrace': olhao, 'aveiro-nouveau': aveiro, 'costa-nova-palheiro': costaNova,
  'funchal-quinta': quinta, 'santana-thatch': santana, 'sao-miguel-chimney': azoresChimney,
  'terceira-imperio': imperio, 'church-romanesque': romanesque, 'church-gothic': gothic,
  'church-manueline': manueline, 'church-mannerist': mannerist, 'church-baroque': baroque,
  'church-modern': modernChurch, 'fort-medieval': fortress, 'fort-bastioned': bastion,
});

export const REGIONAL_CHURCH_PROFILES = freezeData([islandChurch, southernChurch]);

function projectedWindow(zone, west, south, east, north) {
  const corners = [[west, south], [east, south], [west, north], [east, north]]
    .map(([lon, lat]) => project(zone, lon, lat));
  const [[minX, maxX], [minY, maxY]] = [0, 1].map(axis =>
    [Math.min(...corners.map(p => p[axis])), Math.max(...corners.map(p => p[axis]))]);
  return (e, n) => e >= minX && e <= maxX && n >= minY && n <= maxY;
}

const saoMiguel = projectedWindow(ZONE.AZORES_E, -25.87, 37.69, -25.12, 37.94);
const terceira = projectedWindow(ZONE.AZORES_C, -27.42, 38.61, -27.02, 38.82);
const funchalManors = projectedWindow(ZONE.MADEIRA, -16.973, 32.631, -16.872, 32.701);
const santanaHouses = projectedWindow(ZONE.MADEIRA, -16.927, 32.754, -16.817, 32.83);
const taviraCentre = projectedWindow(ZONE.MAINLAND, -7.655, 37.122, -7.646, 37.130);
const terraFria = projectedWindow(ZONE.MAINLAND, -7.33, 41.72, -6.48, 42.02);
const barroso = projectedWindow(ZONE.MAINLAND, -8.13, 41.60, -7.62, 41.94);
const detached = new Set([ARCH.RURAL_HOUSE, ARCH.DETACHED_HOUSE]);
const domestic = new Set([...detached, ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE]);
const shrine = new Set([...domestic, ARCH.CIVIC, ARCH.CHAPEL, ARCH.CHURCH, ARCH.GARAGE_SHED]);
const manor = new Set([...detached, ARCH.PALACE, ARCH.CIVIC, ARCH.HOTEL, ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE]);
const ruralCover = new Set([LC.GRASS, LC.SCRUB, LC.FARMLAND, LC.VINEYARD, LC.ORCHARD, LC.OLIVE_GROVE, LC.CORK_OAK,
  LC.FOREST_CONIFER, LC.FOREST_BROADLEAF, LC.FOREST_MIXED, LC.EUCALYPTUS]);
const settledCover = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.PLAZA, LC.ROAD_SURFACE, LC.INDUSTRIAL]);
export const modernVernacularEra = era => era === apartment || era === contemporary;
const foldName = name => typeof name === 'string'
  ? name.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase() : '';

export function regionalVernacularVariant({
  zone, e, n, style, archetype, area, levels, era, name, material, landcover, density, sharedWallRatio,
  historic, roofMaterial,
}) {
  if (style !== STYLE.AZORES && style !== STYLE.MADEIRA && style !== STYLE.MINHO_GRANITE &&
      style !== STYLE.ALENTEJO_WHITE) return '';
  if (!(area >= 8 && area <= 850) || levels > 3) return '';

  if (style === STYLE.AZORES && zone === ZONE.AZORES_C && area <= 85 && !(levels > 1) &&
      shrine.has(archetype) && terceira(e, n) && /^imperio(?:\s|$)/.test(foldName(name))) return 'terceira-imperio';

  if (style === STYLE.MADEIRA && zone === ZONE.MADEIRA && area <= 95 && !(levels > 1) &&
      (domestic.has(archetype) || archetype === ARCH.GARAGE_SHED) && santanaHouses(e, n) &&
      (/^(?:thatch|straw|reed)$/.test(roofMaterial ?? '') ||
        /^casas? (?:tipicas?(?: (?:de|da) santana)?|(?:de |do )?colmo)(?:$|[ (\d])/.test(foldName(name)))) {
    return 'santana-thatch';
  }
  if (modernVernacularEra(era)) return '';
  if (style === STYLE.MINHO_GRANITE && zone === ZONE.MAINLAND && area >= 110 && levels !== 1 &&
      manor.has(archetype) && (historic === 'manor' || /^solar(?:\s|$)/.test(foldName(name)))) return 'minho-solar';
  if (style === STYLE.MADEIRA && zone === ZONE.MADEIRA && area >= 110 && levels !== 1 &&
      manor.has(archetype) && funchalManors(e, n) && /^quinta (?:d[aoes]s? |[a-z])/.test(foldName(name))) {
    return 'funchal-quinta';
  }

  if (!detached.has(archetype) || area < 35 || area > 265 || levels > 2 || sharedWallRatio >= .18 ||
      material != null && material !== MAT.AUTO && material !== MAT.PLASTER ||
      settledCover.has(landcover)) return '';
  // Baked tiles retain the rural archetype and landcover but lose the
  // classifier's neighbour count. Require positive rural evidence in that path.
  const countryside = Number.isFinite(density) ? density <= 8 : archetype === ARCH.RURAL_HOUSE && ruralCover.has(landcover);
  if (!countryside) return '';
  if (style === STYLE.ALENTEJO_WHITE && zone === ZONE.MAINLAND) return 'alentejo-monte';
  if (style === STYLE.AZORES && zone === ZONE.AZORES_E && saoMiguel(e, n)) return 'sao-miguel-chimney';
  return '';
}

export function taviraTesouraSite(zone, e, n, style, archetype, area, levels, era, material) {
  return style === STYLE.ALGARVE && zone === ZONE.MAINLAND && domestic.has(archetype) &&
    area >= 52 && area <= 235 && !(levels > 3) && !modernVernacularEra(era) &&
    (material == null || material === MAT.AUTO || material === MAT.PLASTER || material === MAT.STONE) &&
    taviraCentre(e, n);
}

export function northernSlateShare(zone, e, n, style) {
  if (zone !== ZONE.MAINLAND || style !== STYLE.TRAS_OS_MONTES && style !== STYLE.MINHO_GRANITE &&
      style !== STYLE.BEIRA_GRANITE) return 0;
  return terraFria(e, n) ? .45 : barroso(e, n) ? .27 : 0;
}

function calendarYear(year, month, day = 1) {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year > 0 && day >= 1 && day <= days[month - 1] ? year : null;
}

const months = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function centuryYear(number, period) {
  const offset = { early: 20, mid: 50, late: 80 }[period] ?? 50;
  return number > 0 ? (number - 1) * 100 + offset : null;
}

function romanCentury(text) {
  if (!/^x{0,3}(?:ix|iv|v?i{0,3})$/.test(text)) return null;
  const values = { i: 1, v: 5, x: 10 };
  const digits = [...text].map(letter => values[letter]);
  return digits.reduce((sum, digit, i) => sum + (digit < digits[i + 1] ? -digit : digit), 0);
}

function dateYear(text) {
  const iso = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(text);
  if (iso) return calendarYear(Number(iso[1]), Number(iso[2]), Number(iso[3] ?? 1));
  const localDate = /^(?:(\d{1,2})[-/])?(\d{1,2})[-/](\d{4})$/.exec(text);
  if (localDate) return calendarYear(Number(localDate[3]), Number(localDate[2]), Number(localDate[1] ?? 1));
  const namedMonth = /^(\d{1,2}) de ([a-zç]+) de (\d{4})$/.exec(text);
  if (namedMonth) return calendarYear(Number(namedMonth[3]), months.indexOf(namedMonth[2]) + 1, Number(namedMonth[1]));
  const year = /^(\d{3,4})$/.exec(text);
  if (year) return Number(year[1]) || null;

  const century = /^(?:(early|mid|late)\s+)?(?:c\s*(\d{1,2})|(\d{1,2})(?:st|nd|rd|th)?\s+century)$/.exec(text);
  if (century) return centuryYear(Number(century[2] ?? century[3]), century[1]);
  const portugueseCentury = /^s[ée]c(?:ulo)?\.?\s+([ivx]+)(?:\s+d\.?\s*c\.?)?$/.exec(text);
  if (portugueseCentury) return centuryYear(romanCentury(portugueseCentury[1]));
  const decade = /^(?:(early|mid|late)\s+)?([1-9]\d{2}0)s$/.exec(text);
  if (decade) return Number(decade[2]) + ({ early: 2, mid: 5, late: 8 }[decade[1]] ?? 5);
  return null;
}

/** Parse an OSM construction date into a representative CE year or null. */
export function yearFromStartDate(value) {
  if (typeof value !== 'string' && !Number.isSafeInteger(value)) return null;
  const date = String(value).trim().toLowerCase()
    .replace(/^(?:[~≈]\s*|(?:circa|ca\.|c\.)\s*)/, '')
    .replace(/[~?]$/, '').trim();
  const single = dateYear(date);
  if (single !== null) return single;

  const centuryRange = /^c\s*(\d{1,2})\s*[-–—/]\s*c?\s*(\d{1,2})$/.exec(date);
  const romanRange = /^s[ée]c(?:ulo)?\.?\s+([ivx]+)\s*[-–—/]\s*([ivx]+)$/.exec(date);
  if (centuryRange || romanRange) {
    const first = centuryRange ? Number(centuryRange[1]) : romanCentury(romanRange[1]);
    const last = centuryRange ? Number(centuryRange[2]) : romanCentury(romanRange[2]);
    return first > 0 && last >= first ? centuryYear(last) : null;
  }

  const range = /^(.+?)(?:\.\.|\s+to\s+|\/|[–—]|\s+-\s+|\s*-\s*(?=\d{3,4}$))(.+)$/.exec(date);
  if (!range) return null;
  const first = dateYear(range[1].trim());
  const last = dateYear(range[2].trim());
  return first !== null && last !== null && first <= last ? last : null;
}

/** Return the era band for tags.start_date, or null when construction is undated. */
export function eraFromTags(tags) {
  const year = yearFromStartDate(tags?.start_date);
  if (year === null) return null;
  if (year < 1755) return early;
  if (year < 1880) return rebuilding;
  if (year < 1930) return industrial;
  if (year < 1960) return interwar;
  if (year < 1990) return apartment;
  return contemporary;
}
