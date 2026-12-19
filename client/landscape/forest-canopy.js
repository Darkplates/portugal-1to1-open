// Forest stand crowns and trunks of the landscape scatter on High and Ultra.
// The stand crowns are a few smooth ellipsoid lobes per tree. Here their
// surface is split into a 3D Voronoi field of leaf clumps in metres: each
// clump is shaded as a small dome with its own tint, the gaps between clumps
// fall into shade, the silhouette keeps only clump cores so sky shows through a
// ragged edge, and the outer leaves glow against the sun. Every species uses
// one clump size, so the cut-out never switches between octaves: once a clump
// shrinks to a few pixels, the cut-out closes and the shading settles on its
// own mean colour, which keeps the far canopy the colour of the near crowns.
// Trunks get round shading, bark furrows, a darker damp foot and a flare.
import { clumpCellGlsl } from '../props/crown-clumps.js';

export const FOREST_CANOPY = Object.freeze({
  // Clump spacing in metres per species: broadleaf, pine, eucalyptus, oak, laurel, conifer.
  cell: [0.62, 0.55, 0.6, 0.55, 0.6, 0.5],
  // Vertical stretch of the clump field: above 1 flattens clumps into tufts, below 1 hangs them.
  stretch: [1.0, 1.25, 0.85, 1.05, 1.0, 1.1],
  // Share of the crown face cut away between clumps: the gaps show the shaded inside of the
  // crown, and sky where they line up at the silhouette. Sparse crowns have more.
  holes: [0.2, 0.3, 0.42, 0.12, 0.12, 0.22],
  aerialCell: 1.8, // clump spacing on the aerial stand envelopes, whose lobes are already shaded
  jitter: 0.85, // feature point spread inside a cell
  warp: 0.32, // domain warp that makes the clump outlines ragged
  radius: 0.62, // dome radius as a fraction of the cell
  bend: 0.3, // how far the clump normal replaces the lobe normal
  scatter: 0.3, // random leaf tilt mixed into each dome normal
  crevice: 0.66, // light left at the bottom of the gaps between clumps
  rim: 1.0, // facing below which the silhouette is cut back to clump cores
  core: 0.55, // dome radii kept at the silhouette
  backHoles: 0.6, // holes in the far side of a crown, as a fraction of those in the near side
  inner: 0.6, // light on the inside of a crown seen through a gap
  hue: 0.06, // per-clump tint spread
  // Share of the crown colour turned to grey per species on the stand trees (the aerial
  // envelopes already carry their own species colour): eucalyptus foliage is grey-green.
  grey: [0.0, 0.0, 0.35, 0.0, 0.0, 0.0],
  backlight: 0.22, // sun glow through the outer leaves
  resolve: [0.12, 0.35], // pixel footprint in cells over which the clump shading fades to its mean
  cutResolve: [0.08, 0.2], // pixel footprint in cells over which the holes close
  bump: 0.1, // crown surface displacement, as a fraction of the crown size
  leaf: 0.42, // leaf tuft spacing as a fraction of the clump spacing
  leafResolve: [0.25, 0.7], // pixel footprint in tufts over which the tufts fade out
  leafDark: 0.82, // light left between tufts
  leafTilt: 0.3, // how far each tuft tilts the clump normal
  // Pine crowns: height of the crown base and vertical squash (fractions of the tree height) and widening.
  pineUmbrella: [0.64, 0.5, 1.15],
  flare: 0.3, // trunk foot widening
  // Past the resolve band the stand reads as one canopy: its normal turns this far toward a
  // normal halfway (farUp) between the eye and world up, so no lobe facets show and the
  // light matches the old far stands, and its colour is scaled to the old far stand colour.
  farFlat: 0.7,
  farUp: 0.6,
  farShade: 0.84,
});

export function forestCanopyEnabled() {
  const flag = globalThis.PORTUGAL_FOREST_CANOPY;
  return !(flag === 0 || flag === false || flag === '0');
}

// 1 on High and Ultra, 0 otherwise. Quality changes take effect without a recompile.
export function forestCanopyUniform(settings) {
  return { get value() {
    const quality = settings?.quality;
    return Number(quality === 'high' || quality === 'ultra');
  } };
}

