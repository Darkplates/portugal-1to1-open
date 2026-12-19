import { readFileSync, writeFileSync } from 'node:fs';
import { tileOf, unproject } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { remainingAbutmentRepairs } from '../../client/ground/bridge-abutment-r21-data.js';
import { bridgeHit } from './bridge-contact-cameras.mjs';
import { readBridgeTile } from './bridge-contact-screen.mjs';

const accessTargets = [
  ['crestuma-lever', 25410767, -29770.46, 156215.60],
  ['canicada', 183404426, -8253.45, 220241.91],
  ['regua', 31567548, 29542.02, 164880.27],
];

const [baseline, output, root = 'data/tiles-v10'] = process.argv.slice(2);
const survey = JSON.parse(readFileSync(baseline, 'utf8'));
const world = createWorld(tileReader(root));
const views = [];
for (const { zone, id, east, north, name } of [
  ...remainingAbutmentRepairs.map(({ zone, id }) => {
    const { step } = survey.rows.find(row => row.zone === zone && row.id === id);
    return { zone, id, east: step.e, north: step.n, name: `w354-r21-bridge-${zone}-${id}` };
  }),
  ...accessTargets.map(([slug, id, east, north]) => ({ zone: 0, id, east, north, name: `w354-r21-${slug}` })),
]) {
  const tile = readBridgeTile(root, `${zone}/${tileOf(0, east, north).join('/')}`);
  const { e, n, h, de, dn } = bridgeHit(tile, id, east, north);
  const [lon, lat] = unproject(zone, e, n);
  const target = { lon, lat, h: Math.max(h + 0.18, world.ground(zone, e, n).h + 0.18) };
  const distance = 78, side = Math.atan2(-de, dn);
  let view;
  for (const extra of [0, 15, 32, 58, 90]) {
    for (let i = 0; i < 12; i++) {
      const heading = side + i * Math.PI / 6;
      const x = e + distance * Math.cos(heading), y = n + distance * Math.sin(heading);
      const altitude = Math.max(target.h + 24, world.ground(zone, x, y).h + 19) + extra;
      const [viewLon, viewLat] = unproject(zone, x, y);
      const candidate = { name, lon: viewLon, lat: viewLat, h: altitude, yaw: Math.atan2(x - e, n - y),
        pitch: Math.atan2(target.h - altitude, distance), date: '2026-06-21', time: 15, wait: 45, mode: 'fly', target };
      if (!checkPose(world, candidate).after.bad) { view = candidate; break; }
    }
    if (view) break;
  }
  if (!view) throw Error(`No unoccluded view of ${name}`);
  views.push(view);
}
writeFileSync(output, JSON.stringify(views, null, 2) + '\n');
