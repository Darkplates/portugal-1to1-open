import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import * as centro from '../../client/landmarks/centro/index.js';
import { signedArea } from '../../client/buildings/polygon.js';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';
import { savedCentro } from './w344-r26-audit.mjs';

class DataTexture {
  constructor(data, width, height) { this.image = { data, width, height }; this.isTexture = true; }
  dispose() {}
}

// The scan needs texture bindings, never the canvas artwork itself.
class ScanCanvas {
  constructor(width, height) { this.width = width; this.height = height; }
  getContext() {
    return new Proxy({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      createLinearGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => target[key] ?? (() => {}) });
  }
}

class CanvasTexture extends DataTexture {
  constructor(canvas) { super(undefined, canvas.width, canvas.height); }
}

const THREE = { ...HEADLESS_THREE, DataTexture, CanvasTexture };
// Use sourced plan areas only. Linear features have no polygon area, and a
// site spanning multiple surveyed polygons reports the summed areas.
const referenceRoles = new Set(['reference', 'athletics', 'outline']);
const sourceArea = parts => parts.reduce((sum, p) => {
  if (referenceRoles.has(p.role)) return sum;
  const shape = p.rings ?? p.points;
  if (!Array.isArray(shape?.[0]?.[0])) return sum;
  return sum + Math.max(0, Math.abs(signedArea(shape[0])) -
    shape.slice(1).reduce((area, hole) => area + Math.abs(signedArea(hole)), 0));
}, 0);

function inspect(model) {
  let triangles = 0, draws = 0, flat = 0;
  const materials = new Set();
  const hash = createHash('sha256');
  model.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry;
    const tris = (g.index?.count ?? g.attributes.position.count) / 3 * (mesh.count ?? 1);
    const material = mesh.material;
    triangles += tris;
    draws++;
    materials.add(material.name);
    if (!material.map && !material.customProgramCacheKey?.().includes('centro-coursed-stone')) flat += tris;
    hash.update(material.name);
    for (const attr of Object.values(g.attributes)) hash.update(new Float32Array(attr.array));
    if (g.index) hash.update(new Uint32Array(g.index.array));
    if (mesh.instanceMatrix) hash.update(new Float32Array(mesh.instanceMatrix.array));
    hash.update(new Float32Array([mesh.position.x, mesh.position.y, mesh.position.z]));
  });
  return { triangles, draws, materials: materials.size, untextured: triangles ? flat / triangles : 0,
    digest: hash.digest('hex') };
}

const round = value => Math.round(value * 1000) / 1000;

export async function scan({ before, ids = [] } = {}) {
  const source = before ? await savedCentro(before) : centro;
  const world = createWorld(tileReader('data/tiles-v10'));
  const all = indexLandmarks([source]).entries;
  const previous = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = ScanCanvas;
  const result = [];
  try {
    for (const [id, site] of all) {
      if (ids.length && !ids.includes(id)) continue;
      const parts = source.getLandmarkParts(id);
      const area = sourceArea(parts);
      const { zone, e, n } = site;
      const groundZ = site.heightRef === 'sea' ? 0 : world.ground(zone, e, n).h;
      const tier = [0, 1, 2].map(level => {
        const model = site.create(id, { THREE, zone, e, n, groundZ, settings: { quality: 'high' } }, level);
        try { return inspect(model); } finally { source.disposeLandmark(model); }
      });
      const { triangles, materials, untextured } = tier[0];
      const density = area ? triangles / area : null;
      const score = density === null ? null : Math.log2(1 + density) + materials / 4 - 2 * untextured;
      const { lat, lon, rotationDeg, heightM, heightRef } = site;
      const footprint = createHash('sha256').update(JSON.stringify(parts)).digest('hex');
      result.push({ id, area: round(area), density: density === null ? null : round(density),
        lat, lon, rotationDeg, heightM, heightRef, footprint,
        score: score === null ? null : round(score), tier });
    }
  } finally { if (previous === undefined) delete globalThis.OffscreenCanvas; else globalThis.OffscreenCanvas = previous; }
  return result.sort((a, b) => (a.score ?? Infinity) - (b.score ?? Infinity) || a.id.localeCompare(b.id, 'en'));
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { before: { type: 'string' } } });
  console.log(JSON.stringify(await scan({ before: values.before, ids: positionals }), null, 2));
}
