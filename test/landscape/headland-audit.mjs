import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildAreas } from '../../client/ground/areas.js';
import { coastBox, coastForTile } from '../../client/ground/coast-source.js';
import { buildTerrain, terrainSampler } from '../../client/ground/terrain.js';
import { build as buildOcean, lowerSeaFloor, prepare as prepareOcean } from '../../client/ocean/build.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { coastalFeatures, coastalShards } from '../../client/landscape/coastal-survey.js';
import { headlandSurface, submergeHeadlandSand } from '../../client/landscape/headlands.js';
import { buildBeachPatch, marinhaSurface } from '../../client/landscape/marinha.js';
import { intersectsSagresRock, sagresOverlayIndices } from '../../client/landscape/sagres-shore.js';
import { LC, ZONE } from '../../shared/enums.js';
import { project, tileOf, unproject, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { measurePairedRound, percentile, withArchivedRevision } from '../shared/paired-timing.mjs';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/tour-national.json', import.meta.url)));
// Recorded final positions after the game's coastal teleport snap.
const recordedCameras = { sagres: [37.00742, -8.94756], espichel: [38.41398, -9.22203] };

export async function loadHeadland(site, radius = 2, edition = 10) {
  const pose = typeof site === 'string' ? cameras.find(camera => camera.name === site) : site;
  const zone = zoneForLonLat(pose.lon, pose.lat);
  const [lat, lon] = recordedCameras[site] ?? [pose.lat, pose.lon];
  const [e, n] = project(zone, lon, lat);
  const [tx, ty] = tileOf(0, e, n);
  const tiles = new Map();
  for (let x = tx - radius; x <= tx + radius; x++) for (let y = ty - radius; y <= ty + radius; y++) {
    let tile;
    try {
      tile = decodeTile(gunzipSync(readFileSync(new URL(
        `../../data/tiles-v${edition}/${zone}/0/${x}/${y}.bin.gz`, import.meta.url))));
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    await prepareOcean(tile);
    const [ground, ...extras] = buildTerrain(tile).meshes;
    const positions = lowerSeaFloor(ground.positions, buildOcean(tile).data, tile.size);
    const mesh = { ...ground, positions };
    const coast = coastForTile(tile, { raw: true });
    const shards = coastalShards(tile);
    tiles.set(`${x}/${y}`, { tile, mesh, coast, shards, extras: extras.concat(buildAreas(tile)), sample: terrainSampler(tile) });
  }
  return { pose, e, n, tiles };
}

function dot([ax, ay, az], [bx, by, bz]) {
  return ax * bx + ay * by + az * bz;
}

function cross([ax, ay, az], [bx, by, bz]) {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

function subtract([ax, ay, az], [bx, by, bz]) {
  return [ax - bx, ay - by, az - bz];
}

export function cameraRay({ yaw, pitch }, x, y) {
  const fov = Math.tan(67 * Math.PI / 360);
  const right = (x - 640) / 360 * fov;
  const up = (360 - y) / 360 * fov;
  const ahead = Math.cos(pitch) - up * Math.sin(pitch);
  return [-Math.sin(yaw) * ahead + right * Math.cos(yaw),
    Math.sin(pitch) + up * Math.cos(pitch),
    -Math.cos(yaw) * ahead - right * Math.sin(yaw)];
}

export function renderMeshes({ tile, mesh, shards, extras }, candidate = true) {
  const surface = candidate ? headlandSurface(tile, shards) : undefined;
  const sagres = candidate && intersectsSagresRock(tile);
  const patch = buildCliffPatch(mesh, tile, 'high', undefined, shards, surface ?? null);
  const faces = (patch?.faces ?? []).map(face => ({ ...face, key: `cliff.${face.rock}` }));
  const others = extras.map(extra => {
    const sand = extra.key === 'gnd.sand';
    const indices = sagres && (sand || extra.key === 'gnd.platform') ?
      sagresOverlayIndices(extra.positions, extra.indices, tile) ?? extra.indices : extra.indices;
    if (!sand || !surface && !patch?.faces.length) return indices === extra.indices ? extra : { ...extra, indices };
    const { beachAt } = coastalFeatures(tile, shards);
    const marinha = marinhaSurface(tile);
    const positions = buildBeachPatch(extra, tile, { beachAt: (e, n, pad) => marinha?.beachAt(e, n, pad) || beachAt(e, n, pad) }) ??
      extra.positions;
    return { ...extra, indices, positions: (!sagres && submergeHeadlandSand(positions, tile, surface)) || positions };
  });
  return [{ ...(patch?.ground ?? mesh), key: mesh.key }, ...others, ...faces];
}

export function hitHeadland(input, pixels, candidate = true, waterHeight = 0, buildMeshes = renderMeshes) {
  const { e, n, pose, tiles } = input;
  const rays = pixels.map(([x, y]) => {
    const direction = cameraRay(pose, x, y);
    return { x, y, direction, depth: (waterHeight - pose.h) / direction[1], key: 'sea' };
  });
  for (const entry of tiles.values()) {
    const { tile, coast } = entry;
    for (const { positions, indices, key } of buildMeshes(entry, candidate)) {
      const vertex = i => [tile.originX - e + positions[3 * i], positions[3 * i + 1] - pose.h,
        n - tile.originY + positions[3 * i + 2]];
      for (let i = 0; i < (indices?.length ?? positions.length / 3); i += 3) {
        const a = vertex(indices?.[i] ?? i), b = vertex(indices?.[i + 1] ?? i + 1), c = vertex(indices?.[i + 2] ?? i + 2);
        const u = subtract(b, a), v = subtract(c, a), neg = a.map(value => -value);
        const q = cross(neg, u);
        for (const ray of rays) {
          const p = cross(ray.direction, v), det = dot(u, p);
          if (key.startsWith('cliff.') ? Math.abs(det) <= 1e-8 : det <= 1e-8) continue;
          const s = dot(neg, p) / det, t = dot(ray.direction, q) / det;
          if (s < 0 || t < 0 || s + t > 1) continue;
          const depth = dot(v, q) / det;
          if (depth <= 0 || depth >= ray.depth) continue;
          const normal = cross(u, v);
          Object.assign(ray, { depth, key, tile, coast, grade: Math.hypot(normal[0], normal[2]) / normal[1] });
        }
      }
    }
  }
  return rays.map(({ x, y, depth, key, direction, tile, coast, grade }) => {
    const east = e + direction[0] * depth, north = n - direction[2] * depth, h = pose.h + direction[1] * depth;
    const [lon, lat] = unproject(tile?.zone ?? ZONE.MAINLAND, east, north);
    const cls = tile?.landcover.cls[Math.floor((north - tile.originY) / 4) * 128 + Math.floor((east - tile.originX) / 4)];
    const edges = coast?.index.edges(coastBox(east, north, 0, 300));
    const shore = Math.min(...[...(edges ?? [])].map(edge => {
      const dx = edge.bx - edge.x, dy = edge.by - edge.y;
      const t = Math.max(0, Math.min(1, ((east - edge.x) * dx + (north - edge.y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(east - edge.x - t * dx, north - edge.y - t * dy);
    }));
    return { x, y, key, east, north, lon, lat, h, grade, cover: Object.keys(LC).find(name => LC[name] === cls),
      shore, side: coast?.index.side(east, north) };
  });
}

export function shoreNormals(input, lon, south, north) {
  const [e, minY] = project(ZONE.MAINLAND, lon, south);
  const [, maxY] = project(ZONE.MAINLAND, lon, north);
  const { coast } = [...input.tiles.values()].find(entry => entry.coast?.precise &&
    e >= entry.tile.originX - 160 && e <= entry.tile.originX + entry.tile.size + 160 &&
    minY >= entry.tile.originY - 160 && maxY <= entry.tile.originY + entry.tile.size + 160);
  const edges = [...coast.index.edges({ minX: e - 170, maxX: e + 170, minY, maxY })];
  return Array.from({ length: 20 }, (_, i) => {
    const y = minY + (maxY - minY) * (i + 0.5) / 20;
    let shore, best = Infinity;
    for (const edge of edges) {
      if (edge.by >= edge.y || y > edge.y || y < edge.by) continue;
      const dx = edge.bx - edge.x, dy = edge.by - edge.y;
      const x = edge.x + dx * (y - edge.y) / dy;
      if (Math.abs(x - e) >= best) continue;
      best = Math.abs(x - e);
      const length = Math.hypot(dx, dy);
      shore = { x, y, nx: -dy / length, ny: dx / length };
    }
    return shore;
  }).filter(Boolean);
}

export function sampleNormal(input, meshes, { x, y, nx, ny }, distance, waterHeight = 0) {
  const e = x + nx * distance, n = y + ny * distance;
  const tileKey = tileOf(0, e, n).join('/');
  const entry = input.tiles.get(tileKey);
  const result = { key: 'sea', height: waterHeight };
  if (!entry) return result;
  const px = e - entry.tile.originX, pz = entry.tile.originY - n;
  for (const { positions: p, indices, key } of meshes.get(tileKey)) {
    for (let i = 0; i < (indices?.length ?? p.length / 3); i += 3) {
      const a = 3 * (indices?.[i] ?? i), b = 3 * (indices?.[i + 1] ?? i + 1), c = 3 * (indices?.[i + 2] ?? i + 2);
      if (px < Math.min(p[a], p[b], p[c]) || px > Math.max(p[a], p[b], p[c]) ||
          pz < Math.min(p[a + 2], p[b + 2], p[c + 2]) || pz > Math.max(p[a + 2], p[b + 2], p[c + 2])) continue;
      const ux = p[b] - p[a], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vz = p[c + 2] - p[a + 2];
      const det = ux * vz - uz * vx;
      if (Math.abs(det) < 1e-10) continue;
      const dx = px - p[a], dz = pz - p[a + 2];
      const s = (dx * vz - dz * vx) / det, t = (ux * dz - uz * dx) / det;
      if (s < 0 || t < 0 || s + t > 1) continue;
      const height = p[a + 1] + s * (p[b + 1] - p[a + 1]) + t * (p[c + 1] - p[a + 1]);
      if (height > result.height) Object.assign(result, { key, height });
    }
  }
  return result;
}

export function cutFootAt(input, meshes, { x, y }, radius = 4) {
  let lowest = Infinity;
  for (const [key, { tile }] of input.tiles) {
    const px = x - tile.originX, pz = tile.originY - y;
    if (px < -radius || px > tile.size + radius || pz > radius || pz < -tile.size - radius) continue;
    for (const { positions, cutTriangles } of meshes.get(key)) {
      for (let i = 0; i < 9 * (cutTriangles ?? 0); i += 3) {
        if ((px - positions[i]) ** 2 + (pz - positions[i + 2]) ** 2 <= radius ** 2) {
          lowest = Math.min(lowest, positions[i + 1]);
        }
      }
    }
  }
  return lowest;
}

const pixels = {
  sagres: [[700, 455], [710, 520], [770, 552], [810, 595], [900, 645], [725, 575], [620, 422]],
  'cabo-da-roca': [[715, 420], [710, 455], [768, 470], [840, 460], [935, 440], [600, 430]],
  espichel: [[650, 575], [700, 610], [720, 665], [645, 655], [600, 555]],
};

async function benchmark(revision) {
  await withArchivedRevision(revision, 'pt-headland-', async root => {
    const { buildCliffPatch: baseline } = await import(new URL('client/landscape/cliffs.js', root));
    for (const [site, key] of Object.entries({ sagres: '-142/-577', 'cabo-da-roca': '-232/-191', espichel: '-186/-271' })) {
      const { tiles } = await loadHeadland(site, 1);
      const entry = tiles.get(key);
      if (!entry) continue;
      const variants = [baseline, buildCliffPatch].map(build => ({
        freshTile: () => entry,
        run: ({ mesh, tile, shards }) => build(mesh, tile, 'high', undefined, shards),
      }));
      for (let i = 0; i < 10; i++) for (const variant of variants) variant.run(entry);
      const timing = variants.map(() => ({ cpu: [], wall: [] }));
      await measurePairedRound(variants, timing, { batchSize: 8, pairCount: 6 });
      const patchStats = variants.map(({ run }) => {
        const patch = run(entry);
        const meshes = patch ? [patch.ground, ...patch.faces] : [entry.mesh];
        const triangles = meshes.reduce((sum, mesh) => sum + (mesh.indices?.length / 3 || mesh.positions.length / 9), 0);
        const bytes = meshes.reduce((sum, { positions, indices, normals, uv, colors }) => sum +
          [positions, indices, normals, uv, colors].reduce((size, array) => size + (array?.byteLength ?? 0), 0), 0);
        return { triangles, bytes };
      });
      const stats = timing.map(({ cpu, wall }, i) => ({
        ...patchStats[i], cpu50: percentile(cpu, 0.5), cpu95: percentile(cpu, 0.95),
        wall50: percentile(wall, 0.5), wall95: percentile(wall, 0.95),
      }));
      console.log(JSON.stringify({ site, key, revision, before: stats[0], after: stats[1],
        cpuRatio: stats[1].cpu50 / stats[0].cpu50, wallRatio: stats[1].wall50 / stats[0].wall50 }));
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [revision] = process.argv.slice(2);
  if (revision) await benchmark(revision);
  else for (const [site, points] of Object.entries(pixels)) {
      console.log(site);
      const input = await loadHeadland(site);
      const before = hitHeadland(input, points, false);
      const after = hitHeadland(input, points);
      console.table(after.map(({ x, y, key, h, grade, side, shore }, i) => ({
        x, y, before: before[i].key, after: key, h: +h.toFixed(2), grade: grade?.toFixed(2), side, shore: +shore.toFixed(2),
      })));
    }
}
