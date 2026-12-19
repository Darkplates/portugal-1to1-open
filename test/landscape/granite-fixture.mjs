import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { project, tileOf } from '../../shared/geo.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { sampleGraniteGround } from '../../client/ground/rock-surface.js';
import { groundNoise } from '../../client/ground/noise.js';
import { sampleAlpineGranite } from '../../client/landscape/alpine-granite.js';
import { build, MODEL, STRIDE, UPLAND_TOR_MODELS, UPLAND_TOR_NEAR_MODELS } from '../../client/landscape/build.js';
import { graniteBasis, graniteHeightScale } from '../../client/landscape/granite-seat.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter } from '../../client/landscape/plugin.js';
import { readGroundTile, readTorTiles } from '../../client/landscape/tor-audit.mjs';

const root = new URL('../../', import.meta.url);
const landscape = new URL('client/landscape/', root);
export const cameras = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave30-estrela-granite.json', root)));
const winter = JSON.parse(readFileSync(new URL('snow-cameras.json', import.meta.url)))
  .find(camera => camera.name === 'serra-da-estrela-winter');
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, max) => Math.max(0, Math.min(max, x));

export function loadPose(camera, edition = 10) {
  const [e, n] = project(0, camera.lon, camera.lat);
  const tiles = readTorTiles(edition, e, n);
  const [x, y] = tileOf(0, e, n);
  const tile = tiles.find(tile => tile.x === x && tile.y === y);
  const ground = terrainSampler(tile)(e - tile.originX, n - tile.originY);
  return { tiles, observer: { zone: 0, e, n, h: camera.h ?? ground + camera.eye } };
}

function rockMesh(values, i, tilts, geometry, blend = 1, upland = false) {
  const [x, h, z, yaw, sx, sy, sz, , seed] = values.subarray(i, i + STRIDE);
  const j = i / STRIDE * 2;
  const [a, b, c, d, e, f, g, k, l] = graniteBasis(yaw, sx, sy * (upland ? 1 : graniteHeightScale(seed)), sz,
    tilts[j], tilts[j + 1]);
  const { positions, torBase } = geometry;
  const world = new Float64Array(positions.length);
  for (let p = 0; p < positions.length; p += 3) {
    const u = torBase ? mix(torBase[p], positions[p], blend) : positions[p];
    const v = torBase ? mix(torBase[p + 1], positions[p + 1], blend) : positions[p + 1];
    const w = torBase ? mix(torBase[p + 2], positions[p + 2], blend) : positions[p + 2];
    world[p] = x + a * u + b * v + c * w;
    world[p + 1] = h + d * u + e * v + f * w;
    world[p + 2] = z + g * u + k * v + l * w;
  }
  return world;
}

// Probe the underside in terrain coordinates, including points between vertices.
export function soleGap(sample, values, i, tilts, shape, blend = 1, upland = false) {
  const world = rockMesh(values, i, tilts, shape, blend, upland);
  let gap = -Infinity;
  for (let j = 0; j < world.length; j += 9) {
    if (shape.positions[j + 1] !== 0 || shape.positions[j + 4] !== 0 || shape.positions[j + 7] !== 0) continue;
    for (let u = 0; u <= 4; u++) for (let v = 0; v <= 4 - u; v++) {
      const weights = [1 - (u + v) / 4, u / 4, v / 4];
      const [x, h, z] = [0, 1, 2].map(axis =>
        weights[0] * world[j + axis] + weights[1] * world[j + axis + 3] + weights[2] * world[j + axis + 6]);
      gap = Math.max(gap, h - sample(x, -z));
    }
  }
  return gap;
}

function meshTop(vertices, x, z) {
  let top = -Infinity;
  for (let i = 0; i < vertices.length; i += 9) {
    const u = vertices[i + 3] - vertices[i], v = vertices[i + 5] - vertices[i + 2];
    const s = vertices[i + 6] - vertices[i], t = vertices[i + 8] - vertices[i + 2];
    const det = u * t - s * v;
    if (Math.abs(det) < 1e-8) continue;
    const dx = x - vertices[i], dz = z - vertices[i + 2];
    const b = (dx * t - dz * s) / det, c = (dz * u - dx * v) / det;
    if (b >= 0 && c >= 0 && b + c <= 1) top = Math.max(top, vertices[i + 1] +
      b * (vertices[i + 4] - vertices[i + 1]) + c * (vertices[i + 7] - vertices[i + 1]));
  }
  return top;
}

