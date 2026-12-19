import { battlements, hipRoof, portal, rose, spandrel } from '../geometry.js';
import { edgePath, footprint, pathSegments, rectangle } from './mesh.js';
export { angraCathedral, finishChurchBody, monteChurch, sebastiaoMatriz } from './churches.js';

export function frontOf(part) {
  const { w, near, far, midX } = rectangle(part);
  const ring = part.rings[0];
  let best = -Infinity, front = { x: part.x + midX, z: part.z + far, w };
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i], [u, v] = ring[(i + 1) % ring.length];
    const level = ((z + v) / 2 - part.z - near) / (far - near);
    if (level < 0.67 || Math.abs(v - z) > 0.30 * Math.abs(u - x)) continue;
    const score = Math.abs(u - x) * level;
    if (score > best) {
      best = score;
      front = { x: (x + u) / 2, z: (z + v) / 2, w: Math.abs(u - x) };
    }
  }
  return front;
}

export function cross(g, material, x, y, z, height) {
  g.box(material, x, y, z, height * 0.12, height, height * 0.11);
  g.box(material, x, y + height * 0.58, z, height * 0.66, height * 0.12, height * 0.11);
}

export function window(g, frame, dark, x, y, z, w, h, bar = true) {
  g.box(frame, x, y - 0.08, z, w + 0.23, h + 0.16, 0.2);
  g.box(dark, x, y, z + 0.11, w, h, 0.10);
  if (bar) g.box(frame, x, y, z + 0.18, 0.085, h, 0.055);
}

function clock(g, trim, face, x, y, z, radius) {
  const rim = Array.from({ length: 20 }, (_, i) => {
    const angle = i * Math.PI / 10;
    return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
  });
  g.profile(trim, rim, z, 0.13);
  g.profile(face, rim.map(([u, v]) => [x + (u - x) * 0.82, y + (v - y) * 0.82]), z + 0.1, 0.12);
  g.beam(trim, [x, y, z + 0.18], [x, y + 0.58 * radius, z + 0.18], radius * 0.085);
  g.beam(trim, [x, y, z + 0.18], [x + 0.42 * radius, y - radius * 0.19, z + 0.18], radius * 0.10);
}

export function belfry(g, x, z, y, w, top, config) {
  const { wall = 'white', trim = 'basalt', roof = 'tile', cap = 'spire', clockFace = false, shaft } = config;
  const h = top - y;
  const capH = h * (cap === 'spire' ? 0.25 : 0.13);
  const ledge = top - capH - 0.55;
  if (shaft) shaft(x, y, z, w, ledge - y);
  else g.box(wall, x, y, z, w, ledge - y, w);
  for (const sign of [-1, 1]) {
    for (const end of [-1, 1]) {
      g.box(trim, x + sign * (w / 2 - 0.15), y, z + end * (w / 2 - 0.15), 0.37, ledge - y, 0.37);
    }
  }
  for (const level of [y + h * 0.47, ledge - w * 0.70, ledge]) {
    g.box(trim, x, level, z, w + 0.27, 0.28, w + 0.27);
  }
  const span = w * 0.47;
  portal(g, trim, 'dark', x, ledge - w * 0.64, z + w / 2 + 0.1, span, w * 0.36, span / 2, false, 0.14);
  if (clockFace) clock(g, trim, wall, x, y + h * 0.54, z + w / 2 + 0.12, w * 0.19);
  if (cap === 'spire') {
    g.cylinder(roof, x, ledge + 0.28, z, w * 0.60, capH - 0.10, 8, 0.04, Math.PI / 8);
  } else {
    g.lathe(roof, x, ledge + 0.28, z, [[w * 0.56, 0], [w * 0.47, capH * 0.16],
      [w * 0.34, capH * 0.67], [w * 0.09, capH], [0, capH]], 16);
  }
  cross(g, trim, x, top - 0.55, z, 0.55);
}

export function gableFront(g, material, trim, x, z, y, w, rise) {
  const profile = [[x - w / 2, y], [x - w * 0.29, y + rise * 0.19], [x - w * 0.18, y + rise * 0.67],
    [x, y + rise], [x + w * 0.18, y + rise * 0.67], [x + w * 0.29, y + rise * 0.19], [x + w / 2, y]];
  g.profile(material, profile, z, 0.45);
  g.chain(trim, profile.map(([px, py]) => [px, py, z + 0.22]), 0.18);
  cross(g, trim, x, y + rise, z, 0.85);
}

