import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, unproject } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { boundsOf, pointsOf, readFeatures } from './survey.mjs';
import { WAVE4_CATALOGUE } from './wave4-catalogue.mjs';

const DEG = Math.PI / 180;
const cm = value => Math.round(value * 100) / 100;
const angle = value => (value + 540) % 360 - 180;
const middle = ([x0, z0, x1, z1]) => [(x0 + x1) / 2, (z0 + z1) / 2];

function frame(rotation, [e0, n0] = [0, 0]) {
  const c = Math.cos(rotation * DEG), s = Math.sin(rotation * DEG);
  return {
    local: ([e, n]) => [(e - e0) * c - (n - n0) * s, -(e - e0) * s - (n - n0) * c],
    grid: ([x, z]) => [e0 + x * c - z * s, n0 - x * s - z * c],
  };
}

function fit(feature, facing) {
  const points = pointsOf(feature);
  const preferred = angle((facing ?? 180) - 180);
  if (feature.t === 'p') return { rotation: preferred, center: points[0], w: 0, d: 0 };
  let best;
  const path = feature.rings?.[0] ?? points;
  for (let i = 0; i < path.length; i++) {
    const [e0, n0] = path[i], [e1, n1] = path[(i + 1) % path.length];
    if (Math.hypot(e1 - e0, n1 - n0) < 0.1) continue;
    const bearing = Math.atan2(n0 - n1, e1 - e0) / DEG;
    const rotation = cm(angle(bearing + 90 * Math.round(angle(preferred - bearing) / 90)));
    const axes = frame(rotation);
    const bounds = boundsOf(points.map(axes.local));
    const w = bounds[2] - bounds[0], d = bounds[3] - bounds[1];
    const area = w * d;
    if (!best || area < best.area) best = { rotation, area, w, d, center: axes.grid(middle(bounds)) };
  }
  return best ?? { rotation: preferred, center: middle(boundsOf(points)), w: 0, d: 0 };
}

const store = openTerrainStore('data/terrain');
const ground = ([e, n]) => store.sample(0, e, n, 'open');
const bakedTiles = new Map();

function bakedTile(tx, ty) {
  const key = `${tx}/${ty}`;
  if (!bakedTiles.has(key)) {
    const tile = decodeTile(gunzipSync(readFileSync(`data/tiles-v2/0/0/${key}.bin.gz`)));
    bakedTiles.set(key, tile);
  }
  return bakedTiles.get(key);
}

function bakedGround([e, n]) {
  const tile = bakedTile(...tileOf(0, e, n));
  const { n: count, heights } = tile.terrain;
  const u = (e - tile.originX) / tile.size * (count - 1);
  const v = (n - tile.originY) / tile.size * (count - 1);
  const i = Math.min(count - 2, Math.floor(u)), j = Math.min(count - 2, Math.floor(v));
  const x = u - i, z = v - j;
  const sw = heights[i + j * count], se = heights[i + 1 + j * count];
  const nw = heights[i + (j + 1) * count], ne = heights[i + 1 + (j + 1) * count];
  return ((1 - x) * sw + x * se) * (1 - z) + ((1 - x) * nw + x * ne) * z;
}

function plazaSurface(box, groundM) {
  const axes = frame(box.rotation, box.center);
  const step = 2;
  const nx = Math.ceil(box.w / step) + 1, nz = Math.ceil(box.d / step) + 1;
  const x0 = -(nx - 1) * step / 2, z0 = -(nz - 1) * step / 2;
  const heights = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    heights.push(cm(bakedGround(axes.grid([x0 + i * step, z0 + j * step])) - groundM));
  }
  return { x0, z0, step, nx, nz, heights };
}

function bridgeDeck(feature, local, groundM) {
  const [start, end] = [feature.pts[0], feature.pts.at(-1)];
  const ex = end[0] - start[0], ey = end[1] - start[1];
  const length = Math.hypot(ex, ey);
  const [minX, minY, maxX, maxY] = boundsOf(feature.pts);
  const [tx0, ty0] = tileOf(0, minX, minY), [tx1, ty1] = tileOf(0, maxX, maxY);
  const samples = new Map();
  for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
    const tile = bakedTile(tx, ty);
    for (const road of tile.roads) {
      if (road.id !== feature.id) continue;
      for (let i = 0; i < road.z.length; i++) {
        const e = tile.originX + road.pts[i * 2], n = tile.originY + road.pts[i * 2 + 1];
        const station = cm(((e - start[0]) * ex + (n - start[1]) * ey) / length);
        const [x, z] = local([e, n]).map(cm);
        samples.set(station, [x, cm(road.z[i] - groundM), z]);
      }
    }
  }
  if (samples.size < 2) throw new Error(`Missing baked bridge ${feature.id}`);
  return [...samples].sort(([a], [b]) => a - b).map(([, vertex]) => vertex);
}

