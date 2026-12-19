import assert from 'node:assert/strict';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { BLUR_OCCLUSION, APPLY_OCCLUSION, FULLSCREEN_VERTEX, OCCLUSION } from './shaders.js';

const width = 1280, height = 720;
const pitches = [-0.2, -0.35, -0.5, -0.7, -0.9];
const heights = [1.8, 4.2, 20];
export const flatOcclusionCases = pitches.length * heights.length;
const near = 0.1, far = 125_000;
const sy = 1 / Math.tan(67 * Math.PI / 360), sx = sy * height / width;
const a = -(far + near) / (far - near), b = -2 * near * far / (far - near);
const projection = [sx,0,0,0, 0,sy,0,0, -0.0012,0.0007,a,-1, 0,0,b,0];
const inverse = [1/sx,0,0,0, 0,1/sy,0,0, 0,0,0,1/b, -0.0012/sx,0.0007/sy,-1,a/b];

export const occlusionPairs = {
  occlusion: [FULLSCREEN_VERTEX, OCCLUSION],
  blurOcclusion: [FULLSCREEN_VERTEX, BLUR_OCCLUSION],
  applyOcclusion: [FULLSCREEN_VERTEX, APPLY_OCCLUSION],
  occlusionScene: [FULLSCREEN_VERTEX, /* glsl */ `
    in vec2 vUv;
    out vec4 fragColor;
    uniform mat4 uProjection, uInverseProjection;
    uniform float uPitch, uHeight;
    uniform bool uObstacles, uWallProbe;

    float box(vec3 eye, vec3 ray, vec3 lo, vec3 hi) {
      vec3 a = (lo - eye) / ray, b = (hi - eye) / ray;
      vec3 entry = min(a, b), exit = max(a, b);
      float t = max(entry.x, max(entry.y, entry.z));
      return t > 0.0 && t <= min(exit.x, min(exit.y, exit.z)) ? t : 1e6;
    }

    void main() {
      vec3 view = (uInverseProjection * vec4(vUv * 2.0 - 1.0, 0.0, 1.0)).xyz;
      float s = sin(uPitch), c = cos(uPitch);
      vec3 ray = vec3(view.x, c * view.y - s * view.z, s * view.y + c * view.z);
      vec3 eye = vec3(0.0, uHeight, 0.0);
      float ground = ray.y < 0.0 ? -eye.y / ray.y : 1e6;
      float hit = ground;
      if (uWallProbe) {
        // A front wall and shallow trim. They share the same flat albedo.
        hit = min(hit, box(eye, ray, vec3(-7.3, 0.0, -10.2), vec3(7.3, 7.2, -10.0)));
        for (int i = 0; i < 6; i++) {
          float x = float(i) * 0.72 - 5.32;
          hit = min(hit, box(eye, ray, vec3(x, 1.25, -10.01), vec3(x + 0.085, 6.7, -9.919)));
        }
        hit = min(hit, box(eye, ray, vec3(-5.3, 4.4, -10.01), vec3(-1.5, 4.48, -9.919)));
      } else if (uObstacles) {
        // Two walls form a corner. The post and elevated canopy have open ground around them.
        hit = min(hit, box(eye, ray, vec3(-2.2, 0.0, -14.0), vec3(-2.0, 3.2, -4.0)));
        hit = min(hit, box(eye, ray, vec3(-2.0, 0.0, -12.0), vec3(1.0, 3.2, -11.8)));
        hit = min(hit, box(eye, ray, vec3(1.0, 0.0, -6.2), vec3(1.2, 2.2, -6.0)));
        hit = min(hit, box(eye, ray, vec3(0.4, 1.5, -6.7), vec3(1.8, 2.2, -5.5)));
      }
      vec4 clip = uProjection * vec4(view * hit, 1.0);
      gl_FragDepth = clamp(0.5 + 0.5 * clip.z / clip.w, 0.0, 1.0);
      fragColor = vec4(vec3(0.375), 1.0);
    }
  `],
};

// Each projected depth texture is kept on the GPU. Only the two output passes are read back.
export const occlusionUniforms = Object.entries({
  uProjection: projection, uInverseProjection: inverse, uPixel: [1/width, 1/height],
  uNearFar: [near, far], uSurfaceScale: [sx/2, sy/2],
  uSunView: [0.6, 0.75, 0.278], uPitches: pitches, uHeights: heights,
}).map(([name, value]) => `${name} ${value.join(' ')}`).join('\n');

// Fixed-exposure grayscale reference for the daytime Filmic display.
function displayLuma(linear) {
  const filmic = linear * (linear + 0.12) / (linear * (linear + 0.60) + 0.13);
  return filmic < 0.0031308 ? 12.92 * filmic : 1.055 * filmic ** (1 / 2.4) - 0.055;
}

function groundOcclusion(data, width, height, worldX, worldZ, transfer = value => value) {
  const pitch = -0.5, floorHeight = 4.2;
  const viewY = Math.cos(pitch) * -floorHeight + Math.sin(pitch) * worldZ;
  const distance = Math.sin(pitch) * -floorHeight - Math.cos(pitch) * worldZ;
  const x = Math.floor(width * (0.5 + 0.5 * (sx * worldX / distance + 0.0012)));
  const y = Math.floor(height * (0.5 + 0.5 * (sy * viewY / distance - 0.0007)));
  let sum = 0;
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) sum += 1 - transfer(data.readFloatLE(((y + dy) * width + x + dx) * 16)) / transfer(0.375);
  }
  return sum / 49;
}

