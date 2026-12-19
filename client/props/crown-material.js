import { CROWN_LEAF_FRAGMENT, CROWN_LEAF_VERTEX, crownLeafDeform } from './crown-foliage.js';

// The gap and its jitter fit strictly inside one model-space cell.
export const CROWN_FRINGE = Object.freeze({
  cell: 0.20, jitter: 0.18, radius: 0.19, variation: 0.045, ripple: 0.035,
});

const still = { value: 0 };

export function patchCrownGeometry(shader, withNormals, eye, time = still, atlas = null) {
  if (eye) shader.uniforms.uPropCrownEye = eye;
  shader.uniforms.uPropCrownTime = time;
  shader.uniforms.tPropLeafClusters = { value: atlas };
  shader.vertexShader = /* glsl */ `
    attribute vec4 aCrownPositionDelta;
    attribute vec4 aCrownNormalDelta;
    ${eye ? 'uniform vec3 uPropCrownEye;' : ''}
    ${CROWN_LEAF_VERTEX}

    vec4 propCrownRoot() {
      vec4 root = vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        root = instanceMatrix[3];
      #endif
      return root;
    }

    float propCrownDistance(vec4 root) {
      vec3 eyeOffset = ${eye ? '(modelMatrix * root).xyz - uPropCrownEye' : '(modelViewMatrix * root).xyz'};
      return dot(eyeOffset, eyeOffset);
    }
  ` + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
    #include <begin_vertex>
    vec4 propRoot = propCrownRoot();
    float propCrownDistance2 = propCrownDistance(propRoot);
    float propCrownBase = smoothstep(400.0, 1444.0, propCrownDistance2);
    transformed += aCrownPositionDelta.xyz * propCrownBase;
    vec3 propTreePosition = transformed;
    ${crownLeafDeform(!withNormals)}
  `);
  if (withNormals) shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', /* glsl */ `
    #include <beginnormal_vertex>
    if (aCrownLeaf.w < 1.5) {
      objectNormal += aCrownNormalDelta.xyz * smoothstep(400.0, 1444.0, propCrownDistance(propCrownRoot()));
    }
  `);
  else shader.fragmentShader = /* glsl */ `
    ${CROWN_LEAF_FRAGMENT}
  ` + shader.fragmentShader.replace('#include <alphatest_fragment>', /* glsl */ `
    #include <alphatest_fragment>
    vec2 propCardDx = dFdx(vPropLeafCard.xy), propCardDy = dFdy(vPropLeafCard.xy);
    if (vPropLeafCard.z > 0.0) propLeafSample(propCardDx, propCardDy);
  `);
}

export function createCrownMaterial(THREE, seasonPatch, time, atlas) {
  const material = new THREE.MeshStandardMaterial({ name: 'prop.foliage', vertexColors: true, roughness: 0.9 });
  (material.userData ??= {}).lookGloss = false; // vegetation opts out of the render look gloss/specular override
  material.defaultAttributeValues = { aCrownLeaf: [0, 0, 0, 0] };
  material.onBeforeCompile = shader => {
    shader.vertexShader = /* glsl */ `
      attribute float aCrownLight;
      attribute float aTreeSurface;
      varying float vPropCrownLight;
      varying float vPropTreeSurface;
      varying vec3 vPropTreePosition;
    ` + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      vPropCrownLight = aCrownLight + aCrownPositionDelta.w * propCrownBase;
      vPropTreeSurface = aTreeSurface + aCrownNormalDelta.w * propCrownBase;
      vPropTreePosition = propTreePosition;
    `).replace('#include <project_vertex>', /* glsl */ `
      #include <project_vertex>
      // Restore the existing foliage light before the tile swaps to the far crown.
      if (vPropTreeSurface > 1.0) {
        float distance2 = dot(mvPosition.xyz, mvPosition.xyz);
        float nearOcclusion = 1.0 - smoothstep(256.0, 1444.0, distance2);
        vPropCrownLight *= 1.0 - (vPropTreeSurface - 1.0) * nearOcclusion;
      }
    `);
    shader.fragmentShader = /* glsl */ `
      ${CROWN_LEAF_FRAGMENT}
      varying float vPropCrownLight;
      varying float vPropTreeSurface;
      varying vec3 vPropTreePosition;

      float propTreeHash(vec3 p) {
        p = fract(p * vec3(0.1031, 0.11369, 0.13787));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      float propTreeNoise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(propTreeHash(i), propTreeHash(i + vec3(1,0,0)), f.x),
              mix(propTreeHash(i + vec3(0,1,0)), propTreeHash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(propTreeHash(i + vec3(0,0,1)), propTreeHash(i + vec3(1,0,1)), f.x),
              mix(propTreeHash(i + vec3(0,1,1)), propTreeHash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }

      float propRimGap(vec3 position) {
        vec3 p = position / ${CROWN_FRINGE.cell};
        vec3 i = floor(p);
        vec3 seed = vec3(propTreeHash(i), propTreeHash(i + 11.7), propTreeHash(i + 31.3));
        vec3 q = fract(p) - (0.5 + ${CROWN_FRINGE.jitter} * (seed - 0.5));
        float ripple = sin(dot(q, vec3(17.0, -11.0, 9.0))) * sin(dot(q, vec3(8.0, 13.0, -15.0)));
        float radius = ${CROWN_FRINGE.radius} + ${CROWN_FRINGE.variation} * seed.z + ${CROWN_FRINGE.ripple} * ripple;
        return length(q) / radius;
      }

      vec3 propBark(vec3 base, vec3 p, float width, float type) {
        float detail = 1.0 - smoothstep(0.028, 0.13, width);
        float baseShade = mix(0.79, 1.0, smoothstep(0.0, 1.3, p.y));
        if (detail == 0.0) return base * baseShade;
        if (type < -1.5) {
          float plates = 0.77 * propTreeNoise(p * vec3(3.9, 3.0, 3.9)) +
            0.23 * propTreeNoise(p * vec3(10.0, 6.0, 10.0));
          // Linear albedos for the olive-grey plates and exposed cream bark.
          vec3 mottled = mix(vec3(0.113, 0.129, 0.089), base, smoothstep(0.27, 0.45, plates));
          mottled = mix(mottled, vec3(0.43, 0.39, 0.28), smoothstep(0.54, 0.67, plates));
          return mix(base, mottled, detail) * baseShade;
        }
        float ridges = propTreeNoise(p * vec3(24.0, 3.6, 24.0));
        float grooveDetail = 1.0 - smoothstep(0.016, 0.05, width);
        return base * baseShade * mix(1.0, 0.61 + 0.39 * smoothstep(0.24, 0.65, ridges), grooveDetail);
      }
    ` + shader.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */ `
      #include <normal_fragment_maps>
      vec3 treePosition = vPropTreePosition;
      vec3 treePixel = fwidth(treePosition);
      float treeWidth = max(max(treePixel.x, treePixel.y), treePixel.z);
      vec2 propCardDx = dFdx(vPropLeafCard.xy), propCardDy = dFdy(vPropLeafCard.xy);
      if (vPropCrownLight > 0.0) {
        if (vPropLeafCard.z > 0.0) {
          vec4 leaf = propLeafSample(propCardDx, propCardDy);
          vec3 tone = mix(vec3(0.88, 0.98, 1.04), vec3(1.13, 1.04, 0.86), leaf.r);
          diffuseColor.rgb *= tone * vPropCrownLight * mix(0.56, 1.20, leaf.r);
          normal = normalize(normal + vec3(leaf.gb - 0.5, 0.0) * 0.42);
        } else {
          if (vPropLeafCore < 0.998 && vPropTreeSurface > 0.5 && treeWidth < 0.072) {
            vec3 towardEye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
            float facing = dot(normal, towardEye);
            float rim = (1.0 - smoothstep(0.07, 0.25, facing)) *
              (1.0 - smoothstep(0.024, 0.072, treeWidth));
            if (rim > 0.0 && propRimGap(treePosition) < rim) discard;
          }
          float leafShade = 1.0;
          if (treeWidth < 0.19) {
            float cluster = propTreeNoise(treePosition * 4.1);
            float detail = 1.0 - smoothstep(0.055, 0.19, treeWidth);
            leafShade -= 0.33 * detail * (1.0 - smoothstep(0.12, 0.76, cluster));
            if (vPropLeafCore < 0.998 && treeWidth < 0.062) {
              float leaves = sin(dot(treePosition, vec3(28.0, -19.0, 23.0)) + 6.0 * cluster) *
                sin(dot(treePosition, vec3(-15.0, 24.0, 28.0)) - 4.0 * cluster);
              leafShade -= 0.11 * (1.0 - vPropLeafCore) *
                (1.0 - smoothstep(0.018, 0.062, treeWidth)) * (0.5 - 0.5 * leaves);
            }
          }
          diffuseColor.rgb *= clamp(vPropCrownLight * leafShade * mix(1.0, 0.47, vPropLeafCore), 0.0, 1.0);
        }
      } else if (vPropTreeSurface < -0.5) {
        diffuseColor.rgb = propBark(diffuseColor.rgb, treePosition, treeWidth, vPropTreeSurface);
      }
    `);
    seasonPatch?.(shader, true);
    patchCrownGeometry(shader, true, undefined, time, atlas);
  };
  if (seasonPatch) material.customProgramCacheKey = () => 'prop.seasonal-crown';
  return material;
}
