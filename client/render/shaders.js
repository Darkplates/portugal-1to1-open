import { BOUNCE as BOUNCE_GI, SCATTER, WIDE_AO } from './settings.js';

const glslFloat = value => Number.isInteger(value) ? `${value}.0` : String(value);

export const FULLSCREEN_VERTEX = /* glsl */`
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const HEADER = /* glsl */`
in vec2 vUv;
out vec4 fragColor;
const vec3 luma = vec3(0.2126, 0.7152, 0.0722);
`;

// Classify the IEEE exponent explicitly so ANGLE's fast-math backend cannot
// simplify away a NaN comparison.
const FINITE_FLOAT = /* glsl */`
bool finiteFloat(float value) {
  return (floatBitsToUint(value) & 0x7f800000u) != 0x7f800000u;
}
`;

const EXPOSURE_SAMPLE = FINITE_FLOAT + /* glsl */`
uniform sampler2D tExposure;
uniform float uExposureEV;
uniform bool uAutoExposure;
float readExposure(sampler2D source) {
  float ev = texelFetch(source, ivec2(0), 0).r;
  return finiteFloat(ev) ? clamp(ev, -3.0, 2.5) : 0.0;
}
float displayExposure() {
  return uExposureEV + (uAutoExposure ? readExposure(tExposure) : 0.0);
}
`;

const DEPTH = /* glsl */`
uniform sampler2D tDepth;
uniform mat4 uInverseProjection;
uniform vec2 uPixel;
vec3 viewPosition(vec2 uv, float depth) {
  vec4 p = uInverseProjection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  return p.xyz / max(p.w, 1e-8);
}
vec3 sampleView(vec2 uv) { return viewPosition(uv, texture(tDepth, uv).r); }
`;

const OCCLUSION_DEPTH = /* glsl */`
uniform highp sampler2D tDepth;
uniform mat4 uInverseProjection;
uniform vec2 uPixel;
uniform vec2 uNearFar;
uniform bool uOrthographic;

ivec2 depthCoord(vec2 uv) {
  return clamp(ivec2(uv / uPixel), ivec2(0), textureSize(tDepth, 0) - 1);
}
float depthAt(ivec2 coord) { return texelFetch(tDepth, coord, 0).r; }
float viewDistance(float depth) {
  if (uOrthographic) return mix(uNearFar.x, uNearFar.y, depth);
  // Avoid subtracting the two large inverse-projection terms near the far plane.
  return 1.0 / ((1.0 - depth) / uNearFar.x + depth / uNearFar.y);
}
vec3 positionAt(ivec2 coord, float distance) {
  // A depth texel describes the ray through that texel's centre.
  vec2 ndc = (vec2(coord) + 0.5) * uPixel * 2.0 - 1.0;
  vec2 xy = (uInverseProjection * vec4(ndc, 0.0, 1.0)).xy;
  return vec3(xy * (uOrthographic ? 1.0 : distance), -distance);
}
`;


const AO_NORMAL = /* glsl */ `
vec2 aoOctSign(vec2 n) { return step(vec2(0.0), n) * 2.0 - 1.0; }
vec2 encodeAONormal(vec3 n) {
  n /= max(abs(n.x) + abs(n.y) + abs(n.z), 1e-5);
  vec2 folded = (1.0 - abs(n.yx)) * aoOctSign(n.xy);
  return mix(folded, n.xy, step(0.0, n.z)) * 0.5 + 0.5;
}
vec3 decodeAONormal(vec2 code) {
  vec2 f = code * 2.0 - 1.0;
  vec3 n = vec3(f, 1.0 - abs(f.x) - abs(f.y));
  n.xy -= max(-n.z, 0.0) * aoOctSign(n.xy);
  return normalize(n);
}
`;

export const BLUR_OCCLUSION = HEADER + OCCLUSION_DEPTH + AO_NORMAL + /* glsl */ `
uniform sampler2D tAO;

// Symmetric 13-tap tent in low-resolution AO texels. The tangent plane
// keeps valid taps on oblique walls while rejecting depth discontinuities.
const ivec2 blurOffsets[12] = ivec2[12](
  ivec2(-1,0), ivec2(1,0), ivec2(0,-1), ivec2(0,1),
  ivec2(-1,-1), ivec2(1,-1), ivec2(-1,1), ivec2(1,1),
  ivec2(-2,0), ivec2(2,0), ivec2(0,-2), ivec2(0,2)
);

void main() {
  ivec2 size = textureSize(tAO, 0);
  ivec2 center = clamp(ivec2(vUv * vec2(size)), ivec2(0), size - 1);
  ivec2 pixel = depthCoord((vec2(center) + 0.5) / vec2(size));
  float depth = depthAt(pixel);
  float distance = viewDistance(depth);
  if (depth >= 1.0 || distance >= 145.0) { fragColor = vec4(0.0); return; }

  vec4 raw = texelFetch(tAO, center, 0);
  vec3 normal = decodeAONormal(raw.ba);
  vec3 p = positionAt(pixel, distance);
  vec2 sum = raw.rg * 4.0;
  float total = 4.0;
  for (int i = 0; i < 12; i++) {
    ivec2 coord = clamp(center + blurOffsets[i], ivec2(0), size - 1);
    ivec2 tap = depthCoord((vec2(coord) + 0.5) / vec2(size));
    float sampleDepth = depthAt(tap);
    if (sampleDepth >= 1.0) continue;
    vec3 delta = positionAt(tap, viewDistance(sampleDepth)) - p;
    // The metre guard also rejects unrelated coplanar pieces behind a gap.
    float planeGap = abs(dot(normal, delta));
    float plane = 1.0 - smoothstep(0.035 + distance * 0.0015, 0.12 + distance * 0.003, planeGap);
    float reach = 1.0 - smoothstep(0.32, 0.62, length(delta));
    vec4 sampleAO = texelFetch(tAO, coord, 0);
    float aligned = smoothstep(0.65, 0.94, dot(normal, decodeAONormal(sampleAO.ba)));
    float spatial = i < 4 ? 3.0 : i < 8 ? 2.0 : 1.0;
    float weight = spatial * plane * reach * aligned;
    sum += sampleAO.rg * weight;
    total += weight;
  }
  fragColor = vec4(sum / total, raw.ba);
}
`;

export const OCCLUSION = HEADER + OCCLUSION_DEPTH + AO_NORMAL + /* glsl */`
uniform mat4 uProjection;
uniform vec3 uSunView;
uniform int uSamples;
uniform int uContactSteps;
uniform vec2 uSurfaceScale;

// 1 when the three taps of one side lie on a plane (second difference within depth noise), 0 when they do not.
float tangentFlatness(float secondDifference, float slope) {
  float tolerance = 2.0 * max(2.4e-7, 0.06 * abs(slope));
  return 1.0 - smoothstep(tolerance, 3.0 * tolerance, abs(secondDifference));
}
// Sine of the angle between the side tangent and the offset to the far tap of the other side.
float tangentBend(vec3 side, vec3 reach) {
  vec3 along = side / max(length(side), 1e-9);
  return length(reach - along * dot(reach, along)) / max(length(reach), 1e-9);
}

vec3 surfaceTangent(ivec2 center, ivec2 axis, float depth, vec3 p, out float planar) {
  ivec2 hi = textureSize(tDepth, 0) - 1;
  // A wider baseline reduces depth-quantisation error at grazing angles.
  ivec2 a = max(center - 2 * axis, ivec2(0));
  ivec2 b = min(center + 2 * axis, hi);
  float da = depthAt(a), db = depthAt(b);
  vec3 before = p - positionAt(a, viewDistance(da));
  vec3 after = positionAt(b, viewDistance(db)) - p;
  planar = 1.0;
  if (a == center) return after;
  if (b == center) return before;
  // Window depth is affine across a projected plane, even in perspective.
  float left = (depth - da) / float(dot(vec2(center - a), vec2(axis)));
  float right = (db - depth) / float(dot(vec2(b - center), vec2(axis)));
  float gradient = max(abs(left), abs(right));
  float tolerance = max(2.4e-7, 0.06 * gradient);
  float error = abs(left - right);
  planar = 1.0 - smoothstep(tolerance, 3.0 * tolerance, error);
  if (error <= tolerance) return before + after;
  bool useBefore = abs(left) < abs(right);
  // A slope change well beyond depth noise is a depth jump or a fold between two faceted triangles. A shallow
  // fold keeps a flat surface that is continuous with the centre on at least one side, so that side is still a
  // valid tangent and the AO stays. Without this every mesh edge was a pixel-wide AO hole. A depth jump has no
  // continuous side and a right-angle corner bends too far, so silhouettes and wall feet keep the old rule.
  if (error > 3.0 * tolerance) {
    float flatBefore = tangentFlatness(depth - 2.0 * depthAt(center - axis) + da, left);
    float flatAfter = tangentFlatness(db - 2.0 * depthAt(center + axis) + depth, right);
    float bendBefore = tangentBend(before, after);
    float bendAfter = tangentBend(after, -before);
    if (abs(flatBefore - flatAfter) > 0.5) {
      bool preferBefore = flatBefore > flatAfter;
      if ((preferBefore ? bendBefore : bendAfter) < 0.7) useBefore = preferBefore;
    }
    float support = useBefore ? flatBefore * (1.0 - smoothstep(0.55, 0.85, bendBefore))
      : flatAfter * (1.0 - smoothstep(0.55, 0.85, bendAfter));
    planar = max(planar, support * smoothstep(3.0 * tolerance, 6.0 * tolerance, error));
  }
  return useBefore ? before : after;
}

// Every quality tier samples all four quadrants at contact distance.
const vec2 AO_DISK[18] = vec2[18](
  vec2(.43,0), vec2(0,.43), vec2(-.43,0), vec2(0,-.43),
  vec2(.57,.57), vec2(-.57,.57), vec2(-.57,-.57), vec2(.57,-.57),
  vec2(.69,0), vec2(0,.69), vec2(-.69,0), vec2(0,-.69),
  vec2(.92,.33), vec2(.16,.97), vec2(-.76,.62),
  vec2(-.92,-.33), vec2(-.16,-.97), vec2(.76,-.62)
);

