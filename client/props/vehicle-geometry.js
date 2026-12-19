import { Mesh } from './mesh.js';
import { CAR_BODIES } from './vehicle-fleet.js';

const PAINT = 0xffffff;
const GLASS = 0x263e50;
const WINDSCREEN = 0x365466;
const TRIM = 0x24272b;
const TYRE = 0x222326;
const RIM = 0x8c939a;
const HEAD = 0xe9eff0;
const TAIL = 0xa72330;

class VehicleMesh extends Mesh {
  surfaces = [];

  mark(start, color) {
    const surface = color === GLASS || color === WINDSCREEN ? 1 : color === HEAD ? 2 : color === TAIL ? 3 : 0;
    for (let i = start; i < this.paint.length; i++) this.surfaces.push(surface);
  }

  tri(a, b, c, color, paint) {
    const start = this.paint.length;
    super.tri(a, b, c, color, paint);
    this.mark(start, color);
  }

  smoothTriangle(a, b, c, color) {
    const start = this.paint.length;
    super.smoothTriangle(a, b, c, color);
    this.mark(start, color);
  }
}

function sideQuad(mesh, side, a, b, c, d, color, paint = 0) {
  if (side > 0) mesh.quad(a, b, c, d, color, paint);
  else mesh.quad(a, d, c, b, color, paint);
}

function wheel(mesh, side, x, z, radius, lod) {
  const sides = [10, 8, 6][lod];
  const ring = (xx, rr) => Array.from({ length: sides }, (_, i) => {
    const angle = 2 * Math.PI * i / sides - Math.PI / 2;
    return [side * xx, radius + rr * Math.sin(angle), z + rr * Math.cos(angle)];
  });
  const tread = ring(x - .18, radius), outer = ring(x, radius);
  const rim = ring(x + .005, radius * .62);
  const hub = [side * (x + .012), radius, z];
  if (lod === 2) {
    // The projected tread remains visible when the disc is nearly edge-on.
    const sideZ = z + Math.sign(z) * radius * .58;
    const points = [
      [side * (x - .18), .035, sideZ], [side * x, .035, sideZ],
      [side * x, radius * 1.65, sideZ], [side * (x - .18), radius * 1.65, sideZ],
    ];
    if (side * z < 0) points.reverse();
    mesh.quad(...points, TYRE);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    if (lod === 2) {
      if (side > 0) mesh.tri(outer[j], outer[i], hub, TYRE);
      else mesh.tri(outer[i], outer[j], hub, TYRE);
      continue;
    }
    sideQuad(mesh, side, tread[i], outer[i], outer[j], tread[j], TYRE);
    sideQuad(mesh, side, outer[i], rim[i], rim[j], outer[j], TYRE);
    if (side > 0) mesh.tri(rim[j], rim[i], hub, i % 2 && lod === 0 ? 0x69717a : RIM);
    else mesh.tri(rim[i], rim[j], hub, i % 2 && lod === 0 ? 0x69717a : RIM);
  }
}

function bodyRows(half, width, belt, tyre, axles, lod) {
  const sill = .22;
  const radius = tyre + .055;
  const steps = [6, 4, 2][lod];
  const rows = [[-half, .24, .81, .78], [-half + .15, sill, .92, .91]];
  for (const axle of axles) {
    for (let i = 0; i <= steps; i++) {
      if (i === 0 || i === steps) {
        rows.push([axle + (i === 0 ? -1 : 1) * (radius + .025), sill, 1, 1]);
      } else {
        const angle = -Math.PI / 2 + i * Math.PI / steps;
        rows.push([axle + radius * Math.sin(angle), tyre + radius * Math.cos(angle), 1, 1]);
      }
    }
  }
  rows.push([half - .14, sill, .95, .94], [half, .24, .83, .87]);
  return rows.sort((a, b) => a[0] - b[0]).map(([z, bottom, breadth, height]) => {
    const x = width * breadth, top = belt * height;
    return { z, bottom, x, top, lower: x * .985, upper: x * .97 };
  });
}

