import { patchLandmarkFloodlight } from '../materials.js';
import { archBow, centroDam, damFacePoint, damPoint, damShoreWidth, damStations } from './dam-sites.js';
import { CentroBuilder, footprint } from './geometry.js';

const wall = 'arch', concrete = 'concrete', asphalt = 'asphalt', steel = 'steel';

function materialsFor(ctx, dam) {
  const { THREE } = ctx;
  const palette = {
    [wall]: { color: dam.bankSpillways ? 0x9b9791 : 0x98948c, vertexColors: true, roughness: .91 },
    [concrete]: { color: 0xb7b2a7, roughness: .87 },
    [asphalt]: { color: 0x343636, roughness: .94 },
    [steel]: { color: 0x555f60, roughness: .70, metalness: .12 },
  };
  return Object.fromEntries(Object.entries(palette).map(([role, options]) => {
    const material = new THREE.MeshStandardMaterial({ name: 'landmarks-centro.dam.' + role, ...options });
    patchLandmarkFloodlight(material, ctx.uniforms?.uNight ?? { value: 0 });
    ctx.services?.sky?.patchMaterial?.(material);
    return [role, material];
  }));
}

function archFace(builder, dam, stations, side, vertical) {
  const positions = [], colors = [], indices = [];
  const outward = side * dam.downstream;
  const rows = vertical + 1;
  for (const [i, station] of stations.entries()) {
    for (let j = 0; j < rows; j++) {
      const t = j / vertical;
      positions.push(...damFacePoint(dam, station, t, side));
      const streaks = .052 * Math.sin(station * .103) + .023 * Math.sin(station * .379 + t);
      const shade = .91 - .21 * (1 - t) ** 1.8 + streaks * (.5 + .5 * (1 - t));
      colors.push(shade, shade, shade * (.985 + .015 * t));
      if (i === 0 || j === 0) continue;
      const d = i * rows + j, b = d - 1, c = d - rows, a = c - 1;
      if (outward > 0) indices.push(a, b, d, a, d, c);
      else indices.push(a, d, b, a, c, d);
    }
  }
  const { THREE } = builder;
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  builder.mesh(wall, mesh).name = side > 0 ? 'Downstream concrete face' : 'Upstream concrete face';
}

function strip(builder, material, profiles, flip = false) {
  for (let i = 1; i < profiles.length; i++) {
    const [a, b] = profiles[i - 1], [c, d] = profiles[i];
    if (flip) builder.quad(material, a, c, d, b);
    else builder.quad(material, a, b, d, c);
  }
}

function crest(builder, dam, stations, tier) {
  const { halfWidth, downstream, length, crest } = dam;
  const profile = (left, lh, right, rh) => stations.map(s =>
    [damPoint(dam, s, left, lh), damPoint(dam, s, right, rh)]);
  const flip = downstream < 0;
  strip(builder, asphalt, profile(-halfWidth + .27, crest, halfWidth - .27, crest), flip);
  if (dam.piers || dam.bankSpillways) {
    // Close the apron between the upstream lip and the road parapet.
    strip(builder, concrete, stations.map(s => [
      damPoint(dam, s, -damShoreWidth(dam, s) - archBow(dam, s), crest - .025),
      damPoint(dam, s, -halfWidth + .02, crest - .025),
    ]), flip);
  }
  for (const side of [-1, 1]) {
    const a = side * (halfWidth - .28), b = side * halfWidth;
    strip(builder, concrete, profile(Math.min(a, b), crest + 1.02, Math.max(a, b), crest + 1.02), flip);
    strip(builder, concrete, profile(a, crest, a, crest + 1.02), (side > 0) !== flip);
    strip(builder, concrete, profile(b, crest, b, crest + 1.02), (side < 0) !== flip);
  }
  for (const start of [0, length]) {
    const a = damFacePoint(dam, start, 0, -1), b = damFacePoint(dam, start, 1, -1);
    const c = damFacePoint(dam, start, 1, 1), d = damFacePoint(dam, start, 0, 1);
    if ((start === 0) !== flip) builder.quad(concrete, a, d, c, b);
    else builder.quad(concrete, a, b, c, d);
  }
  if (tier === 2) return;
  for (let s = 5; s <= length - 5; s += tier === 0 ? 11 : 22) {
    const ends = [s - 1.65, s + 1.65].map(station =>
      [damPoint(dam, station, -.065, crest + .012), damPoint(dam, station, .065, crest + .012)]);
    strip(builder, concrete, ends, flip);
  }
}

function buttresses(builder, dam) {
  for (const pier of dam.piers ?? []) {
    const station = pier * dam.length;
    const point = (s, offset, y) => damPoint(dam, station + s, offset, y);
    const cap = dam.crest - .45, heel = dam.halfWidth, toe = 54, base = dam.bed - 1.5;
    const left = [point(-10, -5, base), point(-10, toe, base),
      point(-5.65, heel + 1, cap), point(-5.65, -5, cap)];
    const right = [point(10, -5, base), point(10, toe, base),
      point(5.65, heel + 1, cap), point(5.65, -5, cap)];
    builder.facets([...left, ...right], [
      [concrete, 0, 1, 2, 3], [concrete, 4, 5, 6, 7],
      [concrete, 1, 2, 6, 5], [concrete, 2, 3, 7, 6], [concrete, 0, 3, 7, 4],
    ]);
  }
}

