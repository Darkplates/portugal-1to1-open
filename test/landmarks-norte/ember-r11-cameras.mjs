import { writeFileSync } from 'node:fs';
import { LANDMARKS } from '../../client/landmarks/norte/index.js';
import { project, unproject } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { cameraScene, unobstructed } from './w343-r33-cameras.mjs';

// Ember round 11 facade cameras. Local look points sit on the
// elevations that gained detail; the search walks small shifts,
// approach turns, distances and eye heights until the r33
// unobstructed check passes (clear of terrain, buildings, trees
// and water, with the model's own triangles hit at the target).
const views = {
  'congregados-braga': [
    { at: [0, 8, -16.4], normal: [0, -1], frame: [26, 24] },
    { at: [12.5, 8, 0], normal: [1, 0], frame: [34, 24] },
  ],
  'capela-das-almas': [
    { at: [0, 6, 11.9], normal: [0, 1], frame: [13, 18] },
    { at: [-2, 6, -13.9], normal: [0, -1], frame: [13, 14] },
  ],
  'santuario-de-nossa-senhora-da-graca': [
    { at: [-12.8, 5, 0], normal: [-1, 0], frame: [12, 17] },
    { at: [0, 3, 5.5], normal: [0, 1], frame: [25, 10] },
    { at: [0, 3, -5.4], normal: [0, -1], frame: [25, 10] },
  ],
  'igreja-romanica-cedofeita': [
    { at: [0, 4, 12.2], normal: [0, 1], frame: [12, 12] },
    { at: [5.9, 4, 0], normal: [1, 0], frame: [20, 10] },
  ],
  'hotel-dom-henrique': [
    { at: [8.5, 24, 2.5], normal: [1, 0], frame: [26, 52] },
    { at: [0, 24, 13.7], normal: [0, 1], frame: [20, 52] },
  ],
  'capela-de-sao-frutuoso': [
    { at: [1, 4, 6.4], normal: [0, 1], frame: [12, 10] },
    { at: [6.9, 4, 0], normal: [1, 0], frame: [13, 10] },
    { at: [1, 4, -6.9], normal: [0, -1], frame: [12, 10] },
  ],
  'perola-do-bolhao': [
    { at: [0, 8, 5.7], normal: [0, 1], frame: [8, 12] },
    { at: [2, 6, 5.7], normal: [0, 1], frame: [8, 12] },
  ],
  'domus-municipalis': [
    { at: [0, 3, 5.1], normal: [0, 1], frame: [17, 9] },
    { at: [0, 3, -5.7], normal: [0, -1], frame: [17, 9] },
    { at: [8.2, 3, 0], normal: [1, 0], frame: [12, 9] },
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
  const distances = width > 40 || height > 40 ? [56, 50, 58, 44, 38]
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
              shot.name = site.id + '-ember-r11';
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
  const out = process.argv[2] || 'tools/qa/cameras/ember-norte-r11.json';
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
