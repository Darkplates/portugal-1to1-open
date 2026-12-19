import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { adapter, bounds3, draw, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { inPolygon, sampleTerrain } from '../../client/engine/collision.js';
import { prepareCliffMount } from '../../client/landscape/cliff-job.js';
import { coastalShards } from '../../client/landscape/coastal-survey.js';
import { PT } from '../../shared/enums.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { plans } from '../../client/landmarks/sul/w287-plans.js';
import { vilaFormosaRoadIndices } from '../../client/landmarks/sul/w287-bridge.js';
import { alquevaRays } from './alqueva-rays.mjs';
import { frame, readTile, surfaceHeight } from './w263-cameras.mjs';

const ctx = { THREE: adapter, settings: { quality: 'high' } };
const id = Object.keys(plans);
const views = [
  ['rocha-air', 0, [133, 22], [-5, -14, 14], 78],
  ['rocha-porch-eye', 0, [-.1, -22], [.1, -8, 27.56], 1.7],
  ['rocha-beach-eye', 0, [62, -125], [1, -2, 27.7], 1.7],
  ['loios-cadaval-air', 1, [-35, 83], [-26, -5, 6], 72],
  ['loios-cadaval-eye', 1, [1.5, 37.2], [1.2, 19.9, 6.4], 1.7],
  ['flor-da-rosa-air', 2, [-30, 82], [-9, -10, 9.5], 63],
  ['flor-da-rosa-eye', 2, [-14, 33], [-6, 8, 9.5], 1.7],
  ['vila-formosa-air', 3, [-67, 109], [0, 0, 137.2], 64],
  ['vila-formosa-eye', 3, [-15, 69], [0, 0, 137.9], 1.7],
];

export function models(index, tier = 0) {
  const root = createLandmark(id[index], ctx, tier);
  const parts = partsFor(root);
  const stats = meshStats(root);
  disposeLandmark(root);
  return { parts, stats };
}

const opts = { detail: 2, quality: 'high' };
const meshCache = new WeakMap();
function groundMeshes(tile) {
  if (!meshCache.has(tile)) {
    meshCache.set(tile, [...buildTerrain(tile, opts).meshes, ...buildRoads(tile, opts), ...buildAreas(tile, opts)]
      .filter(({ key }) => !/water|mark|lane/.test(key)));
  }
  return meshCache.get(tile);
}

function renderGround(tile, e, n) {
  const x = e - tile.originX, y = n - tile.originY;
  return Math.max(sampleTerrain(tile.terrain, tile.size, x, y),
    ...groundMeshes(tile).map(mesh => surfaceHeight(mesh, x, -y)));
}

export function measureSightline(shot, index, width = 480, height = 270) {
  const site = id[index], [e, n] = project(0, shot.lon, shot.lat);
  const { entry } = plans[site], datum = entry.heightRef === 'sea' ? 0 : entry.groundM;
  const positions = [[], []];
  for (const part of models(index).parts) {
    for (const triangle of part.triangles ?? []) {
      const chapel = index === 0 && part.name !== 'Surveyed promontory' &&
        triangle.every(([x, y, z]) => Math.abs(x) < 6 && y >= 25 && z > -10 && z < 12);
      for (const [x, y, z] of triangle) {
        const [u, v] = frame(site, x, z);
        positions[index !== 0 || chapel ? 1 : 0].push(u, y + datum, -v);
      }
    }
  }
  const meshes = positions.map((vertices, i) => ({ positions: vertices, kind: i + 2, doubleSide: i === 0 }));
  const [tx, ty] = tileOf(0, e, n), [mx, my] = tileOf(0, ...frame(site));
  for (let x = Math.min(tx, mx); x <= Math.max(tx, mx); x++) {
    for (let y = Math.min(ty, my); y <= Math.max(ty, my); y++) {
      const tile = readTile(0, x, y);
      const ground = groundMeshes(tile);
      let surfaces = ground;
      if (index === 0) {
        const terrain = ground.filter(mesh => mesh.key === 'gnd.terrain');
        const overlays = ground.filter(mesh => mesh.key !== 'gnd.terrain');
        const prepared = prepareCliffMount({ tile, terrain, overlays, quality: 'high' }, coastalShards(tile));
        surfaces = [
          ...terrain.flatMap((mesh, i) => prepared.patches[i] ?
            [prepared.patches[i].ground, ...prepared.patches[i].faces] : [mesh]),
          ...overlays.map((mesh, i) => {
            const patch = prepared.overlays?.[i];
            return patch ? { ...mesh, positions: patch.positions ?? mesh.positions, indices: patch.indices ?? mesh.indices } : mesh;
          }),
        ];
      }
      for (const mesh of surfaces) {
        const indices = index === 3 && mesh.indices ?
          vilaFormosaRoadIndices(tile, mesh.key, mesh.positions, mesh.indices) : mesh.indices;
        meshes.push({ ...mesh, indices, originX: tile.originX, originY: tile.originY, kind: 1, doubleSide: true });
      }
    }
  }
  const { hits } = alquevaRays(shot, meshes, { width, height });
  return hits;
}

export function localSurface(parts, x, z) {
  let height = -Infinity;
  for (const part of parts) {
    for (const triangle of part.triangles ?? []) {
      const [[a, y, b], [c, v, d], [e, w, f]] = triangle;
      if (x < Math.min(a, c, e) || x > Math.max(a, c, e) || z < Math.min(b, d, f) || z > Math.max(b, d, f)) continue;
      const cross = (c - a) * (f - b) - (d - b) * (e - a);
      if (Math.abs(cross) < 1e-8) continue;
      const l = ((x - a) * (f - b) - (z - b) * (e - a)) / cross;
      const r = ((c - a) * (z - b) - (d - b) * (x - a)) / cross;
      if (l >= -1e-6 && r >= -1e-6 && l + r <= 1 + 1e-6) height = Math.max(height, y + l * (v - y) + r * (w - y));
    }
  }
  return height;
}

export function measureViews() {
  const meshes = id.map((_, i) => models(i).parts);
  return views.map(([name, index, camera, target, lift]) => {
    const [lon, lat] = unproject(0, ...frame(id[index], ...camera)).map(n => +n.toFixed(8));
    const [e, n] = frame(id[index], ...camera);
    const [tx, ty] = tileOf(0, e, n);
    const tile = readTile(0, tx, ty);
    if (!tile) throw new RangeError(`Missing v10 camera tile ${tx}/${ty}`);
    const { entry } = plans[id[index]], datum = entry.heightRef === 'sea' ? 0 : entry.groundM;
    const baked = renderGround(tile, e, n);
    const model = datum + localSurface(meshes[index], ...camera);
    const groundM = Math.max(baked, model);
    const h = Math.ceil(100 * (groundM + lift)) / 100;
    let enclosing = 0, treeDistance = Infinity;
    for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
      const neighbour = readTile(0, x, y);
      if (!neighbour) continue;
      const east = e - neighbour.originX, north = n - neighbour.originY;
      enclosing += neighbour.buildings.filter(b => inPolygon(b.ring, b.holes, east, north) &&
        h >= b.baseZ && h <= b.groundZ + b.height).length;
      for (const p of neighbour.points) if (p.kind === PT.TREE) treeDistance = Math.min(treeDistance, Math.hypot(p.x - east, p.y - north));
    }
    const [te, tn] = frame(id[index], ...target);
    const yaw = +Math.atan2(e - te, tn - n).toFixed(4);
    const pitch = +Math.atan2(datum + target[2] - h, Math.hypot(te - e, tn - n)).toFixed(4);
    const shot = { name, lat, lon, h, yaw, pitch, time: 15, mode: 'fly', wait: 25,
      date: '2026-06-21', weather: 'clear_nortada',
      // Capture obtains its datum from collision. Use an absolute elevation
      // if the rendered surface or the reconstructed cliff changes that datum.
      ...(Math.abs(groundM - sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY)) <= .07
        ? { eye: lift, clear: 0, clearMargin: lift } : {}),
    };
    return { shot, h, baked, model: Number.isFinite(model) ? model : null, groundM, lift, enclosing, treeDistance };
  });
}

