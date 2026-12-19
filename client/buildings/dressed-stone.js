// Dressed stone for mapped masonry walls on High and Ultra.
//
// The packed masonry map carries the block tone, the joints and the crystal
// grain in one channel, and the base path multiplies all three by one large
// gain. Near the eye a texel covers many pixels, so the grain turns into
// blobs of static and the blocks swing from near-black to near-white.
//
// This pass reads the map twice. A blurred read gives the tone of the block;
// the difference from the sharp read is the joints and the grain. Each then
// takes its own gain: calm blocks, crisp joints, and a grain that hands over
// to two procedural octaves in wall metres once the texels are magnified.
//
// It is spliced into the map paint only for the street-surface programs of
// the rich tiers, so the base shader text and the lean tiers do not change.
// globalThis.PORTUGAL_DRESSED_STONE = 0 restores the base path.

export const DRESSED_STONE = Object.freeze({
  blurTexels: 6, // Width of the blurred read; wider than a joint, far narrower than a block.
  blockGain: 0.85, // Tone swing between neighbouring blocks.
  jointGain: 2.3, // Joints keep close to the base contrast.
  jointTone: 0.6, // Ceiling for the mortar line, so the blurred read cannot wash it out.
  grainGain: 0.95, // Map grain while a texel stays near one pixel.
  magnifiedGrain: 0.3, // Map grain once a texel covers several pixels.
  fineCells: 150, // Procedural grain, cells per metre.
  fineAmount: 0.11,
  coarseCells: 47,
  coarseAmount: 0.075,
  range: [0.5, 1.42],
});

export const dressedStoneEnabled = () => globalThis.PORTUGAL_DRESSED_STONE !== 0;

export const DRESSED_STONE_ANCHOR = 'float tone=clamp(1.0+(surface.r-.43)*gain*clean,range.x,range.y);';

const f = value => (Number.isInteger(value) ? `${value}.0` : String(value));
const S = DRESSED_STONE;

// Layers 2 (ashlar), 3 (limestone), 4 (brick) and 6 (schist) are the masonry
// maps. uBldFacadeFx is the look's wall detail: 0 keeps the base wall for the
// flat drawn styles, 1 leaves out most of the grain, 2 is the full surface.
export const dressedStoneGLSL = `${DRESSED_STONE_ANCHOR}
  if ((layer==2 || layer==3 || layer==4 || layer==6) && uBldFacadeFx > .5) {
    vec2 stonePeriod = bldMaterialMetres[layer];
    vec2 stoneP = vBldMetres/stonePeriod + fract(vec2(13.71,31.05)*seed);
    float stoneSize = float(textureSize(uBldMaterialMap,0).x);
    float stonePixel = max(length(uvDx/stonePeriod),length(uvDy/stonePeriod));
    float stoneBlur = max(1.19*stonePixel,${f(S.blurTexels)}/stoneSize);
    vec4 stoneCoarse = textureGrad(uBldMaterialMap,vec3(stoneP,float(layer)),vec2(stoneBlur,0.0),vec2(0.0,stoneBlur));
    float stoneJoint = layer==3 ? 0.0 : smoothstep(.875,.935,surface.a);
    // 1 once a texel covers two pixels or more.
    float stoneMagnified = 1.0-smoothstep(.5,2.0,stonePixel*stoneSize);
    float stoneDetail = uBldFacadeFx > 1.5 ? 1.0 : .45;
    float stoneGrain = mix(${f(S.grainGain)},${f(S.magnifiedGrain)},stoneMagnified)*stoneDetail;
    float stoneTone = (stoneCoarse.r-.43)*${f(S.blockGain)} +
      (surface.r-stoneCoarse.r)*mix(stoneGrain,${f(S.jointGain)},stoneJoint);
    float stoneMetres = max(length(uvDx),length(uvDy));
    float stoneNear = 1.0-smoothstep(.0015,.0045,stoneMetres);
    float stoneMid = 1.0-smoothstep(.005,.014,stoneMetres);
    if (stoneMid > .004) {
      float fine = bldSurfaceNoise(vBldMetres*vec2(${f(S.fineCells)},${f(S.fineCells * 0.93)})+seed*91.0)-.5;
      float coarse = bldSurfaceNoise(vBldMetres*vec2(${f(S.coarseCells)},${f(S.coarseCells * 0.91)})+seed*53.0)-.5;
      stoneTone += (fine*${f(S.fineAmount)}*stoneNear+coarse*${f(S.coarseAmount)}*stoneMid)*(1.0-stoneJoint)*stoneDetail;
    }
    tone = clamp(1.0+stoneTone*clean,${f(S.range[0])},${f(S.range[1])});
    tone = mix(tone,min(tone,${f(S.jointTone)}),stoneJoint);
  }`;

export function applyDressedStone(fragmentShader) {
  return fragmentShader.includes(DRESSED_STONE_ANCHOR)
    ? fragmentShader.replace(DRESSED_STONE_ANCHOR, dressedStoneGLSL)
    : fragmentShader;
}
