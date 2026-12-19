import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as characterThree from '../../test/characters/three-double.js';
import { THREE as lifeThree } from '../../test/life/three.mjs';
import { percentile, withArchivedRevision } from '../../test/shared/paired-timing.mjs';
import { createPlaceSearch, placeFilters } from '../../server/places.mjs';
import { PT } from '../../shared/enums.js';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { build as buildCharacters } from '../characters/build.js';
import { build as buildDecor } from '../decor/build.js';
import { CollisionWorld } from '../engine/collision.js';
import { selectTiles, spawnTiles, tileLeaves } from '../engine/lod.js';
import { FloatingOrigin } from '../engine/origin.js';
import { createMaterialRegistry, loadPlugins } from '../engine/plugins.js';
import { localTimeToUtc, timeZoneFor } from '../engine/solar.js';
import * as ground from '../ground/build.js';
import { buildProps } from '../props/build.js';
import { createWeather } from '../sky/weather.js';
import { buildTilePayload } from '../workers/tile-worker.js';
import { build as buildLife } from './build.js';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root));
const readJson = path => JSON.parse(read(path));
export const crowdWeatherViews = readJson('tools/qa/cameras/wave30-crowd-weather.json');
const [rossio] = crowdWeatherViews;
crowdWeatherViews.push({ ...rossio, name: 'rossio-dec-storm', weather: 'storm' },
  readJson('tools/qa/cameras/wave30-night-rain.json').find(view => view.name === 'rossio-night-storm-level'));
validateCameras(crowdWeatherViews);

const quality = 'high';
const radii = [21, 29, 69, 81];
const lods = ['walkerNear', 'walkerMid', 'walkerFar'];
const dt = 1 / 30;
const round = value => +value.toFixed(3);
const zeroCounts = () => Object.fromEntries(radii.map(radius => [radius, 0]));
function addDistance(counts, distance) {
  for (const radius of radii) if (distance <= radius) counts[radius]++;
}

class BufferGeometry extends lifeThree.BufferGeometry {
  setIndex(indices) { super.setIndex(indices.array ?? indices); }
  computeVertexNormals() {}
}

// CPU equivalent of perspective frustum sphere tests for the static QA camera.
class Frustum {
  setFromProjectionMatrix({ camera: { yaw, pitch, position }, projection: { slopeX, slopeY, near, far } }) {
    this.position = position;
    this.east = Math.sin(yaw);
    this.north = Math.cos(yaw);
    this.pitchCos = Math.cos(pitch);
    this.pitchSin = Math.sin(pitch);
    Object.assign(this, { slopeX, slopeY, near, far, normX: Math.hypot(1, slopeX), normY: Math.hypot(1, slopeY) });
  }

  intersectsSphere({ center, radius }) {
    const x = center.x - this.position.x, y = center.y - this.position.y, z = center.z - this.position.z;
    const along = -x * this.east - z * this.north;
    const depth = along * this.pitchCos + y * this.pitchSin;
    return depth >= this.near - radius && depth <= this.far + radius &&
      Math.abs(x * this.north - z * this.east) <= depth * this.slopeX + radius * this.normX &&
      Math.abs(y * this.pitchCos - along * this.pitchSin) <= depth * this.slopeY + radius * this.normY;
  }
}

const THREE = {
  ...lifeThree, ...characterThree, BufferGeometry, Frustum,
  Group: class extends characterThree.Group {
    remove(child) { if (child.parent === this) characterThree.Group.prototype.removeFromParent.call(child); }
  },
  Matrix4: class {
    multiplyMatrices(projection, camera) { Object.assign(this, { projection, camera }); return this; }
  },
  Sphere: class extends characterThree.Sphere {
    constructor() { super(new characterThree.Vector3(), 0); }
  },
};

