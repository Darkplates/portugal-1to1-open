import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as ground from '../../client/ground/build.js';
import * as buildings from '../../client/buildings/build.js';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/norte/index.js';
import { damsForTile, damWorld } from '../../client/landmarks/norte/dam-sites.js';
import plugin from '../../client/landmarks/norte/plugin.js';
import { build as buildLandscape, prepare as prepareLandscape, STRIDE } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { adjustLakeTerrain, prepare as prepareOcean } from '../../client/ocean/build.js';
import * as props from '../../client/props/build.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { HERITAGE_MODELS } from '../../client/props/heritage-models.js';
import { Mesh } from '../../client/props/mesh.js';
import { MONTADO_TREES, TREES } from '../../client/props/trees.js';
import { MONTADO_MODELS } from '../../client/props/montado.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { heightAt } from './w249-evidence.mjs';

const ctx = { THREE: adapter, settings: { quality: 'high' } };
const terrainKeys = new Set(['gnd.terrain', 'fallback.terrain', 'fallback.sea', 'gnd.bank']);
const waterKeys = new Set(['gnd.water', 'ocean.lake']);
const renderKeys = new Set([...terrainKeys, ...waterKeys]);
const drawKind = key => waterKeys.has(key) || key === 'fallback.sea' ? 2 : 1;
const vegetation = { ...TREES, ...FURNITURE, ...HERITAGE_MODELS,
  ...Object.fromEntries(MONTADO_MODELS.map((name, i) => [name, MONTADO_TREES[i]])) };
const propBounds = new Map(), scatterBounds = new Map();
let landscapeModels;

function bounds(positions) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) for (let j = 0; j < 3; j++) {
    box[j] = Math.min(box[j], positions[i + j]);
    box[j + 3] = Math.max(box[j + 3], positions[i + j]);
  }
  return box;
}

function modelBounds(name) {
  if (!propBounds.has(name)) {
    const build = vegetation[name.replace(/@far$/, '')];
    if (!build) return [-4, -1, -4, 4, 8, 4];
    const mesh = new Mesh();
    build(mesh, name.endsWith('@far'));
    propBounds.set(name, bounds(mesh.positions));
  }
  return propBounds.get(name);
}

function landscapeBounds(model) {
  if (!scatterBounds.has(model)) {
    landscapeModels ??= modelData();
    scatterBounds.set(model, bounds(landscapeModels[model].positions));
  }
  return scatterBounds.get(model);
}

function boundUnderEye(box, m, x, z, radius) {
  let left = Infinity, right = -Infinity, near = Infinity, far = -Infinity, top = -Infinity;
  for (const a of [box[0], box[3]]) for (const b of [box[1], box[4]]) for (const c of [box[2], box[5]]) {
    const e = m[0] * a + m[4] * b + m[8] * c + m[12], n = m[2] * a + m[6] * b + m[10] * c + m[14];
    left = Math.min(left, e); right = Math.max(right, e);
    near = Math.min(near, n); far = Math.max(far, n);
    top = Math.max(top, m[1] * a + m[5] * b + m[9] * c + m[13]);
  }
  return right < x - radius || left > x + radius || far < z - radius || near > z + radius ? -Infinity : top;
}

function meshUnderEye({ positions, indices }, x, z, radius) {
  let top = -Infinity;
  for (let i = 0; i < (indices?.length ?? positions.length / 3); i += 3) {
    const a = 3 * (indices?.[i] ?? i), b = 3 * (indices?.[i + 1] ?? i + 1), c = 3 * (indices?.[i + 2] ?? i + 2);
    if (Math.min(positions[a], positions[b], positions[c]) > x + radius ||
        Math.max(positions[a], positions[b], positions[c]) < x - radius ||
        Math.min(positions[a + 2], positions[b + 2], positions[c + 2]) > z + radius ||
        Math.max(positions[a + 2], positions[b + 2], positions[c + 2]) < z - radius) continue;
    top = Math.max(top, positions[a + 1], positions[b + 1], positions[c + 1]);
  }
  return top;
}

export function surfaceHeight({ positions, indices }, x, z) {
  let height = -Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    if (x < Math.min(positions[a], positions[b], positions[c]) || x > Math.max(positions[a], positions[b], positions[c]) ||
        z < Math.min(positions[a + 2], positions[b + 2], positions[c + 2]) ||
        z > Math.max(positions[a + 2], positions[b + 2], positions[c + 2])) continue;
    height = Math.max(height, heightAt(x, z, [a, b, c].map(p => positions.subarray(p, p + 3))));
  }
  return height;
}

function staticTop({ instances, plugins }, x, z, radius) {
  let top = -Infinity;
  for (const { model, matrices } of instances) for (let i = 0; i < matrices.length; i += 16) {
    if (Math.abs(matrices[i + 12] - x) > 40 || Math.abs(matrices[i + 14] - z) > 40) continue;
    top = Math.max(top, boundUnderEye(modelBounds(model), matrices.subarray(i, i + 16), x, z, radius));
  }
  for (const { model, values, tilts } of plugins.landscape?.groups ?? []) for (let i = 0; i < values.length; i += STRIDE) {
    const [ex, h, nz, yaw, sx, sy, sz] = values.subarray(i, i + 7);
    if (Math.abs(ex - x) > 40 || Math.abs(nz - z) > 40) continue;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    // Pad the procedural crowns and the rare tilted rock shapes beyond
    // their base catalogue bounds, including shader-driven motion.
    const pad = tilts ? 4 : 1.25;
    const matrix = [c * sx, values[i + 9] * sx, -s * sx, 0, 0, sy, 0, 0,
      s * sz, 0, c * sz, 0, ex, h, nz, 1];
    top = Math.max(top, boundUnderEye(landscapeBounds(model), matrix, x, z, radius + pad) + pad);
  }
  return top;
}

