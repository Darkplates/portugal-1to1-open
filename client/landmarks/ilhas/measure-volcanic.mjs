import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { build } from './build.js';
import { createLandmark, LANDMARKS } from './index.js';
import { PICO_WALL } from './pico-geometry.js';
import { planPicoFields } from '../../props/island-fields.js';
import { terrainSampler } from '../../ground/terrain.js';
import { selectTiles, tileLeaves } from '../../engine/lod.js';
import { propDetail } from '../../engine/prop-lod.js';
import { meshBounds } from '../../workers/bounds.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { project, tileOf, zoneForLonLat } from '../../../shared/geo.js';
import { THREE } from '../../../test/landmarks-ilhas/three-fixture.mjs';

const tilesDir = process.argv[2] ?? 'data/tiles-v10';
const baseline = process.argv[3] ?? 'd1db67c';
if (!/^[a-f0-9]{7,40}$/.test(baseline)) throw new Error('Provide a hexadecimal baseline commit.');
const propsURL = new URL('../../props/island-fields.js', import.meta.url);
const original = execFileSync('git', ['show', baseline + ':client/props/island-fields.js'], { encoding: 'utf8' });
const legacySource = original.replace(/ from '(\.[^']+)'/g, (_, relative) => ` from '${new URL(relative, propsURL).href}'`);
const { addIslandFields: oldFields } = await import('data:text/javascript,' + encodeURIComponent(legacySource));
const quality = 'high';
const cameras = JSON.parse(readFileSync('tools/qa/cameras/wave30-azores-volcanic.json'));

