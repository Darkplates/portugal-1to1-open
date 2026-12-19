// Mirror-coated curtain walls on High and Ultra. Each pane is a slightly
// out-of-true mirror of the sky and, through the reflections pass, of the
// real street wherever that is on screen. Low and Medium keep the satin
// glass they always had: nothing here is compiled for them.

export const CURTAIN_MIRROR = Object.freeze({
  // Normal-incidence reflectance of a coated pane and its micro-roughness.
  f0: 0.44, roughness: 0.055,
  // Roughness that stands in for the pane tilts once they are too small to resolve. It stays low enough
  // for the clouds of the reflection environment to keep their shapes on a distant tower.
  farRoughness: 0.07,
  // Share of the dark glass body left under the coating.
  body: 0.38,
  // Largest tilt of a pane in its frame, in radians.
  tilt: 0.011,
});

const f = value => value.toFixed(3);

// Globals written by the curtain branch of bldFacade.
export const curtainMirrorPars = /* glsl */ `
#ifdef BLD_CURTAIN_MIRROR
uniform vec3 uBldGlazeSunDir;
uniform vec3 uBldGlazeSunColor;
uniform float uBldGlazeSunIntensity;
uniform vec3 uBldGlazeSky;
uniform float uBldGlazeDeck;
// Height of the fragment above the street and the building's seed.
vec2 bldCurtainSite = vec2(0.0);
// Two hashes of the pane and how well its tilt resolves on screen.
vec3 bldCurtainPane = vec3(0.5, 0.5, 0.0);
vec3 bldCurtainTint = vec3(1.0);
// 1 on a coated tower pane, 0 on shop glass and anything else that shares the material.
float bldCurtainCoat = 0.0;

// Radiance along a world-space mirror ray that leaves a pane into a schematic
// city: sky above a skyline of plastered fronts some way across, street and
// tree tops below. Stands in wherever the real street is not on screen.
vec3 bldCurtainCity(vec3 ray, vec3 sky, vec2 site) {
  float seed = site.y;
  float level = max(length(ray.xz), 1e-3);
  float azimuth = atan(ray.z, ray.x);
  float cell = floor(azimuth * 7.0 + seed * 19.0);
  float h1 = bldHash(vec2(cell, seed * 31.0 + 4.0));
  float h2 = bldHash(vec2(cell + 17.0, seed * 13.0 + 1.0));
  float across = mix(24.0, 58.0, h2);
  // Now and then a side street opens: nothing stands there.
  float top = mix(9.0, 27.0, h1) * step(0.11, h2);
  float hitY = site.x + ray.y / level * across;

  vec3 beam = uBldGlazeSunColor * (uBldGlazeSunIntensity * 0.3183);
  vec3 fill = mix(uBldGlazeSky, vec3(dot(uBldGlazeSky, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.06, 1.0, 0.90), 0.5) * 0.70;
  // The fronts across the way face back toward the pane.
  float lit = max(dot(-vec3(ray.x, 0.0, ray.z) / level, uBldGlazeSunDir), 0.0) * step(0.0, uBldGlazeSunDir.y);
  vec3 tone = mix(mix(vec3(0.80, 0.76, 0.68), vec3(0.74, 0.60, 0.42), smoothstep(0.35, 0.60, h1)),
    mix(vec3(0.70, 0.52, 0.46), vec3(0.60, 0.66, 0.70), step(0.86, h1)), step(0.70, h1));
  vec2 bay = vec2(azimuth * across / 2.7 + h2 * 3.0, hitY / 3.05);
  vec2 open = abs(fract(bay) - vec2(0.5, 0.56));
  vec2 grain = fwidth(bay);
  float hole = (1.0 - smoothstep(0.16, 0.24, open.x)) * (1.0 - smoothstep(0.22, 0.30, open.y)) *
    (1.0 - smoothstep(0.22, 0.55, max(grain.x, grain.y)));
  vec3 wall = tone * (1.0 - 0.20 * hole) * (beam * lit + fill);
  wall += hole * step(0.70, bldHash(floor(bay) + seed * 7.0)) * uNight * vec3(0.52, 0.31, 0.14);
  vec3 street = mix(vec3(0.19, 0.20, 0.20), vec3(0.16, 0.24, 0.13), step(0.55, h1)) *
    (beam * max(uBldGlazeSunDir.y, 0.0) * 0.7 + fill * 1.1);
  // Above the fronts a rising ray meets the sky. A falling one, from a pane high on a tower, would land on the
  // roofs of the city: the sky image handed in is already folded over the horizon for it (see the reflection
  // hook), and only a steep ray takes on the warm tone of the roofs.
  float fall = max(-ray.y / level, 0.0);
  vec3 roofs = vec3(0.60, 0.47, 0.40) * (beam * max(uBldGlazeSunDir.y, 0.0) * 0.9 + fill * 1.3);
  vec3 above = mix(sky, roofs, smoothstep(0.25, 1.1, fall) * 0.55);
  // The skyline is a clean edge close by and a soft one on a tower too far away to resolve its panes.
  float edge = mix(6.0, 0.25, bldCurtainPane.z);
  vec3 scene = mix(wall, above, smoothstep(top - edge, top + edge, hitY));
  return mix(street, scene, smoothstep(-0.3, 0.3, hitY));
}
#endif
`;

