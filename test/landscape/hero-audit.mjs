import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { LC, TILE_SIZE, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { localTimeToUtc, solarPosition, timeZoneFor } from '../../client/engine/solar.js';
import { diffuseSkyLight, solarLightAt } from '../../client/sky/atmosphere.js';
import { gridConvergence, rotateToGrid } from '../../client/sky/astronomy.js';
import { createWeather } from '../../client/sky/weather.js';
import { weatherLight } from '../../client/sky/weather-light.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import * as build from '../../client/landscape/build.js';
import * as material from '../../client/landscape/materials.js';
import * as cliff from '../../client/landscape/cliffs.js';
import * as lithology from '../../client/landscape/cliff-lithology.js';
import * as volcanic from '../../client/landscape/volcanic-cover.js';
import * as plugin from '../../client/landscape/plugin.js';
import * as models from '../../client/landscape/models.js';
import * as canopy from '../../client/landscape/canopy.js';
import * as seats from '../../client/landscape/granite-seat.js';
import { COVER } from '../../client/landscape/biomes.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { percentile, withArchivedRevision } from '../shared/paired-timing.mjs';
import { writeShaders } from './canopy-angle.mjs';
import { loadHeadland } from './headland-audit.mjs';

const root = new URL('../../', import.meta.url);
const cameras = JSON.parse(readFileSync(new URL('./hero-cameras.json', import.meta.url)));
const tour = JSON.parse(readFileSync(new URL('tools/qa/cameras/tour-national.json', root)));
for (const camera of tour) if (!cameras.some(({ name }) => name === camera.name)) {
  cameras.push({ weather: 'clear_nortada', ...camera });
}
const width = 1280, height = 720, focal = 1 / Math.tan(67 * Math.PI / 360);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const live = { ...build, ...material, ...cliff, ...lithology, ...volcanic, ...plugin, ...models, ...canopy, ...seats };
const sites = ['arrabida-forest-15h', 'arrabida', 'monsanto', 'serra-da-estrela', 'cabo-girao', 'braganca-cidadela-eye'];
const limestoneReplays = new Set(['d52-espichel', 'd26-d32-sagres']);

async function load(baseline) {
  const modules = await Promise.all(['build', 'materials', 'cliffs', 'cliff-lithology', 'volcanic-cover',
    'plugin', 'models', 'canopy', 'granite-seat'].map(name => import(new URL(`client/landscape/${name}.js`, baseline))));
  return Object.assign({}, ...modules);
}

function readTiles(camera, observer) {
  const { zone, e, n } = observer;
  // São Jorge's coast is over four kilometres from the original offshore
  // pose. Use its visible L1 terrain rather than an empty L0 crop.
  const level = camera.name === 'sao-jorge-north-coast' ? 1 : 0;
  const side = TILE_SIZE[level];
  const reach = level ? 8400 : camera.name === 'cabo-girao' ? 2700 : camera.name.endsWith('-coast') ? 3600 : 1040;
  const [col, row] = tileOf(level, e, n);
  const radius = Math.ceil(reach / side);
  const tiles = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const x = col + dx, y = row + dy;
      const forward = -dx * Math.sin(camera.yaw) + dy * Math.cos(camera.yaw);
      if (forward < -1 || Math.hypot(dx, dy) * side > reach + side) continue;
      const file = new URL(`data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`, root);
      if (!existsSync(file)) continue;
      const tile = decodeTile(gunzipSync(readFileSync(file)));
      const mesh = buildTerrain(tile, { quality: 'high' }).meshes[0];
      if (mesh) tiles.push({ tile, mesh });
    }
  }
  return tiles;
}

