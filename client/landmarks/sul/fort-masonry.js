import { mulberry32 } from '../../../shared/hash.js';
import {
  acquireLandmarkTexture, linearToSrgb, mipmappedLandmarkTexture, srgbToLinear,
} from '../stone-texture.js';

// Mean lengths and course heights are in metres. The warm greys, reds and
// yellows distinguish exposures while the mortar stays behind the stone.
export const finishes = Object.freeze({
  limestone: { color: 0xcbb99c, width: .56, course: .29, joint: .018, grain: 11 },
  ashlar: { color: 0xd6c6af, width: .64, course: .31, joint: .012, grain: 5 },
  sandstone: { color: 0xc2a070, width: .53, course: .28, joint: .021, grain: 12 },
  silves: { color: 0xb36850, width: .55, course: .28, joint: .020, grain: 12 },
  schist: { color: 0x9b8a77, width: .48, course: .16, joint: .015, grain: 13 },
  rubble: { color: 0xb4a38c, width: .49, course: .24, joint: .023, grain: 15 },
  straightRubble: { color: 0xb4a38c, width: .49, course: .24, joint: .023, grain: 15 },
  granite: { color: 0xa9a294, width: .93, course: .46, joint: .024, grain: 14 },
  lightGranite: { color: 0xe7e2d9, width: .85, course: .39, joint: .016, grain: 8 },
  marble: { color: 0xd7cdc0, width: .68, course: .33, joint: .010, grain: 7 },
  taipa: { color: 0xb38b62, width: 2.45, course: .77, joint: .024, grain: 13 },
});

export const fortMasonry = Object.freeze({
  monsaraz: { schist: 'schist', sandstone: 'ashlar' },
  'castelo-de-marvao': { granite: 'granite', sandstone: 'ashlar' },
  'castelo-de-vide': { granite: 'granite', sandstone: 'ashlar' },
  'forte-da-graca': { sandstone: 'rubble' },
  'forte-de-santa-luzia': { sandstone: 'straightRubble' },
  'torre-de-estremoz': { marble: 'marble', lioz: 'marble', sandstone: 'marble' },
  'torre-de-beja': { marble: 'marble', lioz: 'lightGranite', sandstone: 'ashlar' },
  'castelo-de-mertola': { schist: 'schist', sandstone: 'ashlar' },
  'castelo-de-sines': { granite: 'rubble', sandstone: 'ashlar' },
  'castelo-de-silves': { redStone: 'silves', sandstone: 'sandstone' },
  'se-de-silves': { redStone: 'silves' },
  'forte-da-ponta-da-bandeira': { sandstone: 'limestone', granite: 'limestone' },
  'fortaleza-de-sagres': { sandstone: 'limestone', granite: 'ashlar' },
  'castelo-de-castro-marim': { sandstone: 'limestone', lioz: 'ashlar' },
  'castelo-de-alcoutim': { schist: 'schist', sandstone: 'ashlar' },
  'forte-de-sao-sebastiao': { sandstone: 'limestone' },
  'castelo-de-evoramonte': { granite: 'granite', sandstone: 'rubble' },
  'castelo-de-arraiolos': { granite: 'granite', sandstone: 'ashlar' },
  'castelo-de-moura': { sandstone: 'rubble', ochre: 'taipa' },
  'muralhas-e-aqueduto-de-serpa': { sandstone: 'rubble', granite: 'ashlar' },
  'castelo-de-santiago-do-cacem': { granite: 'rubble', sandstone: 'limestone' },
  'castelo-de-alcacer-do-sal': { ochre: 'taipa' },
  'fortaleza-de-juromenha': { schist: 'schist', ochre: 'taipa', sandstone: 'rubble' },
  'forte-de-sao-clemente': { granite: 'rubble', sandstone: 'ashlar' },
  'muralhas-de-lagos': { sandstone: 'limestone', lioz: 'ashlar' },
  'porta-nova-faro': { sandstone: 'limestone', lioz: 'ashlar' },
  'forte-de-cacela-velha': { sandstone: 'limestone' },
  'castelo-de-noudar': { schist: 'schist', sandstone: 'ashlar' },
  'castelo-de-viana-do-alentejo': { granite: 'rubble', sandstone: 'ashlar' },
  'castelo-de-paderne': { ochre: 'taipa', sandstone: 'limestone' },
  'castelo-de-loule': { sandstone: 'limestone', lioz: 'ashlar' },
  'castelo-de-tavira': { sandstone: 'limestone', lioz: 'ashlar' },
  'castelo-de-montemor-o-novo': { granite: 'granite', lioz: 'ashlar' },
  'castelo-de-sao-joao-do-arade': { ochre: 'sandstone', sandstone: 'ashlar' },
  'castelo-de-aljezur': { sandstone: 'schist', ochre: 'rubble' },
  'muralhas-seiscentistas-de-elvas': { sandstone: 'rubble', lioz: 'ashlar' },
  'fortaleza-de-santa-catarina': { sandstone: 'limestone', lioz: 'ashlar' },
  'forte-de-santo-alberto-do-pessegueiro': { sandstone: 'sandstone', lioz: 'ashlar' },
  'forte-de-nossa-senhora-da-queimada': { sandstone: 'sandstone', lioz: 'ashlar' },
  'capela-de-nossa-senhora-da-rocha': { sandstone: 'limestone' },
  'castelo-de-alvito': { sandstone: 'rubble', lioz: 'ashlar' },
  'forte-de-santo-antonio-de-belixe': { sandstone: 'limestone', lioz: 'ashlar' },
  'torre-do-esporao': { granite: 'rubble', lioz: 'ashlar' },
  'forte-de-santo-antonio-da-pedra-da-gale': { lioz: 'limestone' },
  'forte-de-almadena': { lioz: 'limestone' },
  'torre-das-aguias': { lioz: 'ashlar' },
});

