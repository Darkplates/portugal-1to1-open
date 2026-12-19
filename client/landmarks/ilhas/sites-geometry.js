import { radarBody } from './w346-sites17.js';
import { figure, portal } from '../geometry.js';
import { edgePath, emit, footprint, insideRing, pathSegments, rectangle } from './mesh.js';
import { hash32, mulberry32 } from '../../../shared/hash.js';
import { planCurrais } from '../../props/island-fields.js';
import { PICO_WALL, picoMeshes } from './pico-geometry.js';
import { arieiroFooting, fitArieiroTerrace } from './arieiro-seating.js';

function boxAt(g, material, a, b, y, h, width) {
  const [x, z] = a, [u, v] = b;
  const length = Math.hypot(u - x, v - z);
  if (length < 0.001) return;
  g.box(material, (x + u) / 2, y, (z + v) / 2, width, h, length * 1.015, Math.atan2(u - x, v - z));
}

function railing(g, path, material, height, pitch = 2.0) {
  pathSegments(path, pitch, ([x, z, y], [u, v, h]) => {
    g.box(material, x, y, z, 0.08, height, 0.08);
    g.beam(material, [x, y + height, z], [u, h + height, v], 0.075);
    g.beam(material, [x, y + height * 0.39, z], [u, h + height * 0.39, v], 0.055);
  });
  const [x, z, y] = path.at(-1);
  g.box(material, x, y, z, 0.08, height, 0.08);
}

const ringPath = (ring, y) => [...ring, ring[0]].map(([x, z]) => [x, z, y]);

// The v10 cliff grid is below the landward edge of the glass platform.
// Tie the paved landing to that edge and taper it to the surveyed tile.
const caboLanding = [[-.35, 583.170, -10.5], [1.55, 582.925, -10.5]];

function skywalkLanding(g, ring, deck) {
  const [right, left] = ring.slice(6, 8).map(([x,z]) => [x,deck,z]);
  const [footLeft, footRight] = caboLanding;
  const vertices = [], uvs = [];
  function face(a,b,c) {
    for (const point of [a,b,c]) {
      vertices.push(...point);
      uvs.push(point[0]/4,point[2]/4);
    }
  }
  face(left,right,footRight);
  face(left,footRight,footLeft);
  for (const [upper, foot, flip] of [[left,footLeft,true],[right,footRight,false]]) {
    const buried = ([x,y,z]) => [x,y-.65,z];
    if (flip) {
      face(upper,foot,buried(foot));
      face(upper,buried(foot),buried(upper));
    } else {
      face(upper,buried(foot),foot);
      face(upper,buried(upper),buried(foot));
    }
  }
  emit(g, 'concrete', vertices, uvs);
  return caboLanding;
}

export function skywalk(g, { parts: [part], deckM }, entry, detail) {
  const deck = entry.deckM ?? deckM;
  // The drop is the surrounding terrain. Only the deck and its cantilever are geometry here.
  footprint(g, part, 'iron', 'glass', deck - 0.25, deck);
  edgePath(g, 'iron', part.rings, deck - 0.17, 0.25);
  const { w, near, far, midX } = rectangle(part);
  for (const x of [-0.30 * w, 0, 0.30 * w]) {
    const east = midX + x;
    g.beam('iron', [east, deck - 0.27, near], [east, deck - 0.27, far], 0.24);
    g.beam('iron', [east, deck - 3.2 + 1.05, near + 1],
      [east, deck - 0.25, far - 1], 0.30);
  }
  const ring = part.rings[0];
  const [footLeft, footRight] = skywalkLanding(g, ring, deck);
  const around = [...ring.slice(7), ...ring.slice(0,7)].map(([x,z]) => [x,z,deck]);
  railing(g, [[footLeft[0],footLeft[2],footLeft[1]], ...around,
    [footRight[0],footRight[2],footRight[1]]], 'iron', 1.05, detail ? 1.25 : 2);
}

