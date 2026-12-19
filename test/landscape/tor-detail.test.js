import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { project, tileOf } from '../../shared/geo.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL, MONSANTO_TOR_NEAR_MODELS, STRIDE, UPLAND_TOR_MODELS,
  UPLAND_TOR_NEAR_MODELS } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { TOR_LOD } from '../../client/landscape/tor-detail.js';
import { torJointDepth, torJointPhases } from '../../client/landscape/tor-material.js';
import { readTorTiles } from '../../client/landscape/tor-audit.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

const catalogue = modelData();
const original = catalogue[MODEL.TOR];
const detail = catalogue[MODEL.TOR_NEAR];
const vec = (array, index) => array.subarray(index, index + 3);
const diff = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const length = a => Math.hypot(...a);
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (length(a) * length(b))))) * 180 / Math.PI;
const doubledArea = (a, b, c) => {
  const [x, y, z] = diff(b, a), [u, v, w] = diff(c, a);
  return Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u);
};

function crease(shape) {
  const corners = new Map();
  let max = 0;
  for (let i = 0; i < shape.positions.length; i += 3) {
    const key = vec(shape.positions, i).join(',');
    const normal = vec(shape.normals, i), previous = corners.get(key);
    if (previous) max = Math.max(max, angle(normal, previous));
    else corners.set(key, normal);
  }
  return max;
}

test('tor morph keeps smooth normals and reproduces every original face at zero blend', t => {
  assert.equal(original.tris, 80);
  assert.equal(detail.tris, 304);
  const maxFarCrease = crease(original), maxNearCrease = crease(detail);
  let edgeBend = 0, movement = 0, centreError = 0;
  for (let i = 0, j = 0; i < original.positions.length; i += 9) {
    const [a, b, c] = [vec(original.positions, i), vec(original.positions, i + 3), vec(original.positions, i + 6)];
    const [x, y, z] = diff(b, a), [u, v, w] = diff(c, a);
    const normal = [y * w - z * v, z * u - x * w, x * v - y * u];
    let area = 0;
    const end = j + (a[1] === 0 && b[1] === 0 && c[1] === 0 ? 18 : 36);
    for (; j < end; j += 9) {
      const points = [0, 3, 6].map(k => vec(detail.torBase, j + k));
      area += doubledArea(...points);
      for (const k of [0, 3, 6]) {
        const at = j + k;
        centreError = Math.max(centreError, Math.abs(dot(diff(vec(detail.torBase, at), a), normal)));
        assert.deepEqual(vec(detail.colors, at), vec(original.colors, i));
        assert.ok(Math.abs(length(vec(detail.normals, at)) - 1) < 1e-6);
        movement = Math.max(movement, length(diff(vec(detail.positions, at), vec(detail.torBase, at))));
      }
      assert.ok(doubledArea(...[0, 3, 6].map(k => vec(detail.positions, j + k))) > 0.0001);
      edgeBend = Math.max(edgeBend, angle(vec(detail.normals, j), vec(detail.normals, j + 3)));
    }
    assert.ok(Math.abs(area - doubledArea(a, b, c)) < 1e-6);
  }
  t.diagnostic(`Maximum crease ${maxFarCrease.toFixed(1)}° → ${maxNearCrease.toFixed(3)}°, within-face normal change ${edgeBend.toFixed(1)}°, normalized displacement ≤ ${movement.toFixed(3)}`);
  assert.ok(maxFarCrease < 0.01 && maxNearCrease < 0.01 && edgeBend > 15);
  assert.ok(centreError < 1e-6 && movement > 0.025 && movement < 0.12);
});

test('tor plan switches topology beyond the smooth morph even with a stale anchor', () => {
  const values = Float32Array.of(64, 15, -64, 0, 16, 10, 14, 0, 0.35, 0);
  const entry = { zone: 0, size: 512, originX: 0, originY: 0, groups: [{ model: MODEL.TOR, values }] };
  const distance = TOR_LOD.fadeEnd + TOR_LOD.anchorStep;
  const observer = { zone: 0, e: 64 + distance, n: 64, h: 20 };
  for (const name of Object.keys(QUALITY)) {
    const far = planScatter([entry], observer, name, catalogue);
    const prefetched = planScatter([entry], { ...observer, e: observer.e - 0.01 }, name, catalogue);
    assert.equal(far.groups[MODEL.TOR].length, 1);
    assert.equal(prefetched.groups[MODEL.TOR_NEAR].length, 1);
    assert.equal(prefetched.draws, far.draws);
  }
});

