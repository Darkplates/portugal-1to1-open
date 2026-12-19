import { parade } from './w345-r21.js';
import { santaRanges } from './w345-r17.js';
import { archCurve } from '../geometry.js';
import { triangulatePolygon } from '../../buildings/polygon.js';
import { quad } from './coastal-rock.js';
import { surface } from './structures.js';
import { box, position } from './wave4-geometry.js';

const mix = (a, b, t) => a + (b - a) * t;
const pointAt = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function batch(g, material, name, positions) {
  if (!positions.length) return;
  const uv = [];
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = positions.slice(i, i + 3);
    uv.push((x + z * .61) / 5.5, (y + z * .04) / 4.5);
  }
  const mesh = surface(g, material, positions, uv);
  mesh.name = name;
}

function winding(points) {
  return Math.sign(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p[0] * q[1] - p[1] * q[0];
  }, 0));
}

// Average neighbouring edge normals and clamp the miter at narrow salients.
function outward(path, i, sign, closed) {
  const p = path[i];
  const prev = path[closed ? (i + path.length - 1) % path.length : Math.max(0, i - 1)];
  const next = path[closed ? (i + 1) % path.length : Math.min(path.length - 1, i + 1)];
  const normal = (a, b) => {
    const length = distance(a, b) || 1;
    return [sign * (b[1] - a[1]) / length, -sign * (b[0] - a[0]) / length];
  };
  const a = normal(prev, p), b = normal(p, next);
  const scale = 1 / Math.max(.85, Math.hypot(a[0] + b[0], a[1] + b[1]));
  return [(a[0] + b[0]) * scale, (a[1] + b[1]) * scale];
}

function gateFrame(part, approach, width, depth) {
  const [x, z, y] = part.center;
  const inner = approach.rings[0].reduce((best, p) => distance(p, part.center) > distance(best, part.center) ? p : best);
  const yaw = Math.atan2(x - inner[0], z - inner[1]);
  return { x, z, y: Math.min(y, inner[2] + .7), yaw, width, depth };
}

function gateGap(a, b, gate) {
  const { x, z, yaw, width, depth } = gate;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  function local([u, v]) {
    return [(u - x) * c - (v - z) * s, (u - x) * s + (v - z) * c];
  }
  const p = local(a), q = local(b);
  let low = 0, high = 1;
  for (const [i, half] of [[0, width * .50], [1, depth * .5 + 2.8]]) {
    const d = q[i] - p[i];
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(p[i]) > half) return;
      continue;
    }
    const enter = (-half - p[i]) / d, leave = (half - p[i]) / d;
    low = Math.max(low, Math.min(enter, leave));
    high = Math.min(high, Math.max(enter, leave));
  }
  return high > low ? [low, high] : undefined;
}

function emitTrace(wall, shoulder, trim, line, style, gates = [], traceFoundation) {
  const path = line.filter((point, i) => !i || distance(point, line[i - 1]) >= .18);
  const closed = distance(path[0], path.at(-1)) < .20;
  if (closed) path.pop();
  const sign = winding(path);
  const offsets = path.map((_, i) => outward(path, i, sign, closed));
  const end = closed ? path.length : path.length - 1;
  for (let i = 0; i < end; i++) {
    const j = (i + 1) % path.length;
    const a = path[i], b = path[j];
    if (distance(a, b) < .18) continue;
    const gaps = gates.map(gate => gateGap(a, b, gate)).filter(Boolean).sort((u, v) => u[0] - v[0]);
    const runs = [];
    let start = 0;
    for (const [low, high] of gaps) {
      if (low > start) runs.push([start, low]);
      start = Math.max(start, high);
    }
    if (start < 1) runs.push([start, 1]);
    const section = t => {
      const [x, z, y] = pointAt(a, b, t);
      const [dx, dz] = pointAt(offsets[i], offsets[j], t);
      const grade = Math.max(y, style.minGrade ?? -Infinity);
      const outer = (d, h) => [x + dx * d, h, z + dz * d];
      return [
        outer(style.batter, y - style.foot), outer(0, grade + style.height - .32),
        outer(.18, grade + style.height), outer(-style.width, grade + style.height),
        outer(-style.width - style.bank, grade - .15),
      ];
    };
    for (const [from, to] of runs) {
      if ((to - from) * distance(a, b) < .1) continue;
      const [a0, a1, a2, a3, a4] = section(from);
      const [b0, b1, b2, b3, b4] = section(to);
      traceFoundation?.({ role: 'battered scarp', a: a0, b: b0 });
      const face = (target, u, v, w, x) => {
        if (sign > 0) quad(target, x, w, v, u);
        else quad(target, u, v, w, x);
      };
      face(wall, a0, b0, b1, a1);
      face(trim, a1, b1, b2, a2);
      face(trim, a2, b2, b3, a3);
      face(shoulder, a3, b3, b4, a4);
    }
  }
}