export function thatchedHouses(g, { parts }, entry, detail) {
  g.materials.thatch.vertexColors = true;
  for (const [index, part] of parts.entries()) {
    const { w, d } = rectangle(part);
    const height = part.height ?? entry.heightM;
    const house = new g.constructor(g.THREE, g.materials, part.role);
    const radius = Math.min(w, d) / 2, end = Math.max(w, d) / 2;
    const lip = end + 0.19, foot = radius + 0.13;
    const trim = index % 2 ? 'red' : 'blue';
    const random = mulberry32(hash32(part.x * 100, part.z * 100, 330));
    const batches = new Map();
    // Batch the joinery by paint. The roof UVs run along the ridge and
    // down the pitch, so the straw grain continues over each slope.
    function face(key, reverse, a, b, c, d) {
      const material = key === 'wood' ? 'thatch' : key;
      if (!batches.has(material)) batches.set(material, { positions: [], uvs: [], colors: [] });
      const { positions, uvs, colors } = batches.get(material);
      const points = d ? [a, b, c, a, c, d] : [a, b, c];
      if (reverse) points.reverse();
      for (const [x, y, z] of points) {
        positions.push(x, y, z);
        if (key === 'wood') colors.push(0.13, 0.11, 0.15);
        if (key === 'thatch') colors.push(1, 1, 1);
        uvs.push(key === 'thatch' ? z / 1.4 : x, y / 2);
      }
    }
    for (const side of [-1, 1]) {
      const x = side * foot, inner = side * (foot - 0.26);
      const top = height - 0.08;
      // Two separate, thick roof leaves leave both gables open.
      face('thatch', side < 0, [0, top, -lip], [0, top, lip], [x, 0.24, lip], [x, 0.24, -lip]);
      face('thatch', side > 0, [0, top - 0.37, -lip], [0, top - 0.37, lip],
        [inner, 0.21, lip], [inner, 0.21, -lip]);
      face('thatch', side > 0, [inner, 0.21, -lip], [inner, 0.21, lip], [x, 0.24, lip], [x, 0.24, -lip]);
      face('wood', side < 0, [0, height, -lip], [0, height, lip],
        [side * 0.15, top - 0.16, lip], [side * 0.15, top - 0.16, -lip]);
      const tufts = detail ? Math.ceil(2 * lip / (detail >= 2 ? 0.085 : 0.21)) : 0;
      for (let i = 0; i < tufts; i++) {
        const a = lip * (2 * i / tufts - 1), b = lip * (2 * (i + 1) / tufts - 1);
        face('thatch', side < 0, [x, 0.25, a], [x, 0.25, b],
          [x + side * random() * 0.07, 0.08 + random() * 0.13, (a + b) / 2]);
      }
      const z = side * end;
      const front = (key, ...points) => face(key, side < 0, ...points);
      const wall = foot - 0.19;
      const base = side * wall;
      face('white', side < 0, [base, -0.24, end], [base, -0.24, -end],
        [0, top - 0.19, -end], [0, top - 0.19, end]);
      front('wood', [-0.15, top - 0.16, side * lip], [0.15, top - 0.16, side * lip],
        [0, height, side * lip]);
      front('white', [-wall, -0.24, z], [wall, -0.24, z], [0, top - 0.19, z]);
      for (const sign of [-1, 1]) {
        const edge = (key, a, b, c, d) => face(key, side !== sign, a, b, c, d);
        const p = side * lip, q = z + side * 0.018;
        edge('thatch', [sign * (foot - 0.26), 0.21, p], [sign * foot, 0.24, p],
          [0, top, p], [0, top - 0.37, p]);
        edge(trim, [sign * (wall - 0.16), 0, q], [sign * wall, 0, q],
          [0, top - 0.21, q], [0, top - 0.49, q]);
      }
      function panel(key, x, y, width, h, offset) {
        const a = x - width / 2, b = x + width / 2, p = z + side * offset;
        front(key, [a, y, p], [b, y, p], [b, y + h, p], [a, y + h, p]);
      }
      panel('blue', 0, 0, 1, 2.03, 0.034);
      panel('red', 0, 0.03, 0.78, 1.86, 0.053);
      if (detail >= 2) {
        panel('wood', 0.28, 0.91, 0.065, 0.075, 0.075);
        for (const y of [0.24, 1.55]) panel('wood', -0.31, y, 0.15, 0.045, 0.07);
      }
      function windowAt(x, y, width, h, paint) {
        panel(paint, x, y, width, h, 0.032);
        panel('wood', x, y + 0.065, width - 0.12, h - 0.13, 0.051);
        if (detail) {
          panel('white', x, y + 0.06, 0.032, h - 0.12, 0.066);
          panel('white', x, y + h / 2, width - 0.12, 0.033, 0.066);
        }
      }
      for (const sign of [-1, 1]) windowAt(sign * wall * 0.47, 0.68, wall * 0.25, 0.57, trim);
      if (detail) windowAt(0, 2.39, 0.54, 0.5, index % 3 ? 'blue' : 'red');
    }
    for (const [key, batch] of batches) {
      const mesh = emit(house, key, batch.positions, batch.uvs);
      if (batch.colors.length) mesh.geometry.setAttribute('color', new g.THREE.Float32BufferAttribute(batch.colors, 3));
    }
    const object = house.finish();
    object.position.set(part.x, part.y, part.z);
    object.rotation.y = part.yaw + (w > d ? Math.PI / 2 : 0);
    g.group.add(object);
  }
}