export function contact(tiles, entries, catalogue) {
  const count = { tors: 0, caps: 0, upland: 0, boulders: 0, slopeBoulders: 0, juniper: 0, broom: 0 };
  let gap = -Infinity, uplandGap = -Infinity, capGap = -Infinity, tilt = 0, hidden = 0;
  for (const [j, tile] of tiles.entries()) {
    const sample = terrainSampler(tile);
    for (const { model, values, tilts } of entries[j].groups) {
      if (model === MODEL.SCRUB) {
        for (let i = 7; i < values.length; i += STRIDE) {
          if (values[i] === 4) count.juniper++;
          if (values[i] === 5) count.broom++;
        }
      }
      if (!tilts) continue;
      const tor = model === MODEL.TOR;
      const form = UPLAND_TOR_MODELS.indexOf(model), upland = form !== -1;
      const shapes = [catalogue[model], catalogue[upland ? UPLAND_TOR_NEAR_MODELS[form] :
        tor ? MODEL.TOR_NEAR : MODEL.GRANITE_BOULDER_NEAR]];
      const bases = [];
      for (let i = 0; i < values.length; i += STRIDE) {
        const [x, h, z, , , height, , role] = values.subarray(i, i + STRIDE);
        const k = i / STRIDE * 2;
        tilt = Math.max(tilt, Math.atan(Math.hypot(tilts[k], tilts[k + 1])) * 180 / Math.PI);
        if (tor && role === 0) bases.push(i);
        if (tor && role === 2) {
          count.caps++;
          const nearby = bases.filter(base => Math.hypot(x - values[base], z - values[base + 2]) <= values[base + 4] * 0.121);
          for (const shape of shapes) {
            const support = Math.max(...nearby.map(base => meshTop(rockMesh(values, base, tilts, shape), x, z)));
            capGap = Math.max(capGap, h - support);
          }
          continue;
        }
        count[upland ? 'upland' : tor ? 'tors' : 'boulders']++;
        if (model === MODEL.GRANITE_BOULDER && role === 2) count.slopeBoulders++;
        if (h + (upland ? 1 : 0.86) * height <= sample(x, -z)) hidden++;
        for (const shape of shapes) {
          const error = soleGap(sample, values, i, tilts, shape, 1, upland);
          gap = Math.max(gap, error);
          if (upland) uplandGap = Math.max(uplandGap, error);
        }
      }
    }
  }
  return { ...count, gap, uplandGap, capGap, tilt, hidden };
}

function range(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const centre = Math.floor(sorted.length / 2);
  return { min: sorted[0], median: (sorted[centre] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2,
    max: sorted.at(-1) };
}

export function stackProfile(tiles, entries, catalogue) {
  const ratios = [], heights = [], stackHeights = [], profiles = UPLAND_TOR_MODELS.map(() => 0);
  for (const [j, tile] of tiles.entries()) {
    const sample = terrainSampler(tile);
    for (const { model, values, tilts } of entries[j].groups) {
      const form = UPLAND_TOR_MODELS.indexOf(model);
      if (form === -1) continue;
      const shape = catalogue[UPLAND_TOR_NEAR_MODELS[form]];
      let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
      for (let p = 0; p < shape.positions.length; p += 3) {
        west = Math.min(west, shape.positions[p]);
        east = Math.max(east, shape.positions[p]);
        south = Math.min(south, shape.positions[p + 2]);
        north = Math.max(north, shape.positions[p + 2]);
      }
      for (let i = 0; i < values.length; i += STRIDE) {
        const mesh = rockMesh(values, i, tilts, shape, 1, true);
        let summit = -Infinity;
        for (let p = 1; p < mesh.length; p += 3) summit = Math.max(summit, mesh[p]);
        const exposed = summit - sample(values[i], -values[i + 2]);
        const width = Math.max((east - west) * values[i + 4], (north - south) * values[i + 6]);
        heights.push(exposed);
        if (model !== MODEL.TOR_WHALEBACK) stackHeights.push(exposed);
        ratios.push(exposed / width);
        profiles[form]++;
      }
    }
  }
  return ratios.length && { count: ratios.length, profiles, heights: range(heights), ratios: range(ratios),
    stackHeights: range(stackHeights),
    target: ratios.filter(ratio => ratio >= 0.5 && ratio <= 1.2).length / ratios.length,
    overhang: profiles[UPLAND_TOR_MODELS.indexOf(MODEL.TOR_LEDGE)] / ratios.length };
}

export function slopeBouldersInView(plan, camera, observer) {
  const s = Math.sin(camera.yaw), c = Math.cos(camera.yaw);
  const sp = Math.sin(camera.pitch), cp = Math.cos(camera.pitch);
  const fov = Math.tan(67 * Math.PI / 360);
  return [MODEL.GRANITE_BOULDER, MODEL.GRANITE_BOULDER_NEAR].flatMap(model => plan.groups[model])
    .filter(({ x, n, h, i, values }) => {
      if (values[i + 7] !== 2) return false;
      const e = x - observer.e, north = n - observer.n, up = h + values[i + 5] / 2 - observer.h;
      const across = e * c + north * s, along = -e * s + north * c;
      const depth = along * cp + up * sp;
      return depth > 0 && Math.hypot(e, north, up) <= 65 &&
        Math.abs(across) <= depth * fov * 1280 / 720 && Math.abs(up * cp - along * sp) <= depth * fov;
    }).length;
}

function surfaceCover({ size, graniteCover }, x, y, e, n) {
  const { pixels, side } = graniteCover;
  const sx = clamp(x * side / size + 1.1 * (groundNoise(e * 0.066, n * 0.066) - 0.5) - 0.5, side - 1);
  const sy = clamp(y * side / size + 1.1 * (groundNoise(e * 0.066 + 21, n * 0.066 + 21) - 0.5) - 0.5, side - 1);
  const col = Math.floor(sx), row = Math.floor(sy);
  const nextCol = Math.min(col + 1, side - 1), nextRow = Math.min(row + 1, side - 1);
  const at = (col, row, ch) => pixels[4 * (row * side + col) + ch] / 255;
  const cover = [0, 1, 2, 3].map(ch => mix(mix(at(col, row, ch), at(nextCol, row, ch), sx - col),
    mix(at(col, nextRow, ch), at(nextCol, nextRow, ch), sx - col), sy - row));
  cover[3] = 1 - cover[3];
  return cover;
}

const luma = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b);
const toSRGB = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
function statistics(values) {
  if (!values.length) return undefined;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return { mean, variance };
}

