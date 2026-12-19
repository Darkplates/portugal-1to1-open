import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { project, unproject } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { foundations } from '../../client/landmarks/sul/wall-foundation-data.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { approachDistance, placement } from './approach-distance.mjs';

export const changedIds = [...new Set([...Object.keys(foundations),
  'torre-de-beja', 'paco-ducal-vila-vicosa', 'casino-de-troia',
  'forte-da-ponta-da-bandeira', 'castelo-de-loule',
])];

function choose(world, site, prior) {
  const frame = placement(site, world);
  const root = createLandmark(site.id, { THREE: adapter, settings: { quality: 'high' } }, 0);
  const parts = partsFor(root);
  disposeLandmark(root);
  const directions = prior.filter(c => c.target && (c.name === site.id || c.name.startsWith(site.id + '-')))
    .map(c => {
      const [x, z] = frame.local(...project(0, c.target.lon, c.target.lat));
      const [e, n] = project(0, c.lon, c.lat), [te, tn] = frame.world(x, z);
      return { x, z, h: c.target.h, yaw: Math.atan2(e - te, n - tn), range: Math.hypot(e - te, n - tn) };
    });
  const fitted = Object.entries(foundations[site.id] ?? {}).sort(([, a], [, b]) =>
    Math.min(...a.filter((_, i) => i % 2)) - Math.min(...b.filter((_, i) => i % 2)));
  const stations = fitted.filter((_, i) => i % Math.max(1, Math.floor(fitted.length / 28)) === 0)
    .flatMap(([key, profile]) => {
      const [ax, az, bx, bz] = key.split(',').map(p => Number(p) / 100);
      const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
      if (length < 1) return [];
      const x = (ax + bx) / 2, z = (az + bz) / 2;
      const yaw = Math.atan2(x, -z);
      const h = frame.base + (profile[1] + profile.at(-1)) / 2 + 1.65;
      return [{ x, z, yaw, h, range: 24 }];
    });
  for (const { x, z, yaw, h, range } of [...directions, ...stations]) {
    const [te, tn] = frame.world(x, z);
    const [targetLon, targetLat] = unproject(0, te, tn);
    const groundTarget = world.ground(0, te, tn);
    for (const d of [range, 24, 30, 36, 44, 54, 65, 80]) {
      for (const offset of [0, -.2, .2, -.45, .45, -.8, .8, -1.25, 1.25, Math.PI]) {
        const angle = yaw + offset;
        const e = te + Math.sin(angle) * d, n = tn + Math.cos(angle) * d;
        const ground = world.ground(0, e, n);
        if (ground.water) continue;
        const clearance = approachDistance(parts, ...frame.local(e, n));
        if (clearance < 15 || clearance > 40) continue;
        const [lon, lat] = unproject(0, e, n), altitude = ground.h + 1.65;
        for (const targetHeight of [Math.max(groundTarget.h + .7, h), groundTarget.h + 2.5]) {
          const pitch = Math.atan2(targetHeight - altitude, d);
          if (Math.abs(pitch) > .58) continue;
          const camera = {
            name: site.id + '-foundation', lat, lon, h: altitude, yaw: angle, pitch,
            target: { lat: targetLat, lon: targetLon, h: targetHeight },
            time: 15, wait: 60, mode: 'fly', date: '2026-06-21',
          };
          if (!checkPose(world, camera).before.bad) return camera;
        }
      }
    }
  }
  throw new Error('No clear 15–40 m approach at ' + site.id);
}

if (import.meta.main) {
  const world = createWorld(tileReader('data/tiles-v10'));
  const folder = 'tools/qa/cameras/';
  const prior = readdirSync(folder).filter(name => /^polish-w345(?:-r(?:[1-9]|1\d|2[0-3]))?\.json$/.test(name))
    .reverse().flatMap(name => JSON.parse(readFileSync(folder + name, 'utf8')));
  const result = [];
  for (const id of changedIds) {
    const site = LANDMARKS.find(row => row.id === id);
    try { result.push(choose(world, site, prior)); }
    catch (error) { console.error(error.message); }
  }
  writeFileSync(process.argv[2], JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  if (result.length !== changedIds.length) process.exitCode = 1;
}
