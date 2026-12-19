import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { LC, TILE_SIZE } from '../../../shared/enums.js';
import { project } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { selectTiles, tileLeaves } from '../../engine/lod.js';
import { buildTerrain } from '../../ground/terrain.js';
import { buildWater } from '../../ground/water.js';
import { buildTilePayload } from '../../workers/tile-worker.js';
import { opticalDepth, seaTransmission } from '../depth.js';
import { smooth } from '../regions.js';
import { syntheticDepth, visualTide } from '../waves.js';
import { depthBenchmarkSites, oceanModules } from './benchmark-fixture.mjs';

class Texture {
  addLayerUpdate() {}
  dispose() {}
}
const atlasTypes = { DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } };
const viewport = { width: 2560, height: 1440, near: 0.1, far: 125_000, fov: 67 };
const ranges = [50, 100, 150, 200, 300, 400, 500, 700, 850, 1000, 2500, 8000, 30_000];
const classes = Object.fromEntries(Object.entries(LC).map(([name, value]) => [value, name]));
const directory = process.argv[2] ?? 'data/tiles-v4';
if (!existsSync(join(directory, 'manifest.json'))) throw new Error(`The Foz probe requires baked tiles in ${directory}`);
const before = await oceanModules(true, 'd458d00');
const after = await oceanModules(false);
const point = (ray, t) => [ray[0] * t, ray[1] * t, ray[2] * t];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const subtract = (a, b) => a.map((v, i) => v - b[i]);
const round = (n, digits = 3) => Number(n.toFixed(digits));

