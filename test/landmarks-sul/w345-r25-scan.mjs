import { adapter, bounds3, partsFor } from '../landmarks/elevations.mjs';
import { LANDMARKS, countTriangles, createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';

class Texture { dispose() {} }
const context = {
  fillRect() {}, strokeRect() {}, beginPath() {}, ellipse() {}, stroke() {},
  moveTo() {}, quadraticCurveTo() {}, fill() {}, arc() {}, save() {}, restore() {},
  rotate() {}, translate() {}, putImageData() {},
  createLinearGradient: () => ({ addColorStop() {} }),
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
};
class TextureCanvas { getContext() { return context; } }
const THREE = { ...adapter, DataTexture: Texture, CanvasTexture: Texture };

export function withTextureAdapter(run) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'OffscreenCanvas');
  if (!descriptor) globalThis.OffscreenCanvas = TextureCanvas;
  try { return run(THREE); }
  finally { if (!descriptor) delete globalThis.OffscreenCanvas; }
}

function areaOf(parts) {
  const bounds = bounds3(parts);
  const { minX, maxX, minY, maxY } = bounds;
  const step = Math.max(.75, (maxX - minX) / 600, (maxY - minY) / 600);
  const cols = Math.max(1, Math.ceil((maxX - minX) / step));
  const rows = Math.max(1, Math.ceil((maxY - minY) / step));
  const occupied = new Uint8Array(cols * rows);
  const side = (a, b, x, z) => (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]);
  for (const part of parts) for (const [a, b, c] of part.triangles ?? []) {
    const sign = Math.sign(side(a, b, c[0], c[2]));
    if (!sign) continue;
    const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0], c[0]) - minX) / step - .5));
    const i1 = Math.min(cols - 1, Math.floor((Math.max(a[0], b[0], c[0]) - minX) / step - .5));
    const j0 = Math.max(0, Math.ceil((Math.min(a[2], b[2], c[2]) - minY) / step - .5));
    const j1 = Math.min(rows - 1, Math.floor((Math.max(a[2], b[2], c[2]) - minY) / step - .5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (occupied[j * cols + i]) continue;
      const x = minX + (i + .5) * step, z = minY + (j + .5) * step;
      if ([side(a,b,x,z), side(b,c,x,z), side(c,a,x,z)].every(s => s * sign >= -1e-8)) occupied[j * cols + i] = 1;
    }
  }
  return occupied.reduce((sum, cell) => sum + cell, 0) * step * step;
}

export function scan(id, quality = 'high') {
  return withTextureAdapter(THREE => {
    const root = createLandmark(id, { THREE, settings: { quality } });
    try {
      const levels = root.levels?.map(({ object }) => object) ?? [root];
      const budget = levels.map(level => {
        let draws = 0, untextured = 0;
        const materials = new Set();
        level.traverse(mesh => {
          if (!mesh.isMesh) return;
          draws++;
          materials.add(mesh.material.name);
          if (!mesh.material.map) untextured += countTriangles(mesh);
        });
        return { triangles: countTriangles(level), draws, materials: materials.size, untextured };
      });
      const area = areaOf(partsFor(levels[0], false));
      return { id, area: +area.toFixed(2), density: area ? +(budget[0].triangles / area).toFixed(3) : null, budget };
    } finally { disposeLandmark(root); }
  });
}

if (import.meta.main) {
  const ids = process.argv.slice(2);
  const data = (ids.length ? ids : LANDMARKS.map(row => row.id)).map(id => scan(id));
  data.sort((a,b) => (a.density ?? Infinity) - (b.density ?? Infinity) || a.id.localeCompare(b.id, 'en'));
  console.log(JSON.stringify(data));
}
