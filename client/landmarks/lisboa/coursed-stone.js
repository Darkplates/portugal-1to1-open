import { mulberry32 } from '../../../shared/hash.js';
import {
  acquireLandmarkTexture, linearToSrgb, mipmappedLandmarkTexture, srgbToLinear, stoneMipmaps,
} from '../stone-texture.js';

// Keep authored material keys for each mesh batch. Change the finish only
// where a model uses the key for exposed masonry.
const lisbon = { sandstone: 'limestone', granite: 'lioz', lioz: 'lioz' };
const setubal = { sandstone: 'setubalLimestone', granite: 'breccia' };
const sites = {
  'castelo-de-sao-jorge': lisbon,
  'cidadela-de-cascais': lisbon,
  'forte-de-sao-juliao-da-barra': lisbon,
  'farol-do-bugio': lisbon,
  'forte-de-sao-bruno': lisbon,
  'forte-de-santo-antonio-da-barra': lisbon,
  'farol-do-cabo-raso': { lioz: 'limestone' },
  'castelo-de-palmela': setubal,
  'fortaleza-de-sao-filipe': setubal,
  'castelo-de-sesimbra': { sandstone: 'setubalLimestone' },
  'fortaleza-de-santiago': { lioz: 'setubalLimestone' },
  'portinho-da-arrabida': { granite: 'setubalLimestone' },
  'ericeira-igreja-e-arriba': { lioz: 'limestone' },
  'mae-de-agua-das-amoreiras': lisbon,
  'santuario-da-peninha': { granite: 'sintra' },
  'museu-condes-de-castro-guimaraes': lisbon,
  'chalet-barros': lisbon,
};

export function coursedStoneFor(id, material) {
  return sites[id]?.[material];
}

const SIZE = 256;
// Width and height describe the complete tile in metres. The two
// Setúbal finishes share the same warm rock family but use different grades.
const profiles = {
  limestone: { span: [4.6, 2.4], columns: 6, rows: 6, seed: 78221, base: [224, 214, 193],
    variation: 23, roughness: .12, mortar: 66, joint: .030, grain: 'lioz' },
  lioz: { span: [6.4, 3.12], columns: 6, rows: 6, seed: 83169, base: [229, 220, 199],
    variation: 16, roughness: .035, mortar: 55, joint: .022, grain: 'lioz' },
  setubalLimestone: { span: [4.7, 2.16], columns: 6, rows: 6, seed: 76207, base: [225, 209, 181],
    variation: 28, roughness: .14, mortar: 65, joint: .033, grain: 'lioz' },
  breccia: { span: [4.8, 2.40], columns: 6, rows: 6, seed: 49837, base: [217, 191, 170],
    variation: 38, roughness: .09, mortar: 58, joint: .025, grain: 'granite' },
  sintra: { span: [4.92, 2.28], columns: 6, rows: 6, seed: 63587, base: [196, 191, 181],
    variation: 35, roughness: .12, mortar: 56, joint: .032, grain: 'granite' },
};

const painted = new Map();
const wrap = (value, period) => (value + period) % period;

export function coursedStoneMipmaps(kind) {
  if (painted.has(kind)) return painted.get(kind);
  const p = profiles[kind], random = mulberry32(p.seed);
  const bedHeight = SIZE / p.rows, brickWidth = SIZE / p.columns;
  const rows = Array.from({ length: p.rows }, (_, row) =>
    Array.from({ length: p.columns }, (_, column) => ({
      start: wrap(column + .5 * (row % 2) + (random() - .5) * .28, p.columns) * brickWidth,
      shade: (random() - .5) * p.variation,
      warmth: (random() - .5) * 7,
    })).sort((a, b) => a.start - b.start));
  const grain = stoneMipmaps(p.grain, SIZE)[0].data;
  const pixelWidth = p.span[0] / SIZE, pixelHeight = p.span[1] / SIZE;
  let linear = new Float32Array(SIZE * SIZE * 3);
  for (let x = 0; x < SIZE; x++) {
    const u = x + .5;
    // Periodic undulation suggests hand-worked blocks. The principal
    // direction of every bed remains horizontal.
    const warp = p.roughness * bedHeight * (
      .54 * Math.sin(2 * Math.PI * u / SIZE * p.columns) +
      .38 * Math.sin(2 * Math.PI * u / SIZE * 11 + 1.65));
    for (let y = 0; y < SIZE; y++) {
      const v = wrap(y + .5 + warp, SIZE);
      const head = v % bedHeight;
      const row = rows[Math.floor(v / bedHeight)];
      const j = row.findIndex(block => block.start > u);
      const next = j < 0 ? 0 : j;
      const block = row[(next + row.length - 1) % row.length];
      const side = Math.min(wrap(u - block.start, SIZE), wrap(row[next].start - u, SIZE));
      const distance = Math.min(side * pixelWidth, Math.min(head, bedHeight - head) * pixelHeight);
      const joint = Math.max(0, 1 - distance / p.joint);
      const arris = Math.max(0, 1 - distance / (2.5 * p.joint)) * (1 - joint) * 9;
      const offset = y * SIZE + x;
      const grainShade = (grain[offset * 4] - (p.grain === 'granite' ? 202 : 225)) * .76;
      const shade = block.shade + grainShade + arris - joint * p.mortar;
      for (let c = 0; c < 3; c++) {
        linear[offset * 3 + c] = srgbToLinear(p.base[c] + shade + block.warmth * (1 - c));
      }
    }
  }

  const levels = [];
  for (let n = SIZE; n >= 1; n /= 2) {
    const data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      for (let c = 0; c < 3; c++) data[4 * i + c] = Math.round(linearToSrgb(linear[3 * i + c]));
      data[4 * i + 3] = 255;
    }
    levels.push({ data, width: n, height: n });
    if (n === 1) break;
    const reduced = new Float32Array(n * n * 3 / 4);
    for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
      const source = (y * n + x) * 3, target = (y * n / 4 + x / 2) * 3;
      const stride = 3 * n;
      for (let c = 0; c < 3; c++) {
        const i = source + c;
        reduced[target + c] = (linear[i] + linear[i + 3] + linear[i + stride] + linear[i + stride + 3]) / 4;
      }
    }
    linear = reduced;
  }
  painted.set(kind, levels);
  return levels;
}

