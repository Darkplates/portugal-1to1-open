import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { AREA, ROAD } from '../../../shared/enums.js';
import { project } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { buildTerrain } from '../../ground/terrain.js';
import { buildWater } from '../../ground/water.js';
import { adjustLakeTerrain } from '../build.js';
import { SMALL_RIVER_KEY } from '../small-rivers.js';
import { waterProfileForFeature } from '../water-optics.js';

const view = [
  // HUD coordinates from the reference frames. Camera heights are ASL.
  { name: 'vf-air-close', lat: 39.21639, lon: -7.78472, h: 188, yaw: 2.8, pitch: -0.45,
    probes: [[550, 525], [511, 479], [562, 467], [462, 369], [494, 329], [498, 352], [458, 275]] },
  { name: 'vila-formosa-air', lat: 39.21580, lon: -7.78566, h: 204.08, yaw: -0.4794, pitch: -0.4817,
    probes: [[701, 430], [640, 330], [616, 353], [510, 287], [461, 274], [360, 201]] },
];

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => a.map((value, i) => value - b[i]);
const ROOT = process.argv[2] ?? 'data/tiles-v10';

function ray(pose, px, py) {
  const [e, n] = project(0, pose.lon, pose.lat);
  const { yaw, pitch } = pose;
  const back = [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)], up = cross(back, right);
  const scale = 2 * Math.tan(67 * Math.PI / 360) / 720;
  return { origin: [e, pose.h, -n], direction: back.map((value, i) =>
    -value + scale * ((px + 0.5 - 640) * right[i] + (360 - py - 0.5) * up[i])) };
}

function closest(ray, tile, mesh) {
  const origin = sub(ray.origin, [tile.originX, 0, -tile.originY]);
  const { direction } = ray;
  const { indices, positions, attrs } = mesh;
  const water = attrs?.aWater?.array;
  let best = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3, ib = indices[i + 1] * 3, ic = indices[i + 2] * 3;
    const a = positions.subarray(ia, ia + 3);
    const ab = sub(positions.subarray(ib, ib + 3), a), ac = sub(positions.subarray(ic, ic + 3), a);
    const p = cross(direction, ac), det = dot(ab, p);
    if (Math.abs(det) < 1e-8) continue;
    const offset = sub(origin, a), u = dot(offset, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(offset, ab), v = dot(direction, q) / det;
    if (v < 0 || u + v > 1) continue;
    const t = dot(ac, q) / det;
    if (t <= 0 || t >= best) continue;
    if (mesh.key === SMALL_RIVER_KEY && (1 - u - v) * water[ia] + u * water[ib] + v * water[ic] <= 0) continue;
    best = t;
  }
  return best;
}

function load(x, y) {
  const tile = decodeTile(gunzipSync(readFileSync(`${ROOT}/0/0/${x}/${y}.bin.gz`)));
  const terrain = buildTerrain(tile).meshes;
  const water = buildWater({ ...tile, landcover: undefined });
  const candidate = [...terrain.map(mesh => ({ ...mesh })), ...water];
  adjustLakeTerrain(tile, candidate);
  const legacy = terrain.map(mesh => ({ mesh }));
  for (const [features, type] of [[tile.areas.filter(area => area.cls === AREA.WATER), 'polygon'],
    [tile.roads.filter(line => line.cls === ROAD.STREAM), 'ribbon']]) {
    for (const feature of features) {
      const areas = type === 'polygon' ? [feature] : [], roads = type === 'ribbon' ? [feature] : [];
      for (const mesh of buildWater({ ...tile, landcover: undefined, areas, roads })) {
        legacy.push({ mesh, id: feature.id, type, profile: waterProfileForFeature(feature) });
      }
    }
  }
  return { tile, legacy, candidate: candidate.map(mesh => ({ mesh })) };
}

const tiles = [[58, -98], [58, -99], [58, -100], [59, -100],
  [58, -101], [59, -101], [57, -98]].map(([x, y]) => load(x, y));
for (const pose of view) for (const [px, py] of pose.probes) {
  const sight = ray(pose, px, py);
  function trace(version) {
    return tiles.flatMap(item => item[version].map(({ mesh, ...source }) => {
      const d = closest(sight, item.tile, mesh);
      return { key: mesh.key, tile: [item.tile.x, item.tile.y], ...source, d,
        h: Math.round(1000 * (sight.origin[1] + d * sight.direction[1])) / 1000 };
    })).filter(hit => Number.isFinite(hit.d)).sort((a, b) => a.d - b.d).slice(0, 3)
      .map(({ d, ...hit }) => hit);
  }
  console.log(JSON.stringify({ pose: pose.name, pixel: [px, py], legacy: trace('legacy'), candidate: trace('candidate') }));
}
