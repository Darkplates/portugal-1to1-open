import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { ROAD } from '../../shared/enums.js';
import { build as buildHeritage } from '../../client/heritage/build.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { createLandmark, countTriangles, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { entries, layouts } from '../../client/landmarks/sul/w234-plans.js';
import { centroid, featurePoints, measure } from '../../client/landmarks/sul/survey.mjs';
import { resolveSite } from '../../client/landmarks/sul/w234-survey.mjs';
import { w234Sites } from '../../client/landmarks/sul/w234-sites.js';
import { adapter, bounds3, partsFor } from '../landmarks/elevations.mjs';
import { beachEye } from './w234-beach-eyes.mjs';

const ctx = { THREE: adapter, settings: { quality: 'high' } };
const rad = Math.PI / 180;
const axisDifference = (a, b) => Math.abs(((a - b + 630) % 180) - 90);

test('W234 anchors, skirt outlines and axes agree with the extracted OSM controls', async t => {
  if (!existsSync('data/features-v4/0')) return t.skip('Local OSM features-v4 buckets are absent');
  let worstCenter = 0, worstAxis = 0;
  for (const site of w234Sites) {
    const raw = await resolveSite(site);
    const row = LANDMARKS.find(entry => entry.id === site.id);
    const [e, n] = project(0, row.lon, row.lat);
    const [re, rn] = centroid(featurePoints(raw[site.primary]));
    const error = Math.hypot(e - re, n - rn);
    worstCenter = Math.max(error, worstCenter);
    assert.ok(error < 3, site.id + ' anchor');
    const model = createLandmark(site.id, ctx, 0);
    try {
      for (const [role, [height, shape]] of Object.entries(site.rocks ?? {})) {
        const part = layouts[site.id].parts[role];
        const mesh = model.children.find(child => child.name.endsWith(' ' + part.osm[1]));
        assert.ok(mesh, part.osm.join('/'));
        const xyz = mesh.geometry.attributes.position.array;
        const source = featurePoints(raw[role]);
        const reference = measure(source);
        const measured = [];
        for (let i = 0; i < xyz.length; i += 3) measured.push([e + xyz[i], n - xyz[i + 2]]);
        const base = shape === 'stack' ? source.map(([x, y]) => {
          const point = measured.find(([u, v]) => Math.hypot(u - x, v - y) < .02);
          assert.ok(point, part.osm.join('/') + ' skipped a surveyed corner');
          return point;
        }) : measured;
        const plan = measure(base);
        if (shape === 'stack') assert.ok(Math.abs(plan.width - reference.width) < .03);
        const modelAxis = plan.yaw;
        const difference = axisDifference(reference.yaw, modelAxis);
        worstAxis = Math.max(worstAxis, difference);
        assert.ok(difference < 2, site.id + ' ' + role + ' axis drift ' + difference.toFixed(2) + ' degrees');
        const [referenceE, referenceN] = centroid(source);
        const x = (plan.minX + plan.maxX) / 2, z = (plan.minZ + plan.maxZ) / 2;
        const c = Math.cos(modelAxis * rad), s = Math.sin(modelAxis * rad);
        const [ce, cn] = shape === 'stack' ? [plan.e, plan.n] : [plan.e + c * x - s * z, plan.n - s * x - c * z];
        assert.ok(Math.hypot(ce - referenceE, cn - referenceN) < 3, site.id + ' ' + role + ' centre');
        const top = xyz.reduce((max, value, i) => i % 3 === 1 ? Math.max(max, value) : max, -Infinity);
        assert.ok(top >= height - .35 && top <= height + .6, site.id + ' ' + shape + ' crest');
      }
    } finally { disposeLandmark(model); }
  }
  t.diagnostic('Max anchor error ' + worstCenter.toFixed(4) + ' m and max rock axis error ' + worstAxis.toFixed(2) + ' degrees');
});

