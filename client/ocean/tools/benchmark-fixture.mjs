import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { TILE_SIZE } from '../../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { prepareSync } from '../../../shared/regional-data.js';
import { FIELD, TIDAL } from '../build.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../engine/solar.js';
import { selectTiles, tileLeaves } from '../../engine/lod.js';
import { coastalHumidity, createWeather, WEATHER_PRESETS } from '../../sky/weather.js';
import { COAST_MARGIN } from '../../ground/coast-source.js';
import { gridConvergence, lunarPosition, rotateToGrid } from '../../sky/astronomy.js';
import { diffuseSkyLight, solarLightAt } from '../../sky/atmosphere.js';
import { weatherLight } from '../../sky/weather-light.js';
import { BENCHMARK_SITES, COAST_SITES, LAKE_SITES } from '../sites.js';
import { makeGrid, QUALITY } from '../grid.js';
import { FOZ } from './foz-probe.mjs';
import { lightAt, skyColumn } from './lighting-reference.mjs';
import { buildWater } from '../../ground/water.js';
import { buildProps } from '../../props/build.js';
import { lakePlaneForView, lakeReflectionProfile } from '../lake-planes.js';
import { LAKE_WATER_TYPE } from '../lake-mesh.js';
import { buildSmallRiver, smallRiverPlan } from '../small-rivers.js';
import { DOURO_OUTFLOW } from '../regions.js';
import { isLakeProfile, WATER_PROFILE } from '../water-optics.js';
import { STORM_AIR_TINT, STORM_HORIZON_SCALE } from '../storm-sea.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { auditMarinaEye, fixtureGroup } from './marina-eye-probe.mjs';

export const baselineCommit = '0b8c4abc78445b2b65a7b7050c2a8d4e6605a23f';
export const COAST_FIXTURE_FOV = 67;
const moduleRoot = new URL('../', import.meta.url).href;
const groundMaterial = new URL('../../ground/water-material.js', import.meta.url).href;
const groundWater = new URL('../../ground/water.js', import.meta.url).href;
const root = fileURLToPath(new URL('../../..', import.meta.url));
export const fozBenchmarkSites = Object.fromEntries([15, 17.5].map(hour => [
  hour === 15 ? 'foz-afternoon' : 'foz-dusk',
  { ...FOZ, zone: 0, date: new Date(Date.UTC(2026, 11, 4, 0, 60 * hour)), weather: 'clear_nortada' },
]));
export const depthBenchmarkSites = Object.fromEntries([13, 17.5].map(hour => [
  hour === 13 ? 'foz-midday' : 'foz-dusk',
  { ...FOZ, pitch: -0.12, zone: 0, date: new Date(Date.UTC(2026, 11, 4, 0, 60 * hour)), weather: 'clear_nortada' },
]));
export const surfaceProbeSites = {
  ...depthBenchmarkSites,
  cascais: { lat: 38.69190, lon: -9.42960, zone: 0, height: 35, yaw: -2.675798, pitch: -0.143831 },
  piedade: { lat: 37.0815, lon: -8.6690, zone: 0, south: 260, height: 25, yaw: Math.PI, pitch: -0.12 },
  delgada: { lat: 37.7396, lon: -25.6698, zone: 4, height: 45, yaw: Math.PI, pitch: -0.12 },
  'synthetic-atlas-edge': { lat: 39.6706, lon: -8.1277, en: [460, 256], zone: 0,
    height: 260, yaw: Math.PI / 2, pitch: -0.51 },
};
for (const site of Object.values(surfaceProbeSites)) {
  site.date ??= new Date(Date.UTC(2026, 11, 4, site.zone > 1 ? 16 : 15));
  site.weather ??= 'clear_nortada';
}
const wave8Cameras = {
  belem: { lat: 38.6905, lon: -9.2125, zone: 0, height: 25, yaw: Math.PI / 2, pitch: -0.08 },
  'belem-sun': { lat: 38.6905, lon: -9.2125, zone: 0, height: 25, yaw: 2.08, pitch: -0.08 },
  ribeira: { lat: 41.1405, lon: -8.6125, zone: 0, height: 14, yaw: Math.PI, pitch: -0.12 },
  foz: { ...FOZ, zone: 0, pitch: -0.12 },
  'foz-down': { ...FOZ, zone: 0, height: 2500, pitch: -1.5 },
  cascais: surfaceProbeSites.cascais,
  delgada: { lat: 37.7395, lon: -25.6687, zone: 4, height: 45, yaw: Math.PI, pitch: -0.12 },
  pinhao: { lat: 41.1906, lon: -7.5466, zone: 0, height: 98, yaw: 2.775, pitch: -0.0701, inland: true },
};
export const wave8Sites = Object.fromEntries(Object.entries(wave8Cameras).flatMap(([name, camera]) => {
  const hours = {
    belem: [10, 13, 17.25, 21.5], 'belem-sun': [17.05, 17.25],
    ribeira: [10, 13, 15, 21.5], foz: [10, 13, 17.5, 21.5],
    'foz-down': [13], cascais: [10, 13, 17.25, 21.5], delgada: [13, 17.5], pinhao: [10, 13, 15, 21.5],
  }[name];
  return hours.map(hour => [`${name}-${hour * 100}`, {
    ...camera, date: new Date(Date.UTC(2026, 11, 4, 0, (hour + Number(camera.zone > 1)) * 60)),
    weather: 'clear_nortada',
  }]);
}));

