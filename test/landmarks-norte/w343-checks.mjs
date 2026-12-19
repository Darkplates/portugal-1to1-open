import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { bounds3 } from '../landmarks/elevations.mjs';

const epsilon = .0001;
function contains({ rings }, [x,,z]) {
  if (pointInPolygon(rings, x, z)) return true;
  return rings.some(ring => ring.some(([a,b], i) => {
    const [c,d] = ring[(i+1) % ring.length];
    const u = c-a, v = d-b;
    const t = Math.max(0, Math.min(1, ((x-a)*u+(z-b)*v)/(u*u+v*v)));
    return Math.hypot(x-a-u*t, z-b-v*t) < epsilon;
  }));
}
const difference = (a,b) => a.map((v,i) => v-b[i]);
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const mix = (a,b,t) => a.map((v,i) => v+(b[i]-v)*t);

// For concave outlines, endpoints alone can straddle a notch. Split each
// projected triangle edge wherever it crosses an outline, then test each
// interval. Split on courtyard edges as well as exterior walls.
function within(part, face) {
  if (!face.every(p => contains(part, p))) return false;
  for (const [j, a] of face.entries()) {
    const b = face[(j + 1) % 3];
    const dx = b[0] - a[0], dz = b[2] - a[2];
    if (Math.hypot(dx, dz) < epsilon) continue;
    const cuts = [0, 1];
    for (const ring of part.rings) for (let i = 0; i < ring.length; i++) {
      const [x,z] = ring[i], [u,v] = ring[(i + 1) % ring.length];
      const det = dx * (v-z) - dz * (u-x);
      if (Math.abs(det) < 1e-10) continue;
      const t = ((x-a[0]) * (v-z) - (z-a[2]) * (u-x)) / det;
      const s = ((x-a[0]) * dz - (z-a[2]) * dx) / det;
      if (t > 0 && t < 1 && s >= 0 && s <= 1) cuts.push(t);
    }
    cuts.sort((x,y) => x-y);
    for (let i = 1; i < cuts.length; i++) {
      if (!contains(part, mix(a, b, (cuts[i-1]+cuts[i])/2))) return false;
    }
  }
  return contains(part, mix(mix(face[0],face[1],.5),face[2],1/3));
}

// Clip each potential support triangle against the actual oriented box.
// A shared point is sufficient, including a flush post against a soffit.
function touches(box, faces) {
  const origin = box.points[0];
  const axes = [1,2,4].map(i => difference(box.points[i], origin));
  return faces.some(face => {
    let polygon = face;
    for (const axis of axes) {
      const length = Math.sqrt(dot(axis, axis));
      for (const sign of [-1,1]) {
        const distance = p => sign*(dot(difference(p, origin), axis)/length - (sign > 0 ? length : 0)) - epsilon;
        const clipped = [];
        for (let i = 0; i < polygon.length; i++) {
          const a = polygon[i], b = polygon[(i+1)%polygon.length];
          const da = distance(a), db = distance(b);
          if (da <= 0) clipped.push(a);
          if ((da <= 0) !== (db <= 0)) clipped.push(mix(a,b,da/(da-db)));
        }
        if (!clipped.length) return false;
        polygon = clipped;
      }
    }
    return true;
  });
}
function attached(parts) {
  const fixed = [], pending = new Set();
  for (const p of parts) {
    const b = bounds3([p]);
    const entry = { ...p, b };
    if (p.instance === undefined) {
      for (const face of p.triangles) fixed.push({ b: bounds3([{points:face}]), triangles:[face] });
    } else {
      assert.equal(p.points.length, 8);
      pending.add(entry);
    }
  }
  const adjacent = ({b:a}, {b:b}) => a.maxX+epsilon >= b.minX && a.minX <= b.maxX+epsilon &&
    a.top+epsilon >= b.bottom && a.bottom <= b.top+epsilon && a.maxY+epsilon >= b.minY && a.minY <= b.maxY+epsilon;
  let previous;
  do {
    previous = pending.size;
    for (const box of pending) {
      if (!fixed.some(p => adjacent(box,p) && touches(box,p.triangles))) continue;
      fixed.push(box);
      pending.delete(box);
    }
  } while (pending.size && pending.size < previous);
  assert.equal(pending.size, 0, 'detached: '+JSON.stringify([...pending].slice(0,2).map(p=>p.b)));
}
function digest(parts) {
  return createHash('sha256').update(JSON.stringify(parts.map(p => [p.material,p.triangles]))).digest('hex');
}

export { epsilon, within, attached, digest };