// CPU raster reference. Ray/triangle intersection uses the actual worker mesh
// (including its skirts and decimation), with the render position adjustment
// applied. World axes in this probe are east, north, up.
function meshHit(mesh, ray, e, n, h, limit) {
  const { positions, indices } = mesh;
  const vertex = i => [positions[3 * i] + e, -positions[3 * i + 2] + n, positions[3 * i + 1] - h];
  for (let i = 0; i < indices.length; i += 3) {
    const a = vertex(indices[i]), b = vertex(indices[i + 1]), c = vertex(indices[i + 2]);
    const side = subtract(b, a), other = subtract(c, a);
    const p = cross(ray, other), det = dot(side, p);
    if (Math.abs(det) < 1e-10) continue;
    const from = a.map(value => -value);
    const u = dot(from, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(from, side), v = dot(ray, q) / det;
    if (v < 0 || u + v > 1) continue;
    const t = dot(other, q) / det;
    if (t >= viewport.near && t < limit) limit = t;
  }
  return limit;
}

function pixelRay(range, height, pitch, tide) {
  const { width, height: rows, fov } = viewport;
  const f = 1 / Math.tan(fov * Math.PI / 360);
  const up = [Math.sin(pitch), 0, Math.cos(pitch)];
  const forward = [-Math.cos(pitch), 0, Math.sin(pitch)];
  const target = [-range, 0, tide - height];
  const col = width / 2;
  const row = Math.floor((0.5 - 0.5 * f * dot(target, up) / dot(target, forward)) * rows);
  const vertical = (1 - 2 * (row + 0.5) / rows) / f;
  const ray = forward.map((value, i) => value + up[i] * vertical);
  ray[1] = (2 * (col + 0.5) - width) / rows / f;
  return { col, row, ray };
}

const probe = depthBenchmarkSites['foz-midday'];
const [eyeE, eyeN] = project(0, probe.lon, probe.lat);
const versions = [before, after].map(module => ({ module, atlas: module.createCoastAtlas(atlasTypes) }));
const tiles = [];
for (const node of tileLeaves(selectTiles(0, eyeE, eyeN, 'high'))) {
  const size = TILE_SIZE[node.level], originX = node.x * size, originY = node.y * size;
  const path = join(directory, node.key + '.bin.gz');
  if (!existsSync(path)) {
    for (const { atlas } of versions) atlas.set(node.key, { ...node, sea: true });
    continue;
  }
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  const payload = await buildTilePayload({ ...node, quality: 'high' }, tile, { ground: { buildTerrain, buildWater } });
  const terrain = payload.meshes.find(mesh => mesh.key === 'gnd.terrain');
  const water = payload.meshes.filter(mesh => mesh.key === 'gnd.water' && !mesh.seaSurface);
  const ground = versions.map(({ module, atlas }) => {
    const { data } = module.build(tile);
    atlas.set(node.key, { ...node, plugins: { ocean: data } });
    const positions = data ? module.lowerSeaFloor(terrain.positions, data, size) : terrain.positions;
    return { ...terrain, positions };
  });
  tiles.push({ tile, ground, water, e: originX - eyeE, n: originY - eyeN, size });
}
for (const { atlas } of versions) atlas.update(0, eyeE, eyeN);

function trace(ray, revision) {
  let t = viewport.far, source = 'none';
  for (const { tile, e, n, size, ground, water } of tiles) {
    const west = (e + size) / ray[0], east = e / ray[0];
    if (east < 0 || west > t) continue;
    const a = ray[1] * west, b = ray[1] * east;
    if (Math.max(a, b) < n || Math.min(a, b) > n + size) continue;
    for (const mesh of [ground[revision], ...water]) {
      const hit = meshHit(mesh, ray, e, n, probe.height, t);
      if (hit === t) continue;
      const [x, y, z] = point(ray, hit), grid = tile.landcover.n;
      const cell = value => Math.max(0, Math.min(grid - 1, Math.floor(value * grid / size)));
      const lc = classes[tile.landcover.cls[cell(y - n) * grid + cell(x - e)]];
      if (mesh.key === 'gnd.water' && z + probe.height <= 2.5 &&
        versions[revision].atlas.sample(eyeE + x, eyeN + y, false).wet) continue;
      t = hit;
      source = `${mesh.key} L${tile.level} ${lc}`;
    }
  }
  // Quantize the standard perspective depth to the 24-bit precision of the
  // integrated render target. Invert it to recover the sampled elevation.
  const depth = Math.round(((1 - viewport.near / t) * viewport.far / (viewport.far - viewport.near)) * 0xffffff) / 0xffffff;
  const reconstructed = viewport.near * viewport.far / (viewport.far - depth * (viewport.far - viewport.near));
  return { depth: round(depth, 8), seabed: source === 'none' ? '—' : round(probe.height + reconstructed * ray[2]), source };
}

for (const site of Object.values(depthBenchmarkSites)) {
  const tide = visualTide(site.date);
  const uniqueRows = new Set();
  const rows = [];
  for (const range of ranges) {
    const { col, row, ray } = pixelRay(range, site.height, site.pitch, tide);
    if (uniqueRows.has(row)) continue;
    uniqueRows.add(row);
    const plane = (tide - site.height) / ray[2];
    const [x, y] = point(ray, plane), e = eyeE + x, n = eyeN + y;
    const dist = Math.hypot(...point(ray, plane));
    const old = versions[0].atlas.sample(e, n);
    const current = versions[1].atlas.sampleSurface(e, n);
    const detail = 1 - smooth(750, 1200, dist);
    const shore = 512 + (current.shore - 512) * detail;
    const slope = 0.12 + (current.slope - 0.12) * detail;
    const beach = current.beach * detail;
    const previous = dist < 850 ? syntheticDepth(old.shore, old.slope, old.beach) : syntheticDepth(512, 0.12, 0);
    const wet = versions[1].atlas.sample(e, n, false).wet;
    const thickness = wet ? opticalDepth(shore, slope, beach) : null;
    const base = trace(ray, 0), revised = trace(ray, 1);
    rows.push({ px: col, py: row, range: round(-x, 1), depthBefore: base.depth, bedBefore: base.seabed,
      depthAfter: revised.depth, bedAfter: revised.seabed, mesh: revised.source,
      proxy: round(syntheticDepth(shore, slope, beach)),
      opticalBefore: old.wet ? round(previous) : 'dry',
      opticalAfter: thickness === null ? 'dry' : round(thickness),
      blueTransmission: thickness === null ? '—' : round(seaTransmission(thickness)[2], 6) });
  }
  console.log(site.date.toISOString(), directory, 'Foz High, standard depth, flat tide', round(tide));
  console.table(rows);
}
for (const { atlas } of versions) atlas.dispose();
