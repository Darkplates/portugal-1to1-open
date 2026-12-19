import { addCrowns } from './crowns.js';
import { addCitrusFruit, addFigLeaves } from './crown-detail.js';
import { Mesh } from './mesh.js';
import { addPalm, palmFrondsEnabled } from './palm-fronds.js';

const BARK = 0x695a44;
const PLANE_BARK = 0x7d7a68;
const PALE = 0xb9ae8e;
const DARK = 0x524535;
const GREEN = [0x526d3e, 0x63814b, 0x728a55, 0x8c9b5b];
const PINE = [0x435f3e, 0x517145, 0x4a6642, 0x62804b];
const BLUE_GUM = [0x4f7062, 0x688577, 0x557665, 0x749286];
const OAK = [0x52653b, 0x647849, 0x566e40, 0x798753];
const OLIVE = [0x6a795c, 0x8a9b79, 0x7d916e, 0xa0ae8e];
const CORK_CROWN = [[0, 5.65, 0, 2.8, 3.7, 2.5], [2.15, 5.5, -0.06, 2.09, 2.65],
  [-2.33, 5.33, 0.04, 2.03, 2.6], [0, 5.34, -1.6, 2.04, 2.93]];

function barkTube(mesh, profile, sides, bark, barkType) {
  const rings = profile.map(([x, y, z, radius], ring) => {
    const [ax, ay, az, ar] = profile[Math.max(0, ring - 1)];
    const [bx, by, bz, br] = profile[Math.min(profile.length - 1, ring + 1)];
    return Array.from({ length: sides }, (_, i) => {
      const a = i * Math.PI * 2 / sides;
      const u = Math.cos(a), v = Math.sin(a);
      const slope = (ar - br - u * (bx - ax) - v * (bz - az)) / Math.max(.02, by - ay);
      const length = Math.hypot(u, slope, v);
      return { position: [x + radius * u, y, z + radius * v], normal: [u / length, slope / length, v / length] };
    });
  });
  for (let ring = 1; ring < rings.length; ring++) for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides, lower = rings[ring - 1], upper = rings[ring];
    mesh.smoothTriangle(lower[i], upper[i], upper[j], bark, -barkType);
    mesh.smoothTriangle(lower[i], upper[j], lower[j], bark, -barkType);
  }
}

