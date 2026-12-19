import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { adapter, bounds3, draw, meshStats, partsFor } from '../landmarks/elevations.mjs';
import * as norte from '../../client/landmarks/norte/index.js';
import { collectSurvey, surveyFrame } from '../../client/landmarks/norte/w249-survey.mjs';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { flushSurfaces, prism } from '../../client/landmarks/norte/geometry.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { makeMaterials } from '../../client/landmarks/materials.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { BF, LC } from '../../shared/enums.js';
import { tileOf, unproject } from '../../shared/geo.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';

export const baselineCommit = 'e1d00f5';
export const output = new URL('./evidence/w249/', import.meta.url);

export async function baselineNorte(commit = baselineCommit) {
  const kept = new Set(['index.js', 'registry.js', 'bridges.js', 'monuments.js']);
  const directory = new URL('../../client/landmarks/norte/', import.meta.url);
  const suffix = '?w249-baseline';
  const paths = new Map([...kept].map(file => [new URL(file, directory).href, file]));
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (context.parentURL?.endsWith(suffix) && paths.has(result.url)) result.url += suffix;
      return result;
    },
    load(url, context, next) {
      const file = url.endsWith(suffix) && paths.get(url.slice(0, -suffix.length));
      if (!file) return next(url, context);
      const source = execFileSync('git', ['show', commit + ':client/landmarks/norte/' + file], { encoding: 'utf8' });
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try { return await import(new URL('index.js' + suffix, directory)); }
  finally { hooks.deregister(); }
}

function beforeModel(id, site, baseline, tiles) {
  const record = baseline.LANDMARKS.find(entry => entry.id === id);
  if (record) {
    const source = surveyFrame(record).world(0, 0);
    const [x, z] = surveyFrame(site).local(...source);
    const groundM = id === 'ponte-de-lima' ? site.groundM : tiles.ground(...source);
    const model = baseline.createLandmark(id, { THREE: adapter });
    model.position.set(x, groundM - site.groundM, z);
    model.rotation.y = (site.rotationDeg - record.rotationDeg) * Math.PI / 180;
    return model;
  }
  const { local, world } = surveyFrame(site);
  const g = new ModelBuilder(adapter, makeMaterials(adapter, ['granite']), 'Baked building envelopes');
  g.surfaces = new Map();
  const parts = Object.values(site.parts).filter(p => p.type === 'b');
  const selected = new Set(parts.map(p => p.id));
  const relevantTiles = new Set(parts.flatMap(part => part.rings[0].map(([x, z]) => tiles.tile(...world(x, z)))));
  for (const tile of relevantTiles) for (const b of tile.buildings) {
    if (!selected.has(b.id) || b.flags & BF.LANDMARK) continue;
    const rings = [b.ring, ...b.holes].map(ring => Array.from({ length: ring.length / 2 },
      (_, i) => local(tile.originX + ring[i * 2], tile.originY + ring[i * 2 + 1])));
    prism(g, 'granite', rings, b.baseZ - .5 - site.groundM, b.groundZ + b.height - site.groundM);
  }
  flushSurfaces(g);
  return g.finish();
}

const poses = {
  'santuario-da-peneda': [[53, 223, 72, -2, -13, 105], [0, 73, 1.7, -2, 1, 23]],
  'mosteiro-de-tibaes': [[-115, 92, 63, -16, 5, -12], [-66, 3, 1.7, -50, 8, -20]],
  'ponte-de-lima': [[95, 155, 64, 0, 5, 0], [125, 95, 1.7, 85, 3, 0]],
};

export function heightAt(x, z, [a, b, c]) {
  const ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
  const area = ux * vz - uz * vx;
  if (Math.abs(area) < 1e-8) return -Infinity;
  const dx = x - a[0], dz = z - a[2];
  const s = (dx * vz - dz * vx) / area, t = (ux * dz - uz * dx) / area;
  if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) return -Infinity;
  return a[1] + s * (b[1] - a[1]) + t * (c[1] - a[1]);
}

function terrainAt(tile, e, n) {
  const x = e - tile.originX, z = tile.originY - n;
  const { meshes } = buildTerrain(tile, { level: 0, quality: 'high' });
  const { positions, indices } = meshes.find(mesh => mesh.key === 'gnd.terrain');
  let height = -Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    if (x < Math.min(positions[a], positions[b], positions[c]) || x > Math.max(positions[a], positions[b], positions[c]) ||
        z < Math.min(positions[a + 2], positions[b + 2], positions[c + 2]) ||
        z > Math.max(positions[a + 2], positions[b + 2], positions[c + 2])) continue;
    height = Math.max(height, heightAt(x, z, [a, b, c].map(j => positions.subarray(j, j + 3))));
  }
  if (!Number.isFinite(height)) throw new Error('No v10 terrain triangle at camera');
  return height;
}

