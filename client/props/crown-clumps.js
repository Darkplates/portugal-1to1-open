// Leaf-clump shading for tree crowns on High and Ultra.
// A crown lobe is a smooth ellipsoid. On the upper tiers its surface is split
// into a 3D Voronoi field of leaf clumps: each clump is shaded as a small dome
// (its own lit and shaded side), the gaps between clumps fall into shade, the
// silhouette keeps only clump cores so sky shows through a scalloped edge, and
// the outer leaves glow when the sun is behind them. The clump size follows the
// pixel footprint between fixed model-space octaves, so near crowns show small
// clusters and far crowns a coarse textured canopy without swimming.

export const CROWN_CLUMPS = Object.freeze({
  cell: 0.2, // finest clump spacing in model metres (about one leaf spray)
  octaves: 4, // cell, 2, 4 and 8 cells
  blend: [0.3, 0.7], // share of each octave step over which the next octave fades in (forest canopy switch)
  pixels: 9.0, // target clump spacing on screen, in pixels
  jitter: 0.9, // feature point spread inside a cell
  warp: 0.3, // domain warp that makes the clump outlines ragged
  radius: 0.62, // dome radius as a fraction of the cell
  bend: 0.55, // how far the clump normal replaces the lobe normal
  scatter: 0.45, // random leaf tilt mixed into each dome normal
  crevice: 0.55, // light left at the bottom of the gaps between clumps
  rim: 0.55, // facing below which the silhouette is cut back to clump cores
  core: 0.8, // near the eye the shrunken inner lobe keeps only clump cores
  coreLight: 1.45, // brightens the shrunken inner lobe toward the card shade
  hue: 0.14, // per-clump tint spread
  backlight: 0.36, // sun glow through the outer leaves
  cardFade: [45, 85], // metres over which the leaf cards hand over to the clumped lobes
});

export function leafyCrownsEnabled() {
  const flag = globalThis.PORTUGAL_LEAFY_CROWNS;
  return !(flag === 0 || flag === false || flag === '0');
}

// 1 on High and Ultra, 0 otherwise. Quality changes take effect without a recompile.
export function crownClumpUniform(settings) {
  return { get value() {
    const quality = settings?.quality;
    return Number(quality === 'high' || quality === 'ultra');
  } };
}

const f = value => value.toFixed(4);
const C = CROWN_CLUMPS;

// GLSL for the nearest clump centre among the eight cells around p (cell
// units), given a float hash of a vec3. The function returns the offset from
// that centre and writes its distance and random seed. Shared with the forest
// stand crowns of the landscape scatter.
export function clumpCellGlsl(name, hash, jitter) {
  return `  // Nearest clump centre among the eight cells around p (cell units).
  // Returns the offset from that centre and its random seed.
  vec3 ${name}(vec3 p, out float nearest, out vec3 seed) {
    vec3 base = floor(p - 0.5);
    nearest = 64.0;
    vec3 best = vec3(0.0);
    for (int k = 0; k < 8; k++) {
      vec3 cell = base + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
      vec3 random = vec3(${hash}(cell), ${hash}(cell + 17.31), ${hash}(cell + 41.7));
      vec3 q = p - (cell + 0.5 + ${f(jitter)} * (random - 0.5));
      float d = dot(q, q) / ((0.8 + 0.4 * random.y) * (0.8 + 0.4 * random.y));
      if (d < nearest) { nearest = d; best = q; seed = random; }
    }
    nearest = sqrt(nearest);
    return best;
  }
`;
}

const VERTEX = /* glsl */ `
  #ifdef USE_INSTANCING
    mat3 propClumpBasis = mat3(modelViewMatrix) * mat3(instanceMatrix);
  #else
    mat3 propClumpBasis = mat3(modelViewMatrix);
  #endif
  vPropClumpX = normalize(propClumpBasis[0]);
  vPropClumpZ = normalize(propClumpBasis[2]);
`;

