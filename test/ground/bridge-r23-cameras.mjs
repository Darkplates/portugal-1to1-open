import { readFileSync, writeFileSync } from 'node:fs';
import { unproject } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const [input, output, root = 'data/tiles-v10'] = process.argv.slice(2);
const { spans } = JSON.parse(readFileSync(input, 'utf8'));
const world = createWorld(tileReader(root));
const named = new Map([[98309514, 'passadeiras'], [299167390, 'vista-alegre'], [127350640, 'marmelal-en222'],
  [677662111, 'fabrica-das-palavras'], [142011029, 'vila-formosa-en369-control']]);
const ranked = spans.filter(r => r.status === 'Smoothed' && r.at?.m >= 0.25 && !named.has(r.id))
  .sort((a, b) => b.at.m - a.at.m);
const focus = [...spans.filter(r => named.has(r.id)),
  ...ranked.filter(r => r.edited).slice(0, 10), ...ranked.filter(r => !r.edited).slice(0, 6)];
const targets = focus.map(({ id, zone, at }) => ({ zone, name: 'w354-r23-' + (named.get(id) ?? `way-${id}`),
  e: at.e, n: at.n, h: at.after + 0.18 }));
targets.push(
  { zone: 0, name: 'w354-r23-sao-goncalo-west', e: 4587.62, n: 177755.21, h: 72.40 },
  { zone: 0, name: 'w354-r23-sao-goncalo-east', e: 4646.53, n: 177712.49, h: 72.85 },
  { zone: 0, name: 'w354-r23-sao-goncalo-full-crossing', e: 4615.44, n: 177734.98, h: 72.40 },
);
const views = targets.map(({ name, zone, e, n, h }) => {
  const [lon, lat] = unproject(zone, e, n);
  const target = { lon, lat, h: Math.max(h, world.ground(zone, e, n).h + 0.25) };
  for (const distance of [75, 110, 150]) for (const extra of [0, 15, 40, 85]) {
    for (let i = 0; i < 16; i++) {
      const angle = 2 * Math.PI * i / 16;
      const x = e + distance * Math.cos(angle), y = n + distance * Math.sin(angle);
      const altitude = Math.max(target.h + 22, world.ground(zone, x, y).h + 18) + extra;
      const [eyeLon, eyeLat] = unproject(zone, x, y);
      const candidate = { name, lon: eyeLon, lat: eyeLat, h: altitude, yaw: Math.atan2(x - e, n - y),
        pitch: Math.atan2(target.h - altitude, distance), date: '2026-06-21', time: 15, wait: 45, mode: 'fly', target };
      if (!checkPose(world, candidate).after.bad) return candidate;
    }
  }
  throw Error(`No clear absolute pose for ${name}`);
});
writeFileSync(output, JSON.stringify(views, null, 2) + '\n');
