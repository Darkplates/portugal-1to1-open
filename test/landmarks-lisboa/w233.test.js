import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import plugin from '../../client/landmarks/lisboa/plugin.js';
import { W233_SURVEY } from '../../client/landmarks/lisboa/w233-data.js';
import { collectW233Survey } from '../../client/landmarks/lisboa/w233-survey.mjs';
import { cutTerrainApertures, tileApertures } from '../../client/landmarks/lisboa/w233-apertures.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { normalizeRings, polygonMetrics } from '../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { adapter as THREE, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { terrainContext } from './w252-terrain.mjs';

const primary = {
  'quinta-da-regaleira': 138591899,
  'farol-do-cabo-da-roca': 457873402,
  'convento-da-arrabida': 251058870,
  'convento-velho-da-arrabida': 677906804,
  'portinho-da-arrabida': 184279842,
};
const controls = Object.entries(W233_SURVEY);
const realData = existsSync('data/features-v4/0') && existsSync('data/tiles-v10/manifest.json');
const nearContext = id => ({ THREE, settings: { quality: 'high' }, groundZ: W233_SURVEY[id].groundM });

function fixtureTriangles(root) {
  return partsFor(root).flatMap(part => part.triangles ?? []);
}

function foundationRing(triangles, { foot, points: [source] }) {
  const fixed = n => +n.toFixed(3);
  const segments = new Map();
  const low = Math.min(...source.map(([x]) => x)) - .02;
  const high = Math.max(...source.map(([x]) => x)) + .02;
  const near = Math.min(...source.map(([, z]) => z)) - .02;
  const far = Math.max(...source.map(([, z]) => z)) + .02;
  for (const triangle of triangles) {
    const base = triangle.filter(([x, y, z]) => Math.abs(y - foot) < 1e-4 &&
      x >= low && x <= high && z >= near && z <= far);
    if (base.length !== 2) continue;
    const [a, b] = base.map(([x, , z]) => [fixed(x), fixed(z)]);
    segments.set(a.join(','), b);
  }
  return traceRing(segments);
}

function traceRing(segments) {
  const keys = [...segments.keys()];
  const first = keys[0]?.split(',').map(Number);
  const ring = [first];
  for (let i = 0; i < keys.length; i++) {
    const next = segments.get(ring.at(-1)?.join(','));
    assert.ok(next, 'The foundation perimeter has no open edge');
    if (next.join(',') === keys[0]) break;
    ring.push(next);
  }
  assert.equal(ring.length, keys.length, 'The foundation perimeter forms one ring');
  return ring;
}

function fortPlatformRing(triangles, deck) {
  const edges = new Map(), point = ([x,,z]) => [Number(x.toFixed(3)),Number(z.toFixed(3))];
  for (const tri of triangles) {
    if (!tri.every(([,y])=>Math.abs(y-deck)<.001)) continue;
    for (let i=0;i<3;i++) {
      const a=point(tri[i]),b=point(tri[(i+1)%3]);
      const key=[a.join(','),b.join(',')].sort().join('|');
      if(edges.has(key)) edges.delete(key);
      else edges.set(key,[a.join(','),b]);
    }
  }
  return traceRing(new Map(edges.values()));
}

function longAxis(ring) {
  return ring.map(([x, z], i) => {
    const [a, b] = ring.at(i - 1);
    return { dx: x - a, dz: z - b, length: Math.hypot(x - a, z - b) };
  }).sort((a, b) => b.length - a.length)[0];
}

for (const [id, site] of controls) {
  test(`${id} retains its primary OSM outline and three independent LOD budgets`, t => {
    const spans = [];
    const model = createLandmark(id, { ...nearContext(id), wallAudit:span=>spans.push(span) });
    try {
      assert.equal(model.levels.length, 3);
      assert.deepEqual(model.levels.map(({ object }) => object.visible), [true, false, false]);
      assert.ok(model.levels[1].distance > 150 && model.levels[2].distance > model.levels[1].distance);
      assert.equal(model.levels[1].hysteresis, .1);
      const costs = model.levels.map(({ object }) => meshStats(object));
      assert.ok(costs[0].triangles < 41_064 && costs[0].draws <= 46);
      assert.ok(costs[1].triangles < costs[0].triangles && costs[2].triangles < costs[1].triangles);
      const part = site.parts.find(part => part.id === primary[id]);
      if (id==='portinho-da-arrabida') {
        const base=spans.filter(span=>span.source===part.id).flatMap(({a,b})=>[a[1],b[1]]);
        assert.ok(Math.max(...base)-Math.min(...base)>4,'the stone face follows the slope');
      }
      const observed = id==='portinho-da-arrabida' ?
        fortPlatformRing(fixtureTriangles(model.levels[0].object),part.y+2.14) :
        foundationRing(fixtureTriangles(model.levels[0].object), part);
      const reference = part.points[0];
      const expected = polygonMetrics(normalizeRings([reference]));
      const measured = polygonMetrics(normalizeRings([observed]));
      const error = Math.hypot(...expected.centroid.map((value, i) => value - measured.centroid[i]));
      // Relate the longest model edge to the source outline. Roof ridge splits
      // can subdivide that edge, so a continuous straight run also qualifies.
      const axis = longAxis(reference);
      const direction = Math.atan2(axis.dz, axis.dx);
      const axisError = Math.min(...observed.map(([x, z], i) => {
        const [a, b] = observed.at(i - 1);
        if (Math.hypot(x - a, z - b) < 1) return 180;
        const delta = Math.atan2(z - b, x - a) - direction;
        return Math.asin(Math.abs(Math.sin(delta))) * 180 / Math.PI;
      }));
      assert.ok(error < 3, `centroid error ${error} m`);
      assert.ok(axisError < 2, `axis error ${axisError} degrees`);
      assert.ok(Math.abs(measured.area / expected.area - 1) < .02);
      t.diagnostic(JSON.stringify({ costs, centroidErrorM: error, axisErrorDeg: axisError }));
    } finally { disposeLandmark(model); }
  });
}

function verticesAt(parts, x, z, radius, material) {
  return parts.filter(p => p.material === material || !material).flatMap(p => p.points)
    .filter(([px, , pz]) => Math.hypot(px - x, pz - z) < radius);
}

test('Regaleira includes octagonal massing, chapel pinnacles and a descending spiral', () => {
  const id = 'quinta-da-regaleira';
  const model = createLandmark(id, nearContext(id), 0);
  try {
    const parts = partsFor(model);
    const turret = parts.find(p => p.material === 'landmark.marble' && p.points.length === 16 &&
      p.points.some(([, y]) => y > 22.8) && p.points.some(([x, , z]) => Math.hypot(x, z) < 25));
    assert.ok(turret);
    assert.ok(verticesAt(parts, -13.268, 58.588, 8).some(([, y]) => y > 21.3));
    for (const [role, x, z, offset] of [['palace', -11.3, 9.2, .14], ['chapel', -17, 53.5, .12]]) {
      const { entryY } = W233_SURVEY[id].parts.find(p => p.role === role);
      assert.ok(verticesAt(parts, x, z, 2, 'landmark.dark')
        .some(([, y]) => Math.abs(y - entryY - offset) < 1e-4), role + ' doorway threshold');
    }
    const { at: [x, z], y, rim } = W233_SURVEY[id].parts.find(p => p.role === 'well');
    const stair = verticesAt(parts, x, z, 3.14).filter(([px, height, pz]) =>
      Math.hypot(px - x, pz - z) > 3 && height > y - 26.9);
    assert.ok(stair.length > 200);
    assert.ok(stair.some(([, h]) => h > rim - 1));
    assert.ok(stair.some(([, h]) => h < y - 25));
    const floor = parts.filter(part => part.material === 'landmark.dark')
      .flatMap(part => part.triangles).filter(face => face.every(([, h]) => Math.abs(h - (y - 27)) < 1e-4));
    assert.equal(floor.length, 24);
  } finally { disposeLandmark(model); }
});

test('Roca has a 22 m lantern, high granite marker, engraved plaque and continuous low wall', () => {
  const id = 'farol-do-cabo-da-roca';
  const model = createLandmark(id, nearContext(id), 0);
  try {
    const parts = partsFor(model);
    const { at: [tx, tz], y: base } = W233_SURVEY[id].parts.find(p => p.role === 'tower');
    const top = Math.max(...verticesAt(parts, tx, tz, 3).map(([, y]) => y));
    assert.ok(Math.abs(top - base - 22) < .02);
    const { at: [x, z], y } = W233_SURVEY[id].parts.find(p => p.role === 'memorial');
    const marker = verticesAt(parts, x, z, 1.8);
    assert.ok(marker.some(([, h]) => h >= y + 5.4));
    assert.ok(marker.filter(([, h]) => h > y + .7 && h < y + 1.7).length > 150);
    const { line } = W233_SURVEY[id].parts.find(p => p.role === 'viewpoint-wall');
    for (const [px, pz, ground] of line) {
      assert.ok(verticesAt(parts, px, pz, .36).some(([, h]) => Math.abs(h - ground - .94) < .01));
    }
  } finally { disposeLandmark(model); }
});

test('the convent buildings follow the slope and the Portinho ensemble includes the municipal fort site', () => {
  const groups = controls.slice(2);
  for (const [id, survey] of groups) {
    const model = createLandmark(id, nearContext(id), 0);
    try {
      const parts = partsFor(model);
      const buildings = survey.parts.filter(part => part.type === 'b');
      const heights = buildings.map(part => part.y);
      assert.ok(Math.max(...heights) - Math.min(...heights) > 20);
      for (const part of buildings) {
        const [x, z] = part.at;
        const radius = Math.max(...part.points[0].map(([px, pz]) => Math.hypot(px - x, pz - z))) + .01;
        assert.ok(verticesAt(parts, x, z, radius).some(([, y]) => y > part.y + 1.7), `Missing ${part.id}`);
      }
    } finally { disposeLandmark(model); }
  }
});

test('all surveyed building IDs are claimed exactly and the OSM and v10 controls reproduce', {
  skip: !realData && 'The features-v4 and tiles-v10 fixtures are required',
}, async () => {
  const survey = await collectW233Survey();
  assert.deepEqual(survey, W233_SURVEY);
  const lookup = indexLandmarkRegistries([LANDMARKS]);
  for (const [id, { parts }] of Object.entries(survey)) {
    for (const part of parts.filter(p => p.type === 'b')) {
      assert.equal(matchLandmark(lookup, 0, { id: part.id, centroid: [0, 0], tags: {} }), id);
    }
  }
});

function triangleHeight(geometry, x, z) {
  const { position } = geometry.attributes;
  const ii = geometry.index.array;
  for (let i = 0; i < ii.length; i += 3) {
    const [a, b, c] = ii.subarray(i, i + 3);
    const px = position.getX(a), pz = position.getZ(a);
    const bx = position.getX(b) - px, bz = position.getZ(b) - pz;
    const cx = position.getX(c) - px, cz = position.getZ(c) - pz;
    const dx = x - px, dz = z - pz, determinant = bx * cz - bz * cx;
    if (Math.abs(determinant) < 1e-9) continue;
    const u = (dx * cz - dz * cx) / determinant, v = (bx * dz - bz * dx) / determinant;
    if (u >= -1e-7 && v >= -1e-7 && u + v <= 1 + 1e-7) {
      return position.getY(a) * (1 - u - v) + position.getY(b) * u + position.getY(c) * v;
    }
  }
  return undefined;
}

test('Regaleira opens the visible L0 ground over both wells, then restores it on hide', {
  skip: !realData && 'The tiles-v10 fixture is required',
}, () => {
  const ctx = terrainContext();
  const { THREE } = ctx;
  const { lat, lon, parts } = W233_SURVEY['quinta-da-regaleira'];
  const [e, n] = project(0, lon, lat);
  const [tx, ty] = tileOf(0, e + parts[1].at[0], n - parts[1].at[1]);
  const tile = decodeTile(gunzipSync(readFileSync(`data/tiles-v10/0/0/${tx}/${ty}.bin.gz`)));
  const surface = buildTerrain(tile, { detail: 1, level: 0, quality: 'high' }).meshes[0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(surface.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(surface.normals, 3));
  const uv = Float32Array.from({ length: surface.positions.length / 3 * 2 },
    (_, i) => surface.positions[Math.floor(i / 2) * 3 + i % 2 * 2] / tile.size);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(surface.indices);
  const group = new THREE.Group(), mesh = new THREE.Mesh(geometry, {});
  mesh.userData.meshKey = 'gnd.terrain';
  group.add(mesh);
  const ports = tileApertures(tile);
  assert.equal(ports.length, 2);
  assert.equal(tileApertures({ ...tile, level: 1 }).length, 0);
  assert.equal(cutTerrainApertures(ctx.THREE, geometry, []), undefined);
  plugin.init(ctx);
  try {
    plugin.onTileAdded('test', group, tile);
    const cut = mesh.geometry;
    assert.notEqual(cut, geometry);
    assert.equal(cut.attributes.uv.count, cut.attributes.position.count);
    for (const { x, z, radius } of ports) {
      for (const [dx, dz] of [[0, 0], [.65, 0], [-.65, 0], [0, .65], [0, -.65]]) {
        assert.ok(Number.isFinite(triangleHeight(geometry, x + dx * radius, z + dz * radius)));
        assert.equal(triangleHeight(cut, x + dx * radius, z + dz * radius), undefined);
      }
      for (const [dx, dz] of [[1.12, 0], [-1.12, 0], [0, 1.12], [0, -1.12]]) {
        const original = triangleHeight(geometry, x + dx * radius, z + dz * radius);
        const edited = triangleHeight(cut, x + dx * radius, z + dz * radius);
        assert.ok(Math.abs(edited - original) < .0002);
      }
    }
    plugin.onTileRemoved('test');
    assert.equal(mesh.geometry, geometry);
    assert.equal(cut.disposed, undefined);
    geometry.dispose();
    assert.ok(cut.disposed);
  } finally { plugin.dispose(); }
});
