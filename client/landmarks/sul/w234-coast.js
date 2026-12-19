import { mulberry32 } from '../../../shared/hash.js';
import { signedArea, triangulatePolygon } from '../../buildings/polygon.js';
import { seaArch } from './coastal-rock.js';
import { coastalAppearance } from './coastal-finish.js';
import { position } from './wave4-geometry.js';

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const TAU = Math.PI * 2;
const pointAt = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

function rockMesh(g, name, points, indices, pigments) {
  const { THREE } = g;
  const uv = [], colors = [], positions = [];
  for (const [i, [x, y, z]] of points.entries()) {
    positions.push(x, y, z);
    coastalAppearance(x, y, z, uv, colors);
    if (pigments) for (let channel = 0; channel < 3; channel++) colors[i * 3 + channel] *= pigments[i][channel];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  g.mesh('coastalStone', geometry).name = name;
}

// Stream a surveyed promontory with the caller's zonal UVs and bed colours.
export function coastalPromontory(g, { positions, indices, uvs, colors, boreIndexStart, boreIndexEnd }) {
  const { THREE } = g;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Give the bore its own vertex flags without bleeding darkness into
  // the cliff at the shared lip. Copy the full mesh's original normals.
  const firstLiningVertex = positions.length / 3;
  const lining = new Map();
  const renderIndices = indices.slice();
  for (let i = boreIndexStart; i < boreIndexEnd; i++) {
    const vertex = indices[i];
    if (!lining.has(vertex)) lining.set(vertex, firstLiningVertex + lining.size);
    renderIndices[i] = lining.get(vertex);
  }
  const vertexCount = firstLiningVertex + lining.size;
  for (const [name, { array, itemSize }] of Object.entries(geometry.attributes)) {
    const expanded = new Float32Array(vertexCount * itemSize);
    expanded.set(array);
    for (const [source, target] of lining) {
      expanded.set(array.subarray(source * itemSize, (source + 1) * itemSize), target * itemSize);
    }
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(expanded, itemSize));
  }
  geometry.setAttribute('aRochaLining',
    new THREE.Float32BufferAttribute(new Float32Array(vertexCount).fill(1, firstLiningVertex), 1));
  geometry.setIndex(renderIndices);
  g.mesh('rochaCliff', geometry).name = 'Surveyed promontory';
}

function skirt(part, tier) {
  const ring = part.rings[0];
  const area = ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length];
    return sum + p[0] * q[1] - p[1] * q[0];
  }, 0);
  const ordered = area > 0 ? ring.toReversed() : ring;
  return ordered.flatMap((p, i) => {
    const q = ordered[(i + 1) % ring.length];
    const count = tier === 0 ? Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 2.4)) : 1;
    return Array.from({ length: count }, (_, j) => pointAt(p, q, j / count));
  });
}

// Keep the surveyed footing and shrink the upper profiles into an asymmetric
// crest. The low shelf and the middle beds drift independently around the skirt.
function rockStack(g, part, height, tier) {
  const loop = skirt(part, tier);
  const [x0, z0] = part.center;
  const seed = mulberry32(part.osm[1])() * TAU;
  const ground = Math.max(0, part.center[2]);
  const top = Math.max(ground + 2, height);
  const lean = [Math.cos(seed), Math.sin(seed)].map(v => v * Math.min(part.width, part.depth) * .15);
  const beds = [
    [0, 1], [.12, .91], [.22, .82], [.34, .94], [.48, .89], [.62, .80],
    [.75, .68], [.86, .51], [.94, .33], [.979, .17],
  ].filter((_, i) => [true, i % 2 === 0 || i === 9, i === 0 || i === 2 || i === 5 || i === 8][tier]);
  const rings = beds.map(([t, scale]) => loop.map(([x, z, y]) => {
    const angle = Math.atan2(z - z0, x - x0);
    const base = clamp(y - 1.35, -1.7, ground - .25);
    const erosion = (1 - t) * t * (Math.cos(angle * 4 + seed + t) * .25 +
      Math.sin(angle * 7 - seed) * .13);
    const taper = scale * (1 + erosion);
    const relief = (top - base) * t * (1 - t) * (.13 + Math.cos(angle * 3 + seed) * .12);
    return [x0 + (x - x0) * taper + lean[0] * t, mix(base, top, t) - relief,
      z0 + (z - z0) * taper + lean[1] * t];
  }));
  const indices = [], vertices = rings.flat();
  const bottom = rings[0], peak = vertices.length;
  vertices.push([x0 + lean[0], top, z0 + lean[1]]);
  const cap = triangulatePolygon(bottom.map(([x, , z]) => [x, z]));
  if (cap) {
    const vertexIds = new Map(bottom.map(([x, , z], index) => [x + '/' + z, index]));
    for (const index of cap.indices) {
      const [x, z] = cap.points[index];
      indices.push(vertexIds.get(x + '/' + z));
    }
  }
  for (let i = 0; i < loop.length; i++) {
    const j = (i + 1) % loop.length;
    for (let layer = 1; layer < rings.length; layer++) {
      const a = (layer - 1) * loop.length, b = layer * loop.length;
      indices.push(a + i, a + j, b + j, a + i, b + j, b + i);
    }
    indices.push(peak - loop.length + i, peak - loop.length + j, peak);
  }
  rockMesh(g, 'Surveyed stack ' + part.osm[1], vertices, indices);
}

