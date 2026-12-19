import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { styleAt } from '../../shared/regions.js';
import { waterSites } from '../../client/decor/water-sites.js';
import * as ground from '../../client/ground/build.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { planFishingBoats } from '../../client/life/fishing-boats.js';
import { LifeModels } from '../../client/life/models.js';
import { ANIMAL, BEACH, OUTDOOR_STRIDE } from '../../client/life/outdoor-layout.js';
import { planOutdoorLife } from '../../client/life/outdoor-placement.js';
import { beachTurnout, OutdoorLife } from '../../client/life/outdoor-runtime.js';
import { activityCells } from '../../client/life/trail-demand.js';
import { alignPortoTram, portoTramSurface } from '../../client/life/porto-tram-support.js';
import routes from '../../client/life/routes.generated.js';
import { collectTransit, createService, decodePath, localServiceSeconds } from '../../client/life/transit.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { meshHeight } from '../ground/lane-fixtures.mjs';
import { percentile } from '../shared/paired-timing.mjs';
import { crowdTestThree, patchedProgram, patchedShadowProgram } from './crowd-shader.test.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const DATE = '2026-08-15';
const fixtures = [
  ['sete-cidades-pasture-eye', 4, -70, 64, 'herds', ANIMAL.COW, 0],
  ['sete-cidades-pasture-40m', 4, -70, 64, 'herds', ANIMAL.COW, 40],
  ['evora-montado-grazing-eye', 0, 25, -251, 'herds', undefined, 0],
  ['leziria-bulls-40m', 0, -144, -154, 'herds', ANIMAL.BULL, 40],
  ['praia-da-rocha-beach-life', 0, -70, -554, 'beach', BEACH.PARASOL, 30],
  ['nazare-tent-rows', 0, -158, -15, 'beach', BEACH.TENT, 30],
];
const rawTiles = new Map(), lifeTiles = new Map(), groundTiles = new Map();
const tileKey = (zone, x, y) => `${zone}/0/${x}/${y}`;
const file = key => new URL(`../../data/tiles-v10/${key}.bin.gz`, import.meta.url);
function tileAt(zone, x, y) {
  const key = tileKey(zone, x, y);
  if (!rawTiles.has(key)) rawTiles.set(key, existsSync(file(key)) ? decodeTile(gunzipSync(readFileSync(file(key)))) : null);
  return rawTiles.get(key);
}

async function life(tile) {
  const key = tileKey(tile.zone, tile.x, tile.y);
  if (!lifeTiles.has(key)) {
    if (tile.areas.some(area => area.cls === AREA.BEACH)) await prepareCoast(tile);
    const height = ground.terrainSampler(tile), water = waterSites(tile);
    lifeTiles.set(key, { zone: tile.zone, originX: tile.originX, originY: tile.originY, size: tile.size,
      activity: activityCells(tile),
      ...planOutdoorLife(tile, styleAt(tile.zone, tile.originX + 256, tile.originY + 256),
        height, water, planFishingBoats(tile, water, height)) });
  }
  return lifeTiles.get(key);
}

async function rendered(zone, e, n) {
  const [x, y] = tileOf(0, e, n), key = tileKey(zone, x, y);
  const tile = tileAt(zone, x, y);
  if (!tile) return { h: -Infinity, base: -Infinity };
  if (!groundTiles.has(key)) {
    await prepareCoast(tile);
    const result = await buildTilePayload({ zone, level: 0, x, y, key, time: 15, quality: 'high' }, tile, { ground });
    groundTiles.set(key, {
      surface: tile.roads.some(road => road.cls === ROAD.TRAM) ? portoTramSurface(result) : undefined,
      meshes: result.meshes.filter(mesh => mesh.key.startsWith('gnd.') && mesh.key !== 'gnd.water'),
    });
  }
  const lx = e - tile.originX, ly = n - tile.originY;
  const { meshes, surface } = groundTiles.get(key);
  return { h: meshHeight(meshes, lx, ly), base: sampleTerrain(tile.terrain, tile.size, lx, ly), surface };
}