test('curved sheeting and independent upright fractures recess the finish and filter at distance', t => {
  const seed = 0.28;
  const sheetHeight = x => 2.5 - torJointPhases([x, 2.5, 0], seed)[0];
  const middle = sheetHeight(0), left = sheetHeight(-4), right = sheetHeight(4);
  const curvature = Math.abs(left + right - 2 * middle) / 16;
  const sheet = [0, middle, 0];
  const uprightX = -torJointPhases([0, 3.2, 0], seed)[1] / 0.76;
  const upright = [uprightX, 3.2, 0];
  const depth = point => torJointDepth(point, seed, 0.7, 0.6, 0.02);
  assert.ok(curvature > 0.04 && curvature < 0.07);
  assert.ok(depth(sheet) > 0.02 && depth(upright) > 0.02);
  assert.ok(depth([0.6, middle + 0.4, 0.0]) < 0.001);
  assert.equal(torJointDepth(upright, seed, 0.7, 0.6, 0.25), 0);
  t.diagnostic(`Sheeting curvature ${curvature.toFixed(3)} m⁻¹, both fracture beds ${(1000 * depth(sheet)).toFixed(0)} mm deep at a 20 mm footprint`);
});

const camerasURL = new URL('../../tools/qa/cameras/', import.meta.url);
const readCameras = name => JSON.parse(readFileSync(new URL(name + '.json', camerasURL), 'utf8'));

test('v8 granite cameras compare scatter budgets and frame each near tor from eye height', {
  skip: !existsSync(new URL('../../data/tiles-v8/manifest.json', import.meta.url)) && 'The v8 bake is unavailable',
}, t => {
  const updated = JSON.parse(readFileSync(new URL('./hero-cameras.json', import.meta.url), 'utf8'));
  const cameras = validateCameras(readCameras('wave24-W153').map(camera => camera.name.endsWith('-eye') ?
    updated.find(shot => shot.name === camera.name) : camera), { complete: true });
  const national = readCameras('tour-national');
  const far = catalogue.slice();
  for (const model of [...MONSANTO_TOR_NEAR_MODELS, MODEL.GRANITE_BOULDER_NEAR, ...UPLAND_TOR_NEAR_MODELS]) far[model] = undefined;
  assert.equal(cameras.length, 4);
  for (const camera of cameras) {
    const [e, n] = project(0, camera.lon, camera.lat);
    const tiles = readTorTiles(8, e, n);
    const entries = tiles.map(tile => build(tile).data).filter(Boolean);
    const observer = { zone: 0, e, n, h: camera.h };
    const before = planScatter(entries, observer, 'high', far);
    const after = planScatter(entries, observer, 'high', catalogue);
    const near = [...MONSANTO_TOR_NEAR_MODELS, ...UPLAND_TOR_NEAR_MODELS].flatMap(model => after.groups[model]);
    t.diagnostic(`${camera.name}: ${before.draws} → ${after.draws} draws, ${before.triangles} → ${after.triangles} triangles, ${near.length} detailed rocks`);
    assert.ok(after.draws <= before.draws + (camera.name.startsWith('monsanto') ? MONSANTO_TOR_NEAR_MODELS.length : 5));
    assert.ok(after.triangles <= QUALITY.high.budget);
    if (!camera.name.endsWith('-eye')) {
      assert.deepEqual(camera, national.find(shot => shot.name === camera.name));
      assert.equal(near.length, 0);
      assert.equal(after.triangles, before.triangles);
      continue;
    }
    const [tx, ty] = tileOf(0, e, n);
    const tile = tiles.find(tile => tile.x === tx && tile.y === ty);
    assert.ok(Math.abs(camera.h - terrainSampler(tile)(e - tile.originX, n - tile.originY) - 1.75) < 0.01);
    assert.ok(near.length > 0);
    const rocks = entries.flatMap(tile => tile.groups.filter(group =>
      group.model === MODEL.TOR || UPLAND_TOR_MODELS.includes(group.model)).flatMap(({ values }) =>
      Array.from({ length: values.length / STRIDE }, (_, j) => {
        const i = j * STRIDE;
        const x = tile.originX + values[i] - e, z = tile.originY - values[i + 2] - n;
        return Math.hypot(x, z) - 0.5 * Math.max(values[i + 4], values[i + 6]);
      })));
    assert.ok(Math.min(...rocks) > 2);
    const framed = near.find(({ h, x, n: north, values, i }) => {
      const azimuth = Math.atan2(e - x, north - n);
      const bearingOffset = Math.abs(Math.atan2(Math.sin(camera.yaw - azimuth), Math.cos(camera.yaw - azimuth)));
      const range = Math.hypot(x - e, north - n);
      const elevation = Math.atan2(h + values[i + 5] * 0.5 - camera.h, range);
      return range <= TOR_LOD.full && bearingOffset <= 0.3 && Math.abs(elevation - camera.pitch) < 0.2;
    });
    assert.ok(framed, 'a detailed tor is framed by the eye camera');
  }
});
