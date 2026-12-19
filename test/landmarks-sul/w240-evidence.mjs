import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { BF } from '../../shared/enums.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { build as buildHeritage } from '../../client/heritage/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as nationalModels from '../../client/landmarks/models.js';
import { LANDMARKS as national } from '../../client/landmarks/registry.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { plans } from '../../client/landmarks/sul/w240-plans.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { featurePoints, readNearby } from '../../client/landmarks/sul/survey.mjs';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';
import { adapter, draw, partsFor, meshStats } from '../landmarks/elevations.mjs';
import { percentile } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const target = new URL('./evidence/w240/', import.meta.url);
const readTile = tileReader(new URL('data/tiles-v10/', root));
const ctx = { THREE: adapter, settings: { quality: 'high' } };
const opts = { quality: 'high', detail: 1, level: 0 };
const revision = 'bc1b95b';
const tavira = 'ponte-antiga-de-tavira', vicente = 'farol-do-cabo-de-sao-vicente';
const createNational = nationalModels.createLandmark;
const rows = [...Object.keys(plans), tavira, vicente].map(id =>
  [...LANDMARKS, ...national].find(row => row.id === id));
const cm = value => +value.toFixed(2);
const xyz = ([x, z, y]) => [x, y, z];
const planView = ([x, y, z]) => [x, -z, y];
const frontView = ([x, y, z]) => [x, y, z];

async function baseline() {
  const paths = ['index.js', 'infrastructure.js', 'registry.js', 'fortifications.js', 'civic.js'];
  const sources = new Map(paths.map(name => {
    const path = 'client/landmarks/sul/' + name;
    return [new URL(path + '?w240-baseline', root).href,
      execFileSync('git', ['show', revision + ':' + path], { cwd: root, encoding: 'utf8' })];
  }));
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith('?w240-baseline') && paths.includes(specifier.slice(2))) {
        return { url: new URL(specifier + '?w240-baseline', context.parentURL).href, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      return sources.has(url) ? { source: sources.get(url), format: 'module', shortCircuit: true } :
        next(url, context);
    },
  });
  try { return await import(new URL('client/landmarks/sul/index.js?w240-baseline', root)); }
  finally { hook.deregister(); }
}

function frame(row) {
  const origin = project(0, row.lon, row.lat), angle = row.rotationDeg * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle), [e, n] = origin;
  const tile = readTile(0, ...tileOf(0, e, n));
  const base = row.heightRef === 'sea' ? 0 :
    sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
  return {
    origin, base,
    world: ([x, z]) => [e + x * c - z * s, n - x * s - z * c],
    local: (east, north, y) => [(east - e) * c - (north - n) * s, y - base,
      -(east - e) * s - (north - n) * c],
  };
}

const terrainCache = new WeakMap();
function terrainAt(tile) {
  if (!terrainCache.has(tile)) {
    const terrain = ground.buildTerrain(tile, opts).meshes.find(mesh => mesh.key === 'gnd.terrain');
    const patch = buildCliffPatch(terrain, tile, 'high');
    terrainCache.set(tile, [patch?.ground ?? terrain, ...patch?.faces ?? []]);
  }
  return terrainCache.get(tile);
}

function triangleY(x, z, a, b, d) {
  const ax = b[0] - a[0], az = b[2] - a[2], bx = d[0] - a[0], bz = d[2] - a[2];
  const det = ax * bz - az * bx;
  if (Math.abs(det) < 1e-6) return -Infinity;
  const u = ((x - a[0]) * bz - (z - a[2]) * bx) / det;
  const v = (ax * (z - a[2]) - az * (x - a[0])) / det;
  if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) return -Infinity;
  return a[1] + u * (b[1] - a[1]) + v * (d[1] - a[1]);
}

function terrainHeight(e, n) {
  const tile = readTile(0, ...tileOf(0, e, n));
  if (!tile) return 0;
  const x = e - tile.originX, z = tile.originY - n;
  let height = -Infinity;
  for (const { positions, indices } of terrainAt(tile)) {
    for (let i = 0; i < (indices?.length ?? positions.length / 3); i += 3) {
      const a = (indices?.[i] ?? i) * 3, b = (indices?.[i + 1] ?? i + 1) * 3, c = (indices?.[i + 2] ?? i + 2) * 3;
      if ((positions[a] > x && positions[b] > x && positions[c] > x) ||
          (positions[a] < x && positions[b] < x && positions[c] < x) ||
          (positions[a + 2] > z && positions[b + 2] > z && positions[c + 2] > z) ||
          (positions[a + 2] < z && positions[b + 2] < z && positions[c + 2] < z)) continue;
      height = Math.max(height,
        triangleY(x, z, positions.subarray(a, a + 3), positions.subarray(b, b + 3), positions.subarray(c, c + 3)));
    }
  }
  if (!Number.isFinite(height)) throw new Error('No rendered triangle at ' + [e, n]);
  return height;
}

