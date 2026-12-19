import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { selectTiles, tileLeaves } from '../engine/lod.js';
import { buildAreas } from '../ground/areas.js';
import { mergeTileMeshes } from '../workers/merge.js';
import { createPavingLightSampler, streetPoolAt } from './night-lighting.js';

const [baseline = 'e6c7626', directory = 'data/tiles-v6'] = process.argv.slice(2);
const paths = ['client/ground/roads.js', 'client/props/build.js'];
const baselineSources = new Map(paths.map(path => [new URL(`../../${path}?baseline`, import.meta.url).href,
  execFileSync('git', ['show', `${baseline}:${path}`], { encoding: 'utf8' })]));
const oldPlanner = spawnSync('git', ['show', `${baseline}:client/props/street-lamps.js`], { encoding: 'utf8' });
if (oldPlanner.error) throw oldPlanner.error;
if (oldPlanner.status === 0) {
  baselineSources.set(new URL('../props/street-lamps.js?baseline', import.meta.url).href, oldPlanner.stdout);
}
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (oldPlanner.status === 0 && context.parentURL?.endsWith('?baseline') && specifier.endsWith('/street-lamps.js')) {
      return next(specifier + '?baseline', context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    const source = baselineSources.get(url);
    return source ? { format: 'module', source, shortCircuit: true } : next(url, context);
  },
});
const before = { ...await import('../ground/roads.js?baseline'), ...await import('../props/build.js?baseline') };
hook.deregister();
const after = { ...await import('../ground/roads.js'), ...await import('../props/build.js') };

const lat = 38.7118, lon = -9.1300, altitude = 120, pitch = -0.35;
const [east, north] = project(0, lon, lat);
const tangent = Math.tan(67 * Math.PI / 360);
const sin = Math.sin(pitch), cos = Math.cos(pitch);
const candidates = tileLeaves(selectTiles(0, east, north, 'high'));
const tiles = [...candidates.values()].filter(node => node.level === 0)
  .map(node => join(directory, node.key + '.bin.gz')).filter(existsSync)
  .map(path => decodeTile(gunzipSync(readFileSync(path))));
if (!tiles.length) throw new Error(`No Alfama L0 tiles in ${directory}`);
const fixtures = tiles.map(tile => ({ tile, areas: buildAreas(tile) }));

function bounds(array, stride, offset, radius = 0) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = offset; i < array.length; i += stride) for (let axis = 0; axis < 3; axis++) {
    min[axis] = Math.min(min[axis], array[i + axis] - radius);
    max[axis] = Math.max(max[axis], array[i + axis] + radius);
  }
  return { min, max };
}

function visible({ min, max }, tile) {
  const radius = Math.hypot(...max.map((v, i) => (v - min[i]) / 2));
  const x = (min[0] + max[0]) / 2 + tile.originX - east;
  const y = (min[1] + max[1]) / 2 - altitude;
  const z = (min[2] + max[2]) / 2 + north - tile.originY;
  const forward = -x * cos + y * sin;
  const vertical = x * sin + y * cos;
  const horizontal = tangent * 16 / 9;
  return forward + radius > 0.1 &&
    Math.abs(vertical) <= tangent * forward + radius * Math.hypot(1, tangent) &&
    Math.abs(z) <= horizontal * forward + radius * Math.hypot(1, horizontal);
}