float ambientObscurance(vec2 center, vec3 p, vec3 n) {
  if (uSamples == 0) return 0.0;
  const float radius = 1.50;
  vec2 projected = uSurfaceScale * radius / (uOrthographic ? 1.0 : max(-p.z, 1.0));
  float phase = fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)) * 52.9829189);
  float angle = phase * 6.28318531;
  float c = cos(angle), s = sin(angle);
  mat2 rotate = mat2(c, s, -s, c);
  float obscurance = 0.0;
  float strongestContact = 0.0;
  float corroboration = 0.0;
  for (int i = 0; i < 18; i++) {
    if (i >= uSamples) break;
    vec2 uv = center + projected * (rotate * AO_DISK[i]);
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) continue;
    ivec2 coord = depthCoord(uv);
    float depth = depthAt(coord);
    if (depth >= 1.0) continue;
    vec3 delta = positionAt(coord, viewDistance(depth)) - p;
    float distance2 = dot(delta, delta);
    float falloff = max(1.0 - distance2 / (radius * radius), 0.0);
    float abovePlane = dot(n, delta);
    // Reject shallow trim and grazing depth errors. Real wall-foot and
    // slab contacts rise well above this normal-relative tangent cone.
    float support = abovePlane - (0.13 + 0.13 * sqrt(distance2));
    float hit = max(support, 0.0) * inversesqrt(distance2 + 0.04) * falloff;
    corroboration += smoothstep(0.0, 0.12, support) * smoothstep(0.0, 0.24, falloff);
    obscurance += hit;
    strongestContact = max(strongestContact, hit * falloff);
  }
  // A near wall can occupy only a few of the disk taps. Reinforce its
  // closest contribution so a grazing foot retains continuous contact.
  return min(0.74, 34.0 * obscurance / float(uSamples) + 0.38 * strongestContact) *
    smoothstep(0.52, 1.6, corroboration);
}

float contactOcclusion(vec3 p, vec3 n) {
  if (uContactSteps == 0 || dot(n, uSunView) < 0.08) return 0.0;
  for (int i = 1; i <= 12; i++) {
    if (i > uContactSteps) break;
    float fraction = float(i) / float(uContactSteps);
    vec3 ray = p + n * 0.035 + uSunView * (0.03 + 1.25 * fraction * fraction);
    vec4 clip = uProjection * vec4(ray, 1.0);
    if (clip.w <= 0.0) break;
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
    float separation = -viewDistance(depthAt(depthCoord(uv))) - ray.z;
    if (separation > 0.02 && separation < 0.12 + fraction * 0.08) return 0.48 * (1.0 - fraction * 0.65);
  }
  return 0.0;
}

void main() {
  ivec2 coord = depthCoord(vUv);
  float depth = depthAt(coord);
  float distance = viewDistance(depth);
  if (depth >= 1.0 || distance >= 145.0) { fragColor = vec4(0.0); return; }
  vec3 p = positionAt(coord, distance);
  float planeX, planeY;
  vec3 x = surfaceTangent(coord, ivec2(1, 0), depth, p, planeX);
  vec3 y = surfaceTangent(coord, ivec2(0, 1), depth, p, planeY);
  vec3 n = cross(x, y);
  n /= max(length(n), 1e-9);
  float fade = 1.0 - smoothstep(85.0, 145.0, distance);
  vec2 center = (vec2(coord) + 0.5) * uPixel;
  fragColor = vec4(ambientObscurance(center, p, n) * fade * planeX * planeY, contactOcclusion(p, n) * fade, encodeAONormal(n));
}
`;

export const APPLY_OCCLUSION = HEADER + OCCLUSION_DEPTH + /* glsl */`
uniform sampler2D tColor;
uniform sampler2D tAO;
void main() {
  vec4 scene = texture(tColor, vUv);
  vec3 color = scene.rgb;
  float depth = depthAt(depthCoord(vUv));
  if (depth >= 1.0) { fragColor = vec4(color, 1.0); return; }
  float distance = viewDistance(depth);
  if (distance >= 145.0) { fragColor = vec4(color, 1.0); return; }
  ivec2 size = textureSize(tAO, 0);
  vec2 samplePosition = vUv * vec2(size) - 0.5;
  vec2 f = fract(samplePosition);
  ivec2 base = ivec2(floor(samplePosition));
  vec2 sum = vec2(0.0);
  float weightSum = 0.0;
  for (int y = 0; y < 2; y++) {
    for (int x = 0; x < 2; x++) {
      ivec2 coord = clamp(base + ivec2(x, y), ivec2(0), size - 1);
      vec2 uv = (vec2(coord) + 0.5) / vec2(size);
      float sampleDistance = viewDistance(depthAt(depthCoord(uv)));
      vec2 weight2 = mix(1.0 - f, f, vec2(float(x), float(y)));
      float gap = abs(distance - sampleDistance);
      float sameSurface = 1.0 - smoothstep(0.10 + distance * 0.008, 0.30 + distance * 0.014, gap);
      float weight = weight2.x * weight2.y * sameSurface;
      sum += texelFetch(tAO, coord, 0).rg * weight;
      weightSum += weight;
    }
  }
  vec2 darkness = sum / max(weightSum, 0.005);
  // Bright diffuse pavement still needs the wall contact cue. Attenuate
  // strongly emissive pixels while letting the display transform roll highlights.
  float diffuseWeight = 1.0 - 0.50 * smoothstep(0.85, 4.0, dot(color, luma));
  // A pane marks itself with an alpha below -1 while the reflections pass runs (glazingMirror in
  // buildings/glazing.js). It shows a mirror image, not diffuse light: contact occlusion from its own
  // frame and reveal would only print the disk's rotation pattern across the reflection.
  float pane = step(scene.a, -0.5);
  float obscurance = min(0.74, (0.83 * darkness.r + darkness.g) * diffuseWeight) * (1.0 - pane);
  fragColor = vec4(color * (1.0 - obscurance), 1.0);
}
`;

export const TEMPORAL = HEADER + DEPTH + /* glsl */`
uniform sampler2D tColor;
uniform sampler2D tHistory;
uniform mat4 uInverseViewProjection;
uniform mat4 uPreviousViewProjection;
uniform bool uHistoryValid;

