import { acquireLandmarkTexture, mipmappedLandmarkTexture } from '../stone-texture.js';
import { centumAshlarMipmaps } from './centum-ashlar.js';

const sites = new Map([
  ['castelo-de-castelo-novo', 'granite'],
  ['castelo-de-linhares-da-beira', 'granite'],
  ['castelo-de-longroiva', 'granite'],
  ['castelo-de-marialva', 'granite'],
  ['castelo-de-monsanto', 'granite'],
  ['castelo-de-pinhel', 'granite'],
  ['castelo-de-sortelha', 'granite'],
  ['castelo-do-sabugal', 'granite'],
  ['castelo-mendo', 'granite'],
  ['castelo-rodrigo', 'granite'],
  ['muralhas-e-portas-de-trancoso', 'granite'],
  ['porta-romana-de-idanha-a-velha', 'granite'],
  ['torre-de-menagem-da-guarda', 'granite'],
  ['arco-de-almedina', 'limestone'],
  ['castelo-de-abrantes', 'limestone'],
  ['castelo-de-almourol', 'limestone'],
  ['castelo-de-ourem', 'limestone'],
  ['castelo-de-penela', 'limestone'],
  ['castelo-de-pombal', 'limestone'],
  ['castelo-de-porto-de-mos', 'limestone'],
  ['castelo-de-torres-novas', 'limestone'],
  ['castelo-de-torres-vedras', 'limestone'],
  ['conimbriga', 'limestone'],
  ['fortaleza-de-peniche', 'limestone'],
  ['forte-de-santa-catarina-figueira', 'limestone'],
  ['forte-de-sao-miguel-arcanjo', 'limestone'],
  ['paco-dos-condes-de-ourem', 'limestone'],
  ['portas-do-sol-santarem', 'limestone'],
  ['torre-de-anto', 'limestone'],
  ['forte-sao-joao-baptista-berlenga', 'pinkGranite'],
  ['castelo-da-lousa', 'schist'],
  ['torre-de-dornes', 'schist'],
  ['castelo-de-rodao', 'quartzite'],
]);

const finishes = {
  granite: { tint: 0xb0aba4, pattern: [5.60, 2.24, 0] },
  limestone: { tint: 0xd9c9ad, pattern: [5.60, 2.40, 0] },
  pinkGranite: { tint: 0xc3a496, pattern: [5.60, 2.24, 0] },
  schist: { tint: 0x807d72, pattern: [5.00, 1.16, 0] },
  quartzite: { tint: 0xa39a85, pattern: [4.70, 1.80, 1] },
};

const stones = new Set([
  'landmark.granite', 'landmark.lioz', 'landmark.sandstone',
  'landmarks-centro.pinkGranite', 'landmarks-centro.schist',
]);

export function fortificationFinish(id, material) {
  const finish = sites.get(id);
  if (!finish || !stones.has(material)) return undefined;
  if ((finish === 'quartzite' || finish === 'pinkGranite') && material === 'landmark.granite') {
    return 'granite';
  }
  if (finish === 'schist' && material === 'landmark.lioz') return 'limestone';
  return finish;
}

const coursePosition = 'varying vec3 vCentroCoursePosition;';
const mapStone = /* glsl */ `
  vec3 centroStoneTint = diffuseColor.rgb;
  #include <map_fragment>
  // Use geometric derivatives so smooth shading and weather normals cannot
  // turn a flagstone, cap or battered curtain into the wrong finish.
  vec3 centroDx = dFdx(vCentroCoursePosition);
  vec3 centroDy = dFdy(vCentroCoursePosition);
  vec3 centroPlane = cross(centroDx, centroDy);
  float centroUpright = abs(centroPlane.y) / max(length(centroPlane), 1e-12);
  float centroWall = 1.0 - smoothstep(0.48, 0.66, centroUpright);
  vec2 centroTangent = vec2(centroPlane.z, -centroPlane.x);
  centroTangent /= max(length(centroTangent), 1e-12);
  vec2 centroScale = uCentroStonePattern.xy;
  vec2 centroUV = vec2(dot(vCentroCoursePosition.xz, centroTangent), vCentroCoursePosition.y) / centroScale;
  vec2 centroGradX = vec2(dot(centroDx.xz, centroTangent), centroDx.y) / centroScale;
  vec2 centroGradY = vec2(dot(centroDy.xz, centroTangent), centroDy.y) / centroScale;
  vec3 centroGrain = textureGrad(uCentroStoneMap, centroUV, centroGradX, centroGradY).rgb;
  float centroTone = dot(centroGrain, vec3(0.2126, 0.7152, 0.0722));
  // The Rodao quartzite wall has pale mortar around its darker stones.
  centroTone = mix(centroTone, max(centroTone, 0.86 - 0.74 * centroTone), uCentroStonePattern.z);
  // Retain the brightness difference between the existing wall and dressings.
  float centroDress = dot(centroStoneTint, vec3(0.2126, 0.7152, 0.0722));
  vec3 centroStone = uCentroStoneTint * ((0.70 + 0.82 * centroDress) * centroTone / 0.56);
  diffuseColor.rgb = mix(diffuseColor.rgb, centroStone, centroWall);
`;

function patchStone(THREE, material, finish, anisotropy) {
  const textureName = 'landmarks-centro.w344-coursed-stone';
  const lease = acquireLandmarkTexture(THREE, textureName, 128, anisotropy,
    () => mipmappedLandmarkTexture(THREE, textureName, centumAshlarMipmaps(), anisotropy));
  if (!lease) return;
  const { tint, pattern } = finishes[finish];
  const uniforms = {
    uCentroStoneMap: { value: lease.texture },
    uCentroStoneTint: { value: new THREE.Color(tint) },
    uCentroStonePattern: { value: pattern },
  };
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey?.();
  material.onBeforeCompile = function (shader, renderer) {
    if (shader.vertexShader?.includes(coursePosition)) return;
    previous?.call(this, shader, renderer);
    if (!shader.vertexShader) return;
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${coursePosition}`)
      .replace('#include <project_vertex>', /* glsl */ `
        #include <project_vertex>
        vec4 centroCoursePosition = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
          centroCoursePosition = batchingMatrix * centroCoursePosition;
        #endif
        #ifdef USE_INSTANCING
          centroCoursePosition = instanceMatrix * centroCoursePosition;
        #endif
        // Use the rotated and scaled mesh frame, without floating-origin translation.
        vCentroCoursePosition = mat3(modelMatrix) * centroCoursePosition.xyz;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `
        #include <common>
        ${coursePosition}
        uniform sampler2D uCentroStoneMap;
        uniform vec3 uCentroStoneTint, uCentroStonePattern;
      `)
      .replace('#include <map_fragment>', mapStone);
  };
  material.customProgramCacheKey = () => `${previousKey ?? ''}/centro-coursed-stone-r170-v1`;
  material.needsUpdate = true;

  const dispose = material.dispose.bind(material);
  material.dispose = () => {
    lease.release();
    dispose();
  };
}

export function finishFortificationMasonry(model, THREE, quality) {
  const id = model.userData.landmark;
  if (!sites.has(id) || (!THREE.DataTexture && !THREE.CanvasTexture)) return model;
  const materials = new Set();
  model.traverse(({ isMesh, material }) => { if (isMesh) materials.add(material); });
  for (const material of materials) {
    const finish = fortificationFinish(id, material.name);
    if (finish) patchStone(THREE, material, finish, [2, 4, 8, 8][quality]);
  }
  return model;
}
