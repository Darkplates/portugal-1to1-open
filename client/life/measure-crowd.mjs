import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { THREE } from '../../test/life/three.mjs';
import { build as buildCharacters } from '../characters/build.js';
import { placeContext } from '../characters/cast-sites.js';
import { populationClock, regionalAppearance } from '../characters/population.js';
import { ShoppingCrowd } from '../characters/shopping-crowd.js';
import { walkShoppingLane } from '../characters/shopping-streets.js';
import { FloatingOrigin } from '../engine/origin.js';
import { build as buildLife } from './build.js';
import { LifeRuntime } from './plugin.js';

const root = new URL('../../', import.meta.url);
const readJson = path => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const selected = process.argv.find(arg => arg.startsWith('--view='))?.slice(7);
const revision = process.argv.find(arg => arg.startsWith('--baseline='))?.slice(11);
const tileDir = process.argv.find(arg => arg.startsWith('--tiles='))?.slice(8) ?? 'data/tiles-v10';
const poses = ['wave26-W157', 'wave30-sky-crowd', 'wave30-characters']
  .flatMap(file => readJson(`tools/qa/cameras/${file}.json`))
  .filter(view => selected ? view.name === selected : ['lisboa-augusta-arco', 'rossio-crowd-close'].includes(view.name));
if (!poses.length) throw new Error(`Unknown crowd camera: ${selected}`);
const places = readJson(tileDir + '/places.json');

function baselineModule(path, imports = {}, useWorkingTree = false) {
  const url = new URL(path, root);
  const source = useWorkingTree ? readFileSync(url, 'utf8')
    : execFileSync('git', ['show', revision + ':' + path], { cwd: root, encoding: 'utf8' });
  return 'data:text/javascript,' + encodeURIComponent(source.replace(/(from\s+['"])(\.[^'"]+)(['"])/g,
    (_, prefix, spec, quote) => prefix + (imports[spec] ?? new URL(spec, url).href) + quote)).replaceAll("'", '%27');
}

async function baselineCrowd() {
  const appearance = baselineModule('client/characters/appearance.js');
  const population = baselineModule('client/characters/population.js', { './appearance.js': appearance });
  const looks = baselineModule('client/life/appearance.js', { '../characters/appearance.js': appearance });
  const model = baselineModule('client/life/models.js', {
    './crowd-geometry.js': baselineModule('client/life/crowd-geometry.js'),
    './crowd-gait.js': baselineModule('client/life/crowd-gait.js'),
    './crowd-shader.js': baselineModule('client/life/crowd-shader.js', {
      './crowd-geometry.js': baselineModule('client/life/crowd-geometry.js'),
    }),
  });
  const venue = baselineModule('client/characters/venue-crowd.js', { '../life/models.js': model });
  // Hold concurrent simulation and streaming work constant across the pair.
  const life = baselineModule('client/life/plugin.js', { './models.js': model, './appearance.js': looks }, true);
  const shopping = baselineModule('client/characters/shopping-crowd.js', {
    '../life/appearance.js': looks, './population.js': population, './venue-crowd.js': venue,
  });
  return { LifeRuntime: (await import(life)).LifeRuntime, ShoppingCrowd: (await import(shopping)).ShoppingCrowd,
    regionalAppearance: (await import(population)).regionalAppearance };
}

function visibleAt(view, e, n) {
  const forwardE = -Math.sin(view.yaw), forwardN = Math.cos(view.yaw);
  const cosPitch = Math.cos(view.pitch), sinPitch = Math.sin(view.pitch);
  const slopeY = Math.tan(67 * Math.PI / 360), slopeX = slopeY * 16 / 9;
  const planeX = Math.hypot(1, slopeX), planeY = Math.hypot(1, slopeY);
  return (at, radius) => {
    const east = at.e - e, north = at.n - n, up = at.h + radius * 0.4 - view.h;
    const along = east * forwardE + north * forwardN;
    const depth = along * cosPitch + up * sinPitch;
    return depth > .1 - radius &&
      Math.abs(east * forwardN - north * forwardE) <= depth * slopeX + radius * planeX &&
      Math.abs(up * cosPitch - along * sinPitch) <= depth * slopeY + radius * planeY;
  };
}

function submissions(...modelSets) {
  const stats = { draws: 0, triangles: 0, instances: 0, crossfades: 0, lods: {},
    shadowDrawsPerCascade: 0, shadowTrianglesPerCascade: 0 };
  for (const models of modelSets) {
    for (const [model, { used, mesh, triangles, shadowOnly }] of models?.batches ?? []) {
      if (!model.startsWith('walker') || !used) continue;
      if (mesh.castShadow) {
        stats.shadowDrawsPerCascade++;
        stats.shadowTrianglesPerCascade += used * triangles;
      }
      if (shadowOnly) continue;
      stats.draws++;
      stats.instances += used;
      stats.triangles += used * triangles;
      stats.lods[model] = (stats.lods[model] ?? 0) + used;
      const { lifeWalk } = mesh.geometry.attributes;
      if (lifeWalk.itemSize === 3) {
        for (let i = 0; i < used; i++) stats.crossfades += Number(lifeWalk.array[i * 3 + 2] > 0);
      }
    }
  }
  return stats;
}

