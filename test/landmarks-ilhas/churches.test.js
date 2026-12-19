import { footprint } from './w346-footprint.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { grounding } from '../../client/landmarks/ilhas/w221-survey.js';
import { collectSurvey, ids, renderSurvey } from '../../client/landmarks/ilhas/w221-survey.mjs';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
import { adapter as THREE, bounds3, measurePlan, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { heightOn, islandMetrics } from './evidence.mjs';

const [seb, angra, monte] = ids;
const high = { THREE, settings: { quality: 'high' } };
const controls = {
  [seb]: { meters: [200, 600], triangles: [22000, 6500, 2000], draws: 28 },
  [angra]: { meters: [200, 600], triangles: [24000, 7000, 2000], draws: 28 },
  [monte]: { meters: [180, 520], triangles: [18000, 5000, 1500], draws: 24 },
};

function useModel(id, callback, ctx = high, tier) {
  const model = createLandmark(id, ctx, tier);
  try { return callback(model); } finally { disposeLandmark(model); }
}

function nearNamed(parts, name) {
  return parts.filter(part => part.name === name);
}

test('Island church LOD budgets, material reuse, height and hysteresis across presets', () => {
  const scales = { low: .60, medium: .80, high: 1, ultra: 1.10 };
  for (const id of ids) {
    const record = LANDMARKS.find(entry => entry.id === id);
    const { meters, triangles, draws } = controls[id];
    for (const [quality, scale] of Object.entries(scales)) {
      useModel(id, root => {
        assert.ok(root.isLOD);
        assert.equal(root.rotation.y, 0);
        assert.deepEqual(root.levels.map(({ distance, hysteresis }) => [distance, hysteresis]),
          [[0, 0], ...meters.map(distance => [distance * scale, .10])]);
        const sharedMaterials = new Map();
        for (const [index, { object }] of root.levels.entries()) {
          assert.equal(object.rotation.y, 0);
          const stats = meshStats(object);
          assert.ok(stats.triangles <= triangles[index]);
          assert.ok(index !== 0 || stats.draws <= draws);
          const box = bounds3(partsFor(object, false));
          assert.ok(Math.abs(box.top / record.heightM - 1) <= .10);
          object.traverse(mesh => {
            if (!mesh.isMesh) return;
            const previous = sharedMaterials.get(mesh.material.name);
            if (previous) assert.equal(previous, mesh.material);
            sharedMaterials.set(mesh.material.name, mesh.material);
          });
        }
        assert.ok(sharedMaterials.size <= (id === monte ? 5 : 4));
        const camera = new THREE.Object3D();
        camera.zoom = 1;
        root.updateMatrixWorld(true);
        const visit = (distance, expected) => {
          camera.position.z = distance;
          camera.updateMatrixWorld(true);
          root.update(camera);
          assert.equal(root.getCurrentLevel(), expected);
          assert.deepEqual(root.levels.map(({ object }) => object.visible), [0, 1, 2].map(n => n === expected));
        };
        const [middle, far] = meters.map(distance => distance * scale);
        visit(middle * .96, 0);
        visit(middle * 1.01, 1);
        visit(far * 1.01, 2);
        visit(far * .95, 2);
        visit(far * .89, 1);
        visit(middle * .95, 1);
        visit(middle * .89, 0);
      }, { THREE, settings: { quality } });
    }
    assert.throws(() => createLandmark(id, high, 3), RangeError);
  }
});

test('São Sebastião keeps the surveyed frame, with its west front and the current south tower', () => {
  useModel(seb, root => {
    const parts = partsFor(root);
    const { rotationDeg, osmIds } = LANDMARKS.find(record => record.id === seb);
    assert.equal(rotationDeg, -15.68763);
    assert.deepEqual(osmIds, [784011667]);
    for (const name of ['facade: main portal crown', 'facade: rose', 'facade: gable']) {
      const feature = nearNamed(parts, name);
      assert.equal(feature.length, 1);
      assert.ok(feature[0].points.every(([x]) => Math.abs(x + 25.63) < 1));
      assert.ok(Math.abs(bounds3(feature).z - 1.5) <= .01);
    }
    const roof = name => parts.filter(part => part.name === name && part.material.endsWith('.tile'));
    assert.ok(bounds3(roof('body: chancel')).top < bounds3(roof('body: nave')).top - 4);
    const [tower] = nearNamed(parts, 'tower: shaft');
    assert.ok(tower.points.every(([x, , z]) => z > 10.77 && x < -14.15));
    assert.equal(nearNamed(parts, 'clock: dial').length, 4);
    assert.ok(islandMetrics(seb, parts, grounding[seb], { bounds3, measurePlan }).plans.body.iou >= .85);
  });
});

function distanceToRing(x, z, outline) {
  return Math.min(...outline.map(([a, b], i) => {
    const [c, d] = outline[(i + 1) % outline.length], dx = c - a, dz = d - b;
    const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a - t * dx, z - b - t * dz);
  }));
}

