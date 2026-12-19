// Deterministic camera placement for the Ember round 2 island polish.
// Each camera stands on the model's principal front at 30-60 m from its
// aim point, aimed at the dressed face. Heights are absolute metres,
// lifted above the sampled v10 terrain where the straight-on station
// would otherwise sit underground.
import { writeFileSync } from 'node:fs';
import { project, unproject } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const D2R = Math.PI / 180;

// Local builder fronts (x, z), aim points (x, y, z) and aim distances.
// The marina aim is the pontoon point nearest the anchor (10.4, 44.7);
// its camera stands on the side normal, 32 m out, with the painted
// quay wall behind the pontoon in the same view.
function plan(id) {
  switch (id) {
    case 'vista-do-rei': return { front: [0, 1], aim: [0, .7, 1.85], dist: 34, eye: 6 };
    case 'cristo-rei-do-garajau': return { front: [0, 1], aim: [0, 3.2, .5], dist: 34 };
    case 'moinhos-do-corvo': return { front: [0, 1], aim: [0, 4.2, 2.05], dist: 36, eye: 8 };
    case 'tanque-terra-nostra': return { front: [0, 1], aim: [.2, 1.0, 4.0], dist: 34, eye: 4 };
    case 'moinhos-da-portela': return { front: [0, 1], aim: [0, 3.9, 1.68], dist: 34 };
    case 'carros-de-cesto-do-monte': return { front: [.55, -1], aim: [.27, .35, .85], dist: 33 };
    case 'piscinas-do-porto-moniz': return { front: [0, 1], aim: [0, 1.8, 5], dist: 40 };
    case 'marina-da-horta': {
      const pontoon = layouts[id].parts.find(p => p.role === 'pontoon' &&
        Math.hypot(p.path[0][0], p.path[0][1]) < 50);
      const [ax, az] = pontoon.path[0], [bx, bz] = pontoon.path[1];
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      const front = [dz / len, -dx / len];
      if (front[0] * -ax + front[1] * -az < 0) { front[0] *= -1; front[1] *= -1; }
      return { front, aim: [ax, .9, az], dist: 32 };
    }
    default: throw new Error('No camera plan for ' + id);
  }
}

export function makeCameras(ids, world) {
  return ids.map(id => {
    const entry = LANDMARKS.find(e => e.id === id);
    const { front, aim, dist, eye: planEye } = plan(id);
    const rot = entry.rotationDeg * D2R, cos = Math.cos(rot), sin = Math.sin(rot);
    // Local (x, z) -> zone (east, north) under rotation.y = -rotationDeg.
    const toWorld = ([x, z]) => [x * cos - z * sin, -x * sin - z * cos];
    const [ae, an] = project(entry.zone, entry.lon, entry.lat);
    const [te, tn] = toWorld([aim[0], aim[2]]);
    const targetE = ae + te, targetN = an + tn;
    // The streamed model sits on the v10 terrain at its anchor, which
    // can differ from the survey groundM by several metres (Vista do
    // Rei, Corvo). Aim from the higher of the two datums so the target
    // clears the rendered terrain at the aim point.
    let base = entry.groundM;
    if (world) {
      const tg = world.ground(entry.zone, targetE, targetN);
      if (!tg.water) base = Math.max(base, tg.h);
    }
    const targetH = base + aim[1];
    const [fe, fn] = toWorld(front);
    const fl = Math.hypot(fe, fn), ue = fe / fl, un = fn / fl;
    const ce = targetE + ue * dist, cn = targetN + un * dist;
    const eye = planEye ?? Math.min(14, Math.max(1.65, entry.heightM * .45));
    let h = base + eye;
    if (world) {
      const ground = world.ground(entry.zone, ce, cn);
      if (!ground.water) h = Math.max(h, ground.h + 1.65);
    }
    const de = targetE - ce, dn = targetN - cn, dh = targetH - h;
    const horiz = Math.hypot(de, dn);
    const [lon, lat] = unproject(entry.zone, ce, cn);
    const [tlon, tlat] = unproject(entry.zone, targetE, targetN);
    return {
      name: id,
      lat, lon, h,
      yaw: Math.atan2(-de, dn),
      pitch: Math.atan2(dh, horiz),
      target: { lat: tlat, lon: tlon, h: targetH },
      time: 15,
      date: '2026-06-21',
      wait: 60,
      mode: 'fly',
      weather: 'clear_nortada',
      _dist: Math.hypot(horiz, dh),
      _anchorDist: Math.hypot(ce - ae, cn - an),
    };
  });
}

if (import.meta.main) {
  const { IDS } = await import('./ember-r2-baseline.mjs');
  const world = createWorld(tileReader('data/tiles-v10'));
  const cameras = makeCameras(IDS, world);
  for (const c of cameras) console.log(c.name, 'target', c._dist.toFixed(1) + 'm', 'anchor', c._anchorDist.toFixed(1) + 'm', 'h', c.h.toFixed(2));
  for (const c of cameras) { delete c._dist; delete c._anchorDist; }
  writeFileSync(new URL('../../tools/qa/cameras/ember-ilhas-r2.json', import.meta.url),
    JSON.stringify(cameras, null, 2) + '\n', { flag: 'w' });
  console.log('wrote tools/qa/cameras/ember-ilhas-r2.json');
}