function broad(mesh, far, { trunk, radius, bark = BARK, colors, parts, stripped, lean = 0, farParts, rounded,
  crooked = false, seasonal = false, streetTree = true, nearParts, woodland = false, barkStyle, detail = 0 }) {
  const clustered = !far && Boolean(nearParts);
  if (!far && (streetTree || clustered || woodland)) mesh.indexSmoothVertices = true;
  const sides = far ? 4 : detail ? 8 + detail * 2 : woodland ? 10 : 7;
  const barkType = (!far && barkStyle) || (bark === PLANE_BARK ? 2 : 1);
  const start = [0, 0, 0];
  const fork = [lean, trunk * 0.72, 0.05];
  if (stripped) {
    const stripTop = [lean * 0.36, trunk * 0.4, 0.025];
    mesh.beam(start, stripTop, radius * 1.16, radius, sides, 0x9b5039, false, 1);
    mesh.beam(stripTop, fork, radius, radius * 0.72, sides, bark, false, barkType);
  } else if (crooked && !far) {
    const knee = [.21, trunk * .36, .12];
    mesh.beam(start, knee, radius * 1.19, radius, 5, bark, false, barkType);
    mesh.beam(knee, fork, radius * 1.04, radius * .72, 5, bark, false, barkType);
  } else if (detail && !far) {
    const knee = [lean * .38 - radius * .15, trunk * .30, -.11];
    barkTube(mesh, [[...start, radius * 1.24], [...knee, radius * .93], [...fork, radius * .72]],
      sides, bark, barkType);
    for (let i = 0; i < 2 + detail; i++) {
      const a = i * 2.4 + lean;
      const dx = Math.cos(a) * radius, dz = Math.sin(a) * radius;
      mesh.beam([dx * 1.52, -.075, dz * 1.52], [dx * .67, trunk * .115, dz * .67],
        radius * .24, radius * .18, 4, bark, false, barkType);
    }
  } else {
    mesh.beam(start, fork, radius * 1.14, radius * 0.72, sides, bark, false, barkType);
  }
  const sourceLobes = far ? farParts ?? parts.slice(0, 2) : nearParts ?? parts;
  const lobes = detail && !far ? sourceLobes.map((part, i) => {
    const [x, y, z, width, height, depth = width] = part;
    const side = i % 2 ? 1 : -1;
    return [x * 1.06, y + side * (.12 + detail * .055), z * 1.055,
      width * (.94 + .038 * (i % 3)), height * (.96 + .019 * (i % 3)), depth * .95];
  }) : sourceLobes;
  function branch(target, [x, y, z, , h], i) {
    if (detail && !far) {
      const elbow = [fork[0] * .53 + x * .47, fork[1] * .48 + y * .52 - h * .17, fork[2] * .53 + z * .47];
      barkTube(target, [[...fork, radius * .61], [...elbow, radius * .4], [x, y - h * .18, z, radius * .15]],
        5 + detail, bark, barkType);
      const side = i % 2 ? -1 : 1;
      target.beam(elbow, [x - z * side * .25, y - h * .33, z + x * side * .25],
        radius * .25, radius * .055, 4, bark, false, barkType);
      return;
    }
    target.beam(fork, [x, y - h * 0.18, z], radius * 0.66, radius * 0.18,
      far || crooked && i > 0 ? 3 : 4, bark, false, barkType);
  }
  for (const [i, part] of lobes.entries()) {
    const start = mesh.paint.length;
    // Keep the main branch tips aligned with the existing winter twigs.
    branch(mesh, clustered ? parts[i] ?? part : part, i);
    if (clustered && !parts[i]) mesh.setCrownBase(start, undefined, fork);
  }
  const crownStart = mesh.paint.length;
  const leafLobes = !far && (streetTree || woodland) ? [] : undefined;
  const crownStarts = addCrowns(mesh, lobes, colors, far, false, rounded, seasonal, streetTree, clustered, leafLobes);
  if (leafLobes) mesh.leafLobes = leafLobes;
  const baseCrown = clustered ? new Mesh() : undefined;
  if (baseCrown) {
    addCrowns(baseCrown, parts, colors, false, false, rounded, seasonal, streetTree);
    mesh.setCrownBase(crownStart, baseCrown, parts[0].slice(0, 3));
    // Keep the existing dormant branches and anchors in the common lobes.
    baseCrown.seasonParts.forEach((anchor, i) => { mesh.seasonParts[crownStart + i] = anchor; });
  }
  if (crownStarts) {
    for (const [i, [x, y, z, width, height, depth = width]] of (clustered ? parts : lobes).entries()) {
      const branch = [x, y - height * 0.18, z];
      const twigs = new Mesh();
      const sign = i % 2 ? -1 : 1;
      const elbow = [x + width * 0.17 * sign, y + height * 0.09, z + depth * 0.12];
      twigs.beam(branch, elbow, radius * 0.18, radius * 0.105, 3, bark);
      twigs.beam(elbow, [x + width * 0.21 * sign, y + height * 0.43, z - depth * 0.045],
        radius * 0.125, 0, 3, bark);
      twigs.beam(branch, [x - width * 0.62 * sign, y + height * 0.22, z - depth * 0.21],
        radius * 0.15, 0, 3, bark);
      if (!far) twigs.beam(elbow, [x + width * 0.29 * sign, y + height * 0.22, z + depth * 0.49],
        radius * 0.115, 0, 3, bark);
      mesh.embedWinterBranches(crownStarts[i], twigs, barkType);
    }
  }
  return baseCrown;
}