function rockArch(g, part, height, tier) {
  const [x, z, y] = part.center;
  const base = Math.max(-1.6, y - 2.3);
  const opening = part.width * .28;
  const spring = Math.max(.8, y + 2.4);
  const detail = g.detail;
  g.detail = tier === 0 ? Math.max(2, detail) : tier === 1 ? 1 : 0;
  seaArch(g, 'Surveyed arch ' + part.osm[1], { x, z, y, yaw: -part.yaw * Math.PI / 180 }, {
    base, width: part.width * .90, depth: part.depth * .92, height, opening, spring,
    rise: Math.min(opening * .48, (height - spring) * .49),
    phase: mulberry32(part.osm[1])() * TAU, scrubCount: tier === 0 ? 2 : 0, smooth: true, irregularity: .34,
  });
  g.detail = detail;
}

// The narrow second course is the wave-cut notch. The upper courses retain
// most of the footing's width and break into separate blocks along joints.
const COURSES = [
  [0, 1, [.62, .48, .34]], [.09, .83, [.76, .64, .50]],
  [.19, .65, [.84, .63, .42]], [.28, .96, [1.16, .91, .64]],
  [.42, .90, [1.13, .70, .39]], [.56, .93, [1.20, .92, .63]],
  [.70, .79, [1.16, 1.05, .86]], [.85, .86, [1.02, .87, .65]],
  [1, .72, [1.23, 1.40, 1.81]],
];
const LOD_COURSES = [COURSES, [0, 2, 3, 5, 7, 8].map(i => COURSES[i]), [0, 2, 4, 8].map(i => COURSES[i])];

function facets(g, name, faces, pigment) {
  const points = [], indices = [], pigments = [];
  for (const face of faces) {
    const start = points.length;
    points.push(...face);
    pigments.push(...face.map(pigment));
    indices.push(start, start + 1, start + 2);
    if (face.length === 4) indices.push(start, start + 2, start + 3);
  }
  rockMesh(g, name, points, indices, pigments);
}

function capFaces(ring, reverse) {
  const plan = ring.map(([x, , z]) => [x, z]);
  const cap = triangulatePolygon(plan);
  if (!cap) throw new Error('Invalid surveyed coastal rock profile');
  const byPosition = new Map(plan.map((point, i) => [point.join('/'), ring[i]]));
  const faces = [];
  for (let i = 0; i < cap.indices.length; i += 3) {
    const face = cap.indices.slice(i, i + 3).map(index => byPosition.get(cap.points[index].join('/')));
    faces.push(reverse ? face.reverse() : face);
  }
  return faces;
}