void main() {
  vec3 current = texture(tColor, vUv).rgb;
  float depth = texture(tDepth, vUv).r;
  float distance = max(-viewPosition(vUv, depth).z, 0.0);
  fragColor = vec4(current, log2(1.0 + distance));
  if (!uHistoryValid || depth >= 1.0) return;
  vec4 world = uInverseViewProjection * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 previous = uPreviousViewProjection * vec4(world.xyz / world.w, 1.0);
  if (previous.w <= 0.0 || abs(previous.z) > previous.w) return;
  vec2 prevUv = previous.xy / previous.w * 0.5 + 0.5;
  if (any(lessThan(prevUv, uPixel)) || any(greaterThan(prevUv, 1.0 - uPixel))) return;
  ivec2 historyCoord = ivec2(prevUv * vec2(textureSize(tHistory, 0)));
  float previousDepth = texelFetch(tHistory, historyCoord, 0).a;
  float expectedDepth = log2(1.0 + previous.w);
  if (abs(previousDepth - expectedDepth) > 0.016 + 0.055 / (1.0 + previous.w)) return;

  vec3 lo = current;
  vec3 hi = current;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) continue;
      vec3 neighbor = texture(tColor, vUv + vec2(float(x), float(y)) * uPixel).rgb;
      lo = min(lo, neighbor);
      hi = max(hi, neighbor);
    }
  }
  vec3 old = clamp(texture(tHistory, prevUv).rgb, lo, hi);
  float motion = length((prevUv - vUv) / uPixel);
  float delta = abs(dot(old - current, luma)) / max(dot(hi, luma), 0.08);
  float weight = mix(0.91, 0.52, smoothstep(1.0, 20.0, motion)) * (1.0 - 0.55 * clamp(delta, 0.0, 1.0));
  fragColor.rgb = mix(current, old, weight);
}
`;

// Helpers shared by the screen-space reflection and bounce passes (they read the same depth layout).
const SCREEN_SPACE_COMMON = /* glsl */`
float interleavedNoise(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

ivec2 clampCoord(ivec2 c) { return clamp(c, ivec2(0), textureSize(tDepth, 0) - 1); }

vec3 viewAt(ivec2 c) {
  c = clampCoord(c);
  return positionAt(c, viewDistance(depthAt(c)));
}

// View-space normal from the depth buffer, taking the smaller one-sided difference per axis so silhouettes do not smear.
vec3 surfaceNormal(ivec2 c, vec3 p) {
  vec3 r = viewAt(c + ivec2(1, 0)), l = viewAt(c - ivec2(1, 0));
  vec3 u = viewAt(c + ivec2(0, 1)), d = viewAt(c - ivec2(0, 1));
  vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l;
  vec3 dy = abs(u.z - p.z) < abs(p.z - d.z) ? u - p : p - d;
  vec3 n = normalize(cross(dx, dy));
  return dot(n, p) > 0.0 ? -n : n;
}
`;

// scene.environment (PMREM cube-UV) lookup through three's cube_uv chunk; the CUBEUV_* defines come from the pipeline.
const ENVIRONMENT_SAMPLE = /* glsl */`
#include <cube_uv_reflection_fragment>
uniform sampler2D tEnvironment;
uniform bool uHasEnvironment;
uniform float uEnvironmentIntensity;
uniform mat3 uEnvironmentRotation;
uniform mat4 uCameraWorld;

vec3 environmentRadiance(vec3 viewDirection, float roughness) {
#ifdef ENVMAP_TYPE_CUBE_UV
  if (uHasEnvironment) {
    vec3 world = uEnvironmentRotation * normalize(mat3(uCameraWorld) * viewDirection);
    return textureCubeUV(tEnvironment, world, roughness).rgb * uEnvironmentIntensity;
  }
#endif
  return vec3(0.0);
}
`;

// Screen-space reflections (High and Ultra). Runs at `ssrScale` of the render size on the scene target.
//
//   tScene       HDR scene colour; alpha = 1 - reflectance (written by the standard-material chunk, see gloss.js)
//   tDepth       scene depth (same jittered projection as uProjection)
//   tHistory     previous frame's TAA output (scene-linear HDR, alpha = log2(1 + view distance))
//   tEnvironment scene.environment (PMREM cube-UV); the CUBEUV_* defines come from the pipeline
//
// Output (signed, half float): (hit - environment) * confidence * fresnel * reflectance * look weight, i.e. only what
// the image-based environment term did not already give the material. A miss writes 0.
//
// Window glass is the exception. Its material mirrors a schematic street, not the environment, and marks the pixel
// with alpha = -1 - share, share being how much of the pixel's light is that mirror image. For such a pixel the output
// is rgb = hit * pane Fresnel * confidence and alpha = confidence * share: the composite scales the pixel by
// 1 - alpha and adds rgb, which swaps the schematic image for the real one where the ray found it.
export const REFLECTIONS = HEADER + OCCLUSION_DEPTH + FINITE_FLOAT + SCREEN_SPACE_COMMON + ENVIRONMENT_SAMPLE + /* glsl */`
uniform sampler2D tScene;
uniform sampler2D tHistory;
uniform mat4 uProjection;
uniform mat4 uInverseViewProjection;
uniform mat4 uPreviousViewProjection;
uniform int uSteps;
uniform float uDistance;
uniform float uStrength;
uniform float uGlassF0;
uniform float uFrame;

struct Ray { vec2 uv0; vec2 duv; vec3 q0; vec3 dq; float k0; float dk; };

// Signed gap between the ray and the depth buffer at screen parameter s (view z, metres): negative when the ray is
// behind the surface. The interpolants are perspective correct: q = position / w and k = 1 / w are linear in screen
// space. Sky never blocks a ray.
float rayGap(Ray ray, float s, out ivec2 coord, out float sceneZ) {
  vec2 uv = ray.uv0 + ray.duv * s;
  coord = clampCoord(ivec2(uv / uPixel));
  float depth = depthAt(coord);
  float rayZ = (ray.q0.z + ray.dq.z * s) / (ray.k0 + ray.dk * s);
  sceneZ = -viewDistance(depth);
  return depth >= 1.0 ? 1.0e4 : rayZ - sceneZ;
}

void main() {
  fragColor = vec4(0.0);
  ivec2 coord = depthCoord(vUv);
  float depth = depthAt(coord);
  if (depth >= 1.0) return;
  float coded = texelFetch(tScene, coord, 0).a;
  bool glass = coded < -0.5;
  float reflectance = glass ? 1.0 : coded < 0.0 ? 0.0 : 1.0 - coded;
  if (reflectance < 0.02) return;
  float dist = viewDistance(depth);
  if (dist > uDistance * 3.0) return;

  vec3 p = positionAt(coord, dist);
  vec3 n = surfaceNormal(coord, p);
  vec3 v = normalize(p);
  float facing = dot(n, -v);
  // A depth normal nearly edge-on to the eye is unreliable (and Fresnel would be at its brightest).
  if (facing < 0.012) return;
  vec3 r = reflect(v, n);
  // Rays heading back to the camera can only find what is behind it, which the depth buffer never holds.
  float outward = 1.0 - smoothstep(0.15, 0.55, r.z);
  if (outward <= 0.0) return;

  float jitter = interleavedNoise(gl_FragCoord.xy + 5.588238 * uFrame);
  vec3 start = p + n * (0.03 + 0.002 * dist);
  float reach = uDistance * (1.0 - 0.15 * jitter);
  // Stop the segment in front of the near plane so both ends project.
  if (r.z > 0.0) reach = min(reach, max((-uNearFar.x * 1.2 - start.z) / r.z, 0.0));
  if (reach < 0.05) return;
  vec3 end = start + r * reach;

  vec4 h0 = uProjection * vec4(start, 1.0);
  vec4 h1 = uProjection * vec4(end, 1.0);
  Ray ray;
  ray.k0 = 1.0 / h0.w;
  float k1 = 1.0 / h1.w;
  ray.dk = k1 - ray.k0;
  ray.q0 = start * ray.k0;
  ray.dq = end * k1 - ray.q0;
  ray.uv0 = h0.xy * ray.k0 * 0.5 + 0.5;
  ray.duv = h1.xy * k1 * 0.5 + 0.5 - ray.uv0;
  // Clip the screen segment to the viewport: no steps are spent beyond the edge.
  vec2 room = vec2(ray.duv.x >= 0.0 ? 1.0 - ray.uv0.x : ray.uv0.x, ray.duv.y >= 0.0 ? 1.0 - ray.uv0.y : ray.uv0.y);
  vec2 edge = max(room, 0.0) / max(abs(ray.duv), 1.0e-6);
  float sMax = min(1.0, min(edge.x, edge.y));
  if (sMax <= 0.0) return;

  // Nonlinear march: fine steps near the surface (contact detail), wide ones far away; jittered per pixel and frame.
  float previous = 0.0;
  float previousZ = start.z;
  float previousGap = 1.0;
  float found = -1.0;
  ivec2 c;
  float sceneZ;
  for (int i = 0; i < 40; i++) {
    if (i >= uSteps) break;
    float s = sMax * pow((float(i) + 0.1 + 0.9 * jitter) / float(uSteps), 1.5);
    float gap = rayGap(ray, s, c, sceneZ);
    float rayZ = (ray.q0.z + ray.dq.z * s) / (ray.k0 + ray.dk * s);
    // A hit is a crossing: the previous sample was in front of the surface and this one is behind it by no more than
    // the depth the ray covered in the step (plus a distance-scaled slack). The bisection below rejects crossings
    // that merely slipped behind a nearer object.
    float thickness = 0.2 + 0.012 * -sceneZ + abs(rayZ - previousZ);
    if (previousGap >= 0.0 && gap < 0.0 && gap > -thickness) {
      // A depth sample in the plane of the reflecting pixel is the pixel itself, not a hit.
      if (dot(n, positionAt(c, -sceneZ) - p) > 0.03 + 0.003 * dist) { found = s; break; }
    }
    previous = s;
    previousZ = rayZ;
    previousGap = gap;
  }
  if (found < 0.0) return;

  float lo = previous, hi = found;
  for (int j = 0; j < 8; j++) {
    float mid = 0.5 * (lo + hi);
    if (rayGap(ray, mid, c, sceneZ) < 0.0) hi = mid; else lo = mid;
  }
  float gap = rayGap(ray, hi, c, sceneZ);
  // What the bisection could not resolve (1/256 of the bracketing interval) is added to the depth tolerance.
  float residual = abs((ray.q0.z + ray.dq.z * hi) / (ray.k0 + ray.dk * hi) - (ray.q0.z + ray.dq.z * lo) / (ray.k0 + ray.dk * lo));
  if (gap >= 0.0 || gap < -(0.12 + 0.01 * -sceneZ + 1.5 * residual)) return;

  vec3 surface = positionAt(c, -sceneZ);
  vec3 surfaceNormalAtHit = surfaceNormal(c, surface);
  float planeDistance = dot(n, surface - p);
  float hitDistance = length(surface - p);
  vec2 hitUv = (vec2(c) + 0.5) * uPixel;

  float confidence = outward * smoothstep(0.012, 0.08, facing);
  vec2 border = min(hitUv, 1.0 - hitUv);
  confidence *= smoothstep(0.0, 0.08, min(border.x, border.y));
  confidence *= 1.0 - smoothstep(0.55, 1.0, hitDistance / uDistance);
  confidence *= 1.0 - smoothstep(uDistance, 3.0 * uDistance, dist);
  // Back-facing hit: the ray reached the far side of a surface that the depth buffer only shows from the front.
  confidence *= 1.0 - smoothstep(0.0, 0.35, dot(surfaceNormalAtHit, r));
  // Coplanar hit on a parallel surface barely above the reflector.
  confidence *= 1.0 - smoothstep(0.97, 0.995, dot(surfaceNormalAtHit, n)) * (1.0 - smoothstep(0.25, 1.0, planeDistance));
  if (confidence <= 0.0) return;

  // Colour at the hit: last frame's TAA output reprojected to where the hit surface was then; the current frame's
  // unresolved colour when that history is off screen or no longer the same surface.
  vec3 hitColor = texelFetch(tScene, c, 0).rgb;
  float hitDepth = depthAt(c);
  vec4 world = uInverseViewProjection * vec4(hitUv * 2.0 - 1.0, hitDepth * 2.0 - 1.0, 1.0);
  vec4 before = uPreviousViewProjection * vec4(world.xyz / world.w, 1.0);
  if (before.w > 0.0 && abs(before.z) <= before.w) {
    vec2 beforeUv = before.xy / before.w * 0.5 + 0.5;
    if (all(greaterThan(beforeUv, uPixel)) && all(lessThan(beforeUv, 1.0 - uPixel))) {
      float recorded = texelFetch(tHistory, ivec2(beforeUv * vec2(textureSize(tHistory, 0))), 0).a;
      if (abs(recorded - log2(1.0 + before.w)) <= 0.016 + 0.055 / (1.0 + before.w)) {
        hitColor = texture(tHistory, beforeUv).rgb;
      }
    }
  }

  // The reflectance map stores only a smoothness weight; approximate the roughness it came from for the env lookup.
  vec3 environment = environmentRadiance(r, clamp(0.06 + 0.49 * (1.0 - reflectance), 0.0, 1.0));
  // Firefly guard: a hit may exceed the environment it replaces by a few times, not by the sun's full radiance.
  float cap = 4.0 * dot(environment, luma) + 1.5;
  hitColor *= min(1.0, cap / max(dot(hitColor, luma), 1.0e-4));

  if (glass) {
    float swap = confidence * min(uStrength, 1.0);
    float pane = uGlassF0 + (1.0 - uGlassF0) * pow(1.0 - facing, 5.0);
    vec3 image = hitColor * (pane * swap);
    if (finiteFloat(image.x + image.y + image.z)) fragColor = vec4(image, swap * clamp(-1.0 - coded, 0.0, 1.0));
    return;
  }
  float fresnel = 0.04 + 0.96 * pow(1.0 - facing, 5.0);
  vec3 result = (hitColor - environment) * (confidence * fresnel * reflectance * uStrength);
  if (finiteFloat(result.x + result.y + result.z)) fragColor = vec4(result, 0.0);
}
`;

// Adds the half-resolution reflection to the occlusion-resolved colour with a depth- and reflectance-aware bilinear
// upsample, so a window does not smear its reflection onto the wall around it.
export const APPLY_REFLECTIONS = HEADER + OCCLUSION_DEPTH + /* glsl */`
uniform sampler2D tColor;
uniform sampler2D tScene;
uniform sampler2D tReflection;
// Reflectance class of a scene alpha: 0..1 from the roughness ramp, 2 for window glass (alpha below -0.5).
float reflectanceOf(float coded) {
  return coded < -0.5 ? 2.0 : coded < 0.0 ? 0.0 : 1.0 - coded;
}
void main() {
  vec3 color = texture(tColor, vUv).rgb;
  ivec2 coord = depthCoord(vUv);
  float depth = depthAt(coord);
  float reflectance = reflectanceOf(texelFetch(tScene, coord, 0).a);
  if (depth >= 1.0 || reflectance < 0.02) { fragColor = vec4(color, 1.0); return; }
  float distance = viewDistance(depth);
  ivec2 size = textureSize(tReflection, 0);
  vec2 samplePosition = vUv * vec2(size) - 0.5;
  vec2 f = fract(samplePosition);
  ivec2 base = ivec2(floor(samplePosition));
  vec4 sum = vec4(0.0);
  float weightSum = 0.0;
  // The roughness ramp is upsampled bilinearly. A pane's trace is a hit or a miss per texel, so glass gathers a
  // two-texel tent instead: the edge of a mirror image fades rather than stipples.
  bool pane = reflectance > 1.5;
  int first = pane ? -1 : 0;
  int last = pane ? 2 : 1;
  for (int y = first; y <= last; y++) {
    for (int x = first; x <= last; x++) {
      ivec2 coord2 = clamp(base + ivec2(x, y), ivec2(0), size - 1);
      vec2 uv = (vec2(coord2) + 0.5) / vec2(size);
      ivec2 full = depthCoord(uv);
      vec2 reach = abs(vec2(float(x), float(y)) - f);
      vec2 weight2 = max(1.0 - (pane ? 0.5 : 1.0) * reach, 0.0);
      float gap = abs(distance - viewDistance(depthAt(full)));
      float sameSurface = 1.0 - smoothstep(0.10 + distance * 0.008, 0.30 + distance * 0.014, gap);
      float sameMaterial = 1.0 - smoothstep(0.12, 0.45, abs(reflectance - reflectanceOf(texelFetch(tScene, full, 0).a)));
      float weight = weight2.x * weight2.y * sameSurface * sameMaterial;
      sum += texelFetch(tReflection, coord2, 0) * weight;
      weightSum += weight;
    }
  }
  sum /= max(weightSum, 0.02);
  // Alpha is the share of a glass pixel that the real mirror image replaces; every other surface writes 0.
  fragColor = vec4(max(color * (1.0 - clamp(sum.a, 0.0, 1.0)) + sum.rgb, 0.0), 1.0);
}
`;

// Screen-space one-bounce GI (High and Ultra). Half resolution; each texel traces from one full-resolution pixel of its
// 2x2 block (the block position rotates per frame, the TAA integrates the other three).
//
//   tScene       HDR scene colour (before occlusion): the albedo estimate divides it by the ambient irradiance
//   tDepth       scene depth (the same jittered projection as uProjection)
//   tHistory     previous frame's TAA output (scene-linear HDR, alpha = log2(1 + view distance)): the radiance gathered
//   tEnvironment scene.environment (PMREM cube-UV), read at the maximum roughness as the ambient irradiance
//
// Output: rgb = albedo * mean(hit radiance over cosine-distributed rays) * k, alpha = linear view distance of the traced
// pixel (0 where nothing was traced) for the depth-aware composite.
export const BOUNCE = HEADER + OCCLUSION_DEPTH + FINITE_FLOAT + SCREEN_SPACE_COMMON + ENVIRONMENT_SAMPLE + /* glsl */`
uniform sampler2D tScene;
uniform sampler2D tHistory;
uniform mat4 uProjection;
uniform mat4 uInverseViewProjection;
uniform mat4 uPreviousViewProjection;
uniform int uRays;
uniform int uSteps;
uniform float uFrame;
uniform float uNight;

const float NIGHT_ALBEDO = ${glslFloat(BOUNCE_GI.nightAlbedo)};
const float RADIUS_SCALE = ${glslFloat(BOUNCE_GI.radiusScale)};
const float MIN_RADIUS = ${glslFloat(BOUNCE_GI.minRadius)};
const float MAX_RADIUS = ${glslFloat(BOUNCE_GI.maxRadius)};
const float BOUNCE_K = ${glslFloat(BOUNCE_GI.k)};
const float HIT_CAP = ${glslFloat(BOUNCE_GI.cap)};
const float ALBEDO_MAX = ${glslFloat(BOUNCE_GI.albedoMax)};
const float FADE_END = ${glslFloat(BOUNCE_GI.fadeEnd)};
const float AMBIENT_FLOOR = 0.08;

void main() {
  fragColor = vec4(0.0);
  ivec2 size = textureSize(tDepth, 0);
  int phase = int(mod(uFrame, 4.0));
  ivec2 coord = clampCoord(ivec2(floor(vUv * vec2(size))) - 1 + ivec2(phase & 1, phase >> 1));
  float depth = depthAt(coord);
  if (depth >= 1.0) return;
  float dist = viewDistance(depth);
  if (dist > FADE_END) return;

  vec3 p = positionAt(coord, dist);
  vec3 n = surfaceNormal(coord, p);
  // Albedo from the colour the pixel already has and the ambient irradiance it receives (shadow: close to the true
  // albedo; in sun it saturates, and the bounce is small next to the sun there).
  vec3 ambient = max(environmentRadiance(n, 1.0), vec3(AMBIENT_FLOOR));
  vec4 scene = texelFetch(tScene, coord, 0);
  // Polished surfaces (the scene alpha holds one minus the SSR smoothness weight) reflect instead of scattering.
  // At night an unlit pixel is black whatever its colour: assume mid-grey masonry there.
  vec3 albedo = max(clamp(scene.rgb / ambient, 0.0, ALBEDO_MAX), vec3(NIGHT_ALBEDO * uNight)) * clamp(scene.a, 0.0, 1.0);

  float seedA = interleavedNoise(vec2(coord) + 5.588238 * uFrame);
  float seedB = interleavedNoise(vec2(coord).yx * 1.37 + 17.17 + 3.11 * uFrame);
  vec3 tangent = normalize(abs(n.y) < 0.99 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0)));
  vec3 bitangent = cross(n, tangent);
  float radius = clamp(dist * RADIUS_SCALE, MIN_RADIUS, MAX_RADIUS);
  vec3 origin = p + n * (0.04 + 0.003 * dist);
  float selfPlane = 0.05 + 0.004 * dist;

  vec3 sum = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= uRays) break;
    float u1 = (float(i) + seedA) / float(uRays);
    float phi = 6.2831853 * fract(seedB + float(i) * 0.61803399);
    float sinTheta = sqrt(u1);
    vec3 direction = (tangent * cos(phi) + bitangent * sin(phi)) * sinTheta + n * sqrt(1.0 - u1);
    float jitter = fract(seedA + float(i) * 0.381966);
    float previousZ = origin.z;
    float previousGap = 1.0;
    for (int k = 0; k < 12; k++) {
      if (k >= uSteps) break;
      float f = (float(k) + 0.25 + 0.75 * jitter) / float(uSteps);
      vec3 q = origin + direction * (radius * pow(f, 1.3));
      vec4 clip = uProjection * vec4(q, 1.0);
      if (clip.w <= 0.0) break;
      vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
      if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
      ivec2 c = clampCoord(ivec2(uv / uPixel));
      float sampleDepth = depthAt(c);
      float sceneZ = -viewDistance(sampleDepth);
      float gap = sampleDepth >= 1.0 ? 1.0e4 : q.z - sceneZ;
      float thickness = 0.25 + 0.01 * -sceneZ + abs(q.z - previousZ);
      if (previousGap >= 0.0 && gap < 0.0 && gap > -thickness) {
        vec3 surface = positionAt(c, -sceneZ);
        if (dot(n, surface - p) > selfPlane) {
          vec2 hitUv = (vec2(c) + 0.5) * uPixel;
          vec3 hit = texelFetch(tScene, c, 0).rgb;
          vec4 world = uInverseViewProjection * vec4(hitUv * 2.0 - 1.0, sampleDepth * 2.0 - 1.0, 1.0);
          vec4 before = uPreviousViewProjection * vec4(world.xyz / world.w, 1.0);
          if (before.w > 0.0 && abs(before.z) <= before.w) {
            vec2 beforeUv = before.xy / before.w * 0.5 + 0.5;
            if (all(greaterThan(beforeUv, uPixel)) && all(lessThan(beforeUv, 1.0 - uPixel))) {
              float recorded = texelFetch(tHistory, ivec2(beforeUv * vec2(textureSize(tHistory, 0))), 0).a;
              if (abs(recorded - log2(1.0 + before.w)) <= 0.016 + 0.055 / (1.0 + before.w)) {
                hit = texture(tHistory, beforeUv).rgb;
              }
            }
          }
          hit /= 1.0 + dot(hit, luma) / HIT_CAP;
          sum += hit * (1.0 - smoothstep(0.6, 1.0, length(surface - p) / radius));
          break;
        }
      }
      previousZ = q.z;
      previousGap = gap;
    }
  }
  vec3 bounce = albedo * sum * (BOUNCE_K / float(uRays));
  if (finiteFloat(bounce.x + bounce.y + bounce.z)) fragColor = vec4(bounce, dist);
}
`;

// Separable depth-aware blur of the half-resolution bounce (nine taps, run horizontally and then vertically). The
// distance in the alpha channel is the edge-stopping reference; its tolerance grows with the tap offset because a ground
// plane seen at a grazing angle changes depth quickly from one texel to the next.
export const BLUR_BOUNCE = HEADER + /* glsl */`
uniform sampler2D tBounce;
uniform ivec2 uDirection;
const float TAP_WEIGHT[5] = float[5](1.0, 0.88, 0.61, 0.32, 0.14);
void main() {
  ivec2 size = textureSize(tBounce, 0);
  ivec2 centre = clamp(ivec2(vUv * vec2(size)), ivec2(0), size - 1);
  vec4 middle = texelFetch(tBounce, centre, 0);
  if (middle.a <= 0.0) { fragColor = middle; return; }
  vec3 sum = middle.rgb;
  float weightSum = 1.0;
  for (int i = 1; i <= 4; i++) {
    float tolerance = (0.03 + 0.03 * float(i)) * middle.a + 0.1;
    for (int side = -1; side <= 1; side += 2) {
      ivec2 coord = centre + uDirection * (i * side);
      if (any(lessThan(coord, ivec2(0))) || any(greaterThanEqual(coord, size))) continue;
      vec4 texel = texelFetch(tBounce, coord, 0);
      if (texel.a <= 0.0) continue;
      float weight = TAP_WEIGHT[i] * (1.0 - smoothstep(0.5 * tolerance, tolerance, abs(texel.a - middle.a)));
      sum += texel.rgb * weight;
      weightSum += weight;
    }
  }
  fragColor = vec4(sum / weightSum, middle.a);
}
`;

// Adds the half-resolution bounce to the colour with a depth-aware 3x3 blur-upsample, faded with distance and at night
// and scaled by the look. The distance stored in the bounce alpha is the weight reference, so no depth fetch is needed
// for the neighbours.
export const APPLY_BOUNCE = HEADER + OCCLUSION_DEPTH + /* glsl */`
uniform sampler2D tColor;
uniform sampler2D tBounce;
uniform float uStrength;
uniform float uDaylight;
const float FADE_START = ${glslFloat(BOUNCE_GI.fadeStart)};
const float FADE_END = ${glslFloat(BOUNCE_GI.fadeEnd)};
void main() {
  vec3 color = texture(tColor, vUv).rgb;
  float depth = depthAt(depthCoord(vUv));
  float distance = viewDistance(depth);
  float fade = uStrength * uDaylight * (1.0 - smoothstep(FADE_START, FADE_END, distance));
  if (depth >= 1.0 || fade <= 0.0) { fragColor = vec4(color, 1.0); return; }
  ivec2 size = textureSize(tBounce, 0);
  vec2 position = vUv * vec2(size) - 0.5;
  ivec2 centre = ivec2(floor(position + 0.5));
  vec3 sum = vec3(0.0);
  float weightSum = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      ivec2 coord = clamp(centre + ivec2(x, y), ivec2(0), size - 1);
      vec4 texel = texelFetch(tBounce, coord, 0);
      if (texel.a <= 0.0) continue;
      vec2 offset = vec2(coord) - position;
      float gap = abs(distance - texel.a);
      float sameSurface = 1.0 - smoothstep(0.10 + distance * 0.012, 0.30 + distance * 0.04, gap);
      float weight = exp(-0.9 * dot(offset, offset)) * sameSurface;
      sum += texel.rgb * weight;
      weightSum += weight;
    }
  }
  fragColor = vec4(color + sum / max(weightSum, 0.02) * fade, 1.0);
}
`;

// Shadowed volumetric sun light (High and Ultra). One march per texel of a quarter (High) or half (Ultra) resolution
// target, along the view ray up to min(scene distance, range) with quadratic step spacing (dense near the camera) and a
// per-pixel, per-frame jitter; the TAA integrates it. Each sample is looked up in the cascade shadow maps the scene was
// lit with (constant cascade indices only: GLSL ES 3.0 cannot index sampler arrays dynamically), gets a 0/1 visibility
// and adds density * phase * transmittance * step length. The density is clear air (falling off with the height
// difference to the camera) plus the scene fog density; see SCATTER in settings.js.
//
//   w13*        the CascadedShadows uniforms: w13ShadowFromView[i] = shadow matrix * camera.matrixWorld
//   uSunRadiance sun colour * intensity * gain (0 at night)
//   uDensity    (clear air, fog) extinction per metre at the camera, look weight included
//   uRange      maximum march distance in metres
//
// Output: rgb = in-scattered radiance, alpha = the view-space distance of the pixel the march stopped at (1e5 for sky), the
// reference of the depth-aware upsample.
export const SUN_SCATTER = HEADER + OCCLUSION_DEPTH + /* glsl */`
#include <packing>
uniform int w13CascadeCount;
uniform vec3 w13SunView;
uniform float w13DistantShadowFade;
uniform vec4 w13SliceEnds;
uniform vec3 w13ShadowParams[4];
uniform mat4 w13ShadowFromView[4];
uniform sampler2D w13ShadowMaps[4];
uniform mat4 uCameraWorld;
uniform vec3 uSunRadiance;
uniform vec2 uDensity;
uniform vec2 uTargetSize;
uniform int uSteps;
uniform float uRange;
uniform float uFrame;