function boulderMetrics(entries, api, name) {
  const points = [], cells = new Map(), pitch = 80;
  for (const tile of entries) for (const { model, values } of tile?.groups ?? []) {
    if (model !== api.MODEL.TOR && !api.UPLAND_TOR_MODELS.includes(model)) continue;
    for (let i = 0; i < values.length; i += api.STRIDE) {
      if (values[i + 7] !== 0) continue;
      const x = tile.originX + values[i], y = tile.originY - values[i + 2];
      const key = `${Math.floor(x / pitch)}/${Math.floor(y / pitch)}`;
      const point = [x, y, values[i + 4]];
      points.push(point);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(point);
    }
  }
  // Overdispersion of counts on the same occupied footprint in both builds.
  const counts = [...cells.values()].map(cell => cell.length);
  const mean = points.length / counts.length;
  const variance = counts.reduce((sum, value) => sum + (value - mean) ** 2, 0) / counts.length;
  const widths = points.map(point => point[2]);
  return { name, count: points.length, occupied80mCells: counts.length, dispersion: variance / mean,
    width: [0.1, 0.5, 0.9, 0.99].map(value => percentile(widths, value)), maximum: Math.max(...widths) };
}

function timedBuilds(tiles, versions, cliffSite) {
  const repetitions = 4;
  const measurements = [[], []];
  const jobs = tiles.map(({ tile, mesh }) => versions.map(api => () => {
    api.build(tile);
    if (cliffSite) api.buildCliffPatch(mesh, tile, 'high');
  }));
  for (let i = 0; i < 15; i++) for (const side of i % 2 ? [1, 0] : [0, 1]) {
    const start = process.threadCpuUsage();
    for (let repeat = 0; repeat < repetitions; repeat++) for (const pair of jobs) pair[side]();
    const { user, system } = process.threadCpuUsage(start);
    if (i > 2) measurements[side].push((user + system) / 1000 / (repetitions * jobs.length));
  }
  return measurements.map(values => [percentile(values, 0.5), percentile(values, 0.95)]);
}

function verticesOf({ positions, normals, indices, colors }, vertexColors = false) {
  if (!normals) {
    normals = new Float32Array(positions.length);
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
      const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
      for (const j of [a, b, c]) {
        normals[j] += uy * vz - uz * vy;
        normals[j + 1] += uz * vx - ux * vz;
        normals[j + 2] += ux * vy - uy * vx;
      }
    }
    for (let i = 0; i < normals.length; i += 3) {
      const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
      for (let j = 0; j < 3; j++) normals[i + j] /= length;
    }
  }
  const stride = vertexColors ? 3 : 2;
  const vertices = new Float32Array(positions.length * stride);
  for (let i = 0; i < positions.length; i += 3) {
    vertices.set(positions.subarray(i, i + 3), stride * i);
    vertices.set(normals.subarray(i, i + 3), stride * i + 3);
    if (vertexColors) vertices.set(colors.subarray(i, i + 3), stride * i + 6);
  }
  return vertices;
}

