import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildAreas, buildRoads, buildTerrain, buildWater, paintGroundTexture } from './build.js';
import { rasterGroundColors } from './texture.js';

const root = process.argv[2] ?? 'data/tiles-lisbon-flat';
const size = 512;
const [e, n] = project(0, -9.1432, 38.7107);
const tiles = [];
for (const x of readdirSync(join(root, '0', '0')).map(Number)) {
  for (const file of readdirSync(join(root, '0', '0', String(x)))) {
    if (!/^-?\d+\.bin\.gz$/.test(file)) continue;
    const y = Number(file.split('.')[0]);
    tiles.push({ x, y, file, distance: Math.hypot((x + 0.5) * size - e, (y + 0.5) * size - n) });
  }
}
const selected = tiles.sort((a, b) => a.distance - b.distance || a.x - b.x || a.y - b.y).slice(0, 23);
const decoded = selected.map(({ x, file }) => decodeTile(gunzipSync(readFileSync(join(root, '0', '0', String(x), file)))));
const build = tile => [...buildTerrain(tile).meshes, ...buildRoads(tile), ...buildAreas(tile), ...buildWater(tile)];
function bytes(mesh) {
  return [mesh.positions, mesh.normals, mesh.uvs, mesh.indices, ...Object.values(mesh.attrs ?? {}).map(attr => attr.array)]
    .reduce((sum, array) => sum + (array?.byteLength ?? 0), 0);
}
class AuditCanvas {
  constructor(width, height) { Object.assign(this, { width, height }); }
  getContext() {
    const noop = () => {};
    return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: noop,
      setTransform: noop, beginPath: noop, moveTo: noop, lineTo: noop, closePath: noop, fill: noop };
  }
  transferToImageBitmap() { return { width: this.width, height: this.height }; }
}
globalThis.OffscreenCanvas = AuditCanvas;

const counts = {};
for (const tile of decoded) for (const mesh of build(tile)) {
  const entry = counts[mesh.key] ??= { bytes: 0, vertices: 0, triangles: 0 };
  entry.bytes += bytes(mesh);
  entry.vertices += mesh.positions.length / 3;
  entry.triangles += mesh.indices.length / 3;
}
const computeMs = fn => {
  const start = performance.now();
  fn();
  return performance.now() - start;
};
for (let run = 0; run < 6; run++) decoded.forEach(build);
const geometry = Array.from({ length: 10 }, () => computeMs(() => decoded.forEach(build)) / decoded.length).sort((a, b) => a - b);
const bitmap = paintGroundTexture(decoded[0], 1024);
let mipBytes = 0;
for (let side = bitmap.width; side >= 1; side >>= 1) mipBytes += 4 * side ** 2;
for (const dimension of [512, 1024]) {
  for (let i = 0; i < 3; i++) rasterGroundColors(decoded[i], dimension);
  const raster = decoded.map(tile => computeMs(() => rasterGroundColors(tile, dimension))).sort((a, b) => a - b);
  console.log(`Colour raster ${dimension}: median ${raster[raster.length >> 1].toFixed(2)} ms/tile`);
}
console.log(`Tiles: ${selected.map(({ x, y }) => `${x}/${y}`).join(' ')}`);
console.table(counts);
console.log(`Geometry: ${Object.values(counts).reduce((sum, entry) => sum + entry.bytes, 0)} bytes, batch median ${geometry[geometry.length >> 1].toFixed(2)} ms/tile`);
console.log(`Bitmaps: ${bitmap.width}×${bitmap.height}, ${mipBytes} RGBA8 bytes/tile with full mip chain, ${mipBytes * decoded.length} total`);