const FRAGMENT_HEAD = /* glsl */ `
  uniform float uPropCrownClumps;
  varying vec3 vPropClumpX;
  varying vec3 vPropClumpZ;

${clumpCellGlsl('propClumpCell', 'propTreeHash', C.jitter)}
  // One octave: x distance to the clump core in dome radii, y dome height,
  // z clump id; the normal is the dome normal tilted by a per-clump leaf angle.
  vec3 propClumpOctave(vec3 position, float cell, out vec3 clumpNormal) {
    vec3 p = position / cell;
    p += ${f(C.warp)} * sin(p.yzx * 2.3 + 1.7 * sin(p.zxy * 1.9));
    float nearest; vec3 seed;
    vec3 q = propClumpCell(p, nearest, seed);
    float d = nearest / ${f(C.radius)};
    clumpNormal = normalize(q / max(length(q), 1e-4) + ${f(C.scatter)} * (2.0 * seed.zxy - 1.0));
    return vec3(d, sqrt(max(0.0, 1.0 - min(d * d, 1.0))), seed.x);
  }
`;

// Runs inside the lobe-surface branch, before the old leaf shading.
const SURFACE_HEAD = /* glsl */ `
  bool propClumpsOn = uPropCrownClumps > 0.5;
  if (propClumpsOn) {
    float level = clamp(log2(max(treeWidth * ${f(C.pixels)}, 1e-4) / ${f(C.cell)}), 0.0, ${f(C.octaves - 1)});
`;
const OCTAVE_DITHER = /* glsl */ `
    float octave = floor(level);
    float blend = level - octave;
    // One octave per pixel: the next one takes over through a screen-space
    // dither that temporal anti-aliasing resolves into a blend.
    float pick = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float cell = ${f(C.cell)} * exp2(octave + step(pick, blend) * step(octave, ${f(C.octaves - 2)}));
    vec3 clumpNormal;
    vec3 clump = propClumpOctave(treePosition, cell, clumpNormal);
`;
// The next octave fades in over the middle of each step. Both octaves feed one
// continuous field, so the cut-out morphs from fine to coarse clumps instead of
// switching per pixel through a fixed screen pattern.
const OCTAVE_BLEND = /* glsl */ `
    float octave = floor(level);
    float blend = smoothstep(${f(C.blend[0])}, ${f(C.blend[1])}, level - octave) * step(octave, ${f(C.octaves - 2)});
    float cell = ${f(C.cell)} * exp2(octave);
    vec3 clumpNormal = vec3(0.0, 1.0, 0.0);
    vec3 clump = vec3(0.0);
    if (blend < 1.0) clump = propClumpOctave(treePosition, cell, clumpNormal);
    if (blend > 0.0) {
      vec3 coarseNormal;
      vec3 coarse = propClumpOctave(treePosition, 2.0 * cell, coarseNormal);
      clump = mix(clump, coarse, blend);
      clumpNormal = normalize(mix(clumpNormal, coarseNormal, blend) + vec3(0.0, 1e-4, 0.0));
    }
`;

// The octave blend belongs to the forest canopy work and follows its switch.
function forestCanopyOn() {
  const flag = globalThis.PORTUGAL_FOREST_CANOPY;
  return !(flag === 0 || flag === false || flag === '0');
}
const SURFACE_TAIL = /* glsl */ `
    vec3 towardEye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
    float facing = dot(normal, towardEye);
    // Silhouette: keep only clump cores where the lobe turns away from the eye.
    float edge = 1.0 - smoothstep(0.0, ${f(C.rim)}, facing);
    // Inside the leaf cards the shrunken lobe becomes a perforated mass of inner clumps.
    float cut = mix(mix(2.5, 0.62, edge), mix(${f(C.core)}, 0.55, edge), smoothstep(0.2, 0.8, vPropLeafCore));
    if (clump.x > cut) discard;
    vec3 clumpY = normalize(cross(vPropClumpZ, vPropClumpX));
    vec3 clumpView = normalize(clumpNormal.x * vPropClumpX + clumpNormal.y * clumpY + clumpNormal.z * vPropClumpZ);
    normal = normalize(mix(normal, clumpView, ${f(C.bend)} * (0.4 + 0.6 * clump.y)));
    float crevice = mix(${f(C.crevice)}, 1.0, smoothstep(0.0, 0.6, clump.y));
    vec3 tint = mix(vec3(1.0 - ${f(C.hue)}, 1.0, 1.0 + 0.6 * ${f(C.hue)}),
      vec3(1.0 + 0.9 * ${f(C.hue)}, 1.0 + 0.45 * ${f(C.hue)}, 1.0 - ${f(C.hue)}), clump.z);
    diffuseColor.rgb *= tint * crevice * mix(1.0, ${f(C.coreLight)}, vPropLeafCore);
    propFoliageGlow = (0.4 + 0.6 * clump.y) * (0.45 + 0.55 * edge) * (1.0 - 0.7 * vPropLeafCore);
  }
`;

