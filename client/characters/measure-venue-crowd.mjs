import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { PT } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { THREE } from '../../test/life/three.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { buildingColliders, CollisionWorld } from '../engine/collision.js';
import { FloatingOrigin } from '../engine/origin.js';
import { build as buildLife } from '../life/build.js';
import { LifeRuntime } from '../life/plugin.js';
import { build as buildCharacters } from './build.js';
import { createEncounters } from './encounters.js';
import { ShoppingCrowd } from './shopping-crowd.js';
import { VenueIndex } from './venue-hours.js';

const root = new URL('../../', import.meta.url);
const [revision = 'HEAD', tileDir = 'data/tiles-v8'] = process.argv.slice(2);
const read = path => readFileSync(new URL(path, root));
const json = path => JSON.parse(read(path));

function original(path, imports = {}) {
  const url = new URL(path, root);
  const source = execFileSync('git', ['show', `${revision}:${path}`], { cwd: root, encoding: 'utf8' });
  return 'data:text/javascript,' + encodeURIComponent(source.replace(/(from\s+['"])(\.[^'"]+)(['"])/g,
    (_, prefix, spec, quote) => prefix + (imports[spec] ?? new URL(spec, url).href) + quote)).replaceAll("'", '%27');
}

const originalSimulation = original('client/life/simulation.js', {
  './graph.js': original('client/life/graph.js'),
});
const baseline = {
  buildLife: (await import(original('client/life/build.js'))).build,
  buildCharacters: (await import(original('client/characters/build.js'))).build,
  LifeRuntime: (await import(original('client/life/plugin.js', { './simulation.js': originalSimulation }))).LifeRuntime,
  createEncounters: (await import(original('client/characters/encounters.js'))).createEncounters,
  ShoppingCrowd: (await import(original('client/characters/shopping-crowd.js'))).ShoppingCrowd,
};
const candidate = { buildLife, buildCharacters, LifeRuntime, createEncounters, ShoppingCrowd };

function cameraVisibility(view, e, n) {
  const de = -Math.sin(view.yaw), dn = Math.cos(view.yaw);
  const cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
  const vertical = Math.tan(67 * Math.PI / 360), horizontal = vertical * 16 / 9;
  return (at, radius) => {
    const east = at.e - e, north = at.n - n, up = at.h + radius * .4 - view.h;
    const along = east * de + north * dn, depth = along * cp + up * sp;
    return depth > .1 - radius && Math.abs(east * dn - north * de) <= depth * horizontal + radius * Math.hypot(1, horizontal) &&
      Math.abs(up * cp - along * sp) <= depth * vertical + radius * Math.hypot(1, vertical);
  };
}

