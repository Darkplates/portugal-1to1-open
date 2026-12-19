import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { build } from '../../client/decor/build.js';
import { decorSurface, fitDecor } from '../../client/decor/placement.js';
import { createFurnitureClearance, furnitureObstacles } from '../../client/decor/furniture-clearance.js';
import { insidePolygon } from '../../client/decor/sites.js';
import * as ground from '../../client/ground/build.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { prepareLakes } from '../../client/ocean/lake-mesh.js';
import { buildProps } from '../../client/props/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { project, tileOf, unproject, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const root = new URL('../../', import.meta.url);
async function baselineBuilder() {
  const paths = ['client/decor/build.js', 'client/decor/commerce.js', 'client/decor/batches.js'];
  const before = new Map(paths.map(path => [path, execFileSync('git', ['show', `a7b1ec7:${path}`], {
    cwd: fileURLToPath(root), encoding: 'utf8',
  })]));
  const suffix = '?w268-before';
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (context.parentURL?.endsWith(suffix) && before.has(result.url.slice(root.href.length))) {
        result.url += suffix;
      }
      return result;
    },
    load(url, context, next) {
      if (!url.endsWith(suffix)) return next(url, context);
      return { shortCircuit: true, format: 'module', source: before.get(url.slice(root.href.length, -suffix.length)) };
    },
  });
  try { return (await import('../../client/decor/build.js?w268-before')).build; }
  finally { hooks.deregister(); }
}

const views = [
  ['Coimbra Baixa', 40.2091, -8.429],
  ['Porto Ribeira', 41.1405, -8.6125],
  ['Lisbon Baixa', 38.711, -9.1388],
  ['Funchal', 32.6488, -16.9086],
];
const opts = { detail: 1, quality: 'high' };
const sum = (totals, data) => {
  if (!data) return;
  for (const [kind, count] of Object.entries(data.counts)) totals[kind] = (totals[kind] ?? 0) + count;
  for (const key of ['draws', 'triangles']) totals[key] = (totals[key] ?? 0) + data[key];
};
const samples = fn => {
  const cpu = process.threadCpuUsage();
  const start = performance.now();
  for (let i = 0; i < 10; i++) fn();
  const elapsed = process.threadCpuUsage(cpu);
  return { wall: (performance.now() - start) / 10, cpu: (elapsed.user + elapsed.system) / 10_000 };
};
const median = values => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
const concise = value => +value.toFixed(3);

function buildingGap(rings, x, y) {
  if (insidePolygon(rings, x, y)) return 0;
  let gap = Infinity;
  for (const ring of rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const dx = ring[i] - ring[j], dy = ring[i + 1] - ring[j + 1];
    const px = x - ring[j], py = y - ring[j + 1];
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
    gap = Math.min(gap, Math.hypot(px - t * dx, py - t * dy));
  }
  return gap;
}

function cameraForTerrace(tile, meshes, groups, subject, obstacles) {
  const { x, y } = subject, candidates = [];
  for (const d of [7, 9, 11]) for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI / 12;
    const px = x + d * Math.cos(angle), py = y + d * Math.sin(angle);
    if (groups.some(group => Math.hypot(group.x - px, group.y - py) < 4) ||
        obstacles.some(p => Math.hypot(p.x - px, p.y - py) < 3 + p.radius)) continue;
    const gap = Math.min(...tile.buildings.map(b => buildingGap([b.ring, ...b.holes], px, py)));
    if (gap < 3) continue;
    candidates.push({ x: px, y: py, distance: d, gap });
  }
  const surface = decorSurface(meshes, candidates.map(anchor => ({ kind: 'kerb', anchor })));
  for (const p of candidates.sort((a, b) => a.distance - b.distance || b.gap - a.gap)) {
    const ground = surface?.(p.x, p.y), h = ground + 1.75;
    if (!Number.isFinite(h)) continue;
    const [lon, lat] = unproject(tile.zone, tile.originX + p.x, tile.originY + p.y);
    const yaw = Math.atan2(p.x - x, y - p.y), height = Math.max(...subject.people.map(pose => pose.z)) + .5;
    return { name: 'coimbra-terrace-7m', lon, lat, h, yaw, pitch: Math.atan2(height - h, p.distance),
      time: 15, wait: 25, date: '2026-06-21', mode: 'fly', ground, buildingGap: p.gap };
  }
}