export function checkedCameras(plans, tiles = tileReader()) {
  return Object.entries(poses).flatMap(([id, cameras]) => {
    const site = plans[id];
    const { world } = surveyFrame(site);
    const object = norte.createLandmark(id, { THREE: adapter }, 0);
    const parts = partsFor(object);
    norte.disposeLandmark(object);
    return cameras.map(([x, z, rise, targetX, targetY, targetZ], i) => {
      const [e, n] = world(x, z), [targetE, targetN] = world(targetX, targetZ);
      const [lon, lat] = unproject(0, e, n).map(v => +v.toFixed(8));
      const tile = tiles.tile(e, n);
      const renderedGround = terrainAt(tile, e, n);
      const h = renderedGround + rise;
      const samples = tile.landcover.n;
      const xi = Math.floor((e - tile.originX) / tile.size * samples);
      const yi = Math.floor((n - tile.originY) / tile.size * samples);
      if ([LC.SEA, LC.WATER].includes(tile.landcover.cls[yi * samples + xi])) throw new Error(id + ' camera is in water');
      const [tx, ty] = tileOf(0, e, n);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        let candidate;
        try {
          candidate = tiles.tile((tx + dx + .5) * tile.size, (ty + dy + .5) * tile.size);
        } catch (error) {
          if (error.code === 'ENOENT') continue;
          throw error;
        }
        for (const b of candidate.buildings) {
          if (h < b.baseZ - .5 || h > b.groundZ + b.height + .15) continue;
          const rings = [b.ring, ...b.holes].map(ring => Array.from({ length: ring.length / 2 },
            (_, i) => [ring[i * 2], ring[i * 2 + 1]]));
          if (pointInPolygon(rings, e - candidate.originX, n - candidate.originY)) {
            throw new Error(id + ' camera inside v10 building ' + b.id);
          }
        }
      }
      if (parts.some(part => part.triangles?.some(face =>
        heightAt(x, z, face) + site.groundM > h - .15))) throw new Error(id + ' camera inside landmark geometry');
      return { name: id + (i ? '-eye' : '-aerial'), lat, lon, h: +h.toFixed(3),
        yaw: +Math.atan2(e - targetE, targetN - n).toFixed(4),
        pitch: +Math.atan2(site.groundM + targetY - h, Math.hypot(targetE - e, targetN - n)).toFixed(4),
        time: id === 'santuario-da-peneda' ? 13 : 15, wait: 35, mode: 'fly',
        date: '2026-06-21', weather: 'clear_nortada' };
    });
  });
}

async function renderEvidence() {
  const baseline = await baselineNorte();
  const plans = collectSurvey();
  const tiles = tileReader();
  const views = checkedCameras(plans, tiles);
  mkdirSync(output, { recursive: true });
  const write = (name, value) => writeFileSync(new URL(name, output),
    Buffer.isBuffer(value) ? value : JSON.stringify(value, null, 2) + '\n');
  const totals = {};
  for (const [id, site] of Object.entries(plans)) {
    const old = beforeModel(id, site, baseline, tiles);
    const model = norte.createLandmark(id, { THREE: adapter }, 0);
    const comparison = [['before', partsFor(old)], ['after', partsFor(model)]];
    const refs = Object.values(site.parts);
    const outlines = refs.flatMap(part => part.rings ?? []);
    const routes = refs.flatMap(part => part.trace ? [part.trace] : []);
    const azimuth = id === 'santuario-da-peneda' ? -1.08 : id === 'mosteiro-de-tibaes' ? -.23 : 0;
    const plan = ([x, y, z]) => [x, -z, y];
    const elevation = ([x, y, z]) => [x * Math.cos(azimuth) - z * Math.sin(azimuth), y,
      x * Math.sin(azimuth) + z * Math.cos(azimuth)];
    for (const [view, transform] of [['plan', plan], ['elevation', elevation]]) {
      const points = comparison.flatMap(([, parts]) => parts.flatMap(part => part.points.map(transform)));
      const axis = index => points.map(p => p[index]);
      const frame = { minX: Math.min(...axis(0)) - 5, maxX: Math.max(...axis(0)) + 5,
        minY: Math.min(...axis(1)) - 3, maxY: Math.max(...axis(1)) + 4 };
      const rings = view === 'plan' ? outlines.map(ring => ring.map(([x, z]) => [x, -z])) : [];
      const lines = view === 'plan' ? routes.map(line => line.map(([x, z]) => [x, -z])) :
        refs.flatMap(part => part.profile ? [part.profile.map(([x, z, a, b]) => elevation([x, (a + b) / 2, z]))] : []);
      for (const [phase, parts] of comparison) {
        write(id + '-' + view + '-' + phase + '.png', draw(parts, rings, transform, frame, { lines, shaded: true }));
      }
    }
    totals[id] = [0, 1, 2].map(tier => {
      const level = tier === 0 ? model : norte.createLandmark(id, { THREE: adapter }, tier);
      const result = { ...meshStats(level), bounds: bounds3(partsFor(level)) };
      if (tier !== 0) norte.disposeLandmark(level);
      return result;
    });
    baseline.disposeLandmark(old);
    norte.disposeLandmark(model);
  }
  write('metrics.json', totals);
  write('cameras.json', views);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await renderEvidence();
