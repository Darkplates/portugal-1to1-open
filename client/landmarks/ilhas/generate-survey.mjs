import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { unproject } from '../../../shared/geo.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { centerOf, features, pointsOf } from './survey.mjs';
import { piquinhoRockPaths, sites } from './sites.mjs';

const terrain = openTerrainStore(fileURLToPath(new URL('../../../data/terrain/', import.meta.url)));
const wanted = new Map();
for (const [, , zone, , , , refs] of sites) {
  const keys = wanted.get(zone) ?? new Set();
  for (const [type, id] of refs) keys.add(type + ':' + id);
  wanted.set(zone, keys);
}
const records = new Map();
for (const [zone, keys] of wanted) {
  for await (const feature of features(zone)) {
    const key = feature.t + ':' + feature.id;
    if (keys.has(key)) records.set(zone + ':' + key, feature);
  }
}

const rad = Math.PI / 180;
const wrap = degrees => ((degrees + 180) % 360 + 360) % 360 - 180;
const cm = value => Math.round(value * 100) / 100;
const rounded = (value, places) => Number(value.toFixed(places));
const absoluteModels = new Set(['cable-car', 'skywalk', 'lava-pools', 'marina']);
const skipReplacement = new Set(['nearby-mill']);

function frame([east, north], rotation) {
  const cos = Math.cos(rotation * rad), sin = Math.sin(rotation * rad);
  return ([e, n]) => [(e - east) * cos - (n - north) * sin, -(e - east) * sin - (n - north) * cos];
}

function bounds(points) {
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
}

function align(record, desiredFront) {
  const rotation = wrap(desiredFront - 180);
  const ring = record.rings?.[0];
  if (!ring || desiredFront === null) return desiredFront === null ? 0 : rotation;
  const anchor = ring[0];
  let bestScore = Infinity, best = rotation;
  for (let i = 0; i < ring.length; i++) {
    const [e, n] = ring[i], [u, v] = ring[(i + 1) % ring.length];
    if (Math.hypot(u - e, v - n) < 0.3) continue;
    const angle = Math.atan2(v - n, e - u) / rad;
    const candidate = wrap(angle + Math.round((rotation - angle) / 90) * 90);
    const [left, near, right, far] = bounds(ring.map(frame(anchor, candidate)));
    const delta = Math.abs(wrap(candidate - rotation));
    const score = (right - left) * (far - near) * (1 + delta / 1500);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return rounded(best, 5);
}

function terrainPatch(zone, x, y, base, half, step, bearing = 0) {
  const n = Math.round(2 * half / step) + 1;
  const heights = [];
  const c = Math.cos(bearing * rad), s = Math.sin(bearing * rad);
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      const lx = col * step - half, lz = row * step - half;
      const e = x + lx * c - lz * s, north = y - lx * s - lz * c;
      const wet = terrain.sampleWater(zone, e, north) === 1;
      heights.push(wet || Math.hypot(lx, lz) > half ? null : cm(terrain.sample(zone, e, north) - base));
    }
  }
  return { half, step, n, heights };
}

