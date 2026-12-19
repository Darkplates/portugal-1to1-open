import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { tileOf } from '../../shared/geo.js';
import { activeLandmarkApproaches, approachSites, landmarkApproaches, withinLandmarkApproach } from '../../client/ground/bridge-approach-grades.js';
import { remainingAbutmentRepairs } from '../../client/ground/bridge-abutment-r21-data.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { ROAD_LIFT } from '../../client/ground/roads.js';
import { bridgeLineParts } from '../../client/landmarks/bridge-line-profile.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { sourceLines } from './bridge-abutment-plan.mjs';
import { pathLength } from './bridge-contact-inventory.mjs';
import { bridgeRays, measureBridgeMeshes } from './bridge-contact-mesh.mjs';
import { readBridgeTile, screenBridges, tilesForBridge } from './bridge-contact-screen.mjs';
import { clientReader } from './w354-r10-client.mjs';
import views from '../../tools/qa/cameras/polish-w354-r21.json' with { type: 'json' };

const root = 'data/tiles-v10';
const requireBake = { skip: !existsSync(`${root}/manifest.json`) && 'The v10 bake is unavailable' };

test('survey dependent ramp grades stay disabled with older landmark profiles', () => {
  assert.equal(activeLandmarkApproaches(() => undefined).size, 0);
  assert.equal(activeLandmarkApproaches(() => ({ range: [0, 100] })).size, 0);
});

test('every corrected abutment and landmark ramp has an absolute camera', () => {
  validateCameras(views);
  assert.deepEqual(views.map(v => v.name), remainingAbutmentRepairs.map(({ zone, id }) => `w354-r21-bridge-${zone}-${id}`)
    .concat(approachSites.map(({ slug }) => `w354-r21-${slug}`)));
  assert.ok(views.every(v => v.eye === undefined && v.h > v.target.h));
});

test('the repaired native spans meet the mapped approaches and retain their running surfaces', requireBake, t => {
  const sourceLine = sourceLines('data/features-v4');
  const ways = remainingAbutmentRepairs.map(({ zone, id, points }) => {
    const pts = sourceLine(zone, id, ...points[0]);
    assert.ok(pts?.length >= 2, `Source alignment for ${id}`);
    return { zone, id, pts, length: pathLength(pts) };
  });
  const screen = screenBridges({ ways }, root, () => {}, true);
  const { rows } = measureBridgeMeshes(screen, root);
  assert.equal(rows.length, ways.length);
  let contacts = 0;
  for (const { id, joins, step, clearance, mesh } of rows) {
    assert.ok(joins.some(join => join.continuation), `A mapped connection for ${id}`);
    assert.ok(step.m < 0.02 && clearance.m > 4, `Physical joint and useful clearance for ${id}`);
    assert.ok(mesh.tested > 0 && !mesh.unsupported && mesh.max.m < 0.3, `Pavement contact for ${id}`);
    contacts += mesh.tested;
  }
  t.diagnostic(`${contacts} supported pavement and railhead rays on ${rows.length} bridges.`);
});

function grades(tile, parts, id) {
  let max = 0;
  for (const { owner, road } of parts) {
    if (owner) continue;
    for (let i = 1; i < road.z.length; i++) {
      const { pts, z } = road, a = 2 * i - 2, b = 2 * i;
      const span = Math.hypot(pts[b] - pts[a], pts[b + 1] - pts[a + 1]);
      if (span < 0.045 || !withinLandmarkApproach(tile, id, (pts[a] + pts[b]) / 2, (pts[a + 1] + pts[b + 1]) / 2)) continue;
      max = Math.max(max, Math.abs(z[i] - z[i - 1]) / span);
    }
  }
  return max;
}

for (const { slug, ways } of approachSites) test(`${slug} keeps the owned deck and mounts its gentler ramp above the terrain`, requireBake, async t => {
  const read = clientReader();
  const payloads = new Map();
  let before = 0, after = 0, checked = 0, highestTerrain = -Infinity;
  for (const way of ways) for (const key of tilesForBridge(0, landmarkApproaches.get(way))) {
    const tile = readBridgeTile(root, key);
    const roads = tile.roads.filter(road => road.id === way);
    for (const source of roads) {
      const baseline = bridgeLineParts(tile, source);
      const profile = profiledBridgeRoad(tile, source);
      if (!profile) continue;
      const owned = parts => parts.filter(part => part.owner);
      assert.deepEqual(owned(profile.ownershipParts), owned(baseline), `${way} retains the owned coordinates and heights`);
      before = Math.max(before, grades(tile, baseline, way));
      after = Math.max(after, grades(tile, profile.ownershipParts, way));
      if (!payloads.has(key)) payloads.set(key, await read(tile.x, tile.y));
      const { meshes } = payloads.get(key);
      const terrain = meshes.filter(m => m.key === 'gnd.terrain').map(mesh => ({ ...mesh, key: 'gnd.asphalt' }));
      const probes = [];
      for (const { owner, road } of profile.parts) {
        if (owner) continue;
        const { pts, z } = road;
        for (let i = 1; i < z.length; i++) {
          const x = (pts[2 * i - 2] + pts[2 * i]) * 0.5;
          const y = (pts[2 * i - 1] + pts[2 * i + 1]) * 0.5;
          if (!withinLandmarkApproach(tile, way, x, y)) continue;
          if (x < 0.05 || x > tile.size - 0.05 || y < 0.05 || y > tile.size - 0.05) continue;
          probes.push({ x, y, expected: (z[i - 1] + z[i]) * 0.5 + ROAD_LIFT, rail: false });
        }
      }
      bridgeRays(meshes, probes, 0.3);
      for (const probe of probes) {
        assert.ok(Number.isFinite(probe.h), `${way} has running pavement at ${probe.x}, ${probe.y}`);
        const onTerrain = { ...probe, error: undefined, h: undefined };
        bridgeRays(terrain, [onTerrain], Infinity);
        const height = onTerrain.h - probe.h;
        assert.ok(Number.isFinite(height));
        if (height >= 0.025) t.diagnostic(`${way} hillside at ${tile.originX + probe.x}, ${tile.originY + probe.y} is ${height.toFixed(3)} m high`);
        highestTerrain = Math.max(highestTerrain, height);
        checked++;
      }
    }
  }
  t.diagnostic(`Maximum ${(before * 100).toFixed(2)}% to ${(after * 100).toFixed(2)}%. ${checked} pavement rays. Highest terrain relative to pavement ${highestTerrain.toFixed(3)} m.`);
  assert.ok(checked > 3 && before > after && after <= 0.15);
  assert.ok(highestTerrain < 0.025);
});