function stairs(g, part, width, count, rise, panels) {
  const start = part.path[0], end = part.path.at(-1);
  const [bottom, top] = start[2] <= end[2] ? [start, end] : [end, start];
  const run = Math.hypot(top[0] - bottom[0], top[1] - bottom[1]);
  const yaw = Math.atan2(top[0] - bottom[0], top[1] - bottom[1]);
  const dy = rise / count, depth = run / count;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = bottom[0] + (top[0] - bottom[0]) * t;
    const z = bottom[1] + (top[1] - bottom[1]) * t;
    const y = top[2] - rise + i * dy - 0.15;
    const landing = panels && i % 10 === 0;
    const treadW = width * (panels ? 0.85 + (i % 10) / 38 : 1);
    g.box('basalt', x, y, z, treadW, dy + 0.15, depth + 0.015, yaw);
    if (landing) {
      for (const side of [-1, 1]) {
        const px = x + side * treadW * 0.5 * Math.cos(yaw);
        const pz = z - side * treadW * 0.5 * Math.sin(yaw);
        g.box('white', px, y + dy, pz, 1.15, 0.76, 0.63, yaw);
        g.box('azulejo', px, y + dy + 0.10, pz - 0.33, 0.75, 0.52, 0.05, yaw);
      }
    }
  }
}

export function funchalCathedral(g, { parts }, entry) {
  const [main, nave, aisleA, aisleB, ...annexes] = parts;
  const tower = annexes.pop();
  for (const part of [aisleA, aisleB, ...annexes]) {
    const eave = part.height > 22 ? 20 : 17;
    footprint(g, part, 'white', 'tile', -0.5, eave, 3.2);
  }
  footprint(g, nave, 'white', 'tile', -0.5, 23.8, 5.4);
  const front = frontOf(main);
  const panel = Math.min(front.w, 12.4);
  g.box('basalt', front.x, -0.2, front.z - 0.40, panel, 22.2, 0.85);
  g.profile('basalt', [[front.x - panel / 2, 22], [front.x + panel / 2, 22],
    [front.x, 28.7]], front.z, 0.65);
  portal(g, 'basalt', 'dark', front.x, 0.12, front.z + 0.2, panel * 0.46, 4.4, 3.0, true, 0.22);
  rose(g, 'white', 'dark', front.x, 17.7, front.z + 0.37, 2.45);
  cross(g, 'basalt', front.x, 28.7, front.z, 1.45);
  const { w, d } = rectangle(tower);
  belfry(g, tower.x, tower.z, -0.5, Math.min(w, d), entry.heightM,
    { roof: 'azulejo', clockFace: true });
}

export function islandChurch(g, { parts, model }, entry, detail) {
  const [main] = parts;
  const { w, d, midX, midZ } = rectangle(main);
  const f = frontOf(main);
  const height = entry.heightM;
  const angra = model === 'cathedral-angra', monte = model === 'church-monte';
  const machico = model === 'church-machico';
  const eave = height * (angra ? 0.56 : monte ? 0.55 : 0.58);
  footprint(g, main, 'white', 'tile', -0.45, eave, height * 0.15);
  const towerW = Math.min(w * (angra ? 0.19 : 0.22), f.w * 0.31, angra ? 6.7 : 6.2);
  const wing = (angra || monte) ? [-1, 1] : [machico ? -1 : 1];
  const frontW = Math.min(w * 0.87, f.w + towerW);
  const towerZ = f.z - towerW * 0.38 + (machico ? -d * 0.15 : 0);
  for (const side of wing) {
    belfry(g, f.x + side * (frontW / 2 - towerW / 2), towerZ, -0.3, towerW, height,
      { roof: angra ? 'azulejo' : 'basalt', cap: angra || machico ? 'spire' : 'curved', clockFace: !monte });
  }
  const middleW = frontW - (angra || monte ? 2 * towerW : towerW * 0.45);
  gableFront(g, 'white', 'basalt', f.x, f.z + 0.16, eave - 0.15, middleW, height * 0.19);
  g.box('basalt', f.x, eave - 0.5, f.z, middleW, 0.23, 0.55);
  if (angra) {
    const bay = middleW / 3;
    for (const offset of [-bay, 0, bay]) {
      const z = f.z + 1.8;
      for (const x of [f.x + offset - bay * 0.46, f.x + offset + bay * 0.46]) {
        g.box('basalt', x, -0.1, z, bay * 0.13, eave * 0.38, 0.72);
      }
      spandrel(g, 'basalt', f.x + offset, eave * 0.34, z, bay * 0.75, bay * 0.24, bay, eave * 0.65, 0.78);
      window(g, 'basalt', 'dark', f.x + offset, eave * 0.73, f.z + 0.24, bay * 0.42, eave * 0.18);
    }
    clock(g, 'basalt', 'white', f.x, eave + height * 0.07, f.z + 0.45, 1.15);
  } else {
    const span = Math.min(middleW * 0.42, machico ? 3.5 : 4.6);
    portal(g, 'basalt', 'dark', f.x, 0.08, f.z + 0.18, span, eave * 0.30,
      eave * 0.16, !monte, 0.26);
    for (const side of [-1, 1]) {
      g.box('basalt', f.x + side * span * 0.65, 0.12, f.z + 0.22, 0.27, eave * 0.53, 0.4);
    }
    if (monte) {
      window(g, 'basalt', 'dark', f.x, eave * 0.63, f.z + 0.23, span * 0.54, eave * 0.22);
      stairs(g, parts[1], Math.min(7.5, middleW), 68, 11, false);
    } else {
      rose(g, 'basalt', 'dark', f.x, eave * 0.76, f.z + 0.25, Math.min(1.53, span * 0.33));
    }
  }
  if (detail > 0) {
    // Nave buttresses stop inside the plan's shorter edges.
    for (const side of [-1, 1]) {
      const edgeX = main.x + midX + side * w * 0.31;
      for (let i = -1; i <= 1; i++) {
        g.box('basalt', edgeX, -0.2, main.z + midZ + i * d * 0.16, 0.52, eave * 0.70, 0.84);
      }
    }
  }
}