// Rasterize the visible paving at the game pose with a depth test and the
// same pool kernel. The compact resolution keeps this usable without WebGL.
function rasterPavement(draws, phase) {
  const width = 256, height = 144;
  const depth = new Float32Array(width * height);
  const red = new Float32Array(depth.length);
  const samples = [];
  let peak;
  for (let frame = 0; frame < 14; frame++) {
    const start = performance.now();
    depth.fill(0);
    red.fill(0);
    for (const { tile, mesh, paving } of draws) {
      const { positions, indices, attrs } = mesh;
      const pools = attrs?.aStreetPools?.array;
      const projection = new Float32Array(positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        const x = positions[i] + tile.originX - east;
        const y = positions[i + 1] - altitude;
        const z = positions[i + 2] + north - tile.originY;
        const forward = -x * cos + y * sin;
        if (forward <= 0.1) continue;
        const scale = height / (2 * tangent * forward);
        projection[i] = width / 2 - z * scale;
        projection[i + 1] = height / 2 - (x * sin + y * cos) * scale;
        projection[i + 2] = 1 / forward;
      }

      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
        const za = projection[a + 2], zb = projection[b + 2], zc = projection[c + 2];
        if (!za || !zb || !zc) continue;
        const ax = projection[a], ay = projection[a + 1];
        const bx = projection[b], by = projection[b + 1];
        const cx = projection[c], cy = projection[c + 1];
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-8) continue;
        const minX = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5));
        const minY = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
        const maxX = Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
        const maxY = Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
        const lamp = 4 * indices[i];
        for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
          const dx = x + 0.5 - ax, dy = y + 0.5 - ay;
          const wb = (dx * (cy - ay) - dy * (cx - ax)) / area;
          const wc = ((bx - ax) * dy - (by - ay) * dx) / area;
          const wa = 1 - wb - wc;
          if (wa < 0 || wb < 0 || wc < 0) continue;
          const az = wa * za, bz = wb * zb, cz = wc * zc;
          const distance = az + bz + cz;
          const pixel = x + y * width;
          if (distance <= depth[pixel]) continue;
          depth[pixel] = distance;
          red[pixel] = 0.018;
          if (paving) {
            red[pixel] += 0.16 * (paving[a / 3] * az + paving[b / 3] * bz + paving[c / 3] * cz) / (distance * 255);
          }
          if (!pools || pools[lamp] === -32768) continue;
          const px = (positions[a] * az + positions[b] * bz + positions[c] * cz) / distance;
          const py = -(positions[a + 2] * az + positions[b + 2] * bz + positions[c + 2] * cz) / distance;
          const first = (px - pools[lamp] * 0.1) ** 2 + (py - pools[lamp + 1] * 0.1) ** 2;
          const second = (px - pools[lamp + 2] * 0.1) ** 2 + (py - pools[lamp + 3] * 0.1) ** 2;
          const d2 = Math.min(first, second);
          const t = Math.max(0, Math.min(1, (d2 - 4) / 357));
          red[pixel] += 0.16 * (phase === 'before' ? 1 - t * t * (3 - 2 * t) : streetPoolAt(d2, 1));
        }
      }
    }
    if (frame >= 4) samples.push(performance.now() - start);
    if (frame === 13) peak = Math.max(...red);
  }
  samples.sort((a, b) => a - b);
  return { resolution: [width, height], medianMs: (samples[4] + samples[5]) / 2, p90Ms: samples[8], peakRed: peak };
}

function measure(api, phase) {
  const times = [];
  let report, draws;
  for (let iteration = 0; iteration < 16; iteration++) {
    const start = performance.now();
    draws = [];
    let surfaceDraws = 0, lampDraws = 0, lampInstances = 0, wallFixtures = 0, roadTriangles = 0, poolBytes = 0, areaPoolBytes = 0;
    for (const { tile, areas } of fixtures) {
      // A fresh object corresponds to a freshly decoded tile, while the two
      // builders share its lighting plan as they do in a complete worker build.
      const input = { ...tile };
      const roads = api.buildRoads(input, { detail: 1 });
      const { instances } = api.buildProps(input, { detail: 1, quality: 'high' });
      const sampleArea = phase === 'after' ? createPavingLightSampler(instances) : null;
      for (const mesh of roads) {
        roadTriangles += mesh.indices.length / 3;
        poolBytes += mesh.attrs?.aStreetPools?.array?.byteLength ?? 0;
      }
      for (const mesh of mergeTileMeshes([...roads, ...areas])) {
        const paving = sampleArea && AREA_SURFACES.has(mesh.key) && !mesh.attrs?.aStreetPools ? sampleArea(mesh.positions) : undefined;
        areaPoolBytes += paving?.byteLength ?? 0;
        if (visible(bounds(mesh.positions, 3, 0), tile)) {
          draws.push({ tile, mesh, paving });
          surfaceDraws++;
        }
      }
      for (const { model, matrices } of instances) {
        if (!model.startsWith('lamp-')) continue;
        const wall = model === 'lamp-wall';
        lampInstances += matrices.length / 16;
        if (wall) wallFixtures += matrices.length / 16;
        const box = bounds(matrices, 16, 12, 6);
        const distance = Math.hypot(...[east - tile.originX, altitude, tile.originY - north]
          .map((v, i) => Math.max(box.min[i] - v, v - box.max[i], 0)));
        const nearby = distance <= (wall ? 230 : 340);
        if (nearby && visible(box, tile)) lampDraws++;
      }
    }
    if (iteration >= 4) times.push(performance.now() - start);
    report = { phase, surfaceDraws, lampDraws, lampInstances, wallFixtures, roadTriangles, poolBytes, areaPoolBytes };
  }
  times.sort((a, b) => a - b);
  return { ...report, medianMs: (times[5] + times[6]) / 2, p90Ms: times[10], pavementFrame: rasterPavement(draws, phase) };
}

const AREA_SURFACES = new Set(['gnd.asphalt', 'gnd.calcada', 'gnd.sett']);

console.log(JSON.stringify({ baseline, directory, selection: 'Alfama High L0, 04 Dec 2026 21:30 WET',
  camera: { lat, lon, altitude, yaw: Math.PI / 2, pitch, fov: 67, aspect: 16 / 9 },
  tiles: tiles.length, measurement: 'Node geometry build, draw lists and pavement-only software frames', passes: [
    measure(before, 'before'), measure(after, 'after'),
  ] }, null, 2));