const surveys = [];
const geometry = [];

for (const [id, name, [lat, lon], heightM, kind, palette, components, aliases = [], heightRef = 'ground'] of WAVE4_CATALOGUE) {
  const [e, n] = project(0, lon, lat);
  const keys = new Set(components.map(([type, osmId]) => `${type}:${osmId}`));
  const features = new Map();
  for await (const feature of readFeatures([e - 980, n - 980, e + 980, n + 980], 'data/features-v2')) {
    const key = `${feature.t}:${feature.id}`;
    if (keys.has(key)) features.set(key, feature);
  }
  const fits = components.map(([type, osmId, , , facing]) => {
    const feature = features.get(`${type}:${osmId}`);
    if (!feature) throw new Error(`${id} is missing ${type}:${osmId}`);
    return { feature, box: fit(feature, facing) };
  });
  const { center, rotation: rotationDeg } = fits[0].box;
  const [anchorLon, anchorLat] = unproject(0, ...center);
  const isPlaza = components[0][2] === 'tomar-square' || components[0][2] === 'fruit-market';
  const siteGround = isPlaza || id === 'pontes-do-forum-aveiro' ? bakedGround : ground;
  const groundM = heightRef === 'sea' ? 0 : siteGround(center);
  const { local } = frame(rotationDeg, center);
  const toLocal = point => local(point).map(cm);
  const toPath = point => {
    const [x, z] = toLocal(point);
    return [x, cm(ground(point) - groundM), z];
  };
  const parts = components.map(([, osmId, role, h, , options], i) => {
    const { feature, box } = fits[i];
    const [x, z] = toLocal(box.center);
    const [w, d] = options?.size ?? [box.w, box.d];
    const y = (options?.base ?? siteGround(box.center)) - groundM;
    const part = { id: osmId, role, x, z, y: cm(y), w: cm(w), d: cm(d), yaw: cm(angle(box.rotation - rotationDeg)), h };
    if (role === 'reference') return part;
    if (feature.rings) part.rings = feature.rings.map(ring => ring.map(toLocal));
    if (feature.pts) part.path = feature.pts.map(toPath);
    if (role === 'tomar-square' || role === 'fruit-market') part.surface = plazaSurface(box, groundM);
    if (role === 'forum-bridge' || role === 'ribbon-bridge') part.deckPath = bridgeDeck(feature, local, groundM);
    if (role === 'ravelin' || role === 'novo-curtain') {
      const ring = feature.rings[0];
      part.path = [...ring, ring[0]].map(toPath);
    }
    return part;
  });
  const positions = [...features.values()].flatMap(pointsOf).map(local);
  const [x0, z0, x1, z1] = boundsOf(positions);
  const radius = Math.ceil(positions.reduce((max, [x, z]) => Math.max(max, Math.hypot(x, z)), 0) + 10);
  const sourceIds = components.map(([type, osmId]) => [type, osmId]);
  const osmIds = sourceIds.filter(([type]) => type === 'b').map(([, osmId]) => osmId);
  surveys.push({ id, name, lat: Number(anchorLat.toFixed(8)), lon: Number(anchorLon.toFixed(8)), radius,
    rotationDeg, kind, palette, heightM, heightRef, osmIds, sourceIds, aliases,
    widthM: cm(x1 - x0), depthM: cm(z1 - z0), groundM: cm(groundM) });
  geometry.push([id, parts]);
}

const header = '// Generated by generate-wave4-survey.mjs from the OSM v2 extract and Copernicus terrain.\n';
await writeFile(new URL('wave4-index.js', import.meta.url),
  header + 'export const WAVE4_SURVEY = [\n' + surveys.map(row => '  ' + JSON.stringify(row) + ',').join('\n') + '\n];\n');
await writeFile(new URL('wave4-footprints.js', import.meta.url),
  header + 'export const WAVE4_FOOTPRINTS = {\n' + geometry.map(([id, parts]) =>
    `  ${JSON.stringify(id)}: [\n${parts.map(part => '    ' + JSON.stringify(part) + ',').join('\n')}\n  ],`
  ).join('\n') + '\n};\n');
console.log(`Surveyed ${surveys.length} sites and ${geometry.flatMap(([, parts]) => parts).length} components.`);