function writePose(directory, camera, observer, tiles, versions) {
  const { lat, lon, name, yaw, pitch, date, time, weather } = camera;
  const { zone, e, n, h } = observer;
  const axes = [[Math.cos(yaw), 0, -Math.sin(yaw)],
    [Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), Math.cos(yaw) * Math.sin(pitch)],
    [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]];
  const view = axes[0].flatMap((_, i) => [...axes.map(axis => axis[i]), 0]).concat([0, 0, 0, 1]);
  const z = tiles.some(({ tile }) => tile.level > 0) ? 14000 : 4000, near = 0.1;
  const projection = [focal * height / width, 0, 0, 0, 0, focal, 0, 0, 0, 0,
    (near + z) / (near - z), -1, 0, 0, 2 * near * z / (near - z), 0];
  const instant = localTimeToUtc(date, time, timeZoneFor(zone));
  const solar = solarPosition(lat, lon, instant);
  const sun = rotateToGrid(solar.direction, gridConvergence(zone, lon, lat));
  const air = createWeather({ initial: weather }).getState();
  const light = solarLightAt(h, solar.geometricElevation, solar.elevation, air.haze, air.cloudCover);
  const climate = weatherLight(air, solar.elevation, h);
  const fill = diffuseSkyLight(solar.elevation, air.cloudCover, air.storm, 0, true);
  const season = (instant - Date.UTC(2026, 0, 1)) / (365 * 86400000);
  const chunks = [];
  const put = array => chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
  const floats = values => put(Float32Array.from(values));
  const ints = values => put(Int32Array.from(values));
  floats([...view, ...projection, ...axes.map(axis => dot(axis, sun)), ...sun,
    ...light.color.map(v => v * light.intensity * climate.beam),
    ...fill.ambient.map(v => v * fill.hemisphereIntensity * climate.diffuse),
    ...fill.groundBounce.map(v => v * fill.hemisphereIntensity), season]);
  const volcanicSite = zone !== ZONE.MAINLAND;
  const limestoneSite = limestoneReplays.has(name);
  function writeTerrain(tile, mesh, data, cover, vertexColors = false) {
    const side = data?.mask.length ? data.side : 0, granite = data?.graniteCover;
    const vertices = verticesOf(mesh, vertexColors);
    floats([tile.originX - e, -h, n - tile.originY, tile.originX, tile.originY, tile.size, data?.biome ?? 0,
      zone, 0, 0, 0, 0, vertexColors ? -1 : Number(Boolean(cover)), Number(zone === ZONE.MADEIRA), Number(Boolean(cover?.marine))]);
    ints([mesh.positions.length / 3, mesh.indices.length, side, granite?.side ?? 0, 1]);
    put(vertices);
    put(Uint32Array.from(mesh.indices));
    if (side) put(data.mask);
    if (granite) put(granite.pixels);
    put(Uint8Array.of(0, 0, 0, 255));
    ints([cover?.side ?? 0]);
    if (cover) put(cover.pixels);
  }
  const stats = [];
  for (const api of versions) {
    const entries = tiles.map(({ tile }) => api.build(tile, { quality: 'high' }).data);
    ints([tiles.length]);
    const faces = [];
    for (const [j, { tile, mesh, shards }] of tiles.entries()) {
      const patch = volcanicSite || limestoneSite ? api.buildCliffPatch(mesh, tile, 'high', undefined, shards) : undefined;
      const rock = limestoneSite ? api.CLIFF_ROCK.LIMESTONE : api.CLIFF_ROCK.BASALT;
      if (patch) for (const face of patch.faces) if (face.rock === rock) faces.push({ tile, face });
      writeTerrain(tile, patch?.ground ?? mesh, entries[j], volcanicSite ? api.volcanicCoverMask(tile.landcover, tile) : null);
    }
    ints([faces.length]);
    for (const { tile, face } of faces) {
      writeTerrain(tile, { ...face, indices: Uint32Array.from({ length: face.positions.length / 3 }, (_, i) => i) },
        undefined, undefined, limestoneSite);
    }
    const catalogue = api.modelData();
    const plan = api.planScatter(entries.filter(Boolean), observer, 'high', catalogue);
    ints([plan.draws]);
    for (const [model, group] of plan.groups.entries()) {
      if (!group.length) continue;
      const shaderModel = api.scatterShaderModel(model);
      const scrub = shaderModel !== model || model === api.MODEL.SCRUB;
      const { tris, positions, normals, colors, parts, crown, torBase, torNormals } = catalogue[model];
      ints([tris * 3, group.length, scrub ? 24 : 25, Number(scrub)]);
      for (let i = 0; i < parts.length; i++) {
        const from = 3 * i, to = from + 3, normal = normals?.subarray(from, to) ?? [0, 1, 0];
        floats([...positions.subarray(from, to), ...normal, ...colors.subarray(from, to), parts[i],
          ...(torBase?.subarray(from, to) ?? positions.subarray(from, to)), ...(torNormals?.subarray(from, to) ?? normal)]);
      }
      for (const { values, i, x, h: ground, n: north, tilts, maquisSurface } of group) {
        const [yaw, sx, sy, sz, variant, variation, grade] = values.subarray(i + 3, i + api.STRIDE);
        const c = Math.cos(yaw), s = Math.sin(yaw), aerial = api.AERIAL_MODELS.has(shaderModel);
        const k = i / api.STRIDE * 2;
        const simpleTor = [api.MODEL.TOR_NEAR, api.MODEL.TOR, api.MODEL.GRANITE_BOULDER, api.MODEL.GRANITE_BOULDER_NEAR].includes(model);
        const matrix = tilts ? api.graniteBasis(yaw, sx, sy * (simpleTor ? api.graniteHeightScale(variation) : 1),
          sz, tilts[k], tilts[k + 1]) : [c * sx, 0, s * sz, aerial ? 0 : grade * sx, sy, 0, -s * sx, 0, c * sz];
        const extra = scrub ? [] : [maquisSurface ? 0 : api.maquisCrownWeight(model, variant, zone, x, north)];
        const rgb = crown ? api.crownColor(api.speciesFor(shaderModel, variant), variation, [0, 0, 0]) : [0, 0, 0];
        floats([matrix[0], matrix[3], matrix[6], 0, matrix[1], matrix[4], matrix[7], 0, matrix[2], matrix[5], matrix[8], 0,
          x - e, ground - h, n - north, 1, shaderModel, variant, variation, ...extra, ...rgb, aerial ? grade : 0,
          Number(scrub && api.isMaquisCanopy(variant, zone, x, north))]);
      }
    }
    const maquis = [api.MODEL.MAQUIS_CANOPY, api.MODEL.MAQUIS_CANOPY_DETAIL].flatMap(model =>
      plan.groups[model].map(({ values, i }) => Math.sqrt(values[i + 4] * values[i + 6]) * 1.16));
    stats.push({ tris: plan.triangles, draws: plan.draws, cutTriangles: faces.reduce((sum, { face }) => sum + face.cutTriangles, 0),
      ...(maquis.length ? { medianMaquisEnvelopeWidth: percentile(maquis, 0.5), maquisInstances: maquis.length } : {}),
      ...(name === 'monsanto' || name === 'serra-da-estrela' ? { rocks: boulderMetrics(entries, api, name) } : {}) });
  }
  writeFileSync(join(directory, name + '.hero'), Buffer.concat(chunks));
  console.log(name, 'geometry', JSON.stringify(stats));
}