async function replay(implementation, view, player, tiles, collision, places) {
  const { zone, e, n } = player;
  const date = new Date(Date.parse(view.date + 'T00:00:00Z') + (view.time - 1) * 3_600_000);
  const settings = { date, quality: 'high' };
  const ctx = { THREE, player, settings, scene: new THREE.Group(), origin: new FloatingOrigin(e, n),
    uniforms: { uWetness: { value: 0 }, uWindSpeed: { value: 6 } }, services: {},
    characterPlaceFetch: async () => ({ ok: true, json: async () => places }),
    world: { ground: (x, y) => collision.ground(zone, x, y),
      collideCircle: (x, y, ...args) => collision.collide(zone, x, y, ...args) } };
  const life = new implementation.LifeRuntime(ctx, []);
  const shopping = new implementation.ShoppingCrowd(ctx);
  const regular = new Set();
  const encounters = implementation.createEncounters(ctx, () => {
    const actor = { setPose(pose) { this.pose = pose; }, setAppearance() {}, dispose() { regular.delete(this); } };
    regular.add(actor);
    return actor;
  }, undefined, (...args) => shopping.createGuest(...args));
  ctx.services.life = life;
  ctx.services.characters = encounters;
  life.visible = cameraVisibility(view, e, n);
  life.setDensity(0, 1);
  const venues = new VenueIndex();
  let venueCount = 0, frontCount = 0;
  for (const tile of tiles) {
    for (const point of tile.points) if (point.kind === PT.POI_FOOD) {
      venues.add({ id: point.id, e: tile.originX + point.x, n: tile.originY + point.y });
    }
    const characters = implementation.buildCharacters(tile).data;
    const payload = { zone, level: 0, originX: tile.originX, originY: tile.originY,
      plugins: { life: implementation.buildLife(tile).data, characters } };
    life.onTileAdded(tile.key, payload);
    shopping.add(tile.key, payload);
    encounters.addTile(tile.key, payload);
    venueCount += characters?.venues?.length ?? 0;
    frontCount += characters?.venues?.filter(venue => venue.front).length ?? 0;
  }
  const frame = () => { life.update(1 / 60); encounters.update(1 / 60); shopping.update(1 / 60); };
  frame();
  await new Promise(resolve => setImmediate(resolve));
  const snapshot = () => {
    const guests = [...(shopping.guests ?? [])];
    const group = list => ({ total: list.length, visible: list.filter(({ pose }) => life.visible(pose, 2)).length });
    return { venues: venueCount, fronts: frontCount, walkers: life.simulation.walkers.length,
      walkersWithin80m: life.simulation.walkers.filter(({ at }) => (at.e - e) ** 2 + (at.n - n) ** 2 < 80 ** 2).length,
      walkersNearFood: life.simulation.walkers.filter(({ at }) => venues.count(at.e, at.n, 80, view.time, 1) > 0).length,
      seating: group(guests.filter(({ mode }) => mode >= 2)), standing: group(guests.filter(({ mode }) => mode === 1)),
      regular: group([...regular]), street: life.models.stats(), shopping: shopping.stats() };
  };
  return { frame, snapshot, dispose() { encounters.dispose(); shopping.dispose(); life.dispose(); } };
}

const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.ceil(p * values.length) - 1];
const rounded = value => +value.toFixed(5);
const report = values => [rounded(percentile(values, .5)), rounded(percentile(values, .95))];
const views = validateCameras(json('tools/qa/cameras/wave30-W186.json'), { complete: true });
const allPlaces = json(`${tileDir}/places.json`);

for (const [index, view] of views.entries()) {
  const zone = zoneForLonLat(view.lon, view.lat);
  const [e, n] = project(zone, view.lon, view.lat);
  const [tx, ty] = tileOf(0, e, n);
  const collision = new CollisionWorld(), tiles = [];
  for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
    const key = `${zone}/0/${x}/${y}`;
    const file = `${tileDir}/${key}.bin.gz`;
    if (!existsSync(new URL(file, root))) continue;
    const tile = { ...decodeTile(gunzipSync(read(file))), key };
    tiles.push(tile);
    collision.add({ ...tile, colliders: buildingColliders(tile) });
  }
  if (!tiles.length) throw new Error(`Missing L0 tiles at ${view.name}`);
  const player = { zone, e, n, h: view.h, yaw: view.yaw, mode: view.mode };
  const places = allPlaces.filter(place => place.z === zone && Math.abs(place.x - e) < 1200 && Math.abs(place.y - n) < 1200);
  const runs = [await replay(baseline, view, player, tiles, collision, places), await replay(candidate, view, player, tiles, collision, places)];
  for (let i = 0; i < 1800; i++) for (const run of runs) run.frame();
  const wall = [[], []], cpu = [[], []];
  if (index === 0) {
    const frames = 480;
    for (let pair = 0; pair < 24; pair++) for (const which of pair % 2 ? [1, 0] : [0, 1]) {
      const thread = process.threadCpuUsage(), start = performance.now();
      for (let i = 0; i < frames; i++) runs[which].frame();
      const elapsed = process.threadCpuUsage(thread);
      cpu[which].push((elapsed.user + elapsed.system) / (1000 * frames));
      wall[which].push((performance.now() - start) / frames);
    }
  }
  const ratio = values => rounded(percentile(values[0].map((value, i) => values[1][i] / value), .5));
  console.log(JSON.stringify({ camera: view.name, revision, tiles: tiles.length, stats: runs.map(run => run.snapshot()),
    ...(cpu[0].length ? { wall: wall.map(report), cpu: cpu.map(report), wallRatio: ratio(wall), cpuRatio: ratio(cpu) } : {}) }));
  for (const run of runs) run.dispose();
}