/** Project the foreground from the actual eye pose onto the baked terrain. */
export function appearance(camera, tiles, entries, observer) {
  const samplers = new Map(tiles.map((tile, i) => [[tile.x, tile.y].join('/'),
    { sample: terrainSampler(tile), entry: entries[i] }]));
  const lookup = (e, n) => samplers.get(tileOf(0, e, n).join('/'));
  const height = (e, n) => {
    const { sample, entry } = lookup(e, n);
    return sample(e - entry.originX, n - entry.originY);
  };
  const c = Math.cos(camera.yaw), s = Math.sin(camera.yaw);
  const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
  const aperture = Math.tan(67 * Math.PI / 360);
  const resolved = [], previous = [], filtered = [], relief = [];
  for (let v = 450; v < 683; v += 5) for (let u = 250; u < 1030; u += 7) {
    const a = (2 * u / 1280 - 1) * aperture * (1280 / 720), b = (1 - 2 * v / 720) * aperture;
    const dx = -s * cp + a * c + b * s * sp, dy = c * cp + a * s - b * c * sp, dz = sp + b * cp;
    const above = t => observer.h + t * dz > height(observer.e + t * dx, observer.n + t * dy);
    let high = 1;
    while (high < 32 && above(high)) high += 0.5;
    if (high >= 32) continue;
    let low = high - 0.5;
    for (let i = 0; i < 13; i++) {
      const mid = (low + high) / 2;
      if (above(mid)) low = mid;
      else high = mid;
    }
    const e = observer.e + high * dx, n = observer.n + high * dy, h = observer.h + high * dz;
    const { sample, entry } = lookup(e, n);
    const x = e - entry.originX, y = n - entry.originY;
    const gradient = [0, 0];
    sample(x, y, gradient);
    const slope = 1 - 1 / Math.hypot(gradient[0], gradient[1], 1);
    const cover = surfaceCover(entry, x, y, e, n);
    // Differentiate the ray/surface intersection along both screen axes.
    // The local plane uses the same baked facet as the terrain hit.
    const planeDot = ([x, y, z]) => z - gradient[0] * x - gradient[1] * y;
    const ray = [dx, dy, dz], incidence = planeDot(ray);
    const pixel = direction => {
      const factor = planeDot(direction) / incidence;
      return 2 * aperture / 720 * high * Math.hypot(...direction.map((v, i) => v - factor * ray[i]));
    };
    const footprint = Math.max(pixel([c, s, 0]), pixel([s * sp, -c * sp, cp]));
    const args = { zone: 0, e, n, h, cover, footprint, slope };
    const current = sampleAlpineGranite(args);
    if (current.weight < 0.97) continue;
    previous.push(toSRGB(luma(sampleGraniteGround(args).color)));
    resolved.push(toSRGB(luma(current.color)));
    filtered.push(toSRGB(luma(sampleAlpineGranite({ ...args, footprint: 18 }).color)));
    relief.push(current.bump);
  }
  return { samples: resolved.length, previous: statistics(previous), current: statistics(resolved),
    filtered: statistics(filtered), relief: statistics(relief) };
}