function nativeMetrics(directory, camera, out) {
  const W = width, H = height;
  const read = suffix => {
    const buffer = readFileSync(join(directory, camera.name + suffix + '.rgba'));
    return new Float32Array(buffer.buffer, buffer.byteOffset, buffer.byteLength / 4);
  };
  const frames = [read('-0'), read('-1')], masks = [read('-0-mask'), read('-1-mask')];
  const arrabida = camera.name.startsWith('arrabida');
  const girao = camera.name === 'cabo-girao';
  const orchard = camera.name === 'braganca-cidadela-eye';
  let delta = 0, paired = 0;
  const audits = frames.map((frame, version) => {
    const luma = [];
    let chroma = 0, cover = 0, warm = 0;
    for (let y = 110; y < 474; y++) for (let x = 180; x < 1110; x++) {
      const i = 4 * (y * W + x);
      if (Math.abs(frame[i + 3]) < 0.1) continue;
      if (arrabida && (Math.abs(frame[i + 3]) < 135 || Math.abs(frame[i + 3]) > 650)) continue;
      if (orchard && !(masks[version][i + 1] === COVER.CHESTNUT && Math.abs(frame[i + 3]) < 38)) continue;
      const rgb = frame.subarray(i, i + 3);
      if (version && frames[0][i + 3] !== 0) {
        delta += rgb.reduce((sum, v, k) => sum + Math.abs(v - frames[0][i + k]), 0) / 3;
        paired++;
      }
      luma.push(dot(rgb, [0.2126, 0.7152, 0.0722]));
      chroma += Math.max(...rgb) - Math.min(...rgb);
      const terrainCover = masks[version][i] >= 0.55 && masks[version][i] <= 1;
      const covered = arrabida ? masks[version][i + 2] > 0.5 || terrainCover : rgb[1] > rgb[0] * 1.15;
      cover += Number(covered);
      warm += Number((!arrabida || covered) && rgb[0] > 0.25 && rgb[0] > 1.26 * rgb[1] && rgb[1] > 1.30 * rgb[2]);
    }
    if (out) {
      const rgba = new Uint8ClampedArray(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const to = 4 * (y * W + x), from = 4 * ((H - 1 - y) * W + x);
        for (let k = 0; k < 3; k++) rgba[to + k] = 255 * Math.max(0, frame[from + k]) ** (1 / 2.2);
        rgba[to + 3] = 255;
      }
      writeFileSync(join(out, `${camera.name}-${version}.png`), encodePng({ width: W, height: H, rgba }));
    }
    return { pixels: luma.length, cover: cover / luma.length, chroma: chroma / luma.length,
      p50: percentile(luma, 0.5), p95: percentile(luma, 0.95), warmPixels: warm };
  });
  console.log(camera.name, 'native RGB', JSON.stringify({ audits, mad: delta / paired,
    ...(arrabida ? { candidateClumps: clumpWidths(masks[1]) } : {}) }));
  if (camera.name === 'd52-espichel') {
    const rms = [0, 1].map(v => {
      const pigment = read(`-${v}-pigment`), rgba = new Uint8ClampedArray(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const to = 4 * (y * W + x), from = pixelAt(x, y);
        for (let k = 0; k < 3; k++) rgba[to + k] = 255 * Math.max(0, pigment[from + k]) ** (1 / 2.2);
        rgba[to + 3] = 255;
      }
      if (out) writeFileSync(join(out, `${camera.name}-${v}-pigment.png`), encodePng({ width: W, height: H, rgba }));
      const luma = (x, y) => {
        const i = 4 * (y * W + x);
        return rgba[i] * 0.2126 + rgba[i + 1] * 0.7152 + rgba[i + 2] * 0.0722;
      };
      let sum = 0, count = 0;
      for (let y = 343; y < 407; y++) for (let x = 455; x < 790; x++) {
        sum += (2 * luma(x, y) - luma(x - 4, y - 4) - luma(x + 4, y + 4)) ** 2;
        count++;
      }
      return Math.sqrt(sum / count);
    });
    console.log(camera.name, 'unlit diagonal luma RMS', rms);
    if (process.argv.includes('--espichel-stripes')) assert.ok(rms[0] > 28 && rms[1] < 0.4 * rms[0], JSON.stringify(rms));
  }
  if (arrabida || girao) {
    const surfaces = [read('-0-surface'), read('-1-surface')];
    const result = arrabida ? triangleMetrics(frames, masks, surfaces) : crestMetrics(frames, surfaces);
    console.log(camera.name, arrabida ? 'triangle' : 'crest', JSON.stringify(result));
    if (camera.name === 'arrabida') {
      const ledges = surfaces.map(arrabidaContour);
      console.log(camera.name, 'outcrop contour', JSON.stringify(ledges));
      const ledgeRgb = surfaces.map((surface, version) => {
        const samples = [[], [], []];
        for (let x = 450; x < 1230; x++) for (let y = 360; y < 470; y++) {
          const i = pixelAt(x, y);
          if (surface[i + 2] <= 0.5) continue;
          for (let k = 0; k < 3; k++) samples[k].push(255 * Math.max(0, frames[version][i + k]) ** (1 / 2.2));
        }
        return samples.map(channel => Math.round(percentile(channel, 0.5)));
      });
      console.log(camera.name, 'ledge median sRGB', JSON.stringify(ledgeRgb));
      if (process.argv.includes('--w257')) {
        assert.ok(ledges[1].columnShare > 0 && ledges[1].columnShare < 0.40, `Ledge share ${ledges[1].columnShare}`);
      }
      if (process.argv.includes('--arrabida-contour')) {
        const { columnShare, peaks: [whole, ...windows] } = ledges[1];
        assert.ok(columnShare >= 0.24 && columnShare <= 0.37, `Arrabida outcrop width share ${columnShare}`);
        assert.ok(whole.value < 0.25, `Dominant contour period at lag ${whole.lag}: ${whole.value}`);
        assert.ok(windows.every(peak => peak.value < 0.45 || peak.rise < 0.20),
          `Periodic outcrop window: ${JSON.stringify(windows)}`);
      }
    }
  }
  if (orchard && process.argv.includes('--w257')) {
    const mask = masks[1], normals = read('-1-normals'), lower = [], upper = [];
    for (let i = 0; i < mask.length; i += 4) {
      if (mask[i] !== build.MODEL.CHESTNUT_NEAR || Math.abs(normals[i + 2] - 1) > 0.001 ||
          Math.abs(normals[i + 3]) > 120 || Math.abs(normals[i + 3] - frames[1][i + 3]) > 0.01) continue;
      const sample = lumaAt(frames[1], i);
      if (normals[i] < -0.25) lower.push(sample);
      if (normals[i] > 0.25 && normals[i + 1] > 0.55) upper.push(sample);
    }
    assert.ok(lower.length && upper.length, 'Missing sunlit or downside chestnut samples');
    const limit = percentile(upper, 0.50), underside = Math.max(...lower);
    console.log(camera.name, 'crown readback', JSON.stringify({ underside, sunlitMedian: limit, lower: lower.length, upper: upper.length }));
    assert.ok(underside < limit, 'A chestnut underside sample is brighter than the median sunlit crown');
  }
  if (process.argv.includes('--w257') && ['serra-da-estrela', 'pinhao', 'sete-cidades'].includes(camera.name)) {
    const [before, after] = frames.map(frame => Buffer.from(frame.buffer, frame.byteOffset, frame.byteLength));
    assert.ok(before.equals(after), `${camera.name} native control changed`);
  }
}

