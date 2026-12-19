// Add view-dependent depth to the existing generic facade aperture.
// The source hook is applied after Buildings generates its shader and before
// the renderer registers the material with the cascade cache.
const signature = 'BldSurface bldFacade() {';
const call = 'bldModern(bldFacade())';
const apertureShade = 'result.color = mix(result.color, jamb, paintedReveal);';
const glazingEnd = '(1.0 - rail) * (1.0 - roller) * (entry && !suburbanBlock ? 0.0 : 1.0);';

const depthFunctions = /* glsl */ `
#ifndef BLD_MATERIAL_MAPS
uniform vec3 uBldSunDir;
uniform float uBldSunIntensity;
#endif

vec2 facadeRaySlope(vec3 ray, vec3 right, vec3 up, vec3 outward) {
  return vec2(dot(ray, right), dot(ray, up)) / max(0.27, dot(ray, outward));
}
`;

const depthShading = /* glsl */ `
  // The physically modelled window backs and curved or specialised openings
  // already define their own silhouette and trim.
  float windowRecessWeight = 0.0;
  float windowRecessGlass = 0.0;
  float windowRangeSquared = dot(windowEye, windowEye);
  if (windowRangeSquared < 3364.0 && aperture > 0.001 && !entry && !shop && !arcade &&
      !utility && !church && windowStyle.w != 1.0 && enclosure < 0.5 &&
      (profileWord & 16384) == 0) {
    windowRecessWeight = (1.0 - smoothstep(1296.0, 3364.0, windowRangeSquared)) *
      (1.0 - smoothstep(0.065, 0.15, max(footprint.x, footprint.y)));
    if (windowRecessWeight > 0.0) {
      vec3 outward = normalize(windowPlane);
      vec3 up = normalize(viewMatrix[1].xyz);
      vec3 right = normalize(cross(up, outward));
      vec3 eye = normalize(windowEye);
      vec2 slope = facadeRaySlope(eye, right, up, outward);
      float recessDepth = clamp(street.y * 1.4, 0.12, 0.25);
      vec2 halfMetres = halfSize * baySize;
      vec2 mouth = center * baySize;
      vec2 back = mouth - slope * recessDepth;
      vec2 blur = max(footprint, vec2(0.012));
      float backMask = bldBox(back, halfMetres, blur);

      // Compare the sides reached by the eye ray. The sky lights the upper
      // surface of the sill and leaves the underside of the head darker.
      vec2 edge = abs(back) - halfMetres;
      float verticalReturn = smoothstep(-blur.y, blur.y, edge.y - edge.x);
      float bottom = 1.0 - step(0.0, back.y);
      float revealLight = mix(0.52, mix(0.30, 0.82, bottom), verticalReturn);
      vec3 revealTone = mix(jambTrim, surroundStone, 0.37) * revealLight;

      vec3 sun = mat3(viewMatrix)*uBldSunDir;
      vec2 sunlightMouth = back + recessDepth * facadeRaySlope(sun, right, up, outward);
      float direct = smoothstep(0.03, 0.35, dot(sun, outward)) *
        clamp(uBldSunIntensity, 0.0, 1.0);
      float sunVisible = bldBox(sunlightMouth, halfMetres, blur + vec2(0.026));
      float headShade = bldLess(halfMetres.y - back.y, 0.10, blur.y);
      float occluded = max(0.22 * headShade, direct * (1.0 - sunVisible));
      revealTone *= 1.0 + direct * 0.16 * verticalReturn * bottom;

      // A room immediately behind the glass has a second, deeper projection.
      // Clamp its edges so a slanting view never shows the neighbouring bay.
      vec2 room = (back - slope * 0.52) / max(halfMetres, vec2(0.16));
      float roomEdge = smoothstep(0.65, 1.27, max(abs(room.x), abs(room.y)));
      float curtain = smoothstep(0.43, 0.66, room.y) * (1.0 - roomEdge) *
        smoothstep(0.34, 0.62, randomness);
      vec3 interior = mix(glazing * (0.65 - 0.25 * roomEdge), vec3(0.143, 0.120, 0.093), 0.63 * curtain);
      float fresnel = 1.0 - clamp(dot(eye, outward), 0.0, 1.0);
      vec3 reflected = reflect(-eye, outward);
      float reflectedSky = smoothstep(-0.2, 0.38, dot(reflected, up));
      vec3 reflection = mix(vec3(0.073, 0.080, 0.076), vec3(0.18, 0.24, 0.29), reflectedSky);
      vec3 paneTone = mix(interior, reflection, 0.10 + 0.53 * fresnel * fresnel);
      vec2 sashUV = back / baySize;
      float bar = windowStyle.w == 2.0 ? 0.42 : 1.0;
      float crossbar = windowStyle.w == 4.0 ? 0.25 : 0.78;
      float sashMask = max(bar * bldOpeningLine(sashUV.x, 0.022, px.x, openingSpan.x),
        crossbar * bldOpeningLine(sashUV.y - halfSize.y * 0.28, 0.017, px.y, openingSpan.y));
      if (sash) sashMask = bldTownSash(sashUV, openingSpan, px, baySize, !alentejoTown && randomness > 0.42);
      vec3 backTone = mix(paneTone, frame * 0.81, sashMask);
      backTone = mix(backTone, frame * 0.32, grille);
      backTone = mix(backTone, slattedColor * 0.78, roller);
      backTone *= 1.0 - 0.54 * occluded;
      result.color = mix(result.color, mix(revealTone, backTone, backMask), aperture * windowRecessWeight);
      windowRecessGlass = aperture * backMask * (1.0 - sashMask);
    }
  }
`;

export function applyWindowDepth(shader) {
  const fragment = shader.fragmentShader;
  if (![signature, call, apertureShade, glazingEnd].every(part => fragment.includes(part))) return false;
  shader.fragmentShader = fragment
    .replace(signature, depthFunctions + 'BldSurface bldFacade(vec3 windowEye, vec3 windowPlane) {')
    .replace(call, 'bldModern(bldFacade(vViewPosition, vNormal))')
    .replace(apertureShade, apertureShade + depthShading)
    .replace(glazingEnd, glazingEnd + `
  result.glazing = mix(result.glazing, windowRecessGlass * (1.0 - grille) *
    (1.0 - rail) * (1.0 - roller), windowRecessWeight);
`);
  return true;
}
