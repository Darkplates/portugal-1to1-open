import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { W237_SURVEY } from '../../client/landmarks/centro/w237-data.js';
import { tileSurvey } from '../../client/landmarks/centro/w237-survey.mjs';
import { containsPoint } from '../../client/buildings/polygon.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import { build as landscape } from '../../client/landscape/build.js';
import { build as ocean } from '../../client/ocean/build.js';
import { BF } from '../../shared/enums.js';
import { project, unproject } from '../../shared/geo.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { adapter as THREE, draw, partsFor, meshStats } from '../landmarks/elevations.mjs';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { percentile } from '../shared/paired-timing.mjs';

const output = new URL('./evidence/w237/', import.meta.url);
const baseline = 'd3837df';
const ids = Object.keys(W237_SURVEY);
const { tileAt, ground: sample } = tileSurvey();
const round = (value, digits = 3) => +value.toFixed(digits);

function frame(site) {
  const [offsetE, offsetN] = project(0, site.lon, site.lat);
  const angle = site.rotationDeg * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  return ([x, z]) => [offsetE + c * x - s * z, offsetN - s * x - c * z];
}

async function loadBaseline() {
  const folder = new URL('../../client/landmarks/centro/', import.meta.url);
  const paths = ['index.js', 'registry.js', 'materials.js', 'fortifications.js', 'architecture-models.js', 'settlements.js'];
  const sources = new Map(paths.map(name => [new URL(name, folder).href,
    execFileSync('git', ['show', `${baseline}:client/landmarks/centro/${name}`], { encoding: 'utf8' })]));
  const tag = '?w237-before';
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      return context.parentURL?.endsWith(tag) && sources.has(result.url)
        ? { ...result, url: result.url + tag, shortCircuit: true } : result;
    },
    load(url, context, next) {
      return url.endsWith(tag) ? { source: sources.get(url.slice(0, -tag.length)), format: 'module', shortCircuit: true }
        : next(url, context);
    },
  });
  try { return await import(new URL('index.js' + tag, folder)); }
  finally { hook.deregister(); }
}

const plan = ([x, y, z]) => [x, -z, y];
function elevation(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return ([x, y, z]) => [c * x + s * z, y, -s * x + c * z];
}

function boxOf(points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return { minX: Math.floor(Math.min(...xs) - 3), minY: Math.floor(Math.min(...ys) - 3),
    maxX: Math.ceil(Math.max(...xs) + 3), maxY: Math.ceil(Math.max(...ys) + 3) };
}

async function islandGround(site) {
  const toZone = frame(site), shore = site.parts[2].rings[0];
  const mesh = { color: [104, 108, 78], points: [], triangles: [] };
  const grid = new Map(), step = 5;
  const point = (x, z) => {
    const key = x * 1000 + z;
    if (!grid.has(key)) grid.set(key, sample(toZone([x, z])).then(h => [x, h - site.groundM, z]));
    return grid.get(key);
  };
  const cells = [];
  for (let x = -300; x < 45; x += step) for (let z = -60; z < 45; z += step) {
    if (!containsPoint(shore, x + step / 2, z + step / 2)) continue;
    cells.push(Promise.all([point(x, z), point(x, z + step), point(x + step, z + step), point(x + step, z)]));
  }
  for (const [a, b, c, d] of await Promise.all(cells)) {
    mesh.points.push(a, b, c, d);
    mesh.triangles.push([a, b, c], [a, c, d]);
  }
  return mesh;
}

async function renderEvidence(old) {
  const geometry = {};
  for (const [i, id] of ids.entries()) {
    const site = W237_SURVEY[id], ctx = { THREE, settings: { quality: 'high' }, groundZ: site.groundM };
    const before = old.createLandmark(id, ctx), after = createLandmark(id, ctx, 0);
    before.rotation.y = (site.rotationDeg - old.LANDMARKS.find(row => row.id === id).rotationDeg) * Math.PI / 180;
    const environment = i === 0 ? [await islandGround(site)] : [];
    const versions = { before: [...environment, ...partsFor(before)], after: [...environment, ...partsFor(after)] };
    const rings = site.parts.filter(p => p.ref[0] === 'b').flatMap(p =>
      p.rings.map(ring => ring.map(([x, z]) => [x, p.y, z])));
    const shore = i === 0 ? site.parts[2].rings[0].map(([x, z]) => [x, site.waterM - site.groundM, z]) : [];
    for (const [label, view] of [['plan', plan], ['elevation', elevation([.12, -2.40, .10][i])]]) {
      const all = [...versions.before, ...versions.after].flatMap(p => p.points.map(view));
      const projected = rings.map(ring => ring.map(view));
      const shores = label === 'plan' && shore.length ? [[...shore, shore[0]].map(view)] : [];
      const box = boxOf(all.concat(projected.flat(), shores.flat()));
      for (const [phase, parts] of Object.entries(versions)) {
        await writeFile(new URL(`${id}-${label}-${phase}.png`, output),
          draw(parts, projected, view, box, { lines: shores, shaded: true }));
      }
    }
    geometry[id] = { before: meshStats(before), after: [] };
    for (const tier of [0, 1, 2]) {
      const model = createLandmark(id, ctx, tier);
      geometry[id].after.push(meshStats(model));
      disposeLandmark(model);
    }
    disposeLandmark(before);
    disposeLandmark(after);
  }
  await writeFile(new URL('geometry.json', output), JSON.stringify(geometry, null, 2) + '\n');
}