export function cityGates(g, { parts: [part] }, entry, detail) {
  const { w, d, midX, midZ } = rectangle(part);
  const h = entry.heightM, z = part.z + midZ, x = part.x + midX;
  const depth = d * 0.9, gateW = w * 0.99;
  const central = gateW * 0.37, side = (gateW - central) / 2;
  for (const [offset, bay, opening, spring, tip] of [
    [-central / 2 - side / 2, side, side * 0.67, h * 0.42, h * 0.58],
    [0, central, central * 0.73, h * 0.47, h * 0.75],
    [central / 2 + side / 2, side, side * 0.67, h * 0.42, h * 0.58],
  ]) {
    const center = x + offset, top = tip + h * 0.12, rise = opening * 0.38;
    const piers = (bay - opening) / 2;
    const rim = 0.23;
    for (const side of [-1, 1]) {
      const pierX = center + side * (opening + piers) / 2;
      g.box('white', pierX, 0, z, piers, spring + 0.08, depth);
      g.box('basalt', pierX, 0, z, piers + 0.2, 0.43, depth + 0.29);
      g.box('basalt', pierX, spring - 0.20, z, piers + 0.3, 0.22, depth + 0.36);
    }
    spandrel(g, 'white', center, spring, z, opening, rise, bay, top, depth);
    for (const face of [-1, 1]) {
      const trimZ = z + face * (depth / 2 + 0.06);
      const segments = detail > 0 ? 16 : 8;
      const rimPoints = Array.from({ length: segments + 1 }, (_, i) => {
        const t = Math.PI * i / segments;
        return [center - opening * Math.cos(t) / 2, spring + rise * Math.sin(t), trimZ];
      });
      g.chain('basalt', [[center - opening / 2, 0.05, trimZ], ...rimPoints,
        [center + opening / 2, 0.05, trimZ]], rim);
    }
    g.box('basalt', center, top, z, bay + 0.26, 0.25, depth + 0.32);
  }
  g.profile('white', [[x - central / 2, h * 0.88], [x - central * 0.28, h * 0.94],
    [x, h], [x + central * 0.28, h * 0.94], [x + central / 2, h * 0.88]], z, depth * 0.85);
  g.profile('basalt', [[x - 0.51, h * 0.91], [x + 0.51, h * 0.91], [x + 0.44, h * 0.86],
    [x, h * 0.82], [x - 0.44, h * 0.86]], z + depth * 0.47, 0.17);
}