class Attribute {
  constructor(array, itemSize, normalized = false) { Object.assign(this, { array, itemSize, normalized }); }
}

function liveMesh({ key, positions, normals, indices }) {
  const geometry = {
    attributes: { position: new Attribute(positions, 3), normal: new Attribute(normals, 3, normals instanceof Int8Array) },
    getAttribute(name) { return this.attributes[name]; },
    setAttribute(name, value) { this.attributes[name] = value; },
    index: new Attribute(indices, 1),
    setIndex(value) { this.index = value; },
  };
  return { geometry, userData: { meshKey: key } };
}

function fitTile(payload) {
  const children = payload.meshes.map(liveMesh);
  let fitted;
  plugin.init({ THREE: { BufferAttribute: Attribute }, services: {} });
  try {
    plugin.onTileAdded(payload.key, { children }, payload);
    fitted = children.map(({ geometry }) => ({
      positions: geometry.getAttribute('position').array,
      normals: geometry.getAttribute('normal').array,
      normalized: geometry.getAttribute('normal').normalized,
      indices: geometry.index.array,
    }));
  } finally { plugin.dispose(); }
  return fitted;
}

export function damScene(site) {
  const tiles = new Map();
  const damTiers = new Map();
  async function load(level, x, y, detail = false, objects = false) {
    const key = `0/${level}/${x}/${y}`;
    const cacheKey = `${key}/${detail}/${objects}`;
    if (tiles.has(cacheKey)) return tiles.get(cacheKey);
    let tile;
    try {
      tile = decodeTile(gunzipSync(readFileSync(`data/tiles-v10/${key}.bin.gz`)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (tile) {
      await prepareOcean(tile);
      if (objects) await prepareLandscape(tile);
    }
    const modules = {
      ground: detail ? ground : { buildTerrain: ground.buildTerrain },
      adjustLakeTerrain,
      ...(objects && { buildings, props, plugins: { landscape: buildLandscape } }),
    };
    const payload = await buildTilePayload({ key, zone: 0, level, x, y, quality: 'high', time: 15 }, tile, modules);
    if (!detail) payload.meshes = payload.meshes.filter(({ key }) => renderKeys.has(key));
    const fitted = damsForTile(payload).length ? fitTile(payload) : payload.meshes;
    const result = { payload, fitted };
    tiles.set(cacheKey, result);
    return result;
  }

  function model(tier) {
    if (!damTiers.has(tier)) {
      const root = createLandmark(site.id, ctx, tier);
      try {
        const positions = partsFor(root).flatMap(part => part.triangles?.flatMap(face => face.flatMap(([x, h, z]) => {
          const [e, n] = damWorld(site, x, z);
          return [e, h + site.groundM, -n];
        })) ?? []);
        damTiers.set(tier, { positions, kind: 3 });
      } finally { disposeLandmark(root); }
    }
    return damTiers.get(tier);
  }

  async function clearance(e, n, radius = 3) {
    const reach = 40 + radius;
    const [left, south] = tileOf(0, e - reach, n - reach), [right, north] = tileOf(0, e + reach, n + reach);
    let terrain = -Infinity, solid = -Infinity;
    for (let x = left; x <= right; x++) for (let y = south; y <= north; y++) {
      const { payload, fitted } = await load(0, x, y, true, true);
      const u = e - payload.originX, v = payload.originY - n;
      solid = Math.max(solid, staticTop(payload, u, v, radius));
      for (const [i, original] of payload.meshes.entries()) {
        if (terrainKeys.has(original.key) && u >= 0 && u <= payload.size && v >= -payload.size && v <= 0) {
          terrain = Math.max(terrain, surfaceHeight(original, u, v), surfaceHeight(fitted[i], u, v));
        }
        solid = Math.max(solid, meshUnderEye(original, u, v, radius), meshUnderEye(fitted[i], u, v, radius));
      }
    }
    for (let tier = 0; tier < 3; tier++) solid = Math.max(solid, meshUnderEye(model(tier), e, -n, radius));
    return { terrain, solid };
  }

  async function camerasTerrain(camera) {
    const [e, n] = project(0, camera.lon, camera.lat);
    const before = [], after = [], background = [], active = [];
    for (const { level, x, y } of tileLeaves(selectTiles(0, e, n, 'high'))) {
      const originX = x * 512, originY = y * 512;
      const local = level === 0 && damsForTile({ zone: 0, level, originX, originY, size: 512 }).includes(site);
      const { payload, fitted } = await load(level, x, y, local);
      if (local) active.push({ payload, fitted });
      for (const [i, original] of payload.meshes.entries()) {
        if (!renderKeys.has(original.key)) continue;
        const kind = drawKind(original.key);
        const meta = { originX: payload.originX, originY: payload.originY, kind, doubleSide: kind === 2 };
        if (local) {
          before.push({ ...meta, positions: original.positions, indices: original.indices });
          after.push({ ...meta, positions: fitted[i].positions, indices: fitted[i].indices });
        } else {
          background.push({ ...meta, positions: original.positions, indices: original.indices });
        }
      }
    }
    const distance = Math.hypot(e - site.e, n - site.n, camera.h - site.groundM);
    const [near, far] = site.archRange ? [420, 1050] : site.gates ? [245, 585] : [220, 540];
    return { before, after, background, active, dam: model(distance < near ? 0 : distance < far ? 1 : 2) };
  }
  return { clearance, camerasTerrain };
}