export function applyCoursedStone(THREE, material, kind) {
  const name = 'landmark.lisboa.coursed.' + kind;
  const lease = acquireLandmarkTexture(THREE, name, SIZE, 8,
    () => mipmappedLandmarkTexture(THREE, name, coursedStoneMipmaps(kind), 8));
  if (!lease) return;

  // The original map may be shared. Its lease remains with the original
  // material disposer, while this lease is released alongside it.
  material.map = lease.texture;
  material.color = new THREE.Color(0xffffff);
  const dispose = material.dispose.bind(material);
  material.dispose = () => {
    lease.release();
    dispose();
  };
  const compile = material.onBeforeCompile;
  const programKey = material.customProgramCacheKey?.() ?? '';
  material.customProgramCacheKey = () => programKey + '|lisboa-coursed-stone-v1';
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    const [width, height] = profiles[kind].span;
    shader.uniforms.uLisboaStoneTile = { value: { x: width, y: height } };
    // The floodlight patch already produces the transformed position
    // including instances. Omit its per-instance footing for the bond.
    shader.vertexShader = `varying vec3 vLisboaStoneMetres;
      flat varying vec3 vLisboaStoneFace;
      ` + shader.vertexShader.replace('#include <clipping_planes_vertex>', `
      vLisboaStoneMetres = (modelMatrix * landmarkPosition).xyz
        - vec3(uLandmarkOrigin.x, uLandmarkBase, uLandmarkOrigin.y);
      vec3 stoneNormal = (vec4(transformedNormal, 0.0) * viewMatrix).xyz;
      vec2 stoneTangent = vec2(stoneNormal.z, -stoneNormal.x);
      float stoneSpan = length(stoneTangent);
      vLisboaStoneFace = stoneSpan > abs(stoneNormal.y) * 0.4 && stoneSpan > 0.0
        ? vec3(stoneTangent / stoneSpan, 1.0) : vec3(1.0, 0.0, 0.0);
      #include <clipping_planes_vertex>`);
    shader.fragmentShader = `varying vec3 vLisboaStoneMetres;
      flat varying vec3 vLisboaStoneFace;
      uniform vec2 uLisboaStoneTile;
      ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        // The wall V axis is elevation. Only caps and other nearly
        // horizontal faces use plan coordinates. Project the gradients
        // in the same frame so mips stay stable at corners.
        vec3 stoneU = vec3(vLisboaStoneFace.x, 0.0, vLisboaStoneFace.y);
        vec3 stoneV = vec3(0.0, vLisboaStoneFace.z, vLisboaStoneFace.z - 1.0);
        mat2x3 stoneAxes = mat2x3(stoneU, stoneV);
        vec2 stoneUV = (vLisboaStoneMetres * stoneAxes) / uLisboaStoneTile;
        vec2 stoneDx = (dFdx(vLisboaStoneMetres) * stoneAxes) / uLisboaStoneTile;
        vec2 stoneDy = (dFdy(vLisboaStoneMetres) * stoneAxes) / uLisboaStoneTile;
        diffuseColor *= textureGrad(map, stoneUV, stoneDx, stoneDy);
      #endif`);
  };
}
