import { triangulatePolygon } from '../../buildings/polygon.js';
import { archCurve } from '../geometry.js';
import { distance, Masonry } from './w240-masonry.js';

export function rectangle(x, y, w, h) {
  return [[x, y], [x+w, y], [x+w, y+h], [x, y+h]];
}

export function arched(x, y, half, spring, rise, n) {
  return [[x-half, y], [x+half, y], ...archCurve(2*half, rise, false, n)
    .reverse().map(([u, h]) => [x+u, y+spring+h])];
}

function fill(mesh, material, outer, holes, point, reverse = false) {
  const shape = triangulatePolygon(outer.flat(), holes.map(h => h.flat()));
  if (!shape) throw Error('Invalid southern landmark panel');
  improveLongSlivers(shape.points, shape.indices);
  const vertices = shape.points.map(([x, y]) => point(x, y));
  for (let i=0; i<shape.indices.length; i+=3) {
    const [a, b, c] = shape.indices.slice(i, i+3);
    const triangle = [vertices[a], vertices[reverse ? c : b], vertices[reverse ? b : c]];
    if (mesh.splitLongSlivers) splitLongSliver(mesh, material, triangle);
    else mesh.triangle(material, ...triangle);
  }
}

function splitLongSliver(mesh, material, triangle) {
  const length = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const spans = triangle.map((p, i) => length(p, triangle[(i + 1) % 3]));
  const longest = Math.max(...spans);
  if (longest <= 80) return mesh.triangle(material, ...triangle);
  const s = spans.reduce((sum, span) => sum + span, 0) / 2;
  const altitude = 2 * Math.sqrt(Math.max(0, s * spans.reduce((product, span) => product * (s - span), 1))) / longest;
  if (altitude >= .02) return mesh.triangle(material, ...triangle);
  const short = spans.indexOf(Math.min(...spans));
  const a = triangle[short], b = triangle[(short + 1) % 3], c = triangle[(short + 2) % 3];
  const ac = a.map((v, i) => (v + c[i]) / 2), bc = b.map((v, i) => (v + c[i]) / 2);
  mesh.triangle(material, a, b, bc);
  mesh.triangle(material, a, bc, ac);
  mesh.triangle(material, ac, bc, c);
}

// An ear clipped beside a long straight opening can have an almost zero
// altitude. Flip the internal diagonal if the quadrilateral stays convex
// and the two new triangles both have better shape.
function improveLongSlivers(points, indices) {
  const area = (a, b, c) => (points[b][0] - points[a][0]) * (points[c][1] - points[a][1]) -
    (points[b][1] - points[a][1]) * (points[c][0] - points[a][0]);
  const length = (a, b) => distance(points[a], points[b]);
  const altitude = (a, b, c) => Math.abs(area(a, b, c)) /
    Math.max(length(a, b), length(b, c), length(c, a));
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = indices.slice(i, i + 3);
    if (altitude(...triangle) >= .02) continue;
    for (let edge = 0; edge < 3; edge++) {
      const a = triangle[edge], b = triangle[(edge + 1) % 3], c = triangle[(edge + 2) % 3];
      if (length(a, b) <= 80) continue;
      const sign = Math.sign(area(a, b, c));
      for (let j = 0; j < indices.length; j += 3) {
        if (j === i) continue;
        const neighbour = indices.slice(j, j + 3);
        const other = neighbour.indexOf(b);
        if (other < 0 || neighbour[(other + 1) % 3] !== a) continue;
        const d = neighbour[(other + 2) % 3];
        if (sign * area(c, a, d) <= 0 || sign * area(d, b, c) <= 0) break;
        if (Math.min(altitude(c, a, d), altitude(d, b, c)) <=
            Math.min(altitude(a, b, c), altitude(b, a, d))) break;
        indices.splice(i, 3, c, a, d);
        indices.splice(j, 3, d, b, c);
        break;
      }
      if (indices[i] !== triangle[0] || indices[i + 1] !== triangle[1]) break;
    }
  }
}

// The frame follows the actual edge. Positive depth always cuts into the
// original solid. All layers share their boundary with the previous layer.
export class Face {
  constructor(mesh, a, b, low, high, depth = 0) {
    const w = distance(a, b), dx = (b[0]-a[0])/w, dz = (b[1]-a[1])/w;
    this.point = (u, y, d = depth) => [a[0]+u*dx+d*dz, y, a[1]+u*dz-d*dx];
    this.mesh = mesh;
    this.w = w;
    this.depth = depth;
    this.low = low;
    this.high = high;
    this.holes = [];
  }

  finish(material, outline = rectangle(0, this.low, this.w, this.high-this.low)) {
    fill(this.mesh, material, outline, this.holes, this.point);
  }

  strip(material, outer, d0, inner, d1) {
    const a = outer.map(([u, y]) => this.point(u, y, d0));
    const b = inner.map(([u, y]) => this.point(u, y, d1));
    for (let i=0; i<a.length; i++) {
      const j = (i+1)%a.length;
      this.mesh.quad(material, a[i], a[j], b[j], b[i]);
    }
  }

  // Each [profile, depth, material] closes the previous bevel or reveal.
  opening(layers, back) {
    this.holes.push(layers[0][0]);
    for (let i=1; i<layers.length; i++) {
      const [path, depth, material] = layers[i];
      this.strip(material, layers[i-1][0], layers[i-1][1], path, depth);
    }
    const [path, d] = layers.at(-1);
    fill(this.mesh, back, path, [], (u, y) => this.point(u, y, d));
  }

  relief(material, path, seat, front) {
    this.strip(material, path, seat, path, front);
    fill(this.mesh, material, path, [], (u, y) => this.point(u, y, front));
  }

  bar(material, x, y, w, h, seat, front) {
    this.relief(material, rectangle(x, y, w, h), seat, front);
  }
}

// Preserve both caps and all courtyard voids. The surveyed outer ring is
// clockwise in X/Z, the courtyard counter-clockwise.
export function shellFaces(g, part, low, high, wall, decorate) {
  const mesh = new Masonry(g);
  mesh.splitLongSlivers = part.splitLongSlivers;
  const [outside, ...holes] = part.rings.map(ring => ring.map(([x, z]) => [x, z]));
  if (!part.coveredCaps) {
    fill(mesh, wall, outside, holes, (x, z) => [x, low, z]);
    fill(mesh, wall, outside, holes, (x, z) => [x, high, z], true);
  }
  for (const [k, ring] of [outside, ...holes].entries()) {
    ring.forEach((a, i) => {
      const f = new Face(mesh, a, ring[(i+1)%ring.length], low, high);
      decorate(f, i, k);
      f.finish(wall);
    });
  }
  mesh.finish();
}
