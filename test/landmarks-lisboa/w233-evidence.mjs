import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { W233_SURVEY } from '../../client/landmarks/lisboa/w233-data.js';
import { tileGround } from '../../client/landmarks/lisboa/w233-survey.mjs';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { flushSurfaces } from '../../client/landmarks/lisboa/geometry.js';
import { regionalMaterials } from '../../client/landmarks/lisboa/materials.js';
import { pitched } from '../../client/landmarks/lisboa/w233-geometry.js';
import { cutTerrainApertures, tileApertures } from '../../client/landmarks/lisboa/w233-apertures.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as props from '../../client/props/build.js';
import { build as buildLandscape } from '../../client/landscape/build.js';
import { build as buildOcean } from '../../client/ocean/build.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { BF } from '../../shared/enums.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { decodePng } from '../../tools/qa/png.mjs';
import { adapter as THREE, draw, partsFor, meshStats } from '../landmarks/elevations.mjs';
import { percentile } from '../shared/paired-timing.mjs';

const repo = new URL('../../', import.meta.url);
const out = new URL('./evidence/w233/', import.meta.url);
const baseline = '2f7c368';
const ids = Object.keys(W233_SURVEY);
const original = new Set(ids.slice(0, 2));
const ctx = site => ({ THREE, settings: { quality: 'high' }, groundZ: site.groundM });
const one = (id, role) => W233_SURVEY[id].parts.find(p => p.role === role);
const rounded = (x, digits = 3) => +x.toFixed(digits);

function frame(site) {
  const [offsetE, offsetN] = project(0, site.lon, site.lat);
  const angle = site.rotationDeg * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  return ([x, z]) => [offsetE + c * x - s * z, offsetN - s * x - c * z];
}

async function loadBaseline() {
  const root = new URL('client/landmarks/lisboa/', repo);
  const files = ['index.js', 'registry.js', 'palaces.js', 'structures.js'];
  const sources = new Map(files.map(file => [new URL(file, root).href,
    execFileSync('git', ['show', `${baseline}:client/landmarks/lisboa/${file}`],
      { cwd: fileURLToPath(repo), encoding: 'utf8' })]));
  const tag = '?w233-before';
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      return context.parentURL?.endsWith(tag) && sources.has(result.url)
        ? { ...result, url: result.url + tag, shortCircuit: true } : result;
    },
    load(url, context, next) {
      const source = url.endsWith(tag) && sources.get(url.slice(0, -tag.length));
      return source ? { format: 'module', source, shortCircuit: true } : next(url, context);
    },
  });
  try { return (await import(new URL('index.js' + tag, root))).createLandmark; }
  finally { hook.deregister(); }
}

const tileCache = new Map();
function tileAt(point) {
  const [x, y] = tileOf(0, ...point);
  const key = `${x}/${y}`;
  if (!tileCache.has(key)) {
    tileCache.set(key, readFile(new URL(`data/tiles-v10/0/0/${key}.bin.gz`, repo))
      .then(bytes => decodeTile(gunzipSync(bytes))));
  }
  return tileCache.get(key);
}

async function genericBefore(site) {
  const materials = regionalMaterials(THREE, ['white', 'tile']);
  const g = new ModelBuilder(THREE, materials, 'Baked buildings');
  g.surfaces = new Map();
  const toZone = frame(site);
  for (const part of site.parts.filter(p => p.type === 'b')) {
    const corners = part.points[0].map(toZone);
    const middle = [0, 1].map(axis => {
      const coordinates = corners.map(p => p[axis]);
      return (Math.min(...coordinates) + Math.max(...coordinates)) / 2;
    });
    const tile = await tileAt(middle);
    const baked = tile.buildings.find(b => b.id === part.id);
    if (!baked) throw new Error('Missing v10 building ' + part.id);
    const base = baked.baseZ - site.groundM - .50;
    const top = baked.groundZ + baked.height - site.groundM;
    pitched(g, part, 'white', baked.roofHeight > 0 ? 'tile' : 'white', base,
      top - baked.roofHeight, baked.roofHeight);
  }
  flushSurfaces(g);
  return g.finish();
}

const plan = ([x, y, z]) => [x, -z, y];
const facade = (angle) => ([x, y, z]) => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [c * x + s * z, y, -s * x + c * z];
};
const boxOf = points => {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return { minX: Math.floor(Math.min(...xs) - 3), minY: Math.floor(Math.min(...ys) - 3),
    maxX: Math.ceil(Math.max(...xs) + 3), maxY: Math.ceil(Math.max(...ys) + 3) };
};
const close = (minX, minY, maxX, maxY) => ({ minX, minY, maxX, maxY });
const inPlan = (x0, x1, z0, z1) => ([x, , z]) => x >= x0 && x <= x1 && z >= z0 && z <= z1;

function restrict(parts, contains) {
  if (!contains) return parts;
  return parts.map(part => ({ ...part, points: part.points.filter(contains),
    triangles: part.triangles?.filter(face => face.every(contains)) || [] }));
}

