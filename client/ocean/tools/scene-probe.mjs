import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { LC, TILE_SIZE } from '../../../shared/enums.js';
import { project } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import * as buildings from '../../buildings/build.js';
import { planTiles, selectTiles } from '../../engine/lod.js';
import * as ground from '../../ground/build.js';
import { coastBox, coastForTile } from '../../ground/coast-source.js';
import { COAST_SEA } from '../../ground/coastline.js';
import { rasterGroundColors } from '../../ground/texture.js';
import { buildTilePayload } from '../../workers/tile-worker.js';
import { createCoastAtlas as createAtlas } from '../atlas.js';
import * as oceanBuild from '../build.js';
import { ENCLOSED_BED_Z, enclosedOpticalDepth, opticalDepth } from '../depth.js';
import { LAKE_MESH_KEY, lowerLakeFloor } from '../lake-mesh.js';
import { marineFloorGrid, MARINE_FLOOR_Z } from '../marine-floor.js';
import { LAKE_SITES } from '../sites.js';
import { visualTide } from '../waves.js';
import { tidalWaterAt, WATER_PROFILE } from '../water-optics.js';

class Texture {
  addLayerUpdate() {}
  dispose() {}
}
const atlasTypes = { DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } };
const classes = Object.keys(LC);
const inlandWater = key => key === 'gnd.water' || key === LAKE_MESH_KEY;
const sites = {
  arrabida: { lon: -8.9810, lat: 38.4750, zone: 0, h: 230, yaw: 0.72, pitch: -0.16,
    date: '2026-06-21T18:57:00Z' },
  'foz-down': { lon: -8.6760, lat: 41.1490, zone: 0, h: 2500, yaw: Math.PI / 2, pitch: -1.5, hour: 13 },
  'foz-dusk': { lon: -8.6760, lat: 41.1490, zone: 0, h: 40, yaw: Math.PI / 2, pitch: -0.12, hour: 17.5 },
  piedade: { lon: -8.6690, lat: 37.0815, zone: 0, h: 25, yaw: 0, pitch: -1.54, south: 260, hour: 15 },
  delgada: { lon: -25.6687, lat: 37.7395, zone: 4, h: 45, yaw: Math.PI, pitch: -0.12, hour: 17.5 },
  belem: { lon: -9.2125, lat: 38.6905, zone: 0, h: 25, yaw: Math.PI / 2, pitch: -0.08, hour: 17.25 },
  // Use the snapped coordinates and ASL heights shown in the supplied captures.
  'lisboa-belem-torre-eye': { lon: -9.21642, lat: 38.69184, zone: 0, h: 3, yaw: 4, pitch: -0.03,
    date: '2026-06-21T14:00:00Z', pixels: [[900, 545], [940, 510], [1120, 410], [1130, 435], [160, 426], [490, 395]] },
  'lisboa-belem-torre-air': { lon: -9.21642, lat: 38.69184, zone: 0, h: 252, yaw: 0.6, pitch: -0.6,
    date: '2026-06-21T14:00:00Z', pixels: [[87, 377], [55, 390], [205, 426], [208, 444], [290, 446], [382, 585]] },
  'lisboa-parque-nacoes-low': { lon: -9.09402, lat: 38.76774, zone: 0, h: 46, yaw: 2.6, pitch: -0.25,
    date: '2026-06-21T14:00:00Z', pixels: [[420, 487], [421, 469], [500, 462], [494, 446], [363, 502], [533, 440]] },
  'culatra-village-low': { lon: -7.83664, lat: 36.99381, zone: 0, h: 40, yaw: 2.6, pitch: -0.25,
    date: '2026-06-21T14:00:00Z', pixels: [[454, 356], [600, 390], [625, 500], [651, 522],
      [688, 543], [644, 561], [588, 542], [510, 487], [350, 454], [160, 560]] },
  ribeira: { lon: -8.6125, lat: 41.1405, zone: 0, h: 14, yaw: Math.PI, pitch: -0.12, hour: 15 },
  'ribeira-north': { lon: -8.6130, lat: 41.1398, zone: 0, h: 14, yaw: 0, pitch: -0.2, hour: 15 },
  'ribeira-south': { lon: -8.6130, lat: 41.1398, zone: 0, h: 14, yaw: Math.PI, pitch: -0.2, hour: 15 },
  regua: { lon: -7.7880, lat: 41.1620, zone: 0, h: 115, yaw: 3.02, pitch: -0.14, hour: 15 },
  coimbra: { lon: -8.4290, lat: 40.2070, zone: 0, h: 47, yaw: Math.PI / 2, pitch: -0.13, hour: 15 },
  santarem: { lon: -8.6717, lat: 39.2388, zone: 0, h: 35, yaw: -2.57, pitch: -0.09, hour: 15 },
  pinhao: { lon: -7.5466, lat: 41.1906, zone: 0, h: 98, yaw: 2.775, pitch: -0.0701, hour: 15 },
  ...Object.fromEntries(Object.entries(LAKE_SITES).map(([name, camera]) => [name, { ...camera, hour: 13 }])),
};

