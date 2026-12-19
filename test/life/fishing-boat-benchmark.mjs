import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { unproject } from '../../shared/geo.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import * as ground from '../../client/ground/build.js';
import { build } from '../../client/life/build.js';
import { FishingFleet } from '../../client/life/fishing-fleet.js';
import { BOAT_DIMENSIONS, BOAT_STRIDE, BOAT_TYPE } from '../../client/life/fishing-grounds.js';
import { LifeModels } from '../../client/life/models.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { meshHeight } from '../ground/lane-fixtures.mjs';
import { measurePairedRound, percentile, total } from '../shared/paired-timing.mjs';
import { crowdTestThree, patchedProgram, patchedShadowProgram } from './crowd-shader.test.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const root = new URL('../../', import.meta.url);
const tiles = new URL('data/tiles-v10/', root);
const tilePath = (x, y) => new URL(`0/0/${x}/${y}.bin.gz`, tiles);
const readTile = (x, y) => decodeTile(gunzipSync(readFileSync(tilePath(x, y))));

// Coordinates in PT-TM06. The beach views identify a streamed beached boat by seed.
const cameras = [
  { name: 'nazare-fishing-8m', e: -80699, n: -7522, h: 11.2, target: 6710792, floor: 7.7 },
  { name: 'nazare-fishing-30m', e: -80708, n: -7582, h: 12.3, target: 13027492, floor: 7.7 },
  { name: 'peniche-fishing-60m', e: -107058, n: -34259, h: 60, yaw: .03, pitch: -.35 },
  { name: 'sesimbra-fishing-beach-r2', e: -85238, n: -135642, h: 10, target: 15482381, floor: 6 },
  { name: 'olhao-fishing-60m', e: 26475, n: -293425, h: 60, yaw: -1.03, pitch: -.31 },
];

async function getPose({ name, e, n, h, yaw, pitch, target, floor }) {
  const [lon, lat] = unproject(0, e, n);
  const pose = { name, e, n, lat, lon, h, yaw, pitch };
  if (target === undefined) return pose;

  const x = Math.floor(e / 512), y = Math.floor(n / 512), tile = readTile(x, y);
  const key = `0/0/${x}/${y}`;
  await prepareCoast(tile);
  const payload = await buildTilePayload({ zone: 0, level: 0, x, y, key, time: 12.5, quality: 'high' },
    tile, { ground });
  const surfaces = payload.meshes.filter(({ key }) => key.startsWith('gnd.') && key !== 'gnd.water');
  const height = (x0, y0) => meshHeight(surfaces, x0, y0);
  const cameraX = e - tile.originX, cameraY = n - tile.originY;
  const rendered = height(cameraX, cameraY);
  assert.ok(Number.isFinite(rendered) && h - Math.max(rendered, floor) >= 3, `${name} ground clearance`);
  const records = build(tile).data.fishingBoats;
  for (let i = 0; i < (records?.length ?? 0); i += BOAT_STRIDE) {
    const [boatX, boatY, datum, heading, scale, type, seed, beached] = records.subarray(i, i + BOAT_STRIDE);
    if (seed !== target || !beached) continue;
    const { length, draft } = BOAT_DIMENSIONS[type], focus = length * scale * .16;
    const targetX = boatX - Math.sin(heading) * focus, targetY = boatY + Math.cos(heading) * focus;
    const targetH = datum + scale * (draft + (type === BOAT_TYPE.XAVEGA ? 1.04 : .34));
    const de = targetX - cameraX, dn = targetY - cameraY;
    pose.yaw = Math.atan2(-de, dn);
    pose.pitch = Math.atan2(targetH - h, Math.hypot(de, dn));
    let rayClearance = Infinity;
    for (let step = 1; step <= 24; step++) {
      const t = step / 24;
      rayClearance = Math.min(rayClearance, h + (targetH - h) * t - height(cameraX + de * t, cameraY + dn * t));
    }
    assert.ok(rayClearance > .1, `${name} aimed view intersects the beach`);
    pose.audit = { projectedGround: rendered, observedFloor: floor, target,
      horizontalBoatDistance: Math.hypot(boatX - cameraX, boatY - cameraY), rayClearance };
    return pose;
  }
  assert.fail(`${name} has no beached boat with seed ${target}`);
}

