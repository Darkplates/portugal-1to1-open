import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';

const controls = {
  'se-da-guarda': { bottom: 0, top: 31, near: [14999, 13], far: [5521, 7] },
  'se-de-viseu': { bottom: -0.14, top: 31.86, near: [14052, 12], far: [5460, 6] },
  'mosteiro-de-lorvao': { bottom: 0, top: 34, near: [19717, 12], far: [8439, 6] },
};
const qualities = ['low', 'medium', 'high', 'ultra'];

function measure(model) {
  const hash = createHash('sha256');
  const owners = new Map();
  let triangles = 0, meshes = 0;
  model.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const { geometry, material } = mesh;
    const previous = owners.get(geometry);
    if (previous) assert.equal(previous, material);
    owners.set(geometry, material);
    const vertexCount = geometry.index?.count ?? geometry.attributes.position.count;
    assert.equal(vertexCount % 3, 0);
    if (vertexCount) meshes++;
    triangles += vertexCount / 3 * (mesh.count ?? 1);
    hash.update(material.name);
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      assert.equal(attribute.count, geometry.attributes.position.count);
      assert.ok(attribute.array.every(Number.isFinite));
      hash.update(name);
      hash.update(attribute.array);
    }
    if (geometry.index?.array) hash.update(geometry.index.array);
    if (mesh.instanceMatrix) hash.update(mesh.instanceMatrix.array);
  });
  return { triangles, meshes, digest: hash.digest('hex') };
}