test('W234 has three genuine LODs, within the regional draw and triangle budgets', t => {
  const roundOneLimits = {
    'rochedos-da-praia-da-rocha': [[1100, 2], [248, 2], [164, 2]],
    'rochedos-dos-tres-irmaos': [[2653, 5], [949, 4], [709, 4]],
    'leixoes-dos-arrifes': [[2742, 5], [866, 5], [574, 5]],
  };
  for (const row of entries) {
    const root = createLandmark(row.id, ctx);
    try {
      assert.deepEqual(root.levels.map(level => level.distance), [0, ...layouts[row.id].lod]);
      assert.deepEqual(root.levels.map(level => level.hysteresis), [0, .1, .1]);
      const levels = root.levels.map(({ object }, tier) => {
        const stats = [countTriangles(object), object.children.length];
        assert.ok(stats[0] > 0 && stats[0] < 12_500, row.id);
        assert.ok(stats[1] > 0 && stats[1] <= 23, row.id);
        const limits = roundOneLimits[row.id]?.[tier];
        if (limits) assert.ok(stats.every((value, i) => value <= limits[i]), row.id + ' tier ' + tier);
        return stats;
      });
      assert.ok(levels[0][0] > levels[1][0] && levels[1][0] > levels[2][0], row.id);
      const { minX, maxX, minY, maxY, bottom, top } = bounds3(partsFor(root));
      assert.ok([minX, maxX, minY, maxY, bottom, top].every(Number.isFinite));
      t.diagnostic(row.id + ' ' + levels.map(([triangles, draws]) => triangles + '/' + draws).join(', '));
    } finally { disposeLandmark(root); }
  }
});

function rayHits(triangles, [cx, cz], yaw, x, y, depth = Infinity) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const local = ([u, v, w]) => [(u - cx) * c - (w - cz) * s, v, (u - cx) * s + (w - cz) * c];
  return triangles.some(triangle => {
    const [a, b, d] = triangle.map(local);
    const cross = (p, q, u, v) => (p[0] - u) * (q[1] - v) - (p[1] - v) * (q[0] - u);
    const area = cross(b, d, a[0], a[1]);
    if (Math.abs(area) < 1e-8) return false;
    const u = cross(b, d, x, y) / area, v = cross(d, a, x, y) / area, w = 1 - u - v;
    return Math.min(u, v, w) >= -1e-6 && Math.abs(u * a[2] + v * b[2] + w * d[2]) < depth;
  });
}

test('Elvas keeps the three gateways open and carries an explicit Heritage wall claim', () => {
  const id = 'muralhas-seiscentistas-de-elvas';
  const { parts } = layouts[id];
  const root = createLandmark(id, ctx, 0);
  try {
    const geometry = partsFor(root);
    for (const [key, name] of [['esq', 'Porta da Esquina'], ['oli', 'Porta de Olivença'], ['vic', 'Porta de São Vicente']]) {
      const passage = geometry.find(part => part.name === name);
      const marker = parts[key + 'Gate'].center;
      const edge = parts[key + 'Approach'].rings[0].toSorted((a, b) =>
        Math.hypot(b[0] - marker[0], b[1] - marker[1]) - Math.hypot(a[0] - marker[0], a[1] - marker[1]))[0];
      const yaw = Math.atan2(marker[0] - edge[0], marker[1] - edge[1]);
      const floor = Math.min(marker[2], edge[2] + .7);
      assert.ok(passage, name);
      assert.equal(rayHits(passage.triangles, marker, yaw, 0, floor + 1.65), false, name);
      assert.equal(rayHits(passage.triangles, marker, yaw, 0, floor + 4.65), true, name);
    }
    assert.ok(geometry.find(part => part.name.includes('dry moat')).triangles.length > 1000);
    assert.ok(geometry.find(part => part.name.includes('Glacis')).triangles.length > 1000);
    const registry = indexLandmarkRegistries([LANDMARKS]);
    const row = entries.find(entry => entry.id === id);
    for (const lineId of row.lineIds) assert.equal(registry.lines.get('0/' + lineId), id);
    for (const approach of ['esqApproach', 'oliApproach', 'vicApproach']) {
      assert.equal(registry.lines.has('0/' + parts[approach].osm[1]), false);
    }
    const wall = { id: parts.trace.osm[1], cls: ROAD.CITY_WALL, pts: new Float32Array([0, 0, 24, 0]),
      z: new Float32Array([0, 0]), width: 2, flags: 0 };
    const tile = { zone: 0, level: 0, x: 0, y: 0, size: 512, roads: [wall] };
    assert.ok(buildHeritage(tile).meshes.length > 0);
    assert.equal(buildHeritage(tile, { landmarkWallIds: row.lineIds }).meshes, undefined);
  } finally { disposeLandmark(root); }
});

