import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { THREE } from '../../test/life/three.mjs';
import { build as buildCharacters } from '../characters/build.js';
import { placeContext } from '../characters/cast-sites.js';
import { populationClock, regionalAppearance } from '../characters/population.js';
import { ShoppingCrowd } from '../characters/shopping-crowd.js';
import { FloatingOrigin } from '../engine/origin.js';
import { distanceToTileBounds, propDetail, showStaticProp } from '../engine/prop-lod.js';
import { buildProps } from '../props/build.js';
import { isCarBody } from '../props/vehicle-fleet.js';
import { build as buildLife } from './build.js';
import { LifeRuntime } from './plugin.js';

const root = new URL('../../', import.meta.url);
const baseline = process.argv[2] ?? 'b0ae6e5';
const baselineURL = '?wave27-baseline';
const baselinePaths = /^(client\/(life|props)\/|client\/characters\/shopping-crowd\.js$)/;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    if (!context.parentURL?.endsWith(baselineURL) || !result.url.startsWith(root.href)) return result;
    const path = result.url.slice(root.href.length);
    return baselinePaths.test(path) ? { ...result, url: result.url + baselineURL } : result;
  },
  load(url, context, next) {
    if (!url.endsWith(baselineURL)) return next(url, context);
    const path = url.slice(root.href.length, -baselineURL.length);
    const source = execFileSync('git', ['show', `${baseline}:${path}`], { cwd: root });
    return { format: 'module', source, shortCircuit: true };
  },
});
const { LifeRuntime: BaseLife } = await import('./plugin.js?wave27-baseline');
const { ShoppingCrowd: BaseShopping } = await import('../characters/shopping-crowd.js?wave27-baseline');
const { buildProps: baseProps } = await import('../props/build.js?wave27-baseline');
const { createPropModels: basePropModels } = await import('../props/models.js?wave27-baseline');
hooks.deregister();

const read = path => readFileSync(new URL(path, root));
const readJson = path => JSON.parse(read(path));
const vehicleViews = readJson('tools/qa/cameras/wave27-W160.json').filter(view =>
  ['lisboa-rua-augusta', 'porto-cais-ribeira'].includes(view.name));
const crowdViews = readJson('tools/qa/cameras/wave26-W157.json').filter(view =>
  ['lisboa-augusta-arco', 'porto-santa-catarina'].includes(view.name));
const allPlaces = readJson('data/tiles-v8/places.json');

function frameTest(view, e, n) {
  const forwardE = -Math.sin(view.yaw), forwardN = Math.cos(view.yaw);
  const cosPitch = Math.cos(view.pitch), sinPitch = Math.sin(view.pitch);
  const slopeY = Math.tan(67 * Math.PI / 360), slopeX = slopeY * 16 / 9;
  const planeX = Math.hypot(1, slopeX), planeY = Math.hypot(1, slopeY);
  return (at, radius) => {
    const east = at.e - e, north = at.n - n, up = at.h + radius * .4 - view.h;
    const along = east * forwardE + north * forwardN;
    const depth = along * cosPitch + up * sinPitch;
    return depth > .1 - radius &&
      Math.abs(east * forwardN - north * forwardE) <= depth * slopeX + radius * planeX &&
      Math.abs(up * cosPitch - along * sinPitch) <= depth * slopeY + radius * planeY;
  };
}

function staticBaseline(ctx, tiles, visible) {
  const models = basePropModels(ctx);
  const stats = { draws: 0, triangles: 0, instances: 0 };
  const { e, n } = ctx.player, quality = ctx.settings.quality;
  for (const { tile, instances } of tiles) {
    const distance = distanceToTileBounds(e, n, tile);
    if (!showStaticProp(quality, 'cars', distance)) continue;
    const far = propDetail(quality, distance).far;
    for (const { model, matrices } of instances) {
      // The former renderer draws a whole batch when it intersects the view.
      let shown = false;
      for (let i = 0; i < matrices.length; i += 16) {
        const at = { e: tile.originX + matrices[i + 12], n: tile.originY - matrices[i + 14], h: matrices[i + 13] };
        if (visible(at, 2.8)) { shown = true; break; }
      }
      if (!shown) continue;
      const { geometry } = models[far ? model + '@far' : model];
      const count = matrices.length / 16;
      stats.draws++;
      stats.triangles += count * geometry.attributes.position.count / 3;
      stats.instances += count;
    }
  }
  return stats;
}

