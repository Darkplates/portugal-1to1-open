import { project } from '../../shared/geo.js';
import { isRunwayTile, MADEIRA_ZONE, RUNWAY_LANDMARK, RUNWAY_WAY } from './ilhas/madeira-tiles.js';
import { CARMONA_PATH, EDGAR_GRADES, SALGUEIRO_GRADES } from './bridge-crossing-surveys.js';
import { AROUCA_CONTACT, SURVEYED_DECK_SITES } from './bridge-contact-surveys.js';
import { NORTE_BRIDGE_CONTACTS } from './norte/bridge-contacts.js';

// Deck ways reviewed against features-v3. OSM contributors, ODbL.
// The rotation uses the landmark's local +X axis. Heights are absolute metres.
export const BRIDGE_PLACEMENTS = Object.freeze({
  'ponte-dom-luis-i': [41.1401410, -8.6095046, 76.835, 411.4],
  'ponte-da-arrabida': [41.1473960, -8.6403333, 79.835, 498.55],
  'ponte-25-de-abril': [38.6895001, -9.1770847, 80.836, 2277],
  'ponte-vasco-da-gama': [38.7858536, -9.0880937, 8.911, 826],
  'ponte-do-infante': [41.1410620, -8.6016741, 81.321, 404.71],
  'ponte-maria-pia': [41.1397465, -8.5971696, -35.603, 366.99],
  'ponte-sao-joao': [41.1384106, -8.5962802, -41.062, 1149.64],
  'ponte-do-freixo': [41.1414858, -8.5808720, 88.147, 705],
  'ponte-eiffel-viana': [41.6933401, -8.8190927, 46.313, 647.44],
  'ponte-de-lima': [41.7692820, -8.5869048, 15.08, 380],
  'ponte-sao-goncalo': [41.2688316, -8.0780265, 36.017, 69],
  'ponte-de-trajano': [41.7382596, -7.4670807, 40.531, 140],
  'ponte-antiga-de-tavira': [37.12687278, -7.6498355, -67.9, 92.94],
  'ponte-pedro-e-ines': [40.20113037, -8.42711903, -21.85, 276.68],
  'ponte-metalica-da-regua': [41.1547819, -7.7814062, -68.099, 298.60],
  'ponte-rodoviaria-da-regua': [41.1543393, -7.7802645, -69.133, 344.58],
  'ponte-internacional-do-guadiana': [37.23762866, -7.42018105, -0.2265, 666],
  'ponte-edgar-cardoso': [40.14510924644315, -8.84193047999097, -87.77, 405],
  'ponte-salgueiro-maia': [39.20123303199902, -8.680799742190635, 16.325, 570],
  'ponte-da-leziria': [39.012694603106766, -8.934058418561026, 19.7, 864],
  'ponte-marechal-carmona': [38.95672385427217, -8.979794019002123, 43.94130450274051, 1218.524],
  ...Object.fromEntries(Object.entries(SURVEYED_DECK_SITES).map(([id, site]) => [
    id, [site.lat, site.lon, site.rotationDeg, site.lengthM],
  ])),
});

// Stations in the model's +X direction. End heights use the connected baked
// approaches plus the road lift, since the terrain cell can straddle the quay.
const deckGrades = new Map([
  ['ponte-antiga-de-tavira', [[-50.23, 4.40], [-42.71, 4.51], [-29, 5.19], [-14, 5.85],
    [0, 6.10], [14, 5.89], [29, 5.24], [42.71, 4.19]]],
  ['ponte-de-lima', [[-190, 12.62], [-145, 8.29], [-112, 7.47], [-88, 7.10], [-69.57, 4.08], [-47, 6.64],
    [32, 8.22], [83, 8.34], [174, 7.06], [190.03, 6.99]]],
  ['ponte-de-trajano', [[-48.74, 348.55], [-24, 349.52], [0, 350.30], [24, 349.20], [48.73, 347.84]]],
  ['ponte-pedro-e-ines', [[-138.34, 18.52], [-115, 21.3], [0, 22.8], [115, 21.4], [138.34, 19.00]]],
  ['ponte-516-arouca', AROUCA_CONTACT],
  ...NORTE_BRIDGE_CONTACTS.map(({ id, knots }) => [id, knots]),
].map(([id, grades]) => [id, Object.freeze(grades.map(grade => Object.freeze(grade)))]));

