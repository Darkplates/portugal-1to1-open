import { writeFileSync } from 'node:fs';
import { project, unproject } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/sul/registry.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

// Each view aims at its own surface. The site origin may be hundreds of
// metres away and can lie behind a courtyard wall or below the skyline.
export const views = [
  ['castelo-de-aljezur', -3.91, -34.63, 4.6, -2.54, 10, 9.5],
  ['castelo-de-santiago-do-cacem', 74.75, -34.85, 2.4, 2.98, 12, 3.2],
  ['castelo-de-tavira', -14.46, 14.85, 5.55, -.92, 12, 6.3],
  ['forte-de-cacela-velha', -1.73, -19.94, 2.65, -2.79, 16, 3.8],
  ['castelo-de-moura', -20.15, -12.97, 9.3, .45, 21, 10.1],
  ['castelo-de-moura', -2.07, -110.33, 10.25, -.59, 16, 9.5, '-clock'],
  ['castelo-de-alcacer-do-sal', 5.2, 34.26, 6.1, .32, 32, 10.7],
];

if (import.meta.main) generate(views);

export function generate(views) {
  const world = createWorld(tileReader('data/tiles-v10'));
  const poses = views.map(([id, x, z, y, direction, dist, eye, suffix='']) => {
    const site = LANDMARKS.find(l => l.id===id);
    const [e, n] = project(0, site.lon, site.lat);
    const ground = world.ground(0, e, n).h;
    const a = -site.rotationDeg*Math.PI/180;
    const east = e+x*Math.cos(a)+z*Math.sin(a), north = n+x*Math.sin(a)-z*Math.cos(a);
    const [lon, lat] = unproject(0, east, north);
    const target = {lat, lon, h: ground+y};
    for (const lift of [0, 2, 4, 7, 10, 14]) for (const scale of [1, .82, 1.22]) {
      for (const offset of [0, .16, -.16, .33, -.33, .55, -.55]) {
        const yaw = direction+a+offset, d = dist*scale;
        const [lon, lat] = unproject(0, east+d*Math.sin(yaw), north-d*Math.cos(yaw));
        const h = ground+eye+lift;
        const camera = {name: id+suffix, lat, lon, h, yaw, pitch: Math.atan2(target.h-h, d),
          target, time: 15, wait: 60, mode: 'fly', date: '2026-06-21'};
        if (!checkPose(world, camera).before.bad) return camera;
      }
    }
    throw Error('Obstructed approach at '+id+suffix);
  });
  writeFileSync(process.argv[2], JSON.stringify(poses, null, 2)+'\n', {flag: 'wx'});
}
