import { figure, finial, portal, rose } from '../geometry.js';
import { belfry, cross, frontOf, gableFront, window } from './buildings.js';
import { emit, footprint, rectangle } from './mesh.js';
import { misericordiaMasonry } from './misericordia-walls.js';

const churchDesigns = {
  colegio: { tower: 'survey', eave: 0.62, facade: 'jesuit', top: 'curved', bays: 3 },
  socorro: { tower: 1, eave: 0.60, facade: 'baroque', top: 'curved' },
  'sao-bento': { tower: 1, eave: 0.58, facade: 'gothic', top: 'curved', clock: true },
  piedade: { tower: 1, eave: 0.59, facade: 'triangle', top: 'spire' },
  'sao-nicolau': { tower: 0, eave: 0.48, facade: 'tower', top: 'spire' },
  'praia-matriz': { tower: -1, eave: 0.54, facade: 'manueline', top: 'spire', bays: 3 },
  'angra-misericordia': { tower: 'twin', eave: 0.51, facade: 'baroque', top: 'curved', bays: 3 },
  madalena: { tower: 'twin', eave: 0.55, facade: 'baroque', top: 'spire', bays: 3 },
  'graciosa-matriz': { tower: -1, eave: 0.57, facade: 'baroque', top: 'curved', bays: 3 },
  'corvo-matriz': { tower: 1, eave: 0.57, facade: 'triangle', top: 'spire' },
  'santa-maria-matriz': { tower: -1, eave: 0.53, facade: 'baroque', top: 'curved', bays: 3 },
  chapel: { tower: 1, eave: 0.61, facade: 'triangle', top: 'spire' },
};

export function church(g, { parts, model }, entry, detail) {
  const part = parts[0];
  const trim = g.materials.trim ? 'trim' : 'basalt';
  const design = churchDesigns[model];
  const h = part.height ?? entry.heightM;
  const { w, d } = rectangle(part);
  const f = frontOf(part);
  const y = part.y;
  const z = f.z + 0.13;
  const eave = y + h * design.eave;
  const bays = design.bays ?? 1;
  const naveWidth = Math.min(f.w, w);
  const masonry = model === 'angra-misericordia' ? misericordiaMasonry(g, detail) : null;
  const roofAxis = d > w ? 0 : 1;
  if (masonry) masonry.nave(part, y - 1.2, eave, h * 0.155, roofAxis);
  else footprint(g, part, 'white', 'tile', y - 1.2, eave, h * 0.155, roofAxis);
  const towerW = Math.min(w * 0.24, d * 0.36, Math.max(2.4, h * 0.25));
  const innerWidth = design.tower === 'twin' ? Math.min(naveWidth, w - towerW * 1.9) : naveWidth;
  const centerX = f.x;
  g.box(trim, centerX, eave - 0.24, z, innerWidth, 0.26, 0.49);

  if (design.facade === 'tower') {
    const tower = Math.max(2.7, innerWidth * 0.41);
    g.box('white', centerX, eave, z - tower * 0.37, tower, h * 0.32, tower * 0.76);
    portal(g, trim, 'dark', centerX, eave + h * 0.15, z, tower * 0.47, h * 0.075, tower * 0.39, true, 0.12);
    g.box(trim, centerX, y + h * 0.79, z - tower * 0.37, tower + 0.34, 0.25, tower * 0.81);
    g.profile('tile', [[centerX - tower / 2, y + h * 0.80], [centerX, y + h * 0.958],
      [centerX + tower / 2, y + h * 0.80]], z - tower * 0.36, tower * 0.77);
    cross(g, trim, centerX, y + h * 0.954, z - tower * 0.37, h * 0.046);
  } else {
    const rise = h * 0.18;
    if (design.facade === 'baroque' || design.facade === 'jesuit') {
      gableFront(g, 'white', trim, centerX, z, eave, innerWidth * 0.97, rise);
    } else {
      const corners = [[centerX - innerWidth / 2, eave], [centerX, eave + rise], [centerX + innerWidth / 2, eave]];
      g.profile('white', corners, z, 0.36);
      g.chain(trim, corners.map(([x, h]) => [x, h, z + 0.18]), 0.22);
      cross(g, trim, centerX, eave + rise, z, Math.min(1, h * 0.09));
    }
    const sides = design.tower === 'twin' ? [-1, 1] : [design.tower];
    for (const side of sides) {
      const marker = parts.find(part => part.role === 'tower');
      const x = marker?.x ?? centerX + side * (Math.max(naveWidth, w * 0.76) - towerW) / 2;
      const back = marker?.z ?? z - towerW * 0.55;
      if (trim === 'basalt') {
        belfry(g, x, back, y - 0.5, towerW, y + h, { roof: 'basalt', cap: design.top, clockFace: design.clock });
      } else {
        belfry(g, x, back, y - 0.5, towerW, y + h,
          { roof: 'tile', trim, cap: design.top, clockFace: design.clock, shaft: masonry?.tower });
      }
    }
  }

  const span = Math.max(0.75, Math.min(3.1, innerWidth * (bays === 3 ? 0.22 : 0.38)));
  const pointed = ['gothic', 'tower', 'manueline'].includes(design.facade);
  portal(g, trim, 'dark', centerX, y, z + 0.06, span, Math.min(3.3, h * 0.17), span * 0.55, pointed);
  if (design.facade === 'manueline' || design.facade === 'gothic') {
    rose(g, trim, 'dark', centerX, y + h * 0.43, z + 0.16, Math.min(1.05, span * 0.37));
  } else {
    window(g, trim, 'dark', centerX, y + h * 0.33, z + 0.12, span * 0.56, h * 0.11, Boolean(detail));
  }
  for (const side of [-1, 1]) {
    const edge = centerX + side * Math.max(0.55, innerWidth * 0.47);
    g.box(trim, edge, y - 0.1, z, 0.33, h * design.eave, 0.46);
    if (bays === 3) {
      const x = centerX + side * innerWidth * 0.33;
      window(g, trim, 'dark', x, y + h * 0.32, z, span * 0.49, h * 0.10, Boolean(detail));
      if (detail && design.facade === 'jesuit') figure(g, trim, x, y + h * 0.14, z + 0.23, 1.24);
    }
  }
  masonry?.finish();
  if (model === 'piedade') {
    const gardens = parts.filter(row => row.role === 'garden');
    for (const garden of gardens) {
      const { x, y, z } = garden;
      const { d } = rectangle(garden);
      for (const offset of [-0.23 * d, 0.22 * d]) palm(g, x, y, z + offset, detail);
    }
    const steps = parts.find(row => row.role === 'steps').path;
    for (const [x, z, y] of steps) g.box(trim, x, y - 0.24, z, 0.76, 0.25, 0.58);
  }
}