const C = FOREST_CANOPY;
const f = value => value.toFixed(4);
// Clump feature points are about one per cubic cell, so the distance to the
// nearest one exceeds r with probability exp(-4/3 pi r^3). The cut that removes
// a share h of the surface is that distance, in dome radii.
export const holeCut = h => Math.cbrt(-Math.log(h) * 3 / (4 * Math.PI)) / C.radius;
const vec = values => values.map(f).join(', ');
// Mean of the clump and tuft shading over a crown face; the domes cover about
// 0.62 of the face and the tuft domes average one half.
const clumpMean = C.crevice + (1 - C.crevice) * 0.62;
const leafMean = C.leafDark + (1 - C.leafDark) * 0.5;

// Species tint, multiplied into the crown pigment: pines dark blue-green,
// eucalyptus grey-green, oaks dark, broadleaf lighter and warmer.
const TINT = [
  [0.98, 1.0, 0.96], [0.8, 0.9, 1.0], [0.98, 1.02, 0.96], [0.84, 0.88, 0.86], [0.92, 0.96, 0.95], [0.82, 0.92, 0.98],
];
// Bark shift per species, multiplied into the trunk pigment: pines a little redder,
// oaks a little darker. Eucalyptus and cork keep the pale trunk pigment of their model.
const BARK = [
  [1.0, 1.0, 1.0], [1.06, 0.96, 0.9], [1.0, 1.0, 1.0], [0.9, 0.88, 0.86], [0.94, 0.94, 0.94], [1.04, 0.95, 0.9],
];

export const FOREST_CANOPY_VERTEX_HEAD = /* glsl */ `
uniform float lsForestCanopy;
varying vec3 lsFcViewNormal;
bool lsFcTreeModel(float m) {
  return m == M_TALL_TREE || m == M_PINE || m == M_EUCALYPTUS || m == M_CRYPTOMERIA || m == M_TIL ||
    m == M_MONTADO_OAK || m == M_OAK;
}
`;

// Runs after the instance and part varyings are written.
export const FOREST_CANOPY_VERTEX = /* glsl */ `
  lsFcViewNormal = vec3(0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
    // View-space surface normal of the unbent lobe, for the silhouette test.
    mat3 fcBasis = mat3(instanceMatrix);
    lsFcViewNormal = mat3(viewMatrix) * mat3(modelMatrix) * fcBasis * (objectNormal /
      vec3(dot(fcBasis[0], fcBasis[0]), dot(fcBasis[1], fcBasis[1]), dot(fcBasis[2], fcBasis[2])));
    if (lsForestCanopy > 0.5 && lsInstance.y < 44.5 && lsFcTreeModel(lsInstance.x)) {
      lsClump.zw = normalize(instanceMatrix[0].xz);
      if (aLandscapePart > 0.5 && aLandscapePart < 1.5) {
        // Swell and dent the smooth lobes so no two crowns share one polygon outline.
        vec3 w = position * 6.5 + lsInstance.z * vec3(13.1, 7.3, 5.7);
        float bump = sin(w.x + 1.4 * sin(w.z * 1.3)) * sin(w.z * 0.8 + 1.6 * sin(w.y * 1.2)) +
          0.5 * sin(w.y * 2.1 + w.x * 0.7);
        // Outward only: the cast shadow comes from the plain lobes, so a dent would self-shadow.
        transformed += objectNormal * (${f(C.bump)} * (0.6 + 0.4 * bump));
        // Pines carry their crown as a flat umbrella over a long bare bole: the two
        // lobes are pressed into the top of the tree as two broad layers.
        if (lsInstance.x == M_PINE) {
          transformed.y = ${f(C.pineUmbrella[0])} + (transformed.y - 0.38) * ${f(C.pineUmbrella[1])};
          transformed.xz *= ${f(C.pineUmbrella[2])};
        }
      } else if ((aLandscapePart < 0.5 || aLandscapePart > 2.5) && position.y < 0.01) {
        // A wider foot on the trunk: only the ground ring of the bole moves.
        transformed.xz *= 1.0 + ${f(C.flare)};
      }
    }
  #endif
`;

