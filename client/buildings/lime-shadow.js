import { MAT, STYLE } from '../../shared/enums.js';
import { SUBURBAN_STYLE_STRIDE } from './suburban-surfaces.js';

export const limeShadowGLSL = `
bool bldLimeGrazing(vec3 wallNormal, vec3 sun) {
  int material = int(vBldSurface.x + 0.5);
  int style = int(vBldIdentity.x + 0.5) % ${SUBURBAN_STYLE_STRIDE};
  if (material != ${MAT.PLASTER} || (style != ${STYLE.ALENTEJO_WHITE} &&
      style != ${STYLE.EVORA_HISTORIC} && style != ${STYLE.ALGARVE})) return false;
  float facing = dot(wallNormal, sun);
  // The generic slope clamp clips the correction on smooth vertical walls.
  // At almost parallel incidence the direct diffuse term is negligible.
  return facing >= 0.02 && facing < 0.08;
}

int bldLimeCascade(float depth, vec4 ends) {
  if (depth < ends.x) return 0;
  if (depth < ends.y) return 1;
  return depth < ends.z ? 2 : 3;
}

vec2 bldLimeSlope(vec3 wallNormal, vec3 sun, vec3 right, vec3 up) {
  return vec2(dot(wallNormal, right), dot(wallNormal, up)) / max(0.02, dot(wallNormal, sun));
}
`;

// Wrap the call site inserted by CascadedShadows. The function-like macro only
// expands in that chunk, so the preview also compiles with Three's stock lights.
export const limeShadowLights = `
#define BLD_LIME_CASCADE(p) bldLimeCascade(-(p).z, w13SliceEnds)
#define w13SunVisibility(p) (bldLimeGrazing(normal, w13SunView) && \\
  -(p).z < w13SliceEnds[w13CascadeCount - 1] ? \\
  w13Blend(BLD_LIME_CASCADE(p), (p), bldLimeSlope(normal, w13SunView, w13ShadowRightView, w13ShadowUpView), \\
    w13SliceFades[BLD_LIME_CASCADE(p)], w13SliceEnds[BLD_LIME_CASCADE(p)]) : w13SunVisibility(p))
#include <lights_fragment_begin>
#undef w13SunVisibility
#undef BLD_LIME_CASCADE
`;