export function radar(g, { parts: [main, viewpoint, deck] }, entry, tier) {
  const mainBase = main.y - 0.5;
  radarBody(g, main, entry, tier);
  const seatMain = arieiroFooting(g, 'Radar footing', main.rings[0], mainBase);
  const lookout = new g.constructor(g.THREE, g.materials, 'Summit viewpoint');
  const radius = 3.2, sides = [16, 10, 8][tier], slab = 0.52;
  lookout.cylinder('basalt', viewpoint.x, -slab, viewpoint.z, radius, slab, sides);
  const spans = (g.detail ? [14, 7, 4] : [7, 4, 4])[tier];
  const rim = Array.from({ length: spans+1 }, (_, i) => {
    const angle = Math.PI * (0.25 + 1.5 * i / spans);
    return [viewpoint.x + Math.cos(angle) * 3.04, viewpoint.z + Math.sin(angle) * 3.04, 0];
  });
  if (tier < (g.detail ? 2 : 1)) railing(lookout, rim, 'iron', 0.90, tier || !g.detail ? 4 : 2);
  const platform = lookout.finish();
  platform.position.y = viewpoint.y + 0.37;
  g.group.add(platform);
  const outline = Array.from({ length: sides }, (_, i) => {
    const angle = i * 2 * Math.PI / sides;
    return [viewpoint.x + radius * Math.sin(angle), viewpoint.z + radius * Math.cos(angle)];
  });
  const seatLookout = arieiroFooting(g, 'Viewpoint retaining wall', outline, platform.position.y - slab);
  footprint(g, deck, null, 'basalt', deck.y, deck.y + 0.12);
  const terrace = g.group.children.at(-1);
  terrace.name = 'Summit terrace';
  terrace.userData.terrainSurface = true;
  g.group.userData.seatArieiro = (ground, drape) => {
    seatMain(mainBase, ground);
    // The guard opens upslope. Set the slab just above that approach and
    // keep the downhill edge on a continuous masonry retaining wall.
    const entryHeight = ground(viewpoint.x + radius, viewpoint.z);
    platform.position.y = entryHeight + 0.10;
    seatLookout(platform.position.y - slab, ground);
    fitArieiroTerrace(g.THREE, terrace, drape(deck.rings));
  };
}

export function lavaPools(g, { parts: [pools, perimeter] }, entry, detail) {
  const water = 1.45;
  footprint(g, pools, null, 'water', water, water);
  edgePath(g, 'basalt', pools.rings, water - 0.1, 0.64, 0.77);
  const random = mulberry32(hash32(pools.rings[0].length, 782105583));
  for (const ring of pools.rings) {
    pathSegments(ringPath(ring, water), [8.2, 5.9, 3.8, 2.7][detail], ([x, z]) => {
      const size = 0.45 + random() * 1.35;
      g.ball('basalt', x, water + random() * 1.02, z, size, size * 0.57, size * 0.78);
    });
  }
  const north = perimeter.rings[0].filter(([, z]) => z < -27);
  for (const [x, z] of north) {
    const size = 1.2 + random() * 2.6;
    g.ball('basalt', x, 1.6, z, size, Math.min(entry.heightM - 1.6, size * 0.63), size * 0.82);
  }
  const [x, z] = north.reduce((p, q) => p[1] < q[1] ? p : q);
  g.ball('basalt', x, 1.65, z, 3.9, entry.heightM - 1.65, 3.1);
}

