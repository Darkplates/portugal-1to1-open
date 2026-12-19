import { mkdir, writeFile } from 'node:fs/promises';
import { createLandmark, disposeLandmark } from '../../client/landmarks/centro/index.js';
import { W288_SURVEY } from '../../client/landmarks/centro/w288-data.js';
import { adapter as THREE, draw, partsFor } from '../landmarks/elevations.mjs';
import { replayCameras } from './w288-cameras.mjs';

const directory = new URL('./evidence/w288/', import.meta.url);
const azimuths = [2.78, .35, 2.85, 2.38];
const plan = ([x, y, z]) => [x, -z, y];
function elevation(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return ([x, y, z]) => [x * c - z * s, y, x * s + z * c];
}

await mkdir(directory, { recursive: true });
for (const [i, [id, site]] of Object.entries(W288_SURVEY).entries()) {
  const model = createLandmark(id, { THREE, settings: { quality: 'high' } }, 0);
  try {
    const parts = partsFor(model);
    for (const [name, view] of [['plan', plan], ['elevation', elevation(azimuths[i])]]) {
      const points = parts.flatMap(part => part.points.map(view));
      const [x, y] = [0, 1].map(axis => points.map(p => p[axis]));
      const box = { minX: Math.floor(Math.min(...x) - 3), minY: Math.floor(Math.min(...y) - 3),
        maxX: Math.ceil(Math.max(...x) + 3), maxY: Math.ceil(Math.max(...y) + 3) };
      const rings = name === 'plan' ? site.parts.flatMap(p => p.rings.map(r => r.map(([x, z]) => [x, -z]))) : [];
      const lines = name === 'plan' ? site.paths.map(p => p.points.map(([x, z]) => [x, -z])) : [];
      await writeFile(new URL(`${id}-${name}.png`, directory), draw(parts, rings, view, box, { lines, shaded: true }));
    }
  } finally { disposeLandmark(model); }
}
const checks = await replayCameras();
await writeFile(new URL('./w288-cameras.json', import.meta.url),
  JSON.stringify(checks.map(({ camera }) => camera), null, 2) + '\n');
await writeFile(new URL('camera-checks.json', directory), JSON.stringify(checks, null, 2) + '\n');