const float BASE_HEIGHT = ${glslFloat(SCATTER.baseHeight)};
const float ANISOTROPY = ${glslFloat(SCATTER.anisotropy)};
const float LOBE_SHARE = ${glslFloat(SCATTER.lobeShare)};
const float SKY_SHARE = ${glslFloat(SCATTER.skyShare)};
const float SKY_DISTANCE = 1.0e5;

float scatterNoise(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float cascadeVisibility(vec3 point, float blocker, vec3 params) {
  if (any(lessThan(point, vec3(0.0))) || any(greaterThan(point, vec3(1.0)))) return 1.0;
  float gap = point.z - max(params.y, 0.4 * params.z) - blocker;
  float visible = step(gap, 0.0);
  if (w13DistantShadowFade > 0.0) {
    visible = max(visible, w13DistantShadowFade * smoothstep(160.0 * params.z, 320.0 * params.z, gap));
  }
  return visible;
}

float sunVisibility(vec3 position) {
  float depth = -position.z;
  vec4 p = vec4(position, 1.0);
  vec3 point;
  float visible = 1.0;
  if (depth < w13SliceEnds.x) {
    point = (w13ShadowFromView[0] * p).xyz;
    visible = cascadeVisibility(point, unpackRGBAToDepth(texture(w13ShadowMaps[0], point.xy)), w13ShadowParams[0]);
  } else if (w13CascadeCount > 1 && depth < w13SliceEnds.y) {
    point = (w13ShadowFromView[1] * p).xyz;
    visible = cascadeVisibility(point, unpackRGBAToDepth(texture(w13ShadowMaps[1], point.xy)), w13ShadowParams[1]);
  } else if (w13CascadeCount > 2 && depth < w13SliceEnds.z) {
    point = (w13ShadowFromView[2] * p).xyz;
    visible = cascadeVisibility(point, unpackRGBAToDepth(texture(w13ShadowMaps[2], point.xy)), w13ShadowParams[2]);
  } else if (w13CascadeCount > 3 && depth < w13SliceEnds.w) {
    point = (w13ShadowFromView[3] * p).xyz;
    visible = cascadeVisibility(point, unpackRGBAToDepth(texture(w13ShadowMaps[3], point.xy)), w13ShadowParams[3]);
  }
  return visible;
}

float phaseFunction(float cosine) {
  float g2 = ANISOTROPY * ANISOTROPY;
  float hg = (1.0 - g2) / (12.5663706 * pow(max(1.0 + g2 - 2.0 * ANISOTROPY * cosine, 1e-4), 1.5));
  return LOBE_SHARE * hg + (1.0 - LOBE_SHARE) * 0.0795775;
}

// View distance of the surface this texel stands for: of the four taps of its footprint, the one closest to their mean
// (sky counts as a long finite distance), so a texel on a silhouette keeps one side of it.
float footprintDistance(vec2 uv) {
  vec2 reach = 0.25 * uPixel * (vec2(textureSize(tDepth, 0)) / uTargetSize);
  float d[4];
  float mean = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 tap = uv + reach * vec2((i & 1) == 0 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0);
    float depth = depthAt(depthCoord(tap));
    d[i] = depth >= 1.0 ? SKY_DISTANCE : viewDistance(depth);
    mean += min(d[i], 4.0 * uRange) * 0.25;
  }
  float best = d[0];
  for (int i = 1; i < 4; i++) {
    if (abs(min(d[i], 4.0 * uRange) - mean) < abs(min(best, 4.0 * uRange) - mean)) best = d[i];
  }
  return best;
}