export function lookouts(g, { model }, entry, detail) {
  const vista = model === 'vista';
  const width = vista ? 15.8 : 9.2, depth = vista ? 5.5 : 3.7;
  const z = vista ? -0.9 : -0.15;
  g.box('basalt', 0, -0.2, z, width, 0.2, depth, 0);
  g.box('basalt', 0, 0, z + depth / 2, width, 0.56, 0.49);
  const railZ = z + depth / 2;
  railing(g, [[-width * 0.46, railZ, 0.55], [width * 0.46, railZ, 0.55]], 'iron', entry.heightM - 0.59);
  if (detail) {
    for (const side of [-1, 1]) {
      g.box('basalt', side * (width / 2 - 0.18), 0, z + depth * 0.28, 0.55, 0.87, depth * 0.48);
    }
    g.box('iron', -width * 0.30, 0.16, z - 0.4, 0.08, 0.75, 0.08);
    g.box('white', -width * 0.30, 0.89, z - 0.4, 1.23, 0.37, 0.065);
  }
}

export function thermalTank(g, { parts: [tank, island] }, entry) {
  const level = 0.41;
  footprint(g, tank, null, 'ochreWater', level, level);
  edgePath(g, 'basalt', tank.rings, level + 0.26, 0.74, 0.75);
  footprint(g, island, 'basalt', 'white', level, level + 0.45);
  edgePath(g, 'white', island.rings, level + 0.9, 0.17);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      g.box('white', island.x + side * 4.65, level + 0.67 - i * 0.10,
        island.z + (5.0 + i * 0.33), 2.35, 0.22, 0.35);
    }
  }
  g.cylinder('basalt', island.x, level + 0.30, island.z, 0.70, entry.heightM - level - 0.30, 12, 0.75);
}

export function cristo(g, _layout, entry) {
  g.cylinder('basalt', 0, -0.15, 0, 2.7, 0.55, 12);
  for (let i = 0; i < 3; i++) g.box('basalt', 0, 0.40 + i * 0.31, 0, 3.5 - i * 0.53, 0.31, 3.20 - i * 0.46);
  const statue = 3.0, base = entry.heightM - statue;
  g.box('white', 0, 1.33, 0, 1.83, base - 1.33, 1.63);
  g.box('white', 0, base - 0.23, 0, 2.06, 0.23, 1.89);
  figure(g, 'white', 0, base, 0, statue, 0);
  for (const side of [-1, 1]) {
    g.beam('white', [side * 0.40, base + 2.02, 0.10], [side * 1.48, base + 2.09, 0.25], 0.28, 0.31, true);
    g.ball('white', side * 1.49, base + 2.09, 0.25, 0.13, 0.09, 0.11);
  }
}