export async function baselineAPIs(revision) {
  const suffix = '?baseline';
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (result.url.startsWith(landscape.href) && context.parentURL?.endsWith(suffix)) result.url += suffix;
      return result;
    },
    load(url, context, next) {
      if (!url.startsWith(landscape.href) || !url.endsWith(suffix)) return next(url, context);
      const path = 'client/landscape/' + decodeURIComponent(url.slice(landscape.href.length, -suffix.length));
      return { shortCircuit: true, format: 'module', source: execFileSync('git', ['show', revision + ':' + path], { cwd: root }) };
    },
  });
  try {
    const [{ build }, { modelData }, { planScatter }, materials] = await Promise.all(['build', 'models', 'plugin', 'materials']
      .map(name => import(new URL(name + '.js' + suffix, landscape))));
    return { build, modelData, planScatter, materials };
  } finally {
    hook.deregister();
  }
}

function reportPlan(plan) {
  const { count, draws, triangles, groups } = plan;
  const rocks = Object.fromEntries(rockModels.map(([name, model]) => [name, groups[model]?.length ?? 0]));
  return { count, draws, triangles, rocks };
}
const rockModels = Object.entries(MODEL).filter(([name]) => name.startsWith('TOR') || name.includes('BOULDER'));

function paired(work, repeats = 1) {
  const samples = work.map(() => []);
  for (let i = 0; i < 20; i++) for (let j = 0; j < work.length; j++) {
    const k = (j + i) % work.length;
    const start = performance.now(), cpuStart = process.threadCpuUsage();
    for (let r = 0; r < repeats; r++) work[k]();
    const cpu = process.threadCpuUsage(cpuStart);
    if (i >= 6) samples[k].push({ wall: (performance.now() - start) / repeats,
      cpu: (cpu.user + cpu.system) / (1000 * repeats) });
  }
  const pct = (values, p) => values.toSorted((a, b) => a - b)[Math.ceil(p * values.length) - 1].toFixed(3);
  return Object.fromEntries(['wall', 'cpu'].map(type => {
    const values = samples.map(sample => sample.map(row => row[type]));
    const ratios = values[1].flatMap((v, i) => values[0][i] > 0 ? [v / values[0][i]] : []);
    return [type, { ms: values.map(v => [pct(v, 0.5), pct(v, 0.95)]),
      ratio: [pct(ratios, 0.5), pct(ratios, 0.95)] }];
  }));
}

if (process.argv[1] && !process.env.NODE_TEST_CONTEXT && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--cameras') {
    const absolute = cameras.map(({ eye, ...camera }) => {
      const [e, n] = project(0, camera.lon, camera.lat);
      const tile = readGroundTile(10, ...tileOf(0, e, n));
      const h = terrainSampler(tile)(e - tile.originX, n - tile.originY) + eye;
      return { ...camera, h, weather: 'clear_nortada' };
    });
    console.log(JSON.stringify(absolute, null, 2));
    process.exit(0);
  }
  const before = process.argv[2] ? await baselineAPIs(process.argv[2]) : undefined;
  const catalogue = modelData(), oldCatalogue = before?.modelData();
  console.log(Object.fromEntries(rockModels.map(([name, model]) => [name, catalogue[model].tris])));
  for (const camera of [...cameras, winter]) {
    const { tiles, observer } = loadPose(camera);
    const entries = tiles.map(tile => build(tile).data);
    const plan = planScatter(entries, observer, 'high', catalogue);
    const record = { camera: camera.name, h: observer.h, plan: reportPlan(plan), contact: contact(tiles, entries, catalogue),
      stacks: stackProfile(tiles, entries, catalogue), slopeBouldersInView: slopeBouldersInView(plan, camera, observer) };
    if (camera.name === 'estrela-plateau-eye' || camera.name === 'torre-summit-eye') {
      record.appearance = appearance(camera, tiles, entries, observer);
    }
    if (before) {
      const previous = tiles.map(tile => before.build(tile).data);
      record.before = reportPlan(before.planScatter(previous, observer, 'high', oldCatalogue));
      const positions = rows => rows.flatMap(tile => (tile.groups ?? []).filter(group => group.model === MODEL.TOR)
        .flatMap(({ values }) => Array.from({ length: values.length / STRIDE }, (_, i) =>
          [values[i * STRIDE], values[i * STRIDE + 2], values[i * STRIDE + 7]])));
      record.torParity = JSON.stringify(positions(previous)) === JSON.stringify(positions(entries));
      if (camera.name === 'torre-summit-30m') {
        record.build25 = paired([() => tiles.forEach(tile => before.build(tile)), () => tiles.forEach(tile => build(tile))]);
        record.plan25 = paired([
          () => before.planScatter(previous, observer, 'high', oldCatalogue),
          () => planScatter(entries, observer, 'high', catalogue),
        ], 12);
      }
    }
    console.log(JSON.stringify(record));
  }
}