function palm(g, x, y, z, detail) {
  const top = y + 4.3;
  g.cylinder('trim', x, y - 0.24, z, 0.17, 4.54, 8, 0.67);
  for (let i = 0, leaves = detail ? 9 : 6; i < leaves; i++) {
    const a = i * Math.PI * 2 / leaves;
    const dx = Math.cos(a), dz = Math.sin(a);
    g.chain('dark', [[x, top, z], [x + dx * 0.74, top + 0.34, z + dz * 0.74],
      [x + dx * 1.63, top + 0.21, z + dz * 1.63], [x + dx * 2.12, top - 0.30, z + dz * 2.12]], 0.20, 0.15);
  }
}

export { civic } from './civic.js';

function edgeWall(g, part, eave, count, model, detail) {
  for (const ring of part.rings) {
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i], [u, v] = ring[(i + 1) % ring.length];
      const length = Math.hypot(u - x, v - z);
      if (length < 4) continue;
      const dx = (u - x) / length, dz = (v - z) / length;
      const yaw = -Math.atan2(dz, dx);
      const n = Math.min(22, Math.floor(length / (model === 'cr7' ? 3.15 : 3.4)));
      const floorH = (eave - part.y) / count;
      for (let j = 0; j < count; j++) {
        const bottom = part.y + floorH * j;
        g.box('concrete', (u + x) / 2 - dz * 0.17, bottom + floorH * 0.71,
          (v + z) / 2 + dx * 0.17, length, floorH * 0.12, model === 'cr7' ? 0.55 : 0.27, yaw);
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          const px = x + (u - x) * t - dz * 0.14, pz = z + (v - z) * t + dx * 0.14;
          g.box('dark', px, bottom + floorH * 0.21, pz, length / n * 0.72, floorH * 0.50, 0.18, yaw);
          if (detail && model === 'cr7') {
            g.box('red', px - dz * 0.14, bottom + floorH * 0.21, pz + dx * 0.14,
              length / n * 0.70, 0.51, 0.18, yaw);
          }
        }
      }
    }
  }
}