const CITY_STYLES = {
  curtain: { height: 3.2, foot: 4.8, batter: 1.24, width: 1.75, bank: 6.2 },
  ravelin: { height: 2.2, foot: 2.6, batter: .72, width: 1.15, bank: 3.5 },
  counterscarp: { height: .85, foot: 3.5, batter: 1.1, width: .66, bank: 2.4 },
  glacis: { height: .45, foot: 1.2, batter: .36, width: .43, bank: 8.5 },
};

function gate(g, label, frame, tier, scale = 1) {
  const { width, depth, y, yaw, x, z } = frame;
  const span = 3.65 * scale, spring = 2.31 * scale, rise = 1.43 * scale, top = 5.15 * scale;
  const half = width / 2;
  const profile = (opening, crown) => [[-half, -.25], [-opening / 2, -.25],
    ...archCurve(opening, rise, false, [14, 8, 5][tier]).map(([u, v]) => [u, spring + v]),
    [opening / 2, -.25], [half, -.25], [half, crown], [-half, crown]];
  const fit = (mesh, u, v, h) => {
    mesh.position.set(...position(frame, u, v, h));
    mesh.rotation.y = yaw;
  };
  const body = g.mesh('sandstone', g.extrude(profile(span, top), depth));
  body.name = label;
  fit(body, 0, -depth / 2, y);
  if (tier === 2) return;
  const front = depth / 2;
  const trim = g.mesh('lioz', g.extrude(profile(span + .04, top - .38), .23));
  trim.name = label + ' ashlar front';
  fit(trim, 0, front - .03, y);
  box(g, 'lioz', frame, 0, y + top - .36, front, width * 1.07, .27, .61);
  if (tier === 0) {
    const ring = archCurve(span, rise, false, 11);
    for (const [u, v] of ring) {
      box(g, 'sandstone', frame, u * 1.12, y + spring + v + .08, front + .24, .24, .33, .29);
    }
    for (const side of [-1, 1]) {
      box(g, 'lioz', frame, side * (half - .40), y + .20, front + .22, .42, top - .72, .41);
      box(g, 'sandstone', frame, side * (half - .40), y + top - .22, front, .70, .31, .75);
    }
    box(g, 'sandstone', frame, 0, y + top - .97, front + .25, 1.5, .47, .28);
  }
}

function simplify(points, tier) {
  if (tier === 0 || points.length < 5) return points;
  const tolerance = tier === 1 ? .35 : 1.15;
  const result = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = result.at(-1), p = points[i], b = points[i + 1];
    const length = distance(a, b);
    const t = length ? ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / length ** 2 : 0;
    if (t <= 0 || t >= 1 || length > (tier === 1 ? 36 : 74) ||
        distance(pointAt(a, b, t), p) > tolerance || Math.abs(mix(a[2], b[2], t) - p[2]) > tolerance) result.push(p);
  }
  result.push(points.at(-1));
  return result;
}

