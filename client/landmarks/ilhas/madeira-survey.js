import { project, unproject } from '../../../shared/geo.js';
import { MADEIRA_ZONE, RUNWAY_WAY } from './madeira-tiles.js';
import { grounding } from './w221-survey.js';
import { entries } from './survey-registry.js';

export { MADEIRA_ZONE, MONTE_STEPS_WAY, RUNWAY_WAY } from './madeira-tiles.js';

// Projected controls from features-v4 (OSM contributors, ODbL).
const runwayStart = [2694.35, -16567.28];
const runwayWayEnd = [3268.12, -15985.55];
const runwayEnd = [3372.24, -15880.59];
const de = runwayWayEnd[0] - runwayStart[0], dn = runwayWayEnd[1] - runwayStart[1];
const wayLength = Math.hypot(de, dn);
const east = de / wayLength, north = dn / wayLength;
const runwayStation = ([e, n]) => (e - runwayStart[0]) * east + (n - runwayStart[1]) * north;
const station = wayLength / 2;

export const runway = Object.freeze({
  station, wayLength, length: runwayStation(runwayEnd), altitude: 57.24, left: -53, right: 125,
  rotationDeg: -Math.atan2(north, east) * 180 / Math.PI,
  columnRows: 30, columnBays: 6, pitch: 32, firstRow: 16, firstColumn: -44,
});

export function runwayCoordinates(e, n) {
  const x = e - runwayStart[0], y = n - runwayStart[1];
  return [x * east + y * north, x * north - y * east];
}

export function runwayPoint(x, z) {
  return [runwayStart[0] + x * east + z * north, runwayStart[1] + x * north - z * east];
}

const bayAnchor = [-16389.76, -22542.88];
export const harbour = Object.freeze({
  anchor: bayAnchor,
  // The mapped piers bookend the harbour head. The graded slipway is a
  // working reconstruction between them at the mapped shore.
  ramp: [
    [-16428.20, -22387.15, 2.85], [-16417.23, -22390.03, 2.85],
    [-16432.12, -22402.10, -.28], [-16421.15, -22404.98, -.28],
  ],
  terrace: [
    [-16344.30, -22400.45], [-16340.35, -22400.34],
    [-16339.27, -22392.93], [-16344.10, -22392.64],
  ],
  lookoutHeight: 23.35,
});

function structure(id, name, [e, n], radius, rotationDeg, heightM, widthM, depthM, sourceRefs) {
  const [lon, lat] = unproject(MADEIRA_ZONE, e, n);
  return {
    id, name, lat, lon, zone: MADEIRA_ZONE, radius, rotationDeg, heightM, widthM, depthM,
    groundM: 0, mode: 'structure', heightRef: 'sea', osmIds: [], match: { names: [name] }, sourceRefs,
  };
}

export const madeiraEntries = [
  structure('aeroporto-da-madeira-pista', 'Pista elevada do Aeroporto da Madeira',
    runwayPoint(station, 0), 550, runway.rotationDeg, runway.altitude, runway.length, 178,
    [['l', RUNWAY_WAY], ['a', 133790788], ['l', 1425301605]]),
  { ...structure('baia-de-camara-de-lobos', 'Baía de Câmara de Lobos', bayAnchor, 190, 0,
    harbour.lookoutHeight + 1, 150, 200, [['p', 13721351765], ['p', 1832777805], ['l', 670481363],
      ['l', 1116563563], ['l', 1116563564]]),
    // The survey point sits offshore. Stream the model with the slipway and harbour.
    mountTile: Object.freeze([-33, -44]) },
];

const monte = entries.find(entry => entry.id === 'igreja-do-monte');
const [monteE, monteN] = project(MADEIRA_ZONE, monte.lon, monte.lat);
const radians = monte.rotationDeg * Math.PI / 180;
const cos = Math.cos(radians), sin = Math.sin(radians);

export function montePoint(x, z) {
  return [monteE + cos * x - sin * z, monteN - sin * x - cos * z];
}

export const monteStair = grounding[monte.id];
