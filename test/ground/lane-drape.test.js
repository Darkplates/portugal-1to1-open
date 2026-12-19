import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAreas, buildRoads, buildTerrain, buildWater, terrainSampler } from '../../client/ground/build.js';
import { ROAD_LIFT, SIDEWALK_WIDTH } from '../../client/ground/roads.js';
import { lateralX, lateralY, offsetPolyline } from '../../client/ground/lines.js';
import { hasSidewalk, roadWidth } from '../../client/ground/styles.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { LC, RF, ROAD, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { laneFixture, meshHeight, shots } from './lane-fixtures.mjs';

test('a hillside ribbon meets both faces of each DEM cell; gentle ground, decks and tunnels retain their grade', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.GRASS);
  const { n, heights } = tile.terrain;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    // Cross-slope with a break at a grid line and changes of triangle slope.
    heights[j * n + i] = 100 + j * 1.6 + Math.max(0, j - 20) * 0.6 + ((i + j) % 2) * 0.2;
  }
  const sample = terrainSampler(tile);
  const road = { id: 1, cls: ROAD.RESIDENTIAL, width: 5, surface: SURF.SETT,
    pts: Float32Array.of(10, 78, 16, 79, 24, 81, 32, 82) };
  road.z = Float32Array.from([0, 2, 4, 6], i => sample(road.pts[i], road.pts[i + 1]));
  const opts = { detail: 1 };
  tile.roads = [road];
  buildTerrain(tile, opts);
  const meshes = buildRoads(tile, opts);
  assert.ok(meshes.some(mesh => mesh.laneSurface));
  assert.ok(!meshes.some(mesh => mesh.key === 'gnd.kerb'));
  for (let x = 12; x < 30; x += 0.137) for (let y = 77.5; y < 82.4; y += 0.193) {
    const height = meshHeight(meshes, x, y);
    if (!Number.isFinite(height)) continue;
    assert.ok(Math.abs(height - sampleTerrain(tile.terrain, tile.size, x, y) - ROAD_LIFT) < 0.001);
  }
  for (const extra of [{ layer: 1 }, { flags: RF.BRIDGE }, { flags: RF.TUNNEL }]) {
    const unchanged = buildRoads({ ...tile, roads: [{ ...road, ...extra }] });
    assert.ok(unchanged.every(mesh => !mesh.laneSurface));
    if (extra.flags === RF.TUNNEL) assert.deepEqual(unchanged, []);
  }
  const flat = { ...tile, terrain: { n, heights: new Float32Array(n * n).fill(100) },
    roads: [{ ...road, z: Float32Array.of(100, 100, 100, 100) }] };
  assert.ok(buildRoads(flat).some(mesh => mesh.key === 'gnd.kerb'));
  assert.ok(buildRoads(flat).every(mesh => !mesh.laneSurface));
});

test('a water-class cell over a deep culvert allows draping, while open and unexplained water retain grade', () => {
  const tile = emptyTile(0, 0, 0, 0);
  const { n, heights } = tile.terrain;
  for (let j = 0; j < n; j++) heights.fill(100 + j * 1.6, j * n, (j + 1) * n);
  const sample = terrainSampler(tile);
  const road = { cls: ROAD.PEDESTRIAN, width: 5, pts: [24, 82, 32, 82, 40, 82], z: [132.8, 132.8, 132.8] };
  const stream = { cls: ROAD.STREAM, width: 2, pts: road.pts, z: road.z };
  const culvert = { ...stream, flags: RF.TUNNEL, layer: -1, z: [124, 124, 124] };
  tile.landcover.cls.fill(LC.GRASS);
  tile.landcover.cls.fill(LC.WATER, 20 * 128, 21 * 128);
  for (const waterway of [[], [stream], [{ ...culvert, z: stream.z }]]) {
    assert.ok(buildRoads({ ...tile, roads: [road, ...waterway] }).every(mesh => !mesh.laneSurface));
  }
  const meshes = buildRoads({ ...tile, roads: [road, culvert] });
  assert.ok(meshes.some(mesh => mesh.laneSurface));
  assert.ok(Math.abs(meshHeight(meshes, 30, 80) - sample(30, 80) - ROAD_LIFT) < 0.001);
});