export const FOREST_CANOPY_FRAGMENT_HEAD = /* glsl */ `
uniform float lsForestCanopy;
varying vec3 lsFcViewNormal;
const float lsFcCell[6] = float[](${vec(C.cell)});
const float lsFcStretch[6] = float[](${vec(C.stretch)});
const float lsFcCut[6] = float[](${vec(C.holes.map(holeCut))});
const float lsFcBackCut[6] = float[](${vec(C.holes.map(h => holeCut(h * C.backHoles)))});
const float lsFcHoles[6] = float[](${vec(C.holes)});
const vec3 lsFcTint[6] = vec3[](${TINT.map(t => `vec3(${vec(t)})`).join(', ')});
const float lsFcGrey[6] = float[](${vec(C.grey)});
const vec3 lsFcBark[6] = vec3[](${BARK.map(t => `vec3(${vec(t)})`).join(', ')});

// 0 broadleaf, 1 pine, 2 eucalyptus, 3 cork and holm oak, 4 laurel, 5 other conifer; -1 not a stand tree.
int lsFcSpecies(float m, float k) {
  if (m == M_PINE) return 1;
  if (m == M_EUCALYPTUS) return 2;
  if (m == M_MONTADO_OAK || m == M_OAK) return k < 44.5 ? 3 : -1;
  if (m == M_CRYPTOMERIA) return 5;
  if (m == M_TIL || m == M_LAUREL_DOME) return 4;
  if (m == M_TALL_TREE) return k == C_LAUREL ? 4 : (k < 41.5 ? 0 : -1);
  if (m == M_CANOPY || m == M_CANOPY_DETAIL || m == M_SINTRA_CANOPY) {
    int crown = int(k + 0.5);
    return crown == 1 ? 4 : crown == 2 ? 1 : crown == 3 ? 5 : crown == 4 ? 2 : crown == 5 ? 5 : 0;
  }
  return -1;
}

bool lsFcStandModel(float m) {
  return m == M_TALL_TREE || m == M_PINE || m == M_EUCALYPTUS || m == M_CRYPTOMERIA || m == M_TIL ||
    m == M_MONTADO_OAK || m == M_OAK || m == M_LAUREL_DOME || m == M_CANOPY || m == M_CANOPY_DETAIL ||
    m == M_SINTRA_CANOPY;
}

float lsFcHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
${clumpCellGlsl('lsFcClumpCell', 'lsFcHash', C.jitter)}

// Model basis of the instance from its yaw (lsClump.zw) to view space.
vec3 lsFcToView(vec3 n, vec2 basis, mat3 view) {
  return normalize(view * vec3(dot(vec2(basis.x, -basis.y), n.xz), n.y, dot(basis.yx, n.xz)));
}
`;

// Runs where the fragment reads its model and species IDs. Interpolation leaves
// them a few ulps off the integers, which made exact model tests fail on
// scattered pixels of a crown; stand trees use the rounded IDs.
export const FOREST_CANOPY_IDS = /* glsl */ `
        if (lsForestCanopy > 0.5 && lsFcStandModel(round(lsInstance.x))) {
          m = round(lsInstance.x);
          k = round(lsInstance.y);
        }`;