export const wave9Sites = Object.fromEntries([
  'belem-1725', 'belem-sun-1705', 'belem-sun-1725', 'foz-1300', 'delgada-1300', 'delgada-1750', 'pinhao-1500',
].map(id => [id, wave8Sites[id]]));

const ribeiraViews = [0, Math.PI].flatMap(yaw => [10, 15, 17].map(hour => [
  `ribeira-${yaw ? 'south' : 'north'}-${hour}`,
  { lat: 41.1398, lon: -8.6130, zone: 0, height: 14, pitch: -0.2, yaw,
    date: new Date(Date.UTC(2026, 11, 4, hour)), weather: 'clear_nortada', riverProbe: true },
]));
export const wave11Sites = {
  ...Object.fromEntries(ribeiraViews),
  'belem-1725': wave9Sites['belem-1725'],
  'belem-sun-1705': wave9Sites['belem-sun-1705'],
  'pinhao-1500': wave9Sites['pinhao-1500'],
};
export const wave12Sites = Object.fromEntries(Object.entries(LAKE_SITES).map(([id, site]) => [id, {
  ...site, height: site.h, weather: 'clear_nortada', inland: true, lakeProbe: true,
  date: new Date(Date.UTC(2026, 11, 4, 13 + Number(site.zone > 1))),
}]));
export const wave14Sites = {
  'cape-reflections': { lat: 37.0200, lon: -9.0010, zone: 0, height: 40, yaw: -0.9, pitch: 0.05,
    date: new Date(Date.UTC(2026, 5, 21, 12)), weather: 'clear_nortada', reflectionProbe: true },
  'fanal-horizon': { lat: 32.815, lon: -17.144, zone: 1, height: 1250, yaw: 0, pitch: -0.43,
    date: new Date(Date.UTC(2026, 5, 21, 12)), weather: 'clear_nortada' },
};

export const wave19Sites = {
  arrabida: { lat: 38.4750, lon: -8.9810, zone: 0, height: 230, yaw: 0.72, pitch: -0.16,
    date: new Date(Date.UTC(2026, 5, 21, 18, 57)), weather: 'clear_nortada', shoalProbe: true },
  espichel: { lat: 38.415, lon: -9.2222, zone: 0, height: 79, yaw: -1.05, pitch: -0.06,
    date: new Date(Date.UTC(2026, 5, 21, 12)), weather: 'clear_nortada' },
};

export function wave20Sites() {
  const cameras = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/wave20-W141.json', import.meta.url), 'utf8'));
  cameras.push(
    { ...cameras.find(camera => camera.name === 'cabo-girao'), name: 'cabo-girao-golden', time: 20.3 },
    ...[13, 20.25].map(time => ({
      name: time < 18 ? 'foz-open-sea-noon' : 'foz-open-sea-golden',
      lat: FOZ.lat, lon: FOZ.lon, h: 300, yaw: Math.PI / 2, pitch: -0.02,
      date: '2026-06-21', time, weather: 'clear_nortada',
    })),
  );
  return Object.fromEntries(cameras.map(camera => {
    const zone = zoneForLonLat(camera.lon, camera.lat);
    // The June controls use WEST on mainland Portugal and Madeira and AZOST in the Azores.
    const date = new Date(Date.parse(camera.date + 'T00:00:00Z') + (camera.time - Number(zone < 2)) * 3600000);
    return [camera.name, { ...camera, zone, height: camera.h, date, artefactProbe: true }];
  }));
}

export async function oceanModules(before, revision = baselineCommit, includeGround = revision === '8102335',
  extra = []) {
  const flag = '?oceanBaseline=' + revision;
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const { url } = nextResolve(specifier, context);
      if (context.parentURL?.endsWith(flag) && url.startsWith(moduleRoot) && !url.includes('?')) {
        return { url: url + flag, shortCircuit: true };
      }
      return { url };
    },
    load(url, context, nextLoad) {
      if (!url.endsWith(flag)) return nextLoad(url, context);
      const path = url === groundMaterial + flag ? 'ground/water-material.js' :
        url === groundWater + flag ? 'ground/water.js' :
        url.startsWith(moduleRoot) ? `ocean/${url.slice(moduleRoot.length, -flag.length)}` : null;
      if (!path) return nextLoad(url, context);
      const source = execFileSync('git', ['show', `${revision}:client/${path}`], { cwd: root });
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    const tail = before ? flag : '';
    const modules = await Promise.all([
      ...['plugin', 'build', 'shaders', 'atlas', ...extra].map(name => import(new URL(`../${name}.js${tail}`, import.meta.url))),
      ...(includeGround ? [import(groundMaterial + tail), import(groundWater + tail)] : []),
    ]);
    return Object.assign({}, ...modules);
  } finally { hooks.deregister(); }
}