function occupied(zone, e, n) {
  const tile = tileAt(zone, ...tileOf(0, e, n));
  if (!tile) return true;
  return tile.buildings.some(b => {
    const rings = [b.ring, ...b.holes];
    const box = ringBounds(rings);
    return box && contains({ ...box, rings }, e - tile.originX, n - tile.originY);
  });
}

function readRows(data, category, kind) {
  const rows = data[category], points = [];
  for (let i = 0; i < (rows?.length ?? 0); i += OUTDOOR_STRIDE) {
    if (kind !== undefined && rows[i + 5] !== kind) continue;
    points.push({ e: data.originX + rows[i], n: data.originY + rows[i + 1], h: rows[i + 2], kind: rows[i + 5] });
  }
  return points;
}

const distance = (a, b) => Math.hypot(a.e - b.e, a.n - b.n);
async function aim(name, zone, target, observer, cameraHeight, time = 15) {
  const { e, n } = observer;
  const floor = await rendered(zone, e, n);
  const h = cameraHeight ?? Math.ceil((Math.max(floor.h, floor.base) + 2.35) * 100) / 100;
  if (!Number.isFinite(floor.h) || h - Math.max(floor.h, floor.base) < 2.2 || occupied(zone, e, n)) return;
  const range = distance(observer, target);
  let rayClearance = Infinity;
  for (let i = 1; i <= 18; i++) {
    const t = i / 18, pe = e + t * (target.e - e), pn = n + t * (target.n - n);
    const ground = await rendered(zone, pe, pn);
    if (occupied(zone, pe, pn)) return;
    rayClearance = Math.min(rayClearance, h + t * (target.h - h) - Math.max(ground.base, ground.h));
  }
  if (rayClearance < .2) return;
  const [lon, lat] = unproject(zone, e, n);
  return {
    e, n, zone, name, lat, lon, h, yaw: Math.atan2(e - target.e, target.n - n),
    pitch: Math.atan2(target.h - h, range), mode: 'fly', time, date: DATE, weather: 'clear_nortada', wait: 35,
    audit: { ground: floor.h, collisionGround: floor.base, clearance: h - floor.h, range, rayClearance },
  };
}

async function camera(fixture) {
  const [name, zone, x, y, category, kind, height] = fixture;
  const data = await life(tileAt(zone, x, y)), points = readRows(data, category, kind);
  assert.ok(points.length, name);
  const middle = Object.fromEntries(['e', 'n'].map(k => [k, points.reduce((sum, p) => sum + p[k], 0) / points.length]));
  const focus = [...points].sort((a, b) => distance(a, middle) - distance(b, middle)).slice(0, 5);
  let best, bestScore = -Infinity;
  for (const point of focus) {
    const target = { ...point, h: point.h + (category === 'herds' ? .74 : 1.15) };
    for (const yaw of [0, -.9, -1.55, -2.35, 3.14, 2.35, 1.55, .9]) {
      const range = height ? (category === 'beach' ? 45 : 49) : 18;
      const observer = { e: point.e + Math.sin(yaw) * range, n: point.n - Math.cos(yaw) * range };
      const floor = height && category === 'herds' ? await rendered(zone, observer.e, observer.n) : undefined;
      const h = floor ? Math.max(floor.h, floor.base) + height : height || undefined;
      const pose = await aim(name, zone, target, observer, h);
      if (!pose) continue;
      const { visible } = view(pose);
      const inFrame = points.filter(p => visible(p, 0)).length;
      const score = inFrame * 3 + pose.audit.rayClearance - distance(point, middle) * .035;
      if (score > bestScore) {
        bestScore = score;
        best = pose;
        best.audit.subjectsInFrame = inFrame;
      }
    }
  }
  assert.ok(best, `Could not aim ${name} clear of rendered ground`);
  return best;
}