const pixelAt = (x, y) => 4 * ((height - 1 - y) * width + x);
const lumaAt = (frame, i) => 0.2126 * frame[i] + 0.7152 * frame[i + 1] + 0.0722 * frame[i + 2];
const triangle = [[100, 355], [330, 299], [514, 236], [710, 329], [755, 362], [520, 365], [280, 398], [100, 421]];

function arrabidaContour(surface) {
  const profile = new Float64Array(780);
  let exposedColumns = 0;
  for (let x = 450; x < 1230; x++) {
    let exposure = 0, steep = 0, exposed = false;
    for (let y = 360; y < 470; y++) {
      const i = pixelAt(x, y), rock = surface[i + 2];
      exposed ||= rock > 0.5;
      if (Math.abs(surface[i + 3]) > 1 && surface[i + 1] < 0.80) {
        exposure += rock;
        steep++;
      }
    }
    exposedColumns += Number(exposed);
    profile[x - 450] = steep ? exposure / steep : 0;
  }
  // The band under the road descends in the frame. Integrating across
  // its steep terrain samples follows the contour even where the face bends.
  // Overlapping windows resolve a repeated pitch whose projection changes
  // across the view. The whole-contour range admits at least four repeats.
  const windows = [profile, profile.subarray(0, 320), profile.subarray(230, 550), profile.subarray(460)];
  const peaks = windows.map(samples => {
    const mean = samples.reduce((sum, sample) => sum + sample, 0) / samples.length;
    const centred = samples.map(sample => sample - mean);
    const maxLag = Math.min(195, Math.floor(samples.length / 3));
    const correlation = Array.from({ length: maxLag + 1 }, (_, lag) => {
      let cross = 0, first = 0, second = 0;
      for (let i = 0; i < samples.length - lag; i++) {
        const a = centred[i], b = centred[i + lag];
        cross += a * b;
        first += a * a;
        second += b * b;
      }
      return first > 0 && second > 0 ? cross / Math.sqrt(first * second) : 0;
    });
    let trough = 1, peak = { lag: 0, value: 0, rise: 0 };
    for (let lag = 1; lag < correlation.length - 1; lag++) {
      const value = correlation[lag];
      trough = Math.min(trough, value);
      if (lag < 24 || value <= correlation[lag - 1] || value < correlation[lag + 1] || value <= peak.value) continue;
      peak = { lag, value, rise: value - trough };
    }
    return peak;
  });
  return { columnShare: exposedColumns / profile.length, peaks };
}

