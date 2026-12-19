import { FIELD_MODELS, MAX_WALL_WIDTH } from '../props/field-layout.js';

const stoneFilter = 'float stoneDetail = 1.0 - smoothstep(0.20, 0.73, length(fwidth(face)));';

// Props draws narrow walls and wide hydrangeas with the same material. On
// tea tiles keep the stone joints on the narrow wall at oblique view angles.
export function patchTeaWallShader(shader) {
  if (!shader.fragmentShader.includes(stoneFilter)) return false;
  shader.fragmentShader = shader.fragmentShader.replace(stoneFilter, /* glsl */ `
      vec2 lsJointWidth = fwidth(face);
      float stoneDetail = 1.0 - smoothstep(0.22, 0.98, max(lsJointWidth.x, lsJointWidth.y));
      float lsFieldRelief = 0.0;`)
    .replace('diffuseColor.rgb *= vec3(0.068, 0.067, 0.064)', /* glsl */ `
        vec3 lsVesicle = vFieldPosition * 28.0;
        float lsPits = islandFieldHash(floor(lsVesicle));
        float lsPitDetail = 1.0 - smoothstep(0.24, 0.90, length(fwidth(lsVesicle)));
        lsFieldRelief = 0.065 * rim * stoneDetail + 0.009 * lsPits * lsPitDetail;
        diffuseColor.rgb *= mix(1.0, 0.77 + 0.31 * lsPits, lsPitDetail) * vec3(0.052, 0.054, 0.056)`)
    .replace('#include <normal_fragment_maps>', /* glsl */ `
      #include <normal_fragment_maps>
      vec3 lsWallDx = dFdx(-vViewPosition), lsWallDy = dFdy(-vViewPosition);
      vec3 lsWallU = cross(lsWallDy, normal), lsWallV = cross(normal, lsWallDx);
      float lsWallDet = dot(lsWallDx, lsWallU);
      vec3 lsWallBump = dFdx(lsFieldRelief) * lsWallU + dFdy(lsFieldRelief) * lsWallV;
      if (vFieldSize.x <= ${MAX_WALL_WIDTH.toFixed(2)} && abs(lsWallDet) > 1e-6) {
        float limit = min(1.0, 0.48 * abs(lsWallDet) / max(length(lsWallBump), 1e-6));
        normal = normalize(abs(lsWallDet) * normal - sign(lsWallDet) * lsWallBump * limit);
      }`);
  return true;
}

export function teaWallMaterials() {
  const materials = new Map();
  return {
    apply(group, releases) {
      for (const mesh of group.children) {
        const key = mesh.userData?.meshKey;
        if (!mesh.isInstancedMesh || key !== `prop.${FIELD_MODELS.STRIP}` && key !== `prop.${FIELD_MODELS.STRIP}@far`) continue;
        const source = mesh.material;
        if (!materials.has(source)) {
          const material = source.clone(), baseKey = source.customProgramCacheKey();
          material.customProgramCacheKey = () => `${baseKey}/landscape-tea-walls`;
          material.onBeforeCompile = function (shader, renderer) {
            source.onBeforeCompile.call(this, shader, renderer);
            patchTeaWallShader(shader);
          };
          materials.set(source, material);
        }
        mesh.material = materials.get(source);
        releases.push(() => { mesh.material = source; });
      }
    },
    dispose() {
      for (const material of materials.values()) material.dispose();
      materials.clear();
    },
  };
}