// Inside the curtain branch, once `unit`, `glass` and `visibility` exist.
export const curtainMirrorPane = /* glsl */ `
#ifdef BLD_CURTAIN_MIRROR
    bldCurtainPane = vec3(bldHash(unit + seed * 17.0), bldHash(unit.yx * 1.7 + seed * 29.0 + 3.7), visibility);
    bldCurtainCoat = 1.0;
    bldCurtainSite = vec2(max(v, 0.0), seed);
    // One coating per building: silver blue for most, sea green, bronze or a neutral grey for the rest, each with a
    // trace of the glass colour under it. Panes of one batch differ a little in how much they return.
    float bldCoatPick = bldHash(vec2(seed * 61.7, 9.3));
    vec3 bldCoat = bldCoatPick < 0.50 ? vec3(0.80, 0.90, 1.0) : bldCoatPick < 0.70 ? vec3(0.78, 1.0, 0.90) :
      bldCoatPick < 0.85 ? vec3(1.0, 0.84, 0.62) : vec3(0.90, 0.92, 0.94);
    bldCurtainTint = mix(bldCoat, glass / max(max(glass.r, glass.g), max(glass.b, 1e-3)), 0.30) *
      mix(0.93, 1.05, bldHash(unit * 0.37 + seed * 43.0)) * mix(0.82, 1.18, bldHash(vec2(seed * 23.9, 5.1)));
    result.color = mix(result.color, result.color * bldCoat, result.glazing);
#endif
`;

// After normal_fragment_maps: every pane leans its own way.
export const curtainMirrorNormal = /* glsl */ `
#ifdef BLD_CURTAIN_MIRROR
{
  vec3 bldPaneUp = viewMatrix[1].xyz;
  vec3 bldPaneSide = cross(bldPaneUp, normal);
  float bldPaneFlat = dot(bldPaneSide, bldPaneSide);
  if (bldPaneFlat > 1e-4) {
    vec2 bldLean = (bldCurtainPane.xy - 0.5) * ${f(2 * CURTAIN_MIRROR.tilt)} * bldCurtainPane.z * clamp(bld.glazing, 0.0, 1.0) * bldCurtainCoat;
    normal = normalize(normal + bldPaneSide * inversesqrt(bldPaneFlat) * bldLean.x + bldPaneUp * bldLean.y);
  }
}
#endif
`;

// After lights_physical_fragment and the look's own glass hook.
export const curtainMirrorSurface = /* glsl */ `
#ifdef BLD_CURTAIN_MIRROR
{
  float bldPane = clamp(bld.glazing, 0.0, 1.0) * bldCurtainCoat;
  material.roughness = mix(material.roughness, mix(${f(CURTAIN_MIRROR.farRoughness)}, ${f(CURTAIN_MIRROR.roughness)}, bldCurtainPane.z), bldPane);
  material.specularColor = mix(material.specularColor, ${f(CURTAIN_MIRROR.f0)} * bldCurtainTint, bldPane);
  material.specularF90 = mix(material.specularF90, 1.0, bldPane);
  material.diffuseColor *= mix(1.0, ${f(CURTAIN_MIRROR.body)}, bldPane);
}
#endif
`;

// Before lights_fragment_end: the pane's image of the sky at its true
// radiance over a schematic city (see bldCurtainCity).
export const curtainMirrorReflection = /* glsl */ `
#if defined( BLD_CURTAIN_MIRROR ) && defined( RE_IndirectSpecular )
{
  float bldPane = clamp(bld.glazing, 0.0, 1.0) * bldCurtainCoat;
  if (bldPane > 0.004) {
    vec3 bldRay = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
    vec3 bldImage = uBldGlazeSky * 1.5;
    #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE_UV )
      // A vertical pane seen from its own height returns the pale band at the horizon, and from above the city
      // under it, which the sky cube does not hold. Lean the sample up into the sky instead, and fold a falling
      // ray over the horizon, so that a tower carries the clouds from the street, a roof terrace and the air.
      float bldLift = 0.22 + abs(bldRay.y) * (bldRay.y >= 0.0 ? 0.90 : 0.45);
      vec3 bldSkyRay = normalize(vec3(bldRay.x, bldLift, bldRay.z));
      bldImage = textureCubeUV(envMap, envMapRotation * bldSkyRay, material.roughness).rgb * (1.0 - uBldGlazeDeck);
    #endif
    // The real surroundings where the probe holds them, the schematic city elsewhere.
    vec3 bldSeen = uBldGlazeProbeAt.w > 0.5 ?
      bldGlazeProbe(reflect(-geometryViewDir, geometryNormal), geometryNormal, vViewPosition) :
      bldCurtainCity(bldRay, bldImage, bldCurtainSite);
    radiance = mix(radiance, bldSeen, bldPane);
  }
}
#endif
`;

// Before opaque_fragment: a pane leaves the roughness ramp that feeds the
// reflections pass, which would otherwise add its image on top of this one.
export const curtainMirrorOpaque = /* glsl */ `
#ifdef BLD_CURTAIN_MIRROR
  material.roughness = mix(material.roughness, 1.0, clamp(bld.glazing, 0.0, 1.0) * bldCurtainCoat);
#endif
`;

// After opaque_fragment: the same marker window glass writes (see
// glazingMirror), so that the reflections pass swaps the pane's sky image for
// the real street where its mirror ray lands on screen.
export const curtainMirrorMarker = /* glsl */ `
#if defined( BLD_CURTAIN_MIRROR ) && defined( LOOK_GLOSS ) && defined( OPAQUE )
  if (uSsrOn > 0.5 && clamp(bld.glazing, 0.0, 1.0) * bldCurtainCoat > 0.5) {
    const vec3 bldPaneLuma = vec3(0.2126, 0.7152, 0.0722);
    float bldPaneMirrored = dot(reflectedLight.indirectSpecular, bldPaneLuma) / max(dot(gl_FragColor.rgb, bldPaneLuma), 1e-4);
    gl_FragColor.a = -1.0 - clamp(bldPaneMirrored, 0.0, 1.0);
  }
#endif
`;