function inPolygon(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j], [bx, by] = points[i];
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

function triangleMetrics(frames, masks, surfaces) {
  const classes = new Map(), covered = [0, 0], texture = [[], []];
  const classNames = Object.fromEntries(Object.entries(LC).map(([name, value]) => [value, name]));
  let pixels = 0;
  for (let y = 236; y < 421; y++) for (let x = 100; x < 755; x++) {
    if (!inPolygon(triangle, x, y)) continue;
    const i = pixelAt(x, y), lc = surfaces[0][i];
    if (!surfaces[0][i + 3] || !surfaces[1][i + 3]) continue;
    pixels++;
    classes.set(lc, (classes.get(lc) ?? 0) + 1);
    for (const [v, mask] of masks.entries()) {
      covered[v] += Number(mask[i + 2] > 0.5 || mask[i] >= 0.55 && mask[i] <= 1);
      if (inPolygon(triangle, x + 3, y)) {
        texture[v].push(Math.abs(lumaAt(frames[v], i + 12) - lumaAt(frames[v], i)));
      }
    }
  }
  return { pixels, mapped: Object.fromEntries([...classes].map(([lc, count]) => [classNames[lc] ?? lc, count / pixels])),
    cover: covered.map(value => value / pixels), contrast3pxP75: texture.map(values => percentile(values, 0.75)) };
}