function needles(mesh, far, { height, trunk, radius, tiers, colors = PINE, woodland = false }) {
  if (far || !woodland) {
    mesh.cylinder(0, 0, 0, trunk, radius, radius * 0.47, far ? 4 : 7, DARK);
  } else {
    mesh.indexSmoothVertices = true;
    mesh.beam([0, 0, 0], [0, trunk, 0], radius, radius * 0.47, 10, 0x795b49, true, 3);
    mesh.leafLobes = [];
  }
  const lobes = tiers.map(([bottom, width, top]) =>
    [0, (bottom + top) * height / 2, 0, width * 0.86, (top - bottom) * height / 1.05]);
  addCrowns(mesh, lobes, colors, far, true, false, false, false, false, mesh.leafLobes);
}

function retractBranches(mesh, start, root) {
  mesh.crownLeafData ??= [];
  for (let i = start; i < mesh.paint.length; i++) {
    mesh.crownLeafData[i] = [...root.map((value, axis) => value - mesh.positions[3 * i + axis]), 3];
  }
}

function finishWoodlandCrown(mesh, clusters, colors, bark, barkType, stem, radius) {
  mesh.leafClusters = clusters.map(([x, y, z, rx, ry, rz], index) => {
    const tip = [x, y - ry * 0.18, z];
    const root = [stem[0], Math.min(stem[1], y - ry - 0.25), stem[2]];
    const elbow = [0.46 * x + 0.54 * root[0], (root[1] + tip[1]) / 2 - 0.14, 0.46 * z + 0.54 * root[2]];
    const start = mesh.paint.length;
    mesh.beam(root, elbow, radius, radius * 0.65, 5, bark, false, barkType);
    mesh.beam(elbow, tip, radius * 0.65, radius * 0.11, 5, bark, false, barkType);
    retractBranches(mesh, start, root);
    return { lobe: [x, y, z, rx, ry, rz], color: colors[index % colors.length] };
  });
}

const MARITIME_TIPS = [
  [-1.22, 8.32, 0.85, 0.66, 0.51, 0.59], [1.71, 8.85, -0.22, 0.71, 0.48, 0.60],
  [0.74, 9.35, 1.47, 0.73, 0.47, 0.57], [-1.71, 10.02, -0.32, 0.74, 0.48, 0.63],
  [0.38, 10.52, -1.26, 0.68, 0.58, 0.64], [1.46, 11.02, 0.30, 0.71, 0.58, 0.62],
  [-0.69, 11.17, 0.92, 0.76, 0.48, 0.69], [-0.57, 11.80, -0.82, 0.70, 0.55, 0.61],
  [0.44, 12.22, 0.22, 0.73, 0.63, 0.68],
];
const EUCALYPTUS_TIPS = [
  [1.46, 9.30, 0.28, 0.38, 0.94, 0.39], [-1.30, 10.1, -0.08, 0.40, 0.96, 0.35],
  [-0.39, 10.81, 0.67, 0.44, 0.97, 0.43], [1.58, 11.54, -0.68, 0.39, 1.05, 0.41],
  [0.37, 12.28, 0.62, 0.47, 1.25, 0.47], [-0.68, 12.42, -0.45, 0.42, 0.92, 0.40],
  [0.72, 13.47, -0.16, 0.44, 1.24, 0.43],
];