for (const shot of shots.slice(0, 4)) {
  const fixture = laneFixture(shot);
  test(`${shot.name} crossfall and pavement edges`, { skip: !fixture.present && 'The v8 camera tile is unavailable' }, t => {
    const tile = fixture.load();
    const sample = buildTerrain(tile).heightAt;
    const waterways = tile.roads.filter(line => line.cls >= ROAD.RIVER && line.cls <= ROAD.DRAIN);
    const bins = [[], [], [], []];
    let checked = 0, maximum = 0, steepMaximum = 0, previous = 0, steep = 0, steepWay;
    for (const road of tile.roads) {
      if (road.layer || road.flags & (RF.BRIDGE | RF.TUNNEL | RF.TRAM_TRACKS | RF.AREA_EDGE) ||
          road.cls < ROAD.UNCLASSIFIED || road.cls > ROAD.PATH || roadWidth(road, 'road') > 7) continue;
      const half = roadWidth(road, 'road') / 2;
      const left = hasSidewalk(road, 1), right = hasSidewalk(road, -1);
      const { sections } = offsetPolyline(road.pts, road.z, half + (left || right ? SIDEWALK_WIDTH : 0));
      const meshes = buildRoads({ ...tile, roads: [road, ...waterways], areas: [] }).filter(mesh => mesh.key !== 'gnd.kerb');
      for (let i = 1; i < sections.length; i++) {
        const a = sections[i - 1], b = sections[i];
        if (b.distance - a.distance < 0.01) continue;
        for (const u of [0.125, 0.375, 0.625, 0.875]) {
          const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u;
          if (Math.hypot(tile.originX + x - fixture.e, tile.originY + y - fixture.n) > 70) continue;
          const h = a.h + (b.h - a.h) * u;
          const rx = lateralX(a, -half) * (1 - u) + lateralX(b, -half) * u;
          const ry = lateralY(a, -half) * (1 - u) + lateralY(b, -half) * u;
          const lx = lateralX(a, half) * (1 - u) + lateralX(b, half) * u;
          const ly = lateralY(a, half) * (1 - u) + lateralY(b, half) * u;
          const rh = sample(rx, ry), lh = sample(lx, ly);
          const crossfall = Math.abs(rh - lh) / (half * 2);
          bins[crossfall < .1 ? 0 : crossfall < .2 ? 1 : crossfall < .3 ? 2 : 3].push(h + ROAD_LIFT - rh, h + ROAD_LIFT - lh);
          for (const [px, py, ground] of [[rx, ry, rh], [lx, ly, lh]]) {
            // Probe a millimetre inside the Float32 edge so a quantized
            // triangle boundary cannot reject a mathematically on-edge ray.
            const r = Math.hypot(x - px, y - py);
            if (r < 0.01) continue;
            const ex = px + (x - px) / r * .001, ey = py + (y - py) / r * .001;
            const drawn = meshHeight(meshes, ex, ey);
            assert.ok(Number.isFinite(drawn), `road ${road.id} edge at ${px}, ${py}`);
            previous = Math.max(previous, Math.abs(h + ROAD_LIFT - ground));
            const gap = Math.abs(drawn - sample(ex, ey));
            maximum = Math.max(maximum, gap);
            checked++;
            if (crossfall >= .15) {
              if (gap > steepMaximum) {
                steepMaximum = gap;
                steepWay = road.id;
              }
              steep++;
            }
          }
        }
      }
    }
    assert.ok(checked > 200 && steep > 100 && previous > 0.5);
    t.diagnostic(`edge samples ${checked}, steep ${steep}; max absolute gap ${previous.toFixed(3)} → ${maximum.toFixed(3)} m, steep ${steepMaximum.toFixed(3)} m (way ${steepWay})`);
    const summary = bins.map(values => {
      values.sort((a, b) => a - b);
      return values.length ? [values.length, ...[0, .05, .5, .95, 1].map(q => +values[Math.floor(q * (values.length - 1))].toFixed(3))] : [0];
    });
    t.diagnostic(`baseline n, min/p05/p50/p95/max by grade <10%, <20%, <30%, ≥30%: ${JSON.stringify(summary)}`);
    if (shot.name === 'linhares-da-beira-eye') assert.ok(maximum <= 0.3 && steepMaximum <= 0.15);
    if (shot.name === 'piodao-eye') {
      assert.ok(maximum <= 0.25 && steepMaximum <= 0.10);
      // The public build also draws the mapped square over the old maximum.
      const roadAndSquare = [...buildRoads(tile), ...buildAreas(tile)];
      const water = buildWater(tile);
      const x = 122.77238, y = 382.54435;
      assert.ok(Math.abs(meshHeight(roadAndSquare, x, y) - sample(x, y)) <= 0.06);
      assert.equal(meshHeight(water, x, y), -Infinity);
    }
  });
}

test('the Corredoura junction has one continuous pavement surface', t => {
  const fixture = laneFixture(shots[0]);
  if (!fixture.present) return t.skip('The v8 Linhares tile is unavailable');
  const tile = fixture.load();
  const lane = tile.roads.find(road => road.id === 202667218);
  const street = tile.roads.find(road => road.id === 231843394);
  assert.ok(lane && street);
  const laneAlone = buildRoads({ ...tile, roads: [lane] });
  const streetAlone = buildRoads({ ...tile, roads: [street] }).filter(mesh => mesh.key === 'gnd.sett');
  const joined = buildRoads(tile);
  const setts = joined.filter(mesh => mesh.key === 'gnd.sett');
  const otherPaving = joined.filter(mesh => mesh.key === 'gnd.calcada' || mesh.key === 'gnd.asphalt');
  const kerbs = joined.filter(mesh => mesh.key === 'gnd.kerb');
  const ground = buildTerrain(tile).heightAt;
  const [x0, y0] = lane.pts.slice(-2);
  let probes = 0, separateStep = 0, error = 0;
  for (let y = y0 - 3.40; y <= y0 + 4.35; y += 0.2) {
    for (let x = x0 - 4.53; x <= x0 + 4.44; x += 0.2) {
      const a = meshHeight(laneAlone, x, y), b = meshHeight(streetAlone, x, y);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      probes++;
      separateStep = Math.max(separateStep, Math.abs(a - b));
      const height = meshHeight(setts, x, y);
      assert.equal(meshHeight(otherPaving, x, y), -Infinity, 'duplicate pavement at the seam');
      error = Math.max(error, Math.abs(height - ground(x, y) - ROAD_LIFT));
    }
  }
  for (const { positions } of kerbs) for (let i = 0; i < positions.length; i += 3) {
    assert.ok(Math.hypot(positions[i] - x0, positions[i + 2] + y0) > 5, 'vertical kerb in the junction');
  }
  t.diagnostic(`${probes} join probes, separate ribbons ${separateStep.toFixed(3)} m apart; joined error ${error.toFixed(5)} m`);
  assert.ok(probes >= 250 && separateStep > 0.10 && error <= 0.01);
});

test('the five Wave 28 lane cameras are complete', () => {
  assert.equal(validateCameras(shots, { complete: true }).length, 5);
});