export function bridgeGradeProfile(id) {
  return deckGrades.get(id);
}

export function bridgeDeckHeight(profile, station) {
  if (station <= profile[0][0]) return profile[0][1];
  for (let i = 1; i < profile.length; i++) {
    const [x, h] = profile[i];
    if (station > x) continue;
    const [previous, grade] = profile[i - 1];
    return grade + (h - grade) * (station - previous) / (x - previous);
  }
  return profile.at(-1)[1];
}

// A row can limit coverage to a section of a through way. The approach blend
// adjusts render height outside that interval while its procedural supports remain.
// If no height is given, keep the elevations baked for the line.
const records = {
  'ponte-dom-luis-i': [
    { ids: [98835981, 31572985, 165660757, 238911291], height: 62.5, boarding: [-203.9, 207.5] },
    { ids: [165660759, 692250278, 692250279], height: 10.5, boarding: [-58.9, 119.9] },
  ],
  'ponte-da-arrabida': [
    { ids: [12300807, 447313532, 460839288, 460839289, 460986073, 460986074], height: 70 },
  ],
  'ponte-25-de-abril': [
    { ids: [22286596, 10073105], height: 82, range: [-1138.5, 1138.5], blend: 440 },
    { ids: [26739898, 22281159], height: 73, range: [-1138.5, 1138.5], blend: 440 },
  ],
  'ponte-vasco-da-gama': [
    { ids: [405372510, 405372511], height: 50 },
  ],
  'ponte-do-infante': [{ ids: [49982592, 173072164, 460607444, 460607445], height: 73.8 }],
  'ponte-maria-pia': [{ ids: [97721378], height: 59.8 }],
  'ponte-sao-joao': [{ ids: [14262188, 142939380], height: 64.8 }],
  'ponte-do-freixo': [{ ids: [365315017, 365315019, 365315020, 390157770, 390157776,
    526113266, 526113274, 915252792, 140054045, 31983039, 365315018],
    height: 26.8, range: [-352.5, 352.5], blend: 150 }],
  'ponte-eiffel-viana': [
    { ids: [37614814], height: 15, range: [-323.72, 323.72], blend: 80 },
    { ids: [421326648], height: 10.8 },
  ],
  'ponte-de-lima': [
    { ids: [31566172], modelSurface: true },
    { ids: [200678988], height: 7.5, range: [-190, -66.62], blend: .22, modelSurface: true },
  ],
  'ponte-sao-goncalo': [{ ids: [150016241], modelSurface: true }],
  'ponte-de-trajano': [{ ids: [397520227], modelSurface: true }],
  'ponte-metalica-da-regua': [{ ids: [93750325], modelSurface: true }],
  'ponte-rodoviaria-da-regua': [{ ids: [1346335316], height: 72.85 }],
  'ponte-pedro-e-ines': [{ ids: [51281237], modelSurface: true }],
  'pontes-do-forum-aveiro': [{ ids: [541858221, 541858224, 41398069, 131114448] }],
  'forte-sao-joao-baptista-berlenga': [{ ids: [410271051, 441488438, 441488436,
    441488434, 441488439, 441488433, 441488559], modelSurface: true }],
  'ponte-antiga-de-tavira': [
    { ids: [171894084], modelSurface: true },
    { ids: [171894073], height: 4.40, range: [-50.23, -42.70], blend: .22, modelSurface: true },
  ],
  'ponte-internacional-do-guadiana': [{ ids: [105656717, 270614178, 270614182, 514922414],
    height: 24.7, range: [-333, 333], blend: 120 }],
  'ponte-dos-oito-arcos': [{ ids: [51301544], zone: 4, modelSurface: true }],
  'ponte-edgar-cardoso': [
    { ids: [278457026], profile: EDGAR_GRADES[0], range: [-202.5,202.5], blend: 45 },
    { ids: [278456056], profile: EDGAR_GRADES[1], range: [-202.5,202.5], blend: 45 },
  ],
  'ponte-salgueiro-maia': [
    { ids: [132475576], profile: SALGUEIRO_GRADES[0], range: [-285,285], blend: 50 },
    { ids: [77344939], profile: SALGUEIRO_GRADES[1], range: [-285,285], blend: 50 },
  ],
  'ponte-da-leziria': [{ ids: [346357916,346357917], height: 5, range: [-440,424], blend: 80 }],
  'ponte-marechal-carmona': [{ ids: [29103113], profile: CARMONA_PATH.map(([x, h]) => [x,h]),
    range: [-609.262,609.262], blend: 45 }],
  ...Object.fromEntries(Object.entries(SURVEYED_DECK_SITES).map(([id, site]) => [
    id, [{ ids: site.road, profile: site.path.map(([x]) => [x, site.crest]), modelSurface: true }],
  ])),
};