export async function crowdWeatherInput(view, tileDir = 'data/tiles-v10', {
  spawnFamily = false, preset = quality, radius = Infinity, includeDecor = false, lifeBuilder = buildLife,
  inspectTile, prepareTile, includeSeats = false,
} = {}) {
  const zone = zoneForLonLat(view.lon, view.lat), [e, n] = project(zone, view.lon, view.lat);
  const collision = new CollisionWorld(), tiles = [];
  const modules = { ground, props: { buildProps(tile, opts) {
    return buildProps({ ...tile, points: tile.points.filter(point => point.kind === PT.BUS_STOP ||
      includeSeats && (point.kind === PT.BENCH || point.kind === PT.FOUNTAIN)) }, opts);
  } }, plugins: { life: lifeBuilder, characters: buildCharacters,
    ...(includeDecor ? { decor: (tile, opts) =>
      Math.max(Math.abs(tile.originX + 256 - e), Math.abs(tile.originY + 256 - n)) <= 400 ? buildDecor(tile, opts) : {} } : {}) } };
  const leaves = spawnFamily ? spawnTiles(zone, e, n) : tileLeaves(selectTiles(zone, e, n, preset));
  for (const node of leaves) {
    if (node.level !== 0) continue;
    if (Math.max(Math.abs((node.x + .5) * 512 - e), Math.abs((node.y + .5) * 512 - n)) > radius + 256) continue;
    const file = `${tileDir}/${node.key}.bin.gz`;
    if (!existsSync(new URL(file, root))) continue;
    const tile = decodeTile(gunzipSync(read(file)));
    if (prepareTile) await prepareTile(tile);
    inspectTile?.(tile, node.key);
    const payload = await buildTilePayload({ ...node, quality: preset, time: view.time }, tile, modules);
    collision.add(payload);
    tiles.push(payload);
  }
  if (!collision.ground(zone, e, n)) throw new Error(`Missing L0 ground for ${view.name} in ${tileDir}`);
  const h = view.h ?? collision.ground(zone, e, n).h + view.eye;
  return { collision, tiles, player: { zone, e, n, h, mode: 'fly' },
    places: createPlaceSearch([readJson(`${tileDir}/places.json`)]) };
}

// Approximate visibility at the torso through baked terrain and building colliders.
function unobstructed(world, player, torso) {
  const e = torso.e - player.e, n = torso.n - player.n, h = torso.h - player.h;
  const count = Math.ceil(Math.hypot(e, n));
  for (let i = 1; i < count; i++) {
    const fraction = i / count, x = player.e + e * fraction, y = player.n + n * fraction, z = player.h + h * fraction;
    if (world.ground(x, y)?.h > z + .08 || world.collideCircle(x, y, .06, z - .04, z + .04).hit) return false;
  }
  return true;
}

