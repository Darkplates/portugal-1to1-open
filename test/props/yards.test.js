import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { obstacleIndex, rectangle } from '../../client/buildings/infill-clearance.js';
import { inPolygon } from '../../client/engine/collision.js';
import { lateralX, lateralY, offsetPolyline } from '../../client/ground/lines.js';
import { SIDEWALK_WIDTH } from '../../client/ground/roads.js';
import { hasSidewalk, roadKind, roadWidth } from '../../client/ground/styles.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { ARCH, LC, PT, ROAD } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { buildProps, buildYardProps } from '../../client/props/build.js';
import { HORTA_DEPTH, HORTA_WIDTH } from '../../client/props/hortas.js';
import { planYardProps, planYardVegetation } from '../../client/props/yards.js';
import { yardFixture, yardTileFixture } from './yard-fixtures.mjs';

function roadDistance(pts, x, y) {
  let nearest = Infinity;
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
    const length2 = dx ** 2 + dy ** 2;
    if (!length2) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2));
    nearest = Math.min(nearest, Math.hypot(ax + t * dx - x, ay + t * dy - y));
  }
  return nearest;
}

for (const name of ['Glória do Ribatejo', 'Ervedosa do Douro', 'Santarém']) {
  test(`${name} yards are deterministic, packed as instances, and clear of mapped and inferred obstacles`, t => {
    const fixture = yardFixture(name);
    if (!fixture) return t.skip('v8 yard control tile is unavailable');
    const { tile, opts } = fixture;
    const plans = planYardVegetation(tile, opts);
    assert.ok(plans.length >= (name === 'Santarém' ? 1 : 8), `${plans.length} yard placements`);
    assert.deepEqual(plans, planYardVegetation(tile, opts));
    assert.deepEqual(planYardVegetation(tile), [], 'an unavailable shared plan leaves the audited centre alone');
    const instances = buildProps(tile, opts).instances;
    const yardBatches = buildYardProps(tile, opts).instances;
    assert.equal(yardBatches.filter(batch => !batch.model.startsWith('horta-'))
      .reduce((sum, batch) => sum + batch.matrices.length / 16, 0), plans.length);
    // High-tier estate courts (batch 125) depend on quality, not on yards: compare without them.
    assert.deepEqual(buildProps(tile, { ...opts, yards: false, quality: undefined }), buildProps(tile));
    const surveyed = opts.neighbours.filter(other =>
      Math.abs(other.x - tile.x) <= 1 && Math.abs(other.y - tile.y) <= 1);
    for (const { model, x, y, z, source } of plans) {
      const owner = opts.infillPlan.find(building => building.id === source);
      if (owner?.userData.yard) assert.ok(inPolygon(owner.userData.yard.ring, [], x, y));
      for (const b of opts.infillPlan) assert.ok(!inPolygon(b.ring, b.holes, x, y));
      for (const other of [tile, ...surveyed]) {
        const px = x + tile.originX - other.originX, py = y + tile.originY - other.originY;
        for (const b of other.buildings) assert.ok(!inPolygon(b.ring, b.holes, px, py));
        for (const { rings } of other.areas) assert.ok(!inPolygon(rings[0], rings.slice(1), px, py));
        for (const road of other.roads) {
          const kind = roadKind(road);
          if (kind) assert.ok(roadDistance(road.pts, px, py) > roadWidth(road, kind) / 2);
        }
      }
      const buffer = instances.find(batch => batch.model === model ||
        model === 'orange' && batch.model === 'orange-laden').matrices;
      assert.ok(buffer.some((value, i) => i % 16 === 12 && value === Math.fround(x) &&
        buffer[i + 1] === Math.fround(z) && buffer[i + 2] === Math.fround(-y)));
    }
    const synthetic = plans.filter(tree => opts.infillPlan.some(building => building.id === tree.source)).length;
    assert.equal(synthetic > 0, name !== 'Santarém');
    t.diagnostic(`${plans.length} placements, ${synthetic} backed by W162 yards, models: ${[...new Set(plans.map(p => p.model))].join(', ')}`);
  });
}