async function cpu(revision) {
  const sourceURL = new URL('client/life/build.js', root);
  const source = execFileSync('git', ['show', revision + ':client/life/build.js'], { cwd: root, encoding: 'utf8' });
  const imported = source.replace(/(from ['"])(\.[^'"]+)/g, (_, prefix, spec) => prefix + new URL(spec, sourceURL).href);
  const baseline = (await import('data:text/javascript,' + encodeURIComponent(imported))).build;
  for (const [site, x, y] of [
    ['Ribeira', -79, 319], ['Ribeira das Naus', -171, -208], ['Cais do Sodre', -172, -208],
    ['Gaia', -79, 318], ['Aveiro', -87, 211], ['Nazare fishing beach', -158, -15], ['Peniche', -210, -67],
  ]) {
    const raw = gunzipSync(readFileSync(tilePath(x, y)));
    await prepareCoast(decodeTile(raw));
    const { fishingBoats, ...candidate } = build(decodeTile(raw)).data;
    assert.deepEqual(candidate, baseline(decodeTile(raw)).data, site);
    if (site === 'Peniche' || site === 'Nazare fishing beach') assert.ok(fishingBoats?.length, site);
    const variants = [baseline, build].map(run => ({ freshTile: () => decodeTile(raw), run }));
    const batches = { pairCount: 12, batchSize: 8 };
    const output = [{ wall: [], cpu: [] }, { wall: [], cpu: [] }];
    await measurePairedRound(variants, [{ wall: [], cpu: [] }, { wall: [], cpu: [] }],
      { pairCount: 2, batchSize: batches.batchSize });
    await measurePairedRound(variants, output, batches);
    const [base, next] = output.map(({ wall, cpu }) =>
      [percentile(wall, .5), percentile(wall, .95), total(cpu) / cpu.length, percentile(cpu, .95)]);
    console.log(JSON.stringify({ site, base, candidate: next, ratios: next.map((n, i) => n / base[i]),
      fields: 'wall p50/p95 then pooled thread CPU and batch p95, milliseconds' }));
  }
}

const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
function multiply(a, b) {
  return b.map((_, i) => {
    const column = i - i % 4, row = i % 4;
    return a[row] * b[column] + a[row + 4] * b[column + 1] + a[row + 8] * b[column + 2] + a[row + 12] * b[column + 3];
  });
}
const NDC = Math.tan(67 * Math.PI / 360);
const WIDTH = 2560, HEIGHT = 1440, ASPECT = WIDTH / HEIGHT;
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const sun = [-.52, .78, -.33];
const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;

function projection(pose) {
  const { h, yaw, pitch } = pose;
  const front = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const back = front.map(v => -v), right = [Math.cos(yaw), 0, -Math.sin(yaw)], up = cross(right, front);
  const near = .1, far = 1000;
  const view = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0,
    -h * right[1], -h * up[1], -h * back[1], 1];
  const clip = multiply([1 / (ASPECT * NDC),0,0,0, 0,1 / NDC,0,0, 0,0,(far + near) / (near - far),-1,
    0,0,2 * near * far / (near - far),0], view);
  const visible = (at, radius) => {
    const offset = [at.e - pose.e, at.h + radius * .4 - h, pose.n - at.n];
    const depth = dot(offset, front);
    return depth > -radius && Math.abs(dot(offset, right)) <= depth * NDC * ASPECT + radius &&
      Math.abs(dot(offset, up)) <= depth * NDC + radius;
  };
  return { clip, visible };
}

function packBatch(batch, draws) {
  const { position, color, lifeTint, lifeGlow } = batch.mesh.geometry.attributes;
  const vertex = new Float32Array(position.count * 13);
  const indices = Uint16Array.from({ length: position.count }, (_, i) => i);
  for (let i = 0; i < position.count; i += 3) {
    const a = position.array.subarray(i * 3, i * 3 + 3);
    const b = position.array.subarray(i * 3 + 3, i * 3 + 6);
    const c = position.array.subarray(i * 3 + 6, i * 3 + 9);
    const normal = cross(b.map((v, k) => v - a[k]), c.map((v, k) => v - a[k]));
    const magnitude = Math.hypot(...normal);
    for (let j = i; j < i + 3; j++) {
      vertex.set(position.array.subarray(j * 3, j * 3 + 3), j * 13);
      vertex.set(normal.map(v => v / magnitude), j * 13 + 3);
      vertex.set(color.array.subarray(j * 3, j * 3 + 3).map(linear), j * 13 + 6);
      vertex[j * 13 + 9] = lifeTint.array[j];
      vertex[j * 13 + 10] = lifeGlow.array[j];
    }
  }
  const instances = new Float32Array(draws.length * 38);
  draws.forEach(({ position, yaw, scale }, i) => {
    const [x, h, z] = position, c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale;
    instances.set([c,0,-s,0, 0,scale,0,0, s,0,c,0, x,h,z,1], i * 38);
    instances.set(batch.mesh.instanceColor.array.subarray(i * 3, i * 3 + 3).map(linear), i * 38 + 16);
  });
  return [
    Buffer.from(Int32Array.of(vertex.length, indices.length, draws.length, Number(batch.mesh.castShadow)).buffer),
    Buffer.from(vertex.buffer), Buffer.from(indices.buffer), Buffer.from(instances.buffer),
  ];
}

async function scene(pose, models) {
  const fleet = new FishingFleet();
  const cx = Math.floor(pose.e / 512), cy = Math.floor(pose.n / 512);
  for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) {
    if (!existsSync(tilePath(x, y))) continue;
    const tile = readTile(x, y);
    await prepareCoast(tile);
    fleet.add(`${x}/${y}`, build(tile).data);
  }
  const draws = new Map(), { clip, visible } = projection(pose);
  Object.assign(models.ctx.player, pose);
  models.begin();
  const origin = models.ctx.origin;
  origin.e = pose.e; origin.n = pose.n;
  fleet.submit({ observer: models.observer, putFishingBoat(type, far, at, yaw, scale, seed) {
    models.putFishingBoat(type, far, at, yaw, scale, seed);
    const name = ['xavega', 'seiner', 'bote'][type] + (far ? '@far' : '');
    if (!draws.has(name)) draws.set(name, []);
    draws.get(name).push({ position: origin.local(at.e, at.n, at.h), yaw, scale });
  } }, models.ctx.player, 'high', undefined, visible, 0, 1 / 60);
  models.end();
  const stats = models.stats();
  assert.ok(stats.instances, `${pose.name} cannot see a fishing boat`);
  console.log(JSON.stringify({ view: pose.name, ...stats }));
  // The resident fixture times the colour pass and three shadow submissions.
  const shadowClip = [.005,0,0,0, 0,0,-.005,0, 0,.005,0,0, 0,0,0,1];
  const sheet = candidate => [
    Buffer.from(Int32Array.of(WIDTH, HEIGHT, 1).buffer),
    Buffer.from(Float32Array.from([...identity, ...shadowClip, ...sun]).buffer),
    Buffer.from(Int32Array.of(0, 0, WIDTH, HEIGHT, 1, candidate ? draws.size : 0).buffer),
    Buffer.from(Float32Array.from(clip).buffer),
    ...(candidate ? [...draws].flatMap(([name, list]) => packBatch(models.batches.get(name), list)) : []),
  ];
  return [Buffer.concat(sheet(false)), Buffer.concat(sheet(true))];
}

async function gpu() {
  const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
  if (!['libEGL.dll', 'libGLESv2.dll'].every(file => existsSync(join(angle, file)))) throw new Error('ANGLE DLLs are unavailable');
  const ctx = { THREE: crowdTestThree, scene: new crowdTestThree.Group(), uniforms: {}, services: {},
    player: { zone: 0 }, origin: { local(e, n, h) { return [e - this.e, h, this.n - n]; } } };
  const models = new LifeModels(ctx), directory = mkdtempSync(join(tmpdir(), 'portugal-w239-angle-'));
  const files = [];
  function write(file, data) {
    const path = join(directory, file);
    writeFileSync(path, data);
    files.push(path);
  }
  try {
    const { vert, frag } = patchedProgram(models.batch('xavega').mesh, true);
    // The existing native harness has a vec4 slot for per-vertex custom data.
    write('crowd.vert', vert.replace('attribute float lifeTint; attribute float lifeGlow;',
      'attribute vec4 lifePartData;\n#define lifeTint lifePartData.x\n#define lifeGlow lifePartData.y\n'));
    write('crowd.frag', frag);
    const depth = patchedShadowProgram({ onBeforeCompile() {} });
    write('depth.vert', depth.vert);
    write('depth.frag', depth.frag);
    write('floor.vert', '#version 300 es\nvoid main() { gl_Position = vec4(0.0); }');
    write('floor.frag', '#version 300 es\nprecision highp float; out vec4 pixel; void main() { pixel = vec4(1.0); }');
    const names = [];
    for (const [index, entry] of cameras.entries()) {
      const pose = await getPose(entry), [base, next] = await scene(pose, models);
      if (index >= 3) continue;
      for (const [i, data] of [base, next, next, base].entries()) {
        const name = `gpu-profile-${pose.name}-${i + 1}`;
        write(name + '.bin', data);
        names.push(name);
      }
    }
    const quote = value => "'" + value.replaceAll("'", "''") + "'";
    const harness = fileURLToPath(new URL('../characters/CrowdCapture.cs', import.meta.url));
    const run = `$ErrorActionPreference = 'Stop'; Add-Type -Path ${quote(harness)}; ` +
      `[CrowdCapture]::Run(${quote(angle)}, ${quote(directory)}, @(${names.map(quote).join(', ')}))`;
    console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', run], { encoding: 'utf8', windowsHide: true }).trim());
  } finally {
    models.dispose();
    for (const file of files) unlinkSync(file);
    rmdirSync(directory);
  }
}

if (process.argv[2] === '--cpu') await cpu(process.argv[3] ?? 'bc1b95b');
else if (process.argv[2] === '--gpu') await gpu();
else {
  const report = [];
  for (const entry of cameras.filter(camera => camera.target !== undefined)) {
    const { e, n, audit, ...pose } = await getPose(entry);
    report.push({ ...pose, mode: 'fly', time: 12.5, date: '2026-06-21', weather: 'clear_nortada', wait: 35,
      ...(process.argv[2] === '--pose-audit' ? { audit } : {}) });
  }
  console.log(JSON.stringify(report, null, 2));
}
