import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createLandmark, disposeLandmark } from '../../client/landmarks/norte/index.js';
import { W286_PLANS } from '../../client/landmarks/norte/w286-plans.js';
import { aroucaDeckPoint, funicularGrade, funicularUpperEnd } from '../../client/landmarks/norte/w286-structures.js';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { surveyFrame } from '../../client/landmarks/norte/w249-survey.mjs';
import { project, unproject } from '../../shared/geo.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { damScene } from './w274-scene.mjs';
import { highestGround } from './w286-dam-cameras.mjs';

const tiles = tileReader();
const funicular = 'elevador-do-bom-jesus', bridge = 'ponte-516-arouca', monastery = 'mosteiro-de-arouca';
const ctx = { THREE: adapter, settings: { quality: 'high' } };
const frame = id => surveyFrame(W286_PLANS[id]);

export function modelParts(id, tier) {
  const site = W286_PLANS[id];
  const model = createLandmark(id, { ...ctx, groundZ: site.groundM }, tier);
  try { return partsFor(model); } finally { disposeLandmark(model); }
}

export function landmarkCameraScene(id) {
  const site = W286_PLANS[id], [e, n] = project(0, site.lon, site.lat);
  const rotation = site.rotationDeg * Math.PI / 180;
  return damScene({ ...site, id, e, n, c: Math.cos(rotation), s: Math.sin(rotation) });
}

function shot(id, suffix, [e, n], target, fields) {
  const [lon, lat] = unproject(0, e, n).map(value => +value.toFixed(8));
  const p = project(0, lon, lat);
  const { eye, clear, clearMargin } = fields;
  const h = fields.h ?? Math.max(tiles.ground(...p) + eye,
    clear ? highestGround(...p, clear) + clearMargin : -Infinity);
  const [te, tn, elevation] = target;
  const yaw = Math.atan2(p[0] - te, tn - p[1]), pitch = Math.atan2(elevation - h, Math.hypot(p[0] - te, tn - p[1]));
  return {
    name: id + '-' + suffix, lat, lon, ...fields, h: +h.toFixed(3),
    yaw: +yaw.toFixed(5), pitch: +pitch.toFixed(5),
    time: 15, wait: 35, mode: 'fly', date: '2026-06-21', weather: 'clear_nortada',
  };
}

function anchorHeight(id, x, z, relativeY) {
  return [...frame(id).world(x, z), W286_PLANS[id].groundM + relativeY];
}

export function newLandmarkCameras() {
  const rail = W286_PLANS[funicular], site = W286_PLANS[bridge];
  const air = (id, x, z, target, eye) =>
    shot(id, 'aerial', frame(id).world(x, z), target, { eye, clear: 20, clearMargin: 15 });
  const eye = (id, x, z, target) => shot(id, 'eye', frame(id).world(x, z), target, { eye: 1.7 });
  const deck = aroucaDeckPoint(site, .48), deckAhead = aroucaDeckPoint(site, .512);
  const boardwalk = [-4000.05, 144097.2];
  return [
    air(funicular, 23, -104, anchorHeight(funicular, 27, 1.7, funicularGrade(rail, 27) + .5), 72),
    eye(funicular, 163, 9, anchorHeight(funicular, funicularUpperEnd(rail) - 4.5, 2.5, 61.0)),
    air(bridge, 31, 254, anchorHeight(bridge, 0, 0, 148), 200),
    // The baked generic boardwalk is raised well above the bank at this station.
    shot(bridge, 'paiva-boardwalk', boardwalk, anchorHeight(bridge, 0, 0, 151),
      { h: 200.84 }),
    shot(bridge, 'on-deck', frame(bridge).world(deck[0], deck[2]),
      anchorHeight(bridge, deckAhead[0], deckAhead[2], deckAhead[1] + .55),
      { h: site.groundM + deck[1] + 1.7 }),
    air(monastery, 4, -102, anchorHeight(monastery, 4, -8, 6), 66),
    eye(monastery, 45, -69.5, anchorHeight(monastery, 49, -42, 9.3)),
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cameras = newLandmarkCameras();
  for (const camera of cameras) {
    const id = Object.keys(W286_PLANS).find(key => camera.name.startsWith(key + '-'));
    const [e, n] = project(0, camera.lon, camera.lat);
    const { terrain, solid } = await landmarkCameraScene(id).clearance(e, n, .24);
    console.log(JSON.stringify({ camera: camera.name, e, n, h: camera.h, terrain, solid, gap: camera.h - solid }));
  }
  writeFileSync(new URL('./w286-cameras.json', import.meta.url), JSON.stringify(cameras, null, 2) + '\n');
}
