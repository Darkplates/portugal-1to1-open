import { mulberry32 } from '../../../shared/hash.js';
import {
  acquireLandmarkTexture, linearToSrgb, mipmappedLandmarkTexture, srgbToLinear, stoneMipmaps,
} from '../stone-texture.js';

// Include medieval gates, defensive towers and masonry inside the precincts.
// Decorative lioz, tiles, painted surfaces and earthwork keep their palettes.
const graniteSites = new Set([
  'castelo-do-queijo',
  'castelo-de-lindoso',
  'muralhas-fernandinas',
  'forte-santiago-da-barra',
  'torre-do-relogio-caminha',
  'fortaleza-de-valenca',
  'paco-arquiepiscopal-braga',
  'torre-da-porta-nova-barcelos',
  'paco-dos-condes-barcelos',
  'torre-de-menagem-chaves',
  'se-de-miranda-do-douro',
  'se-de-viana-do-castelo',
  'forte-de-sao-joao-da-foz',
  'torre-de-lapela',
  'castelo-de-lamego',
  'castelo-de-mogadouro',
  'castelo-de-santa-maria-da-feira',
  'castelo-de-montalegre',
  'castelo-de-penedono',
  'mosteiro-de-leca-do-balio',
  'torre-de-menagem-de-braga',
  'castelo-de-lanhoso',
  'torre-de-quintela',
  'mosteiro-de-travanca',
  'castelo-da-dona-chica',
  'castelo-de-algoso',
  'torre-da-cadeia',
  'torre-de-vilar',
  'castelo-de-numao',
  'forte-do-cao',
  'paco-dos-duques',
]);
const schistSites = new Set(['castelo-de-algoso', 'castelo-de-numao', 'forte-do-cao', 'torre-de-vilar']);

export function coursedStoneFor(id, material) {
  if (material === 'schist' && schistSites.has(id)) return 'schist';
  if (material === 'sandstone' && id === 'torre-de-ucanha') return 'granite';
  if (material !== 'granite') return null;
  if (id === 'castelo-de-braganca') return 'braganca';
  if (id === 'citania-de-briteiros') return 'rubble';
  return graniteSites.has(id) ? 'granite' : null;
}

const SIZE = 256;
const profiles = {
  granite: { width: 5.6, height: 2.64, blocks: 5, courses: 6, seed: 457221, gray: 189,
    spread: 31, bed: .031, warp: .025, tint: 0xbfc2c3, channels: [1, 1, .984] },
  braganca: { width: 3.75, height: 1.8, blocks: 5, courses: 6, seed: 457221, gray: 189,
    spread: 25, bed: .019, warp: .035, tint: 0xbfc2c3, channels: [1, 1, .984] },
  rubble: { width: 3.8, height: 1.92, blocks: 6, courses: 6, seed: 321533, gray: 176,
    spread: 41, bed: .026, warp: .106, tint: 0xc5c6bf, channels: [1, .992, .955] },
  schist: { width: 3.3, height: 1.38, blocks: 5, courses: 6, seed: 813013, gray: 169,
    spread: 38, bed: .020, warp: .065, tint: 0xbfb8ae, channels: [1, .971, .915] },
};
const pixelsByKind = new Map();
const wrap = (n, size) => ((n % size) + size) % size;

export function coursedStoneMipmaps(kind) {
  if (pixelsByKind.has(kind)) return pixelsByKind.get(kind);
  const p = profiles[kind];
  const random = mulberry32(p.seed);
  const courses = Array.from({ length: p.courses }, (_, row) => {
    const shift = (row % 2) * .5;
    return Array.from({ length: p.blocks }, (_, i) => ({
      start: wrap(i + shift + (random() - .5) * .27, p.blocks) * SIZE / p.blocks,
      tone: p.gray + (random() - .5) * p.spread,
      warmth: (random() - .5) * 9,
    })).sort((a, b) => a.start - b.start);
  });
  const grain = stoneMipmaps('granite', SIZE)[0].data;
  const courseHeight = SIZE / p.courses;
  let linear = new Float32Array(SIZE * SIZE * 3);
  for (let x = 0; x < SIZE; x++) {
    // Beds remain level across a facade, with small undulations in rough stone.
    const warp = p.warp * courseHeight * Math.sin((x + .5) * Math.PI * 8 / SIZE);
    for (let y = 0; y < SIZE; y++) {
      const row = wrap(y + .5 + warp, SIZE);
      const blocks = courses[Math.floor(row / courseHeight)];
      const offset = row % courseHeight;
      const bed = Math.min(offset, courseHeight - offset) * p.height / SIZE;
      const after = blocks.findIndex(b => b.start > x + .5);
      const next = after < 0 ? 0 : after;
      const block = blocks[(next + blocks.length - 1) % blocks.length];
      const head = Math.min(wrap(x + .5 - block.start, SIZE),
        wrap(blocks[next].start - x - .5, SIZE)) * p.width / SIZE;
      const distance = Math.min(bed, head);
      const joint = Math.max(0, 1 - distance / p.bed);
      const arris = Math.max(0, 1 - distance / (p.bed * 2.6)) * (1 - joint) * 8;
      const i = y * SIZE + x;
      const tone = block.tone + (grain[4 * i] - 202) * .62 + arris - joint * 69;
      for (let c = 0; c < 3; c++) {
        linear[3 * i + c] = srgbToLinear(tone * p.channels[c] + block.warmth * (1 - c));
      }
    }
  }

  const levels = [];
  for (let size = SIZE; size >= 1; size /= 2) {
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) {
      for (let c = 0; c < 3; c++) data[4 * i + c] = Math.round(linearToSrgb(linear[3 * i + c]));
      data[4 * i + 3] = 255;
    }
    levels.push({ data, width: size, height: size });
    if (size === 1) break;
    const reduced = new Float32Array(size * size * 3 / 4);
    for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) {
      const source = (y * size + x) * 3;
      const target = (y * size / 4 + x / 2) * 3;
      for (let c = 0; c < 3; c++) {
        const a = source + c, stride = size * 3;
        reduced[target + c] = (linear[a] + linear[a + 3] + linear[a + stride] + linear[a + stride + 3]) / 4;
      }
    }
    linear = reduced;
  }
  pixelsByKind.set(kind, levels);
  return levels;
}