class Vector {
  constructor(...values) { this.set(...values); }
  set(x = 0, y = 0, z = 0, w = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    return this;
  }
}
class Texture {
  constructor(data, width, height, depth = 1) { Object.assign(this, { data, width, height, depth }); }
  layers = new Set();
  addLayerUpdate(i) { this.layers.add(i); }
  dispose() {}
}
class Geometry {
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  setIndex(index) { this.index = index; }
  dispose() {}
}
class Mesh {
  constructor(geometry, material) { Object.assign(this, { geometry, material, position: new Vector() }); }
}
class Material {
  constructor(props) { Object.assign(this, props); }
  dispose() {}
}
const THREE = {
  Vector2: Vector, Vector3: Vector, Vector4: Vector,
  Matrix4: class {}, Plane: class {}, PerspectiveCamera: class {},
  DataTexture: Texture, DataArrayTexture: Texture, BufferGeometry: Geometry, PlaneGeometry: Geometry,
  Mesh, Points: Mesh, ShaderMaterial: Material, MeshStandardMaterial: Material,
  BufferAttribute: class { constructor(array, itemSize) { Object.assign(this, { array, itemSize }); } },
};

const subtract = (a, b) => a.map((v, i) => v - b[i]);
const unit = a => a.map(v => v / Math.hypot(...a));
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function realTiles(zone, e, n, directory, fullPyramid) {
  const [tx, ty] = tileOf(0, e, n), tiles = [];
  if (fullPyramid) {
    for (const node of tileLeaves(selectTiles(zone, e, n, 'high'))) {
      const path = join(root, directory, node.key + '.bin.gz');
      const tile = existsSync(path) ? decodeTile(gunzipSync(readFileSync(path))) : { ...node, sea: true };
      tiles.push([node.key, tile]);
    }
    return tiles;
  }
  for (let y = ty - 2; y <= ty + 2; y++) for (let x = tx - 2; x <= tx + 2; x++) {
    const key = `${zone}/0/${x}/${y}`;
    const path = join(root, directory, key + '.bin.gz');
    const tile = existsSync(path) ? decodeTile(gunzipSync(readFileSync(path))) : { zone, level: 0, x, y, sea: true };
    tiles.push([key, tile]);
  }
  if (tiles.every(([, tile]) => tile.sea)) throw new Error(`The benchmark requires ${directory}`);
  return tiles;
}

const bytes = array => Buffer.from(array.buffer, array.byteOffset, array.byteLength);
const floatBytes = values => bytes(Float32Array.from(values));
const sizeBytes = value => bytes(Uint32Array.of(value));
const components = ({ x, y, z, w, r, g, b }, length) => [r ?? x, g ?? y, b ?? z, w].slice(0, length);
const rgb = ([r, g, b]) => ({ r, g, b });
function encode(bytesForDraw) {
  const chunks = [];
  for (const [name, values] of Object.entries(bytesForDraw)) {
    const label = Buffer.from(name);
    chunks.push(sizeBytes(label.length), label, sizeBytes(values.length), values);
  }
  return Buffer.concat(chunks);
}

const median = values => values.sort((a, b) => a - b)[Math.floor(values.length * 0.5)];

export function stormSites() {
  const cameras = name => JSON.parse(readFileSync(new URL(`../../../tools/qa/cameras/${name}.json`, import.meta.url), 'utf8'));
  const winter = cameras('wave30-winter');
  const controls = cameras('tour-national');
  const terrain = openTerrainStore('data/terrain-v7');
  const selected = [
    ...['nazare-praia-norte-storm', 'nazare-praia-norte-clear', 'nazare-winter-storm',
      'flores-winter-front', 'ponta-delgada-winter-front'].map(name => winter.find(shot => shot.name === name)),
    ...['marinha', 'ria-formosa'].map(name => controls.find(shot => shot.name === name)),
    cameras('wave19-W133').find(shot => shot.name === 'benagil'),
  ];
  const sites = Object.fromEntries(selected.map(shot => {
    const zone = zoneForLonLat(shot.lon, shot.lat);
    const ground = terrain.sample(zone, ...project(zone, shot.lon, shot.lat));
    const date = new Date(`${shot.date}T00:00:00Z`);
    date.setUTCMinutes(60 * (shot.time + (zone > 1 ? 1 : 0) - Number(date.getUTCMonth() === 5)));
    return [shot.name, {
      ...shot, zone, date, stormProbe: true,
      height: shot.h ?? ground + shot.eye,
      weather: shot.weather ?? 'clear_nortada',
    }];
  }));
  const harbour = sites['ponta-delgada-winter-front'];
  sites['ponta-delgada-seaward-front'] = { ...harbour, height: 24, yaw: Math.PI, pitch: -0.16 };
  return sites;
}

export function spraySites() {
  const winter = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/wave30-winter.json', import.meta.url), 'utf8'));
  const national = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/tour-national.json', import.meta.url), 'utf8'));
  const sagres = { ...national.find(shot => shot.name === 'sagres'),
    lat: 36.997, lon: -8.950, h: 41, yaw: 1.43, pitch: -0.72, weather: 'levante' };
  const terrain = openTerrainStore('data/terrain-v7');
  const shots = [
    ...['nazare-praia-norte-storm', 'nazare-winter-storm', 'flores-winter-front', 'nazare-praia-norte-clear']
      .map(name => winter.find(shot => shot.name === name)),
    { ...sagres, name: 'sagres-levante-sun', time: 16 },
    { ...sagres, name: 'sagres-levante-dusk', time: 20.82 },
    ...['ria-formosa', 'marinha', 'piedade'].map(name => national.find(shot => shot.name === name)),
  ];
  return Object.fromEntries(shots.map(shot => {
    const zone = zoneForLonLat(shot.lon, shot.lat);
    const ground = shot.h ?? terrain.sample(zone, ...project(zone, shot.lon, shot.lat));
    const height = shot.h ?? ground + shot.eye;
    return [shot.name, {
      ...shot, zone, height, civilDate: shot.date,
      date: localTimeToUtc(shot.date, shot.time, timeZoneFor(zone)),
      weather: shot.weather ?? 'clear_nortada', stormProbe: true, sprayProbe: true,
    }];
  }));
}