async function renderEvidence() {
  const baselineFactory = await loadBaseline();
  const report = {};
  for (const [i, id] of ids.entries()) {
    const site = W233_SURVEY[id];
    const after = createLandmark(id, ctx(site));
    const before = original.has(id) ? baselineFactory(id, ctx(site)) : await genericBefore(site);
    try {
      const versions = { before: partsFor(before), after: partsFor(after) };
      const footprint = site.parts.filter(p => p.type === 'b').flatMap(p =>
        p.points.map(ring => ring.map(([x, z]) => [x, p.y, z])));
      const all = [...versions.before, ...versions.after]
        .flatMap(p => p.points).concat(footprint.flat());
      const elevation = facade([.946, -.38, .07, .14, -.25][i]);
      const shots = [
        ['plan', plan, boxOf(all.map(plan))],
        ['elevation', elevation, boxOf(all.map(elevation))],
      ];
      if (i === 0) shots.push(
        ['garden-front', elevation, close(-25, -8, 26, 28), inPlan(-24, 22, -18, 19)],
        ['chapel', facade(2.48), close(37, 3, 58, 26), inPlan(-22, -5, 47, 69)],
        ['well-mouth', plan, close(-85, -208, -70, -191)],
      );
      if (i === 1) shots.push(['memorial', facade(.05), close(187, -15.5, 226, 1.1)]);
      if (i === 4) shots.push(['fort', plan, close(94, -225, 146, -171)]);
      for (const [name, view, box, contains] of shots) {
        const rings = footprint.filter(ring => !contains || ring.every(contains)).map(ring => ring.map(view));
        const lines = site.parts.filter(p => p.line).map(p => p.line.map(([x, z, y]) => view([x, y, z])));
        const images = Object.entries(versions).map(([phase, parts]) => ({
          phase, png: draw(restrict(parts, contains), rings, view, box, { lines, shaded: true }),
        }));
        const [[w, h], [ww, hh]] = images.map(({ png }) => {
          const { width, height } = decodePng(png);
          return [width, height];
        });
        if (w !== ww || h !== hh) throw new Error('Unmatched image dimensions ' + name);
        for (const { phase, png } of images) await writeFile(new URL(`${id}-${name}-${phase}.png`, out), png);
      }
      report[id] = { baseline: meshStats(before), after: after.levels.map(({ object }) => meshStats(object)) };
    } finally {
      disposeLandmark(before);
      disposeLandmark(after);
    }
  }
  await writeFile(new URL('geometry.json', out), JSON.stringify(report, null, 2) + '\n');
}

async function cameras() {
  const sample = tileGround();
  const shots = [];
  async function add(id, name, from, to, { above, h, fog } = {}) {
    const survey = W233_SURVEY[id], toZone = frame(survey);
    const observer = toZone(from);
    const [lon, lat] = unproject(0, ...observer);
    const [e, n] = observer;
    const [targetE, targetN] = toZone(to);
    const height = h ?? (await sample(observer)) + (above ?? 1.8);
    const distance = Math.hypot(targetE - e, targetN - n);
    const yaw = Math.atan2(e - targetE, targetN - n);
    const pitch = Math.atan2(survey.groundM + to[2] - height, distance);
    shots.push({ name, lat: rounded(lat, 8), lon: rounded(lon, 8), h: rounded(height), yaw: rounded(yaw, 5),
      pitch: rounded(pitch, 5), time: 14.5, date: '2026-06-21', mode: 'fly', wait: 50,
      weather: fog ? 'fog_sintra' : 'clear_nortada' });
  }
  const [regaleira, roca, novo, velho, portinho] = ids;
  await add(regaleira, 'regaleira-garden-eye', [-33.7, 29], [-5, 4, 9]);
  await add(regaleira, 'regaleira-garden-60m-fog', [-64, 86], [-5, 18, 12], { above: 60, fog: true });
  await add(regaleira, 'regaleira-chapel-eye', [-20.3, 43], [-13, 57, 12.5]);
  const well = one(regaleira, 'well');
  await add(regaleira, 'regaleira-well-overhead', [well.at[0] + .7, well.at[1] + 1.1],
    [well.at[0], well.at[1], well.rim - 4.5], { above: 60 });
  await add(regaleira, 'regaleira-well-close', [well.at[0] + 2.4, well.at[1] + 3.2],
    [well.at[0], well.at[1], well.rim - 4.5], { above: 9 });
  const marker = one(roca, 'memorial');
  await add(roca, 'roca-padrao-eye', [192.6, 28.7], [...marker.at, marker.y + 2.45]);
  await add(roca, 'roca-landward-60m', [139, -107], [94, 13, 1.3], { above: 60 });
  await add(roca, 'roca-from-sea', [394, 73], [98, 13, 3.5], { h: 198 });
  const church = one(novo, 'church');
  await add(novo, 'arrabida-en379-1-eye', [149.93, 104.95], [...church.at, church.y + 3.4]);
  await add(novo, 'convento-novo-60m', [124, 132], [...church.at, church.y + 2.6], { above: 60 });
  const upper = one(velho, 'upper-chapel');
  await add(velho, 'convento-velho-eye', [-14, 11], [...upper.at, upper.y + 2.3]);
  await add(velho, 'convento-velho-60m', [-51, 65], [-14, -19, 3], { above: 60 });
  const fort = one(portinho, 'fort');
  await add(portinho, 'portinho-fort-road-eye', [93.6, 218.5], [119, 205, fort.y + 1.8]);
  await add(portinho, 'portinho-fort-60m', [157, 131], [108, 146, 12.5], { h: 60 });
  await add(novo, 'arrabida-from-sea-200m', [500, -635], [96, 7, 22], { h: 200 });
  validateCameras(shots, { complete: true });
  await writeFile(new URL('cameras.json', out), JSON.stringify(shots, null, 2) + '\n');
}

