import { mulberry32 } from '../../shared/hash.js';

const SIDES = 6;

function subtract(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// Intersect the actual crown facets so the small fruit can protrude through
// foliage even where the low-poly outline departs from its nominal ellipsoid.
function outerHit(triangles, direction) {
  let distance = 0;
  for (const { a, ab, ac } of triangles) {
    const p = cross(direction, ac), det = dot(ab, p);
    if (Math.abs(det) < 1e-8) continue;
    const u = -dot(a, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(a, ab);
    const v = -dot(direction, q) / det;
    if (v >= 0 && u + v <= 1) distance = Math.max(distance, -dot(ac, q) / det);
  }
  return distance;
}

function surfaceSampler(mesh, origin) {
  const triangles = [];
  for (let i = 0; i < mesh.paint.length; i += 3) {
    if (mesh.paint[i] <= 0) continue;
    const j = i * 3;
    const a = mesh.positions.slice(j, j + 3);
    triangles.push({ a: subtract(a, origin), ab: subtract(mesh.positions.slice(j + 3, j + 6), a),
      ac: subtract(mesh.positions.slice(j + 6, j + 9), a) });
  }
  return (angle, elevation, offset) => {
    const direction = [Math.cos(angle) * Math.cos(elevation), Math.sin(elevation),
      Math.sin(angle) * Math.cos(elevation)];
    const surface = outerHit(triangles, direction);
    return surface > 0 ? direction.map((value, i) => origin[i] + value * (surface + offset)) : null;
  };
}

export function addCitrusFruit(mesh, color, lemon, loaded) {
  const sample = surfaceSampler(mesh, [0, 2.64, 0]);
  const random = mulberry32(color);
  for (let cluster = 0; cluster < 8; cluster++) {
    const azimuth = (cluster + random() * .52) * Math.PI / 4;
    const tilt = -.67 + random() * .88;
    const count = loaded ? 3 : 1;
    for (let fruit = 0; fruit < count; fruit++) {
      const angle = azimuth + (fruit - 1) * .087;
      const elevation = tilt + (fruit === 1 ? .085 : -.015) + random() * .05;
      const point = sample(angle, elevation, .003 - random() * .024);
      if (!point) continue;
      const [x, y, z] = point;
      const size = .80 + random() * .20;
      const radius = (lemon ? .036 : .047) * size;
      const halfHeight = (lemon ? .047 : .044) * size;
      const shoulder = radius * .90, belt = halfHeight * (lemon ? .42 : .48);
      const profile = loaded ? [[y - halfHeight, 0], [y - belt, shoulder], [y + belt, shoulder], [y + halfHeight, 0]]
        : [[y - halfHeight, 0], [y, radius], [y + halfHeight, 0]];
      mesh.solid(x, z, profile, SIDES, [color], random() * Math.PI);
    }
  }
}

export function addFigLeaves(mesh) {
  const sample = surfaceSampler(mesh, [-.23, 2.36, 0]);
  const random = mulberry32(0x464947);
  const lobes = [[0, 0], [.05, .02], [.13, 0], [.085, .072], [.186, .096],
    [.146, .136], [.21, .22], [.078, .174], [.047, .25], [-.016, .164], [-.046, .085]];
  for (let i = 0; i < 12; i++) {
    const angle = (i + random() * .7) * Math.PI / 6;
    const point = sample(angle, -.94 + random() * .50, -.041);
    if (!point) continue;
    const [x, y, z] = point;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const polygon = lobes.map(([side, outward]) =>
      [x + dx * outward - dz * (side - outward * .35), y - outward * .52, z + dz * outward + dx * (side - outward * .35)]);
    const centre = [x + dx * .093 - dz * .016, y - .024, z + dz * .093 + dx * .016];
    const start = mesh.paint.length;
    for (let j = 0; j < polygon.length; j++) {
      const a = polygon[j], b = polygon[(j + 1) % polygon.length];
      mesh.tri(centre, a, b, j < 5 ? 0x5c773d : 0x6d8b48);
      mesh.tri(centre, b, a, 0x597346);
    }
    mesh.markSeason(start, [-.23, 2.36, 0]);
  }
}