function runState(view, walkers, data, before) {
  const { e, n, zone, tiles, date, clock, places } = data;
  const ctx = { THREE, player: { e, n, h: view.h, zone }, scene: new THREE.Group(), origin: new FloatingOrigin(e, n),
    settings: { date, quality: 'high' }, uniforms: { uWetness: { value: 0 }, uWindSpeed: { value: 6 } },
    services: { characters: { appearanceAt(seed, at) {
      return regionalAppearance(seed, { ...placeContext(at.zone, at.e, at.n, places), clock, wind: 6 });
    } } } };
  const life = new (before ? BaseLife : LifeRuntime)(ctx, []);
  const shopping = walkers ? new (before ? BaseShopping : ShoppingCrowd)(ctx) : undefined;
  ctx.services.life = life;
  life.visible = frameTest(view, e, n);
  life.setDensity(Number(!walkers), Number(walkers));
  const baselineParking = [];
  for (const { tile, key, lifeData, characterData } of tiles) {
    const instances = walkers ? [] : (before ? baseProps : buildProps)(tile, { quality: 'high' }).instances
      .filter(batch => isCarBody(batch.model));
    const payload = { zone, level: 0, size: tile.size, originX: tile.originX, originY: tile.originY, instances,
      plugins: { life: lifeData, characters: characterData } };
    life.onTileAdded(key, payload);
    shopping?.add(key, payload);
    if (before && !walkers) baselineParking.push({ tile, instances });
  }
  const staticStats = baselineParking.length ? staticBaseline(ctx, baselineParking, life.visible)
    : { draws: 0, triangles: 0, instances: 0 };
  return { wall: [], cpu: [], update() { life.update(1 / 60); shopping?.update(1 / 60); },
    dispose() { life.dispose(); shopping?.dispose(); },
    stats() {
      const a = life.models.stats(), b = shopping?.stats() ?? staticStats;
      return { draws: a.draws + b.draws, triangles: a.triangles + b.triangles, instances: a.instances + b.instances,
        moving: life.simulation.vehicles.length, walkers: life.simulation.walkers.length, shopping: shopping?.people.length ?? 0 };
    } };
}

function percentiles(samples) {
  samples.sort((a, b) => a - b);
  return [.5, .95].map(p => +samples[Math.ceil(p * samples.length) - 1].toFixed(3));
}

for (const [walkers, views] of [[false, vehicleViews], [true, crowdViews]]) for (const view of views) {
  const zone = zoneForLonLat(view.lon, view.lat), [e, n] = project(zone, view.lon, view.lat), [tx, ty] = tileOf(0, e, n);
  const date = new Date(view.date + 'T00:00:00Z');
  date.setUTCHours(view.time - 1); // The four mainland fixtures use summer time.
  const clock = populationClock(date, zone), tiles = [];
  const places = allPlaces.filter(place => place.z === zone && Math.abs(place.x - e) <= 1200 && Math.abs(place.y - n) <= 1200);
  for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
    const key = `${zone}/0/${x}/${y}`;
    const file = new URL(`data/tiles-v8/${key}.bin.gz`, root);
    if (!existsSync(file)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(file)));
    tiles.push({ tile, key, lifeData: buildLife(tile).data, characterData: walkers ? buildCharacters(tile).data : undefined });
  }
  if (!tiles.length) throw new Error('No v8 tiles for ' + view.name);
  const inputs = { e, n, zone, tiles, date, clock, places };
  const before = runState(view, walkers, inputs, true), after = runState(view, walkers, inputs, false);
  for (let frame = 0; frame < 3600; frame += 40) {
    for (const state of (frame / 40) % 2 ? [after, before] : [before, after]) {
      const cpu = process.threadCpuUsage();
      for (let i = 0; i < 40; i++) {
        const start = performance.now();
        state.update();
        if (frame >= 2400) state.wall.push(performance.now() - start);
      }
      const spent = process.threadCpuUsage(cpu);
      if (frame >= 2400) state.cpu.push((spent.user + spent.system) / 40_000);
    }
  }
  const summary = state => ({ ...state.stats(), wallMs: percentiles(state.wall), threadCpuBatchMs: percentiles(state.cpu) });
  console.log(JSON.stringify({ baseline, view: view.name, tiles: tiles.length, before: summary(before), after: summary(after) }));
  before.dispose();
  after.dispose();
}