function planBounds(points, view, padding) {
  const dimensions = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const point of points) {
    const [x, y] = view(point);
    dimensions.minX = Math.min(dimensions.minX, x - padding);
    dimensions.maxX = Math.max(dimensions.maxX, x + padding);
    dimensions.minY = Math.min(dimensions.minY, y - padding);
    dimensions.maxY = Math.max(dimensions.maxY, y + padding);
  }
  return dimensions;
}

function meshPart(mesh, tile, site, color, maxDistance) {
  const { indices, positions } = mesh;
  const world = i => site.local(tile.originX + positions[i * 3],
    tile.originY - positions[i * 3 + 2], positions[i * 3 + 1]);
  const triangles = [];
  for (let i = 0; i < (indices?.length ?? positions.length / 3); i += 3) {
    const a = world(indices?.[i] ?? i), b = world(indices?.[i + 1] ?? i + 1),
      c = world(indices?.[i + 2] ?? i + 2);
    if ([a, b, c].some(point => Math.hypot(point[0], point[2]) < maxDistance)) triangles.push([a, b, c]);
  }
  return { color, points: [], triangles };
}

function tileParts(row, site, radius) {
  const [e, n] = site.origin;
  const [minX, minY] = tileOf(0, e - radius, n - radius);
  const [maxX, maxY] = tileOf(0, e + radius, n + radius);
  const land = [], old = [];
  for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
    const tile = readTile(0, x, y);
    if (!tile) continue;
    for (const mesh of terrainAt(tile)) {
      const { triangles } = meshPart(mesh, tile, site, [151, 148, 112], radius);
      const dry = [], wet = [];
      for (const face of triangles) {
        const side = face.every(([, y]) => y + site.base < .12) ? wet : dry;
        side.push(face);
      }
      land.push({ triangles: dry, color: [151, 148, 112] }, { triangles: wet, color: [104, 151, 157] });
    }
    if (!plans[row.id]?.entry) continue;
    const claims = tile.buildings.filter(building => row.osmIds.includes(building.id));
    for (const mesh of buildings.buildBuildings({ ...tile, buildings: claims }, { ...opts, infillPlan: [] })) {
      old.push(meshPart(mesh, tile, site, [181, 170, 143], radius));
    }
    const roads = tile.roads.filter(road => row.lineIds?.includes(road.id));
    for (const mesh of buildHeritage({ ...tile, roads, buildings: [], points: [] }, opts).meshes ?? []) {
      old.push(meshPart(mesh, tile, site, [172, 159, 129], radius));
    }
  }
  return { land, old };
}

function combine(images) {
  const decoded = images.map(decodePng), [a, b, c, d] = decoded;
  const gap = 8, step = (a.width + b.width + gap) * (a.height + c.height + gap) > 4_000_000 ? 2 : 1;
  const width = Math.ceil((a.width + b.width + gap) / step);
  const height = Math.ceil((a.height + c.height + gap) / step);
  const rgba = new Uint8Array(width * height * 4).fill(255);
  for (const [image, left, top] of [[a, 0, 0], [b, a.width + gap, 0], [c, 0, a.height + gap],
    [d, a.width + gap, a.height + gap]]) {
    for (let y = 0; y < image.height; y += step) {
      if (step === 1) {
        rgba.set(image.rgba.subarray(y * image.width * 4, (y + 1) * image.width * 4),
          ((y + top) * width + left) * 4);
      } else {
        for (let x = 0; x < image.width; x += step) {
          const i = (y * image.width + x) * 4;
          rgba.set(image.rgba.subarray(i, i + 4), (Math.floor((y + top) / step) * width +
            Math.floor((x + left) / step)) * 4);
        }
      }
    }
  }
  return encodePng({ width, height, rgba });
}