void main() {
  float sceneDistance = footprintDistance(vUv);
  fragColor = vec4(0.0, 0.0, 0.0, sceneDistance);
  vec2 xy = (uInverseProjection * vec4(vUv * 2.0 - 1.0, 0.0, 1.0)).xy;
  vec3 ray = vec3(xy, -1.0);
  float rayLength = length(ray);
  // Distances are view-space depths along -z; step lengths are metres.
  float end = min(sceneDistance, uRange / rayLength);
  float cosine = dot(ray / rayLength, w13SunView);
  vec3 up = vec3(uCameraWorld[0].y, uCameraWorld[1].y, uCameraWorld[2].y);
  float jitter = scatterNoise(gl_FragCoord.xy + 5.588238 * uFrame);
  float extinction = uDensity.x + uDensity.y;
  float steps = float(uSteps);
  float sum = 0.0;
  for (int i = 0; i < 24; i++) {
    if (i >= uSteps) break;
    float u = (float(i) + jitter) / steps;
    float z = end * u * u;
    vec3 position = ray * z;
    float density = uDensity.x * exp(-abs(dot(up, position)) / BASE_HEIGHT) + uDensity.y;
    float stepLength = end * 2.0 * u / steps * rayLength;
    sum += sunVisibility(position) * density * stepLength * exp(-extinction * z * rayLength);
  }
  fragColor.rgb = uSunRadiance * (sum * phaseFunction(cosine) * (sceneDistance >= SKY_DISTANCE ? SKY_SHARE : 1.0));
}
`;

// Adds the in-scattered light to the colour with a depth-aware (bilateral) upsample of the low-resolution march: the four
// nearest texels are weighted bilinearly and by how well the distance they were marched to matches this pixel's; when none
// matches (a silhouette) the nearest-depth texel is used alone, so the beams stop at building edges and never leak onto
// the sky or across a depth jump.
export const APPLY_SCATTER = HEADER + OCCLUSION_DEPTH + /* glsl */`
uniform sampler2D tColor;
uniform sampler2D tScatter;
const float SKY_DISTANCE = 1.0e5;
void main() {
  vec3 color = texture(tColor, vUv).rgb;
  float depth = depthAt(depthCoord(vUv));
  float distance = depth >= 1.0 ? SKY_DISTANCE : viewDistance(depth);
  ivec2 size = textureSize(tScatter, 0);
  vec2 position = vUv * vec2(size) - 0.5;
  ivec2 base = ivec2(floor(position));
  vec2 f = position - vec2(base);
  float reference = min(distance, 1000.0);
  vec3 sum = vec3(0.0);
  float weightSum = 0.0;
  vec3 nearest = vec3(0.0);
  float nearestGap = 1.0e9;
  for (int i = 0; i < 4; i++) {
    ivec2 offset = ivec2(i & 1, i >> 1);
    ivec2 coord = clamp(base + offset, ivec2(0), size - 1);
    vec4 texel = texelFetch(tScatter, coord, 0);
    float gap = abs(distance - texel.a);
    if (gap < nearestGap) { nearestGap = gap; nearest = texel.rgb; }
    float bilinear = (offset.x == 0 ? 1.0 - f.x : f.x) * (offset.y == 0 ? 1.0 - f.y : f.y);
    float sameSurface = 1.0 - smoothstep(0.15 + reference * 0.02, 0.5 + reference * 0.06, gap);
    sum += texel.rgb * (bilinear * sameSurface);
    weightSum += bilinear * sameSurface;
  }
  vec3 scatter = weightSum > 0.05 ? sum / weightSum : nearest;
  fragColor = vec4(color + max(scatter, 0.0), 1.0);
}
`;

export const SHAFTS = HEADER + /* glsl */`
uniform sampler2D tColor;
uniform sampler2D tShafts;
uniform float uStrength;
void main() {
  fragColor = vec4(texture(tColor, vUv).rgb + max(texture(tShafts, vUv).rgb, 0.0) * uStrength, 1.0);
}
`;

export const DOF = HEADER + DEPTH + /* glsl */`
uniform sampler2D tColor;
uniform float uFocus;
uniform float uAperture;
uniform float uRadius;
uniform int uSamples;