function body(mesh, rows, color, paint, lod) {
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    for (const side of [-1, 1]) {
      const low = row => [side * row.lower, row.bottom, row.z];
      const shoulder = row => [side * row.x, row.top - .095, row.z];
      sideQuad(mesh, side, low(a), shoulder(a), shoulder(b), low(b), color, paint);
      if (lod < 2 && a.bottom > .25 && b.bottom > .25) {
        const inner = row => [side * (row.lower - .215), row.bottom + .045, row.z];
        sideQuad(mesh, -side, low(a), inner(a), inner(b), low(b), TRIM);
      }
    }
  }
  // The wheel cut-outs change the lower edge only. The belt and bonnet
  // follow their own coarser sections through the constant-width middle.
  const upperRows = [...rows.slice(0, 3), ...rows.slice(-3)];
  for (let i = 1; i < upperRows.length; i++) {
    const a = upperRows[i - 1], b = upperRows[i];
    for (const side of [-1, 1]) {
      sideQuad(mesh, side, [side * a.x, a.top - .095, a.z], [side * a.upper, a.top, a.z],
        [side * b.upper, b.top, b.z], [side * b.x, b.top - .095, b.z], color, paint);
    }
    mesh.quad([-a.upper, a.top, a.z], [-b.upper, b.top, b.z],
      [b.upper, b.top, b.z], [a.upper, a.top, a.z], color, paint);
  }
  for (const [end, row] of [[-1, rows[0]], [1, rows.at(-1)]]) {
    const { z, bottom, lower, top, upper } = row;
    mesh.quad([end * lower, bottom, z], [end * upper, top, z],
      [-end * upper, top, z], [-end * lower, bottom, z], color, paint);
    mesh.tri([end * lower, bottom, z], [end * row.x, top - .095, z], [end * upper, top, z], color, paint);
    mesh.tri([-end * upper, top, z], [-end * row.x, top - .095, z], [-end * lower, bottom, z], color, paint);
  }
}

function cabin(mesh, half, width, belt, height, shape, roofColor, paint, van, lod) {
  const [front, wind, back, rear] = shape.map(station => station * half);
  const base = width * .945, roof = width * (van ? .83 : .76), y = belt - .045;
  const roofY = height - (lod === 2 ? .022 : .035);
  const basePoint = (side, z) => [side * base, y, z];
  const roofPoint = (side, z) => [side * roof, roofY, z];
  mesh.quad(basePoint(-1, front), roofPoint(-1, wind), roofPoint(1, wind), basePoint(1, front), WINDSCREEN);
  mesh.quad(basePoint(1, rear), roofPoint(1, back), roofPoint(-1, back), basePoint(-1, rear), van ? roofColor : GLASS, van ? paint : 0);
  mesh.quad(roofPoint(-1, wind), roofPoint(-1, back), roofPoint(1, back), roofPoint(1, wind), roofColor, paint);
  for (const side of [-1, 1]) {
    const point = (fraction, t, offset = 0) => [
      side * (base + (roof - base) * t + offset), y + (roofY - y) * t,
      (front + (wind - front) * t) * (1 - fraction) + (rear + (back - rear) * t) * fraction,
    ];
    sideQuad(mesh, side, point(0, 0), point(0, 1), point(1, 1), point(1, 0), roofColor, paint);
    const windows = van ? [[.06, .43]] : lod === 2 ? [[.055, .95]] : [[.055, .46], [.495, .94]];
    for (const [start, end] of windows) {
      sideQuad(mesh, side, point(start, .08, .008), point(start, .89, .008),
        point(end, .89, .008), point(end, .08, .008), GLASS);
    }
    if (lod === 0) {
      const z = front + .31;
      mesh.box(side * width * 1.015, belt - .01, z, .19, .095, .15, roofColor, paint);
      if (van) {
        mesh.box(side * width * 1.004, belt - .13, -half * .20, .018, .035, .15, TRIM);
        const seam = half * .44;
        const x = side * (base + .012);
        sideQuad(mesh, side, [x, belt + .018, seam], [x, belt + .45, seam],
          [x, belt + .45, seam + .012], [x, belt + .018, seam + .012], TRIM);
      }
    }
  }
  // A shallow crown catches the light along the roof shoulders.
  if (lod < 2) {
    const crown = (side, z) => [side * roof * .86, height, z];
    mesh.quad(crown(-1, wind + .06), crown(-1, back - .055),
      crown(1, back - .055), crown(1, wind + .06), roofColor, paint);
    mesh.quad(roofPoint(-1, wind), roofPoint(-1, back),
      crown(-1, back - .055), crown(-1, wind + .06), roofColor, paint);
    mesh.quad(crown(1, wind + .06), crown(1, back - .055),
      roofPoint(1, back), roofPoint(1, wind), roofColor, paint);
    mesh.quad(roofPoint(-1, wind), crown(-1, wind + .06),
      crown(1, wind + .06), roofPoint(1, wind), roofColor, paint);
    mesh.quad(crown(-1, back - .055), roofPoint(-1, back),
      roofPoint(1, back), crown(1, back - .055), roofColor, paint);
  }
}