export function civic(g, { parts: [main], model }, entry, detail) {
  const f = frontOf(main);
  const { w, d, midX, midZ } = rectangle(main);
  const h = entry.heightM;
  const market = model === 'market', hall = model === 'town-hall';
  const theatre = model === 'theatre', palace = model === 'palace-monte';
  const eave = h * (market ? 0.84 : hall ? 0.78 : 0.82);
  footprint(g, main, 'white', 'tile', -0.40, eave, h - eave,
    w > d ? 1 : 0);
  const columns = market ? 5 : hall ? 5 : palace ? 5 : theatre ? 7 : 4;
  const floors = market || hall ? 2 : palace ? 4 : theatre ? 3 : 1;
  const z = f.z + 0.09;
  const bay = f.w / columns, storey = eave / floors;
  for (let i = 0; i < floors; i++) {
    if (i !== 0) g.box('trim', f.x, i * storey - 0.28, z, f.w, 0.24, 0.29);
    for (let j = 0; j < columns; j++) {
      const x = f.x + (j + 0.5 - columns / 2) * bay;
      if (i === 0 && (theatre || hall || market) && Math.abs(j - (columns - 1) / 2) <= 1) {
        portal(g, 'trim', 'dark', x, 0.16, z + 0.12, Math.min(3.2, bay * 0.53),
          storey * 0.47, storey * 0.12, false, 0.19);
      } else {
        window(g, 'trim', 'dark', x, i * storey + storey * 0.30, z,
          Math.min(1.95, bay * 0.53), storey * 0.46, detail > 0);
      }
      if (detail && i === 1 && (hall || theatre || palace)) {
        g.box('trim', x, i * storey + 0.07, z + 0.61, Math.min(bay * 0.70, 3.1), 0.20, 1.14);
        g.box('dark', x, i * storey + 0.27, z + 1.1, Math.min(bay * 0.70, 3.1), 0.52, 0.10);
      }
    }
  }
  if (market) {
    for (const side of [-1, 1]) {
      g.box('trim', f.x + side * bay * 1.68, 1.4, z + 0.20, bay * 0.66, 4.05, 0.32);
    }
    g.box('white', f.x, eave * 0.65, z, bay * 2.2, h * 0.32, 0.55);
    g.box('trim', f.x, eave * 0.71, z + 0.30, bay * 1.56, 0.45, 0.09);
    edgePath(g, 'white', main.rings.slice(1), eave, 0.35);
  }
  if (hall || theatre) {
    const pediment = f.w * (hall ? 0.6 : 0.68);
    const top = h - (hall ? 0.55 : 0.04);
    g.profile('trim', [[f.x - pediment / 2, eave], [f.x, top],
      [f.x + pediment / 2, eave]], z + 0.1, 0.52);
    if (hall) cross(g, 'trim', f.x, top, z, 0.55);
  }
  if (palace) {
    for (const x of [main.x + midX - w * 0.30, main.x + midX + w * 0.30]) {
      const span = w * 0.21;
      g.box('white', x, 0, main.z + midZ + d * 0.25, span, h * 0.79, span);
      hipRoof(g, 'tile', x, h * 0.79, main.z + midZ + d * 0.25, span * 1.07, span * 1.07, h * 0.21, 0.12);
    }
  }
  if (model === 'tea-factory') {
    const chimney = main.x + midX - w * 0.33;
    g.box('trim', chimney, eave * 0.62, main.z + midZ, 1.14, h - eave * 0.62, 1.02);
    g.box('white', f.x, 2.4, z + 0.42, bay * 1.28, 1.05, 0.11);
  }
}

export function sardinha(g, layout, entry) {
  const part = layout.parts[0];
  footprint(g, part, 'basalt', 'tile', -0.35, 3.35, entry.heightM - 3.35, 1);
  const f = frontOf(part);
  for (const x of [-0.31, -0.10, 0.10, 0.31]) window(g, 'white', 'dark', f.x + x * f.w, 0.85, f.z + 0.1, 0.95, 1.3);
}

export function pazChapel(g, { parts: [part, steps] }, entry) {
  const f = frontOf(part);
  const eave = entry.heightM * 0.60;
  footprint(g, part, 'white', 'tile', -0.35, eave, entry.heightM * 0.24);
  gableFront(g, 'white', 'basalt', f.x, f.z + 0.05, eave, f.w, entry.heightM - eave - 0.85);
  portal(g, 'basalt', 'azulejo', f.x, 0.25, f.z + 0.19, 1.9, 2.35, 0.68);
  stairs(g, steps, 10.1, 100, Math.abs(steps.path.at(-1)[2] - steps.path[0][2]), true);
}

