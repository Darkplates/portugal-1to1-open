import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { build, MODEL, ROW, STRIDE } from '../../client/landscape/build.js';
import { COVER } from '../../client/landscape/biomes.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const catalogue = modelData();
const nearModels = [MODEL.WHEAT_NEAR, MODEL.MAIZE_NEAR];

function triangles(model, scale) {
  const { positions, parts } = catalogue[model];
  const point = index => scale.map((factor, axis) => factor * positions[index * 3 + axis]);
  return Array.from({ length: positions.length / 9 }, (_, i) => ({
    part: parts[i * 3], points: [point(i * 3), point(i * 3 + 1), point(i * 3 + 2)],
  }));
}

const span = ([a, b]) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const widths = points => points.map((point, i) => span([point, points[(i + 1) % points.length]]));

test('close wheat has 42 crossed stalks with separate narrow ears and blades', t => {
  const crop = triangles(MODEL.WHEAT_NEAR, ROW[COVER.WHEAT].slice(3));
  const count = part => crop.filter(face => face.part === part).length;
  const height = Math.max(...crop.flatMap(({ points }) => points.map(point => point[1])));
  const width = Math.max(...crop.flatMap(({ points }) => widths(points)));
  assert.equal(count(0) / 2, 42);
  assert.equal(count(1), 42);
  assert.equal(count(2) / 2, 42);
  assert.ok(width < 0.15 && height >= 0.7 && height <= 1.0);
  assert.equal(catalogue[MODEL.CROP].tris, 18);
  t.diagnostic(`Wheat: 42 plants, ${crop.length} triangles, maximum horizontal edge ${width.toFixed(3)} m, height ${height.toFixed(3)} m`);
});

test('close maize has nine tall stalks, 45 narrow leaves and tassels', t => {
  const crop = triangles(MODEL.MAIZE_NEAR, ROW[COVER.CORN].slice(3));
  const leaves = crop.filter(face => face.part === 1);
  // Every leaf is two folded pairs of triangles with the outer edges on its third and second vertices.
  const leafWidths = leaves.filter((_, i) => i % 4 === 0).map(({ points }, i) =>
    span([points[2], leaves[i * 4 + 1].points[1]]));
  const height = Math.max(...crop.flatMap(({ points }) => points.map(point => point[1])));
  assert.equal(crop.filter(face => face.part === 0).length / 2, 9);
  assert.equal(crop.filter(face => face.part === 2).length / 2, 9);
  assert.equal(leafWidths.length, 45);
  assert.ok(leafWidths.every(width => width > 0.08 && width < 0.15));
  assert.ok(height > 1.75 && height < 2.10);
  t.diagnostic(`Maize: 9 plants, ${crop.length} triangles, leaf width ${Math.max(...leafWidths).toFixed(3)} m, height ${height.toFixed(3)} m`);
});

test('wheat and maize upgrades share the triangle cap and retain coarse rice and distant crops', () => {
  const values = [];
  const add = (kind, x, n) => values.push(x, 0, -n, 0, ...ROW[kind].slice(3), kind, 0.25, 0);
  add(COVER.RICE, 2, 0);
  add(COVER.CORN, 2, 2);
  add(COVER.WHEAT, 1, 0);
  add(COVER.WHEAT, 60, 0);
  for (let i = 0; i < 250; i++) add(COVER.WHEAT, 4 + i % 16, 5 + Math.floor(i / 16));
  const tile = { zone: 0, originX: 0, originY: 0, size: 512,
    groups: [{ model: MODEL.CROP, values: Float32Array.from(values) }] };
  const observer = { zone: 0, e: 0, n: 0, h: 1.7 };
  for (const [name, { budget }] of Object.entries(QUALITY)) {
    const plan = planScatter([tile], observer, name, catalogue);
    assert.equal(plan.count, values.length / STRIDE);
    assert.ok(plan.groups[MODEL.WHEAT_NEAR].length > 0);
    assert.equal(plan.groups[MODEL.MAIZE_NEAR].length, 1);
    assert.ok(plan.groups[MODEL.CROP].some(item => item.x === 60));
    assert.ok(plan.groups[MODEL.CROP].some(item => item.values[item.i + 7] === COVER.RICE));
    assert.ok(plan.triangles <= budget);
    assert.ok(plan.triangles - plan.count * 18 <= budget * 0.20);
    assert.equal(plan.triangles, plan.groups.reduce((sum, group, id) => sum + group.length * catalogue[id].tris, 0));
  }
});

for (const [name, lat, lon, h] of [['Ourique', 37.65000, -8.21993, 196], ['São Jacinto', 40.66973, -8.72968, 4]]) {
  const [e, n] = project(0, lon, lat);
  const [tx, ty] = tileOf(0, e, n);
  const file = (x, y) => new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`, import.meta.url);
  test(`High scatter selects close wheat at ${name} and retains the distant model`, {
    skip: !existsSync(file(tx, ty)) && 'v10 crop tile is unavailable',
  }, t => {
    const entries = [];
    for (let x = tx - 2; x <= tx + 2; x++) for (let y = ty - 2; y <= ty + 2; y++) {
      const path = file(x, y);
      if (existsSync(path)) entries.push(build(decodeTile(gunzipSync(readFileSync(path))), { quality: 'high' }).data);
    }
    const observer = { zone: 0, e, n, h };
    const baseline = planScatter(entries, observer, 'high', catalogue.slice(0, MODEL.WHEAT_NEAR));
    const plan = planScatter(entries, observer, 'high', catalogue);
    const upgrades = nearModels.flatMap(model => plan.groups[model]);
    const wheat = plan.groups[MODEL.WHEAT_NEAR];
    const forward = wheat.filter(item => {
      const east = item.x - e, north = item.n - n, yaw = 4;
      return -Math.sin(yaw) * east + Math.cos(yaw) * north > Math.SQRT1_2 * Math.hypot(east, north);
    });
    assert.ok(forward.length >= 15, `${name}: nearby forward wheat`);
    assert.ok(plan.groups[MODEL.CROP].some(item => Math.hypot(item.x - e, item.n - n) > 40));
    assert.ok(plan.triangles <= QUALITY.high.budget);
    assert.ok(plan.draws <= baseline.draws + 2);
    const premium = upgrades.reduce((sum, item) => sum + catalogue[item.model].tris - catalogue[MODEL.CROP].tris, 0);
    assert.ok(premium <= QUALITY.high.budget * 0.20);
    assert.ok(wheat.every(item => Math.hypot(item.x - e, item.n - n, item.h - h) <= 40));
    t.diagnostic(`${name}: ${forward.length} forward/${wheat.length} close wheat clusters, ${premium} detail triangles; ` +
      `scene ${baseline.triangles} → ${plan.triangles} triangles, ${baseline.count} → ${plan.count} instances, ${baseline.draws} → ${plan.draws} draws`);
  });
}
