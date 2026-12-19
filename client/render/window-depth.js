// Keep the ray and lighting arithmetic outside the large facade generator.
// It exports only the already resolved rectangular opening in metres.
const patched = new WeakSet();
const signature = 'BldSurface bldFacade() {';
const call = 'bldModern(bldFacade())';
const apertureShade = 'result.color = mix(result.color, jamb, paintedReveal);';

const inputs = /* glsl */ `
#ifndef BLD_MATERIAL_MAPS
uniform vec3 uBldSunDir;
uniform float uBldSunIntensity;
#endif
vec4 renderWindowRect = vec4(0.0);
vec4 renderWindowInfo = vec4(0.0);
vec3 renderWindowStone = vec3(0.0);

float renderWindowEdge(float gap, float pixelWidth) {
  return clamp(0.5 + gap / pixelWidth, 0.0, 1.0);
}

BldSurface renderWindowDepth(BldSurface bld, vec3 eye, vec3 outward) {
  float range2 = dot(eye, eye);
  // One coherent gate for the pane and its border. The analytic masks below
  // select the lit return, head, sill and shadow without per-face branches.
  if (renderWindowInfo.x <= 0.001 || range2 >= 8100.0) return bld;

  vec3 up = viewMatrix[1].xyz;
  vec3 right = normalize(cross(up, outward));
  vec2 opening = renderWindowRect.zw;
  float wallDepth = renderWindowInfo.y;
  float pixelWidth = renderWindowInfo.z;
  float seed = renderWindowInfo.w;

  float viewNormal = max(0.27 * sqrt(range2), dot(eye, outward));
  vec2 back = renderWindowRect.xy - vec2(dot(eye, right), dot(eye, up)) * (wallDepth / viewNormal);
  vec2 gap = opening - abs(back);
  vec2 returnInset = min(0.43 * opening, vec2(0.11, 0.128));
  float side = renderWindowEdge(returnInset.x - gap.x, pixelWidth);
  float horizontal = renderWindowEdge(returnInset.y - gap.y, pixelWidth);
  float head = horizontal * step(0.0, back.y);
  float sill = horizontal - head;

  // If the ray from the sash to the sun misses the entrance, a jamb or
  // the head blocks direct sunlight. The shadow span is in world metres.
  vec3 sun = mat3(viewMatrix)*uBldSunDir;
  float incidence = dot(sun, outward);
  vec2 sunlight = vec2(dot(sun, right), dot(sun, up));
  vec2 sunShift = sunlight * (wallDepth / max(0.21, incidence));
  vec2 sunGap = opening - abs(back + sunShift);
  float sunOpen = renderWindowEdge(min(sunGap.x, sunGap.y), pixelWidth + 0.035);
  float direct = smoothstep(0.05, 0.38, incidence) * clamp(uBldSunIntensity, 0.0, 1.0);
  // The head still blocks the bright upper sky on the shaded side of a block.
  // This penumbra is tied to the same depth as the direct ray, with a tighter
  // falloff where the jamb already screens the sky.
  float skyReach = wallDepth * mix(1.5, 0.80, clamp(abs(back.x) / opening.x, 0.0, 1.0));
  float skyShadow = renderWindowEdge(skyReach - (opening.y - back.y), pixelWidth + 0.07);
  float shadow = max(0.83 * direct * (1.0 - sunOpen), 0.62 * skyShadow);

  // Paint and mullions retain the source colour. Glass darkens toward the
  // deeper part of the room and a seeded fabric band interrupts some panes.
  float glazing = smoothstep(0.06, 0.75, bld.glazing);
  float vertical = clamp(0.5 + 0.5 * back.y / opening.y, 0.0, 1.0);
  float blind = step(0.50, seed) * smoothstep(0.55 + 0.22 * seed, 0.78 + 0.18 * seed, vertical);
  float facing = clamp(dot(eye, outward) * inversesqrt(range2), 0.0, 1.0);
  float glint = (1.0 - facing) * (1.0 - facing);
  vec3 room = bld.color * mix(0.20 + 0.22 * seed, 0.61, vertical);
  room = mix(room, vec3(0.19, 0.16, 0.13) * mix(0.20, 1.0, 1.0 - uNight), 0.72 * blind);
  room += (1.0 - uNight) * glint * vec3(0.048, 0.073, 0.096);
  #ifdef BLD_GLAZING
    // The glazing tier has already drawn the sash, its curtains and the room.
    vec3 sash = bld.color * (1.0 - shadow);
  #else
    vec3 sash = mix(bld.color * 0.82, room, glazing) * (1.0 - shadow);
  #endif

  float sunOnJamb = clamp(-sign(back.x) * sunlight.x, 0.0, 1.0);
  float jambLight = 0.63 + 0.54 * direct * sunOnJamb;
  vec3 reveal = renderWindowStone * mix(jambLight, 0.37 + 0.55 * sill, horizontal);
  float band = max(side, max(head, sill * 0.69));
  float distanceFade = 1.0 - smoothstep(3600.0, 8100.0, range2);
  float weight = renderWindowInfo.x * distanceFade;
  bld.color = mix(bld.color, mix(sash, reveal, band), weight);
  bld.glazing *= 1.0 - band * weight;
  bld.emission *= 1.0 - band * weight;
  return bld;
}
`;

const gather = /* glsl */ `
  // Leave physical reveals, curved openings, public entrances and specialty
  // shop glazing to Buildings. The material itself has no per-style variant.
  float renderWindowMask = float(!entry && !shop && !arcade && !utility && !church &&
    windowStyle.w != 1.0 && (profileWord & 16384) == 0);
  renderWindowRect = vec4(center * baySize, halfSize * baySize);
  renderWindowInfo = vec4(aperture * renderWindowMask, clamp(street.y * 1.4, 0.12, 0.25),
    max(0.018, max(footprint.x, footprint.y)), randomness);
  renderWindowStone = mix(paint, surroundStone, 0.22) * bldNightAlbedo(uNight);
`;

export function applyWindowDepth(shader) {
  const fragment = shader.fragmentShader;
  if (![signature, call, apertureShade].every(part => fragment.includes(part))) return false;
  shader.fragmentShader = fragment
    .replace(signature, inputs + signature)
    .replace(call, 'renderWindowDepth(bldModern(bldFacade()), vViewPosition, normalize(vNormal))')
    .replace(apertureShade, apertureShade + gather);
  return true;
}

export function patchWindowDepth(material) {
  if (material?.name !== 'bld.facade' || patched.has(material)) return false;
  patched.add(material);
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey?.();
  material.onBeforeCompile = function (shader, renderer) {
    compile?.call(this, shader, renderer);
    applyWindowDepth(shader);
  };
  material.customProgramCacheKey = () => `${key ?? ''}|window-depth`;
  material.needsUpdate = true;
  return true;
}
