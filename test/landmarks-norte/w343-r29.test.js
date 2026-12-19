import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { buildRoads, ROAD_LIFT } from '../../client/ground/roads.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { build as buildNorte } from '../../client/landmarks/norte/build.js';
import { project } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { bridgeRays } from '../ground/bridge-contact-mesh.mjs';
import { readBridgeTile } from '../ground/bridge-contact-screen.mjs';
import { auditNorte } from './w343-r28-audit.mjs';

const v10 = 'data/tiles-v10';
const v11 = 'data/tiles-v11';
const needs = tiles => ({ skip: !existsSync(tiles + '/manifest.json') && 'The terrain bake is unavailable' });
const joins = [
  // Amarante now uses the extended W354 approaches checked in Round 31.
  ['0/57/322', 93750325, 1456577777, 63.17, .33],
];

test('Norte bridge approaches join the existing OSM nodes on the same pavement and collision grade',
  needs(v10), () => {
    for (const [key, way, join, height, maxGrade] of joins) {
      const tile = readBridgeTile(v10, key);
      const [deck, approach] = [way, join].map(id => tile.roads.find(road => road.id === id));
      const original = [...approach.z];
      const { parts, road } = profiledBridgeRoad(tile, approach);
      const ramps = parts.filter(part => part.graded);
      assert.equal(ramps.length, 1, String(join));
      assert.ok(parts.every(part => !part.owner), String(join));
      assert.deepEqual([...approach.z], original);
      const shared = [];
      for (let i = 0; i < road.z.length; i++) {
        for (let j = 0; j < deck.z.length; j++) {
          if (road.pts[2 * i] === deck.pts[2 * j] && road.pts[2 * i + 1] === deck.pts[2 * j + 1]) {
            shared.push([road.pts[2 * i], road.pts[2 * i + 1], road.z[i] + ROAD_LIFT]);
          }
        }
      }
      assert.equal(shared.length, 1);
      assert.ok(Math.abs(shared[0][2] - height) < .01, String(join));
      const [x, y] = shared[0];
      const isolated = { ...tile, roads: [deck, approach] };
      const collision = buildNorte(isolated).data.decks;
      const ownedDecks = collision.filter(part => part.boarding);
      assert.ok(ownedDecks.length && ownedDecks.every(part => part.width <= 6), String(way));
      const levels = collision.flatMap(({ pts, z }) => Array.from(z)
        .filter((_, i) => Math.hypot(pts[2 * i] - x, pts[2 * i + 1] - y) < .02));
      assert.ok(levels.length >= 2 && levels.every(h => Math.abs(h - height) < .01), String(join));

      const probes = [];
      for (const { road: { pts, z } } of ramps) {
        for (let i = 1; i < z.length; i++) {
          const dx = pts[2 * i] - pts[2 * i - 2], dy = pts[2 * i + 1] - pts[2 * i - 1];
          const length = Math.hypot(dx, dy);
          if (length < .03) continue;
          assert.ok(Math.abs(z[i] - z[i - 1]) / length <= maxGrade, String(join));
          probes.push({
            x: pts[2 * i] - dx / 2, y: pts[2 * i + 1] - dy / 2,
            expected: (z[i - 1] + z[i]) / 2 + ROAD_LIFT, rail: false,
          });
        }
      }
      const strips = buildRoads({ ...tile, roads: [approach] }, { detail: 1, quality: 'high' });
      bridgeRays(strips, probes, .08);
      assert.ok(probes.length && probes.every(p => p.error < .08), JSON.stringify({ join, probes }));
    }
  });

test('the three buried plinths have ground contact on the exposed side in all LODs', needs(v11), () => {
  const depths = new Map([
    ['mercado-ferreira-borges', -5.62],
    ['hospital-de-santo-antonio', -2.21],
    ['congregados-porto', -6.44],
  ]);
  const world = createWorld(tileReader(v11));
  const results = auditNorte(world, new Set(depths.keys()));
  for (const [id, depth] of depths) {
    assert.equal(results[id].length, 3);
    for (const { bases } of results[id]) {
      assert.equal(bases.above, 0, id);
      assert.equal(bases.span, 0, id);
      assert.ok(bases.deepest.max < -1.60, id);
      assert.ok(Math.abs(bases.deepest.min - depth) < .02, id);
    }
  }
});

test('both side views use absolute altitude and clear the rendered L0 terrain', needs(v11), () => {
  const url = new URL('../../tools/qa/cameras/polish-w343-r29.json', import.meta.url);
  const shots = JSON.parse(readFileSync(url, 'utf8'));
  assert.deepEqual(shots.map(shot => shot.name), ['r29-ponte-sao-goncalo', 'r29-ponte-metalica-da-regua']);
  const world = createWorld(tileReader(v11));
  for (const shot of shots) {
    const [e, n] = project(0, shot.lon, shot.lat);
    const [x, y] = project(0, shot.target.lon, shot.target.lat);
    const distance = Math.hypot(x - e, y - n);
    assert.ok(distance >= 80 && distance <= 200, shot.name);
    assert.ok(Number.isFinite(shot.h) && shot.eye === undefined, shot.name);
    assert.equal(checkPose(world, shot).before.bad, false, shot.name);
  }
});