async function render() {
  const previous = await baseline();
  for (const row of rows) {
    const site = frame(row), id = row.id, control = plans[id];
    const current = id === vicente ? createNational(id, ctx) : createLandmark(id, ctx);
    const prior = id === vicente ? current : control?.entry ? null : previous.createLandmark(id, ctx);
    try {
      if (id === vicente) nationalModels.prepareLandmarkLevels?.(current);
      const island = Boolean(control?.shelfProfiles);
      const parts = partsFor(current), radius = id === vicente ? 102 : island ? 230 : row.radius + 22;
      const { land, old } = tileParts(row, site, radius);
      const before = prior ? partsFor(prior) : old;
      const survey = control?.parts ?? SURVEY[id].parts;
      let rings = Object.values(survey).flatMap(({ rings }) => rings).filter(ring => ring.length > 1);
      if (id === vicente) {
        rings = [];
        const directory = fileURLToPath(new URL('data/features-v4', root));
        for await (const feature of readNearby(directory, ...site.origin, radius)) {
          if (!row.osmIds.includes(feature.id) && ![462094092, 1319860360, 1243266332].includes(feature.id)) continue;
          rings.push(featurePoints(feature).map(([e, n]) => {
            const [x, y, z] = site.local(e, n, site.base);
            return [x, z, y];
          }));
        }
      }
      const lines = rings.map(ring => [...ring, ring[0]].map(xyz));
      const points = parts.flatMap(part => part.points).concat(lines.flat());
      if (id === vicente || island) points.push([-radius * .7, -site.base, radius * .55]);
      const layouts = [planView, frontView].flatMap(view => {
        const box = planBounds(points, view, island ? 7 : 6);
        const overlays = view === planView ? { lines: lines.map(line => line.map(view)), shaded: true } : { shaded: true };
        return [before, parts].map(model => draw([...land, ...model], [], view, box, overlays));
      });
      await writeFile(new URL(id + '.png', target), combine(layouts));
      console.log(id, current.levels.map(({ object }) => meshStats(object)));
      if (island) {
        const outline = control.parts.fort.rings[0].map(xyz);
        const projected = [planView, frontView].flatMap(view => {
          const box = view === planView ? planBounds(outline, view, 5) : { minX: -22, maxX: 22, minY: -7, maxY: 6 };
          const overlays = view === planView ? { lines: [[...outline, outline[0]].map(view)], shaded: true } :
            { shaded: true };
          return [before, parts].map(model => draw([...land, ...model], [], view, box, overlays));
        });
        await writeFile(new URL('pessegueiro-fort-detail.png', target), combine(projected));
      }
    } finally {
      if (prior && prior !== current) disposeLandmark(prior);
      disposeLandmark(current);
    }
  }
}

function inside(ring, x, y) {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    if ((ring[i + 1] > y) !== (ring[j + 1] > y) &&
      x < (ring[j] - ring[i]) * (y - ring[i + 1]) / (ring[j + 1] - ring[i + 1]) + ring[i]) hit = !hit;
  }
  return hit;
}

async function cameras() {
  const offsets = {
    'forte-de-santo-alberto-do-pessegueiro': [[0, 175, 68, 0, 0, 4], [-33, 2, 1.7, 0, 0, 1]],
    'forte-de-nossa-senhora-da-queimada': [[25, 115, 58, 0, 0, 2], [4, 33, 1.7, .87, 13.4, 2.2]],
    'castelo-de-silves': [[40, 139, 75, 0, 0, 3], [-38, 77, 1.7, -31.3, 62, 2.4]],
    'se-de-silves': [[37, 71, 54, 0, 0, 8], [-.3, 35, 1.7, -.7, 20.86, 6]],
    [tavira]: [[-25, -84, 55, 0, 0, 4], [-60, 13, 1.7, -15, 0, 3.8]],
    [vicente]: [[64, 56, 117, 0, 0, 9], [-38, -57, 1.7, 5.1, -4.9, 9]],
  };
  const shots = [], checks = [];
  for (const row of rows) {
    const site = frame(row);
    const model = row.id === vicente ? createNational(row.id, ctx) : createLandmark(row.id, ctx);
    const parts = partsFor(model);
    try {
      for (const [i, [x, z, delta, tx, tz, ty]] of offsets[row.id].entries()) {
        const [e, n] = site.world([x, z]), [te, tn] = site.world([tx, tz]);
        const tile = readTile(0, ...tileOf(0, e, n));
        if (!tile) throw new Error('Pose missing v10 L0: ' + row.id);
        const groundZ = terrainHeight(e, n), h = groundZ + delta;
        const blockers = tile.buildings.filter(b => inside(b.ring, e - tile.originX, n - tile.originY) &&
          h < b.groundZ + b.height && h > b.baseZ - .5).map(b => b.id);
        const modelHeights = parts.flatMap(({ triangles }) => triangles.map(([a, b, d]) => triangleY(x, z, a, b, d)))
          .filter(Number.isFinite);
        const name = row.id + (i ? '-eye' : '-aerial');
        if (blockers.length || modelHeights.some(y => y + site.base > h)) {
          throw new Error(JSON.stringify({ name, blockers, modelHeights, groundZ }));
        }
        const [lon, lat] = unproject(0, e, n).map(deg => +deg.toFixed(8));
        shots.push({ name, lat, lon, h: cm(h), yaw: +Math.atan2(e - te, tn - n).toFixed(4),
          pitch: +Math.atan2(site.base + ty - h, Math.hypot(te - e, tn - n)).toFixed(4),
          time: 14.5, date: '2026-06-21', weather: 'clear_nortada', mode: 'fly', wait: 32 });
        checks.push({ name, tile: `0/0/${tile.x}/${tile.y}`, ground: cm(groundZ), height: cm(delta) });
      }
    } finally { disposeLandmark(model); }
  }
  await writeFile(new URL('cameras.json', target), JSON.stringify(validateCameras(shots, { complete: true }), null, 2) + '\n');
  await writeFile(new URL('camera-ground.json', target), JSON.stringify(checks, null, 2) + '\n');
  console.log(checks);
}