export function lighthouse(g, { parts, model }, entry, detail) {
  const part = parts[0];
  const pargo = model === 'pargo', capelinhos = model === 'capelinhos-light';
  const { w, d, midX, midZ, far } = rectangle(part);
  const h = entry.heightM;
  const eave = h * 0.29;
  footprint(g, part, 'white', capelinhos ? 'basalt' : 'tile', -0.4, eave, capelinhos ? 0 : h * 0.10, w > d ? 1 : 0);
  const tx = pargo ? parts[1].x : midX;
  const tz = pargo ? parts[1].z : midZ;
  const shaftH = h * 0.76;
  const shaft = Math.min(w, d, capelinhos ? 6.05 : 4.85);
  g.box('white', tx, 0, tz, shaft, shaftH, shaft);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      g.box('basalt', tx + side * (shaft / 2 - 0.10), eave, tz + end * (shaft / 2 - 0.10),
        0.31, shaftH - eave, 0.31);
    }
    const x = part.x + midX + side * w * 0.28;
    portal(g, 'basalt', capelinhos ? 'basalt' : 'glass', x, 0.43, part.z + far + 0.12, 0.91, 1.62, 0.30);
  }
  g.box('basalt', tx, shaftH, tz, shaft * 1.13, h * 0.035, shaft * 1.13);
  const lensR = shaft * 0.33, gallery = h * 0.795;
  if (capelinhos) {
    g.cylinder('basalt', tx, gallery, tz, lensR, h - gallery, 10, 0.84);
    g.cylinder('white', tx, h - 0.55, tz, lensR * 1.24, 0.55, 12);
  } else {
    g.cylinder('glass', tx, gallery, tz, lensR, h * 0.11, 12);
    g.lathe('tile', tx, h * 0.905, tz, [[lensR * 1.08, 0], [lensR * 0.92, h * 0.032],
      [lensR * 0.46, h * 0.071], [0.09, h * 0.095]], 12);
    if (detail) {
      const outline = Array.from({ length: 13 }, (_, i) => {
        const angle = i * Math.PI / 6;
        return [tx + Math.cos(angle) * shaft * 0.52, tz + Math.sin(angle) * shaft * 0.52, gallery];
      });
      railing(g, outline, 'basalt', 0.76);
    }
  }
}

export function monteBrasil(g, { parts: [, rampart] }, entry, detail) {
  const w = 3.3;
  pathSegments(rampart.path, detail ? 2.8 : 4.7, (a, b, run) => {
    const grade = (a[2] + b[2]) / 2;
    const top = grade + entry.heightM - 0.7;
    boxAt(g, 'basalt', a, b, grade - 0.7, top - grade + 0.7, w);
    boxAt(g, 'white', a, b, top - 0.25, 0.25, w + 0.24);
    if (run > 1.3) g.box('basalt', a[0], top, a[1], 0.85, 0.7, w);
  });
}

export function paintedMarina(g, { parts }, entry, detail) {
  const random = mulberry32(hash32(443285831));
  for (const part of parts) {
    if (part.role === 'painted-wall') {
      pathSegments(part.path, detail ? 7.3 : 15, (a, b) => {
        boxAt(g, 'white', a, b, 0, entry.heightM, 1.20);
        const [x, z] = a, [u, v] = b;
        const length = Math.hypot(u - x, v - z);
        const nx = (v - z) / length * 0.61, nz = (x - u) / length * 0.61;
        for (const side of [-1, 1]) {
          for (let k = 0; k < (detail > 1 ? 3 : 2); k++) {
            const offset = (k + 0.40) * (detail > 1 ? 0.30 : 0.45);
            const px = x + (u - x) * offset + nx * side;
            const pz = z + (v - z) * offset - nz * side;
            g.box('murals', px, 1.32 + random() * 0.42, pz, 0.025, 0.68 + random() * 0.22,
              Math.min(length * 0.24, 1.42), Math.atan2(u - x, v - z));
          }
        }
      });
    } else if (part.role === 'pontoon') {
      pathSegments(part.path, 7.0, (a, b) => {
        boxAt(g, 'basalt', a, b, 0.21, 0.62, 2.65);
        g.cylinder('iron', a[0], 0.77, a[1], 0.12, 0.42, 8);
      });
    }
  }
}

export function windmill(g, { parts: [part] }, entry, detail) {
  const radius = Math.min(rectangle(part).w, rectangle(part).d) / 2;
  g.cylinder('basalt', 0, -0.15, 0, radius, 2.12, 24, 0.85);
  g.cylinder('red', 0, 1.97, 0, radius * 0.50, 5.26, 16, 0.87);
  g.cylinder('red', 0, 7.23, 0, radius * 0.53, entry.heightM - 7.23, 18, 0.00);
  portal(g, 'white', 'basalt', 0, 0.12, radius * 0.96, 1.06, 1.34, 0.34);
  g.box('red', 0, 5.45, radius * 0.66, 0.44, 0.43, 1.48);
  const len = 5.00, hub = 5.78, z = radius * 0.74;
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI * (i / 2 + 0.25);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    g.beam('white', [0, hub, z], [dx * len, hub + dy * len, z], 0.13);
    for (let j = 1; j <= (detail ? 6 : 3); j++) {
      const t = 0.20 + j * (detail ? 0.105 : 0.21);
      const x = len * t * dx, y = hub + len * t * dy;
      g.beam('white', [x, y, z], [x - dy * 0.76, y + dx * 0.76, z], 0.07);
    }
    g.beam('white', [dx * 1.20 - dy * 0.76, hub + dy * 1.20 + dx * 0.76, z],
      [dx * len - dy * 0.76, hub + dy * len + dx * 0.76, z], 0.07);
  }
}