function palm(mesh, far, detail = 0) {
  if (detail && !far && palmFrondsEnabled()) {
    addPalm(mesh, detail);
    return;
  }
  mesh.solid(0, 0, [[0, 0], [0, 0.41], [0.8, 0.32], [4.1, 0.24], [5.45, 0.42],
    [5.64, 0]], far ? 5 : 9, [0x887150, 0x735f46, 0x97805e]);
  const count = far ? 7 : 12;
  for (let i = 0; i < count; i++) {
    const t = i * Math.PI * 2 / count;
    const dx = Math.cos(t);
    const dz = Math.sin(t);
    const length = i % 2 ? 2.85 : 2.15;
    const tip = [length * dx, i % 2 ? 4.65 : 5.85, length * dz];
    const base = [0.12 * dx, 5.48, 0.12 * dz];
    const ridge = [length * 0.52 * dx, i % 2 ? 6.13 : 6.62, length * 0.52 * dz];
    if (detail && !far) {
      // Real open spaces between folded leaflets along each arching rachis.
      const at = (u, spread = 0, drop = 0) => {
        const w = 1 - u;
        const bend = 2 * u * w;
        return [base[0] * w * w + ridge[0] * bend + tip[0] * u * u - dz * spread,
          base[1] * w * w + (ridge[1] + .36) * bend + tip[1] * u * u - drop,
          base[2] * w * w + ridge[2] * bend + tip[2] * u * u + dx * spread];
      };
      const leaflets = detail === 2 ? 8 : 6;
      mesh.quad(base, at(.48, -.031), tip, at(.48, .031), 0x879a50);
      for (let j = 0; j < leaflets; j++) for (const side of [-1, 1]) {
        const u = .09 + j * .78 / leaflets;
        const w = (.22 + .26 * Math.sin(u * Math.PI)) * (1 - .39 * u) * side;
        const point = at(u + .13, w, .22 - .08 * u);
        const joint = at(u + .075, w * .41, .042);
        const start = at(u), end = at(u + .088);
        const left = side > 0 ? end : start, right = side > 0 ? start : end;
        if (detail === 2) {
          mesh.tri(left, point, joint, 0x758749);
          mesh.tri(joint, point, right, 0x526c3a);
        } else mesh.tri(left, point, right, j % 3 ? 0x758749 : 0x526c3a);
      }
      continue;
    }
    const width = 0.42;
    const left = [ridge[0] - dz * width, ridge[1] - 0.16, ridge[2] + dx * width];
    const right = [ridge[0] + dz * width, ridge[1] - 0.16, ridge[2] - dx * width];
    mesh.quad(base, left, tip, right, 0x526c3a);
    mesh.tri(base, ridge, left, 0x7d9151);
    mesh.tri(left, ridge, tip, 0x758749);
    mesh.tri(tip, ridge, right, 0x668047);
    mesh.tri(right, ridge, base, 0x668047);
  }
}

// A closed 12-triangle crown proxy has a silhouette from level and aerial views.
// The same geometry is reused across species and levels, with no alpha overdraw.
export function montadoCanopy(mesh, trunk = false) {
  if (trunk) mesh.beam([0, 0, 0], [0, 3.8, 0], 0.46, 0.28, 3, BARK);
  mesh.solid(0, 0, [[2.3, 0], [4.6, 4.5, 3.8], [7, 0]], 6, [0x374829, 0x4f6339], 0.3);
}

function corkOak(mesh, far, stripped, streetTree = true) {
  broad(mesh, far, { trunk: 3.5, radius: 0.51, stripped, colors: OAK, lean: -0.33, parts: CORK_CROWN, streetTree,
    woodland: true, bark: streetTree ? BARK : 0x665b50 });
}

function holmOak(mesh, far, streetTree = true) {
  broad(mesh, far, { trunk: 2.65, radius: 0.41, colors: [0x3e5637, 0x546746, 0x43583b, 0x6a7950], streetTree,
    woodland: true,
    parts: [[0, 4.65, 0, 3, 3.9], [1.45, 4.34, 1.04, 1.85, 2.55],
      [-1.62, 4.54, -0.4, 1.84, 2.95]],
    nearParts: streetTree ? [[-0.27, 5.29, 0.28, 1.81, 3.11, 1.88], [1.94, 4.02, 1.15, 1.48, 2.36],
      [-2.04, 4.22, -0.41, 1.46, 2.57], [0.40, 4.38, -1.83, 1.49, 2.78]] : undefined,
  });
}