async function tramCamera() {
  const [e, n] = project(0, -8.66771, 41.14772);
  const route = routes.find(r => r.id === 'Porto-Tram-1');
  const services = [createService(route, route.paths.map(decodePath))];
  const start = localServiceSeconds(Date.parse(DATE + 'T13:00:00Z') / 1000);
  const player = { zone: 0, e, n };
  // The game's setTime hook rounds to civil minutes.
  for (let second = 0; second < 1800; second += 60) {
    for (const ride of collectTransit(services, start + second, player, 110)) {
      const { at, route, speed } = ride;
      if (speed < 1.5 || Math.abs(at.de) < .7) continue;
      const rail = await rendered(0, at.e, at.n);
      alignPortoTram(ride, rail.surface);
      const target = { ...at, h: at.h + 1.65 };
      for (const side of [-1, 1]) {
        const observer = { e: at.e + (at.de * 13 + side * at.dn * 8), n: at.n + (at.dn * 13 - side * at.de * 8) };
        const pose = await aim('passeio-alegre-tram-eye', 0, target, observer, undefined, 14 + second / 3600);
        if (pose && pose.audit.ground > 2 && Math.abs(rail.h - at.h - .067) < .14) {
          pose.audit.route = route;
          pose.audit.railDelta = at.h + .067 - rail.h;
          return pose;
        }
      }
    }
  }
  assert.fail('No visible timetable pose near Passeio Alegre');
}

const NDC = Math.tan(67 * Math.PI / 360), WIDTH = 2560, HEIGHT = 1440, ASPECT = WIDTH / HEIGHT;
const identity = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
function view(pose) {
  const { h, yaw, pitch } = pose;
  const front = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  const back = front.map(v => -v), right = [Math.cos(yaw), 0, -Math.sin(yaw)], up = cross(right, front);
  const eye = [right[0],up[0],back[0],0, right[1],up[1],back[1],0, right[2],up[2],back[2],0,
    -h*right[1], -h*up[1], -h*back[1], 1];
  const proj = [1/(ASPECT*NDC),0,0,0, 0,1/NDC,0,0, 0,0,-1.0002,-1, 0,0,-.20002,0];
  const clip = eye.map((_, i) => {
    const col = i - i % 4, row = i % 4;
    return proj[row] * eye[col] + proj[row + 4] * eye[col + 1] + proj[row + 8] * eye[col + 2] + proj[row + 12] * eye[col + 3];
  });
  return { clip, visible(at, radius) {
    const v = [at.e - pose.e, at.h + radius * .4 - h, pose.n - at.n], depth = dot(v, front);
    return depth > -radius && Math.abs(dot(v, right)) <= depth * NDC * ASPECT + radius &&
      Math.abs(dot(v, up)) <= depth * NDC + radius;
  } };
}

async function scene(pose) {
  const T = fixtureThree, outdoor = new OutdoorLife();
  const [cx, cy] = tileOf(0, pose.e, pose.n);
  const ctx = { THREE: T, scene: new T.Group(), uniforms: {}, services: {}, player: pose,
    origin: { local(e, n, h) { return [e - pose.e, h, pose.n - n]; } } };
  const models = new LifeModels(ctx), { clip, visible } = view(pose);
  const radius = pose.summer ? 2 : 1;
  for (let x = cx - radius; x <= cx + radius; x++) for (let y = cy - radius; y <= cy + radius; y++) {
    const tile = tileAt(pose.zone, x, y);
    if (tile) outdoor.add(tileKey(pose.zone, x, y), await life(tile));
  }
  const run = enabled => {
    models.begin();
    if (enabled) outdoor.submit(models, pose, 'high', visible, pose.turnout ?? true);
    models.end();
  };
  run(true);
  if (!pose.summer) assert.ok(models.stats().instances, pose.name);
  return { models, run, clip };
}

async function distribution() {
  for (const [site, zone, lon, lat, radius] of [
    ['Sete Cidades', 4, -25.797, 37.853, 2], ['Terceira', 3, -27.306, 38.731, 2], ['Minho', 0, -8.589, 41.762, 2],
    ['Évora', 0, -7.9863, 38.5145, 2], ['Lezíria', 0, -8.9815, 38.9614, 3],
    ['Praia da Rocha', 0, -8.537, 37.1166, 2], ['Nazaré', 0, -9.0733, 39.5959, 2],
  ]) {
    const [tx, ty] = tileOf(0, ...project(zone, lon, lat)), animals = [0, 0, 0, 0, 0], beach = Array(7).fill(0);
    let herds = 0, pasture = 0;
    for (let x = tx - radius; x <= tx + radius; x++) for (let y = ty - radius; y <= ty + radius; y++) {
      const tile = tileAt(zone, x, y);
      if (!tile) continue;
      const data = await life(tile);
      for (const cls of tile.landcover.cls) if (cls === LC.GRASS || site === 'Évora' && cls === LC.CORK_OAK) pasture += 16;
      if (data.herds) herds++;
      for (const p of readRows(data, 'herds')) animals[p.kind]++;
      for (const p of readRows(data, 'beach')) beach[p.kind]++;
    }
    assert.ok(pasture === 0 || !animals.some(Boolean) || herds >= pasture / 2_000_000, site);
    console.log(JSON.stringify({ site, pasture, herds, animals, beach }));
  }
}