async function timing() {
  const previous = await baseline();
  const oldIds = [...previous.LANDMARKS, ...national].map(row => row.id);
  const currentIds = [...LANDMARKS, ...national].map(row => row.id);
  const modules = { ground, buildings, props, plugins: { heritage: buildHeritage, landscape: buildLandscape } };
  const results = [];
  for (const row of rows) {
    if (row.id === vicente) continue;
    const [x, y] = tileOf(0, ...project(0, row.lon, row.lat)), tile = readTile(0, x, y);
    await ground.prepareWaterfront(tile);
    const phase = { zone: 0, level: 0, x, y, key: `0/0/${x}/${y}`, time: 14.5, quality: 'high' };
    const ids = row.osmIds;
    const refreshed = { ...tile, buildings: tile.buildings.map(b => !ids.includes(b.id) ? b :
      { ...b, flags: b.flags | BF.LANDMARK, landmark: row.id }) };
    const masked = { ...modules, plugins: { ...modules.plugins, heritage: (input, options) =>
      buildHeritage(input, { ...options, landmarkWallIds: row.lineIds }) } };
    const runs = [
      [tile, oldIds, modules, plans[row.id]?.entry ? null : previous.createLandmark],
      [tile, currentIds, modules, createLandmark],
      [refreshed, currentIds, masked, createLandmark],
    ];
    const batch = 8, orders = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0], [1, 0, 2], [0, 2, 1]];
    const pairs = orders.length * 2;
    async function run([input, landmarkIds, api, factory]) {
      const inputs = Array.from({ length: batch }, () => structuredClone(input));
      for (const fresh of inputs) await ground.prepareWaterfront(fresh);
      const cpu = process.threadCpuUsage(), wall = performance.now();
      for (const fresh of inputs) {
        await buildTilePayload({ ...phase, landmarkIds }, fresh, api);
        if (factory) disposeLandmark(factory(row.id, ctx));
      }
      const { user, system } = process.threadCpuUsage(cpu);
      return { cpu: (user + system) / 1000 / batch, wall: (performance.now() - wall) / batch };
    }
    const samples = runs.map(() => []);
    for (let i = 0; i < pairs + 2; i++) {
      for (const j of orders[i % orders.length]) {
        const sample = await run(runs[j]);
        if (i >= 2) samples[j].push(sample);
      }
    }
    const stats = samples.map(list => Object.fromEntries(['cpu', 'wall'].map(key => [key,
      [.50, .95].map(p => cm(percentile(list.map(sample => sample[key]), p)))])));
    const ratios = samples.slice(1).map(list => percentile(list.map(({ cpu }, i) => cpu / samples[0][i].cpu), .5));
    const result = { id: row.id, tile: phase.key, batch, pairs, stats, ratios, samples };
    results.push(result);
    console.log(row.id, stats, ratios);
  }
  await writeFile(new URL('timing.json', target), JSON.stringify({ revision, results }, null, 2) + '\n');
}

await mkdir(target, { recursive: true });
const command = process.argv[2] ?? 'render';
await ({ render, cameras, timing })[command]();
