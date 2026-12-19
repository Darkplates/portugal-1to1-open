import { writeFileSync } from 'node:fs';
import { LANDMARKS } from '../../client/landmarks/norte/index.js';
import { project, unproject } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { cameraScene, unobstructed } from './w343-r33-cameras.mjs';

// Ember round 10 facade cameras. Local look points sit on the
// elevations that gained detail; the search walks small shifts,
// approach turns, distances and eye heights until the r33
// unobstructed check passes (clear of terrain, buildings, trees
// and water, with the model's own triangles hit at the target).
const views = {
  'museu-dos-biscainhos': [
    { at: [0, 6, 18.8], normal: [0, 1], frame: [50, 16] },
    { at: [19.7, 6, 0], normal: [1, 0], frame: [36, 16] },
  ],
  'palacio-de-mateus': [
    { at: [0, 6, 7.9], normal: [0, 1], frame: [26, 17] },
    { at: [16.6, 6, 10], normal: [1, 0], frame: [50, 16] },
    { at: [11, 6, 32.8], normal: [0, 1], frame: [14, 15] },
  ],
  'igreja-de-castro-de-avelas': [
    { at: [0.8, 2.5, 14.25], normal: [0, 1], frame: [21, 6.5] },
    { at: [0, 3, -9], normal: [0, -1], frame: [18, 6] },
  ],
  'palacio-do-freixo': [
    { at: [1, 6, 14.8], normal: [0, 1], frame: [32, 16] },
    { at: [1, 6, -14.7], normal: [0, -1], frame: [32, 16] },
  ],
  'cafe-majestic': [
    { at: [0.6, 6, 12.5], normal: [0, 1], frame: [10, 13] },
    { at: [-3.9, 5, 0], normal: [-1, 0], frame: [26, 13] },
  ],
  'torre-lidador': [
    { at: [9.9, 28, 0], normal: [1, 0], frame: [40, 56] },
    { at: [9.9, 84, 0], normal: [1, 0], frame: [24, 20] },
  ],
  'santa-luzia-viana': [
    { at: [0, 10, 15.6], normal: [0, 1], frame: [29, 42] },
    { at: [14.2, 10, 0], normal: [1, 0], frame: [34, 42] },
  ],
  'antigos-pacos-guimaraes': [
    { at: [0.7, 5, 6.6], normal: [0, 1], frame: [22, 11.5] },
  ],
};

function approach(scene, site, { at, normal, frame }) {
  const { world } = scene;
  const [e, n] = project(0, site.lon, site.lat), groundZ = world.ground(0, e, n).h;
  const angle = -site.rotationDeg * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const rotate = ([x, z]) => [x * c + z * s, z * c - x * s];
  const local = ([x, y, z]) => {
    const [u, v] = rotate([x, z]);
    return [u, groundZ + y, v];
  };
  const [baseX, baseY, baseZ] = at;
  const [width, height] = frame;
  const distances = width > 40 ? [56, 50, 58, 44, 38]
    : width > 24 ? [48, 42, 54, 36, 58]
    : [38, 34, 44, 50, 32, 56];
  for (const shift of [0, -4, 4, -8, 8, -12, 12]) {
    for (const dy of [0, -2, 2, -4, 4]) {
      const point = local([baseX + normal[1] * shift, baseY + dy, baseZ - normal[0] * shift]);
      for (const distance of distances) {
        for (const turn of [0, -.17, .17, -.35, .35, -.53, .53, -.76, .76, -1.05, 1.05, -1.4, 1.4, 1.9, -1.9, 2.6, -2.6, Math.PI]) {
          const a = Math.atan2(normal[0], normal[1]) + turn;
          const [dx, dz] = rotate([Math.sin(a), Math.cos(a)]);
          const x = point[0] + distance * dx, z = point[2] + distance * dz;
          const ground = world.ground(0, e + x, n - z).h;
          for (const riseOff of [3, 0, 6, -3, 9, 12, -6]) {
            const h = point[1] + riseOff;
            if (!Number.isFinite(h) || h < ground + 1.7) continue;
            const ray = [point[0] - x, point[1] - h, point[2] - z];
            const pitch = Math.atan2(ray[1], distance);
            if (Math.abs(pitch) > .52) continue;
            const total = Math.hypot(distance, ray[1]);
            if (total < 30 || total > 60) continue;
            const [lon, lat] = unproject(0, e + x, n - z);
            const [targetLon, targetLat] = unproject(0, e + point[0], n - point[2]);
            const reviewFov = +Math.min(67, Math.max(11,
              2 * Math.atan(1.13 * Math.max(height, width * 9 / 16) / (2 * distance)) * 180 / Math.PI)).toFixed(1);
            const shot = {
              name: 'r33-' + site.id, mode: 'fly', lat, lon, h,
              yaw: Math.atan2(-ray[0], -ray[2]), pitch,
              time: 15, date: '2026-06-21', wait: 90, weather: 'clear_nortada',
              target: { lat: targetLat, lon: targetLon, h: point[1] }, reviewFov,
            };
            if (unobstructed(scene, shot)) {
              shot.name = site.id + '-ember-r10';
              return shot;
            }
          }
        }
      }
    }
  }
  throw new Error('No clear facade shot for ' + site.id);
}

if (import.meta.main) {
  const out = process.argv[2] || 'tools/qa/cameras/ember-norte-r10.json';
  const scene = cameraScene(tileReader('data/tiles-v11'));
  const shots = Object.entries(views).map(([id, candidates]) => {
    const site = LANDMARKS.find(s => s.id === id);
    let lastError;
    for (const view of candidates) {
      try {
        const shot = approach(scene, site, view);
        const [e, n] = project(0, shot.lon, shot.lat), [x, y] = project(0, shot.target.lon, shot.target.lat);
        console.log(id, Math.hypot(e - x, n - y).toFixed(2), shot.reviewFov, 'repass', unobstructed(scene, { ...shot, name: 'r33-' + id }));
        return shot;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  });
  writeFileSync(out, JSON.stringify(shots, null, 2) + '\n', { flag: 'w' });
  console.log('wrote', out, shots.length);
}