function inside(rings, [x, , z]) {
  if (pointInPolygon(rings, x, z)) return true;
  return rings.some(ring => ring.some(([u, v], i) => {
    const [a, b] = ring[(i + 1) % ring.length], dx = a - u, dz = b - v;
    const t = Math.max(0, Math.min(1, ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - u - dx * t, z - v - dz * t) < 0.00005;
  }));
}

function boundsAndSurvey(parts, rings) {
  let bottom = Infinity, top = -Infinity;
  for (const { points, triangles } of parts) {
    for (const point of points) {
      assert.ok(inside(rings, point), `Outside survey at ${point}`);
      bottom = Math.min(bottom, point[1]);
      top = Math.max(top, point[1]);
    }
    for (const [a, b, c] of triangles) {
      assert.ok(inside(rings, a.map((v, i) => (v + b[i] + c[i]) / 3)), 'Triangle crosses the survey or court');
    }
  }
  return { bottom, top };
}

function span(points, axis) {
  const coordinates = points.map(point => point[axis]);
  return Math.max(...coordinates) - Math.min(...coordinates);
}

function staticTriangles(parts, finish) {
  return parts.filter(p => p.material === `landmark.${finish}` && p.instance === undefined)
    .flatMap(p => p.triangles);
}

function mortar(parts) {
  const horizontal = [], vertical = [];
  for (const triangle of staticTriangles(parts, 'dark')) {
    const width = Math.hypot(span(triangle, 0), span(triangle, 2)), height = span(triangle, 1);
    if (Math.abs(height - 0.048) < 0.0001 && width > 2.2) horizontal.push(triangle);
    if (Math.abs(width - 0.07) < 0.0001 && height > 0.73 && height < 1.15) vertical.push(triangle);
  }
  return { horizontal, vertical };
}

function signature(id, near, far) {
  const tops = far.flatMap(part => part.points).filter(p => p[1] > controls[id].top - 0.85);
  const roofs = staticTriangles(far, 'tile');
  assert.ok(roofs.some(triangle => span(triangle, 1) > 2.3), `${id} retains pitched roof planes`);
  if (id === 'se-da-guarda') {
    assert.ok(tops.some(([x, , z]) => x < -3 && z > 24) && tops.some(([x, , z]) => x > 4 && z > 24),
      'Both polygonal crowns remain in the distant silhouette');
    const piers = staticTriangles(far, 'granite').filter(triangle =>
      triangle.some(point => Math.abs(point[1] - (0.22 + 13.95 * 0.49)) < 0.0001));
    assert.ok(piers.length >= 12, 'Retain the stepped nave buttresses');
  } else if (id === 'se-de-viseu') {
    assert.ok(tops.some(([x, , z]) => x < -19 && z < -4) &&
      tops.some(([x, , z]) => x < -19 && z > 8), 'The asymmetric domed towers remain above the west front');
    assert.ok(staticTriangles(far, 'lioz').some(triangle =>
      triangle.every(([x, y]) => x < -24.6 && y > 6.5 && y < 7.6) && span(triangle, 2) > 0.72),
    'Retain the sloping shoulders of the broken pediment');
  } else {
    assert.ok(tops.some(([x, , z]) => x < 28 && z > 35) &&
      tops.some(([x, , z]) => x > 51 && z > 35), 'Both belfries rise above the church and courtyard ranges');
    const quoins = near.filter(p => p.material === 'landmark.lioz' && p.instance !== undefined &&
      p.points.every(([, , z]) => z > 39) && Math.abs(span(p.points, 1) - 0.86) < 0.0001);
    assert.ok(quoins.length >= 32, 'Both portal and upper church retain courses of corner stone');
    const widths = quoins.map(p => span(p.points, 0));
    assert.ok(Math.max(...widths) - Math.min(...widths) > 0.22, 'Alternate wide and narrow quoins');
  }
  if (id !== 'mosteiro-de-lorvao') {
    const joints = mortar(near), distant = mortar(far);
    assert.ok(joints.horizontal.length > 50 && joints.vertical.length > 50, 'Read horizontal courses and head joints');
    assert.ok(joints.horizontal.length > distant.horizontal.length + 50 &&
      joints.vertical.length > distant.vertical.length + 50, 'Keep the stone joint detail in the near range');
  }
}

for (const [id, control] of Object.entries(controls)) {
  test(`${id} keeps the surveyed silhouette, three deterministic tiers and R24 details`, () => {
    const [survey] = getLandmarkParts(id), before = JSON.stringify(survey);
    for (const quality of qualities) {
      const ctx = { THREE, settings: { quality } };
      const live = createLandmark(id, ctx), other = createLandmark(id, ctx);
      const camera = new THREE.Group();
      camera.zoom = 1;
      try {
        assert.deepEqual(measure(live), measure(other));
        live.updateMatrixWorld(true);
        const fixed = [0, 1, 2].map(tier => createLandmark(id, ctx, tier));
        try {
          let previous = Infinity;
          for (const [tier, distance] of [30, 200, 500].entries()) {
            camera.position.z = distance;
            camera.updateMatrixWorld(true);
            live.traverse(node => { if (node.isLOD) node.update(camera); });
            const info = measure(fixed[tier]);
            assert.deepEqual(measure(live), info, `${quality}, tier ${tier}`);
            assert.ok(info.triangles < previous, `${quality} tier ${tier} reduces triangles`);
            previous = info.triangles;
            if (quality !== 'high') continue;
            const limit = tier === 0 ? control.near : tier === 2 ? control.far : control.near;
            assert.ok(info.triangles <= limit[0], JSON.stringify(info));
            assert.ok(info.meshes <= limit[1], JSON.stringify(info));
          }
          if (quality !== 'high') continue;
          const near = partsFor(fixed[0]), far = partsFor(fixed[2]);
          const { bottom, top } = boundsAndSurvey(near, survey.rings);
          assert.ok(Math.abs(bottom - control.bottom) < 0.0001);
          assert.ok(Math.abs(top - control.top) < 0.0001);
          signature(id, near, far);
        } finally {
          fixed.forEach(disposeLandmark);
        }
      } finally {
        disposeLandmark(live);
        disposeLandmark(other);
      }
    }
    assert.equal(JSON.stringify(survey), before);
  });
}