function crestMetrics(frames, surfaces) {
  // Follow the shelf at the foot of the apparent upper wall in the tour
  // shot. Sample the colour and mesh on both sides of that fixed path.
  const path = [[260, 343], [365, 321], [445, 308], [535, 306], [625, 299], [670, 311], [720, 328], [805, 323]];
  return frames.map((frame, v) => {
    const contrast = [], depthStep = [], slopes = [[], []], rock = [[], []];
    let cut = 0, pixels = 0, green = 0;
    for (let j = 1; j < path.length; j++) {
      const [x0, y0] = path[j - 1], [x1, y1] = path[j];
      for (let x = x0; x < x1; x++) {
        const y = Math.round(y0 + (y1 - y0) * (x - x0) / (x1 - x0));
        const a = pixelAt(x, y - 5), b = pixelAt(x, y + 5), surface = surfaces[v];
        if (!(surface[a + 3] && surface[b + 3])) continue;
        pixels += 2;
        for (const [side, i] of [a, b].entries()) {
          cut += Number(surface[i] === -1);
          slopes[side].push(surface[i + 1]);
          rock[side].push(surface[i + 2]);
        }
        contrast.push(Math.abs(lumaAt(frame, a) - lumaAt(frame, b)));
        depthStep.push(Math.abs(surface[a + 3] - surface[b + 3]));
        for (let dy = -2; dy <= 2; dy++) {
          const i = pixelAt(x, y + dy);
          green += Number(frame[i + 1] - Math.max(frame[i], frame[i + 2]) > 0.008);
        }
      }
    }
    return { contrastP50: percentile(contrast, 0.5), contrastP90: percentile(contrast, 0.9),
      greenSeam: green / (2.5 * pixels), depthStepP50: percentile(depthStep, 0.5), cut: cut / pixels,
      normalUpP50: slopes.map(values => percentile(values, 0.5)), rockP50: rock.map(values => percentile(values, 0.5)) };
  });
}

function clumpWidths(mask) {
  const active = new Uint8Array(width * height), diameters = [], queue = [];
  const pixel = 2 / (height * focal);
  for (let y = 110; y < 474; y++) for (let x = 180; x < 1110; x++) {
    const i = 4 * (y * width + x), depth = -mask[i + 3];
    if (depth >= 135 && depth <= 650 && mask[i] >= 0.55 && mask[i] <= 1 && mask[i + 1] > 0.65) {
      active[i / 4] = 1;
    }
  }
  for (let i = 0; i < active.length; i++) {
    if (!active[i]) continue;
    active[i] = 0;
    queue.length = 0;
    queue.push(i);
    let area = 0;
    for (let j = 0; j < queue.length; j++) {
      const p = queue[j], depth = -mask[4 * p + 3];
      const dx = -mask[4 * (p + 1) + 3] - depth, dy = -mask[4 * (p + width) + 3] - depth;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 4) {
        const point = [p % width - width * 0.5, Math.floor(p / width) - height * 0.5].map(v => (v + 0.5) * pixel);
        const ax = [depth * pixel + (point[0] + pixel) * dx, point[1] * dx, dx];
        const ay = [point[0] * dy, depth * pixel + (point[1] + pixel) * dy, dy];
        area += Math.hypot(ax[1] * ay[2] - ax[2] * ay[1], ax[2] * ay[0] - ax[0] * ay[2], ax[0] * ay[1] - ax[1] * ay[0]);
      }
      for (const next of [p - 1, p + 1, p - width, p + width]) if (active[next]) {
        active[next] = 0;
        queue.push(next);
      }
    }
    if (queue.length >= 4 && area > 0) diameters.push(2 * Math.sqrt(area / Math.PI));
  }
  return { count: diameters.length, diameterP50: percentile(diameters, 0.5) };
}