async function audit(site, lat, lon, baseline) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const [tx, ty] = tileOf(0, e, n), old = {}, planned = {}, rendered = {}, chairs = [], buried = [];
  const clearance = createFurnitureClearance(), inputs = [];
  let camera, buildMs, fitMs = 0;
  for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
    const key = `${zone}/0/${x}/${y}`;
    const path = new URL(`data/tiles-v10/${key}.bin.gz`, root);
    if (!existsSync(path)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const { instances } = buildProps(tile, { ...opts, yards: false });
    clearance.add(key, { children: [] }, { ...tile, instances });
    inputs.push({ key, tile, instances });
  }
  for (const { key, tile, instances } of inputs) {
    const { x, y } = tile;
    const legacy = baseline(tile, opts).data, data = build(tile, opts).data;
    sum(old, legacy);
    sum(planned, data);
    if (!data?.placements) { sum(rendered, data); continue; }
    await Promise.all([prepareCoast(tile), ground.prepareWaterfront(tile), prepareLakes(tile)]);
    const payload = await buildTilePayload({ key, zone, level: 0, x, y, quality: 'high' }, tile, { ground });
    const meshes = payload.meshes.map(({ key, positions, indices }) => ({
      userData: { meshKey: key }, geometry: { attributes: { position: { array: positions } }, index: { array: indices } },
    }));
    const start = performance.now();
    const surface = decorSurface(meshes, data.placements);
    const fitted = fitDecor(data, surface, (x, y, yaw, w, d, radius) => {
      const margin = Math.hypot(w, d) + (radius ?? 0) + 1.4;
      return x >= margin && y >= margin && x <= tile.size - margin && y <= tile.size - margin &&
        clearance.clear(zone, tile.originX + x, tile.originY + y, yaw, w, d, radius);
    });
    fitMs += performance.now() - start;
    sum(rendered, fitted);
    if (x !== tx || y !== ty) continue;
    for (const batch of legacy?.batches ?? []) {
      if (batch.model !== 'box' || batch.season) continue;
      const { matrices } = batch;
      for (let i = 0; i < matrices.length; i += 16) {
        if (Math.abs(matrices[i + 5] - .41) > 1e-5 ||
            Math.abs(Math.hypot(matrices[i], matrices[i + 2]) - .028) > 1e-5) continue;
        const [px, py, h] = [matrices[i + 12], -matrices[i + 14], matrices[i + 13] - matrices[i + 5] * .5];
        const groundZ = surface(px, py);
        if (Math.hypot(tile.originX + px - e, tile.originY + py - n) < 15 && Number.isFinite(groundZ)) {
          buried.push(concise(groundZ - h));
        }
      }
    }
    for (const group of fitted.terraces) {
      const targetE = tile.originX + group.x, targetN = tile.originY + group.y;
      const distance = Math.hypot(targetE - e, targetN - n);
      if (distance > 35) continue;
      chairs.push({ distance: concise(distance), target: unproject(zone, targetE, targetN),
        bases: group.people.map(person => concise(person.z)) });
    }
    if (site === 'Coimbra Baixa') {
      const subject = fitted.terraces.toSorted((a, b) => Math.hypot(tile.originX + a.x - e, tile.originY + a.y - n) -
        Math.hypot(tile.originX + b.x - e, tile.originY + b.y - n))[0];
      if (subject) camera = cameraForTerrace(tile, meshes, fitted.terraces, subject, furnitureObstacles(instances));
    }
    const timings = [];
    for (let i = 0; i < 9; i++) {
      const oldRun = () => samples(() => baseline(tile, opts)), newRun = () => samples(() => build(tile, opts));
      const [a, b] = i % 2 ? [newRun(), oldRun()].reverse() : [oldRun(), newRun()];
      if (i > 1) timings.push([a, b]);
    }
    buildMs = Object.fromEntries(['wall', 'cpu'].map(field => [field, {
      before: concise(median(timings.map(([a]) => a[field]))),
      after: concise(median(timings.map(([, b]) => b[field]))),
      ratio: concise(median(timings.map(([a, b]) => b[field] / a[field]))),
    }]));
  }
  const others = Object.keys({ ...old, ...rendered }).filter(key =>
    !['draws', 'triangles', 'calcadaKerb', 'terrace', 'kiosk'].includes(key) && old[key] !== rendered[key]);
  process.stdout.write(JSON.stringify({
    site, tiles: inputs.length, kerbs: [old.calcadaKerb ?? 0, planned.calcadaKerb ?? 0, rendered.calcadaKerb ?? 0],
    terraces: [old.terrace ?? 0, rendered.terrace ?? 0], triangles: [old.triangles, rendered.triangles],
    draws: [old.draws, rendered.draws], otherCountChanges: others.map(key => [key, old[key], rendered[key]]),
    buildMs, fitMs: concise(fitMs), chairs, camera, formerLegsBelowPaving: buried,
  }) + '\n');
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) {
  const baseline = await baselineBuilder();
  for (const [site, lat, lon] of views) await audit(site, lat, lon, baseline);
}