const layouts = {};
const registry = [];
for (const [id, name, zone, front, target, model, refs] of sites) {
  const source = refs.map(([type, osmId, role, aspect]) => {
    const record = records.get(zone + ':' + type + ':' + osmId);
    if (!record) throw new Error(`${id}: missing ${zone}/${type}/${osmId}`);
    return { record, role, aspect };
  });
  const [e, n] = centerOf(source[0].record);
  const [lon, lat] = unproject(zone, e, n);
  const bearing = align(source[0].record, front);
  const position = frame([e, n], bearing);
  const heightRef = absoluteModels.has(model) ? 'sea' : 'ground';
  const groundM = cm(terrain.sample(zone, e, n, model === 'summit' || model === 'volcano' ? 'dsm' : 'open'));
  const base = heightRef === 'sea' ? 0 : groundM;
  const parts = source.map(({ record, role, aspect }) => {
    const center = centerOf(record);
    const partBearing = aspect === undefined ? bearing : align(record, aspect);
    const [x0, z0, x1, z1] = bounds(pointsOf(record).map(frame(center, partBearing)));
    const [x, z] = position(center).map(cm);
    const measureHeight = Number.parseFloat(record.tags.height);
    const part = {
      role, x, z, y: cm(terrain.sample(zone, ...center, 'open') - base),
      box: [x0, z0, x1, z1].map(cm), yaw: rounded(-wrap(partBearing - bearing) * rad, 6),
    };
    if (Number.isFinite(measureHeight)) part.height = measureHeight;
    const local = pair => position(pair).map(cm);
    if (record.rings) part.rings = record.rings.map(ring => ring.map(local));
    if (record.pts) part.path = record.pts.map(pair => [...local(pair), cm(terrain.sample(zone, ...pair, 'open') - base)]);
    return part;
  });
  const osmIds = source.filter(({ record, role }) => record.t === 'b' && !skipReplacement.has(role)).map(({ record }) => record.id);
  const aliases = [...new Set(source.map(({ record }) => record.tags.name).filter(s => s && s !== name))];
  const radius = Math.max(12, ...source.flatMap(({ record, role }) => (
    ['vineyard', 'track', 'quay', 'approach'].includes(role) ? [] : pointsOf(record).map(p => Math.hypot(...position(p)))
  )));
  const layout = { model, parts };
  let heightM = target;
  if (model === 'summit' || model === 'volcano') {
    const summit = model === 'summit';
    const patch = terrainPatch(zone, e, n, base, summit ? 112 : 464, summit ? 8 : 16);
    const heights = patch.heights.filter(h => h !== null);
    if (!heights.length) throw new Error(id + ': missing DEM relief');
    const top = summit ? Number(source[0].record.tags.ele) - base + 1.15 : Math.max(...heights);
    heightM = cm(top - Math.min(...heights));
    layout.patch = { ...patch, top: cm(top) };
    if (summit) layout.rockPaths = piquinhoRockPaths;
  }
  if (model === 'vineyards') {
    layout.patch = terrainPatch(zone, e, n, base, 128, 8);
  }
  if (model === 'sardinha') {
    const [lookE, lookN] = centerOf(source[1].record);
    layout.patch = {
      ...terrainPatch(zone, lookE, lookN, base, 224, 16, bearing),
      offset: position([lookE, lookN]).map(cm),
    };
  }
  if (model === 'skywalk') {
    const plot = source[0].record.rings[0];
    const edge = [...plot].sort((a, b) => position(a)[1] - position(b)[1])[0];
    layout.deckM = cm(terrain.sample(zone, ...edge) + 0.28);
  }
  if (model === 'cable-car') {
    // Both station anchors are in the feature extract. The separate cable survey
    // preserves the aerialway nodes that W01's standard tag whitelist omits.
    const { default: cable } = await import('./cable-survey.js');
    layout.cable = cable.axis.map(({ x, n: north, height, kind }) => [
      ...position([x, north]).map(cm), cm(terrain.sample(zone, x, north, 'open')), height ?? 0, kind === 'pylon',
    ]);
  }
  const [minX, minZ, maxX, maxZ] = parts[0].box;
  const notes = 'See RESEARCH.md for construction, materials, dimensions and survey evidence for this site.';
  registry.push({ id, name, lat: rounded(lat, 9), lon: rounded(lon, 9), zone,
    radius: Math.ceil(Math.max(radius,
      layout.patch ? layout.patch.half + Math.hypot(...(layout.patch.offset ?? [0, 0])) : 0) + 2),
    rotationDeg: bearing, heightRef, heightM, mode: osmIds.length ? 'replace' : 'structure',
    match: { names: [name, ...aliases] }, osmIds, groundM,
    widthM: cm(maxX - minX), depthM: cm(maxZ - minZ),
    sourceRefs: refs.map(([type, osmId]) => [type, osmId]), notes,
    ...(model === 'summit' && { peakM: Number(source[0].record.tags.ele) }),
  });
  layouts[id] = layout;
}

const declaration = '// Generated by generate-survey.mjs from the OSM extract and Copernicus terrain.\n';
await writeFile(new URL('./survey-registry.js', import.meta.url), declaration +
  'export const entries = [\n' + registry.map(record => '  ' + JSON.stringify(record)).join(',\n') + ',\n];\n');
await writeFile(new URL('./survey-layouts.js', import.meta.url), declaration +
  'export const layouts = {\n' + Object.entries(layouts).map(([id, value]) => (
    '  ' + JSON.stringify(id) + ': ' + JSON.stringify(value)
  )).join(',\n') + ',\n};\n');