export function reportOcclusion(directory, baseline) {
  function read(file, encoding) {
    const path = join(directory, file);
    const data = readFileSync(path, encoding);
    // The original launcher cleans the High files. Remove the Medium files
    // introduced by this probe at the same time as their readback.
    if (file.includes('Medium') || file.startsWith('occlusionWall')) unlinkSync(path);
    return data;
  }
  const readStats = (file, i) => read(`${file}-${i}.txt`, 'utf8').split(' ').map(Number);
  const variants = baseline ? ['Before', ''] : [''];
  try {
    for (const [preset, width, height] of [['Medium',1152,648], ['High',1280,720]]) {
      const filePreset = preset === 'High' ? '' : preset;
      for (const variant of variants) {
        const peak = { ao: 0, resolve: 0, rowStep: 0 };
        for (const [j, heightAboveGround] of heights.entries()) {
          for (const [i, pitch] of pitches.entries()) {
            const index = j * pitches.length + i;
            const [occlusionPeak] = readStats(`occlusion${filePreset}${variant}`, index);
            const [resolvedPeak, rowStep] = readStats(`resolve${filePreset}${variant}`, index);
            peak.ao = Math.max(peak.ao, occlusionPeak);
            peak.resolve = Math.max(peak.resolve, resolvedPeak);
            peak.rowStep = Math.max(peak.rowStep, rowStep);
            if (!variant) {
              assert.ok(occlusionPeak <= 1 / 255, `h ${heightAboveGround}, pitch ${pitch}: flat-plane AO ${occlusionPeak}`);
              assert.ok(resolvedPeak <= 0.001 && rowStep <= 0.0002, `resolve peak ${resolvedPeak}, row step ${rowStep}`);
            }
          }
        }
        console.log(`Flat-plane peak and row step (${preset} ${variant || 'after'})`, peak);
        const wallImage = read(`occlusionWall${filePreset}${variant}.bin`);
        let wallDarkened = 0, wallPeak = 0, wallSumSquares = 0, wallPixels = 0;
        let cleanPeak = 0, grainSquares = 0;
        const sample = (x,y) => wallImage.readFloatLE((y * width + x) * 16) / 0.375;
        for (let y = Math.floor(height * 0.55); y < height * 0.79; y++) {
          for (let x = Math.floor(width * 0.25); x < width * 0.75; x++) {
            const d = Math.abs(1 - sample(x,y));
            if (x >= width * 0.57) cleanPeak = Math.max(cleanPeak, d);
            const adjacent = (sample(x-2,y)+sample(x+2,y)+sample(x,y-2)+sample(x,y+2))*0.25;
            grainSquares += (sample(x,y)-adjacent)**2;
            wallDarkened += Number(d > 0.004);
            wallPeak = Math.max(wallPeak, d);
            wallSumSquares += d*d;
            wallPixels++;
          }
        }
        const wallRms = Math.sqrt(wallSumSquares / wallPixels);
        const grainRms = Math.sqrt(grainSquares / wallPixels);
        console.log(`Shallow-trim wall (${preset} ${variant || 'after'})`, { wallDarkened, wallPixels, wallPeak, wallRms, cleanPeak, grainRms });
        if (!variant) {
          assert.ok(cleanPeak < 0.001, 'No occlusion on the independent flat wall patch');
          assert.ok(wallRms < 0.014 && grainRms < 0.008 && wallDarkened < wallPixels * 0.025,
            'Shallow trim must not create broad or noisy occlusion');
        }
        const fixture = read(`resolve${filePreset}${variant}-${flatOcclusionCases}.bin`);
        const corner = groundOcclusion(fixture, width, height, -1.72, -11.47);
        const wall = groundOcclusion(fixture, width, height, -1.80, -6.7);
        const oneMetre = groundOcclusion(fixture, width, height, -1.0, -6.7);
        const outer = groundOcclusion(fixture, width, height, -0.5, -6.7);
        const post = groundOcclusion(fixture, width, height, 0.9, -6.0);
        const open = groundOcclusion(fixture, width, height, 4.0, -10.0);
        const displayWall = groundOcclusion(fixture, width, height, -1.80, -6.7, displayLuma);
        const displayCorner = groundOcclusion(fixture, width, height, -1.72, -11.47, displayLuma);
        console.log(`Geometry obscurance (${preset} ${variant || 'after'})`, { corner, wall, oneMetre, outer, post, open, displayWall, displayCorner });
        if (!variant) {
          assert.ok(corner > wall && wall > oneMetre && post > 0.05);
          assert.ok(Math.abs(outer) < 0.001, 'The wall contact ends at 1.5 m');
          assert.ok(displayWall >= 0.12 && displayWall <= 0.36, 'Visible wall contact in Filmic');
          assert.ok(displayCorner >= 0.25 && displayCorner <= 0.36, 'Visible corner contact in Filmic');
          for (let x = 0; x < width; x += 16)
            assert.equal(fixture.readFloatLE(((height - 1) * width + x) * 16), 0.375);
          assert.ok(Math.abs(open) < 0.001);
        }
      }
    }
  } finally {
    for (const variant of variants) {
      const auxiliary = [`occlusionWall${variant}.bin`, `occlusionWallMedium${variant}.bin`,
        `resolveMedium${variant}-${flatOcclusionCases}.bin`];
      for (let i = 0; i < flatOcclusionCases; i++) {
        auxiliary.push(`occlusionMedium${variant}-${i}.txt`, `resolveMedium${variant}-${i}.txt`);
      }
      for (const file of auxiliary) {
        const path = join(directory, file);
        if (existsSync(path)) unlinkSync(path);
      }
    }
  }
  console.log('Occlusion checks passed');
}