const letters = {
  C: [[1, 0], [0, 0], [0, 1], [1, 1]],
  R: [[0, 0], [0, 1], [1, 1], [1, 0.53], [0, 0.53], [1, 0]],
  '7': [[0, 1], [1, 1], [0.31, 0]],
  P: [[0, 0], [0, 1], [1, 1], [1, 0.51], [0, 0.51]],
  E: [[1, 0], [0, 0], [0, 1], [1, 1], [0, 1], [0, 0.51], [0.73, 0.51]],
  T: [[0, 1], [1, 1], [0.50, 1], [0.50, 0]],
};

function sign(g, material, text, x, y, z, h) {
  const width = h * 0.57;
  const start = x - text.length * width * 0.67;
  [...text].forEach((letter, i) => {
    const stroke = letters[letter];
    g.chain(material, stroke.map(([u, v]) => [start + (i * 1.34 + u) * width, y + h * v, z]), h * 0.09);
  });
}

export function hotels(g, { parts: [part], model }, { heightM: h }, detail) {
  const f = frontOf(part);
  const ruin = model === 'monte-ruin';
  const eave = part.y + h - 0.68;
  footprint(g, part, ruin ? 'ruin' : 'concrete', ruin ? 'ruin' : 'concrete', part.y - 2, eave);
  edgeWall(g, part, eave, ruin ? 5 : 4, model, detail);
  const roof = rectangle(part);
  g.box('concrete', part.x + roof.midX, eave, part.z + roof.midZ,
    Math.min(roof.w * 0.44, 13), 0.68, Math.min(roof.d * 0.38, 6.5));
  if (ruin) {
    const opening = Math.max(4, f.w * 0.70);
    g.box('dark', f.x, part.y + 0.25, f.z + 0.16, opening, h * 0.34, 0.19);
    for (let i = -2; i <= 2; i++) g.box('concrete', f.x + i * opening / 5, part.y - 0.2, f.z + 0.52,
      0.46, h * 0.39, 0.6);
  } else {
    g.box('red', f.x, part.y + 2.75, f.z + 0.28, Math.min(f.w, 6.2), 1.82, 0.3);
    sign(g, 'white', 'CR7', f.x, part.y + 3.1, f.z + 0.48, 1.12);
  }
}

export function commerce(g, { parts: [main, ...extra], model }, { heightM: h }, detail) {
  const f = frontOf(main);
  const { w, d } = rectangle(main);
  const y = main.y;
  const peter = model === 'peter', market = model === 'graca-market';
  const rise = market ? h * 0.26 : h * 0.22;
  footprint(g, main, 'white', 'tile', y - 1.2, y + h - rise, rise, w > d ? 1 : 0);
  if (market) {
    const n = Math.max(3, Math.min(11, Math.round(f.w / 4)));
    const bay = f.w / n;
    for (let i = 0; i < n; i++) {
      const x = f.x + (i - (n - 1) / 2) * bay;
      portal(g, 'trim', 'dark', x, y, f.z + 0.16, bay * 0.60, h * 0.29, bay * 0.32, false, 0.22);
      if (detail) g.box('trim', x, y + h * 0.62, f.z + 0.18, bay * 0.74, 0.71, 0.2);
    }
  } else if (peter) {
    for (const side of [-1, 1]) {
      window(g, 'trim', 'dark', f.x + side * f.w * 0.25, y + h * 0.48, f.z + 0.15, 1.18, 1.45);
      window(g, 'trim', 'dark', f.x + side * f.w * 0.25, y + 1.22, f.z + 0.15, 1.05, 1.35);
    }
    portal(g, 'trim', 'dark', f.x, y, f.z + 0.11, 1.12, 1.72, 0.54);
    g.box('trim', f.x, y + 3.0, f.z + 0.18, Math.min(f.w, 4.4), 0.78, 0.16);
    sign(g, 'white', 'PETER', f.x, y + 3.17, f.z + 0.28, 0.45);
    for (const part of extra.filter(row => row.role === 'awning')) {
      footprint(g, part, null, 'trim', part.y, part.y + part.height);
      for (const [x, z] of part.rings[0]) g.box('dark', x, part.y - 0.25, z, 0.095, part.height + 0.25, 0.095);
    }
  } else {
    for (const part of [main, ...extra.filter(row => row.role === 'shed')]) {
      const front = frontOf(part);
      const height = part.height ?? h;
      if (part !== main) footprint(g, part, 'white', 'tile', part.y - 0.65,
        part.y + height * 0.79, height * 0.21, rectangle(part).w > rectangle(part).d ? 1 : 0);
      portal(g, 'trim', 'dark', front.x, part.y, front.z + 0.13, Math.min(3.2, front.w * 0.66), height * 0.33, 0.75);
      if (detail) {
        const offset = front.w * 0.37;
        for (const side of [-1, 1]) window(g, 'trim', 'dark', front.x + side * offset, part.y + 2.05,
          front.z + 0.13, 0.67, 1.05);
      }
    }
  }
}

