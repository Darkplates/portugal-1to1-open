// Cloud dome: the marched clouds of the reflection environment as one map of the upper hemisphere, with the
// azimuth across (it wraps) and the elevation up, both linear in angle. The cloud buffer of the screen only
// covers the main view, so water and mirrored views read the clouds they reflect from this map.
// Texels hold what the cloud pass writes: premultiplied radiance and opacity.

export const CLOUD_DOME_SIZE = Object.freeze([1024, 256]);

const TURN = 2 * Math.PI, QUARTER = Math.PI / 2;

// Map coordinates of a direction; a falling direction reads the horizon row.
export function cloudDomeUV([x, y, z]) {
  const azimuth = Math.abs(x) + Math.abs(z) < 1e-5 ? 0 : Math.atan2(z, x);
  return [azimuth / TURN + 0.5, Math.asin(Math.min(1, Math.max(0, y))) / QUARTER];
}

export function cloudDomeRay([u, v]) {
  const azimuth = (u - 0.5) * TURN, elevation = v * QUARTER;
  return [Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth)];
}

export const CLOUD_DOME_GLSL = /* glsl */ `
vec2 portugalCloudDomeUV(vec3 direction) {
  float azimuth = abs(direction.x) + abs(direction.z) < 0.00001 ? 0.0 : atan(direction.z, direction.x);
  return vec2(azimuth * 0.15915494 + 0.5, asin(clamp(direction.y, 0.0, 1.0)) * 0.63661977);
}
vec3 portugalCloudDomeRay(vec2 uv) {
  float azimuth = (uv.x - 0.5) * 6.28318531, elevation = uv.y * 1.57079633;
  return vec3(cos(elevation) * cos(azimuth), sin(elevation), cos(elevation) * sin(azimuth));
}
vec4 portugalCloudDome(sampler2D dome, vec3 direction) {
  return texture2D(dome, portugalCloudDomeUV(direction));
}
`;

// One face of the environment cube lays its share of the hemisphere into the dome. skyDomeFace takes a world
// direction to the clip space of that face, and skyDomeSource is the cloud buffer marched for it.
export const CLOUD_DOME_FRAGMENT = /* glsl */ `
varying vec2 vUV;
uniform sampler2D skyDomeSource;
uniform mat4 skyDomeFace;
${CLOUD_DOME_GLSL}
void main() {
  vec4 clip = skyDomeFace * vec4(portugalCloudDomeRay(vUV), 0.0);
  if (clip.w <= 0.0) discard;
  vec2 face = clip.xy / clip.w;
  // Neighbouring faces overlap by a hair, so no texel on a seam stays unwritten.
  if (max(abs(face.x), abs(face.y)) > 1.004) discard;
  gl_FragColor = texture2D(skyDomeSource, clamp(face * 0.5 + 0.5, 0.0, 1.0));
}
`;