const timingThree = {
  BufferGeometry: class extends THREE.BufferGeometry { setIndex(index) { this.index = index; } },
  BufferAttribute: class {
    constructor(array, itemSize, normalized) {
      Object.assign(this, { array, itemSize, normalized, count: array.length / itemSize });
    }
  },
};

async function timing(includeMount) {
  const old = includeMount ? await loadBaseline() : null;
  const reports = {};
  const lookup = indexLandmarkRegistries([LANDMARKS]);
  for (const [id, site] of Object.entries(W233_SURVEY)) {
    const tile = await tileAt(project(0, site.lon, site.lat));
    const requested = { key: `0/0/${tile.x}/${tile.y}`, ...tile, quality: 'high', baseOnly: true };
    let updated = false;
    const claimedBuildings = tile.buildings.map(building => {
      const landmark = matchLandmark(lookup, 0, { id: building.id, centroid: [0, 0], tags: {} });
      if (landmark !== id || (building.landmark === id && (building.flags & BF.LANDMARK))) return building;
      updated = true;
      return { ...building, landmark, flags: building.flags | BF.LANDMARK };
    });
    const claimed = updated ? { ...tile, buildings: claimedBuildings } : tile;
    const apertures = tileApertures(tile);
    const options = { ...requested, landmarkIds: ids };
    const modules = { ground, buildings, props, plugins: { landscape: buildLandscape, ocean: buildOcean } };
    const work = async after => {
      const payload = await buildTilePayload(options, after ? claimed : tile, modules);
      if (!includeMount) return;
      const root = after ? createLandmark(id, ctx(site)) : original.has(id) ? old(id, ctx(site)) : null;
      if (root) disposeLandmark(root);
      if (after && apertures.length) {
        const surface = payload.meshes.find(m => m.key === 'gnd.terrain');
        const geometry = new timingThree.BufferGeometry();
        geometry.setAttribute('position', new timingThree.BufferAttribute(surface.positions, 3));
        geometry.setAttribute('normal', new timingThree.BufferAttribute(surface.normals, 3));
        for (const [name, { array, itemSize, normalized }] of Object.entries(surface.attrs ?? {})) {
          geometry.setAttribute(name, new timingThree.BufferAttribute(array, itemSize, normalized));
        }
        geometry.index = { array: surface.indices };
        cutTerrainApertures(timingThree, geometry, apertures)?.dispose();
      }
    };
    const samples = [[], []];
    const wall = [[], []];
    const batchSize = 24;
    for (let pair = -3; pair < 12; pair++) {
      for (const variant of pair % 2 === 0 ? [0, 1] : [1, 0]) {
        const started = process.threadCpuUsage(), clock = performance.now();
        for (let repeat = 0; repeat < batchSize; repeat++) await work(Boolean(variant));
        const { user, system } = process.threadCpuUsage(started);
        if (pair >= 0) {
          samples[variant].push((user + system) / (1000 * batchSize));
          wall[variant].push((performance.now() - clock) / batchSize);
        }
      }
    }
    const quantiles = batches => batches.map(series => ({
      p50: rounded(percentile(series, .5)), p95: rounded(percentile(series, .95)),
    }));
    reports[id] = { tile: requested.key, triangleBudget: 'See geometry.json',
      baselineClaims: tile.buildings.filter(b => b.landmark === id).length,
      candidateClaims: claimed.buildings.filter(b => b.landmark === id).length,
      threadCpuMs: quantiles(samples), wallMs: quantiles(wall),
      cpuP50Ratio: rounded(percentile(samples[1], .5) / percentile(samples[0], .5)),
    };
    console.log(id, reports[id]);
  }
  const name = includeMount ? 'timing.json' : 'timing-worker.json';
  await writeFile(new URL(name, out), JSON.stringify(reports, null, 2) + '\n');
}

if (!process.env.NODE_TEST_CONTEXT) {
  await mkdir(out, { recursive: true });
  if (process.argv.includes('--timing')) await timing(!process.argv.includes('--worker-only'));
  else { await renderEvidence(); await cameras(); }
}