float circle(float distance) {
  return clamp((distance - uFocus) / max(distance, 0.1) * uAperture, -1.0, 1.0) * uRadius;
}
void main() {
  float distance = -sampleView(vUv).z;
  float centerCoC = circle(distance);
  vec3 color = texture(tColor, vUv).rgb;
  vec3 sum = color;
  float weightSum = 1.0;
  float radius = max(uRadius * 0.45, abs(centerCoC));
  for (int i = 0; i < 28; i++) {
    if (i >= uSamples) break;
    float index = float(i) + 0.5;
    float angle = index * 2.39996323;
    float hex = 0.8660254 / cos(mod(angle, 1.04719755) - 0.52359878);
    float offset = sqrt(index / float(uSamples)) * radius * hex;
    vec2 uv = vUv + vec2(cos(angle), sin(angle)) * uPixel * offset;
    float sampleDistance = -sampleView(uv).z;
    float sampleCoC = circle(sampleDistance);
    float nearer = step(sampleDistance, distance - max(0.15, distance * 0.015));
    float coverage = mix(min(abs(sampleCoC), abs(centerCoC)), max(-sampleCoC, 0.0), nearer);
    float weight = smoothstep(offset - 0.75, offset + 0.75, coverage);
    sum += texture(tColor, uv).rgb * weight;
    weightSum += weight;
  }
  fragColor = vec4(sum / weightSum, 1.0);
}
`;

export const BLOOM_DOWN = HEADER + /* glsl */`
${EXPOSURE_SAMPLE}
uniform sampler2D tColor;
uniform vec2 uPixel;
uniform float uNight;
uniform bool uPrefilter;
// Zero-neutral: an unset uniform (0) leaves today's 0.65 .. 1.6 daytime smoothstep unchanged.
uniform float uLookThresholdShift;
float bloomExposure;
vec3 tap(vec2 offset) {
  vec3 color = texture(tColor, vUv + offset * uPixel).rgb;
  if (!uPrefilter) return color;
  vec3 exposed = color * bloomExposure;
  float peak = max(exposed.r, max(exposed.g, exposed.b));
  float highlights = smoothstep(0.65 + uLookThresholdShift, 1.6 + uLookThresholdShift, peak);
  float lamps = smoothstep(0.28, 0.76, dot(color, luma));
  return color * mix(highlights, lamps, uNight);
}
void main() {
  bloomExposure = exp2(displayExposure());
  vec3 sum = tap(vec2(0.0)) * 0.125;
  sum += (tap(vec2(-2, -2)) + tap(vec2(-2, 2)) + tap(vec2(2, -2)) + tap(vec2(2, 2))) * 0.03125;
  sum += (tap(vec2(0, -2)) + tap(vec2(0, 2)) + tap(vec2(-2, 0)) + tap(vec2(2, 0))) * 0.0625;
  sum += (tap(vec2(-1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, -1)) + tap(vec2(1, 1))) * 0.125;
  fragColor = vec4(sum, 1.0);
}
`;

export const BLOOM_UP = HEADER + /* glsl */`
uniform sampler2D tSmall;
uniform sampler2D tColor;
uniform vec2 uPixel;
uniform float uNight;
uniform float uLookRadius;
void main() {
  vec3 sum = vec3(0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float weight = float((2 - abs(x)) * (2 - abs(y))) / 16.0;
      sum += texture(tSmall, vUv + vec2(float(x), float(y)) * uPixel).rgb * weight;
    }
  }
  fragColor = vec4(mix(texture(tColor, vUv).rgb, sum, clamp(mix(0.73, 0.62, uNight) + uLookRadius, 0.3, 0.95)), 1.0);
}
`;

export const METER = HEADER + FINITE_FLOAT + /* glsl */`
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform bool uMeasureCoverage;
uniform vec2 uCell;
void main() {
  vec3 total = vec3(0.0);
  for (int y = 0; y < 4; y++) {
    for (int x = 0; x < 4; x++) {
      vec2 uv = vUv + (vec2(float(x), float(y)) - 1.5) * uCell * 0.25;
      float weight = max(0.22, 1.0 - 1.45 * dot(uv - 0.5, uv - 0.5));
      float brightness = dot(texture(tColor, uv).rgb, luma);
      if (!finiteFloat(brightness)) continue;
      float surface = uMeasureCoverage && texture(tDepth, uv).r < 1.0 ? 1.0 : 0.0;
      total += vec3(clamp(log2(max(brightness, 0.0001)), -12.0, 12.0), 1.0, surface) * weight;
    }
  }
  fragColor = vec4(total / 16.0, 1.0);
}
`;

export const METER_REDUCE = HEADER + /* glsl */`
uniform sampler2D tColor;
void main() {
  ivec2 base = ivec2(gl_FragCoord.xy) * 4;
  vec3 sum = vec3(0.0);
  for (int y = 0; y < 4; y++) {
    for (int x = 0; x < 4; x++) sum += texelFetch(tColor, base + ivec2(x, y), 0).rgb;
  }
  fragColor = vec4(sum / 16.0, 1.0);
}
`;

export const EXPOSURE = HEADER + FINITE_FLOAT + /* glsl */`
uniform sampler2D tMeter;
uniform sampler2D tPrevious;
uniform float uDt;
uniform float uNight, uTwilight, uGolden;
uniform bool uExposureValid;
void main() {
  vec3 meter = texelFetch(tMeter, ivec2(0), 0).rgb;
  vec4 history = uExposureValid ? texelFetch(tPrevious, ivec2(0), 0) : vec4(0.0);
  bool previousValid = history.a > 0.5 && finiteFloat(history.r);
  float previous = previousValid ? clamp(history.r, -3.0, 2.5) : 0.0;
  bool meterValid = meter.y > 0.0001 && finiteFloat(meter.x) && finiteFloat(meter.y);
  if (!meterValid) {
    fragColor = vec4(previous, 0.0, 0.0, float(previousValid));
    return;
  }
  float middleGray = mix(0.18, 0.125, uNight);
  // Meter ground-heavy views within a narrow range at low sun. The lower
  // bound protects a view with a few bright walls and the upper bound keeps
  // backlit terrain legible. Sky-heavy views use the original golden bounds.
  float ceiling = mix(2.4, 1.25, uNight) - 0.65 * uTwilight;
  float ground = finiteFloat(meter.z) ? smoothstep(0.35, 0.55, meter.z / meter.y) : 0.0;
  ceiling = mix(ceiling, mix(0.50, 1.82, ground), uGolden);
  float floorEV = mix(-3.0, 1.72, uGolden * ground);
  float target = clamp(log2(middleGray) - meter.x / meter.y - 0.52 * uTwilight,
    floorEV, ceiling);
  float rate = target < previous ? 2.7 : 0.95;
  float ev = previousValid ? mix(previous, target, 1.0 - exp(-uDt * rate)) : target;
  fragColor = vec4(ev, 0.0, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Drawn styles (look fields outline, paint). One pass over the lit frame,
// before temporal resolve so that the lines are anti-aliased with the rest.
// It only runs for a look that asks for it.
// ---------------------------------------------------------------------------
// Ink lines on things narrower than the line itself (grass blades, twigs, railing bars, distant poles) keep this
// share of their strength. At full strength a field of such strokes merges into one mass of ink.
export const INK_NARROW = 0.25;
// A neighbour this far in front or behind, as a share of the distance, counts as a separate thing for that test.
export const INK_STEP = 0.008;

export const STYLIZE = HEADER + OCCLUSION_DEPTH + /* glsl */`
uniform sampler2D tColor;
uniform float uOutline;
uniform int uOutlineWidth;
uniform vec3 uOutlineInk;
uniform float uPaint;

// The filter works on compressed tones, so that one bright texel cannot own a brush stroke.
vec3 paintTone(vec3 c) { return c / (1.0 + dot(c, luma)); }
vec3 paintLinear(vec3 c) { return c / max(1.0 - dot(c, luma), 1e-3); }

// Kuwahara filter: the mean of whichever quadrant around the pixel varies least. Flat areas turn into
// even strokes while edges stay where they are.
vec3 painted(vec2 uv) {
  vec2 stride = uPaint / 3.0 * uPixel;
  vec3 best = vec3(0.0);
  float least = 1e9;
  for (int quadrant = 0; quadrant < 4; quadrant++) {
    vec2 side = vec2(quadrant == 0 || quadrant == 3 ? 1.0 : -1.0, quadrant < 2 ? 1.0 : -1.0) * stride;
    vec3 sum = vec3(0.0);
    float squares = 0.0;
    for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
      vec3 tone = paintTone(max(texture(tColor, uv + side * vec2(float(i), float(j))).rgb, 0.0));
      float l = dot(tone, luma);
      sum += tone;
      squares += l * l;
    }
    vec3 mean = sum / 16.0;
    float m = dot(mean, luma);
    float variance = squares / 16.0 - m * m;
    if (variance < least) { least = variance; best = mean; }
  }
  return paintLinear(best);
}

const ivec2 INK_RING[8] = ivec2[8](ivec2(-1, 0), ivec2(1, 0), ivec2(0, -1), ivec2(0, 1),
  ivec2(-1, -1), ivec2(1, -1), ivec2(-1, 1), ivec2(1, 1));
// Ring index of the neighbour on the opposite side.
const int INK_ACROSS[8] = int[8](1, 0, 3, 2, 7, 6, 5, 4);
const float INK_NARROW = ${INK_NARROW.toFixed(2)};
const float INK_STEP = ${INK_STEP.toFixed(3)};

// How strongly a line belongs at this pixel: the distance of its neighbours from the pixel's own tangent
// plane, as a share of the range (a step in depth: silhouettes, objects in front of others) and as a
// multiple of the pixel footprint (a crease: corners, reveals, cornices). A flat surface has neither, at
// any angle to the view.
float inkLine(ivec2 c) {
  ivec2 last = textureSize(tDepth, 0) - 1;
  float zc = viewDistance(depthAt(c));
  vec3 pc = positionAt(c, zc);
  ivec2 l = max(c - ivec2(1, 0), ivec2(0)), r = min(c + ivec2(1, 0), last);
  ivec2 d = max(c - ivec2(0, 1), ivec2(0)), u = min(c + ivec2(0, 1), last);
  float zl = viewDistance(depthAt(l)), zr = viewDistance(depthAt(r));
  float zd = viewDistance(depthAt(d)), zu = viewDistance(depthAt(u));
  // Each axis takes the neighbour closer in depth, which lies on the pixel's own surface.
  vec3 dx = abs(zl - zc) < abs(zr - zc) ? pc - positionAt(l, zl) : positionAt(r, zr) - pc;
  vec3 dy = abs(zd - zc) < abs(zu - zc) ? pc - positionAt(d, zd) : positionAt(u, zu) - pc;
  vec3 n = cross(dx, dy);
  float area = length(n);
  if (area < 1e-12) return 0.0;
  n /= area;
  float footprint = length(positionAt(c + ivec2(1, 0), zc).xy - pc.xy);
  // Lines are drawn at their full width nearby and one pixel wide beyond that.
  int width = zc < 90.0 ? uOutlineWidth : 1;
  float facing = abs(dot(n, pc)) / max(length(pc), 1e-6);
  float ring[8];
  for (int k = 0; k < 8; k++) ring[k] = viewDistance(depthAt(clamp(c + INK_RING[k] * width, ivec2(0), last)));
  // A pixel that stands in front of its neighbours on two opposite sides lies on something narrower than the
  // line. Its own tangent plane is not to be trusted either, so everything it would draw counts as narrow.
  bool narrowHere = false;
  for (int k = 0; k < 8; k += 2) {
    int j = INK_ACROSS[k];
    if (ring[k] - zc > INK_STEP * zc && ring[j] - zc > INK_STEP * zc) narrowHere = true;
  }
  float jump = 0.0, crease = 0.0, narrowJump = 0.0, narrowCrease = 0.0, nearest = zc;
  for (int k = 0; k < 8; k++) {
    ivec2 o = INK_RING[k];
    ivec2 q = clamp(c + o * width, ivec2(0), last);
    float zq = ring[k];
    float off = abs(dot(n, positionAt(q, zq) - pc));
    nearest = min(nearest, zq);
    float stepped = off / min(zc, zq);
    float folded = off / (footprint * float(width) * length(vec2(o)));
    bool narrow = narrowHere;
    if (!narrow && zc - zq > INK_STEP * zq) {
      // The neighbour stands in front. It is narrow if one more step out the view is most of the way back.
      float beyond = viewDistance(depthAt(clamp(c + o * (2 * width), ivec2(0), last)));
      narrow = beyond - zq > 0.5 * (zc - zq);
    }
    if (narrow) {
      narrowJump = max(narrowJump, stepped);
      narrowCrease = max(narrowCrease, folded);
    } else {
      jump = max(jump, stepped);
      crease = max(crease, folded);
    }
  }
  // Creases need a trustworthy normal: not at grazing angles, and not where depth is too coarse.
  float trust = smoothstep(0.04, 0.16, facing) * (1.0 - smoothstep(70.0, 210.0, nearest));
  float line = max(smoothstep(0.012, 0.030, jump), smoothstep(0.45, 0.95, crease) * trust * 0.8);
  float narrowLine = max(smoothstep(0.012, 0.030, narrowJump), smoothstep(0.45, 0.95, narrowCrease) * trust * 0.8);
  // Far lines fade with the haze, or a distant city turns into a mass of ink.
  return max(line, narrowLine * INK_NARROW) * mix(1.0, 0.10, smoothstep(110.0, 750.0, nearest));
}

void main() {
  vec3 color = uPaint > 0.25 ? painted(vUv) : texture(tColor, vUv).rgb;
  if (uOutline > 0.0) {
    float line = inkLine(depthCoord(vUv)) * uOutline;
    color = mix(color, color * uOutlineInk, line);
  }
  fragColor = vec4(color, 1.0);
}
`;

export const FILMIC_GLSL = /* glsl */ `
vec3 portugalFilmic(vec3 color) {
  float y = dot(color, luma);
  float mapped = y*(y+0.12)/(y*(y+0.60)+0.13);
  vec3 rgb = color * (mapped / max(y, 1e-6));
  float peak = max(rgb.r, max(rgb.g, rgb.b));
  // Compress only outlying highlights towards their mapped luminance.
  // A soft maximum-channel shoulder retains hue as they approach white.
  float excess = max(0.0, peak-0.80);
  float ceiling = 0.80 + 0.20*excess/(excess+0.20);
  float chroma = clamp((ceiling-mapped)/max(1e-6,peak-mapped),0.0,1.0);
  return mix(vec3(mapped),rgb,chroma);
}
`;

export const DISPLAY = HEADER + /* glsl */`
#include <common>
#include <tonemapping_pars_fragment>
${FILMIC_GLSL}
${EXPOSURE_SAMPLE}
uniform sampler2D tColor;
uniform sampler2D tBloom;
uniform highp sampler3D tLisbon;
uniform vec2 uPixel;
uniform float uLutSize;
uniform float uBloom;
uniform float uNight;
uniform float uSharpen;
uniform float uVignette;
uniform float uChromatic;
uniform int uTonemap;
uniform int uFilter;
uniform bool uEncode;
uniform float uLookWarmth;
// All look uniforms are zero-neutral so passes driven without them stay unchanged.
uniform float uLookContrastDelta;
uniform float uLookSaturationDelta;
uniform float uLookLift;
uniform vec3 uLookLiftColor;
uniform vec3 uLookShadowTint;
uniform float uLookShadowStrength;
uniform vec3 uLookHighlightTint;
uniform float uLookHighlightStrength;
// Drawn-style fields (see STYLIZE). Zero leaves the image as it is.
uniform float uStyleBands;
uniform float uStyleHalftone;
uniform float uStyleMisprint;

// Cel shading and print screen on the graded image. Both act on the tone and keep hue and saturation.
vec3 styleTone(vec3 color, float surround) {
  if (uStyleBands > 0.0) {
    // The band comes from the tone of the neighbourhood, so that it follows light and shade, and the
    // grain of a surface (paving stones, plaster) keeps only part of its contrast inside the band.
    float own = dot(color, luma);
    float l = clamp(own * surround, 0.0, 1.0);
    // Bands are even in perceived lightness. Each starts with a soft edge.
    float t = min(sqrt(l) * uStyleBands, uStyleBands - 0.001);
    float soft = clamp(fwidth(t) * 1.5, 0.07, 0.5);
    // Each band sits above its middle: the lowest is deep shade, not black, and the highest reaches white.
    float banded = min((floor(t) + 0.75 + smoothstep(1.0 - soft, 1.0, fract(t))) / uStyleBands, 1.0);
    float gain = min(banded * banded * pow(surround, -0.35) / max(own, 1e-4), 8.0);
    color *= mix(1.0, gain, 0.82 * smoothstep(0.0, 0.004, own));
  }
  if (uStyleHalftone > 0.0) {
    float shade = 1.0 - sqrt(dot(color, luma));
    // A screen of dots at 30 degrees, about seven pixels apart at 1440 rows. Dots grow with the shade.
    float pitch = 7.0 / (1440.0 * uPixel.y);
    vec2 cell = mat2(0.866, 0.5, -0.5, 0.866) * gl_FragCoord.xy / pitch;
    float reach = length(fract(cell) - 0.5);
    float radius = 0.70 * sqrt(clamp((shade - 0.22) / 0.62, 0.0, 1.0));
    float dot_ = 1.0 - smoothstep(radius - 0.7 / pitch, radius + 0.7 / pitch, reach);
    // The dot darkens and the paper between dots lifts, which keeps the mean tone.
    color *= mix(1.0, mix(1.16, 0.46, dot_), uStyleHalftone * smoothstep(0.18, 0.42, shade));
  }
  return clamp(color, 0.0, 1.0);
}

vec3 lookGrade(vec3 color) {
  if (uLookContrastDelta != 0.0) {
    vec3 p = pow(color, vec3(1.0 / 2.2));
    color = pow(clamp((p - 0.45) * (1.0 + uLookContrastDelta) + 0.45, 0.0, 1.0), vec3(2.2));
  }
  if (uLookSaturationDelta != 0.0) color = clamp(mix(vec3(dot(color, luma)), color, 1.0 + uLookSaturationDelta), 0.0, 1.0);
  if (uLookLift != 0.0) color += uLookLift * uLookLiftColor * (1.0 - color);
  if (uLookShadowStrength > 0.0 || uLookHighlightStrength > 0.0) {
    // Luminance-neutral split tone: shift towards each tint's chroma (tint minus its own luma).
    float l = dot(color, luma);
    float shadowWeight = (1.0 - l) * (1.0 - l);
    color += uLookShadowStrength * shadowWeight * (uLookShadowTint - dot(uLookShadowTint, luma));
    color += uLookHighlightStrength * l * l * (uLookHighlightTint - dot(uLookHighlightTint, luma));
  }
  return clamp(color, 0.0, 1.0);
}

vec3 displaySample(vec2 uv) {
  vec3 col = texture(tColor, uv).rgb;
  if (uBloom <= 0.0) return col;
  return col * (1.0 - 0.30 * uBloom * (1.0 - uNight)) + texture(tBloom, uv).rgb * uBloom;
}

vec3 toSRGB(vec3 c) {
  return mix(12.92 * c, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

void main() {
  vec2 delta = vUv - 0.5;
  vec3 color = displaySample(vUv);
  if (uChromatic > 0.0) {
    vec2 offset = delta * dot(delta, delta) * uChromatic;
    color.r = displaySample(vUv + offset).r;
    color.b = displaySample(vUv - offset).b;
  }
  if (uStyleMisprint > 0.0) {
    // Red and blue plates printed out of register, more so towards the corners.
    vec2 slip = vec2(uStyleMisprint * uPixel.x * (0.45 + 2.2 * dot(delta, delta)), 0.0);
    color.r = displaySample(vUv + slip).r;
    color.b = displaySample(vUv - slip).b;
  }
  if (uSharpen > 0.0) {
    vec3 surround = (texture(tColor, vUv + vec2(uPixel.x, 0.0)).rgb +
      texture(tColor, vUv - vec2(uPixel.x, 0.0)).rgb +
      texture(tColor, vUv + vec2(0.0, uPixel.y)).rgb +
      texture(tColor, vUv - vec2(0.0, uPixel.y)).rgb) * 0.25;
    vec3 contrast = texture(tColor, vUv).rgb * 0.99999 - surround;
    color += clamp(contrast, -color * 0.35, color * 0.35) * uSharpen;
  }
  color = max(color, 0.0) * exp2(displayExposure());
  if (uLookWarmth != 0.0) color *= vec3(1.0 + 0.12 * uLookWarmth, 1.0 + 0.02 * uLookWarmth, 1.0 - 0.14 * uLookWarmth);
  if (uTonemap == 1) color = AgXToneMapping(color);
  if (uTonemap == 2) color = ACESFilmicToneMapping(color);
  if (uTonemap == 3) {
    // Keep the existing dark adaptation and highlight response for night lights.
    float night = smoothstep(0.30, 0.90, uNight);
    if (night >= 1.0) color = AgXToneMapping(color);
    else if (night <= 0.0) color = portugalFilmic(color);
    else color = mix(portugalFilmic(color), AgXToneMapping(color), night);
  }
  color = clamp(color, 0.0, 1.0);
  color = lookGrade(color);
  if (uStyleBands > 0.0 || uStyleHalftone > 0.0) {
    // Mean tone of the surface around the pixel over its own tone, measured before exposure. The taps
    // reach past single paving stones, and a tap much brighter or darker than the pixel is left out, so
    // that the edge of a cast shadow stays a hard edge.
    float surround = 1.0;
    if (uStyleBands > 0.0) {
      float reach = 1.0 / (1440.0 * uPixel.y);
      float own = max(dot(texture(tColor, vUv).rgb, luma), 1e-5);
      float sum = own, weight = 1.0;
      for (int k = 0; k < 12; k++) {
        float turn = 0.5235988 * float(k);
        vec2 offset = vec2(cos(turn), sin(turn)) * uPixel * reach * (k % 2 == 0 ? 17.0 : 7.0);
        float tap = max(dot(texture(tColor, vUv + offset).rgb, luma), 1e-5);
        float alike = 1.0 - smoothstep(0.8, 1.25, abs(log(tap / own)));
        sum += tap * alike;
        weight += alike;
      }
      surround = clamp(sum / weight / own, 0.25, 4.0);
    }
    color = styleTone(color, surround);
  }
  if (uFilter == 1) color = texture(tLisbon, (color * (uLutSize - 1.0) + 0.5) / uLutSize).rgb;
  if (uFilter == 2) color = clamp(pow(color, vec3(1.09, 0.99, 0.91)) * vec3(0.97, 1.01, 1.035), 0.0, 1.0);
  if (uFilter == 3) color = vec3(dot(color, luma));
  color *= 1.0 - uVignette * smoothstep(0.08, 0.49, dot(delta, delta));
  fragColor = vec4(uEncode ? toSRGB(color) : color, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Wide-scale ambient obscurance (High and Ultra only). Three passes run after
// the unchanged contact SSAO resolve: a horizon search at WIDE_AO scale, a
// separable depth-aware blur, and a multiplicative resolve, so the combined
// result is (1 - contact) * (1 - wide). Low and Medium never compile them.
// ---------------------------------------------------------------------------
const WIDE_COMMON = /* glsl */`
uniform float uWideRange;

// World radius grows with distance: clamp(distance * scale, min, max) metres.
float wideRadius(float distance) {
  return clamp(distance * ${glslFloat(WIDE_AO.radiusScale)}, ${glslFloat(WIDE_AO.minRadius)}, ${glslFloat(WIDE_AO.maxRadius)});
}
float wideFade(float distance) {
  return 1.0 - smoothstep(uWideRange * ${glslFloat(WIDE_AO.fadeStart)}, uWideRange, distance);
}
// View-distance change per full-resolution pixel on the local surface. The
// smaller one-sided difference ignores silhouettes. A sky neighbour reads as
// the far plane, so the other side wins.
float wideGradient(ivec2 c) {
  ivec2 hi = textureSize(tDepth, 0) - 1;
  float d0 = viewDistance(depthAt(c));
  float xa = viewDistance(depthAt(max(c - ivec2(1, 0), ivec2(0))));
  float xb = viewDistance(depthAt(min(c + ivec2(1, 0), hi)));
  float ya = viewDistance(depthAt(max(c - ivec2(0, 1), ivec2(0))));
  float yb = viewDistance(depthAt(min(c + ivec2(0, 1), hi)));
  return max(min(abs(d0 - xa), abs(xb - d0)), min(abs(d0 - ya), abs(yb - d0)));
}
float wideTolerance(float distance, float gradient, float pixels) {
  return min(0.15 + 0.012 * distance + gradient * pixels, 0.5 + 0.06 * distance);
}
`;

export const WIDE_OCCLUSION = HEADER + OCCLUSION_DEPTH + WIDE_COMMON + /* glsl */`
uniform vec2 uSurfaceScale;
uniform int uWideDirections;
uniform int uWideSteps;

vec3 wideTangent(ivec2 center, ivec2 axis, float depth, vec3 p) {
  ivec2 hi = textureSize(tDepth, 0) - 1;
  ivec2 a = max(center - 2 * axis, ivec2(0));
  ivec2 b = min(center + 2 * axis, hi);
  float da = depthAt(a), db = depthAt(b);
  vec3 before = p - positionAt(a, viewDistance(da));
  vec3 after = positionAt(b, viewDistance(db)) - p;
  if (a == center) return after;
  if (b == center) return before;
  float left = (depth - da) / float(dot(vec2(center - a), vec2(axis)));
  float right = (db - depth) / float(dot(vec2(b - center), vec2(axis)));
  float tolerance = max(2.4e-7, 0.06 * max(abs(left), abs(right)));
  if (abs(left - right) <= tolerance) return before + after;
  return abs(left) < abs(right) ? before : after;
}

void main() {
  ivec2 coord = depthCoord(vUv);
  float depth = depthAt(coord);
  float distance = viewDistance(depth);
  fragColor = vec4(0.0, 0.0, 0.0, 1.0);
  if (depth >= 1.0 || distance >= uWideRange || uOrthographic) return;
  vec3 p = positionAt(coord, distance);
  vec3 n = cross(wideTangent(coord, ivec2(1, 0), depth, p), wideTangent(coord, ivec2(0, 1), depth, p));
  n /= max(length(n), 1e-9);

  float radius = wideRadius(distance);
  vec2 reach = uSurfaceScale * radius / max(distance, 1.0);
  // Bound the screen footprint so the nearest pixels keep a finite search.
  reach *= min(1.0, 0.16 / max(max(reach.x, reach.y), 1e-5));
  // Depth-buffer step at this distance (24-bit assumed). Occluders closer than
  // a few steps above the plane are quantisation, not geometry.
  float quantum = distance * distance * 6.0e-8 / uNearFar.x;
  vec2 pixel = floor(gl_FragCoord.xy);
  float phase = fract(dot(pixel, vec2(0.06711056, 0.00583715)) * 52.9829189);
  float jitter = fract(dot(pixel, vec2(0.7548776662, 0.5698402910)));
  vec2 center = (vec2(coord) + 0.5) * uPixel;
  float r2 = radius * radius;
  float total = 0.0;
  for (int i = 0; i < 4; i++) {
    if (i >= uWideDirections) break;
    float angle = (float(i) + phase) / float(uWideDirections) * 3.14159265;
    vec2 direction = vec2(cos(angle), sin(angle)) * reach;
    for (int side = 0; side < 2; side++) {
      vec2 step2 = side == 0 ? direction : -direction;
      float horizon = 0.0;
      for (int s = 0; s < 8; s++) {
        if (s >= uWideSteps) break;
        float t = (float(s) + jitter) / float(uWideSteps);
        vec2 uv = center + step2 * (0.08 + 0.92 * t * t);
        if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
        ivec2 tap = depthCoord(uv);
        float tapDepth = depthAt(tap);
        if (tapDepth >= 1.0) continue;
        vec3 delta = positionAt(tap, viewDistance(tapDepth)) - p;
        float len2 = dot(delta, delta);
        if (len2 >= r2 || len2 < 1e-6) continue;
        float elevation = (dot(n, delta) - 2.5 * quantum) * inversesqrt(len2) - 0.14;
        float falloff = clamp(2.0 * (1.0 - len2 / r2), 0.0, 1.0);
        horizon = max(horizon, elevation * falloff);
      }
      float h = clamp(horizon / 0.86, 0.0, 1.0);
      total += h * (0.4 + 0.6 * h);
    }
  }
  fragColor.r = total / float(2 * uWideDirections);
}
`;

export const WIDE_BLUR_OCCLUSION = HEADER + OCCLUSION_DEPTH + WIDE_COMMON + /* glsl */`
uniform sampler2D tAO;
uniform vec2 uBlurDirection;

const float wideBlurWeights[5] = float[5](1.0, 0.85, 0.6, 0.35, 0.15);

void main() {
  ivec2 size = textureSize(tAO, 0);
  ivec2 center = clamp(ivec2(vUv * vec2(size)), ivec2(0), size - 1);
  ivec2 pixel = depthCoord((vec2(center) + 0.5) / vec2(size));
  float depth = depthAt(pixel);
  float distance = viewDistance(depth);
  fragColor = vec4(0.0, 0.0, 0.0, 1.0);
  if (depth >= 1.0 || distance >= uWideRange) return;
  ivec2 direction = ivec2(round(uBlurDirection));
  float ratio = float(textureSize(tDepth, 0).x) / float(size.x);
  float gradient = wideGradient(pixel);
  float sum = texelFetch(tAO, center, 0).r;
  float total = 1.0;
  for (int i = 1; i <= 4; i++) {
    float tolerance = wideTolerance(distance, gradient, float(i) * ratio);
    for (int side = 0; side < 2; side++) {
      ivec2 coord = clamp(center + direction * (side == 0 ? i : -i), ivec2(0), size - 1);
      ivec2 tap = depthCoord((vec2(coord) + 0.5) / vec2(size));
      float tapDepth = depthAt(tap);
      if (tapDepth >= 1.0) continue;
      float gap = abs(viewDistance(tapDepth) - distance);
      float weight = wideBlurWeights[i] * (1.0 - smoothstep(tolerance, 2.0 * tolerance, gap));
      sum += texelFetch(tAO, coord, 0).r * weight;
      total += weight;
    }
  }
  fragColor.r = sum / total;
}
`;

export const APPLY_WIDE_OCCLUSION = HEADER + OCCLUSION_DEPTH + WIDE_COMMON + /* glsl */`
uniform sampler2D tColor;
uniform sampler2D tAO;
uniform float uWideStrength;

void main() {
  vec3 color = texture(tColor, vUv).rgb;
  ivec2 pixel = depthCoord(vUv);
  float depth = depthAt(pixel);
  float distance = viewDistance(depth);
  fragColor = vec4(color, 1.0);
  if (depth >= 1.0 || distance >= uWideRange || uOrthographic) return;
  ivec2 size = textureSize(tAO, 0);
  vec2 samplePosition = vUv * vec2(size) - 0.5;
  vec2 f = fract(samplePosition);
  ivec2 base = ivec2(floor(samplePosition));
  float ratio = float(textureSize(tDepth, 0).x) / float(size.x);
  float tolerance = wideTolerance(distance, wideGradient(pixel), ratio);
  float sum = 0.0;
  float weightSum = 0.0;
  for (int y = 0; y < 2; y++) {
    for (int x = 0; x < 2; x++) {
      ivec2 coord = clamp(base + ivec2(x, y), ivec2(0), size - 1);
      vec2 uv = (vec2(coord) + 0.5) / vec2(size);
      float tapDepth = depthAt(depthCoord(uv));
      if (tapDepth >= 1.0) continue;
      vec2 weight2 = mix(1.0 - f, f, vec2(float(x), float(y)));
      float gap = abs(distance - viewDistance(tapDepth));
      float weight = weight2.x * weight2.y * (1.0 - smoothstep(tolerance, 2.0 * tolerance, gap));
      sum += texelFetch(tAO, coord, 0).r * weight;
      weightSum += weight;
    }
  }
  float darkness = sum / max(weightSum, 0.005);
  // Bright sunlit pixels keep more of their value, as in the contact resolve.
  float diffuseWeight = 1.0 - 0.45 * smoothstep(0.7, 3.0, dot(color, luma));
  float obscurance = 0.65 * (1.0 - exp(-1.6 * darkness * uWideStrength)) * wideFade(distance) * diffuseWeight;
  fragColor = vec4(color * (1.0 - obscurance), 1.0);
}
`;
