import { BRIDGE_PLACEMENTS, bridgeDeckHeight } from './bridge-decks.js';
import { CARMONA_PATH, EDGAR_GRADES, RAINHA_SANTA_ISABEL_GRADES, SALGUEIRO_GRADES,
  SANTA_CLARA_GRADE } from './bridge-crossing-surveys.js';
import { VASCO_RAMP_LAMPS } from './vasco-ramp-lamps.js';
import {
  APRIL25_TOWER_STATION, APRIL25_TOWER_TOP, april25CableHeight,
  VASCO_PYLON_STATION, VASCO_PYLON_TOP,
} from './bridges.js';

export const BRIDGE_LIGHT_IDS = Object.freeze([
  'ponte-25-de-abril', 'ponte-vasco-da-gama',
  'ponte-dom-luis-i', 'ponte-da-arrabida', 'ponte-do-infante', 'ponte-sao-joao', 'ponte-do-freixo',
]);

export const BRIDGE_NIGHT_REVIEW_IDS = Object.freeze([
  'ponte-do-infante', 'ponte-sao-joao', 'ponte-maria-pia', 'ponte-do-freixo',
  'ponte-edgar-cardoso', 'ponte-salgueiro-maia', 'ponte-marechal-carmona',
  'ponte-da-leziria', 'ponte-internacional-do-guadiana',
]);

// Linear radiance and physical halo radius (m). Colours are appearance
// estimates. Keep the two rows on the estuary deliberately subdued.
const WHITE = [3.45,3.35,3.07,.69], WARM = [3.36,2.38,1.44,.68];
const AMBER = [3.8,1.72,.49,.73];
const decks = {
  'ponte-25-de-abril': WHITE,
  'ponte-vasco-da-gama': [2.4,2.37,2.26,.62],
  'ponte-dom-luis-i': [3.35,2.93,2.27,.53],
  'ponte-da-arrabida': AMBER,
  'ponte-do-infante': WHITE,
  'ponte-do-freixo': [3.15,2.4,1.58,.65],
  'ponte-internacional-do-guadiana': [1.73,1.68,1.55,.29],
  'ponte-da-leziria': AMBER,
  'ponte-edgar-cardoso': WHITE,
  'ponte-salgueiro-maia': AMBER,
  'ponte-marechal-carmona': [3.3,3.05,2.69,.55],
  'ponte-de-santa-clara': WARM,
  'ponte-rainha-santa-isabel': WHITE,
};
const accents = {
  cable:[2.15,1.19,.47,.54], tower:[3.15,1.47,.53,1.17],
  stone:[2.03,1.75,1.31,1.03], aviation:[5.6,.041,.013,.89],
  footway:[1.55,1.46,1.28,.34],
};
export function bridgeRadiance(id,kind) {
  return kind==='deck' ? decks[id] ?? [3.2,2.85,2.38,.62] : accents[kind];
}

// Model-local [station, deck elevation, centre offset] control points. The
// Vasco viaduct centreline follows OSM carriageways from features-v4.
// Outside the cable-stayed span this is the ungraded v10 datum. Lamp
// stations retain this trace, with the ramp samples applied below.
export const VASCO_VIADUCT = [
  [-1550, 37.6, 211], [-1420, 33.5, 181], [-1300, 26.0, 149], [-1150, 15, 109],
  [-1045, 7.2, 81], [-918, 4.5, 51.3], [-775, 5.7, 18], [-635, 6.5, 4],
  [-550, 7.6, 0], [-414, 9.6, 0], [-413, 50, 0], [413, 50, 0], [414, 5, 0],
  [645.5, 5, 1.7], [781.4, 5, 8.9], [942.8, 5, 27.3], [1139.8, 5, 63.8],
  [1327.9, 5, 114.3], [1523, 5, 184], [1690.5, 5, 259.2], [1818.1, 5, 326.8],
  [1951.5, 5, 408.7], [2123.9, 5, 527.1], [7235.7, 5, 4135.2], [7236.7, 8.7, 4135.9],
  [7645.9, 9.2, 4418], [7804.4, 9.4, 4515.4], [7975.7, 9.6, 4612],
  [8296.9, 10, 4769.1], [8559.3, 10.3, 4878.7], [9269.2, 11.1, 5146.5],
];

const DECKS = {
  'ponte-25-de-abril': [[82, 14.6, 8, 38]],
  'ponte-dom-luis-i': [[62.5, 4.99, 1.08, 18], [10.5, 4.3, 4.5, 18, 178.8, 30.5]],
  'ponte-da-arrabida': [[70, 12.85, 8, 41]],
  'ponte-do-freixo': [[26.8, 17.4, 7, 31.5]],
  'ponte-da-leziria': [[5,13.74,8,42,864,-8]],
  'ponte-edgar-cardoso': [[5,8.6,7,40.5,405]],
};

function light(plan, kind, x, y, z) {
  plan.push({ kind, x, y, z });
}

function deckRows(plan, path, edge, mount, spacing, kind = 'deck') {
  const lengths = path.slice(1).map(([x, , z], i) => Math.hypot(x - path[i][0], z - path[i][2]));
  const length = lengths.reduce((sum, segment) => sum + segment, 0);
  const count = Math.round(length / spacing);
  const step = length / count;
  let segment = 0, start = 0;
  for (let i = 0; i < count; i++) {
    const distance = (i + 0.5) * step;
    while (distance > start + lengths[segment]) start += lengths[segment++];
    const [x0, y0, z0] = path[segment], [x1, y1, z1] = path[segment + 1];
    const t = (distance - start) / lengths[segment];
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t + mount, z = z0 + (z1 - z0) * t;
    const dx = (z0 - z1) * edge / lengths[segment], dz = (x1 - x0) * edge / lengths[segment];
    light(plan, kind, x - dx, y, z - dz);
    if (edge) light(plan, kind, x + dx, y, z + dz);
  }
}