export function terrainLandmark(g, { patch, model }, _entry, detail) {
  const { n, step, half, heights, offset = [0, 0] } = patch;
  const stride = detail === 0 ? 2 : 1;
  const positions = [], uvs = [];
  function point(i, j) {
    const h = heights[j * n + i];
    if (h === null) return null;
    const x = i * step - half, z = j * step - half;
    return [x + offset[0], h + 0.08, z + offset[1]];
  }
  function face(a, b, c) {
    if (!a || !b || !c) return;
    for (const p of [a, b, c]) {
      positions.push(...p);
      uvs.push(p[0] / 42, (p[2] + p[1] * 2.9) / 42);
    }
  }
  for (let j = 0; j + stride < n; j += stride) {
    for (let i = 0; i + stride < n; i += stride) {
      const a = point(i, j), b = point(i + stride, j), c = point(i + stride, j + stride), d = point(i, j + stride);
      face(a, d, b);
      face(b, d, c);
    }
  }
  const mesh = emit(g, model === 'volcano' ? 'ash' : 'basalt', positions, uvs);
  if (mesh) mesh.userData.terrainSurface = true;
}

export function sardinhaLookout(g, { parts: [, viewpoint, quay] }) {
  const y = viewpoint.y;
  const rim = Array.from({ length: 10 }, (_, i) => {
    const t = (i / 9 - 0.5) * Math.PI * 0.94;
    return [viewpoint.x + Math.cos(t) * 2.35, viewpoint.z + Math.sin(t) * 2.35, y];
  });
  railing(g, rim, 'basalt', 0.87);
  footprint(g, quay, 'basalt', 'basalt', quay.y - 0.44, quay.y + 0.24);
}

function gridSample(patch, x, z) {
  const { n, half, step, heights } = patch;
  const gx = (x + half) / step, gz = (z + half) / step;
  const i = Math.floor(gx), j = Math.floor(gz);
  if (i < 0 || j < 0 || i + 1 >= n || j + 1 >= n) return null;
  const four = [heights[j * n + i], heights[j * n + i + 1], heights[(j + 1) * n + i], heights[(j + 1) * n + i + 1]];
  if (four.includes(null)) return null;
  const t = gx - i, s = gz - j;
  return (1 - s) * ((1 - t) * four[0] + t * four[1]) + s * ((1 - t) * four[2] + t * four[3]);
}

export function vineyard(g, { patch, parts: [, area, track] }, _entry, detail) {
  const { path } = track;
  function eligible(x, z) {
    if (!insideRing(x, z, area.rings[0]) || Math.hypot(x, z) < 11 || gridSample(patch, x, z) === null) return false;
    for (let i = 1; i < path.length; i++) {
      const [ax, az] = path[i - 1], [bx, bz] = path[i];
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - ax - t * dx, z - az - t * dz) < 2.9) return false;
    }
    return true;
  }
  const bounds = { minX: -84, minY: -84, maxX: 84, maxY: 84 };
  const plan = planCurrais(bounds, Math.PI * 0.26, hash32(3, 201), (west, south, east, north) => {
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) {
      if (!eligible(west + (east - west) * i / 4, -(south + (north - south) * j / 4))) return false;
    }
    return true;
  });
  plan.sample = (x, y) => gridSample(patch, x, -y);
  const { THREE } = g;
  for (const buffers of picoMeshes(plan, detail)) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffers.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(Float32Array.from(buffers.colors, value => value / 255), 3));
    geometry.setIndex(new THREE.Uint32BufferAttribute(buffers.indices, 1));
    if (buffers.attrs) geometry.setAttribute('aPicoLeaf', new THREE.Float32BufferAttribute(buffers.attrs.aPicoLeaf.array, 1));
    g.mesh(buffers.key === PICO_WALL ? 'basalt' : 'vine', geometry);
  }
  const positions = [], uv = [];
  for (const { ring } of plan.plots) for (const i of [0, 1, 2, 0, 2, 3]) {
    const { x, y } = ring[i];
    positions.push(x, plan.sample(x, y), -y);
    uv.push(x, y);
  }
  const ground = emit(g, 'lajido', positions, uv);
  if (ground) ground.userData.terrainSurface = true;
}

