// Stone codes are vertex data so all regional finishes share one program.
export const STONE = Object.freeze({ limestone: 1, granite: 2, schist: 3, basalt: 4, mixed: 5 });

const coordinates = /* glsl */ `
varying vec3 vHeritageStonePosition;
varying vec3 vHeritageStoneNormal;
varying float vHeritageStoneType;
`;

const fragment = /* glsl */ `
${coordinates}
float heritageStoneHash(vec2 p) {
  vec3 q = fract(vec3(mod(p, 16384.0).xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec3 heritageStoneCourse(vec2 p, vec2 aa, float kind) {
  float schist = float(abs(kind - 3.0) < 0.5);
  float granite = float(abs(kind - 2.0) < 0.5);
  float basalt = float(abs(kind - 4.0) < 0.5);
  float mixed = float(kind > 4.5);
  float row = floor(p.y / 0.25);
  float courseSeed = heritageStoneHash(vec2(row, 117.0));
  float rowY = fract(p.y / 0.25);
  float rowShift = (mod(row, 2.0) * 0.5 + 0.17 * courseSeed);
  float column = p.x * 2.0 + rowShift;
  float cell = floor(column);
  float rubble = 0.12 + 0.11 * schist - 0.05 * granite;
  float start = (heritageStoneHash(vec2(cell, row)) - 0.5) * rubble;
  float end = 1.0 + (heritageStoneHash(vec2(cell + 1.0, row)) - 0.5) * rubble;
  float within = fract(column);
  float jointX = min(abs(within - start), abs(within - end)) * 0.5;
  float toneX = cell + float(within > end) - float(within < start);
  float tone = heritageStoneHash(vec2(toneX + 5.0, row + 19.0));
  // Alternate a shallow split bed in selected stones, especially in schist.
  float split = step(0.82 - 0.43 * schist - 0.18 * mixed, tone);
  float jointY = min(min(rowY, 1.0 - rowY),
    mix(1.0, abs(rowY - (0.44 + 0.1 * courseSeed)), split)) * 0.25;
  float stone = smoothstep(0.007 - min(aa.x, 0.006), 0.019 + aa.x, jointX) *
    smoothstep(0.005 - min(aa.y, 0.004), 0.017 + aa.y, jointY);
  float relief = smoothstep(0.016, 0.041 + aa.y, jointY);
  vec2 lichenCell = floor(vec2(mod(p.x, 8192.0) * 5.5, p.y * 6.0));
  float lichen = smoothstep(0.65, 0.86, heritageStoneHash(lichenCell));
  lichen *= 1.0 - smoothstep(0.01, 0.085, max(aa.x, aa.y));
  float mottling = (heritageStoneHash(floor(p * 34.0)) - 0.5) *
    (1.0 - smoothstep(0.009, 0.034, max(aa.x, aa.y)));
  vec3 tint = mix(vec3(0.89, 0.88, 0.85), vec3(0.81, 0.86, 0.91), granite);
  tint = mix(tint, vec3(0.66, 0.72, 0.72), schist + basalt);
  vec3 mixedStone = mix(vec3(0.67, 0.72, 0.73), vec3(0.90, 0.89, 0.86), step(0.48, tone));
  tint = mix(tint, mixedStone, mixed);
  vec3 block = tint * (0.83 + 0.34 * tone + 0.16 * relief + 0.13 * mottling);
  block = mix(block, vec3(0.72, 0.77, 0.54), 0.24 * lichen);
  vec3 mortar = mix(vec3(0.58, 0.60, 0.57), vec3(0.68, 0.70, 0.67), granite);
  return mix(mortar, block, stone);
}

vec3 heritageMasonry() {
  vec3 p = vHeritageStonePosition;
  vec3 n = abs(normalize(vHeritageStoneNormal));
  vec2 aaX = fwidth(p.zy);
  vec2 aaZ = fwidth(p.xy);
  float fadeX = 1.0 - smoothstep(0.045, 0.20, max(aaX.x, aaX.y));
  float fadeZ = 1.0 - smoothstep(0.045, 0.20, max(aaZ.x, aaZ.y));
  vec3 averageStone = vec3(0.84, 0.85, 0.83);
  vec3 x = mix(averageStone, heritageStoneCourse(p.zy, aaX, vHeritageStoneType), fadeX);
  vec3 z = mix(averageStone, heritageStoneCourse(p.xy, aaZ, vHeritageStoneType), fadeZ);
  float blend = smoothstep(0.26, 0.74, n.z / max(0.001, n.x + n.z));
  return mix(mix(x, z, blend), averageStone, smoothstep(0.55, 0.95, n.y));
}
`;

export function patchWallMasonry(material) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey?.();
  material.onBeforeCompile = function (shader, renderer) {
    previous?.call(this, shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aHeritageStone;
        ${coordinates}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 heritagePosition = position;
        vec3 heritageNormal = normal;
        #ifdef USE_INSTANCING
          heritagePosition = (instanceMatrix * vec4(position, 1.0)).xyz;
          heritageNormal = mat3(instanceMatrix) * normal;
        #endif
        vHeritageStonePosition = heritagePosition + vec3(aHeritageStone.y, 0.0, aHeritageStone.z);
        vHeritageStoneNormal = heritageNormal;
        vHeritageStoneType = aHeritageStone.x;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragment}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vHeritageStoneType > 0.5) diffuseColor.rgb *= heritageMasonry();`);
  };
  material.customProgramCacheKey = () => `${key ?? ''}/heritage-masonry-r170-v1`;
  material.needsUpdate = true;
}

const wallPalettes = new Map([
  ['castelo-e-muralhas-de-obidos', { 'landmark.sandstone': STONE.limestone, 'landmark.lioz': STONE.limestone }],
]);

// The surveyed Óbidos model owns most of the circuit and masks the generic
// walls. Finish the model's existing stone roles without changing its meshes.
export function finishLandmarkMasonry(model, THREE, patched) {
  const palette = wallPalettes.get(model.userData?.landmark);
  if (!palette || typeof model.traverse !== 'function') return;
  model.traverse(({ geometry, material }) => {
    const stone = palette[material?.name];
    const position = geometry?.attributes?.position;
    if (!stone || !position) return;
    if (!geometry.attributes.aHeritageStone) {
      const attribute = new Float32Array(position.count * 3);
      for (let i = 0; i < attribute.length; i += 3) attribute[i] = stone;
      geometry.setAttribute('aHeritageStone', new THREE.BufferAttribute(attribute, 3));
    }
    if (!patched.has(material)) {
      patchWallMasonry(material);
      patched.add(material);
    }
  });
}