// Runs in the colour stage after the pigment of the instance is known and
// before it is written. Declares the values the normal and light stages use.
export const FOREST_CANOPY_SURFACE = /* glsl */ `
  float fcWeight = 0.0, fcGlow = 0.0;
  vec3 fcNormal = vec3(0.0);
  if (lsForestCanopy > 0.5 && maquis <= 0.0 && lsTreeAutumn >= 0.0) {
    int fcSpecies = lsFcSpecies(m, k);
    bool fcAerial = m == M_CANOPY || m == M_CANOPY_DETAIL || m == M_SINTRA_CANOPY;
    bool fcCrown = fcSpecies >= 0 && lsPart > 0.5 && lsPart < 1.5;
    if (fcCrown) {
      float cell = fcAerial ? ${f(C.aerialCell)} : lsFcCell[fcSpecies];
      float stretch = lsFcStretch[fcSpecies];
      vec3 p = lsStone / cell;
      p.y *= stretch;
      p += variation * vec3(17.3, 5.1, 11.7);
      p += ${f(C.warp)} * sin(p.yzx * 2.3 + 1.7 * sin(p.zxy * 1.9));
      float nearest; vec3 seed;
      vec3 q = lsFcClumpCell(p, nearest, seed);
      float d = nearest / ${f(C.radius)};
      float dome = sqrt(max(0.0, 1.0 - min(d * d, 1.0)));
      // Cells per pixel: past the resolve bands the holes close and the shading settles on its mean.
      // The pixel is measured across the view ray, so a surface seen at a grazing angle
      // keeps the resolution of its distance instead of smearing into one long streak.
      vec3 fcRay = normalize(vViewPosition);
      vec3 fcDx = dFdx(vViewPosition), fcDy = dFdy(vViewPosition);
      float fcPixel = max(length(fcDx - dot(fcDx, fcRay) * fcRay), length(fcDy - dot(fcDy, fcRay) * fcRay));
      float footprint = fcPixel / cell;
      float resolve = 1.0 - smoothstep(${f(C.resolve[0])}, ${f(C.resolve[1])}, footprint);
      float holes = 1.0 - smoothstep(${f(C.cutResolve[0])}, ${f(C.cutResolve[1])}, footprint);
      vec3 towardEye = normalize(vViewPosition);
      float facing = abs(dot(normalize(lsFcViewNormal), towardEye));
      float edge = 1.0 - smoothstep(0.04, ${f(C.rim)}, facing);
      if (edge > 0.0 && holes > 0.0) {
        // Toward the silhouette the clump field is read on the plane facing the eye,
        // so the clumps there stay round on screen instead of streaking along the
        // grazing surface, and the near and far sides of the lobe open together.
        vec3 eyeWorld = normalize(transpose(mat3(viewMatrix)) * towardEye);
        vec2 b = lsClump.zw;
        vec3 eyeStone = vec3(b.x * eyeWorld.x + b.y * eyeWorld.z, eyeWorld.y, b.x * eyeWorld.z - b.y * eyeWorld.x);
        vec3 plane = (lsStone - dot(lsStone, eyeStone) * eyeStone) / cell + variation * vec3(17.3, 5.1, 11.7);
        float planeNearest; vec3 planeSeed;
        vec3 planeQ = lsFcClumpCell(plane, planeNearest, planeSeed);
        float blend = smoothstep(0.3, 0.8, edge);
        d = mix(d, planeNearest / ${f(C.radius)}, blend);
        dome = sqrt(max(0.0, 1.0 - min(d * d, 1.0)));
        if (blend > 0.5) seed = planeSeed;
      }
      // Gaps between clumps open onto the shaded inside of the crown; at the
      // silhouette only clump cores remain, so sky shows through a ragged edge.
      float cut = mix(gl_FrontFacing ? lsFcCut[fcSpecies] : lsFcBackCut[fcSpecies], ${f(C.core)}, edge);
      if (d > mix(9.0, cut, holes)) discard;
      float crevice = mix(${f(C.crevice)}, 1.0, smoothstep(0.0, 0.6, dome));
      // Mean of the clump shading over the surface, including the holes while they are open.
      float meanShade = mix(${f(clumpMean)}, ${f(clumpMean * C.inner)}, lsFcHoles[fcSpecies] * 0.7 * holes);
      vec3 tint = mix(vec3(1.0 - ${f(C.hue)}, 1.0, 1.0 + 0.5 * ${f(C.hue)}),
        vec3(1.0 + 0.5 * ${f(C.hue)}, 1.0 + 0.3 * ${f(C.hue)}, 1.0 - ${f(C.hue)}), seed.x);
      float inside = gl_FrontFacing ? 1.0 : ${f(C.inner)};
      vec3 clumpNormal = q / max(length(q), 1e-4);
      clumpNormal.y *= stretch;
      clumpNormal = normalize(normalize(clumpNormal) + ${f(C.scatter)} * (2.0 * seed.zxy - 1.0));
      // Leaf tufts inside each clump: a finer cell field with its own small domes,
      // normalised to a mean of one so it fades out without a shift in colour.
      float leafCell = cell * ${f(C.leaf)};
      float leafResolve = resolve * (1.0 - smoothstep(${f(C.leafResolve[0])}, ${f(C.leafResolve[1])}, fcPixel / leafCell));
      if (leafResolve > 0.0) {
        float leafNearest; vec3 leafSeed;
        vec3 leafQ = lsFcClumpCell(lsStone / leafCell + seed * 37.0, leafNearest, leafSeed);
        float leafD = leafNearest / ${f(C.radius)};
        float leafDome = sqrt(max(0.0, 1.0 - min(leafD * leafD, 1.0)));
        float leafShade = mix(${f(C.leafDark)}, 1.0, leafDome) * (0.92 + 0.16 * leafSeed.y) / ${f(leafMean)};
        crevice *= mix(1.0, leafShade, leafResolve);
        clumpNormal = normalize(clumpNormal + ${f(C.leafTilt)} * leafResolve * leafQ / max(length(leafQ), 1e-4));
      }
      // Divided by its mean, so a crown keeps the colour of the plain lobe on average
      // and the far canopy and terrain match the near stands.
      if (!fcAerial) pigment = mix(pigment, vec3(dot(pigment, vec3(0.3, 0.59, 0.11))), lsFcGrey[fcSpecies]);
      pigment *= lsFcTint[fcSpecies] * mix(vec3(1.0), inside * crevice * tint / meanShade, resolve);
      // Past the resolve band the stand reads as one canopy: the colour moves to the
      // far stand colour and the normal turns toward farNormal, so the lobe facets disappear.
      float far = 1.0 - resolve;
      pigment *= mix(1.0, ${f(C.farShade)}, far);
      vec3 farNormal = normalize(mix(normalize(vViewPosition), mat3(viewMatrix)[1], ${f(C.farUp)}));
      fcNormal = normalize(mix(lsFcToView(clumpNormal, lsClump.zw, mat3(viewMatrix)), farNormal, far));
      fcWeight = mix(gl_FrontFacing ? ${f(C.bend)} * (0.4 + 0.6 * dome) : 0.0, ${f(C.farFlat)}, far);
      fcGlow = (0.4 + 0.6 * dome * resolve) * (0.45 + 0.55 * edge) * inside;
    } else if (fcSpecies >= 0 && !fcAerial && (lsPart < 0.5 || lsPart > 2.5) && lsTor.y < 0.62) {
      // Bark: vertical furrows (plates on pines), a darker damp foot, round shading.
      vec3 bark = lsFcBark[fcSpecies];
      float around = atan(lsStone.z, lsStone.x);
      float girth = max(length(lsStone.xz), 0.05);
      float pixel = length(lsStoneWidth);
      vec2 grain = fcSpecies == 1 ? vec2(around * girth * 2.4, lsStone.y * 1.6) : vec2(around * girth * 3.0, lsStone.y * 0.3);
      float furrow = mix(lsNoise(grain + variation * 13.0), 0.5, smoothstep(0.03, 0.12, pixel));
      float plates = fcSpecies == 1 ? 0.55 + 0.7 * smoothstep(0.35, 0.6, furrow) : 0.7 + 0.55 * furrow;
      float foot = 1.0 - smoothstep(0.0, 0.9, lsStone.y);
      vec3 base = fcSpecies == 2 || fcSpecies == 3 && lsPart > 2.5 ? pigment : pigment * bark;
      pigment = base * plates * mix(1.0, 0.72, foot) * mix(vec3(1.0), vec3(0.9, 0.97, 0.85), foot * 0.5);
      if (lsTor.y < 0.36 && lsPart < 0.5) {
        fcNormal = lsFcToView(normalize(vec3(lsStone.x, 0.0, lsStone.z)), lsClump.zw, mat3(viewMatrix));
        fcWeight = 0.85;
      }
    }
  }
`;

export const FOREST_CANOPY_NORMAL = /* glsl */ `
  if (fcWeight > 0.0) normal = normalize(mix(normal, fcNormal, fcWeight));
`;

export const FOREST_CANOPY_LIGHT = /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
  if (fcGlow > 0.0) {
    // Light passing through thin leaves toward the eye: strongest looking into the sun.
    vec3 fcEye = normalize(vViewPosition);
    float into = max(0.0, dot(-fcEye, directionalLights[0].direction));
    float glow = ${f(C.backlight)} * fcGlow * (0.15 + 0.85 * into * into * into);
    reflectedLight.directDiffuse += glow * directionalLights[0].color * diffuseColor.rgb *
      vec3(0.85, 1.0, 0.8) * smoothstep(0.0, 0.25, directionalLights[0].direction.y + 0.2);
  }
  #endif
`;
