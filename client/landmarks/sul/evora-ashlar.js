import { mulberry32 } from '../../../shared/hash.js';
import { linearToSrgb, mipmappedLandmarkTexture, srgbToLinear } from '../stone-texture.js';

const SIZE = 256;
export const ASHLAR_REPEAT = [5.12, 3.2];
const COURSES = 8;
const BLOCKS = 6;
let mipmaps;

export function evoraAshlarMipmaps() {
  if (mipmaps) return mipmaps;
  const random = mulberry32(0x2725);
  const rows = Array.from({ length: COURSES }, (_, row) => {
    const shift = (row % 2) * .5 + (random() - .5) * .42;
    const blocks = Array.from({ length: BLOCKS }, (_, i) => ({
      start: (i + shift + (random() - .5) * .29 + BLOCKS) % BLOCKS * SIZE / BLOCKS,
      tone: 216 + (random() - .5) * 25,
    })).sort((a, b) => a.start - b.start);
    return blocks;
  });
  let samples = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    const rowHeight = SIZE / COURSES;
    const row = rows[Math.floor(y / rowHeight)];
    const v = (y + .5) % rowHeight;
    for (let x = 0; x < SIZE; x++) {
      const u = x + .5;
      const next = row.findIndex(block => block.start > u);
      const index = next === -1 ? 0 : next;
      const block = row[(index + BLOCKS - 1) % BLOCKS];
      const jointU = Math.min((u - block.start + SIZE) % SIZE, (row[index].start - u + SIZE) % SIZE);
      const jointV = Math.min(v, rowHeight - v);
      const mortar = Math.max(0, 1 - Math.min(jointU / 1.15, jointV / 1.4));
      const grain = (random() + random() - 1) * 21;
      const arris = v < 3.6 ? 6 * (1 - v / 3.6) * (1 - mortar) : 0;
      samples[y * SIZE + x] = srgbToLinear(block.tone - 52 * mortar + grain + arris);
    }
  }
  mipmaps = [];
  for (let n = SIZE; n >= 1; n /= 2) {
    const data = new Uint8Array(n * n * 4);
    for (let i = 0; i < samples.length; i++) {
      const gray = Math.round(linearToSrgb(samples[i]));
      data.set([gray, gray, gray, 255], i * 4);
    }
    mipmaps.push({ data, width: n, height: n });
    if (n === 1) break;
    const reduced = new Float32Array(n * n / 4);
    for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
      const i = y * n + x;
      reduced[(y / 2) * (n / 2) + x / 2] = (samples[i] + samples[i + 1] + samples[i + n] + samples[i + n + 1]) / 4;
    }
    samples = reduced;
  }
  return mipmaps;
}

export function applyEvoraAshlar(THREE, material) {
  material.map?.dispose();
  material.map = mipmappedLandmarkTexture(THREE, 'landmarks-sul.evoraAshlar', evoraAshlarMipmaps());
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey?.() ?? previous.toString();
  material.customProgramCacheKey = () => previousKey + '|evora-ashlar';
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    // Keep courses in metres on extrusions, lathed caps and differently scaled instances.
    // vLandmarkPosition is rebase-safe. Its Y includes a lighting-specific footing offset.
    if (shader.vertexShader) shader.vertexShader = 'varying float vEvoraCourseHeight;\n' + shader.vertexShader.replace(
      'vLandmarkPosition =', 'vEvoraCourseHeight = (modelMatrix * landmarkPosition).y - uLandmarkBase;\n        vLandmarkPosition =');
    shader.fragmentShader = 'varying float vEvoraCourseHeight;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec3 evoraPosition = vec3(vLandmarkPosition.x, vEvoraCourseHeight, vLandmarkPosition.z);
        vec3 evoraNormal = normalize(cross(dFdx(evoraPosition), dFdy(evoraPosition)));
        vec2 evoraTangent = vec2(evoraNormal.z, -evoraNormal.x) / max(length(evoraNormal.xz), 0.001);
        vec2 evoraUV = mix(vec2(dot(evoraPosition.xz, evoraTangent), evoraPosition.y),
          evoraPosition.xz, step(0.82, abs(evoraNormal.y))) / vec2(${ASHLAR_REPEAT.join(', ')});
        diffuseColor *= texture2D(map, evoraUV);
      #endif`);
  };
}