const size = 256;
const courses = 6;
const stones = 6;
const maps = new Map();

export function fortStoneMipmaps(kind) {
  if (maps.has(kind)) return maps.get(kind);
  const { width, course, joint, grain } = finishes[kind];
  const earth = kind === 'taipa';
  const rough = kind === 'rubble' || kind === 'schist';
  const random = mulberry32((width * 10000 + course * 100000) | 0);
  const rows = Array.from({ length: courses }, (_, row) => {
    const shift = (row % 2) * .5 + (random() - .5) * .48;
    return Array.from({ length: stones }, (_, i) => ({
      u: ((i + shift + (random() - .5) * (rough ? .73 : .43) + stones) % stones) / stones,
      tone: 221 + (random() - .5) * (earth ? 13 : 26),
    })).sort((a, b) => a.u - b.u);
  });
  const repeatWidth = width * stones, repeatHeight = course * courses;
  let samples = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size, v = (y + .5) / size;
    const wave = rough ? .13 * Math.sin(2 * Math.PI * u) + .09 * Math.sin(10 * Math.PI * u) : 0;
    const rowHeight = (v * courses + wave + courses) % courses;
    const cells = rows[Math.floor(rowHeight)];
    const next = cells.findIndex(block => block.u > u);
    const right = cells[next < 0 ? 0 : next], left = cells[(Math.max(0, next) + stones - 1) % stones];
    const head = Math.min((u - left.u + 1) % 1, (right.u - u + 1) % 1) * repeatWidth;
    const bed = Math.abs(rowHeight - Math.round(rowHeight)) * course;
    const seam = Math.max(0, 1 - Math.min(bed, head * (earth ? 4 : 1)) / joint);
    // Taipa retains lifts and faint formwork boundaries. It has no painted
    // individual stone faces. Rubble and schist have uneven but coursed beds.
    const texture = (random() + random() - 1) * grain +
      2.5 * Math.sin(2 * Math.PI * (9 * u + 4 * v)) + 1.5 * Math.cos(2 * Math.PI * (5 * u - 11 * v));
    const base = earth ? 222 + 5 * Math.cos(rowHeight * 2 * Math.PI) : left.tone;
    samples[y * size + x] = srgbToLinear(base + texture - (earth ? 23 : 55) * seam);
  }
  const mipmaps = [];
  for (let n = size; n >= 1; n /= 2) {
    const data = new Uint8Array(n * n * 4);
    for (let i = 0; i < samples.length; i++) {
      const tone = Math.round(linearToSrgb(samples[i]));
      data.set([tone, tone, tone, 255], i * 4);
    }
    mipmaps.push({ data, width: n, height: n });
    if (n === 1) break;
    const half = n / 2, reduced = new Float32Array(half * half);
    for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
      const i = y * n + x;
      reduced[y / 2 * half + x / 2] = (samples[i] + samples[i + 1] + samples[i + n] + samples[i + n + 1]) / 4;
    }
    samples = reduced;
  }
  maps.set(kind, mipmaps);
  return mipmaps;
}

