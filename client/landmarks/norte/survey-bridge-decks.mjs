import { BRIDGE_LANDMARK_IDS, BRIDGE_PLACEMENTS, bridgeForLine } from '../bridge-decks.js';
import { indexLandmarks, loadLandmarkSources } from '../../engine/landmarks.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { readNearby } from './inspect-osm.mjs';

const features = process.argv[2] ?? 'data/features-v3';
const terrain = openTerrainStore(process.argv[3] ?? 'data/terrain-v3');
const cache = new Map();
const { entries } = indexLandmarks(await loadLandmarkSources());
const round = value => Math.round(value * 100) / 100;

for (const id of BRIDGE_LANDMARK_IDS) {
  const record = entries.get(id);
  if (!record) {
    console.log(JSON.stringify({ id, status: 'Model is absent from the current catalogue' }));
    continue;
  }
  const { zone, e, n, radius, rotationDeg, deckLineIds } = record;
  const nearby = readNearby(features, e, n, Math.max(radius * 1.6, 200), cache, zone);
  const byId = new Map(nearby.filter(feature => feature.t === 'l').map(feature => [feature.id, feature]));
  const radians = rotationDeg * Math.PI / 180;
  const heading = [Math.cos(radians), -Math.sin(radians)];
  const report = [];
  for (const way of deckLineIds) {
    const feature = byId.get(way);
    if (!feature) throw new Error(`${id}: missing deck way ${way}`);
    const { pts, tags } = feature;
    const a = pts[0], b = pts.at(-1);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const angle = Math.atan2(dx * heading[1] - dy * heading[0], dx * heading[0] + dy * heading[1]) * 180 / Math.PI;
    const { height, range } = bridgeForLine(zone, way);
    report.push({ way, use: tags.highway ?? tags.railway, length: round(Math.hypot(dx, dy)),
      axisDifference: round(Math.min(Math.abs(angle), 180 - Math.abs(angle))),
      terrainAtEnds: [a, b].map(([x, y]) => round(terrain.sample(zone, x, y))),
      deckHeight: height, range });
  }
  console.log(JSON.stringify({ id, lat: record.lat, lon: record.lon, rotationDeg,
    modelLength: BRIDGE_PLACEMENTS[id]?.[3], lines: report }));
}