export async function replayCrowdWeather(view, { collision, tiles, player, places }, {
  base = root, fixedStep = false, preset = quality, settleSeconds, inspect,
} = {}) {
  const { zone, e, n, h } = player, origin = new FloatingOrigin(e, n);
  const date = new Date(localTimeToUtc(view.date, view.time, timeZoneFor(zone)));
  const weather = createWeather({ fairGoldenHourStart: true });
  weather.setPreset(view.weather);
  const world = { ground: (x, y) => collision.ground(zone, x, y),
    sampleGround: (x, y) => collision.ground(zone, x, y)?.h ?? null,
    collideCircle: (x, y, ...args) => collision.collide(zone, x, y, ...args) };
  const uniforms = { uWetness: { value: 0 }, uWindSpeed: { value: 0 }, uWindDir: { value: new THREE.Vector3() } };
  const slopeY = Math.tan(67 * Math.PI / 360);
  const position = new THREE.Vector3(...origin.local(e, n, h));
  const cosPitch = Math.cos(view.pitch), backward = new Float64Array(16);
  backward[2] = Math.sin(view.yaw) * cosPitch;
  backward[6] = -Math.sin(view.pitch);
  backward[10] = Math.cos(view.yaw) * cosPitch;
  const camera = { position, projectionMatrix: { slopeX: slopeY * 16 / 9, slopeY, near: .1, far: 125_000 },
    matrixWorldInverse: { position, yaw: view.yaw, pitch: view.pitch, elements: backward } };
  const ctx = { THREE, player, origin, world, camera, uniforms, scene: new THREE.Group(),
    settings: { date, quality: preset, timeScale: 0 }, services: { materials: createMaterialRegistry(), weather: { getState: weather.getState } },
    characterPlaceFetch: async path => {
      const { searchParams } = new URL(path, 'http://localhost');
      return { ok: true, json: async () => places.search('', searchParams.get('limit'), placeFilters(searchParams)) };
    } };
  const plugins = await loadPlugins(ctx, { ids: ['life', 'characters'],
    importer: id => import(new URL(`client/${id}/plugin.js`, base)),
    warn(message, cause) { throw new Error(message, { cause }); } });
  for (const payload of tiles) plugins.onTileAdded(payload.key, undefined, payload);
  const life = ctx.services.life;
  function frame(step = dt) {
    const state = weather.update(step, { instant: date.getTime(), zone, lat: view.lat, lon: view.lon, hour: view.time });
    uniforms.uWetness.value = state.wetness;
    uniforms.uWindSpeed.value = state.wind;
    uniforms.uWindDir.value.set(...state.windDir, 0);
    plugins.update(step);
  }

  try {
    frame(0);
    await new Promise(resolve => setImmediate(resolve));
    // Match capture.mjs. Sky consumes the full step, while Life caps it at 0.5 s.
    if (settleSeconds !== undefined) {
      for (let i = 0; i < Math.round(settleSeconds / dt); i++) frame(dt);
    } else if (fixedStep) {
      for (let i = 0; i < 390; i++) frame(dt);
    } else {
      for (let i = 0; i < 9; i++) frame(1);
      for (let i = 0; i < 16; i++) frame(.25);
      for (let i = 0; i < 8; i++) frame(dt);
    }
    // Archived renderers store signed arm swing where newer ones store stride phase.
    // Read the submitted motion and seat instead of decoding the shader attributes.
    const lifePoses = new Map(lods.map(lod => [lod, []]));
    let sampled = false;
    function sampleFrame(step) {
      sampled = true;
      for (const poses of lifePoses.values()) poses.length = 0;
      const { models } = life, put = models.put;
      models.put = function (model, at, yaw, grade, seed, gait, speed, look, fade, surface, weather, seat) {
        const poses = lifePoses.get(model);
        if (!poses) return put.apply(this, arguments);
        const index = this.batches.get(model)?.used ?? 0;
        put.apply(this, arguments);
        if (this.batches.get(model).used > index) {
          poses[index] = { walking: !seat && speed > 0 && Number.isFinite(gait), seated: Boolean(seat) };
        }
      };
      try { frame(step); } finally { models.put = put; }
    }
    const snapshot = inspect?.(life, sampleFrame, (at, height) => unobstructed(world, player, { ...at, h: at.h + height }));
    if (!sampled) sampleFrame(0);

    const digest = createHash('sha256');
    const distance = (x, y, z) => Math.hypot(x - position.x, z - position.z, y + .9 - .022 - h);
    const visible = (at, torsoHeight) => {
      const torso = { ...at, h: at.h + torsoHeight };
      return life.visible(torso, 0) && unobstructed(world, player, torso);
    };
    const stats = { rain: round(weather.getState().rain), wetness: round(uniforms.uWetness.value), lifeSeconds: round(life.elapsed),
      tiles: life.simulation.graph.tiles.size, moving: life.simulation.walkers.length, simNearby: zeroCounts(), simInFrustum: zeroCounts(),
      placements: life.walkerSpace.used, life: {}, shopping: {}, cast: 0, encounters: ctx.services.characters.populationStats(),
      draws: 0, triangles: 0, digest: '' };
    for (const { at } of life.simulation.walkers) {
      const d = distance(...origin.local(at.e, at.n, at.h + .022));
      addDistance(stats.simNearby, d);
      if (life.visible(at, 2)) addDistance(stats.simInFrustum, d);
    }

    for (const [name, group] of [['life', life.models.group],
      ['shopping', ctx.scene.children.find(child => child.name === 'Shopping street pedestrians')]]) {
      const result = stats[name] = { lods: {}, within69: 0, umbrellasWithin69: 0, inSight: 0, umbrellasInSight: 0 };
      const seen = new Set();
      for (const lod of lods) {
        const mesh = group?.children.find(child => child.name === 'Life ' + lod);
        const row = result.lods[lod] = { count: mesh?.count ?? 0, within: zeroCounts(), umbrellas: zeroCounts() };
        if (!row.count) continue;
        const { geometry, positions, instanceColor } = mesh;
        const { lifeLook: look, lifeSkin: skin, lifeWalk: gait, lifeRain: rain } = geometry.attributes;
        const tris = (geometry.drawRange?.count ?? geometry.index.count) / 3;
        stats.draws++;
        stats.triangles += row.count * tris;
        digest.update(JSON.stringify([name, lod, positions.slice(0, row.count), tris]));
        for (const attr of [look, skin, gait, instanceColor]) {
          digest.update(Buffer.from(attr.array.buffer, 0, row.count * attr.itemSize * 4));
        }
        const drawsGear = geometry.drawRange?.start === 0;
        for (let i = 0; i < row.count; i++) {
          const pose = positions[i], d = distance(...pose);
          const canopy = Boolean(drawsGear && rain?.array[i * 4]);
          addDistance(row.within, d);
          if (canopy) addDistance(row.umbrellas, d);
          const key = pose.join('/');
          if (seen.has(key)) continue;
          seen.add(key);
          const flags = look.array[i * look.itemSize];
          const { walking, seated } = name === 'life' ? lifePoses.get(lod)[i] :
            { walking: (flags & 96) === 0, seated: (flags & 64) !== 0 };
          if (d <= 69 && walking) {
            result.within69++;
            result.umbrellasWithin69 += Number(canopy);
          }
          const [pe, pn, height] = origin.absolute(...pose);
          if (visible({ e: pe, n: pn, h: height }, seated ? .75 : 1.18)) {
            result.inSight++;
            result.umbrellasInSight += Number(canopy);
          }
        }
      }
    }
    for (const actor of ctx.scene.children) {
      if (actor.name !== 'Procedural character' || !actor.visible || !actor.children.length) continue;
      const { x, y, z } = actor.position, [pe, pn, height] = origin.absolute(x, y, z);
      if (visible({ e: pe, n: pn, h: height }, 1.18)) stats.cast++;
    }
    stats.digest = digest.digest('hex').slice(0, 12);
    return { stats, snapshot, frame, simulation: life.simulation, dispose: () => plugins.dispose() };
  } catch (error) {
    plugins.dispose();
    throw error;
  }
}