export function cableRoute(g, { cable }, entry, detail) {
  const first = cable[0], last = cable.at(-1);
  const rise = last[2] - first[2], baseline = first[2] + 8.0;
  const ends = [0, cable.length - 1];
  const towerNodes = cable.map((point, i) => ({ point, i })).filter(({ point, i }) => point[4] || ends.includes(i));
  const route = towerNodes.length > 2 ? towerNodes : cable.map((point, i) => ({ point, i })).filter(({ i }) =>
    ![1, 5, 7, 15].includes(i));
  const heights = route.map(({ point, i }, index) => {
    if (i === 0) return baseline;
    if (i === cable.length - 1) return baseline + entry.heightM;
    const approach = Math.min(1, index / 2, (route.length - 1 - index) / 2);
    return baseline + (point[2] - first[2]) * entry.heightM / rise +
      approach * (point[3] || Math.min(30.0, 16 + index * 1.1));
  });
  let distanceSinceCabin = 0;
  const spacing = [171, 126, 91, 79][detail];
  for (let i = 0; i < route.length; i++) {
    const { point: [x, z, ground] } = route[i];
    const y = heights[i];
    if (i > 0 && i < route.length - 1) {
      const height = Math.max(1.0, y - ground);
      g.cylinder('iron', x, ground - 0.35, z, 0.52, height + 0.35, 8, 0.55);
      g.box('iron', x, y - 0.59, z, 6.6, 0.62, 1.45);
    }
    if (!i || i===route.length-1) {
      // Continue each strand through its survey endpoint to a support
      // on the solid roof inside the terminal, clear of the glass wall.
      for (const sign of [-1,1]) {
        const u=x+sign*2.75, v=z+(i ? -.81 : .81);
        g.beam('iron',[u,y,z],[u,y,v],.055);
      }
    }
    if (!i) continue;
    const { point: [a, b] } = route[i - 1], low = heights[i - 1];
    const span = Math.hypot(x - a, z - b);
    const count = Math.max(2, Math.ceil(span / (detail ? 20 : 48)));
    const sag = Math.min(12.0, span * 0.022);
    for (const side of [-1, 1]) {
      const offset = side * 2.75;
      let previous = [a + offset, low, b];
      for (let j = 1; j <= count; j++) {
        const t = j / count, cy = low + (y - low) * t - 4 * sag * t * (1 - t);
        const next = [a + (x - a) * t + offset, cy, b + (z - b) * t];
        g.beam('iron', previous, next, 0.043, 0.043, detail > 1);
        previous = next;
      }
      for (let s = (side === -1 ? 0.25 : 0.75) * spacing - distanceSinceCabin % spacing;
        s < span; s += spacing) {
        if (s < 9 || s > span - 9) continue;
        const t = s / span, cx = a + (x - a) * t + offset;
        // Hangers meet the rendered chord, even on the coarsest setting.
        const u = Math.floor(t * count) / count, v = u + 1 / count;
        const cy = low + (y-low)*t - 4*sag*(t*(1-t)-(t-u)*(v-t)), cz = b + (z-b)*t;
        g.beam('iron', [cx, cy, cz], [cx, cy - 1.20, cz], 0.115);
        g.box('blue', cx, cy - 2.93, cz, 1.93, 1.75, 1.80);
        g.box('glass', cx, cy - 2.29, cz, 1.99, 0.88, 1.86);
      }
    }
    distanceSinceCabin += span;
  }
}
