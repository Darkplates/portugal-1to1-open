import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/norte/index.js';
import { adapter } from '../landmarks/elevations.mjs';
import { audit } from './w343-audit.mjs';

class Texture {
  dispose() {}
}
const paint = new Proxy({}, {
  get: (_, property) => property === 'createLinearGradient'
    ? () => ({ addColorStop() {} })
    : () => {},
});
const THREE = { ...adapter, DataTexture: Texture, CanvasTexture: Texture };

export function scan(record) {
  const { triangles, draws, area, density } = audit(record, 'high');
  // Count material assignments through the runtime factories. Headless
  // construction needs a canvas shim or tile and azulejo maps look absent.
  const canvas = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class {
    getContext() { return paint; }
  };
  let root;
  try {
    root = createLandmark(record.id, { THREE, settings: { quality: 'high' } });
    const level = root.levels?.[0]?.object ?? root;
    const materials = new Set();
    let flat = 0;
    level.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      materials.add(mesh.material.name);
      if (!mesh.material.map) {
        const { geometry } = mesh;
        flat += (mesh.count ?? 1) * (geometry.index?.count ?? geometry.attributes.position.count) / 3;
      }
    });
    return { id: record.id, area, density, materials: materials.size, flat, triangles, draws };
  } finally {
    if (root) disposeLandmark(root);
    if (canvas === undefined) delete globalThis.OffscreenCanvas;
    else globalThis.OffscreenCanvas = canvas;
  }
}

if (import.meta.main) {
  const ids = new Set(process.argv.slice(2));
  const rows = LANDMARKS.filter(record => !ids.size || ids.has(record.id)).map(scan);
  const score = row => Math.log2(1 + row.density) + row.materials * .15 - row.flat / row.triangles;
  rows.sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id, 'en'));
  console.log(JSON.stringify(rows, null, 2));
}
