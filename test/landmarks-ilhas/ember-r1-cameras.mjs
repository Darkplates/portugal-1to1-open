// Deterministic camera placement for the Ember round 1 island polish.
// Each camera stands on the model's principal street/view front at
// 30-80 m from the registry anchor, aimed at the modelled front face.
// Heights are absolute metres, lifted above the sampled v10 terrain
// where the straight-on station would otherwise sit underground.
import { writeFileSync } from 'node:fs';
import { project, unproject } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { layouts as wave7Layouts } from '../../client/landmarks/ilhas/wave7-survey.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const D2R = Math.PI / 180;

// Local builder fronts (x, z) and aim points (x, y, z) per model, plus the
// anchor distance. Guindaste and Balcões fronts come from their surveys.
function plan(id) {
  switch (id) {
    case 'fabrica-de-cha-gorreana': return { front: [0, -1], aim: [0, 3.4, -22], dist: 58 };
    case 'capela-de-nossa-senhora-das-vitorias': return { front: [0, 1], aim: [.12, 2.5, 9.5], dist: 42 };
    case 'monte-palace': return { front: [0, 1], aim: [0, 6.5, 7.6], dist: 40 };
    case 'eira-do-serrado': return { front: [0, 1], aim: [0, .6, 1.4], dist: 32 };
    case 'estatua-cristiano-ronaldo': return { front: [0, 1], aim: [0, 1.7, 0], dist: 32 };
    case 'miradouro-da-lagoa-do-fogo': return { front: [0, 1], aim: [0, .7, 1.6], dist: 33 };
    case 'miradouro-do-guindaste': {
      const { deckWest, deckEast } = wave7Layouts[id].parts;
      const tips = [], dirs = [0, 0];
      for (const part of [deckWest, deckEast]) {
        const [a, b] = [...part.rings[0]].sort((p, q) => q[2] - p[2]);
        tips.push([(a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[1] + b[1]) / 2]);
        dirs[0] += b[0] - a[0]; dirs[1] += b[1] - a[1];
      }
      const n = Math.hypot(...dirs);
      return { front: [dirs[0] / n, dirs[1] / n],
        aim: tips.reduce((s, p) => s.map((v, i) => v + p[i] / 2), [0, .8, 0]), dist: 34 };
    }
    case 'miradouro-dos-balcoes': {
      const path = wave7Layouts[id].parts.approach.rings[0];
      const toward = [path[0], path.at(-1)].sort((a, b) => Math.hypot(...a.slice(0, 2)) - Math.hypot(...b.slice(0, 2)))[1];
      const yaw = Math.atan2(-toward[0], -toward[1]);
      // Frame +v axis in local (x, z); aim at the front lip centre.
      const front = [Math.sin(yaw), Math.cos(yaw)];
      const aim = [front[0] * 3.3, .7, front[1] * 3.3];
      return { front, aim, dist: 36 };
    }
    default: throw new Error('No camera plan for ' + id);
  }
}

export function makeCameras(ids, world) {
  return ids.map(id => {
    const entry = LANDMARKS.find(e => e.id === id);
    const { front, aim, dist } = plan(id);
    const rot = entry.rotationDeg * D2R, cos = Math.cos(rot), sin = Math.sin(rot);
    // Local (x, z) -> zone (east, north) under rotation.y = -rotationDeg.
    const toWorld = ([x, z]) => [x * cos - z * sin, -x * sin - z * cos];
    const [ae, an] = project(entry.zone, entry.lon, entry.lat);
    const [fe, fn] = toWorld(front);
    const fl = Math.hypot(fe, fn), ue = fe / fl, un = fn / fl;
    const ce = ae + ue * dist, cn = an + un * dist;
    const [te, tn] = toWorld([aim[0], aim[2]]);
    const targetE = ae + te, targetN = an + tn;
    const targetH = entry.groundM + aim[1];
    const eye = Math.min(14, Math.max(1.65, entry.heightM * .45));
    let h = entry.groundM + eye;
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
    };
  });
}

if (import.meta.main) {
  const { IDS } = await import('./ember-r1-baseline.mjs');
  const world = createWorld(tileReader('data/tiles-v10'));
  const cameras = makeCameras(IDS, world);
  for (const c of cameras) console.log(c.name, c._dist.toFixed(1) + 'm', 'h', c.h.toFixed(2));
  for (const c of cameras) delete c._dist;
  writeFileSync(new URL('../../tools/qa/cameras/ember-ilhas-r1.json', import.meta.url),
    JSON.stringify(cameras, null, 2) + '\n', { flag: 'w' });
  console.log('wrote tools/qa/cameras/ember-ilhas-r1.json');
}