const cameraPoses = [
  [['almourol-north-bank-eye', [24, -120], [0, 0], 31, 1.7],
    ['almourol-island-68m', [-91, -172], [-93, 0], 25, 68]],
  [['bucaco-arcade-eye', [21, -41], [3, -18], 398, 1.7],
    ['bucaco-forest-64m', [50, -79], [-3, -5], 401, 64]],
  [['piodao-church-eye', [-1, 23], [-1, 8], 692, 1.7],
    ['piodao-amphitheatre-68m', [31, 100], [-49, -10], 697, 68]],
];

export async function cameras() {
  const shots = [];
  for (const [i, id] of ids.entries()) {
    const site = W237_SURVEY[id], toZone = frame(site);
    for (const [name, eye, aim, aimH, above] of cameraPoses[i]) {
      const from = toZone(eye), to = toZone(aim);
      const datum = await sample(from), h = datum + above;
      const tile = await tileAt(from);
      const x = from[0] - tile.originX, y = from[1] - tile.originY;
      if (tile.buildings.some(b => {
        const ring = Array.from({ length: b.ring.length / 2 }, (_, index) =>
          [b.ring[index * 2], b.ring[index * 2 + 1]]);
        return containsPoint(ring, x, y) && h < b.groundZ + b.height + .2;
      })) throw new Error(name + ' intersects a v10 building');
      if (site.parts.some(p => p.ref[0] === 'b' && containsPoint(p.rings[0], ...eye))) {
        throw new Error(name + ' intersects a surveyed building');
      }
      const [lon, lat] = unproject(0, ...from);
      const e = to[0] - from[0], n = to[1] - from[1];
      shots.push({ name, lat: round(lat, 8), lon: round(lon, 8), h: round(h),
        yaw: round(Math.atan2(-e, n), 5), pitch: round(Math.atan2(aimH - h, Math.hypot(e, n)), 5),
        time: 14.5, date: '2026-06-21', mode: 'fly', wait: 50, weather: 'clear_nortada' });
    }
  }
  validateCameras(shots);
  return shots;
}

async function timing(old) {
  const modules = { ground, buildings, props, plugins: { landscape, ocean } };
  const result = {};
  for (const [id, site] of Object.entries(W237_SURVEY)) {
    const point = project(0, site.lon, site.lat);
    const tile = await tileAt(point);
    const record = LANDMARKS.find(entry => entry.id === id);
    const claimed = { ...tile, buildings: tile.buildings.map(b => record.osmIds.includes(b.id)
      ? { ...b, landmark: id, flags: b.flags | BF.LANDMARK } : b) };
    const key = `0/0/${tile.x}/${tile.y}`;
    const request = { ...tile, key, quality: 'high', baseOnly: true, landmarkIds: ids };
    const context = { THREE: HEADLESS_THREE, settings: { quality: 'high' }, groundZ: site.groundM };
    const run = async variant => {
      await buildTilePayload(request, variant ? claimed : tile, modules);
      const model = (variant ? createLandmark : old.createLandmark)(id, context);
      model.position.set(point[0] - tile.originX, site.groundM, -(point[1] - tile.originY));
      model.rotation.y = -record.rotationDeg * Math.PI / 180;
      const resources = new Set();
      model.traverse(child => {
        if (child.geometry) resources.add(child.geometry);
        if (child.material) resources.add(child.material);
      });
      disposeLandmark(model);
    };
    const cpu = [[], []], wall = [[], []], repeat = 16;
    for (let pair = -3; pair < 14; pair++) {
      for (const variant of pair % 2 ? [1, 0] : [0, 1]) {
        const usage = process.threadCpuUsage(), clock = performance.now();
        for (let j = 0; j < repeat; j++) await run(variant);
        const elapsed = process.threadCpuUsage(usage);
        if (pair >= 0) {
          cpu[variant].push((elapsed.user + elapsed.system) / (1000 * repeat));
          wall[variant].push((performance.now() - clock) / repeat);
        }
      }
    }
    const quantiles = batches => batches.map(series =>
      ({ p50: round(percentile(series, .5)), p95: round(percentile(series, .95)) }));
    result[id] = { tile: key, baseline,
      threadCpuMs: quantiles(cpu), wallMs: quantiles(wall),
      cpuP50Ratio: round(percentile(cpu[1], .5) / percentile(cpu[0], .5)) };
    console.log(id, result[id]);
  }
  await writeFile(new URL('timing.json', output), JSON.stringify(result, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await mkdir(output, { recursive: true });
  const old = await loadBaseline();
  if (process.argv.includes('--timing')) await timing(old);
  else {
    await renderEvidence(old);
    await writeFile(new URL('cameras.json', output), JSON.stringify(await cameras(), null, 2) + '\n');
  }
}