function spillway(builder, dam, path, i, tier) {
  const [a, b] = path;
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  const tx = dx / length, tz = dz / length;
  let start = a, end = path.at(-1), y = dam.sill;
  const width = dam.piers ? 9.5 : dam.bankSpillways ? 10 : 14;
  if (dam.piers) {
    const station = dam.piers[i] * dam.length;
    const [x, , z] = damPoint(dam, station, dam.halfWidth + 2, y);
    start = [x, z];
  }
  if (dam.bankSpillways) {
    // The mapped paths are buried. Only the intake and outlet are visible.
    builder.box(concrete, a[0], y - 2, a[1], width + 2.4, 23, 8, -Math.atan2(tz, tx));
    builder.box(steel, a[0], y + 9, a[1], width + 2.7, .45, 8.3, -Math.atan2(tz, tx));
    const previous = path.at(-2);
    const run = Math.hypot(end[0] - previous[0], end[1] - previous[1]);
    start = end.map((value, axis) => value + (previous[axis] - value) * 9 / run);
    y = dam.bed + 10;
  }
  const angle = -Math.atan2(end[1] - start[1], end[0] - start[0]);
  const n = [Math.sin(angle), Math.cos(angle)];
  const point = (f, side, elevation) => [start[0] + (end[0] - start[0]) * f + n[0] * side,
    elevation, start[1] + (end[1] - start[1]) * f + n[1] * side];
  const lip = dam.bankSpillways ? dam.bed + 4 : dam.bed + 8;
  const knots = tier === 0 ? [[0, y], [.3, .65 * y + .35 * lip], [.78, lip - 1.6], [1, lip]]
    : [[0, y], [.78, lip - 1.6], [1, lip]];
  const half = width / 2;
  strip(builder, concrete, knots.map(([f, h]) => [point(f, -half, h), point(f, half, h)]));
  for (const side of [-1, 1]) {
    strip(builder, concrete, knots.map(([f, h]) => [point(f, side * half, h - 1), point(f, side * half, h + 1.9)]), side < 0);
  }
  builder.box(steel, start[0], y - .2, start[1], 1.2, dam.bankSpillways ? 6 : 8, width, angle);
}

function powerhouse(builder, dam, tier) {
  const rings = dam.powerhouse;
  const y = dam.plantBase, roof = y + dam.plantHeight;
  footprint(builder, { rings, y }, concrete, dam.plantHeight, steel);
  if (tier === 2) return;
  // Place the dark openings on the exposed outer wall rather than the roof.
  const outer = rings[0];
  let a = outer.at(-1), b = outer[0], span = 0;
  for (let i = 0; i < outer.length; i++) {
    const p = outer[i], q = outer[(i + 1) % outer.length];
    const distance = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (distance > span) [a, b, span] = [p, q, distance];
  }
  const tx = (b[0] - a[0]) / span, tz = (b[1] - a[1]) / span;
  const bays = tier === 0 ? 8 : 4;
  for (let i = 0; i < bays; i++) {
    const run = (i + 1) * span / (bays + 1);
    builder.box(steel, a[0] + tx * run - .12 * tz, roof - 5,
      a[1] + tz * run + .12 * tx, span / bays * .53, 2.2, .28, -Math.atan2(tz, tx));
  }
}

export function getDamParts(id) {
  const dam = centroDam(id);
  if (!dam) return undefined;
  const [road, outline] = dam.refs;
  const spill = dam.refs.slice(-2);
  const [x, y, z] = damPoint(dam, dam.length * .32, 0, dam.crest);
  return [
    { ref: road, role: 'dam-crest', x, y, z, w: dam.length, d: dam.roadWidth,
      path: dam.path.filter(([s]) => s >= 0 && s <= dam.length)
      .map(([, x, z]) => [x, dam.crest, z]) },
    { ref: outline, role: 'dam-outline', outline: dam.outline },
    { ref: 'b/' + dam.plant, role: 'powerhouse', rings: dam.powerhouse, y: dam.plantBase },
    ...dam.spill.map((path, i) => ({ ref: spill[i], role: 'spillway',
      path: path.map(([x, z]) => [x, dam.sill, z]) })),
  ];
}

export function createCentroDam(record, ctx, quality, selected) {
  const dam = centroDam(record.id);
  if (!dam) return undefined;
  const { THREE } = ctx;
  const materials = materialsFor(ctx, dam);
  const offset = Number.isFinite(ctx.groundZ) ? -ctx.groundZ : 0;
  const make = tier => {
    const builder = new CentroBuilder(THREE, materials, dam.name, quality);
    const stations = damStations(dam, [6, 17, 38][tier] * [1.32, 1.15, 1, .84][quality]);
    const vertical = [9, 5, 3][tier];
    archFace(builder, dam, stations, 1, vertical);
    archFace(builder, dam, stations, -1, vertical);
    crest(builder, dam, stations, tier);
    buttresses(builder, dam);
    dam.spill.forEach((path, i) => spillway(builder, dam, path, i, tier));
    powerhouse(builder, dam, tier);
    const layer = builder.finish();
    layer.position.y = offset;
    return layer;
  };
  const fixedTier = Number.isInteger(selected) && selected >= 0 && selected <= 2;
  const root = fixedTier ? new THREE.Group() : new THREE.LOD();
  root.name = dam.name;
  root.userData.landmark = record.id;
  if (fixedTier) root.add(make(selected));
  else {
    const qualityScale = [.75, .9, 1, 1.14][quality];
    for (const [tier, distance] of [0, 255, 660].entries()) {
      const level = make(tier);
      level.visible = tier === 0;
      root.addLevel(level, distance * qualityScale, tier ? .10 : 0);
    }
  }
  return root;
}