function jointedFooting(ring, depth, tier, random) {
  const ordered = signedArea(ring) > 0 ? ring.toReversed() : ring;
  return ordered.flatMap((a, i) => {
    const b = ordered[(i + 1) % ordered.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const steps = tier === 0 ? Math.max(1, Math.ceil(length / 2.4)) : 1;
    const joint = (.50 + random() * .28) * Math.min(1.7, depth * .14, length * .24);
    const middle = Math.floor(steps / 2);
    return Array.from({ length: steps }, (_, j) => {
      // On long faces put two shoulders close to the recessed seam.
      const t = steps >= 4 && Math.abs(j - middle) === 1 ? (middle + (j - middle) * .32) / steps : j / steps;
      return { point: pointAt(a, b, t), recess: j === middle && j > 0 ? joint : 0,
        relief: random(), variation: random() };
    });
  });
}

function calcarenitePillar(g, part, height, tier) {
  const random = mulberry32(part.osm[1]);
  const phase = random() * TAU;
  const [cx, cz, ground] = part.center;
  const lean = Math.min(1.05, part.depth * .075);
  const skirt = jointedFooting(part.rings[0], part.depth, tier, random);
  const courses = LOD_COURSES[tier];
  const high = Math.max(...skirt.map(point => point.relief));
  const rings = courses.map(([t, scale], level) => skirt.map(({ point: [x, z, y], recess, relief, variation }) => {
    const dx = x - cx, dz = z - cz;
    const footing = Math.max(-1.35, y - 1.12);
    const inset = Math.min(.25, recess / Math.max(1, Math.hypot(dx, dz)));
    const block = scale - Math.min(1, t * 5) * (inset + .11 * variation);
    const crest = Math.min(2.15, (height - ground) * .18) * (high - relief);
    const bedTilt = .42 * clamp((dx * Math.cos(phase) + dz * Math.sin(phase)) / (part.width / 2), -1, 1);
    return [
      cx + dx * block + Math.cos(phase) * t * lean,
      mix(footing, height - crest, t) + bedTilt * Math.sin(Math.PI * t),
      cz + dz * block + Math.sin(phase) * t * lean,
      level,
    ];
  }));
  const faces = [...capFaces(rings[0], false), ...capFaces(rings.at(-1), true)];
  for (let row = 1; row < rings.length; row++) {
    const lower = rings[row - 1], upper = rings[row];
    for (let i = 0; i < skirt.length; i++) {
      const j = (i + 1) % skirt.length;
      faces.push([lower[i], lower[j], upper[j], upper[i]]);
    }
  }
  facets(g, 'Surveyed stack ' + part.osm[1], faces, ([, , , level]) => courses[level][2]);
}

// Stations along the surveyed long axis. The low edge lifts across the
// aperture while the two faces remain close to the same vertical plane.
// Each station gives its relative x, aperture lift, crest drop, thickness and offset.
const FIN = [
  [-.50, 0, 5.2, 3.1, -.28], [-.46, 0, 2.6, 4.0, -.49],
  [-.35, 0, 1.6, 5.4, .11], [-.26, 0, 2.5, 3.5, -.43],
  [-.22, 0, 1.0, 4.6, .08], [-.102, 0, 1.15, 4.9, .34],
  [-.078, 3.5, .65, 4.5, .43], [-.047, 4.55, .28, 4.3, .46],
  [.003, 5.05, .47, 3.8, .38], [.060, 4.50, .78, 4.1, .26],
  [.083, 3.30, .58, 4.7, .33], [.098, 0, 1.18, 5.2, .19],
  [.22, 0, 0, 5.0, -.12], [.30, 0, 1.75, 4.1, -.36],
  [.39, 0, .8, 4.7, -.16], [.46, 0, 3.2, 3.3, -.61], [.50, 0, 5.9, 2.8, -.33],
];
const LOD_STATIONS = [FIN,
  [0, 2, 4, 5, 6, 8, 10, 11, 12, 14, 16].map(i => FIN[i]),
  [0, 2, 5, 6, 8, 10, 11, 12, 16].map(i => FIN[i])];

function calcareniteFin(g, part, height, tier) {
  const [x, z, ground] = part.center;
  const frame = { x, z, yaw: -part.yaw * Math.PI / 180 };
  const courses = LOD_COURSES[tier];
  const last = courses.length - 1;
  const sections = LOD_STATIONS[tier].map(([u, opening, drop, thickness, shift]) => {
    const foot = ground - 1.52 - u * .90;
    const top = height - drop;
    return courses.map(([t, scale], level) => {
      const v = mix(foot + opening, top, t);
      const half = thickness * .5 * (level === last ? .82 : .75 + scale * .25);
      const bend = .34 * Math.sin(u * 13 + t * 4) * Math.sin(Math.PI * t);
      const endCut = (.68 - u * .45) * t;
      const s = part.width * u - Math.sign(u) * endCut;
      return [-1, 1].map(side => position(frame, s, shift + bend + side * half, v));
    });
  });
  const faces = [];
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    for (let row = 1; row <= last; row++) {
      faces.push([a[row - 1][1], b[row - 1][1], b[row][1], a[row][1]]);
      faces.push([b[row - 1][0], a[row - 1][0], a[row][0], b[row][0]]);
    }
    faces.push([a[0][0], b[0][0], b[0][1], a[0][1]]);
    faces.push([a[last][1], b[last][1], b[last][0], a[last][0]]);
  }
  for (let row = 1; row <= last; row++) {
    const left = sections[0], right = sections.at(-1);
    faces.push([left[row - 1][0], left[row - 1][1], left[row][1], left[row][0]]);
    faces.push([right[row - 1][1], right[row - 1][0], right[row][0], right[row][1]]);
  }
  facets(g, 'Surveyed arch ' + part.osm[1], faces, ([px, y]) => {
    const t = clamp((y - ground + .5 + (px - x) * .045) / (height - ground - .25), 0, 1);
    const i = COURSES.findIndex(([level]) => level >= t);
    if (i === 0) return COURSES[0][2];
    const [a, , lower] = COURSES[i - 1], [b, , upper] = COURSES[i];
    return pointAt(lower, upper, (t - a) / (b - a));
  });
}

