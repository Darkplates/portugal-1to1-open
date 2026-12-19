import { readFileSync, writeFileSync } from 'node:fs';
import { unproject } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { corridorRepairs } from '../../client/ground/bridge-abutment-r22-data.js';
import { bridgeHit } from './bridge-contact-cameras.mjs';
import { readBridgeTile } from './bridge-contact-screen.mjs';

const [baseline, output, root = 'data/tiles-v10'] = process.argv.slice(2);
const survey = JSON.parse(readFileSync(baseline, 'utf8'));
const world = createWorld(tileReader(root));
const views = corridorRepairs.filter(row => !row.approachProfile).map(({ zone, id }) => {
  const { step } = survey.rows.find(row => row.zone === zone && row.id === id);
  const tile = readBridgeTile(root, step.key);
  const { e, n, h, de, dn } = bridgeHit(tile, id, step.e, step.n);
  const [lon, lat] = unproject(zone, e, n);
  const target = { lon, lat, h: Math.max(h + 0.18, world.ground(zone, e, n).h + 0.18) };
  const distance = 78, side = Math.atan2(-de, dn), name = `w354-r22-bridge-${zone}-${id}`;
  for (const extra of [0, 15, 32, 58, 90]) for (let i = 0; i < 12; i++) {
    const heading = side + i * Math.PI / 6;
    const x = e + distance * Math.cos(heading), y = n + distance * Math.sin(heading);
    const altitude = Math.max(target.h + 24, world.ground(zone, x, y).h + 19) + extra;
    const [eyeLon, eyeLat] = unproject(zone, x, y);
    const view = { name, lon: eyeLon, lat: eyeLat, h: altitude, yaw: Math.atan2(x - e, n - y),
      pitch: Math.atan2(target.h - altitude, distance), date: '2026-06-21', time: 15, wait: 45, mode: 'fly', target };
    if (!checkPose(world, view).after.bad) return view;
  }
  throw Error(`No unoccluded view of ${name}`);
});
writeFileSync(output, JSON.stringify(views, null, 2) + '\n');