async function writeEvidence() {
  const dir = new URL('./evidence/w287/', import.meta.url);
  await mkdir(dir, { recursive: true });
  const angles = [Math.PI, 0, .13, 0];
  for (const [index, site] of id.entries()) {
    const { parts } = models(index);
    const bounds = bounds3(parts);
    const { parts: plan } = plans[site];
    const projectPlan = ({ rings }) => rings.map(ring => ring.map(([x, z]) => [x, -z]));
    const outlines = Object.values(plan).filter(({ osm }) => osm[0] !== 'l').flatMap(projectPlan);
    const traces = [plan.coast, plan.fort, plan.axis].filter(Boolean).flatMap(projectPlan);
    const angle = angles[index], c = Math.cos(angle), s = Math.sin(angle);
    const elevation = ([x, y, z]) => [c * x + s * z, y, -s * x + c * z];
    const pad = 3;
    for (const [kind, view, rings] of [['plan', ([x, y, z]) => [x, -z, y], outlines],
      ['elevation', elevation, []]]) {
      const projected = parts.flatMap(part => part.points.map(view));
      const box = {
        minX: Math.min(...projected.map(p => p[0])) - pad, maxX: Math.max(...projected.map(p => p[0])) + pad,
        minY: Math.min(...projected.map(p => p[1])) - pad, maxY: Math.max(...projected.map(p => p[1])) + pad,
      };
      await writeFile(new URL(`${site}-${kind}.png`, dir), draw(parts, rings, view, box,
        { shaded: true, lines: kind === 'plan' ? traces : [] }));
    }
    console.log(site, bounds);
  }
  const audit = measureViews();
  await writeFile(new URL('./w287-cameras.json', import.meta.url),
    '[\n' + audit.map(({ shot }) => '  ' + JSON.stringify(shot)).join(',\n') + '\n]\n');
  await writeFile(new URL('camera-clearance.json', dir), JSON.stringify(audit, null, 2) + '\n');
  console.log(audit.map(({ shot, baked, model, treeDistance, enclosing }) =>
    [shot.name, +baked.toFixed(2), model, +treeDistance.toFixed(1), enclosing]));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await writeEvidence();
