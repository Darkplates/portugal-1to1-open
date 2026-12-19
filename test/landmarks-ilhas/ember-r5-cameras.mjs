// Deterministic camera placement for the Ember round 5 island polish.
// Each camera stands on the model's principal street front (the surveyed
// front edge used by its builder) at 30-60 m from the aim point on that
// front, aimed at mid-height of the dressed elevation. Heights are
// absolute metres, lifted above the sampled v10 terrain where the
// straight-on station would otherwise sit underground.
import { writeFileSync } from 'node:fs';
import { project, unproject } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { layouts as early } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as four } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as seven } from '../../client/landmarks/ilhas/wave7-survey.js';
import { layouts as eight } from '../../client/landmarks/ilhas/wave8-survey.js';
import { layouts as w346Layouts } from '../../client/landmarks/ilhas/w346-sites.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const D2R = Math.PI / 180;

// Surveyed front edge index (or indices, longest wins) and station
// distance from the aim point on that edge.
function plan(id) {
  switch (id) {
    case 'museu-cr7': return { edges: [9], dist: 38 };
    case 'palacio-da-fonte-bela': return { edges: [0], dist: 30, eye: 13 };
    case 'museu-da-baleia': return { edges: [16], dist: 40 };
    case 'teatro-micaelense': return { edges: [1], dist: 38 };
    case 'reids-palace': return { edges: [36], dist: 50 };
    case 'palacio-de-santana': return { edges: [5, 6], dist: 38 };
    case 'teatro-baltazar-dias': return { edges: [10], dist: 34 };
    case 'quinta-vigia': return { edges: [4], dist: 38 };
    default: throw new Error('No camera plan for ' + id);
  }
}

function frontOf(id, edges) {
  const layout = w346Layouts[id] ?? early[id] ?? four[id] ?? seven[id] ?? eight[id];
  const part = layout.parts.main ?? layout.parts[0];
  const ring = part.rings[0];
  let best = null;
  for (const i of edges) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!best || len > best.len) best = { a, b, len };
  }
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const mid = [(best.a[0] + best.b[0]) / 2, (best.a[1] + best.b[1]) / 2];
  const dx = best.b[0] - best.a[0], dz = best.b[1] - best.a[1];
  let n = [dz / best.len, -dx / best.len];
  if (n[0] * (mid[0] - cx) + n[1] * (mid[1] - cz) < 0) n = [-n[0], -n[1]];
  return { front: n, aimXZ: mid };
}

export function makeCameras(ids, world) {
  return ids.map(id => {
    const entry = LANDMARKS.find(e => e.id === id);
    const { edges, dist, eye: planEye } = plan(id);
    const { front, aimXZ } = frontOf(id, edges);
    const aimY = entry.heightM * .42;
    const rot = entry.rotationDeg * D2R, cos = Math.cos(rot), sin = Math.sin(rot);
    // Local (x, z) -> zone (east, north) under rotation.y = -rotationDeg.
    const toWorld = ([x, z]) => [x * cos - z * sin, -x * sin - z * cos];
    const [ae, an] = project(entry.zone, entry.lon, entry.lat);
    const [te, tn] = toWorld(aimXZ);
    const targetE = ae + te, targetN = an + tn;
    let base = entry.groundM;
    if (world) {
      const tg = world.ground(entry.zone, targetE, targetN);
      if (!tg.water) base = Math.max(base, tg.h);
    }
    const targetH = base + aimY;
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
  const { IDS } = await import('./ember-r5-baseline.mjs');
  const world = createWorld(tileReader('data/tiles-v10'));
  const cameras = makeCameras(IDS, world);
  for (const c of cameras) console.log(c.name, 'target', c._dist.toFixed(1) + 'm', 'anchor', c._anchorDist.toFixed(1) + 'm', 'h', c.h.toFixed(2));
  for (const c of cameras) { delete c._dist; delete c._anchorDist; }
  writeFileSync(new URL('../../tools/qa/cameras/ember-ilhas-r5.json', import.meta.url),
    JSON.stringify(cameras, null, 2) + '\n', { flag: 'w' });
  console.log('wrote tools/qa/cameras/ember-ilhas-r5.json');
}