function citrus(mesh, far, fruit, colors, loaded, lemon = false) {
  const base = broad(mesh, far, { trunk: 1.42, radius: 0.17, colors, streetTree: false,
    parts: [[0, 2.76, 0, 1.45, 2.45], [0.94, 2.25, 0.42, 0.75, 1.44]],
    nearParts: lemon ? undefined : [[-0.17, 3.07, 0.12, 0.93, 1.85], [0.97, 2.34, 0.53, 0.71, 1.48],
      [-0.87, 2.36, 0.36, 0.69, 1.49], [0.39, 2.50, -0.77, 0.78, 1.58]] });
  if (!far) {
    const start = mesh.paint.length;
    addCitrusFruit(mesh, fruit, lemon, loaded);
    if (base) {
      const baseStart = base.paint.length;
      addCitrusFruit(base, fruit, lemon, loaded);
      mesh.setCrownBase(start, base, [0, 2.64, 0], baseStart);
    }
  }
}

const ORANGE_CROWN = [0x395b32, 0x4a713c, 0x446536, 0x5f8244];

function fig(mesh, far) {
  broad(mesh, far, {
    trunk: 1.6, radius: .23, bark: 0x8b8777, lean: .26, seasonal: true, streetTree: false,
    colors: [0x496a32, 0x587b35, 0x698b44, 0x7e9852],
    parts: [[-.3, 2.54, 0, 1.53, 1.45, 1.46], [1.01, 2.34, .42, 1.10, 1.48, 1.14],
      [-1.00, 2.17, -.28, 1.13, 1.40, 1.19]],
    farParts: [[-.90, 2.38, -.17, 1.34, 1.43, 1.31], [.94, 2.40, .35, 1.29, 1.43, 1.16]],
  });
  if (!far) addFigLeaves(mesh);
}

function ramada(mesh, far) {
  const stone = 0x8e8780, wood = 0x6a5641;
  for (const x of [-1.68, 1.68]) for (const z of [-.88, .88]) mesh.box(x, -.12, z, .18, 2.19, .18, stone);
  for (const z of [-.88, .88]) mesh.box(0, 1.98, z, 3.55, .08, .08, wood);
  if (!far) for (const x of [-1.68, -.56, .56, 1.68]) mesh.box(x, 2.05, 0, .06, .06, 1.95, wood);
  addCrowns(mesh, [[-.97, 2.24, -.08, .85, .92, .94], [.83, 2.26, .04, 1.02, .91, .98],
    [-.18, 2.29, -.46, .74, .77, .61]], [0x385c2e, 0x59793c, 0x63833c, 0x779050], far, false, false, true);
}