/** Place light heads in the same local metre frame as the landmark model. */
export function bridgeLightPlan(id) {
  const plan = [];
  if (id === 'ponte-marechal-carmona') {
    deckRows(plan,CARMONA_PATH,4.9,5.9,20.35);
    return plan;
  }
  if (id === 'ponte-do-infante') {
    const half = BRIDGE_PLACEMENTS[id][3] / 2;
    const path = [[-half,73.8,0],[half,73.8,0]];
    deckRows(plan,path,0,6.3,30.5);
    deckRows(plan,path,9.43,1.06,24,'footway');
    return plan;
  }
  if (id === 'ponte-internacional-do-guadiana') {
    // IP lists roadway illumination separately from ornamental and navigation
    // systems. Completed-work images show no high poles on the stayed deck.
    // Reproduce low lights at its parapets with estimated spacing and optics.
    const half = BRIDGE_PLACEMENTS[id][3] / 2;
    deckRows(plan, [[-half,24.6,0],[half,24.6,0]], 7.84, .86, 33.3);
    for (const x of [-162,162]) light(plan,'aviation',x,100.16,0);
    return plan;
  }
  if (id === 'ponte-sao-joao') {
    // IP's replacement contract covers deck and access lighting. Represent
    // the bridge as low railway service lighting, clear of the track envelope.
    const half = BRIDGE_PLACEMENTS[id][3] / 2;
    deckRows(plan, [[-half,64.8,0],[half,64.8,0]], 5.7, 1.1, 44.2,'footway');
    return plan;
  }
  if (id === 'ponte-vasco-da-gama') {
    deckRows(plan, VASCO_VIADUCT, 15.3, 8, 42);
    // Keep the original stations for both rows. Ground supplies separate
    // profiles for the two carriageways between the stay span and viaduct.
    for (const [index, surface, z] of VASCO_RAMP_LAMPS) {
      plan[index].y = surface + 8;
      plan[index].z = z;
    }
    for (const x of [-VASCO_PYLON_STATION, VASCO_PYLON_STATION]) {
      for (const z of [-12.2, 12.2]) light(plan, 'aviation', x, VASCO_PYLON_TOP + 0.45, z);
      for (const s of [-1,1]) {
        light(plan,'stone',x,132,s*15.3);
        light(plan,'stone',x,55,s*20);
      }
    }
    return plan;
  }
  for (const [deck, edge, mount, spacing, length = BRIDGE_PLACEMENTS[id][3], centre = 0, kind] of DECKS[id] ?? []) {
    const z=id==='ponte-da-leziria'?-.55:0;
    deckRows(plan, [[centre - length / 2, deck, z], [centre + length / 2, deck, z]], edge, mount, spacing, kind);
  }
  if (id==='ponte-edgar-cardoso') {
    for (const p of plan) {
      const profile = EDGAR_GRADES[p.z>0?1:0];
      p.z=p.z>0?8.04:-8.57-.002*p.x-.011*Math.max(0,p.x);
      p.y=bridgeDeckHeight(profile,p.x)+7.05;
    }
    for (const x of [-112.5,112.5]) for (const z of [9.8,-10.33-.002*x-.011*Math.max(0,x)])
      light(plan,'aviation',x,58.56,z);
  }
  if (id==='ponte-salgueiro-maia') {
    const half = BRIDGE_PLACEMENTS[id][3] / 2;
    // Sample each carriageway at its own grade, with the heads inside the
    // 10.96 m edge of the slab. The amber optics match the original rows.
    deckRows(plan, [[-half,0,0],[half,0,0]], 10.81, 0, 38);
    for (const head of plan) {
      head.y = bridgeDeckHeight(SALGUEIRO_GRADES[head.z > 0 ? 1 : 0], head.x) + 7;
      head.z += .46 + .00045 * head.x;
    }
    for (const x of [-123,123]) light(plan,'aviation',x,78.63-.00285*x,.46+.00045*x);
  }
  if (id==='ponte-de-santa-clara') {
    deckRows(plan,SANTA_CLARA_GRADE.map(([x,y])=>[x,y,0]),8.74,5,27);
  }
  if (id==='ponte-rainha-santa-isabel') {
    const [north,south]=RAINHA_SANTA_ISABEL_GRADES;
    const path = [[-96,0,0],[231,0,0]];
    deckRows(plan,path,14.23,7,33);
    for (const head of plan) head.y = bridgeDeckHeight(head.z < 0 ? north : south, head.x) + 7;
    light(plan,'aviation',-73*Math.tan(8*Math.PI/180),90.3,0);
  }
  if (id === 'ponte-25-de-abril') {
    for (const z of [-14.6, 14.6]) {
      for (let x = -960; x <= 960; x += 40) {
        light(plan, 'cable', x, april25CableHeight(x) + 0.4, z+Math.sign(z)*.36);
      }
      for (const x of [-APRIL25_TOWER_STATION, APRIL25_TOWER_STATION]) {
        for (const y of [29,65,108,150,179]) light(plan,'tower',x,y,Math.sign(z)*17.95);
        light(plan, 'aviation', x, APRIL25_TOWER_TOP + 0.45, z);
        for (const y of [106, 148]) light(plan, 'aviation', x, y, z + Math.sign(z) * 3.5);
      }
    }
  }
  return plan;
}