function prepare(view) {
  const zone = zoneForLonLat(view.lon, view.lat);
  const [e, n] = project(zone, view.lon, view.lat);
  const [tx, ty] = tileOf(0, e, n);
  const wallTime = new Date(Date.parse(view.date + 'T00:00:00Z') + view.time * 3_600_000);
  const offset = (view.time - populationClock(wallTime, zone).hour + 36) % 24 - 12;
  const date = new Date(wallTime.getTime() + offset * 3_600_000);
  const clock = populationClock(date, zone);
  const nearby = places.filter(place => place.z === zone && Math.abs(place.x - e) <= 1200 && Math.abs(place.y - n) <= 1200);
  const tiles = [];
  for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
    const key = `${zone}/0/${x}/${y}`;
    const file = new URL(`${tileDir}/${key}.bin.gz`, root);
    if (!existsSync(file)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    if (x === tx && y === ty && !Number.isFinite(view.h)) {
      const { n: grid, heights } = tile.terrain;
      const i = Math.round((e - tile.originX) * (grid - 1) / tile.size);
      const j = Math.round((n - tile.originY) * (grid - 1) / tile.size);
      view.h = heights[j * grid + i] + (view.eye ?? 1.7);
    }
    tiles.push([key, { zone, level: 0, originX: tile.originX, originY: tile.originY,
      plugins: { life: buildLife(tile).data, characters: buildCharacters(tile).data } }]);
  }
  if (!tiles.length || !Number.isFinite(view.h)) throw new Error(`No L0 terrain at ${view.name}`);
  return { view, zone, e, n, date, clock, nearby, tiles };
}

function replay({ view, zone, e, n, date, clock, nearby, tiles }, implementation) {
  const context = {
    THREE, scene: new THREE.Group(), origin: new FloatingOrigin(e, n), player: { zone, e, n, h: view.h },
    settings: { date, quality: 'high' }, uniforms: { uWetness: { value: 0 }, uWindSpeed: { value: 6 } },
    services: { characters: { appearanceAt(seed, at) {
      return implementation.regionalAppearance(seed, { ...placeContext(at.zone, at.e, at.n, nearby), clock, wind: 6 });
    } } },
  };
  const life = new implementation.LifeRuntime(context, []);
  const shopping = new implementation.ShoppingCrowd(context);
  context.services.life = life;
  life.setDensity(0, 1);
  life.visible = visibleAt(view, e, n);

  for (const [key, payload] of tiles) {
    life.onTileAdded(key, payload);
    shopping.add(key, payload);
  }

  const samples = [], cpu = [], dt = 1 / 60, batchSize = 30;
  let thread;
  for (let frame = 0; frame < 3600; frame++) {
    if (frame >= 2400 && frame % batchSize === 0) thread = process.threadCpuUsage();
    const start = performance.now();
    life.update(dt);
    shopping.update(dt);
    if (frame >= 2400) {
      samples.push(performance.now() - start);
      if ((frame + 1) % batchSize === 0) {
        const usage = process.threadCpuUsage(thread);
        cpu.push((usage.user + usage.system) / (1000 * batchSize));
      }
    }
  }
  const quantile = (values, p) => +values[Math.ceil(p * values.length) - 1].toFixed(3);
  samples.sort((a, b) => a - b);
  cpu.sort((a, b) => a - b);
  const result = { view: view.name, tiles: tiles.length, clock, simulated: [life.simulation.walkers.length, shopping.people.length],
    ...submissions(life.models, shopping.models), p50Ms: quantile(samples, .5), p95Ms: quantile(samples, .95),
    threadBatchP95Ms: quantile(cpu, .95) };
  if (process.argv.includes('--walkers')) {
    result.shoppingPoses = shopping.people.flatMap(({ tile, lane, index, slots }) => {
      const pose = walkShoppingLane(lane, shopping.elapsed, index, slots, {});
      const at = { e: tile.originX + pose.x, n: tile.originY + pose.y, h: pose.h, yaw: pose.yaw, seed: pose.seed };
      const distance = Math.hypot(at.e - e, at.n - n);
      return distance < 14 ? [{ ...at, distance }] : [];
    });
  }
  shopping.dispose();
  life.dispose();
  return result;
}

const current = { LifeRuntime, ShoppingCrowd, regionalAppearance };
const baseline = revision && await baselineCrowd();
for (const view of poses) {
  const fixture = prepare(view);
  if (!baseline) console.log(JSON.stringify(replay(fixture, current)));
  else for (const order of [[baseline, current], [current, baseline], [baseline, current]]) {
    const results = order.map(implementation => replay(fixture, implementation));
    const [before, after] = order[0] === baseline ? results : results.reverse();
    console.log(JSON.stringify({ before, after, wallRatio: after.p95Ms / before.p95Ms,
      threadBatchRatio: after.threadBatchP95Ms / before.threadBatchP95Ms }));
  }
}
