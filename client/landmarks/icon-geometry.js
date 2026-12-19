import { archCurve } from './geometry.js';

const TAU = Math.PI * 2;

export function ring(x, z, radius, sides, angle = 0) {
  return Array.from({ length: sides }, (_, i) => {
    const a = angle + TAU * i / sides;
    return [x + radius * Math.sin(a), z + radius * Math.cos(a)];
  });
}

export function planVolume(g, material, outline, bottom, top, holes = []) {
  const { THREE } = g;
  const vertices = points => points.map(([x, z]) => new THREE.Vector2(x, z));
  const shape = new THREE.Shape(vertices(outline));
  shape.closePath();
  for (const points of holes) {
    const path = new THREE.Path(vertices(points));
    path.closePath();
    shape.holes.push(path);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false });
  const mesh = g.mesh(material, geometry);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.y = top;
}

// Coordinates on a facade use +X along the wall and +Z outwards.
export function facade(g, x, z, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  function point(u, y, depth = 0) {
    return [x + c * u + s * depth, y, z - s * u + c * depth];
  }
  return {
    point,
    box(material, u, y, depth, width, height, thickness) {
      g.box(material, ...point(u, y, depth), width, height, thickness, yaw);
    },
    beam(material, from, to, width, depth = width, round = false) {
      g.beam(material, point(...from), point(...to), width, depth, round);
    },
    profile(material, u, y, depth, outline, thickness) {
      const key = 'icon-profile:' + thickness + ':' + JSON.stringify(outline);
      if (!g.primitives.has(key)) g.primitives.set(key, g.extrude(outline, thickness));
      g.instance(material, key, point(u, y, depth - thickness / 2), [1, 1, 1], yaw);
    },
  };
}

export function along(g, a, b) {
  const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return {
    ...facade(g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0])),
    width,
  };
}

export function outerWalls(g, outline) {
  const area = outline.reduce((sum, [x, z], i) => {
    const [nx, nz] = outline[(i + 1) % outline.length];
    return sum + x * nz - z * nx;
  }, 0);
  const points = area > 0 ? outline.slice().reverse() : outline;
  return points.map((a, i) => along(g, a, points[(i + 1) % points.length]));
}

export function parapet(wall, stone, height, spacing, merlon = 0.8, depth = 0.45) {
  const count = Math.max(1, Math.round(wall.width / spacing));
  const step = wall.width / count;
  wall.box(stone, 0, height, 0, wall.width + depth * 0.75, 0.63, depth);
  for (let i = 0; i < count; i++) {
    const x = step * (i + 0.5) - wall.width / 2;
    wall.box(stone, x, height + 0.60, 0, step * 0.47, merlon, depth);
  }
}

function archOutline(width, spring, rise, pointed, segments) {
  return [[-width / 2, 0], ...archCurve(width, rise, pointed, segments)
    .map(([x, y]) => [x, y + spring]), [width / 2, 0]];
}

export function dressedArch(wall, stone, infill, {
  x = 0, y, depth = 0, width, spring, rise, trim = 0.2, pointed = false, segments = 8,
}) {
  const inner = archOutline(width, spring, rise, pointed, segments);
  const outer = archOutline(width + 2 * trim, spring, rise + trim, pointed, segments);
  if (infill) wall.profile(infill, x, y, depth - trim * 0.35, inner, 0.09);
  if (stone) wall.profile(stone, x, y, depth, [...outer, ...inner.reverse()], trim);
}

// A load-bearing arch with open space below the head. Piers are separate.
export function openArch(wall, material, { x = 0, y, depth = 0, width, rise, bay, top, thickness,
  pointed = false, segments = 8 }) {
  const curve = archCurve(width, rise, pointed, segments);
  wall.profile(material, x, y, depth, [[-bay / 2, 0], ...curve,
    [bay / 2, 0], [bay / 2, top], [-bay / 2, top]], thickness);
}

export function gabledRoof(wall, material, y, width, depth, rise) {
  wall.profile(material, 0, y, 0, [[-width / 2, 0], [0, rise], [width / 2, 0]], depth);
}

export function cross(g, material, x, y, z, height, width = height * 0.09, yaw = 0) {
  const face = facade(g, x, z, yaw);
  face.box(material, 0, y, 0, width, height, width);
  face.box(material, 0, y + height * 0.61, 0, height * 0.53, width, width);
}

export function clock(wall, stone, dial, hand, { y, radius, depth = 0, detail }) {
  const disk = ring(0, 0, radius, detail === 0 ? 32 : 16);
  wall.profile(stone, 0, y, depth, disk, radius * 0.24);
  wall.profile(dial, 0, y, depth + radius * 0.14,
    disk.map(([x, v]) => [x * 0.83, v * 0.83]), radius * 0.10);
  if (detail === 2) return;
  const raised = depth + radius * 0.21;
  const count = detail === 0 ? 12 : 4;
  for (const [x, v] of ring(0, 0, radius * 0.7, count)) {
    wall.beam(hand, [x, y + v, raised], [x * 0.82, y + 0.82 * v, raised], radius * 0.045);
  }
  wall.beam(hand, [0, y, raised], [-0.46 * radius, y + radius * 0.29, raised], radius * 0.064);
  wall.beam(hand, [0, y, raised], [0.46 * radius, y + radius * 0.49, raised], radius * 0.045);
}