function bumpers(mesh, rows, van, lod) {
  for (const [end, row] of [[-1, rows[0]], [1, rows.at(-1)]]) {
    const z = row.z + end * .006, { upper: w, top: y } = row;
    const face = (a, b, c, d, color) => {
      const points = [a, b, c, d].map(([x, h]) => [x * end, h, z]);
      mesh.quad(...points, color);
    };
    const height = y * (end < 0 ? .61 : .56);
    face([-.91 * w, height], [.91 * w, height], [.88 * w, height + .029], [-.88 * w, height + .029], TRIM);
    for (const side of [-1, 1]) {
      const inner = (.45 * w) * side * end, outer = (.96 * w) * side * end;
      const h = y - .12, drop = end === 1 && van ? .25 : .075;
      const lens = [[inner, h], [outer, h + .038], [outer * .97, h + .038 - drop], [inner, h - .062]];
      if (side * end > 0) lens.reverse();
      face(...lens, end < 0 ? HEAD : TAIL);
    }
    if (lod === 0) {
      const trimY = height - .052;
      if (end < 0) face([-.29 * w, trimY - .073], [.29 * w, trimY - .073],
        [.4 * w, trimY], [-.4 * w, trimY], TRIM);
      else face([-.20, trimY - .07], [.20, trimY - .07], [.19, trimY], [-.19, trimY], 0xc3c5c6);
    }
  }
}

export function createVehicleGeometry(THREE, model, lod = 0) {
  const taxi = model === 'taxiGreen' || model === 'taxiBeige';
  const van = model === 'van';
  const { length, width, belt, roof, cabin: shape, tyre } = CAR_BODIES[taxi ? 'saloon' : model];
  const half = length / 2, w = width / 2;
  const axles = [-half * .61, half * (van ? .64 : .61)];
  const paint = Number(!taxi);
  const color = paint ? PAINT : model === 'taxiGreen' ? 0x232627 : 0xd9c8a9;
  const upper = model === 'taxiGreen' ? 0x63ac97 : color;
  const rows = bodyRows(half, w, belt, tyre, axles, lod);
  const mesh = new VehicleMesh();
  body(mesh, rows, color, paint, lod);
  cabin(mesh, half, w, belt, roof, shape, upper, paint, van, lod);
  for (const side of [-1, 1]) for (const axle of axles) wheel(mesh, side, w * .91, axle, tyre, lod);
  bumpers(mesh, rows, van, lod);
  if (taxi) mesh.box(0, roof, -.13, .40, .12, .18, HEAD);
  const geometry = mesh.toGeometry(THREE, 'aPaint');
  geometry.setAttribute('aVehicleSurface', new THREE.Float32BufferAttribute(mesh.surfaces, 1));
  return geometry;
}