export const TREES = {
  broadleaf: (m, f) => broad(m, f, {
    trunk: 3.2, radius: 0.25, colors: GREEN, seasonal: true,
    parts: [[0, 5.4, 0, 2.6, 4], [1.35, 4.5, 0.5, 1.6, 2.8], [-1.4, 4.6, -0.5, 1.65, 2.9]],
    nearParts: [[-0.20, 6.03, 0.20, 1.59, 2.96], [1.69, 4.47, 0.64, 1.31, 2.76],
      [-1.75, 4.44, -0.35, 1.35, 2.48], [0.40, 4.66, -1.40, 1.49, 2.57]],
  }),
  conifer: (m, f) => needles(m, f, {
    height: 9, trunk: 3.8, radius: 0.24, tiers: [[0.20, 2.2, 0.79], [0.48, 1.55, 1]], woodland: true,
  }),
  'stone-pine': (m, f) => broad(m, f, {
    trunk: 6.5, radius: 0.36, bark: 0x7f6048, colors: PINE, lean: 0.31, woodland: true, barkStyle: 3,
    parts: [[0, 8.3, 0, 4.05, 2.8, 3.7], [2.4, 8.35, 0.3, 2.37, 2.1],
      [-2.4, 8.1, 0.4, 2.2, 2.3], [0, 8.3, -2.05, 2.2, 2.2]],
  }),
  'maritime-pine': (m, f) => {
    needles(m, f, { height: 13, trunk: 8.2, radius: 0.36, woodland: true,
      tiers: [[0.36, 2.45, 0.76], [0.56, 2.24, 0.90], [0.69, 1.45, 1]] });
    if (!f) {
      const start = m.paint.length;
      m.beam([0, 8.19, 0], [0.44, 12.2, 0.22], 0.17, 0.03, 8, 0x795b49, false, 3);
      retractBranches(m, start, [0, 8.2, 0]);
      finishWoodlandCrown(m, MARITIME_TIPS, PINE, 0x795b49, 3, [0.12, 8.5, 0.06], 0.108);
    }
  },
  eucalyptus: (m, f) => {
    broad(m, f, {
      trunk: 9, radius: 0.34, bark: 0xd1c9a9, colors: OLIVE, lean: 0.47, woodland: true, barkStyle: 4,
      parts: [[0.4, 11.8, 0, 1.95, 6.1, 1.54], [1.4, 9.9, 0.05, 1.2, 3.75],
        [-1.05, 10.6, 0.22, 1.06, 3.7]],
    });
    if (!f) finishWoodlandCrown(m, EUCALYPTUS_TIPS, BLUE_GUM, 0xd1c9a9, 4, [0.47, 6.48, 0.05], 0.061);
  },
  'cork-oak': (m, f) => corkOak(m, f, true),
  'holm-oak': holmOak,
  olive: (m, f) => broad(m, f, {
    trunk: 2.45, radius: 0.4, bark: 0x77756b, colors: OLIVE, lean: -0.6, crooked: true,
    parts: [[0.2, 3.72, 0.25, 1.4, 2.1], [-1.22, 3.25, -0.45, 1.47, 1.85],
      [1.24, 3.4, -0.1, 1.29, 1.64], [-0.04, 3.51, 0.82, 1.3, 1.85]],
  }),
  palm,
  plane: (m, f, detail) => broad(m, f, {
    detail,
    trunk: 5.2, radius: 0.46, bark: PLANE_BARK, colors: GREEN, rounded: true, seasonal: true,
    parts: [[0, 8.8, 0, 3.45, 7], [2.28, 8, 1, 2.27, 4.65],
      [-2.54, 7.63, -0.8, 2.34, 4.35], [0.32, 7.15, -2.4, 2.24, 3.7]],
    nearParts: [[-0.45, 9.40, 0.44, 2.44, 5.58, 2.50], [2.62, 7.87, 0.99, 2.05, 4.46],
      [-2.87, 7.57, -0.74, 2.05, 4.02], [0.20, 7.25, -2.56, 1.96, 4.31]],
  }),
  celtis: (m, f) => broad(m, f, {
    trunk: 3.8, radius: .32, bark: 0x7d7462, rounded: true, seasonal: true,
    colors: [0x476039, 0x526d3e, 0x627d48, 0x71894e],
    parts: [[.15, 7.12, .06, 2.45, 4.30], [2, 6.43, .69, 1.72, 3.65],
      [-1.77, 6, -.67, 1.64, 3.05], [.43, 6, -1.87, 1.53, 2.82]],
  }),
  linden: (m, f) => broad(m, f, {
    trunk: 3.25, radius: .29, bark: 0x746858, rounded: true, seasonal: true,
    colors: [0x455e2d, 0x536e31, 0x63833a, 0x729149],
    parts: [[.11, 6.81, .02, 2.28, 5.34], [1.32, 5.78, .65, 1.64, 3.35],
      [-1.16, 5.51, -.62, 1.61, 3.40], [.16, 5.54, -1.38, 1.63, 3.43]],
  }),
  jacaranda: (m, f, detail) => broad(m, f, {
    detail,
    trunk: 3.55, radius: 0.31, colors: GREEN, bark: 0x65523d, lean: 0.35, rounded: true, seasonal: true,
    parts: [[0.3, 6.18, 0, 2.8, 3.1], [2.63, 5.67, 1.05, 1.73, 2.43],
      [-2.58, 5.53, -0.58, 1.69, 2.46], [0.18, 5.53, -2.14, 1.65, 2.1]],
    farParts: [[-0.98, 6, -0.47, 3.27, 3.45, 2.82], [2.01, 5.63, 0.6, 2.31, 2.63]],
    nearParts: [[0.10, 6.35, 0.36, 1.94, 2.91, 1.85], [2.81, 5.71, 0.88, 1.60, 2.26],
      [-2.78, 5.64, -0.52, 1.60, 2.32], [0.25, 5.64, -2.23, 1.72, 2.35]],
  }),
  orange: (m, f) => citrus(m, f, 0xe89335, ORANGE_CROWN, false),
  'orange-laden': (m, f) => citrus(m, f, 0xe89335, ORANGE_CROWN, true),
  lemon: (m, f) => citrus(m, f, 0xe5c940, [0x425e32, 0x4c7139, 0x56783c, 0x6a873e], true, true),
  fig,
  ramada,
  cypress: (m, f) => needles(m, f, {
    height: 10.2, trunk: 3.8, radius: 0.2,
    tiers: [[0.12, 1.03, 1]], colors: [0x3a543a, 0x37583e, 0x476547],
  }),
  chestnut: (m, f) => broad(m, f, {
    trunk: 4.5, radius: 0.47, seasonal: true, colors: [0x5b7143, 0x78914d, 0x697f40, 0x879a50],
    parts: [[0, 7.3, 0, 3.11, 5.2], [1.96, 7.17, 0.8, 2.03, 3.92],
      [-2.1, 6.01, 0.03, 2.05, 3.33]],
    nearParts: [[-0.21, 7.90, 0.25, 2.03, 4.15, 1.95], [2.24, 7.04, 0.82, 1.78, 3.38],
      [-2.26, 6.03, 0.15, 1.84, 3.36], [0.51, 6.60, -1.87, 1.70, 3.51]],
  }),
  oak: (m, f, woodland = false, detail = 0) => broad(m, f, {
    detail,
    trunk: 4.9, radius: 0.51, colors: OAK, seasonal: true, woodland,
    parts: [[0, 7.77, 0, 3.42, 4.53], [2.1, 7.04, 1.2, 2.45, 4.2],
      [-2.41, 7.15, -0.6, 2.5, 3.79]],
    nearParts: detail ? [[-.24, 8.06, .12, 2.57, 4.38], [2.26, 7.08, 1.21, 2.05, 3.77],
      [-2.54, 7.11, -.57, 2.09, 3.35], [.41, 7.21, -1.92, 1.58, 3.08]] : undefined,
  }),
  poplar: (m, f) => broad(m, f, {
    trunk: 6.1, radius: 0.29, bark: PALE, seasonal: true, colors: [0x5a7445, 0x758b56, 0x6e8550, 0x8a9b60],
    parts: [[0, 9.15, 0, 1.41, 8.45], [0.48, 7.62, 0.15, 0.88, 4.72]],
  }),
  laurel: (m, f) => broad(m, f, {
    trunk: 3.5, radius: 0.25, colors: [0x3a6547, 0x507b56, 0x477556, 0x68845b],
    parts: [[0, 5.48, 0, 2.42, 4.26], [1.16, 5, 0.6, 1.38, 2.6], [-1.18, 5.34, 0, 1.6, 2.8]],
    nearParts: [[-0.18, 6.01, 0.23, 1.54, 3.40], [1.53, 4.74, 0.69, 1.24, 2.47],
      [-1.57, 4.93, 0.19, 1.39, 2.52], [0.35, 4.97, -1.40, 1.37, 2.72]],
  }),
};

export function unstrippedCorkOak(mesh) {
  corkOak(mesh, false, false, false);
}

export const MONTADO_TREES = [unstrippedCorkOak,
  mesh => corkOak(mesh, false, true, false), mesh => holmOak(mesh, false, false)];