const CARD = /* glsl */ `
  if (uPropCrownClumps > 0.5) propFoliageGlow = 0.85 * leaf.r + 0.25;
`;

const LIGHT = /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
  if (propFoliageGlow > 0.0) {
    // Light passing through thin leaves toward the eye: strongest looking into the sun.
    vec3 towardEye = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition);
    float into = max(0.0, dot(-towardEye, directionalLights[0].direction));
    float glow = ${f(C.backlight)} * propFoliageGlow * (0.18 + 0.82 * into * into * into);
    reflectedLight.directDiffuse += glow * directionalLights[0].color * diffuseColor.rgb *
      vec3(0.9, 1.05, 0.62) * smoothstep(0.0, 0.25, directionalLights[0].direction.y + 0.2);
  }
  #endif
`;

// Each edit is an anchor in the crown program and the text that replaces it.
function edits(shader) {
  return [
    ['vertexShader', '#include <project_vertex>', '#include <project_vertex>\n' + VERTEX],
    ['vertexShader', 'float leaves = 1.0 - smoothstep(1024.0, 3600.0, propCrownDistance2);',
      `float leaves = 1.0 - smoothstep(mix(1024.0, ${f(C.cardFade[0] ** 2)}, uPropCrownClumps),
        mix(3600.0, ${f(C.cardFade[1] ** 2)}, uPropCrownClumps), propCrownDistance2);`],
    ['fragmentShader', 'vec3 propBark(', FRAGMENT_HEAD + '\n      vec3 propBark('],
    ['fragmentShader', 'vec3 treePosition = vPropTreePosition;',
      'vec3 treePosition = vPropTreePosition;\n      float propFoliageGlow = 0.0;'],
    ['fragmentShader', 'float leafShade = 1.0;', 'float leafShade = 1.0;\n' + SURFACE_HEAD +
      (forestCanopyOn() ? OCTAVE_BLEND : OCTAVE_DITHER) + SURFACE_TAIL],
    ['fragmentShader', 'if (treeWidth < 0.19) {', 'if (treeWidth < 0.19 && !propClumpsOn) {'],
    ['fragmentShader', 'normal = normalize(normal + vec3(leaf.gb - 0.5, 0.0) * 0.42);',
      'normal = normalize(normal + vec3(leaf.gb - 0.5, 0.0) * 0.42);\n' + CARD],
    ['fragmentShader', '#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + LIGHT],
  ];
}

// Adds the clump shading to the colour program of a crown material. The
// shadow programs keep the plain lobes so the cast shadow stays solid. A
// program without every anchor (not a lit crown program) is left as it is.
export function patchCrownClumps(shader, uniform) {
  const list = edits(shader);
  if (!list.every(([stage, anchor]) => shader[stage]?.includes(anchor))) return false;
  for (const [stage, anchor, text] of list) shader[stage] = shader[stage].replace(anchor, text);
  shader.vertexShader = 'uniform float uPropCrownClumps;\nvarying vec3 vPropClumpX;\nvarying vec3 vPropClumpZ;\n' +
    shader.vertexShader;
  shader.uniforms.uPropCrownClumps = uniform;
  return true;
}

// Wraps a crown material built by createCrownMaterial. With the switch off the
// material is returned untouched, so its program and output stay as before.
export function withCrownClumps(material, uniform) {
  if (!uniform || !leafyCrownsEnabled()) return material;
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  // The octave change differs with the forest canopy switch, so the program key follows it.
  const blended = forestCanopyOn();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    patchCrownClumps(shader, uniform);
  };
  material.customProgramCacheKey = function () {
    return `${key ? key.call(this) : ''}${blended ? ':octave-blend' : ''}:crown-clumps`;
  };
  return material;
}
