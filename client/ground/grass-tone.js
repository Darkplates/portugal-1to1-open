// Lawn tone shared by the painted lawn and the grass blades over it.
//
// Large patches of deeper and paler green and small worn, straw-coloured
// patches. The ground shader and the blade shader evaluate the same field in
// zone metres folded to GRASS_TONE_PERIOD, so blades and the surface under
// them change colour together and the lawn reads the same near and far. The
// noise lattice wraps at the period, so the fold leaves no seam.
export const GRASS_TONE_PERIOD = 4096;

// Kept terse: it is part of the terrain shader's source budget. The hash is
// sine-free because the blade vertex shader and the ground fragment shader
// must agree, and GPUs evaluate sin() of large arguments differently.
// gtField(p), p in metres folded to the period, is (vigour from -1 pale to 1
// deep green, worn patch weight).
export const GRASS_TONE_GLSL = /* glsl */ `
float gtH(vec2 i, float n) {
 vec3 p = fract(mod(i, n).xyx * 0.1031);
 p += dot(p, p.yzx + 33.33);
 return fract((p.x + p.y) * p.z);
}
float gtN(vec2 p, float s) {
 float n = ${GRASS_TONE_PERIOD}.0 / s;
 p /= s;
 vec2 i = floor(p), f = smoothstep(0., 1., fract(p));
 return mix(mix(gtH(i, n), gtH(i + vec2(1, 0), n), f.x), mix(gtH(i + vec2(0, 1), n), gtH(i + 1.0, n), f.x), f.y);
}
vec2 gtField(vec2 p) {
 return vec2(clamp(1.44 * gtN(p, 64.0) + 0.96 * gtN(p + 19.0, 16.0) - 1.2, -1., 1.),
  smoothstep(1.0, 1.2, gtN(p + 7.0, 8.0) * (0.6 + gtN(p + 41.0, 32.0))));
}
vec3 gtTone(vec3 c, vec2 f) {
 c *= mix(vec3(1), f.x > 0.0 ? vec3(0.86, 0.97, 0.82) : vec3(1.12, 1.06, 0.86), abs(f.x) * 0.75);
 return mix(c, vec3(.29, .25, .12), f.y * .6);
}
`;

/** True when the lawn detail (blades and the matching ground tone) is on. */
export function grassDetailEnabled(quality) {
  return (quality === 'high' || quality === 'ultra') && globalThis.PORTUGAL_GRASS_BLADES !== 0;
}

/** Uniform that turns the ground half of the lawn tone on with the quality. */
export function grassDetailUniform(ctx) {
  return { get value() { return Number(grassDetailEnabled(ctx.settings?.quality)); } };
}