test('Angra has two grounded towers, one clock and three open passages into the galilee', () => {
  const { rings } = layouts[angra].parts[0];
  useModel(angra, root => {
    for (const level of root.levels.slice(0, 2)) {
      const parts = partsFor(level.object, false);
      const towers = [...nearNamed(parts, 'tower: shaft'), ...nearNamed(parts, 'tower: cap')];
      assert.equal(towers.length, 4);
      assert.ok(towers.every(part => part.points.every(([x, , z]) =>
        pointInPolygon(rings, x, z) || distanceToRing(x, z, rings[0]) <= .30)));
      const remaining = parts.filter(part => part.name !== 'front sill');
      assert.ok(remaining.every(part => part.points.every(([, , z]) => z <= 34.30)));
      assert.equal(nearNamed(parts, 'clock: dial').length, 1);
      const sideRays = remaining.map(({ triangles }) => ({
        triangles: triangles?.map(triangle => triangle.map(([x, y, z]) => [x, z, y])),
      }));
      for (const x of [-4.6, .985, 6.6]) {
        assert.ok(heightOn(sideRays, x, 0) < 31, 'A low ray should reach the back wall');
        assert.ok(heightOn(sideRays, x, 5) > 32, 'An upper ray should hit the arch');
      }
      const metrics = islandMetrics(angra, parts, grounding[angra], { bounds3, measurePlan });
      assert.ok(metrics.towerAxisOffsetM <= .30);
      assert.ok(metrics.plans.body.iou >= .85);
    }
  });
});

test('All tiers seat their fronts to v7, including the Monte adro and 68-riser stair', () => {
  for (const id of ids) useModel(id, root => {
    for (const [index, { object }] of root.levels.entries()) {
      const parts = partsFor(object, false);
      const metrics = islandMetrics(id, parts, grounding[id], { bounds3, measurePlan });
      assert.ok(metrics.maxFrontSillErrorM !== null && metrics.maxFrontSillErrorM <= .30);
      if (id !== monte) continue;
      assert.ok(metrics.towerAxisOffsetM <= .30);
      if (index < 2) {
        const [clock] = nearNamed(parts, 'clock: dial');
        assert.ok(bounds3([clock]).x > 0, 'Monte clock is on the eastern tower');
      }
      const { stair } = metrics.plans;
      for (const point of [stair.foot, stair.head]) assert.ok(Math.abs(point.deltaM) <= .30);
      assert.ok(Math.abs(stair.adroToStairDeltaM) <= .30);
      const [walk] = nearNamed(parts, 'stair: walk');
      const risers = walk.triangles.filter(face => face.every(p => p[2] === face[0][2]));
      assert.equal(risers.length / 2, index < 2 ? 68 : 0);
      const [headX, headZ] = grounding[monte].stair.at(-1);
      assert.ok(Number.isFinite(heightOn(nearNamed(parts, 'adro: walk'), headX, headZ)));
    }
  });
});

test('Church datum compensates for the supplied streamed anchor without rotating or moving the root', () => {
  useModel(monte, root => {
    assert.equal(root.position.y, 0);
    assert.equal(root.levels[0].object.position.y, -2);
    assert.ok(root.levels.every(({ object }) => object.position.y === -2));
  }, { ...high, groundZ: grounding[monte].anchorM + 2 });
});

test('Machico keeps its surveyed High bounds across all three tiers', () => {
  useModel('igreja-matriz-de-machico', root => {
    assert.equal(root.levels.length, 3);
    assert.ok(meshStats(root).triangles <= 2466 * 1.30);
    for (const { object } of root.levels) {
      const { minX, minY, maxX, maxY, bottom, top } = bounds3(partsFor(object, false));
      assert.deepEqual([minX, minY, maxX, maxY, bottom, top].map(x => Number(x.toFixed(3))),
        [-19.760, -12.790, 19.760, 12.800, -.450, 25.000]);
    }
  });
});

const terrain = new URL('../../data/terrain-v7/', import.meta.url);
test('Checked-in grounding data matches a fresh terrain-v7 survey byte for byte',
  { skip: !existsSync(terrain) && 'terrain-v7 is absent' }, () => {
    const file = new URL('../../client/landmarks/ilhas/w221-survey.js', import.meta.url);
    assert.equal(renderSurvey(collectSurvey()), readFileSync(file, 'utf8'));
  });

// These are the existing sampled approaches, separate from the enclosed
// building rings. All coordinates are local to the same landmark.
test('Stone inlays and lights remain inside the original sampled approaches', () => {
  for(const id of ids) {
    const {frontM,stairEdges,stair}=grounding[id];
    const front=frontM.map(([x,z])=>[x,z]);
    const back=id===monte
      ? stairEdges.at(-1).map(x=>[x,stair.at(-1)[1]])
      : front.map(([x,z])=>id===seb ? [x-1.12,z] : [x,z+2.15]);
    const contains=footprint([...front,...back.reverse()]);
    for(const quality of ['low','high']) {
      const ctx={THREE,settings:{quality}};
      useModel(id,root=>{
        for(const [tier,{object}] of root.levels.entries()) {
          const approach=group=>group.children.filter(mesh=>mesh.name===(id===monte ? 'adro: walk' : 'front sill'));
          const meshes=approach(object);
          assert.ok(meshes.length);
          const samples=group=>approach(group).map(mesh=>{
            const {position,color}=mesh.geometry.attributes;
            return [mesh.material.name,position.array,color?.array];
          });
          useModel(id,copy=>assert.deepEqual(samples(copy.children[0]),samples(object)),ctx,tier);
          for(const mesh of meshes) {
            const {position,color}=mesh.geometry.attributes, p=position.array;
            for(let i=0;i<p.length;i+=9) {
              const points=[i,i+3,i+6].map(k=>[p[k],p[k+2]]);
              assert.ok(contains(points),id+' '+JSON.stringify(points));
            }
            if(id===monte && tier<2) {
              assert.equal(color.count,position.count);
              const palette=new Set();
              for(let i=0;i<color.array.length;i+=3) palette.add(color.array[i]);
              assert.equal(palette.size,quality==='high' && !tier ? 3 : 2);
            }
          }
          if(id!==monte && !tier) assert.deepEqual(new Set(meshes.map(m=>m.material.name.split('.').at(-1))),new Set(['basalt','white']));
        }
      },ctx);
    }
  }
});