async function cpu(poses) {
  for (const pose of poses) {
    const { models, run } = await scene(pose);
    const stats = models.stats(), count = 500, wall = [[], []];
    for (let i = 0; i < 400; i++) { run(true); run(false); }
    for (const side of [0, 1, 1, 0, 0, 1, 1, 0]) for (let i = 0; i < count; i++) {
      const start = performance.now();
      run(side === 1);
      wall[side].push(performance.now() - start);
    }
    models.dispose();
    const [baseline, candidate] = wall.map(times => percentile(times, .95));
    console.log(JSON.stringify({ view: pose.name, ...stats, baseline, candidate, increase: candidate - baseline }));
  }
}

const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const fixtureThree = {
  ...crowdTestThree,
  Object3D: class extends crowdTestThree.Object3D {
    updateMatrix() {
      const { x, y, z } = this.position, scale = this.scale.x;
      const cy = Math.cos(this.rotation.y), sy = Math.sin(this.rotation.y);
      const cp = Math.cos(this.rotation.x), sp = Math.sin(this.rotation.x);
      this.matrix ??= new Float32Array(16);
      this.matrix.set([cy*scale,0,-sy*scale,0, sy*sp*scale,cp*scale,cy*sp*scale,0,
        sy*cp*scale,-sp*scale,cy*cp*scale,0, x,y,z,1]);
    }
  },
  InstancedMesh: class extends crowdTestThree.InstancedMesh {
    setMatrixAt(i, matrix) { this.instanceMatrix.array.set(matrix, i * 16); }
  },
};

function pack(batch, grazing) {
  const { mesh, used } = batch, { position, color, lifeTint, lifeGlow, lifePivot, lifeJoint } = mesh.geometry.attributes;
  const vertex = new Float32Array(position.count * 13);
  const indices = Uint16Array.from({ length: position.count }, (_, i) => i);
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [i, i + 1, i + 2].map(j => position.array.slice(j * 3, j * 3 + 3));
    const normal = cross(b.map((v, k) => v - a[k]), c.map((v, k) => v - a[k]));
    const magnitude = Math.hypot(...normal);
    for (let j = i; j < i + 3; j++) {
      vertex.set(position.array.subarray(j * 3, j * 3 + 3), j * 13);
      vertex.set(normal.map(v => v / magnitude), j * 13 + 3);
      vertex.set(color.array.subarray(j * 3, j * 3 + 3).map(linear), j * 13 + 6);
      vertex.set(grazing ? [lifePivot.array[j * 3 + 1], lifePivot.array[j * 3 + 2], lifeJoint.array[j]] :
        [lifeTint.array[j], lifeGlow.array[j]], j * 13 + 9);
    }
  }
  const instances = new Float32Array(used * 38);
  for (let i = 0; i < used; i++) {
    instances.set(mesh.instanceMatrix.array.subarray(i * 16, i * 16 + 16), i * 38);
    const tint = mesh.instanceColor.array.subarray(i * 3, i * 3 + 3);
    instances.set(grazing ? tint : tint.map(linear), i * 38 + 16);
  }
  return [Buffer.from(Int32Array.of(vertex.length, indices.length, used, 0).buffer),
    Buffer.from(vertex.buffer), Buffer.from(indices.buffer), Buffer.from(instances.buffer)];
}

