import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { loadDependencies, matchLandmark } from '../../pipeline/bake/inputs.js';
import { project, tileOf } from '../../shared/geo.js';
import { countTriangles, createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { entries as south, layouts } from '../../client/landmarks/sul/wave8-survey.js';
import { entries as islands } from '../../client/landmarks/ilhas/wave8-survey.js';
import { sites as islandSites } from '../../client/landmarks/ilhas/wave8-sites.mjs';
import { coastSites, sites as southSites } from '../../client/landmarks/sul/wave8-sites.mjs';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { featuresRoot, generate, surveySource, tilesRoot } from '../../client/landmarks/sul/wave8-survey.mjs';
import { resolveParts, tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';
import { axes } from '../../client/landmarks/sul/wave4-geometry.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { albandeira } from '../../client/landmarks/sul/wave9-survey.js';

class Color extends HEADLESS_THREE.Color {
  setHex(value) { this.value = value; return this; }
}
class MeshStandardMaterial extends HEADLESS_THREE.MeshStandardMaterial {
  constructor(options) {
    super(options);
    this.isMeshStandardMaterial = true;
    this.color = new Color().setHex(options.color);
    this.emissive = new Color();
  }
}
const THREE = { ...HEADLESS_THREE, Color, MeshStandardMaterial, DoubleSide: 2 };
const presets = ['low', 'medium', 'high', 'ultra'];

test('Wave 8 anchors land inside their OSM footprints and resolve in both tile editions', async t => {
  const v5 = new URL('../../data/tiles-v5/', import.meta.url);
  try {
    await Promise.all([featuresRoot, tilesRoot, v5].map(root => access(root)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return t.skip('Local features-v4, tiles-v5 or tiles-v6 are absent');
  }

  const { landmarkIndex } = await loadDependencies({ terrain: 'none' });
  const readers = [tileReader(v5), tileReader(tilesRoot)];
  let vertices = 0, replacements = 0, maxError = 0;
  for (const [region, entries, sites] of [
    ['sul', south, [...southSites, ...coastSites]],
    ['ilhas', islands, islandSites],
  ]) {
    const regenerated = await generate(sites);
    const current = new URL(`../../client/landmarks/${region}/wave8-survey.js`, import.meta.url);
    assert.equal(surveySource(regenerated), (await readFile(current, 'utf8')).replaceAll('\r\n', '\n'));
    for (const site of sites) {
      const entry = entries.find(record => record.id === site.id) ?? LANDMARKS.find(record => record.id === site.id);
      const { id, lat, lon, rotationDeg } = entry;
      const { zone } = site;
      const root = project(zone, lon, lat);
      const selected = await resolveParts(site, featuresRoot);
      if (!site.fixedAnchor) assert.ok(pointInPolygon(selected[0][1].rings, ...root), id);
      for (const read of readers) assert.ok(read(zone, ...tileOf(0, ...root)), id);

      const angle = rotationDeg * Math.PI / 180;
      const c = Math.cos(angle), s = Math.sin(angle);
      const cells = new Set();
      for (const [role, feature] of selected) {
        const rings = feature.rings ?? [feature.pts ?? [[feature.x, feature.y]]];
        const part = regenerated.layouts[id].parts[role];
        assert.deepEqual(part.osm, [feature.t, feature.id]);
        if (feature.t === 'b') {
          assert.equal(matchLandmark(landmarkIndex, zone, { id: feature.id, centroid: root, tags: {} }), id);
          const xs = rings[0].map(p => p[0]), ys = rings[0].map(p => p[1]);
          const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
          const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
          cells.add([zone, ...tileOf(2, midX, midY)].join('/'));
          replacements++;
        }
        for (const [i, ring] of rings.entries()) {
          assert.equal(part.rings[i].length, ring.length);
          for (const [j, [e, n]] of ring.entries()) {
            const [x, z] = part.rings[i][j];
            const error = Math.hypot(root[0] + x * c - z * s - e, root[1] - x * s - z * c - n);
            assert.ok(error < 0.008, `${id}/${role}: ${error} m`);
            vertices++;
            maxError = Math.max(maxError, error);
          }
        }
      }
      if (cells.size) assert.deepEqual([...cells].sort(), entry.rebakeCells, id);
    }
  }
  t.diagnostic(`${vertices} OSM vertices, ${maxError.toFixed(5)} m maximum error, ${replacements} exact replacements`);
});

function assertClosed(positions, id) {
  const edges = new Map();
  for (let i = 0; i < positions.length; i += 9) {
    const a = positions.subarray(i, i + 3).join();
    const b = positions.subarray(i + 3, i + 6).join();
    const c = positions.subarray(i + 6, i + 9).join();
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const key = p < q ? p + '/' + q : q + '/' + p;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  assert.ok([...edges.values()].every(count => count === 2), id);
}

// Project triangles onto the arch's local X/Y plane. The ray is parallel
// to local Z and runs from one face all the way through to the other.
function intersectsOpeningRay(positions, frame, u, y, near = -Infinity, far = Infinity) {
  const c = Math.cos(frame.yaw), s = Math.sin(frame.yaw);
  const localX = index => (positions[index] - frame.x) * c - (positions[index + 2] - frame.z) * s;
  const localZ = index => (positions[index] - frame.x) * s + (positions[index + 2] - frame.z) * c;
  for (let i = 0; i < positions.length; i += 9) {
    const ax = localX(i), bx = localX(i + 3), cx = localX(i + 6);
    const ay = positions[i + 1], by = positions[i + 4], cy = positions[i + 7];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-8) continue;
    const a = ((bx - u) * (cy - y) - (by - y) * (cx - u)) / area;
    const b = ((cx - u) * (ay - y) - (cy - y) * (ax - u)) / area;
    const remaining = 1 - a - b;
    if (a < -1e-6 || b < -1e-6 || remaining < -1e-6) continue;
    const depth = a * localZ(i) + b * localZ(i + 3) + remaining * localZ(i + 6);
    if (depth >= near && depth <= far) return true;
  }
  return false;
}

test('Piedade, Camilo and Marinha retain submerged rock and open passages at every preset', () => {
  const { main, west } = layouts['ponta-da-piedade'].parts;
  const tunnel = layouts['arco-natural-do-camilo'].parts.tunnel;
  const camilo = axes(tunnel);
  const marinha = layouts['praia-da-marinha'].parts;
  const openings = {
    'ponta-da-piedade': [[main.osm[1], axes(main), 3, 10.1], [west.osm[1], axes(west), 3, 8.5]],
    'arco-natural-do-camilo': [[tunnel.osm[1], { ...camilo, yaw: camilo.yaw + Math.PI / 2 }, 1.2, 4]],
    'praia-da-marinha': [
      [marinha.westArch, -0.63, 8.8], [marinha.eastArch, 0.43, 7.7], [marinha.outerArch, -0.2, 5.6],
    ].map(([part, yaw, pier]) => [part.osm[1], { x: part.center[0], z: part.center[1], yaw }, 1.3, pier]),
  };
  for (const [id, arches] of Object.entries(openings)) {
    assert.equal(LANDMARKS.find(row => row.id === id).heightRef, 'sea');
    for (const quality of presets) {
      const model = createLandmark(id, { THREE, settings: { quality } });
      try {
        const masses = model.children.filter(mesh => mesh.name?.startsWith('OSM '));
        assert.equal(masses.length, arches.length + 2, id);
        for (const mesh of masses) {
          const { position: p, color } = mesh.geometry.attributes;
          assert.ok(Math.min(...p.array.filter((_, i) => i % 3 === 1)) < -1, mesh.name);
          assert.ok(color.array.every(Number.isFinite));
          assert.equal(color.count, p.count);
          assertClosed(p.array, mesh.name);
        }
        for (const [osm, frame, y, pier] of arches) {
          const mesh = masses.find(item => item.name.endsWith(' ' + osm));
          assert.ok(mesh, String(osm));
          const points = mesh.geometry.attributes.position.array;
          assert.ok(!intersectsOpeningRay(points, frame, 0, y), mesh.name);
          assert.ok(intersectsOpeningRay(points, frame, pier, y), mesh.name);
          const depth = points.filter((_, i) => i % 3 === 2).map((z, i) => {
            const x = points[i * 3];
            return (x - frame.x) * Math.sin(frame.yaw) + (z - frame.z) * Math.cos(frame.yaw);
          });
          assert.ok(Math.max(...depth) - Math.min(...depth) > 4, mesh.name);
        }
        assert.ok(model.children.some(mesh => mesh.material?.name.endsWith('.coastalScrub')));
      } finally {
        disposeLandmark(model);
      }
    }
  }
});

function measureStack(positions, normals) {
  const facesByEdge = new Map(), normalAt = new Map(), base = new Set();
  let peak = -Infinity, flatArea = 0, maxTurn = 0;
  for (let i = 0; i < positions.length; i += 9) {
    const corners = [i, i + 3, i + 6].map(offset => positions.subarray(offset, offset + 3));
    const [a, b, c] = corners;
    const [ux, uy, uz] = b.map((value, axis) => value - a[axis]);
    const [vx, vy, vz] = c.map((value, axis) => value - a[axis]);
    const cross = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const length = Math.hypot(...cross);
    assert.ok(length > 1e-6, 'Stack has a degenerate triangle');
    const face = cross.map(value => value / length);
    if (corners.every(point => point[1] > 0) && face[1] >= Math.cos(Math.PI / 12)) {
      flatArea = Math.max(flatArea, length / 2);
    }

    for (let j = 0; j < corners.length; j++) {
      const p = corners[j], q = corners[(j + 1) % corners.length];
      peak = Math.max(peak, p[1]);
      if (Math.abs(p[1] + 1.6) < 1e-6) base.add(p.join());
      const vertex = p.join(), normal = normals.subarray(i + j * 3, i + j * 3 + 3);
      assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-6, 'Expected a unit shading normal');
      if (normalAt.has(vertex)) assert.deepEqual(normal, normalAt.get(vertex));
      else normalAt.set(vertex, normal);

      // Compare geometric face normals across edges above the tide. The
      // surveyed sole is a separate, fully submerged join.
      if (Math.min(p[1], q[1]) <= 0) continue;
      const key = [vertex, q.join()].sort().join('/');
      const other = facesByEdge.get(key);
      if (other) {
        const dot = face.reduce((sum, value, axis) => sum + value * other[axis], 0);
        const angle = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
        maxTurn = Math.max(maxTurn, angle);
      }
      facesByEdge.set(key, face);
    }
  }
  return { peak, flatArea, maxTurn, base };
}

test('Piedade stacks have rounded crests and continuous normals over their surveyed skirts', t => {
  const { east, needle } = layouts['ponta-da-piedade'].parts;
  for (const quality of presets) {
    const model = createLandmark('ponta-da-piedade', { THREE, settings: { quality } });
    try {
      assert.equal(model.children.filter(mesh => mesh.isMesh).length, 7);
      assert.ok(countTriangles(model) <= 5_392, quality + ' coastal triangle budget');
      for (const [part, height] of [[east, 22], [needle, 11.4]]) {
        const label = quality + '/' + part.osm[1];
        const { position, normal } = model.children.find(mesh => mesh.name === 'OSM stack ' + part.osm[1])
          .geometry.attributes;
        const { peak, flatArea, maxTurn, base } = measureStack(position.array, normal.array);
        t.diagnostic(`${label}: ${flatArea.toFixed(3)} m² near-horizontal maximum, ${maxTurn.toFixed(2)}° maximum dihedral`);
        assert.ok(flatArea <= 2, label + ' has a flat crest');
        assert.ok(maxTurn <= 90, label + ' has a sharp join above water');
        assert.ok(Math.abs(peak - height) < 0.0001, label + ' peak height');
        for (const [x, z] of part.rings[0]) {
          assert.ok(base.has(new Float32Array([x, -1.6, z]).join()), label + ' surveyed skirt vertex');
        }
      }
    } finally {
      disposeLandmark(model);
    }
  }
});

test('both surveyed Benagil mouths admit a ray from the chamber at sea level', () => {
  const { west, east } = SURVEY['algar-de-benagil'].parts;
  for (const quality of presets) {
    const root = createLandmark('algar-de-benagil', { THREE, settings: { quality } });
    try {
      const { array } = root.children.find(mesh => mesh.name === 'Benagil chamber and skylight')
        .geometry.attributes.position;
      assert.ok(Math.min(...array.filter((_, i) => i % 3 === 1)) < -1);
      for (const part of [west, east]) {
        const [x, z] = part.rings[0][0];
        const ray = { x: 0, z: 5.7, yaw: Math.atan2(x, z - 5.7) };
        assert.ok(!intersectsOpeningRay(array, ray, 0, 0.9, 0, 80), quality + '/' + part.osm[1]);
      }
      assert.ok(intersectsOpeningRay(array, { x: 0, z: 5.7, yaw: 0 }, 0, 0.9, 0, 80), quality);
    } finally {
      disposeLandmark(root);
    }
  }
});

test('Albandeira contributes a submerged, open arch on the mapped OSM opening', async t => {
  let rows;
  try {
    rows = gunzipSync(await readFile(new URL('0/-3_-35.ndjson.gz', featuresRoot))).toString().trim().split('\n');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return t.skip('Local Albandeira OSM bucket is unavailable');
  }
  const node = rows.map(row => JSON.parse(row)).find(row => row.id === 4648519604 && row.t === 'p');
  assert.equal(node.tags.natural, 'arch');
  const [e, n] = project(0, albandeira.lon, albandeira.lat);
  assert.ok(Math.hypot(e - node.x, n - node.y) < 0.01);
  for (const quality of presets) {
    const root = createLandmark(albandeira.id, { THREE, settings: { quality } });
    try {
      const { array } = root.children.find(mesh => mesh.name === 'OSM arch 4648519604').geometry.attributes.position;
      const frame = { x: -0.75, z: 0, yaw: 0.28 };
      assertClosed(array, quality);
      assert.ok(array.some((value, i) => i % 3 === 1 && value < -1));
      assert.ok(!intersectsOpeningRay(array, frame, 0, 2), quality);
      assert.ok(intersectsOpeningRay(array, frame, 12, 2), quality);
    } finally {
      disposeLandmark(root);
    }
  }
});