export function coastalRocks(g, { parts, rocks, rockProfile }, tier) {
  const [stack, arch] = rockProfile === 'faceted' ? [calcarenitePillar, calcareniteFin] : [rockStack, rockArch];
  for (const [role, [height, shape]] of Object.entries(rocks)) {
    const build = shape === 'arch' ? arch : stack;
    build(g, parts[role], height, tier);
  }
}

const BEDS = [
  [0, [.95, .68, .47]], [.12, [1.01, .80, .64]], [.26, [.88, .43, .23]],
  [.44, [1.04, .63, .34]], [.58, [1.15, 1.35, 1.89]],
  [.71, [1.18, 1.51, 2.08]], [.84, [1.03, .61, .28]], [1, [.83, .51, .27]],
];

function rib(crest, toe, seed, tier, points, indices, pigments) {
  const run = Math.hypot(toe[0] - crest[0], toe[1] - crest[1]);
  const rise = crest[2] - toe[2];
  if (run < 2 || rise < 5) return;
  const random = mulberry32(seed);
  const [dx, dz] = [(toe[0] - crest[0]) / run, (toe[1] - crest[1]) / run];
  const half = clamp(rise * (.42 + random() * .28), 5, 23);
  const bulge = Math.min(7.5, rise * (.22 + random() * .17));
  const phase = random() * TAU;
  const steps = [12, 8, 4][tier];
  const rows = tier < 2 ? BEDS : BEDS.filter((_, i) => i !== 1 && i !== 3 && i !== 4);
  const offset = points.length, stride = steps + 1;
  for (const [v, tone] of rows) {
    const width = half * (1 - v * .48), taper = Math.sin(Math.PI * v) ** .75;
    for (let i = 0; i <= steps; i++) {
      const u = 2 * i / steps - 1, shoulder = 1 - u * u;
      const fall = v ** (.76 + .06 * Math.sin(u * 3 + phase));
      const flutes = .62 + .25 * Math.cos(u * 12 + v * 3 + phase) + .13 * Math.sin(u * 23 + phase);
      const seaward = (bulge * flutes * shoulder - (1 - shoulder) * 5.2) * taper;
      const y = mix(toe[2], crest[2], v) + taper * shoulder * Math.sin(u * 6 + phase) * .95;
      const shift = u * width + taper * Math.sin(v * 7 + phase) * 1.02;
      points.push([mix(toe[0], crest[0], fall) + dx * seaward - dz * shift, y,
        mix(toe[1], crest[1], fall) + dz * seaward + dx * shift]);
      const tint = (.90 + .10 * Math.cos(u * 5 + phase)) * (.93 + .07 * Math.cos(u * 14 + v + phase));
      pigments.push(tone.map(value => value * tint));
    }
  }
  for (let row = 1; row < rows.length; row++) {
    for (let i = 0; i < steps; i++) {
      const a = offset + (row - 1) * stride + i, b = a + stride;
      indices.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
}

export function falesiaRibs(g, { gullies }, tier) {
  const points = [], indices = [], pigments = [];
  for (const [crest, toe] of gullies) {
    const seed = Math.round(crest[0] * 100) ^ Math.round(crest[1] * 793);
    rib(crest, toe, seed, tier, points, indices, pigments);
  }
  rockMesh(g, 'Eroded red, ochre and pale sediment ribs', points, indices, pigments);
}
