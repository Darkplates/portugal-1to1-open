import { TREE_SEASON_GLSL, treeSeasonUniforms } from './tree-season.js';
import { patchCrownGeometry } from './crown-material.js';

const INPUT = /* glsl */ `
attribute vec4 aTreeSeasonPart;
attribute vec4 aTreeWinterPart;
uniform float uTreeSeason;
${TREE_SEASON_GLSL}
`;

const DEFORM = /* glsl */ `
float treePart = aTreeSeasonPart.w;
vec2 treeFoliage = vec2(1.0, 0.0);
float treeCluster = 0.0;
float treeBark = 0.0;
if (treePart > 0.0 && uTreeMainland > 0.5 && (uTreeSeason < 0.41 || uTreeSeason > 0.65)) {
  treeCluster = fract(dot(aTreeSeasonPart.xyz, vec3(0.61, 0.27, 0.43)));
  float variation = 0.5;
  #ifdef USE_INSTANCING
    variation = fract(dot(instanceMatrix[0].xz, vec2(1.71, 2.45)));
  #endif
  treeFoliage = treeSeasonState(uTreeSeason, treePart, treeSeasonSite(modelMatrix, TREE_INSTANCE_ROOT), variation);
  // Lobes lose their outer volume at staggered rates and close onto a branch.
  float size = smoothstep(0.03 + 0.26 * treeCluster, 1.0, treeFoliage.x);
  if (size < 1.0) transformed = aTreeSeasonPart.xyz + (transformed - aTreeSeasonPart.xyz) * size;
  // Reuse a subset of the lobe triangles for bare branches after the foliage
  // collapses. Both poses use the same draw and vertex count.
  if (aTreeWinterPart.w > 0.0 && treeFoliage.x <= 0.03) {
    float exposed = 1.0 - smoothstep(0.0, 0.03, treeFoliage.x);
    transformed = mix(aTreeSeasonPart.xyz, aTreeWinterPart.xyz, exposed);
    treeBark = aTreeWinterPart.w;
  }
}
`;

export function crownSeasonPatch(ctx) {
  const uniforms = { ...treeSeasonUniforms(ctx), uTreeSeason: ctx.uniforms?.uSeason ?? { value: 0.5 } };
  return (shader, colour) => {
    Object.assign(shader.uniforms ??= {}, uniforms);
    shader.vertexShader = INPUT + (colour ? 'varying vec3 vTreeCoat;\n' : '') +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + DEFORM +
        (colour ? 'vTreeCoat = vec3(treeFoliage.y, treeCluster, treeBark);\n' : ''));
    if (colour) {
      shader.fragmentShader = 'varying vec3 vTreeCoat;\n' +
        shader.fragmentShader.replace('if (vPropCrownLight > 0.0) {', /* glsl */ `
          if (vTreeCoat.z > 0.0) {
            vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition);
            normal = normalize(cross(dx, dy));
            diffuseColor.rgb = mix(vec3(0.139, 0.102, 0.060), vec3(0.205, 0.195, 0.138), step(1.5, vTreeCoat.z));
          } else if (vPropCrownLight > 0.0) {
            if (vTreeCoat.x > 0.0) {
              vec3 tint = mix(vec3(0.37, 0.144, 0.028), vec3(0.49, 0.29, 0.052), vTreeCoat.y);
              diffuseColor.rgb = mix(diffuseColor.rgb, tint, vTreeCoat.x * 0.84);
            }
        `);
    }
  };
}

export function bindCrownShadows({ THREE, scene, camera, uniforms }, material, patch, atlas) {
  if (!THREE.MeshDepthMaterial || !scene?.addEventListener) return;
  const eye = camera && { value: camera.position };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const distance = new THREE.MeshDistanceMaterial();
  for (const shadow of [depth, distance]) {
    shadow.defaultAttributeValues = material.defaultAttributeValues;
    shadow.onBeforeCompile = shader => {
      patch?.(shader, false);
      patchCrownGeometry(shader, false, eye, uniforms?.uTime, atlas);
    };
    shadow.customProgramCacheKey = () => `prop.crown:${Boolean(patch)}:${Boolean(eye)}`;
  }
  // The tile adapter attaches complete groups to the scene when they become visible.
  // Staged extensions also pass through this path before their first shadow pass.
  const attach = ({ child }) => {
    if (!child.userData?.tileKey) return;
    for (const mesh of child.children) {
      if (mesh.material !== material) continue;
      // The renderer may already have given the mesh its plain depth material (createDepthKinds in render/plugin.js).
      if (!mesh.customDepthMaterial || mesh.customDepthMaterial.userData?.plain) mesh.customDepthMaterial = depth;
      mesh.customDistanceMaterial ??= distance;
    }
  };
  scene.addEventListener('childadded', attach);
  material.addEventListener('dispose', () => {
    scene.removeEventListener('childadded', attach);
    depth.dispose();
    distance.dispose();
  });
}