async function main(args) {
  const [revision = 'db9b665', tileDir = 'data/tiles-v10', ...names] = args.filter(arg => !arg.startsWith('--'));
  const fixedStep = args.includes('--fixed-step');
  const spawnFamily = args.includes('--spawn-family');
  const views = names.length ? names.map(name => crowdWeatherViews.find(view => view.name === name)) : crowdWeatherViews;
  if (views.includes(undefined)) throw new Error('Unknown crowd weather camera');
  await withArchivedRevision(revision, 'pt-crowd-weather-', async original => {
    for (const view of views) {
      const input = await crowdWeatherInput(view, tileDir, { spawnFamily });
      const before = await replayCrowdWeather(view, input, { base: original, fixedStep });
      try {
        const after = await replayCrowdWeather(view, input, { fixedStep });
        try {
          const row = { camera: view.name, h: round(input.player.h), before: before.stats, after: after.stats };
          if (args.includes('--timings')) {
            const runs = [before, after], samples = runs.map(() => ({ wall: [], cpu: [] }));
            for (let pair = 0; pair < 12; pair++) for (const i of [pair % 2, 1 - pair % 2]) {
              const start = performance.now(), cpuStart = process.threadCpuUsage();
              for (let j = 0; j < 60; j++) runs[i].frame();
              const cpu = process.threadCpuUsage(cpuStart);
              samples[i].wall.push((performance.now() - start) / 60);
              samples[i].cpu.push((cpu.user + cpu.system) / 60_000);
            }
            row.wallMs = samples.map(s => [.5, .95].map(p => round(percentile(s.wall, p))));
            row.cpuMs = samples.map(s => [.5, .95].map(p => round(percentile(s.cpu, p))));
          }
          console.log(JSON.stringify(row));
        } finally { after.dispose(); }
      } finally { before.dispose(); }
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