export function elvas(g, { parts }, tier) {
  const gates = [
    ['Porta da Esquina', gateFrame(parts.esqGate, parts.esqApproach, 9.2, 13.8), 1.1],
    ['Porta de Olivença', gateFrame(parts.oliGate, parts.oliApproach, 8.4, 14), 1],
    ['Porta de São Vicente', gateFrame(parts.vicGate, parts.vicApproach, 7.6, 12), .95],
  ];
  const [walls, crowns, ramps] = [[], [], []];
  for (const [role, part] of Object.entries(parts)) {
    if (part.osm[0] !== 'l' || role.endsWith('Approach')) continue;
    const type = role === 'trace' || role.endsWith('Curtain') ? 'curtain' : role.endsWith('Glacis') ? 'glacis' :
      /(?:Counterscarp|Scarp)$/.test(role) ? 'counterscarp' : 'ravelin';
    emitTrace(walls, ramps, crowns, simplify(part.rings[0], tier), CITY_STYLES[type],
      gates.map(([, frame]) => frame), g.traceFoundation);
  }
  batch(g, 'sandstone', 'Bastions, curtains, ravelins and dry moat escarps', walls);
  batch(g, 'lioz', 'Bastion cordons and parapet walks', crowns);
  batch(g, 'coastalScrub', 'Glacis, counterscarp shoulders and terrepleins', ramps);
  for (const [name, frame, scale] of gates) gate(g, name, frame, tier, scale);
}

function terrace(g, part, grade) {
  const ring = part.rings[0];
  const plan = triangulatePolygon(ring.map(([x, z]) => [x, z]));
  if (!plan) return;
  const heights = new Map(ring.map(([x, z, y]) => [x + '/' + z, y]));
  const positions = [];
  for (let i = 0; i < plan.indices.length; i += 3) {
    for (const index of [plan.indices[i], plan.indices[i + 2], plan.indices[i + 1]]) {
      const [x, z] = plan.points[index];
      positions.push(x, Math.max(grade, heights.get(x + '/' + z) ?? 0) + .13, z);
    }
  }
  batch(g, 'lioz', 'Open parade terrace', positions);
}

export function santaCatarina(g, { parts }, tier) {
  const { trace, court, chapel, eastRange, entrance } = parts;
  const path = simplify([...trace.rings[0], trace.rings[0][0]], tier);
  const [p, q] = entrance.rings[0];
  const [x, z, y] = q;
  const frame = { x, z, y, yaw: Math.atan2(p[0] - x, p[1] - z), width: 5.7, depth: 3.1 };
  const [walls, crowns, ramps] = [[], [], []];
  // The downsampled coastal raster drops away at the seaward corners.
  // Retain the parade grade there and extend the footing down to the cliff.
  const grade = Math.min(0, court.center[2] - .65);
  emitTrace(walls, ramps, crowns, path,
    { height: 1.48, foot: 5.8, batter: .7, width: .84, bank: .2, minGrade: grade },
    [frame], g.traceFoundation);
  batch(g, 'sandstone', 'Wedge-shaped coastal enceinte', walls);
  batch(g, 'lioz', 'Santa Catarina parapet coping', crowns);
  batch(g, 'sandstone', 'Inner parapet returns', ramps);
  terrace(g, court, grade);
  parade(g,court,grade,tier);
  gate(g, 'Landward gate', frame, tier, .73);
  santaRanges(g,parts,tier);
  if (tier < 2) {
    for (const point of [trace.rings[0][0], trace.rings[0][18], trace.rings[0][26], trace.rings[0][36]]) {
      const [u, v, h] = point;
      const base = Math.max(grade, h);
      g.cylinder('sandstone', u, base - 1.05, v, .85, 3.14, 8, .91);
      g.cylinder('lioz', u, base + 2.04, v, .93, .26, 8);
    }
  }
}