export function imperio(g, { parts: [part] }, { heightM: h }, detail) {
  const base = part.rings ? part : {
    ...part, box: [-1.8, -2.35, 1.8, 2.35],
    rings: [[[-1.8, -2.35], [-1.8, 2.35], [1.8, 2.35], [1.8, -2.35]]],
  };
  const f = frontOf(base), y = base.y;
  const width = Math.min(f.w, 7.5), z = f.z + 0.12;
  const eave = y + h * 0.59;
  footprint(g, base, 'white', 'tile', y - 0.8, eave, h * 0.135, 0);
  const crown = [
    [-0.5, 0], [-0.48, 0.23], [-0.33, 0.23], [-0.26, 0.43], [-0.18, 0.48],
    [-0.12, 0.72], [0, 1], [0.12, 0.72], [0.18, 0.48], [0.26, 0.43],
    [0.33, 0.23], [0.48, 0.23], [0.5, 0], [-0.5, 0],
  ].map(([x, v]) => [f.x + x * width, eave + v * h * 0.31]);
  g.profile('white', crown.slice(0, -1), z, 0.21);
  g.chain('accent', crown.map(([x, y]) => [x, y, z + 0.14]), Math.min(0.19, width * 0.045));
  cross(g, 'accent', f.x, y + h * 0.89, z, h * 0.11);
  const bays = width < 2.8 ? 1 : 3;
  portal(g, 'accent', 'dark', f.x, y + 0.27, z, Math.min(1.42, width * 0.34), h * 0.29,
    Math.min(0.65, width * 0.16), false, 0.13);
  for (const side of [-1, 1]) {
    g.box('accent', f.x + side * width * 0.47, y, z, 0.21, h * 0.61, 0.32);
    if (bays === 3) {
      portal(g, 'accent', 'dark', f.x + side * width * 0.31, y + h * 0.32, z,
        width * 0.15, h * 0.12, width * 0.072, false, 0.115);
    }
    if (detail) finial(g, 'accent', f.x + side * width * 0.43, eave + h * 0.066,
      z, Math.min(0.52, h * 0.09), 0.13);
  }
  g.box('accent', f.x, y - 0.06, z + 0.57, width * 0.68, 0.16, 1.02);
  g.box('white', f.x, y + 0.10, z + 0.37, width * 0.60, 0.17, 0.65);
  if (detail) {
    g.lathe('accent', f.x, eave + h * 0.09, z + 0.21,
      [[0.18, 0], [0.28, 0.14], [0.21, 0.24], [0.09, 0.38], [0, 0.38]], 10);
  }
}

export function rockChapel(g, { parts: [part] }, { heightM: h }) {
  const { x, z, y } = part, f = frontOf(part);
  g.ball('basalt', x + 0.9, y + h * 0.32, z - 1.18, 3.1, h * 0.57, 2.9);
  g.ball('basalt', x - 1.34, y + h * 0.17, z - 0.79, 1.56, h * 0.35, 1.94);
  footprint(g, part, 'white', 'tile', y - 0.35, y + h * 0.47, h * 0.15);
  g.profile('white', [[f.x - f.w / 2, y + h * 0.46], [f.x, y + h * 0.67], [f.x + f.w / 2, y + h * 0.46]], f.z, 0.29);
  portal(g, 'basalt', 'dark', f.x, y + 0.14, f.z + 0.16, Math.min(1.30, f.w * 0.75), 1.33, 0.51);
  cross(g, 'white', x + 0.9, y + h * 0.855, z - 1.18, h * 0.145);
}