export function applyCoursedStone(THREE, material, kind) {
  const name = 'landmark.norte.coursed.' + kind;
  const lease = acquireLandmarkTexture(THREE, name, SIZE, 8,
    () => mipmappedLandmarkTexture(THREE, name, coursedStoneMipmaps(kind), 8));
  if (!lease) return;
  const profile = profiles[kind];
  material.map?.dispose();
  material.map = lease.texture;
  material.color = new THREE.Color(profile.tint);
  const dispose = material.dispose.bind(material);
  material.dispose = () => {
    lease.release();
    dispose();
  };

  const compile = material.onBeforeCompile;
  const programKey = material.customProgramCacheKey?.() ?? '';
  material.customProgramCacheKey = () => programKey + '|norte-coursed-stone-v1';
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    shader.uniforms.uNorteStoneRepeat = { value: { x: profile.width, y: profile.height } };
    // The floodlight adapter assembles landmarkPosition after applying any
    // batch and instance matrices. Keep its origin but omit the instance
    // footing offset, so level beds meet across the shell and its trim.
    shader.vertexShader = `varying vec3 vNorteStonePosition;
      flat varying vec3 vNorteStoneProjection;
      ` + shader.vertexShader.replace(
      '#include <clipping_planes_vertex>', `
      vNorteStonePosition = (modelMatrix * landmarkPosition).xyz
        - vec3(uLandmarkOrigin.x, uLandmarkBase, uLandmarkOrigin.y);
      // A face uses one stable orientation. At a distant wall fragment,
      // differencing interpolated positions can jitter the bond phase.
      vec3 stoneNormal = (vec4(transformedNormal, 0.0) * viewMatrix).xyz;
      vec2 stoneTangent = vec2(stoneNormal.z, -stoneNormal.x);
      float stoneSpan = length(stoneTangent);
      bool stoneWall = stoneSpan > abs(stoneNormal.y) * 0.4 && stoneSpan > 0.0;
      vNorteStoneProjection = stoneWall ? vec3(stoneTangent / stoneSpan, 1.0)
        : vec3(1.0, 0.0, 0.0);
      #include <clipping_planes_vertex>`);
    shader.fragmentShader = `varying vec3 vNorteStonePosition;
      flat varying vec3 vNorteStoneProjection;
      uniform vec2 uNorteStoneRepeat;
      ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec3 stoneDx = dFdx(vNorteStonePosition);
        vec3 stoneDy = dFdy(vNorteStonePosition);
        vec3 stoneU = vec3(vNorteStoneProjection.x, 0.0, vNorteStoneProjection.y);
        vec3 stoneV = vec3(0.0, vNorteStoneProjection.z, vNorteStoneProjection.z - 1.0);
        mat2x3 stoneProjection = mat2x3(stoneU, stoneV);
        // Walls use horizontal distance and elevation. The terrace and
        // caps use plan metres. Use explicit gradients to keep the mips
        // local to the same face when a pixel quad crosses an arris.
        vec2 stoneUV = (vNorteStonePosition * stoneProjection) / uNorteStoneRepeat;
        vec2 stoneDu = (stoneDx * stoneProjection) / uNorteStoneRepeat;
        vec2 stoneDv = (stoneDy * stoneProjection) / uNorteStoneRepeat;
        diffuseColor *= textureGrad(map, stoneUV, stoneDu, stoneDv);
      #endif`);
  };
}