test('Santa Catarina renders its two surveyed buildings and leaves the parade terrace open', () => {
  const id = 'fortaleza-de-santa-catarina';
  const { parts } = layouts[id];
  const registry = indexLandmarkRegistries([LANDMARKS]);
  const root = createLandmark(id, ctx, 0);
  try {
    const elements = partsFor(root);
    assert.ok(elements.some(part => part.name === 'Wedge-shaped coastal enceinte'));
    assert.ok(elements.some(part => part.name === 'Open parade terrace'));
    for (const [role, name] of [['chapel', 'Ermida de Santa Catarina'], ['eastRange', 'East barrack range']]) {
      const part = parts[role];
      const body = elements.find(candidate => candidate.name === name);
      const plan = measure(body.points.map(([x, , z]) => [x, -z]));
      assert.ok(Math.abs(plan.width - part.width) <= .03);
      assert.ok(Math.abs(plan.depth - part.depth) <= .03);
      assert.ok(axisDifference(plan.yaw, part.yaw) < .1);
      assert.equal(matchLandmark(registry, 0, { id: part.osm[1], centroid: [0, 0], tags: {} }), id);
    }
  } finally { disposeLandmark(root); }
});

test('Coastal arches have a genuine opening and all Falésia tiers retain colour bands', () => {
  for (const row of entries) {
    const layout = layouts[row.id];
    if (!layout.rocks?.arch && !layout.gullies) continue;
    for (let tier = 0; tier < 3; tier++) {
      const root = createLandmark(row.id, ctx, tier);
      try {
        if (layout.rocks?.arch) {
          const part = layout.parts.arch;
          const arch = partsFor(root).find(item => item.name === 'Surveyed arch ' + part.osm[1]);
          const yaw = -part.yaw * rad;
          const eye = Math.max(1.7, part.center[2] + 1.7);
          assert.equal(rayHits(arch.triangles, part.center, yaw, 0, eye), false);
          assert.equal(rayHits(arch.triangles, part.center, yaw, 0, layout.rocks.arch[0] - 1.1), true);
          if (layout.rockProfile === 'faceted') {
            const [cx, cz] = part.center;
            const c = Math.cos(yaw), s = Math.sin(yaw);
            const depth = arch.points.map(([x, , z]) => (x - cx) * s + (z - cz) * c);
            const span = Math.max(...depth) - Math.min(...depth);
            assert.ok(span >= 2 && span <= 6, 'The arch is a thin fin at each tier');
            for (const side of [-1, 1]) {
              assert.equal(rayHits(arch.triangles, part.center, yaw, side * 4, eye), true, 'Intact jamb');
            }
          }
        } else {
          assert.ok(layout.gullies.length >= 10);
          const color = root.children[0].geometry.attributes.color.array;
          assert.ok(color.some((value, i) => i % 3 === 2 && value > 1.3));
          assert.ok(color.some((value, i) => i % 3 === 2 && value < .50));
        }
      } finally { disposeLandmark(root); }
    }
  }
});

test('W234 beach eyes stand over the v10 sand with a clear view of the target', t => {
  if (!existsSync('data/tiles-v10/0/0')) return t.skip('Local v10 tiles are absent');
  for (const row of entries) {
    const layout = layouts[row.id];
    const pose = beachEye(row, layout);
    if (!pose) continue;
    const { camera, foot, crest, frameHeight, groundAt, standoff } = pose;
    const [e, n] = project(0, row.lon, row.lat);
    const [east, north] = project(0, camera.lon, camera.lat);
    const x = east - e, z = n - north;
    const beach = layout.rocks ? layout.parts.westBeach : layout.parts.beach;
    assert.ok(pointInPolygon(beach.rings, x, z), camera.name);
    assert.ok(Math.abs(camera.h - groundAt(x, z) - 1.7) < .01, camera.name);
    assert.ok(standoff >= 10 && standoff <= 40, camera.name);
    assert.ok(frameHeight >= .28 && frameHeight <= .38, camera.name);
    for (const [tx, tz, ty] of [foot, crest]) {
      for (let i = 1; i < 10; i++) {
        const t = i / 10;
        const ground = groundAt(x + (tx - x) * t, z + (tz - z) * t);
        assert.ok(camera.h + (ty - camera.h) * t > ground, camera.name + ' terrain clearance');
      }
    }
  }
});
