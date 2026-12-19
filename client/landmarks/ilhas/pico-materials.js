import { localDate } from '../../engine/solar.js';

const clamp = x => Math.max(0, Math.min(1, x));

export function picoLeafCover(date) {
  if (!Number.isFinite(date?.getTime())) return 1;
  const [, month, day] = localDate(date, 'Atlantic/Azores').split('-').map(Number);
  const progress = (month - 1) * 31 + day;
  return clamp((progress - 87) / 58) * clamp((334 - progress) / 65);
}

const stoneHash = /* glsl */ `
float picoHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float picoNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 t = smoothstep(vec2(0.0), vec2(1.0), fract(p));
  return mix(mix(picoHash(i), picoHash(i + vec2(1., 0.)), t.x),
    mix(picoHash(i + vec2(0., 1.)), picoHash(i + vec2(1.)), t.x), t.y);
}
`;

function patchLocalUV(shader) {
  shader.vertexShader = 'varying vec2 vPicoUV;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nvPicoUV = uv;');
}

export function createPicoWall(THREE, vertexColors = true) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors, roughness: 0.97 });
  material.name = 'landmarks-ilhas.basalt';
  material.customProgramCacheKey = () => 'pico-dry-basalt';
  material.onBeforeCompile = shader => {
    patchLocalUV(shader);
    shader.fragmentShader = 'varying vec2 vPicoUV;\n' + stoneHash + shader.fragmentShader.replace(
      '#include <color_fragment>', /* glsl */ `
      #include <color_fragment>
      vec2 course = vPicoUV * vec2(2.7, 4.2);
      course += vec2(picoNoise(vPicoUV * 8.0), picoNoise(vPicoUV.yx * 9.0)) * 0.38;
      float row = floor(course.y);
      course.x += picoHash(vec2(row, 2.0)) + 0.40 * mod(row, 2.0);
      vec2 cell = fract(course);
      vec2 seam = min(cell, 1.0 - cell);
      float bond = smoothstep(0.025, 0.14, min(seam.x, seam.y));
      float worn = picoHash(floor(course));
      float grain = picoNoise(vPicoUV * 33.0);
      float fine = 1.0 - smoothstep(0.18, 0.7, length(fwidth(course)));
      float relief = mix(0.42, 0.83 + worn * 0.62, bond) * (0.86 + 0.28 * grain);
      diffuseColor.rgb *= vec3(0.109, 0.101, 0.092) * mix(1.0, relief, fine);
      `);
  };
  return material;
}

export function createPicoPlants(THREE) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.99 });
  const season = { value: 1 };
  material.name = 'landmarks-ilhas.vine';
  material.customProgramCacheKey = () => 'pico-vines';
  (material.userData ??= {}).picoSeason = season;
  material.onBeforeCompile = shader => {
    shader.uniforms.uPicoLeafCover = season;
    patchLocalUV(shader);
    shader.vertexShader = 'uniform float uPicoLeafCover;\nattribute float aPicoLeaf;\nvarying float vPicoVine;\n' +
      shader.vertexShader.replace('vPicoUV = uv;', `
        vPicoUV = uv;
        // A negative leaf attribute marks evergreen scrub.
        vPicoVine = step(0.0, aPicoLeaf);
        transformed.y -= max(0.0, aPicoLeaf) * (1.0 - uPicoLeafCover);
      `);
    shader.fragmentShader = 'uniform float uPicoLeafCover;\nvarying vec2 vPicoUV;\nvarying float vPicoVine;\n' +
      stoneHash + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float grain = mix(0.76, 1.18, picoNoise(vPicoUV * 8.0));
      diffuseColor.rgb *= 0.30 * grain;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.048, 0.031, 0.018) * grain,
        vPicoVine * (1.0 - uPicoLeafCover));
      `);
  };
  return material;
}

export function createLajidoMaterial(THREE, texture = null, size = 1) {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, polygonOffset: true,
    polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  material.name = 'landmarks-ilhas.lajido';
  material.customProgramCacheKey = () => texture ? 'pico-lajido-mask' : 'pico-lajido-preview';
  material.onBeforeCompile = shader => {
    shader.uniforms.uPicoMask = { value: texture };
    shader.uniforms.uPicoSize = { value: size };
    shader.vertexShader = 'varying vec2 vPicoGround;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvPicoGround = vec2(position.x, -position.z);');
    shader.fragmentShader = 'varying vec2 vPicoGround;\nuniform sampler2D uPicoMask;\nuniform float uPicoSize;\n' +
      stoneHash + shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        float coarse = picoNoise(vPicoGround * 1.65);
        ${texture ? `
        vec2 cover = texture2D(uPicoMask, vPicoGround / uPicoSize).rg;
        if (cover.r < 0.59 + 0.19 * coarse) discard;
        ` : 'vec2 cover = vec2(1., 0.);'}
        float chip = picoNoise(vPicoGround * 9.0);
        float crack = smoothstep(0.32, 0.47, abs(coarse - 0.5) * 1.5 + chip * 0.31);
        vec3 basalt = mix(vec3(0.032, 0.027, 0.023), vec3(0.102, 0.091, 0.078), 0.60 * coarse + 0.34 * chip);
        basalt *= 1.0 - 0.38 * crack;
        diffuseColor.rgb *= mix(basalt, vec3(0.095, 0.111, 0.050) * (0.52 + coarse * 0.89), cover.g * 0.72);
      `);
  };
  return material;
}