function readTile(key) {
  try { return decodeTile(gunzipSync(readFileSync(join(tilesDir, key + '.bin.gz')))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function eyeAt(camera) {
  const zone = zoneForLonLat(camera.lon, camera.lat), [e, n] = project(zone, camera.lon, camera.lat);
  const key = `${zone}/0/${tileOf(0, e, n).join('/')}`, tile = readTile(key);
  const ground = terrainSampler(tile)(e - tile.originX, n - tile.originY);
  return { ...camera, zone, e, n, h: ground + camera.eye, tile, key };
}

function inFrame(camera, tile, bounds) {
  const pc = Math.cos(camera.pitch), ps = Math.sin(camera.pitch);
  const c = Math.cos(camera.yaw), s = Math.sin(camera.yaw);
  const vertical = Math.tan(67 * Math.PI / 360), horizontal = vertical * 16 / 9;
  const sides = [[], [], [], [], []];
  for (const x of [bounds[0], bounds[3]]) for (const y of [bounds[1], bounds[4]]) for (const z of [bounds[2], bounds[5]]) {
    const dx = tile.originX + x - camera.e, dn = tile.originY - z - camera.n, up = y - camera.h;
    const forward = -dx * s + dn * c;
    const depth = forward * pc + up * ps, rise = up * pc - forward * ps, right = dx * c + dn * s;
    for (const [i, plane] of [depth, depth * horizontal - right, depth * horizontal + right,
      depth * vertical - rise, depth * vertical + rise].entries()) sides[i].push(plane);
  }
  return sides.every(signs => signs.some(sign => sign >= 0));
}

function measure(run) {
  const at = performance.now(), cpu = process.threadCpuUsage();
  run();
  const { user, system } = process.threadCpuUsage(cpu);
  return { wall: performance.now() - at, cpu: (user + system) / 1000 };
}

function percentile(values, fraction) {
  return +values.toSorted((a, b) => a - b)[Math.ceil(values.length * fraction) - 1].toFixed(3);
}

function summary(samples) {
  return Object.fromEntries(['wall', 'cpu'].map(key => {
    const values = samples.map(sample => sample[key]);
    return [key, { p50: percentile(values, 0.50), p95: percentile(values, 0.95) }];
  }));
}

const pico = eyeAt(cameras[0]);
const plan = planPicoFields(pico.tile);
const lengths = plan.edges.map(({ a, b }) => Math.hypot(a.x - b.x, a.y - b.y));
const previous = () => oldFields(pico.tile, { ...pico.tile, quality }, () => {});
const candidate = () => build(pico.tile, { quality });
for (let i = 0; i < 10; i++) { previous(); candidate(); }
function buildBatch(run) {
  const count = 16;
  const result = measure(() => { for (let i = 0; i < count; i++) run(); });
  return { wall: result.wall / count, cpu: result.cpu / count };
}
const a = [], b = [];
for (let i = 0; i < 21; i++) {
  if (i % 2) { b.push(buildBatch(candidate)); a.push(buildBatch(previous)); }
  else { a.push(buildBatch(previous)); b.push(buildBatch(candidate)); }
}
const wall = candidate().meshes.find(mesh => mesh.key === PICO_WALL);
const frame = { tileCount: 0, wallDraws: 0, wallTriangles: 0, plantDraws: 0, plantTriangles: 0, overlayTileDraws: 0 };
for (const { key, level } of tileLeaves(selectTiles(pico.zone, pico.e, pico.n, quality))) {
  if (level !== 0) continue;
  const tile = readTile(key);
  const result = tile && build(tile, { quality });
  if (!result?.data?.pico) continue;
  const { heights } = tile.terrain;
  if (result.data.pico.mask.some((value, i) => i % 2 === 0 && value) &&
      inFrame(pico, tile, [0, Math.min(...heights) - 20, -tile.size, tile.size, Math.max(...heights), 0])) {
    frame.overlayTileDraws++;
  }
  const visible = result.meshes.filter(mesh => inFrame(pico, tile, meshBounds(mesh).bounds));
  if (!visible.length) continue;
  frame.tileCount++;
  for (const mesh of visible) {
    const key = mesh.key === PICO_WALL ? 'wall' : 'plant';
    frame[key + 'Draws']++;
    frame[key + 'Triangles'] += mesh.indices.length / 3;
  }
}
let baselineStrips = 0;
oldFields(pico.tile, { ...pico.tile, quality }, (model, x, y, h, yaw, length, color, pitch, height) => {
  if (model === 'island-field-strip' && height >= 1.16 && height <= 1.24) baselineStrips++;
});
console.log(JSON.stringify({ camera: pico.name, tile: pico.key, plots: plan.plots.length,
  abandoned: plan.plots.filter(plot => plot.abandoned).length, gatedEdges: plan.edges.filter(edge => edge.gate).length,
  sidesM: [Math.min(...lengths), percentile(lengths, 0.1), percentile(lengths, 0.5), percentile(lengths, 0.9), Math.max(...lengths)],
  baselineWallTrianglesAtTile: baselineStrips * (propDetail(quality, 0).far ? 10 : 16),
  wallTrianglesAtTile: wall.indices.length / 3, preOcclusion: frame, tileBuildMs: {
    baseline: summary(a), candidate: summary(b), paired: summary(b.map((ms, i) => ({ wall: ms.wall / a[i].wall, cpu: ms.cpu / a[i].cpu }))),
  } }, null, 2));

const pose = eyeAt(cameras[2]);
const entry = LANDMARKS.find(item => item.id === 'caldeiras-das-furnas');
const [anchorE, anchorN] = project(pose.zone, entry.lon, entry.lat);
const uTime = { value: 0 };
const root = createLandmark(entry.id, { THREE, settings: { quality, date: new Date(pose.date + 'T12:00Z') },
  uniforms: { uTime } });
const seat = terrainSampler(pose.tile);
const baseX = anchorE - pose.tile.originX, baseY = anchorN - pose.tile.originY, base = seat(baseX, baseY);
root.position.set(0, base, 0);
root.userData.seatFumaroles((x, z) => seat(baseX + x, baseY - z) - base);
root.updateMatrixWorld(true);
let steam;
root.traverse(mesh => { if (mesh.userData.furnasSteam) steam = mesh; });
const camera = new THREE.Object3D();
camera.position.set(pose.e - anchorE, pose.h, anchorN - pose.n);
camera.updateMatrixWorld(true);
steam.onBeforeRender(null, null, camera);
const count = steam.geometry.drawRange.count;
const batches = [];
for (let batch = 0; batch < 31; batch++) {
  const durations = measure(() => {
    for (let frame = 0; frame < 600; frame++) {
      uTime.value = frame / 30;
      steam.onBeforeRender(null, null, camera);
    }
  });
  batches.push({ wall: durations.wall / 600, cpu: durations.cpu / 600 });
}
console.log(JSON.stringify({ camera: pose.name, billboards: count / 6, triangles: count / 3, draws: 1,
  steamCallbackPerFrameMs: summary(batches) }, null, 2));