async function main() {
  const params = process.argv.slice(2);
  for (const arg of params.filter(value => value.startsWith('--cameras='))) {
    for (const camera of JSON.parse(readFileSync(arg.slice(10), 'utf8'))) {
      if (!cameras.some(({ name }) => name === camera.name)) cameras.push({ weather: 'clear_nortada', ...camera });
    }
  }
  const revision = params.find(value => !value.startsWith('--')) ?? 'f297b1a';
  const names = params.find(value => value.startsWith('--sites='))?.slice(8).split(',') ?? sites;
  const out = params.find(value => value.startsWith('--preview='))?.slice(10);
  const cpuOnly = params.includes('--cpu');
  const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
  if (!existsSync(new URL('data/tiles-v10/manifest.json', root))) {
    console.log('SKIP: the v10 tile bake is unavailable');
    return;
  }
  if (!cpuOnly && (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll')))) {
    console.log('SKIP: the native Windows ANGLE DLLs are unavailable');
    return;
  }
  const selected = cameras.filter(camera => names.includes(camera.name));
  if (selected.length !== names.length) throw new RangeError('Select distinct names from the available camera files');
  const directory = mkdtempSync(join(tmpdir(), 'portugal-hero-'));
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  try {
    await withArchivedRevision(revision, 'portugal-hero-head-', async baseline => {
      const versions = [await load(baseline), live];
      if (!cpuOnly) for (const [i, api] of versions.entries()) {
        const tag = i === 0 ? '-old' : '-new';
        writeShaders(directory, 'ground' + tag, api, { terrain: true, maquisReadback: true });
        writeShaders(directory, 'cliff' + tag, api, { cliff: true });
        if (selected.some(({ name }) => limestoneReplays.has(name)))
          writeShaders(directory, 'limestone' + tag, api, { cliff: true, cliffRock: api.CLIFF_ROCK.LIMESTONE });
        writeShaders(directory, 'scatter' + tag, api);
        writeShaders(directory, 'scrub' + tag, api, { scrub: true });
      }
      for (const camera of selected) {
        const { h, lon, lat } = camera, zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
        const observer = { zone, e, n, h };
        const tiles = limestoneReplays.has(camera.name) ? [...(await loadHeadland(camera, 3)).tiles.values()] : readTiles(camera, observer);
        if (limestoneReplays.has(camera.name)) {
          const { prepare } = await import(new URL('shared/regional-data.js', baseline));
          for (const { tile } of tiles) await prepare('coast', tile.zone,
            { minX: tile.originX, minY: tile.originY, maxX: tile.originX + tile.size, maxY: tile.originY + tile.size });
        }
        if (cpuOnly) {
          const cpu = timedBuilds(tiles, versions, camera.name === 'cabo-girao');
          console.log(camera.name, JSON.stringify({ tiles: tiles.length, cpuMsP50P95: cpu, ratio: cpu[1][0] / cpu[0][0] }));
          if (camera.name === 'monsanto' || camera.name === 'serra-da-estrela') {
            console.log(JSON.stringify(versions.map(api => boulderMetrics(tiles.map(({ tile }) => api.build(tile).data), api, camera.name))));
          }
        } else writePose(directory, camera, observer, tiles, versions);
      }
    });
    if (!cpuOnly) {
      const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
        'client/render/AngleOcclusion.cs', 'test/landscape/AngleTerrainDetail.cs', 'test/landscape/AngleCanopy.cs',
        'test/landscape/AngleHero.cs'].map(path => quote(fileURLToPath(new URL(path, root))));
      const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
        `[SkyAngleSmoke]::RunHero(${quote(angle)}, ${quote(directory)})`;
      console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim());
      for (const camera of selected) nativeMetrics(directory, camera, out);
    }
  } finally {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
}

if (!process.env.NODE_TEST_CONTEXT) await main();