export function caveEntrance(g, { parts: [part] }, entry) {
  const f = frontOf(part);
  footprint(g, part, 'white', 'basalt', -0.45, entry.heightM);
  const door = Math.min(3.65, f.w * 0.49), z = f.z + 0.08;
  portal(g, 'basalt', 'dark', f.x, -0.12, z, door, 2.15, 0.68, false, 0.25);
  for (const side of [-1, 1]) {
    const x = f.x + side * (door * 0.62);
    g.box('basalt', x, -0.3, z + 1.53, 0.53, 0.92, 3.8);
  }
  window(g, 'basalt', 'dark', f.x - f.w * 0.33, 1.22, z, 1.0, 0.8);
  g.box('iron', f.x, 3.15, z + 0.22, door, 0.35, 0.1);
}

export function tiagoFort(g, { parts }) {
  for (const part of parts.slice(1)) {
    const { w, d } = rectangle(part);
    if (part.role === 'battery') {
      footprint(g, part, 'ochre', 'basalt', 0, part.height - 0.45);
      edgePath(g, 'ochre', part.rings, part.height - 0.25, 0.46);
    } else if (part.role === 'turret') {
      const base = part.x > 0 || part.z > 0 ? 13 : 9;
      g.cylinder('ochre', part.x, base - 0.7, part.z, Math.min(w, d) * 0.51, 1.80, 10);
      g.cylinder('tile', part.x, base + 1.10, part.z, Math.min(w, d) * 0.58, 0.90, 12, 0);
    } else {
      footprint(g, part, 'ochre', 'tile', 0.1, part.role === 'gate' ? 5 : 7.5, 2.0);
      const f = frontOf(part);
      portal(g, 'basalt', 'dark', f.x, 0.10, f.z + 0.1, Math.min(f.w * 0.50, 2.4), 2.3, 0.55);
    }
  }
}

export function lourencoPalace(g, { parts: [main, cistern, ...bastions] }, entry) {
  const f = frontOf(main);
  footprint(g, main, 'white', 'tile', -0.42, 13.3, entry.heightM - 13.3, 1);
  edgePath(g, 'basalt', main.rings, 1.05, 2.3, 0.55);
  for (const part of bastions) {
    if (part.role === 'turret') {
      g.cylinder('white', part.x, 9.5, part.z, 1.55, 2.4, 12);
      g.cylinder('tile', part.x, 11.9, part.z, 1.67, 1.0, 12, 0);
    } else {
      footprint(g, part, 'basalt', 'white', -0.15, 7.4);
      edgePath(g, 'white', part.rings, 7.72, 0.56);
    }
  }
  g.cylinder('white', cistern.x, -0.2, cistern.z, 3.1, 8.6, 14);
  g.cylinder('tile', cistern.x, 8.4, cistern.z, 3.25, 1.9, 14, 0);
  for (let i = -4; i <= 4; i++) {
    const x = f.x + (i / 9) * f.w;
    window(g, 'basalt', 'dark', x, 4.9, f.z + 0.13, 1.18, 2.12);
    window(g, 'basalt', 'dark', x, 8.8, f.z + 0.13, 1.08, 1.74);
  }
}

export function aquarium(g, { parts: [part] }, entry) {
  const { w, d, midX, midZ } = rectangle(part);
  footprint(g, part, 'basalt', 'tile', -0.45, 5.7, 0.75);
  battlements(g, 'basalt', part.x + midX, 6.55, part.z + midZ, w * 0.94, d * 0.92, 1.72, 0.9);
  const f = frontOf(part);
  portal(g, 'white', 'dark', f.x, 0.08, f.z + 0.15, 2.1, 2.6, 1.05);
  g.box('dark', f.x, 0.30, f.z + 2.45, 2.45, 0.24, 4.6);
}

export function brasFort(g, { parts: [part] }, entry, detail) {
  const top = entry.heightM - 1.1;
  footprint(g, part, 'basalt', 'basalt', -0.45, top);
  for (const ring of part.rings) {
    edgePath(g, 'white', [ring], top - 0.32, 0.30, 0.38);
    const line = ring.map(([x, z]) => [x, z, 0]);
    pathSegments([...line, line[0]], detail ? 5.7 : 9.0, ([x, z]) => {
      g.box('basalt', x, top, z, 1.0, 1.1, 0.72);
    });
  }
  const f = frontOf(part);
  portal(g, 'white', 'dark', f.x, 0.16, f.z + 0.16, 3.65, 3.4, 1.8, false, 0.31);
}