export function lighthouse(g, { parts: [part, marker], model }, { heightM: h }, detail) {
  const x = marker?.x ?? part.x, z = marker?.z ?? part.z, y = part.y;
  const { w, d } = rectangle(part);
  const arnel = model === 'arnel';
  const radius = Math.max(1.7, Math.min(2.65, Math.min(w, d) * 0.11));
  footprint(g, part, 'white', arnel ? 'white' : 'red', y - 1.8, y + h * 0.31, arnel ? 0 : 1.35, 1);
  if (arnel) {
    g.cylinder('white', x, y + h * 0.17, z, radius, h * 0.60, 8, 0.76, Math.PI / 8);
  } else {
    g.box('white', x, y + h * 0.17, z, radius * 1.8, h * 0.60, radius * 1.8);
  }
  const ledge = y + h * 0.765;
  g.cylinder('basalt', x, ledge - 0.15, z, radius * 0.90, 0.36, 16);
  g.cylinder('glass', x, ledge + 0.21, z, radius * 0.56, h * 0.12, 12);
  g.lathe('red', x, ledge + 0.21 + h * 0.12, z,
    [[radius * 0.65, 0], [radius * 0.60, h * 0.036], [radius * 0.34, h * 0.069], [0, h * 0.1 - 0.21]], 16);
  g.cylinder('red', x, y + h * 0.982, z, 0.082, h * 0.018, 8, 0);
  for (let i = 0; i < (detail ? 12 : 6); i++) {
    const a = i * Math.PI / (detail ? 6 : 3);
    g.box('basalt', x + radius * 0.82 * Math.sin(a), ledge + 0.14, z + radius * 0.82 * Math.cos(a), 0.06, 0.94, 0.06);
  }
}

export function faja(g, { parts }, entry, detail) {
  church(g, { parts, model: 'chapel' }, entry, detail);
  const surfaces = new Map();
  for (const part of parts.filter(row => row.role === 'house')) {
    const { w, d } = rectangle(part);
    const small = w * d < 38;
    const eave = small ? 2.45 : 3.6 + (Math.abs(part.id) % 4 === 1 ? 2.42 : 0);
    const roof = Math.max(0.68, Math.min(2.3, Math.min(w, d) * 0.25));
    const wall = part.id % 3 === 0 || small ? 'basalt' : 'white';
    footprint(g, part, wall, 'tile', part.y - 0.85, part.y + eave, roof, w > d ? 1 : 0, surfaces);
    if (detail) {
      const f = frontOf(part);
      g.box('dark', f.x, part.y, f.z + 0.07, Math.min(0.91, f.w * 0.68), 1.98, 0.14);
    }
  }
  for (const [material, { positions, uvs }] of surfaces) emit(g, material, positions, uvs);
}

export function visitorCentre(g, part, height, shape) {
  const { w, d } = rectangle(part);
  const f = frontOf(part);
  const roof = shape === 'algar' ? height * 0.28 : 0.18;
  footprint(g, part, 'basalt', shape === 'algar' ? 'tile' : 'basalt',
    part.y - 1.4, part.y + height - roof, roof, w > d ? 1 : 0);
  portal(g, 'white', 'dark', f.x, part.y, f.z + 0.17, Math.min(2.23, f.w * 0.54), 1.50, 0.84);
}

export function fort(g, { parts }, { heightM: h }, detail) {
  const [, wall, chapel, memorial] = parts;
  const f = frontOf(chapel);
  footprint(g, chapel, 'white', 'tile', chapel.y - 1.2, chapel.y + chapel.height - 1.2, 1.2, 0);
  portal(g, 'basalt', 'dark', f.x, chapel.y, f.z, Math.min(1.65, f.w * 0.65), 1.48, 0.62);
  for (let i = 1; i < wall.path.length; i++) {
    const [x, z, y] = wall.path[i - 1], [u, v, k] = wall.path[i];
    const length = Math.hypot(u - x, v - z);
    if (length < 0.02) continue;
    const top = Math.max(y, k) + 1.3;
    g.box('basalt', (x + u) / 2, Math.min(y, k) - 2.3, (z + v) / 2, length, top - Math.min(y, k) + 2.3, 1.15,
      -Math.atan2(v - z, u - x));
  }
  g.box('basalt', memorial.x, memorial.y - 0.15, memorial.z, 2.0, 0.52, 2.0);
  g.cylinder('white', memorial.x, memorial.y + 0.37, memorial.z, 0.47, Math.min(3.3, h * 0.58), 8, 0.48);
  if (detail) g.ball('basalt', memorial.x, memorial.y + 3.82, memorial.z, 0.38);
}