function settledSprayLight(site, date, air) {
  const solar = solarPosition(site.lat, site.lon, date);
  const convergence = gridConvergence(site.zone, site.lon, site.lat);
  const sun = rotateToGrid(solar.direction, convergence);
  const moon = lunarPosition(site.lat, site.lon, date, site.height, convergence);
  const lunar = moon.illuminated * smoothStep(0, 0.4, moon.direction[1]) * (1 - smoothStep(-13, -3, solar.elevation));
  const light = weatherLight(air, solar.elevation, site.height);
  const haze = air.haze * (0.90 + 0.32 * coastalHumidity(site.zone, site.lat, site.lon));
  const beam = solarLightAt(site.height, solar.geometricElevation, solar.elevation, haze, air.cloudCover);
  const fill = diffuseSkyLight(solar.elevation, air.cloudCover, air.storm, lunar, true);
  return {
    day: smoothStep(-8, 3, solar.elevation), sun,
    intensity: beam.intensity * light.beam, tint: beam.color, haze,
    ambient: fill.ambient.map(value => value * light.diffuse),
    fog: fill.fogColor.map(value => value * (0.35 + 0.65 * light.diffuse)),
  };
}

function smoothStep(a, b, value) {
  const fraction = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return fraction * fraction * (3 - 2 * fraction);
}

export function measureStormUpdate([before, after]) {
  const samples = [[], []];
  const count = 5000;
  for (const { update } of [before, after]) {
    for (let i = 0; i < count; i++) update();
  }
  for (let batch = 0; batch < 24; batch++) for (const variant of [batch % 2, 1 - batch % 2]) {
    const { update } = variant ? after : before;
    const start = performance.now();
    for (let i = 0; i < count; i++) update();
    samples[variant].push(1000 * (performance.now() - start) / count);
  }
  const ratios = samples[0].map((value, i) => samples[1][i] / value);
  const medians = samples.map(median);
  const p95s = samples.map(values => values[Math.ceil(values.length * 0.95) - 1]);
  return { medianUs: medians, p95Us: p95s, pairedMedianRatio: median(ratios) };
}

function groundDraw(tiles, e, n, lakeProbe, before, buildTileWater, smallRiver) {
  const positions = [], uvs = [], attributes = [], indices = [];
  const lakeTriangles = [];
  let surfaceHeight;
  for (const [, tile] of tiles) {
    if (tile.sea || tile.level !== 0) continue;
    let meshes;
    if (smallRiver) {
      const plan = smallRiverPlan(tile);
      if (!plan) continue;
      meshes = before ? buildTileWater({ ...tile, landcover: undefined,
        areas: [...plan.areas], roads: [...plan.roads] }) : buildSmallRiver(tile, plan);
    } else meshes = buildTileWater(tile);
    for (const mesh of meshes) {
      if (!mesh.attrs?.aWater) continue;
      const start = positions.length / 3;
      const { positions: local, attrs: { aWater: { array } } } = mesh;
      for (let i = 0; i < local.length; i += 3) {
        positions.push(local[i] + tile.originX - e, local[i + 1], local[i + 2] - tile.originY + n);
        uvs.push(mesh.uvs[i / 3 * 2], mesh.uvs[i / 3 * 2 + 1]);
        const type = array[i + 1], profile = array[i + 2];
        const inland = type === 1 || type === LAKE_WATER_TYPE;
        const lake = inland && isLakeProfile(profile);
        const oldProfile = profile === WATER_PROFILE.RESERVOIR || profile >= WATER_PROFILE.ALQUEVA ?
          WATER_PROFILE.RESERVOIR : WATER_PROFILE.FRESH;
        attributes.push(array[i], array[i + 1], lakeProbe && before && lake ? oldProfile : profile);
        if (smallRiver || inland && (lakeProbe ? lake : profile === WATER_PROFILE.DOURO)) surfaceHeight ??= local[i + 1];
      }
      for (const index of mesh.indices) indices.push(index + start);
      if (lakeProbe) for (let i = 0; i < mesh.indices.length; i += 3) {
        const profile = array[mesh.indices[i] * 3 + 2];
        const first = mesh.indices[i] * 3;
        if (!isLakeProfile(profile) || (array[first + 1] === LAKE_WATER_TYPE &&
          array[first] + array[mesh.indices[i + 1] * 3] + array[mesh.indices[i + 2] * 3] <= 0)) continue;
        const centre = [0, 0, 0];
        for (let j = 0; j < 3; j++) for (let axis = 0; axis < 3; axis++) {
          centre[axis] += positions[(start + mesh.indices[i + j]) * 3 + axis] / 3;
        }
        lakeTriangles.push([profile, centre]);
      }
    }
  }
  if (!Number.isFinite(surfaceHeight)) throw new Error('No ground water with the requested optical profile');
  return { surfaceHeight, lakeTriangles, draw: { positions: floatBytes(positions), spacing: floatBytes(uvs),
    aWater: floatBytes(attributes), indices: bytes(Uint32Array.from(indices)),
    spray: Buffer.alloc(0), modelMatrix: floatBytes([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) } };
}

function mirrorFixture(draw, height, eye, right, up, back, projection) {
  const reflected = value => [value[0], -value[1], value[2]];
  const [r, uAxis, b] = [reflected(right).map(v => -v), reflected(up), reflected(back)];
  const mirrorEye = [eye[0], 2 * height - eye[1], eye[2]];
  const mirrorView = [r[0], uAxis[0], b[0], 0, r[1], uAxis[1], b[1], 0, r[2], uAxis[2], b[2], 0,
    -dot(r, mirrorEye), -dot(uAxis, mirrorEye), -dot(b, mirrorEye), 1];
  draw.riverMatrix = floatBytes(mirrorView.map((_, i) => {
    const row = i % 4, column = i - row;
    return [0, 1, 2, 3].reduce((sum, j) => sum + projection[4 * j + row] * mirrorView[column + j], 0);
  }));
  const bank = new Uint8Array(64 * 64 * 4);
  // An isolated linear-light mirror target with varied shore colours.
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const variation = (Math.floor(y / 5) * 11 + Math.floor(x / 8) * 17) % 46;
    bank.set([142 + variation, 108 + variation, 73 + variation, 255], (y * 64 + x) * 4);
  }
  draw.riverReflection = bytes(bank);
}