export const BRIDGE_MASK_ATTRIBUTE = 'aBridgeMask_';
const linesByZone = new Map();
const bridges = new Map();
export const BRIDGE_LANDMARK_IDS = Object.freeze([...Object.keys(records), RUNWAY_LANDMARK]);

for (const [landmark, decks] of Object.entries(records)) {
  const zone = decks[0].zone ?? 0;
  if (!linesByZone.has(zone)) linesByZone.set(zone, new Map());
  const byLine = linesByZone.get(zone);
  const ids = Object.freeze(decks.flatMap(deck => deck.ids));
  const attribute = BRIDGE_MASK_ATTRIBUTE + bridges.size;
  const bridge = Object.freeze({ zone, landmark, ids, attribute });
  bridges.set(landmark, bridge);
  const placement = BRIDGE_PLACEMENTS[landmark];
  for (const { ids: lines, height, range, blend, boarding, profile: authored, modelSurface = false } of decks) {
    const profile = authored ? Object.freeze(authored.map(knot => Object.freeze(knot))) : bridgeGradeProfile(landmark);
    let axis;
    if (range || boarding || profile) {
      const [lat, lon, rotation] = placement;
      const [e, n] = project(zone, lon, lat);
      const radians = rotation * Math.PI / 180;
      axis = Object.freeze({ e, n, de: Math.cos(radians), dn: -Math.sin(radians) });
    }
    const deck = Object.freeze({ bridge, height, range: range && Object.freeze(range), blend, axis, profile,
      boarding: boarding && Object.freeze(boarding), modelSurface });
    for (const id of lines) byLine.set(id, deck);
  }
}

let runwayDeck, runwayLines;
function madeiraDeck() {
  if (!runwayDeck) {
    const bridge = Object.freeze({ zone: MADEIRA_ZONE, landmark: RUNWAY_LANDMARK, ids: Object.freeze([RUNWAY_WAY]),
      attribute: BRIDGE_MASK_ATTRIBUTE + bridges.size });
    runwayDeck = Object.freeze({ bridge, modelSurface: true });
    runwayLines = new Map([[RUNWAY_WAY, runwayDeck]]);
  }
  return runwayDeck;
}

export function bridgeForLandmark(id) {
  return id === RUNWAY_LANDMARK ? madeiraDeck().bridge : bridges.get(id);
}

export function bridgeForLine(zone, id) {
  if (zone === MADEIRA_ZONE) return id === RUNWAY_WAY ? madeiraDeck() : undefined;
  return linesByZone.get(zone)?.get(id);
}

export function bridgeLinesForTile(tile) {
  if (tile.zone !== MADEIRA_ZONE) return linesByZone.get(tile.zone);
  if (isRunwayTile(tile)) {
    madeiraDeck();
    return runwayLines;
  }
}

export function bridgeStation(axis, e, n) {
  return (e - axis.e) * axis.de + (n - axis.n) * axis.dn;
}
