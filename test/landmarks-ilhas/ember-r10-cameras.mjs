// Deterministic camera placement for the Ember round 10 island polish.
// Each camera stands on the model's principal street front (the surveyed
// front edge used by its builder) at 30-60 m from the aim point on that
// edge, aimed at the dressed elevation. Heights are absolute metres,
// lifted above the sampled v10 terrain where the straight-on station
// would otherwise sit underground.
import { writeFileSync } from 'node:fs';
import { project, unproject } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { layouts as tier1Layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as wave4Layouts } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as w346Layouts } from '../../client/landmarks/ilhas/w346-sites.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

const D2R = Math.PI / 180;

function ringOf(layout) {
  const parts = layout?.parts;
  const part = parts?.main ?? parts?.chapel
    ?? (Array.isArray(parts) ? parts[0] : Object.values(parts ?? {})[0]);
  return part.rings[0];
}

// Surveyed front edge index (or indices, longest wins) and station
// distance from the aim point on that edge. These are the edges each
// builder dresses as its public front: Capelinhos south wing (edge 6),
// Termas seaward arcade (edge 0), São Martinho triple-portal front
// (edge 11), Pargo door front (edge 2), Arnel long wing (edge 7),
// Solmar wing tip (edge 5), Praia Manueline front (edge 0) and the
// Inglesa temple portico (edge 0). The Solmar station aims at the
// dressed podium and lower floors (30% of the registered height) from
// a lifted eye over the neighbouring roofs; the Capelinhos station
// stands over the lava plain south of the ruined keeper houses,
// aimed at the tower and its roofless courts.
function plan(id) {
  switch (id) {
    case 'farol-dos-capelinhos': return { layout: tier1Layouts[id], edges: [6], dist: 40, aim: .4, eye: 6 };
    case 'termas-do-carapacho': return { layout: w346Layouts[id], edges: [0], dist: 44 };
    case 'igreja-de-sao-martinho-funchal': return { layout: w346Layouts[id], edges: [11], dist: 42 };
    case 'farol-da-ponta-do-pargo': return { layout: tier1Layouts[id], edges: [2], dist: 36, aim: .4, eye: 4 };
    case 'farol-do-arnel': return { layout: wave4Layouts[id], edges: [7], dist: 36, aim: .45, eye: 6 };
    case 'torre-solmar': return { layout: w346Layouts[id], edges: [5], dist: 44, aim: .3, eye: 10 };
    case 'igreja-matriz-praia-da-vitoria': return { layout: wave4Layouts[id], edges: [0], dist: 44 };
    case 'igreja-inglesa-do-funchal': return { layout: w346Layouts[id], edges: [0], dist: 34 };
    default: throw new Error('No camera plan for ' + id);
  }
}

function frontOf(layout, edges) {
  const ring = ringOf(layout);
  let best = null;
  for (const i of edges) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!best || len > best.len) best = { a, b, len };
  }
  const mid = [(best.a[0] + best.b[0]) / 2, (best.a[1] + best.b[1]) / 2];
  const dx = best.b[0] - best.a[0], dz = best.b[1] - best.a[1];
  let n = [dz / best.len, -dx / best.len];
  let area2 = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i], [u, v] = ring[(i + 1) % ring.length];
    area2 += x * v - z * u;
  }
  // For a clockwise ring (negative signed area) the outward normal is
  // the left of the edge direction instead of the right.
  if (area2 < 0) n = [-n[0], -n[1]];
  return { front: n, aimXZ: mid };
}

export function makeCameras(ids, world) {
  return ids.map(id => {
    const entry = LANDMARKS.find(e => e.id === id);
    const { edges, layout, dist, eye: planEye, aim: aimFrac = .42 } = plan(id);
    const { front, aimXZ } = frontOf(layout, edges);
    const aimY = entry.heightM * aimFrac;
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
    const [fe, fn] = toWorld([front[0], front[1]]);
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
  const { IDS } = await import('./ember-r10-baseline.mjs');
  const world = createWorld(tileReader('data/tiles-v10'));
  const cameras = makeCameras(IDS, world);
  for (const c of cameras) console.log(c.name, 'target', c._dist.toFixed(1) + 'm', 'anchor', c._anchorDist.toFixed(1) + 'm', 'h', c.h.toFixed(2));
  for (const c of cameras) { delete c._dist; delete c._anchorDist; }
  writeFileSync(new URL('../../tools/qa/cameras/ember-ilhas-r10.json', import.meta.url),
    JSON.stringify(cameras, null, 2) + '\n', { flag: 'w' });
  console.log('wrote tools/qa/cameras/ember-ilhas-r10.json');
}