function hortaClearance(tile, { neighbours, infillPlan }) {
  const obstacles = obstacleIndex(tile.size);
  for (const source of [tile, ...neighbours]) {
    const dx = source.originX - tile.originX, dy = source.originY - tile.originY;
    if (Math.abs(dx) > tile.size || Math.abs(dy) > tile.size) continue;
    const move = ring => ring.map((value, i) => value + (i % 2 ? dy : dx));
    for (const { ring, holes } of source.buildings) obstacles.add(move(ring), holes.map(move));
    for (const { rings } of source.areas) obstacles.add(move(rings[0]), rings.slice(1).map(move));
    for (const p of source.points) {
      if (p.kind === PT.TREE) obstacles.add(rectangle(p.x + dx, p.y + dy, 1, 0, 3.2, 3.2).ring);
    }
    for (const road of source.roads) {
      const kind = roadKind(road);
      if (!kind) continue;
      const half = roadWidth(road, kind) / 2 + (kind === 'rail' || kind === 'tram' ? .48 : 0);
      const left = half + (hasSidewalk(road, 1) ? SIDEWALK_WIDTH : 0);
      const right = half + (hasSidewalk(road, -1) ? SIDEWALK_WIDTH : 0);
      const { sections } = offsetPolyline(road.pts, road.z, Math.max(left, right));
      for (let i = 1; i < sections.length; i++) {
        const a = sections[i - 1], b = sections[i];
        obstacles.add(move([lateralX(a, -right), lateralY(a, -right), lateralX(b, -right), lateralY(b, -right),
          lateralX(b, left), lateralY(b, left), lateralX(a, left), lateralY(a, left)]));
      }
    }
  }
  for (const { ring, holes } of infillPlan) obstacles.add(ring, holes);
  for (const tree of planYardVegetation(tile, { neighbours, infillPlan })) {
    const radius = { olive: 2.8, fig: 2.25, ramada: 1.95 }[tree.model] ?? 1.78;
    const depth = tree.model === 'ramada' ? 2.4 : radius * 2;
    obstacles.add(rectangle(tree.x, tree.y, Math.cos(tree.yaw), Math.sin(tree.yaw),
      radius * 2 * tree.scale, depth * tree.scale).ring);
  }
  return obstacles;
}

const isHorta = item => item.model.startsWith('horta-');
const plotBounds = ({ x, y, yaw, scale }) =>
  rectangle(x, y, Math.cos(yaw), Math.sin(yaw), HORTA_WIDTH * scale, HORTA_DEPTH * scale);

test('Glória horta footprints clear buildings, reserved space, roads and both planted and mapped trees', t => {
  const fixture = yardFixture('Glória do Ribatejo');
  if (!fixture) return t.skip('v8 yard control tile is unavailable');
  const { tile, opts } = fixture;
  const entries = planYardProps(tile, opts);
  const plots = entries.filter(isHorta);
  assert.ok(plots.length > 0);
  assert.equal(new Set(plots.map(plot => plot.model)).size, 2);
  assert.deepEqual(planYardProps(tile, opts), entries);
  assert.deepEqual(planYardProps(tile, { ...opts, detail: 0 }), planYardVegetation(tile, opts));
  assert.deepEqual(planYardProps(tile), []);
  const obstacles = hortaClearance(tile, opts);
  const sample = terrainSampler(tile);
  const instances = buildYardProps(tile, opts).instances;
  let recorded = 0;
  for (const plot of plots) {
    const { x, y, z, rise, depthRise } = plot;
    const box = plotBounds(plot);
    assert.ok(!obstacles.conflicts(box), `clear horta footprint for ${plot.source}`);
    obstacles.add(box.ring);
    const owner = opts.infillPlan.find(building => building.id === plot.source);
    if (owner?.userData.yard) {
      recorded++;
      for (let i = 0; i < box.ring.length; i += 2) {
        assert.ok(inPolygon(owner.userData.yard.ring, [], box.ring[i], box.ring[i + 1]));
      }
    }
    const { matrices } = instances.find(batch => batch.model === plot.model);
    const offset = matrices.findIndex((value, i) => i % 16 === 12 && value === Math.fround(x) &&
      matrices[i + 1] === Math.fround(z) && matrices[i + 2] === Math.fround(-y)) - 12;
    assert.ok(offset >= 0);
    assert.equal(matrices[offset + 1], Math.fround(rise));
    assert.equal(matrices[offset + 9], Math.fround(depthRise));
    const halfWidth = HORTA_WIDTH / 2, halfDepth = HORTA_DEPTH / 2;
    for (const [i, j] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      const h = sample(x + i * box.ux * box.u + j * box.uy * box.v, y + i * box.uy * box.u - j * box.ux * box.v);
      assert.ok(Math.abs(h - (z + i * rise * halfWidth + j * depthRise * halfDepth)) <= .121);
    }
  }
  assert.ok(recorded >= 1);
  const reserved = plotBounds(plots[0]);
  const amended = planYardProps(tile, { ...opts, landmarkFootprints: [{ ring: reserved.ring }] }).filter(isHorta);
  assert.ok(amended.length > 0);
  const reservedIndex = obstacleIndex(tile.size);
  reservedIndex.add(reserved.ring);
  for (const plot of amended) assert.ok(!reservedIndex.conflicts(plotBounds(plot)));
});