export function writeFixtures(directory, modules, label, files,
  sites = Object.fromEntries(BENCHMARK_SITES.map(id => [id, COAST_SITES[id]])), tilesDir = 'data/tiles-v2',
  drawMarineFloor = false, surfaceProbe = false, estuaryProbe = false, updatePair) {
  for (const [id, site] of Object.entries(sites)) {
    const date = new Date(site.date), weather = createWeather({ initial: site.stormProbe ? 'clear_nortada' : site.weather });
    if (site.stormProbe) {
      weather.setPreset(site.weather);
      if (site.sprayProbe) {
        for (const [frames, dt] of [[9, 1], [16, 0.25], [8, 1 / 30]]) {
          for (let frame = 0; frame < frames; frame++) weather.update(dt, {});
        }
      } else weather.update(13, {});
    }
    const air = weather.getState(), [e, projectedN] = site.en ?? project(site.zone, site.lon, site.lat);
    const n = projectedN - (site.south ?? 0);
    const [width, height] = [2560, 1440];
    const foz = site.height !== undefined;
    const f = 1 / Math.tan((foz ? COAST_FIXTURE_FOV : 54) * Math.PI / 360);
    const horizontal = foz ? 0 : site.distance * Math.cos(site.elevation);
    const eye = foz ? [0, site.height, 0] : [Math.sin(site.azimuth) * horizontal,
      4 + site.distance * Math.sin(site.elevation), Math.cos(site.azimuth) * horizontal];
    const back = foz ? [Math.sin(site.yaw) * Math.cos(site.pitch), -Math.sin(site.pitch), Math.cos(site.yaw) * Math.cos(site.pitch)] :
      unit(subtract(eye, [0, 4, 0]));
    const right = unit(cross([0, 1, 0], back)), up = cross(back, right);
    const near = foz ? 0.1 : 0.12, far = foz ? 125000 : 118000;
    const view = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0,
      -dot(right, eye), -dot(up, eye), -dot(back, eye), 1];
    const projection = [f * height / width, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1,
      0, 0, 2 * far * near / (near - far), 0];
    const children = [];
    const uniforms = {
      uTime: { value: site.sprayProbe ? 13 + 8 / 30 : site.artefactProbe || site.stormProbe ? 13 : 1.9 },
      uNight: { value: 0 }, uSunIntensity: { value: 1.8 },
      uSunDir: { value: new Vector(...solarPosition(site.lat, site.lon, date).direction) },
      uSunColor: { value: new Vector(1, 0.90, 0.76) }, uSkyAmbient: { value: new Vector(0.32, 0.46, 0.61) },
      uFogColor: { value: new Vector(0.49, 0.60, 0.66) }, uFogDensity: { value: 0.00022 },
      uWindSpeed: { value: site.en ? 0 : air.wind }, uWindDir: { value: new Vector(...air.windDir) },
      uCloudCover: { value: air.cloudCover }, uWetness: { value: air.wetness },
    };
    let reference = WEATHER_PRESETS[site.weather];
    if (foz) {
      const light = site.sprayProbe ? settledSprayLight(site, date, air) :
        lightAt(site.lat, site.lon, site.height, date, reference, site.zone);
      if (site.sprayProbe) reference = { ...reference, haze: light.haze };
      Object.assign(uniforms, {
        uNight: { value: 1 - light.day }, uSunIntensity: { value: light.intensity },
        uSunDir: { value: new Vector(...light.sun) }, uSunColor: { value: rgb(light.tint) },
        uSkyAmbient: { value: new Vector(...light.ambient) }, uFogColor: { value: rgb(light.fog) },
        uFogDensity: { value: reference.fog }, uSkyFogHeight: { value: reference.ceiling }, uSkyFogBase: { value: site.fogBase ?? 0 },
        tSkyView: { value: {} }, tAerialPerspective: { value: {} },
      });
    }
    const ctx = { THREE, scene: { add: (...objects) => children.push(...objects), remove() {} },
      origin: { e, n }, settings: { quality: 'high', date }, uniforms, services: { weather },
      player: { zone: site.zone }, camera: { far, position: new Vector(...eye), projectionMatrix: { elements: projection },
        matrixWorld: { elements: [...right, 0, ...up, 0, ...back, 0, ...eye, 1] } },
      renderer: { getDrawingBufferSize: vector => vector.set(width, height) },
    };
    const ocean = modules.createOcean(ctx, foz ? modules.skyChunks : undefined);
    const tiles = site.en ? [['0/0/0/0', {
      zone: 0, level: 0, x: 0, y: 0,
      ocean: { kind: FIELD, n: 1, cells: Uint8Array.of(TIDAL, 255, 15, 0), marine: true },
    }]] : realTiles(site.zone, e, n, tilesDir, surfaceProbe || site.stormProbe);
    const payloads = tiles.map(([key, tile]) => {
      if (site.preciseCoast && tile.level <= 1) {
        const size = TILE_SIZE[tile.level], x = tile.x * size, y = tile.y * size;
        if (!prepareSync('coast', tile.zone, {
          minX: x - COAST_MARGIN, minY: y - COAST_MARGIN,
          maxX: x + size + COAST_MARGIN, maxY: y + size + COAST_MARGIN,
        })) throw new Error(`Missing precise coast for ${key}`);
      }
      const payload = tile.sea ? tile : { ...tile, plugins: { ocean: tile.ocean ?? modules.build(tile).data } };
      if (site.quayProbe && label === 'before' && payload.plugins?.ocean?.quayShore) delete payload.plugins.ocean.quayShore;
      if (site.marinaProbe && tile.level === 0 && !tile.sea && site.time > 18 &&
          Math.hypot(tile.originX + tile.size / 2 - e, tile.originY + tile.size / 2 - n) < 1600) {
        payload.instances = buildProps(tile, { detail: 1, yards: false, quality: 'high' }).instances;
      }
      const fixtureView = site.marinaEyeProbe && payload.instances?.length ?
        fixtureGroup(tile, payload.instances, e, n, eye[1]) : null;
      ocean.addTile(key, fixtureView, payload);
      return [key, payload];
    });
    if (site.en) ctx.services.ocean.setSwell(0);
    ocean.update(1 / 60, ctx);
    const realCount = tiles.filter(([, tile]) => !tile.sea).length;
    if (surfaceProbe || site.stormProbe) {
      console.log(site.en ? `${id} ${label}: one classified atlas page` :
        `${id} ${label}: ${realCount} baked tiles and ${tiles.length - realCount} sea fallbacks`);
    } else {
      for (let i = 0; i < 10_000; i++) ocean.update(1 / 60, ctx);
      const samples = [];
      for (let batch = 0; batch < 15; batch++) {
        const start = performance.now();
        for (let i = 0; i < 10_000; i++) ocean.update(1 / 60, ctx);
        samples.push((performance.now() - start) * 1000 / 10_000);
      }
      console.log(`${id} ${label}: ${realCount} L0 tiles, Node update median ${median(samples).toFixed(3)} µs`);
    }
    const [surface, spray] = children;
    const stormSpray = children.find(object => object.material.name === 'ocean.storm-spray');
    const u = surface.material.uniforms;
    if (site.marinaLegacy && site.marinaEyeProbe) {
      const { before } = auditMarinaEye(site);
      u.oMarinaLightCount.value = before.length;
      for (const [i, { f }] of before.entries()) {
        u.oMarinaLightLobes.value.set([f.e - e, f.s + n, f.strength, f.width], i * 4);
        u.oMarinaLightAxes.value.set([f.x, f.z, 1 / f.length, 0], i * 4);
      }
    }
    const atlas = u.oCoastPages.value;
    const lastLayer = Math.max(0, ...atlas.layers);
    const vectorAtlas = u.oCoastShore?.value;
    const positions = object => bytes(object.geometry.attributes.position.array);
    const model = ({ position: p }) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, p.x, p.y, p.z, 1];
    const draw = {
      indices: bytes(surface.geometry.index.array), positions: positions(surface),
      spacing: bytes(surface.geometry.attributes.aSpacing.array),
      spray: spray.visible ? positions(spray) : Buffer.alloc(0),
      map: bytes(u.oCoastMap.value.data), atlas: bytes(atlas.data.subarray(0, (lastLayer + 1) * 128 ** 2 * 4)),
      foam: bytes(site.foamTexture ?? u.oFoamPattern.value.data),
      viewMatrix: floatBytes(view), projectionMatrix: floatBytes(projection), modelMatrix: floatBytes(model(surface)),
      sprayModel: floatBytes(model(spray)), cameraPosition: floatBytes(eye),
    };
    if (site.stormProbe) {
      draw.stormProbe = floatBytes([1]);
      if (site.sprayProbe) draw.sprayProbe = floatBytes([1]);
      if (site.sprayProbe && !site.shoreLightProbe && id === 'nazare-praia-norte-storm') {
        const [r, g, b] = components(u.uFogColor.value, 3);
        const horizon = STORM_HORIZON_SCALE * (0.2126 * r + 0.7152 * g + 0.0722 * b);
        draw.sprayVisibilityProbe = floatBytes(STORM_AIR_TINT.map(channel => channel * horizon));
      }
      if (stormSpray?.visible) {
        draw.stormSpray = positions(stormSpray);
        draw.stormSprayModel = floatBytes(model(stormSpray));
      }
    }
    if (site.shoreLightProbe) draw.shoreLightProbe = floatBytes([1]);
    if (site.foamReplay) draw.foamReplay = floatBytes([1]);
    if (site.harbourWeatherProbe) draw.harbourWeatherProbe = floatBytes([1]);
    if (site.cliffProbe) draw['1oW295Cliff'] = floatBytes([1]);
    if (site.openSeaProbe) draw.openSeaProbe = floatBytes([1]);
    if (site.openSeaGuard) draw.openSeaGuard = floatBytes([1]);
    if (site.marinaProbe) {
      draw.marinaProbe = floatBytes([1]);
      console.log(id, label, 'selected marina lamps:', u.oMarinaLightCount?.value ?? 0);
    }
    if (site.shoreReflectionFixture) {
      const fixture = site.shoreReflectionFixture({ eye, right, up, back, projection, tide: u.oTide.value });
      draw.oceanReflection = fixture.texture;
      draw.oceanReflectionMatrix = floatBytes(fixture.matrix);
      u.oPlanar.value = 1;
    }
    if (site.duskWaterBounds) {
      draw.duskWaterProbe = floatBytes([1]);
      draw['4oProbeWaterA'] = floatBytes(site.duskWaterBounds[0] ?? [0, 0, 0, 0]);
      draw['4oProbeWaterB'] = floatBytes(site.duskWaterBounds[1] ?? [0, 0, 0, 0]);
    }
    if (site.preciseCoast && site.shoreLightProbe && !site.quayProbe) draw.seaEdgeFoamProbe = floatBytes([1]);
    if (site.horizonProbe) {
      draw.horizonProbe = floatBytes([1]);
      draw['1skyObserver'] = floatBytes([Math.max(5, site.height) / 1000]);
      draw['1uSkyFogHeight'] = floatBytes([u.oFogHeight.value]);
      draw['1skyNight'] = floatBytes([u.uNight.value]);
      draw['3skyRight'] = floatBytes(right);
      draw['3skyUp'] = floatBytes(up);
      draw['3skyBack'] = floatBytes(back);
    }
    const inland = site.inland ? groundDraw(tiles, e, n, site.lakeProbe, label === 'before',
      modules.buildWater ?? buildWater, site.smallRiver) : null;
    if (inland) Object.assign(draw, inland.draw);
    console.log(`${id} ${label}: ${inland ? 1 : 1 + Number(spray.visible) + Number(drawMarineFloor) +
      Number(Boolean(stormSpray?.visible))} draws, ${draw.indices.length / 12} water triangles`);
    if (site.riverProbe) {
      draw.riverProbe = floatBytes([Number(label === 'after')]);
      if (label === 'after') {
        mirrorFixture(draw, u.oTide.value, eye, right, up, back, projection);
        draw['1uRiverPlanar'] = floatBytes([1]);
      }
    }
    if (site.lakeProbe) {
      const plane = lakePlaneForView(payloads.map(([, payload]) => payload), site.zone, e, n, eye[1],
        ctx.camera.matrixWorld.elements);
      if (label === 'after' && plane) {
        mirrorFixture(draw, plane[0], eye, right, up, back, projection);
        draw['3uLakePlane'] = floatBytes([plane[0], lakeReflectionProfile(plane[1]), 1]);
      }
      const samples = new Map();
      for (const [profile, point] of inland.lakeTriangles) {
        const ray = subtract(point, eye), distance = -dot(back, ray);
        if (!(distance > 10 && distance < 1450)) continue;
        const x = width / 2 + f * height / 2 * dot(right, ray) / distance;
        const y = height / 2 + f * height / 2 * dot(up, ray) / distance;
        if (x < 100 || x > width - 100 || y < 100 || y > height - 100) continue;
        const score = Math.hypot(x - width / 2, y - height / 2);
        if (score < (samples.get(profile)?.score ?? Infinity)) samples.set(profile, { profile, x, y, score });
      }
      draw.lakeSamples = floatBytes([...samples.values()].flatMap(({ profile, x, y }) => [profile, x, y]));
    }
    if (drawMarineFloor) {
      const floor = children.find(object => object.material.name === 'ocean.seabed');
      draw.floorIndices = bytes(floor.geometry.index.array);
      draw.floorPositions = positions(floor);
      draw.floorSpacing = bytes(floor.geometry.attributes.aSpacing.array);
      draw.floorModel = floatBytes(model(floor));
      const angle = (u.oTide.value - site.height) / 850;
      draw.floorProbeRow = floatBytes([(0.5 + 0.5 * f * (angle * up[1] - up[0]) /
        (back[0] - angle * back[1])) * height]);
    }
    if (foz) {
      const sun = components(uniforms.uSunDir.value, 3);
      const { sky } = skyColumn([-1, 0, 0], sun, site.height, reference);
      const air = skyColumn([-1, 0, 0], sun, site.height, reference, 30000);
      const encodeRGB = rgb => rgb.map(value => Math.round(Math.log2(1 + value) / 5 * 255));
      draw.sky = Buffer.from([...encodeRGB(sky), 255]);
      draw.aerial = Buffer.from([...encodeRGB(air.sky), Math.round(air.transmittance * 255)]);
      if (site.stormProbe) {
        draw.skyObserver = floatBytes([Math.max(5, site.height) / 1000]);
        draw.skyHaze = floatBytes([reference.haze]);
      } else if (site.artefactProbe) {
        draw.skyObserver = floatBytes([Math.max(5, site.height) / 1000]);
        draw.skyHaze = floatBytes([reference.haze]);
        draw.artefactProbe = floatBytes([1]);
      } else if (surfaceProbe) {
        draw.skyObserver = floatBytes([Math.max(5, site.height) / 1000]);
        draw.skyHaze = floatBytes([reference.haze]);
        const coastalAtlas = modules.createCoastAtlas(THREE);
        for (const [key, payload] of payloads) coastalAtlas.set(key, payload);
        coastalAtlas.update(site.zone, e, n);
        const present = new Set(tiles.filter(([, tile]) => !tile.sea).map(([key]) => key));
        const trace = [];
        for (let row = 0; row < height; row++) {
          const v = (2 * (row + 0.5) / height - 1) / f;
          const ray = back.map((value, i) => -value + up[i] * v);
          const range = ((inland?.surfaceHeight ?? u.oTide.value) - site.height) / ray[1];
          if (!Number.isFinite(range) || range <= 0) {
            trace.push([-1, 0, 0, 0]);
            continue;
          }
          const east = e + ray[0] * range, north = n - ray[2] * range;
          const { size, wet } = coastalAtlas.sample(east, north, false);
          const key = size && `${site.zone}/${TILE_SIZE.indexOf(size)}/${Math.floor(east / size)}/${Math.floor(north / size)}`;
          const source = size ? present.has(key) ? 2 : 1 : 0;
          trace.push([range * Math.hypot(ray[0], ray[2]), size, inland ? 1 : Number(wet), source]);
        }
        draw.surfaceTrace = floatBytes(trace.flat());
        if (estuaryProbe) draw.estuaryTrace = floatBytes([Number(estuaryProbe === 'line')]);
        if (id === 'foz-down-1300') draw.plumeSamples = floatBytes(DOURO_OUTFLOW.slice(0, 4)
          .flatMap(([east, center, widthM]) => [center - widthM - 45, center, center + widthM + 45].map(north => {
            const point = [east - e, u.oTide.value - eye[1], n - north];
            const d = -dot(back, point);
            return [east, north, (width + f * height * dot(right, point) / d) * 0.5,
              height * (1 + f * dot(up, point) / d) * 0.5];
          })).flat());
        if (site.en) {
          draw.atlasSeamRow = floatBytes([trace.findIndex(([range, size]) => range > 0 && size === 0)]);
        }
        coastalAtlas.dispose();
      } else {
        draw.probeRows = floatBytes([0, 12800].map(distance => {
          const heightAtFar = distance ? (u.oTide.value - site.height) / distance : 0;
          const cameraY = heightAtFar * up[1] - up[0], cameraDepth = back[0] - heightAtFar * back[1];
          return (0.5 + 0.5 * f * cameraY / cameraDepth) * height;
        }));
        if (label === 'after') {
          const referenceGrid = makeGrid(QUALITY.high, 120000);
          draw.refIndices = bytes(referenceGrid.indices);
          draw.refPositions = bytes(referenceGrid.positions);
          draw.refSpacing = bytes(referenceGrid.spacing);
        }
      }
    }
    if (vectorAtlas) draw.vectorAtlas = bytes(vectorAtlas.data.subarray(0, (lastLayer + 1) * 130 ** 2));
    if (site.reflectionProbe) draw.reflectionProbe = floatBytes([1]);
    if (site.shoalProbe) draw.shoalProbe = floatBytes([1]);
    const groups = [
      [1, 'oTime oTide oSwell oZone oPreset oFocus oPointScale oSprayRadius oSprayDeckLift oFogHeight oFogBase oWaterFogBase oRain oCameraFar oAerialEnabled oCloudMap oPlanar uWaterSkyView ' +
        'uNight uSunIntensity uWindSpeed uCloudCover uFogDensity uWetness oStormSprayStep oStormSprayRadius oMarinaLightCount'],
      [2, 'oOrigin oCoastCorners oAlgarve oDepthProjection uWindDir oStormOptics'],
      [3, 'uSunDir uSunColor uSkyAmbient uFogColor oStormSea oSprayFill oSprayBeam'],
      [4, 'oRegionA oRegionB oWaveA oWaveB uRiverReach uRiverSegments'],
    ];
    for (const [size, names] of groups) for (const name of names.split(' ')) {
      if (!(name in u)) continue;
      const { value } = u[name];
      const items = Array.isArray(value) ? value : [value];
      draw[`${size}${name}`] = floatBytes(size === 1 ? items : items.flatMap(item => components(item, size)));
    }
    if (site.marinaProbe && u.oMarinaLightLobes) {
      draw['4oMarinaLightLobes[0]'] = bytes(u.oMarinaLightLobes.value);
      draw['4oMarinaLightAxes[0]'] = bytes(u.oMarinaLightAxes.value);
    }
    if (inland) {
      for (const [ground, ocean] of [['uTime', 'oTime'], ['uGroundZone', 'oZone'],
        ['uGroundAerial', 'oAerialEnabled'], ['uGroundFogHeight', 'oFogHeight']]) draw[`1${ground}`] = draw[`1${ocean}`];
      draw['1uGroundOceanMask'] = floatBytes([1]);
    }
    const file = join(directory, `${id}-${label}.bin`);
    writeFileSync(file, encode(draw));
    files.push(file);
    if (updatePair) updatePair.push({ update: () => ocean.update(1 / 60, ctx), dispose: () => ocean.dispose() });
    else ocean.dispose();
  }
}