const args = process.argv.slice(2);
const revision = args.find(arg => arg.startsWith('--baseline='))?.slice('--baseline='.length);
const { build, lowerSeaFloor, createCoastAtlas, enclosedOpticalDepth: shadeDepth = depth => depth,
  seatLegacyMarineWater = positions => positions } = revision ?
  await (await import('./benchmark-fixture.mjs')).oceanModules(true, revision, false, ['depth']) :
  { ...oceanBuild, createCoastAtlas: createAtlas, enclosedOpticalDepth };
const underlay = !args.includes('--hide-underlay');
const waterOnly = args.includes('--water-only');
const showClipped = args.includes('--show-clipped');
const quayGrid = args.includes('--quay-grid');
const columns = args.includes('--column') ? [27] : Array.from({ length: 55 }, (_, i) => i);
const rows = args.includes('--dense') ? 181 : 31;
const [directory = 'data/tiles-v5', siteName = 'foz-down', quality = 'high', stage = 'settled'] =
  args.filter(arg => !arg.startsWith('--'));
const site = sites[siteName];
const minLevel = { settled: 0, parents: 2, roots: 3 }[stage];
if (quayGrid && (siteName !== 'lisboa-belem-torre-eye' || stage !== 'settled')) {
  throw new Error('The quay replay requires the settled Belém eye pose.');
}
if (!site || minLevel === undefined || !existsSync(join(directory, 'manifest.json'))) {
  throw new Error(`Usage: node client/ocean/tools/scene-probe.mjs [tile directory] [${Object.keys(sites).join('|')}] [quality] [settled|parents|roots] [--hide-underlay] [--column] [--dense] [--water-only]`);
}
const { zone, h, yaw, pitch, hour } = site;
const [eyeE, teleportN] = project(zone, site.lon, site.lat);
const eyeN = teleportN - (site.south ?? 0);
const tide = visualTide(new Date(site.date ?? Date.UTC(2026, 11, 4, 0, (hour + (zone > 1 ? 1 : 0)) * 60)));
const forward = [-Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
const right = [Math.cos(yaw), Math.sin(yaw), 0];
const up = cross(right, forward);
const tangent = Math.tan(67 * Math.PI / 360);
function cameraRay(x, y, tangent) {
  const dx = (2 * x - 1) * tangent * 16 / 9;
  const dy = (1 - 2 * y) * tangent;
  return forward.map((value, i) => value + dx * right[i] + dy * up[i]);
}
const pixels = args.find(arg => arg.startsWith('--pixels='))?.slice(9).split(';')
  .map(pair => pair.split(',').map(Number)) ?? (quayGrid ?
    Array.from({ length: 320 * 116 }, (_, i) => [688 + i % 320, 582 + Math.floor(i / 320)]) : site.pixels);
const pixelRays = pixels?.map(([x, y]) => ({ x, y,
  ray: cameraRay((x + 0.5) / 1280, (y + 0.5) / 720, tangent) }));
const roots = selectTiles(zone, eyeE, eyeN, quality);
const { visible } = planTiles(roots, key => Number(key.split('/')[1]) >= minLevel);
const atlas = createCoastAtlas(atlasTypes);
const oldQuayAtlas = quayGrid && createCoastAtlas(atlasTypes);
const floor = { key: 'ocean.seabed', ...marineFloorGrid() };
const tiles = [];
for (const node of visible.values()) {
  const path = join(directory, node.key + '.bin.gz');
  if (pixelRays && !pixelRays.some(({ ray }) => hitTile(ray,
    { originX: node.x * TILE_SIZE[node.level], originY: node.y * TILE_SIZE[node.level], size: TILE_SIZE[node.level] }, 3500))) continue;
  const tile = existsSync(path) ? decodeTile(gunzipSync(readFileSync(path))) : null;
  if (tile) await oceanBuild.prepare(tile);
  const request = { ...node, quality, baseOnly: stage !== 'settled' };
  const payload = await buildTilePayload(request, tile, { ground, buildings, plugins: { ocean: build } });
  atlas.set(node.key, payload);
  if (quayGrid) oldQuayAtlas.set(node.key, { ...payload, plugins: { ocean: { ...payload.plugins.ocean, quayShore: undefined } } });
  const lake = payload.meshes.some(mesh => mesh.key === LAKE_MESH_KEY && !mesh.seaSurface);
  tiles.push({ tile, payload, bitmap: tile && rasterGroundColors(tile, 128),
    meshes: payload.meshes.filter(mesh => !mesh.seaSurface && mesh.key !== 'fallback.sea').map(mesh => {
      const { ocean } = payload.plugins;
      let positions = (mesh.key === 'gnd.terrain' || mesh.key === 'fallback.terrain') && ocean
        ? lowerSeaFloor(mesh.positions, ocean, payload.size) : mesh.positions;
      if (lake && (mesh.key === 'gnd.terrain' || mesh.key === 'fallback.terrain')) positions = lowerLakeFloor(positions, payload);
      if (mesh.key === 'gnd.water') positions = seatLegacyMarineWater(positions, mesh.attrs?.aWater);
      return { ...mesh, positions };
    }) });
}

atlas.update(zone, eyeE, eyeN);

function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

function hitMesh(mesh, ray, tileX, tileY, limit, ocean) {
  const { indices, positions, normals } = mesh;
  const [rx, ry, rz] = ray;
  let nearest;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ex = positions[b] - positions[a], ey = positions[a + 2] - positions[b + 2], ez = positions[b + 1] - positions[a + 1];
    const sx = positions[c] - positions[a], sy = positions[a + 2] - positions[c + 2], sz = positions[c + 1] - positions[a + 1];
    const px = ry * sz - rz * sy, py = rz * sx - rx * sz, pz = rx * sy - ry * sx;
    const det = ex * px + ey * py + ez * pz;
    if (det < 1e-8 && !(inlandWater(mesh.key) && det < -1e-8)) continue;
    const ax = -positions[a] - tileX, ay = positions[a + 2] - tileY, az = h - positions[a + 1];
    const u = (ax * px + ay * py + az * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ay * ez - az * ey, qy = az * ex - ax * ez, qz = ax * ey - ay * ex;
    const v = (rx * qx + ry * qy + rz * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const t = (sx * qx + sy * qy + sz * qz) / det;
    if (t <= 0.1 || t >= limit) continue;
    const x = t * ray[0] - tileX, y = t * ray[1] - tileY, z = t * ray[2] + h;
    if (mesh.key === LAKE_MESH_KEY) {
      const { array, itemSize } = mesh.attrs.aWater;
      const d = (1 - u - v) * array[indices[i] * itemSize] + u * array[indices[i + 1] * itemSize] +
        v * array[indices[i + 2] * itemSize];
      if (d <= 0) continue;
    }
    if (mesh.key === 'gnd.water') {
      const { array, itemSize } = mesh.attrs.aWater;
      const waterType = array[indices[i] * itemSize + 1], profile = array[indices[i] * itemSize + 2];
      const e = eyeE + t * rx, n = eyeN + t * ry;
      const namedRiver = profile === WATER_PROFILE.DOURO || profile === WATER_PROFILE.TAGUS;
      if (waterType < 2 && (z <= 2.5 || (namedRiver && tidalWaterAt(zone, e, n).weight > 0))) {
        const { size, wet } = atlas.sample(e, n, false);
        if (size && wet) continue;
      }
    }
    if (!showClipped && ocean?.enclosed && z > ENCLOSED_BED_Z &&
        (mesh.key === 'gnd.terrain' || mesh.key === 'fallback.terrain')) {
      const { tidal, shelter, lagoon, slab } = atlas.sample(eyeE + t * rx, eyeN + t * ry, false);
      if (shelter || (tidal && (!lagoon || (slab && z > 0)))) continue;
    }
    limit = t;
    const skirt = mesh.key === 'gnd.terrain' && normals[a + 1] === 0 && normals[b + 1] === 0 && normals[c + 1] === 0;
    nearest = { t, x, y, z, skirt };
  }
  return nearest;
}

function hitTile(ray, { originX, originY, size }, limit) {
  let low = 0, high = limit;
  for (const [speed, start] of [[ray[0], originX - eyeE], [ray[1], originY - eyeN]]) {
    if (Math.abs(speed) < 1e-10) {
      if (start > 0 || start + size < 0) return false;
      continue;
    }
    const a = start / speed, b = (start + size) / speed;
    low = Math.max(low, Math.min(a, b));
    high = Math.min(high, Math.max(a, b));
  }
  return low <= high;
}

function tracePixel(pixel) {
  const { ray } = pixel;
  const t = (tide - h) / ray[2];
  if (t <= 0) return { ...pixel, water: null };
  const east = eyeE + t * ray[0], north = eyeN + t * ray[1];
  const field = atlas.sample(east, north, false);
  const hits = [];
  for (const { payload, meshes } of tiles) {
    if (!hitTile(ray, payload, 3500)) continue;
    for (const mesh of meshes) {
      const hit = hitMesh(mesh, ray, payload.originX - eyeE, payload.originY - eyeN, 3500, payload.plugins?.ocean);
      if (!hit) continue;
      hits.push({ mesh: mesh.key, material: mesh.key === 'gnd.terrain' ? 'gnd.terrain + bitmap' : mesh.key,
        tile: payload.key, t: hit.t, h: hit.z,
        east: payload.originX + hit.x, north: payload.originY + hit.y });
    }
  }
  hits.sort((a, b) => a.t - b.t);
  const optical = atlas.sampleSurface(east, north);
  optical.depth = shadeDepth(opticalDepth(optical.shore, optical.slope, optical.beach),
    optical.enclosure, tidalWaterAt(zone, east, north).weight);
  return { x: pixel.x, y: pixel.y, water: { east, north, h: tide, t, ...field },
    optical, hits: hits.slice(0, 5) };
}
if (quayGrid) {
  oldQuayAtlas.update(zone, eyeE, eyeN);
  const { tile, payload, meshes } = tiles.find(entry => entry.payload.key === '0/0/-185/-211');
  const { index, ox, oy } = coastForTile(tile, { raw: true });
  const range = 16;
  const edges = Array.from(index.edges(coastBox(eyeE, eyeN, 0, range)));
  const tileX = ox - eyeE, tileY = oy - eyeN;
  const nearMeshes = meshes.map(mesh => {
    const { indices, positions } = mesh;
    const near = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const xs = [positions[a] + tileX, positions[b] + tileX, positions[c] + tileX];
      const ys = [tileY - positions[a + 2], tileY - positions[b + 2], tileY - positions[c + 2]];
      if (Math.min(...xs) <= range && Math.max(...xs) >= -range && Math.min(...ys) <= range && Math.max(...ys) >= -range) {
        near.push(indices[i], indices[i + 1], indices[i + 2]);
      }
    }
    return { ...mesh, indices: near };
  }).filter(mesh => mesh.indices.length);
  const counts = { eligible: 0, oldBed: 0, bed: 0, surface: 0, wallOrPaving: 0, drySurface: 0 };
  for (const { ray } of pixelRays) {
    const t = (tide - h) / ray[2];
    if (t <= 0 || Math.hypot(ray[0], ray[1]) * t > range) continue;
    const east = eyeE + t * ray[0], north = eyeN + t * ray[1];
    const distance = Math.min(...edges.map(({ x, y, bx, by }) => {
      const dx = bx - x, dy = by - y;
      const fraction = Math.max(0, Math.min(1, ((east - x) * dx + (north - y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(east - x - fraction * dx, north - y - fraction * dy);
    }));
    if (distance > 6 || distance < 0.3) continue;
    const sea = index.side(east, north) === COAST_SEA;
    const wet = atlas.sample(east, north, false).wet;
    let hit;
    for (const mesh of nearMeshes) {
      const nearest = hitMesh(mesh, ray, tileX, tileY, hit?.t ?? t, payload.plugins.ocean);
      if (nearest) hit = { ...nearest, key: mesh.key };
    }
    if (hit) {
      if (hit.key === 'gnd.terrain' && sea && atlas.sample(eyeE + hit.t * ray[0], eyeN + hit.t * ray[1], false).wet) counts.bed++;
      else counts.wallOrPaving++;
      continue;
    }
    if (!sea) {
      if (wet) counts.drySurface++;
      continue;
    }
    counts.eligible++;
    if (!oldQuayAtlas.sample(east, north, false).wet) counts.oldBed++;
    if (wet) counts.surface++;
    else counts.bed++;
  }
  console.log(JSON.stringify(counts));
  oldQuayAtlas.dispose();
} else if (pixelRays) {
  for (const pixel of pixelRays) console.log(JSON.stringify(tracePixel(pixel)));
} else probeGrid();
atlas.dispose();

function probeGrid() {
  const hits = new Map(), missing = new Map();
  const counts = { wet: 0, dry: 0, wetOccluded: 0, wetUnderlay: 0, wetSky: 0, groundWater: 0, groundWaterInFront: 0 };
  for (let row = 0; row < rows; row++) for (const column of columns) {
    const ray = cameraRay(column / 54, row / (rows - 1), tangent);
    const surfaceDepth = (tide - h) / ray[2];
    if (surfaceDepth <= 0) continue;
    const e = eyeE + surfaceDepth * ray[0], n = eyeN + surfaceDepth * ray[1];
    const { wet } = atlas.sample(e, n, false);
    counts[wet ? 'wet' : 'dry']++;
    let nearest;
    for (const entry of tiles) {
      const { payload, meshes } = entry;
      if (!meshes.length || !hitTile(ray, payload, nearest?.t ?? 125_000)) continue;
      for (const mesh of meshes) {
        if (waterOnly && !inlandWater(mesh.key)) continue;
        const hit = hitMesh(mesh, ray, payload.originX - eyeE, payload.originY - eyeN,
          nearest?.t ?? 125_000, payload.plugins?.ocean);
        if (hit) nearest = { ...hit, entry, mesh };
      }
    }
    // The rendered ring is projective, so an uncovered ray can reach the same
    // bed plane beyond the camera's finite ground-geometry far clip.
    const floorDepth = (MARINE_FLOOR_Z - h) / ray[2];
    if (underlay && wet && (!nearest || floorDepth < nearest.t) && floorDepth > 0) {
      counts.wetUnderlay++;
      const selected = tiles.find(({ payload: { originX, originY, size } }) =>
        originX <= e && e < originX + size && originY <= n && n < originY + size);
      const key = selected?.payload.key ?? 'outside LOD window';
      missing.set(key, 1 + (missing.get(key) ?? 0));
      continue;
    }
    if (!nearest) {
      if (wet) counts.wetSky++;
      continue;
    }
    const { t, x, y, z, mesh, entry: { tile, payload, bitmap }, skirt } = nearest;
    const occluded = wet && t < surfaceDepth;
    if (occluded) counts.wetOccluded++;
    if (inlandWater(mesh.key)) {
      counts.groundWater++;
      if (occluded) counts.groundWaterInFront++;
    }
    const cell = value => Math.max(0, Math.min(127, Math.floor(value * 128 / payload.size)));
    const i = cell(x), j = cell(y);
    const lc = classes[tile?.landcover?.cls[j * 128 + i]] ?? 'fallback';
    const rgb = bitmap ? Array.from(bitmap.subarray(((127 - j) * 128 + i) * 4, ((127 - j) * 128 + i) * 4 + 3)) : [];
    if (!wet && !inlandWater(mesh.key)) continue;
    const material = mesh.key === 'gnd.terrain' ? 'gnd.terrain + bitmap' : mesh.key;
    const relation = wet ? (occluded ? 'above water' : 'under water') : 'inland water';
    const key = [payload.key, mesh.key, skirt ? 'skirt' : 'surface', lc, relation].join(' ');
    const previous = hits.get(key);
    if (previous) previous.rays++;
    else hits.set(key, { rays: 1, column, material, rgb: rgb.join(','), h: Number(z.toFixed(2)),
      range: Math.round(Math.hypot(x + payload.originX - eyeE, y + payload.originY - eyeN)) });
  }
  const levelCounts = TILE_SIZE.map((_, level) => {
    const entries = tiles.filter(({ payload }) => payload.level === level);
    return { level, tiles: entries.length, hiddenSea: entries.filter(({ tile }) => !tile).length };
  });
  console.log({ directory, siteName, quality, stage, tide, underlay, counts, levelCounts });
  console.table(Object.fromEntries(hits));
  console.log({ mesh: floor.key, material: 'ShaderMaterial', triangles: floor.indices.length / 3,
    underlayRaysBySelectedTile: Object.fromEntries(missing) });
}