async function gpu(poses, grazing) {
  const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
  assert.ok(['libEGL.dll', 'libGLESv2.dll'].every(name => existsSync(join(angle, name))), 'Native ANGLE libraries are unavailable');
  const directory = mkdtempSync(join(tmpdir(), 'portugal-w253-angle-')), files = [];
  function write(name, data) {
    const path = join(directory, name);
    writeFileSync(path, data);
    files.push(path);
  }
  try {
    const names = [];
    for (const [index, pose] of poses.entries()) {
      const { models, clip } = await scene(pose);
      const batches = [...models.batches.values()].filter(b => b.used);
      if (index === 0) {
        const { vert, frag } = patchedProgram(batches[0].mesh, true);
        const attrs = grazing
          ? 'attribute vec4 lifePartData;\n#define lifeTint 0.0\n#define lifeGlow 0.0\n#define lifePivot vec3(0.0, lifePartData.xy)\n#define lifeJoint lifePartData.z\n'
          : 'attribute vec4 lifePartData;\n#define lifeTint lifePartData.x\n#define lifeGlow lifePartData.y\n';
        write('crowd.vert', vert.replace('attribute float lifeTint; attribute float lifeGlow;', attrs)
          .replace('attribute vec3 lifePivot;', '').replace('attribute float lifeJoint;', ''));
        write('crowd.frag', frag);
        const shadow = patchedShadowProgram({ onBeforeCompile() {} });
        write('depth.vert', shadow.vert);
        write('depth.frag', shadow.frag);
        write('floor.vert', '#version 300 es\nvoid main() { gl_Position = vec4(0.0); }');
        write('floor.frag', '#version 300 es\nprecision highp float; out vec4 pixel; void main() { pixel = vec4(1.0); }');
      }
      const header = [
        Buffer.from(Int32Array.of(WIDTH, HEIGHT, 1).buffer),
        Buffer.from(Float32Array.from([...identity, ...identity, -.52, .78, -.33]).buffer),
      ];
      const packed = batches.flatMap(batch => pack(batch, grazing));
      for (const [i, enabled] of [false, true, true, false].entries()) {
        const name = `gpu-profile-${pose.name}-${i + 1}`;
        write(name + '.bin', Buffer.concat([...header,
          Buffer.from(Int32Array.of(0, 0, WIDTH, HEIGHT, 0, enabled ? batches.length : 0).buffer),
          Buffer.from(Float32Array.from(clip).buffer), ...(enabled ? packed : [])]));
        names.push(name);
      }
      models.dispose();
    }
    const quote = value => "'" + value.replaceAll("'", "''") + "'";
    const harness = fileURLToPath(new URL('../characters/CrowdCapture.cs', import.meta.url));
    const run = `$ErrorActionPreference = 'Stop'; Add-Type -Path ${quote(harness)}; ` +
      `[CrowdCapture]::Run(${quote(angle)}, ${quote(directory)}, @(${names.map(quote).join(', ')}))`;
    console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', run], { encoding: 'utf8', windowsHide: true }).trim());
  } finally {
    for (const file of files) unlinkSync(file);
    rmdirSync(directory);
  }
}

if (process.argv.includes('--summer')) {
  const views = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/summer-beaches-w82.json', import.meta.url)));
  const poses = [];
  for (const camera of views) {
    const [e, n] = project(0, camera.lon, camera.lat);
    const pose = { ...camera, e, n, zone: 0, summer: true, h: camera.eye,
      turnout: beachTurnout(Number(camera.date.slice(5, 7)), camera.time, {}, { preset: 'clear_nortada' }) };
    const { models } = await scene(pose);
    console.log(camera.name, models.stats(), Object.fromEntries([...models.batches].map(([key, b]) => [key, b.used])));
    if (models.stats().instances) poses.push(pose);
    models.dispose();
  }
  if (process.argv.includes('--gpu')) await gpu(poses, false);
  if (process.argv.includes('--cpu')) await cpu(poses);
} else if (process.argv.includes('--density')) await distribution();
else {
  const poses = [];
  for (const fixture of fixtures) poses.push(await camera(fixture));
  const budgetPoses = [poses[0], poses[2], poses[4]];
  if (process.argv.includes('--cpu')) await cpu(budgetPoses);
  else if (process.argv.includes('--gpu')) {
    await gpu(budgetPoses.slice(0, 2), true);
    await gpu(budgetPoses.slice(2), false);
  } else {
    poses.push(await tramCamera());
    console.log(JSON.stringify(poses.map(({ e, n, zone, ...pose }) => pose), null, 2));
  }
}
