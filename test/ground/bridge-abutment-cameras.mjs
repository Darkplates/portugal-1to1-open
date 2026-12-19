import { readFileSync, writeFileSync } from 'node:fs';
import { unproject } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { abutmentRepairs } from '../../client/ground/bridge-abutment-repair-data.js';
import { SAO_PEDRO_ACCESS } from '../../client/ground/sao-pedro-dam.js';
import { bridgeHit } from './bridge-contact-cameras.mjs';
import { sharpJoins } from './bridge-abutment-plan.mjs';
import { readBridgeTile } from './bridge-contact-screen.mjs';

export const abutmentCameraName = (zone, id) => `w354-r20-bridge-${zone}-${id}`;

if (import.meta.main) {
  const [beforeFile, output, root = 'data/tiles-v10'] = process.argv.slice(2);
  const { rows } = JSON.parse(readFileSync(beforeFile, 'utf8'));
  const authored = new Set(sharpJoins.map(row => row.id));
  const wanted = [...abutmentRepairs, { zone: 0, id: SAO_PEDRO_ACCESS }];
  const byWay = new Map(rows.map(row => [`${row.zone}/${row.id}`, row]));
  const world = createWorld(tileReader(root));
  const views = [];
  for (const { zone, id } of wanted) {
    const row = byWay.get(`${zone}/${id}`);
    const point = id === SAO_PEDRO_ACCESS ? row.sink : authored.has(id) ? row.float : row.step;
    const tile = readBridgeTile(root, point.key);
    const { e, n, h, de, dn } = bridgeHit(tile, id, point.e, point.n);
    const [lon, lat] = unproject(zone, e, n);
    const target = { lon, lat, h: h + 0.18 };
    const side = Math.atan2(-de, dn), distance = id === SAO_PEDRO_ACCESS ? 110 : authored.has(id) ? 76 : 88;
    const name = abutmentCameraName(zone, id);
    let view;
    for (const extra of [0, 15, 32, 58, 90]) {
      for (let i = 0; i < 12; i++) {
        const heading = side + i * Math.PI / 6;
        const x = e + distance * Math.cos(heading), y = n + distance * Math.sin(heading);
        const altitude = Math.max(h + 24, world.ground(zone, x, y).h + 19) + extra;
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
}