export function applyFortMasonry(THREE, material, kind) {
  const { color, width, course } = finishes[kind];
  material.color.setHex(color);
  material.roughness = .91;
  const name = 'landmarks-sul.coursed-' + kind;
  material.map?.dispose();
  const lease = acquireLandmarkTexture(THREE, name, size, 8,
    () => mipmappedLandmarkTexture(THREE, name, fortStoneMipmaps(kind)));
  material.map = lease?.texture ?? null;
  if (lease) {
    const dispose = material.dispose.bind(material);
    material.dispose = () => {
      lease.release();
      dispose();
    };
  }
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey?.() ?? compile.toString();
  material.customProgramCacheKey = () => key + '|sul-courses-' + kind;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    // Floodlight footing can change between adjacent instanced boxes. Keep
    // courses on the shared elevation datum across that lighting boundary.
    if (shader.vertexShader) shader.vertexShader = 'varying float vSulCourseHeight;\n' +
      shader.vertexShader.replace('vLandmarkPosition =',
        'vSulCourseHeight = (modelMatrix * landmarkPosition).y - uLandmarkBase;\n        vLandmarkPosition =');
    shader.fragmentShader = 'varying float vSulCourseHeight;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      #ifdef USE_MAP
        vec3 masonryPoint = vec3(vLandmarkPosition.x, vSulCourseHeight, vLandmarkPosition.z);
        vec3 masonryDx = dFdx(masonryPoint);
        vec3 masonryDy = dFdy(masonryPoint);
        vec3 masonryNormal = cross(masonryDx, masonryDy);
        vec2 masonryTangent = vec2(masonryNormal.z, -masonryNormal.x);
        masonryTangent *= inversesqrt(max(dot(masonryTangent, masonryTangent), 1.0e-20));
        vec2 masonryUV = vec2(dot(masonryPoint.xz, masonryTangent), masonryPoint.y);
        vec2 masonryUVdx = vec2(dot(masonryDx.xz, masonryTangent), masonryDx.y);
        vec2 masonryUVdy = vec2(dot(masonryDy.xz, masonryTangent), masonryDy.y);
        if (masonryNormal.y * masonryNormal.y > dot(masonryNormal.xz, masonryNormal.xz) * 2.1) {
          masonryUV = masonryPoint.xz;
          masonryUVdx = masonryDx.xz;
          masonryUVdy = masonryDy.xz;
        }
        vec2 masonryRepeat = vec2(${(width * stones).toFixed(4)}, ${(course * courses).toFixed(4)});
        diffuseColor *= textureGrad(map, masonryUV / masonryRepeat, masonryUVdx / masonryRepeat, masonryUVdy / masonryRepeat);
      #endif`);
  };
}