test('Minho backyards carry instanced ramadas on clear settled land', () => {
  const [x, y] = tileOf(0, ...project(0, -8.386, 41.672));
  const originX = x * 512, originY = y * 512;
  const landcover = { n: 128, cls: new Uint8Array(128 ** 2).fill(LC.RESIDENTIAL) };
  const terrain = { n: 2, heights: new Float32Array(4).fill(50) };
  const roads = [{ id: 1, cls: ROAD.RESIDENTIAL, width: 5, pts: new Float32Array([0, 20, 512, 20]), z: [50, 50] }];
  const tile = { zone: 0, level: 0, x, y, originX, originY, size: 512, terrain, landcover, roads };
  const infillPlan = Array.from({ length: 60 }, (_, i) => {
    const e = 32 + (i % 12) * 13, n = 48 + Math.floor(i / 12) * 26;
    const ring = [e, n, e + 8, n, e + 8, n + 8, e, n + 8];
    const yard = { ring: [e, n + 9, e + 8, n + 9, e + 8, n + 17, e, n + 17], back: 2 };
    return { id: -i - 1, ring, archetype: ARCH.RURAL_HOUSE, userData: { synthetic: true, yard } };
  });
  const options = { infillPlan };
  const plan = planYardVegetation(tile, options);
  const vines = plan.filter(placement => placement.model === 'ramada');
  assert.ok(vines.length >= 2);
  const { matrices } = buildYardProps(tile, options).instances.find(batch => batch.model === 'ramada');
  assert.equal(matrices.length, vines.length * 16);
  for (let i = 5; i < matrices.length; i += 16) {
    assert.ok(1.98 * matrices[i] >= 1.90 && 1.98 * matrices[i] <= 2.06, 'training wire height');
  }
});

test('Soajo and Salir eye-height cameras point at a regional horta with a nearby vine or citrus', t => {
  const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave28-W169.json', import.meta.url)));
  assert.equal(cameras.length, 4);
  for (const [site, family, neighbour] of [
    ['soajo-horta-eye', 'horta-north-canes', 'ramada'],
    ['salir-horta-eye', 'horta-south-canes', 'lemon'],
  ]) {
    const camera = cameras.find(pose => pose.name === site);
    const [east, north] = project(0, camera.lon, camera.lat);
    const fixture = yardTileFixture(...tileOf(0, east, north));
    if (!fixture) return t.skip('v8 camera tiles are unavailable');
    const { tile, opts } = fixture;
    const x = east - tile.originX, y = north - tile.originY;
    assert.ok(Math.abs(camera.h - terrainSampler(tile)(x, y) - 1.65) < .01);
    const entries = planYardProps(tile, opts);
    const targetX = x - Math.sin(camera.yaw) * 5.5;
    const targetY = y + Math.cos(camera.yaw) * 5.5;
    const plot = entries.find(entry => entry.model === family && Math.hypot(entry.x - targetX, entry.y - targetY) < .01);
    assert.ok(plot, site);
    assert.ok(entries.some(entry => entry.model === neighbour && Math.hypot(entry.x - plot.x, entry.y - plot.y) < 8), site);
    for (let distance = 0; distance < 5.5; distance += .25) {
      const rx = x - Math.sin(camera.yaw) * distance, ry = y + Math.cos(camera.yaw) * distance;
      assert.ok(![...tile.buildings, ...opts.infillPlan].some(house => inPolygon(house.ring, house.holes, rx, ry)), site);
    }
  }
});
