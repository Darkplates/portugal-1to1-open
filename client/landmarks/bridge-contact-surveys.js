import { W274_PLANS } from './norte/w274-plans.js';
import { W286_PLANS } from './norte/w286-plans.js';
import { NORTE_BRIDGE_CONTACTS, NORTE_BRIDGE_JOINS } from './norte/bridge-contacts.js';

const arouca = W286_PLANS['ponte-516-arouca'];
const damIds = [
  'barragem-do-pocinho', 'barragem-de-crestuma-lever', 'barragem-da-regua', 'barragem-da-canicada',
];

export const SURVEYED_DECK_SITES = Object.fromEntries(damIds.map(id => [id, W274_PLANS[id]]));

export const AROUCA_CONTACT = Array.from({ length: 128 }, (_, i) => {
  const t = i / 127;
  const [[start, low], [end, high]] = arouca.ends;
  const sag = 23.4;
  // 127 four-metre trays, 14 cm above the end datums. The contact test
  // compares these values with the independent regional grating model.
  return [start + (end - start) * t,
    arouca.groundM + low + (high - low) * t + .14 - 4 * sag * t * (1 - t)];
});

// Coordinates in the surveyed model's local frame. Heights are the final
// pavement contacts, including the 5 cm ribbon lift. Eiffel's lower floor
// has a separate track base, above which Ground builds the running rails.
export const EIFFEL_RAIL_BASE = 10.8;

export const SURVEYED_DECK_CONTACTS = [
  {
    id: 'barragem-do-pocinho',
    ways: W274_PLANS['barragem-do-pocinho'].road,
    joins: [478062888, 208137691],
    span: [-95.631, 318.47],
    approaches: [[-105.979, 138.34], [356.063, 142.81]],
  },
  {
    id: 'barragem-de-crestuma-lever',
    ways: W274_PLANS['barragem-de-crestuma-lever'].road,
    joins: [25410767, 1436779087],
    span: [-151.777, 295],
    approaches: [[-164.549, 29.69], [317.866, 25.42]],
  },
  {
    id: 'barragem-da-regua',
    ways: W274_PLANS['barragem-da-regua'].road,
    joins: [1462949341, 1424661540],
    span: [-162.463, 185.576],
    approaches: [[-169.898, 82.07], [213.672, 84.73]],
  },
  {
    id: 'barragem-da-canicada',
    ways: W274_PLANS['barragem-da-canicada'].road,
    span: [-101.163, 102.325],
    approaches: [[-109.563, 161.5], [112.978, 165.20]],
  },
].map(grade => {
  const { crest } = SURVEYED_DECK_SITES[grade.id];
  const [start, end] = grade.approaches;
  return { ...grade, knots: [start, ...grade.span.map(x => [x, crest]), end] };
});

SURVEYED_DECK_CONTACTS.push(
  ...NORTE_BRIDGE_CONTACTS,
  {
    id: 'ponte-eiffel-viana', ways: [37614814], joins: [105612658],
    // At the turn off the steelwork, the approach takes over the pavement
    // supports. The single OSM road continues for another 224 m in Darque.
    span: [-251, 323.72],
    knots: [[-375.605, 6.60], [-251, 15], [323.72, 15], [506.654, 4.11]],
  },
  {
    id: 'ponte-eiffel-viana', ways: [421326648], joins: [421326645, 225287839],
    // These clip stations come from the rail endpoints in the decoded tiles.
    span: [-323.725, 323.717], lift: 0,
    knots: [[-399.626, 7.71], [-323.725, EIFFEL_RAIL_BASE],
      [323.717, EIFFEL_RAIL_BASE], [478.423, 5.09]],
  },
  {
    id: 'ponte-rodoviaria-da-regua', ways: [1346335316], joins: [31567548, 46986280],
    span: [-172.29, 172.30],
    knots: [[-211.788, 81.87], [-172.29, 72.85], [172.30, 72.85], [176.377, 72.62]],
  },
);

// The outer road can run obliquely to the bridge. Each row is scoped to one
// connected way, oriented between two mapped nodes and stripped of ownership.
export const SURVEYED_DECK_JOINS = [
  ...NORTE_BRIDGE_JOINS,
  ['barragem-da-canicada', 141790606, [-109.562, 46.288, 161.5], [-109.242, 83.267, 159.33]],
  ['barragem-da-canicada', 183404426, [112.977, 44.521, 165.20], [131.408, 64.954, 172.77]],
  ['ponte-rodoviaria-da-regua', 31567550, [176.376, .038, 72.62], [192.402, -7.163, 70.49]],
  ['ponte-rodoviaria-da-regua', 826459178, [176.376, .038, 72.62], [193.905, 8.488, 70.92]],
];
