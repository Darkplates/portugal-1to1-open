import { villageGLSL } from './village-houses.js';
import { metroGLSL, METRO_BITS } from './metro-apartments.js';
import { islandGLSL, PICO } from './island-houses.js';
import { southernTownGLSL } from './southern-towns.js';
import { inlandTownGLSL } from './inland-towns.js';
import { regionalRowGLSL } from './regional-row-finishes.js';
import { createFacadeMaps, facadeMapsGLSL } from './facade-maps.js';
import { roofscapeGLSL } from './regional-roofscapes.js';
import { coastGLSL } from './coast-housing.js';
import { beltGLSL } from './suburban-belts.js';
import { craftGLSL } from './town-craft.js';
import { districtGLSL } from './district-finish.js';
import * as THREE from 'three';
import { ARCH, BF, MAT, STYLE } from '../../shared/enums.js';
import { civilTime } from '../engine/solar.js';
import { createGroundMaterials } from '../ground/materials.js';
import { patchIslandPaving } from '../ground/roads.js';
import { ANGRA_CANTARIA_FINISH, balconyType, FACADE_DEPTH_BIAS, NO_GROUND_ACCESS, PATTERN_COUNT, PLACEMENT,
  PROFILES, ROOF_SURFACE, stripeFinish, TOWN_BAY_FINISH, TOWN_SASH_FINISH, windowType } from './appearance.js';
import { AZULEJO_LAYER_SIZE, createCeramicAtlas } from './ceramic-atlas.js';
import { createBlockMaterial } from './block-material.js';
import { FOOD_VENUE_FINISH } from './food-venues.js';
import { markSyntheticMesh, visibleBuildingInfillStats } from './infill-metadata.js';
import { limeShadowGLSL, limeShadowLights } from './lime-shadow.js';
import { glossGlazingGLSL } from '../render/gloss.js';
import { curtainMirrorMarker, curtainMirrorNormal, curtainMirrorOpaque, curtainMirrorPane, curtainMirrorPars, curtainMirrorReflection,
  curtainMirrorSurface } from './curtain-mirror.js';
import { casingReliefGLSL, casingReliefLights, casingReliefNormal } from './casing-relief.js';
import { glazingCover, glazingDress, glazingFront, glazingFunctions, glazingNight, glazingMirror, glazingProbePars, glazingNormal, glazingOpaque, glazingReflection,
  glazingRoughness, glazingSurface, glazingUniforms, glazingVertex, glazingVertexPars, glazingWeight } from './glazing.js';
import { buildingHashGLSL, NIGHT_CURTAIN, nightWindowsGLSL } from './night-windows.js';
import { compactDayGLSL, MID_DISTANCE, MID_WALL, midFacadeGLSL, midRoofVertex } from './mid-facade.js';
import { regionalHomeGLSL } from './regional-homes.js';
import { belaVistaGLSL, BELA_VISTA_AUTHORED, BELA_VISTA_PROFILE } from './bela-vista.js';
import { SUBURBAN_BAY_STRIDE, SUBURBAN_PORTO, SUBURBAN_STYLE_STRIDE,
  suburbanStyleGLSL, suburbanSurfaceGLSL } from './suburban-surfaces.js';
import { SUBURBAN_AWNING_PANEL, SUBURBAN_SHOP_PANEL } from './suburban-commerce.js';
import { RESIDENT_EARLY, RESIDENT_LATE } from './resident-roofs.js';
import { patternFilterGLSL } from './pattern-filter.js';
import { PARTY_WALL_SHIFT, PARTY_WALL_STEPS, PORTO_BALCONY, PORTO_BLOCK_FINISH, PORTO_WALL } from './porto.js';
import { retailGlassGLSL } from './retail-glass.js';
import { roofFinishGLSL, roofFinishVertex, roofPatinaTexture, roofWeatherGLSL, roofWeatherVertex } from './roofscape.js';
import { FLAT_DECK_END, FLAT_DECK_FIRST, flatDeckGLSL, flatDeckVertexGLSL } from './flat-roofs.js';
import { schistSurfaceGLSL } from './schist-surface.js';
import { MAX_TOWN_FRONT, MIN_TWO_TOWN_BAYS } from './town-roofs.js';
import { townSashGLSL } from './town-windows.js';
import { modernDetailShader } from './modern-blocks.js';
import { roofTileTexture } from './roof-maps.js';
import { ceramicTileGLSL, compactCeramicVertex, detailPitchedRoof, PITCHED_CERAMIC,
  PITCHED_CERAMIC_TRIM } from './pitched-roof-detail.js';
import { slopeVertex, slopePaint } from './roof-flight.js';
import { VILLAGE_FIBRE_FINISH } from './village-roofs.js';
import { periodGLSL } from './period-fronts.js';
import { historicStreetGLSL, STREET_PERIOD_MASK } from './historic-streets.js';
import { northGLSL } from './north-fabric.js';
import { regionalGLSL } from './regional-finish.js';
import { facadeClimateGLSL, facadeSurfacesGLSL } from './facade-surfaces.js';
import { RELIEF_BACK, RELIEF_SHADED, RELIEF_SOLID, RICH_REVEAL_FRONT } from './facade-relief.js';
import { heroDetailEnabled } from './hero-detail.js';
import { applyDressedStone, dressedStoneEnabled } from './dressed-stone.js';
import { RELIEF_FASCIA, SHOP_DISPLAY_SHIFT, SHOP_DISPLAY_MASK } from './shopfronts.js';
import { houseGLSL, houseOpeningGLSL } from './house-details.js';
import { modernFacadeGLSL } from './modern-frontage.js';
import { utilityFacadeGLSL, utilityRoofGLSL, utilityVertexGLSL } from './utility-archetypes.js';

// Every vertex of a wall quad has the same metadata. Smooth interpolation may
// still round a flag below its integer value and toggle a storefront per pixel.
const facadeVaryings = `
varying vec2 vBldMetres;
flat varying vec4 vBldIdentity;
flat varying vec4 vBldGrid;
flat varying vec4 vBldSurface;
flat varying vec3 vBldColor;
flat varying vec4 vBldAppearance;
flat varying vec3 vBldLegacyPaint;
flat varying vec4 vBldClimate;
`;

const facadeVertex = `
attribute float aStyle;
attribute float aArch;
attribute vec3 aSeedGrade;
attribute float aFloorH;
attribute float aGroundFloorH;
attribute float aBayW;
attribute vec3 aColor;
attribute float aFlags;
attribute float aWallW;
attribute float aFinish;
attribute float aRoofline;
attribute vec4 aAppearance;
attribute vec3 aLegacyPaint;
${facadeVaryings}
${facadeClimateGLSL}
`;

const facadeTransfer = `
vBldMetres = uv;
vBldIdentity = vec4(aStyle, aArch, aSeedGrade.x / 65536.0, aFlags);
vBldGrid = vec4(aFloorH, aGroundFloorH, aBayW, aWallW);
vBldSurface = vec4(aFinish, (aRoofline - 16384.0) * 0.02, (aSeedGrade.yz - 32768.0) * 0.01);
vBldColor = aColor / 255.0;
vBldAppearance = aAppearance;
vBldLegacyPaint = aLegacyPaint / 255.0;
vBldClimate = bldWeatherProfile(int(aStyle + 0.5) % ${SUBURBAN_STYLE_STRIDE});
if (int(aArch + 0.5) == ${ARCH.MODERN_APARTMENT} || int(aArch + 0.5) == ${ARCH.CONTEMPORARY})
  vBldClimate *= vec4(.80,.65,.59,.63);
#if defined(BLD_CAPTURE_NORMAL)
  if (inputNormal.z < -.35) vBldClimate.w = -vBldClimate.w;
#elif defined(STANDARD)
  if (normal.z < -.35) vBldClimate.w = -vBldClimate.w;
#endif
`;

const facadeFunctions = `
${facadeVaryings}
${buildingHashGLSL}
${nightWindowsGLSL}
${patternFilterGLSL}
${midFacadeGLSL}
${suburbanSurfaceGLSL}
${regionalHomeGLSL}
${facadeSurfacesGLSL.functions}
${belaVistaGLSL}
${regionalGLSL.functions}
${townSashGLSL}
${schistSurfaceGLSL}
#ifdef BLD_CURTAIN
${retailGlassGLSL}
#else
${limeShadowGLSL}
#endif
uniform float uNight;
uniform float uBldHour;
uniform float uBldFacadeSeason;
uniform sampler2D uBldProfiles;
uniform sampler2D uBldAtlas;
uniform highp sampler2DArray uBldCeramicLayers;
uniform float uBldHasAtlas;
uniform vec4 uBldAtlasRects[${PATTERN_COUNT}];
uniform vec3 uBldAtlasDimensions[${PATTERN_COUNT}];

float bldBrick(vec2 uv, vec2 size, vec2 footprint) {
  vec2 p = uv / size;
  p.x += mod(floor(p.y), 2.0) * 0.5;
  vec2 px = footprint / size;
  vec2 joints = vec2(bldFineRepeat(p.x, 0.07, px.x, 0.22), bldFineRepeat(p.y, 0.07, px.y, 0.22));
  float stone = 0.72 + 0.39 * bldHash(floor(p));
  return mix(0.85, mix(0.67, stone, (1.0 - joints.x) * (1.0 - joints.y)), bldVisibility(max(px.x, px.y), 0.32));
}

float bldSchist(vec2 metres, vec2 footprint, float seed) {
  float course = metres.y / 0.13;
  float row = floor(course);
  float courseShift = bldHash(vec2(row, seed * 31.0));
  float width = mix(0.40, 0.68, courseShift);
  float stone = metres.x / width + courseShift;
  vec2 px = footprint / vec2(width, 0.13);
  float visible = bldVisibility(max(px.x, px.y), 0.32);
  if (visible <= 0.0) return 0.91;
  float solid = (1.0 - bldFineRepeat(stone, 0.04, px.x, 0.22)) * (1.0 - bldFineRepeat(course, 0.06, px.y, 0.22));
  float tone = mix(0.78, 1.18, bldHash(vec2(floor(stone), row)));
  return mix(0.91, mix(0.61, tone, solid), visible);
}

vec3 bldAzulejo(vec3 plaster, vec2 uv, int style, float seed, vec2 footprint) {
  vec2 cell = uv / 0.142;
  vec2 p = abs(fract(cell) - 0.5);
  vec2 px = footprint / 0.142;
  float diagonals = px.x + px.y;
  vec2 joints = vec2(bldFineRepeat(cell.x, 0.029, px.x, 0.20), bldFineRepeat(cell.y, 0.029, px.y, 0.20));
  float petals = bldFineLine(p.x - p.y, 0.074, diagonals) * bldLess(p.x + p.y, 0.53, diagonals);
  float diamond = bldFineLine(p.x + p.y - 0.38, 0.035, diagonals);
  float inner = bldBox(p, vec2(0.080), px);
  vec3 ink = mix(vec3(0.050, 0.16, 0.31), vec3(0.08, 0.28, 0.22),
    step(0.45, seed) * (style == ${STYLE.PORTO_HISTORIC} ? 1.0 : 0.45));
  vec3 glaze = mix(vec3(0.76, 0.77, 0.67), plaster, 0.25);
  vec3 tile = mix(glaze, ink, max(inner, max(petals * 0.72, diamond * 0.60)));
  tile *= 0.94 + 0.08 * bldHash(floor(cell));
  // The repeated tile contains thinner diagonals than its perimeter.
  float seePattern = bldVisibility(max(px.x, px.y), 0.20);
  // Area weights over one complete tile, including the darker grout.
  return mix(glaze * 0.809 + ink * 0.164, mix(glaze * 0.76, tile, (1.0 - joints.x) * (1.0 - joints.y)), seePattern);
}

vec3 bldCeramic(vec3 plaster, int motif, vec2 metres, vec2 uvDx, vec2 uvDy, vec2 footprint,
    float width, float roofline, float ground) {
  int placement = int(vBldAppearance.w + 0.5) & 7;
  if (placement == 0) return plaster;
  float coverage = 1.0;
  if (placement == ${PLACEMENT.frieze}) {
    metres.y -= max(ground, roofline - 0.62);
    coverage = bldLine(metres.y - 0.25, 0.23, footprint.y);
  } else if (placement == ${PLACEMENT.band}) {
    metres.y -= ground;
    coverage = bldLine(metres.y - 0.18, 0.17, footprint.y);
  } else if (placement == ${PLACEMENT.accent}) {
    metres -= vec2(width * 0.5, roofline - 0.85);
    coverage = bldBox(metres, vec2(min(0.95, width * 0.35), 0.40), footprint);
  }
  if (coverage <= 0.0) return plaster;
  if (motif < 0) {
    vec2 cell = metres / 0.16, px = footprint / 0.16;
    float jointX = bldFineRepeat(cell.x, 0.025, px.x, 0.20);
    float joint = mix(jointX, 1.0, bldFineRepeat(cell.y, 0.025, px.y, 0.20));
    return mix(plaster, mix(vec3(0.72, 0.72, 0.65), plaster, joint * 0.42), coverage);
  }
  vec3 dimensions = uBldAtlasDimensions[motif];
  vec2 period = vec2(dimensions.x);
  if (placement == ${PLACEMENT.frieze}) period.y = 0.5;
  vec2 cell = metres / period;
  vec2 sampleUv = dimensions.y > 0.5 ? fract(cell) : clamp(cell + 0.5, 0.0, 1.0);
  vec3 ceramic;
  if (dimensions.z > 0.5 && uBldAA > 0.5) {
    // One mip chain per motif. Unwrapped gradients keep repeat seams at the same LOD.
    #ifdef BLD_STREET_SURFACE
      int lastLevel = 6 + int(dimensions.z);
      float inset = 0.5 / float(1 << lastLevel);
    #else
      const int lastLevel = ${Math.log2(AZULEJO_LAYER_SIZE)};
      const float inset = 0.5 / float(${AZULEJO_LAYER_SIZE});
    #endif
    vec2 scale = vec2(1.0 - 2.0 * inset) / period;
    float visibility = dimensions.y > 0.5 ? bldVisibility(max(footprint.x / period.x, footprint.y / period.y), 0.28) : 1.0;
    if (visibility > 0.0) {
      ceramic = textureGrad(uBldCeramicLayers, vec3(inset + sampleUv * (1.0 - 2.0 * inset), float(motif)),
        uvDx * scale, uvDy * scale).rgb;
    } else ceramic = vec3(0.0);
    if (visibility < 1.0) {
      vec3 average = texelFetch(uBldCeramicLayers, ivec3(0, 0, motif), lastLevel).rgb;
      ceramic = mix(average, ceramic, visibility);
    }
  } else {
    vec4 rect = uBldAtlasRects[motif];
    // A replacement atlas can be GPU-only and lack isolated motif mips.
    // Stop reading its base level when even individual source texels alias.
    vec2 texels = footprint * (rect.zw - rect.xy) * vec2(textureSize(uBldAtlas, 0)) / period;
    float visibility = bldVisibility(max(texels.x, texels.y), 1.5);
    ceramic = vec3(0.48);
    if (visibility > 0.0) {
      ceramic = mix(ceramic, textureLod(uBldAtlas, mix(rect.xy, rect.zw, sampleUv), 0.0).rgb, visibility);
    }
  }
  return mix(plaster, ceramic, coverage);
}

struct BldSurface {
  vec3 color;
  vec3 emission;
  float glazing;
};

float bldPastilhaGloss = 0.0;

const float bldShopLateShare = 0.03125;
const float bldShopRetailStart = 19.0;
const float bldShopRetailEnd = 20.25;
const float bldShopHotelStart = 21.65;
const float bldShopHotelEnd = 23.45;
const float bldShopFoodStart = 23.0;
const float bldShopFoodEnd = 25.0;

float bldShopHour(bool food) {
  // Keep the evening schedule continuous across civil midnight.
  return food && uBldHour < 8.5 ? uBldHour + 24.0 : uBldHour;
}

float bldShopMorning(float hour) {
  return smoothstep(8.5, 9.0, hour);
}

float bldShopOpen(float variation, bool hotel, bool food) {
  bool late = hotel || fract(8.0 * variation) < bldShopLateShare;
  float start = food ? bldShopFoodStart : late ? bldShopHotelStart : bldShopRetailStart;
  float end = food ? bldShopFoodEnd : late ? bldShopHotelEnd : bldShopRetailEnd;
  float close = mix(start, end, fract(5.0 * variation));
  float hour = bldShopHour(food);
  return bldShopMorning(hour) * (1.0 - smoothstep(close - 0.12, close + 0.12, hour));
}

vec3 bldShopInterior(vec2 metres, vec2 span, vec2 footprint, float variation, bool food) {
  float ceiling = mix(0.25, 1.0, smoothstep(0.04, 0.94, metres.y / span.y));
  const float shelfPitch = 1.50;
  const float shelfHalfWidth = 0.67;
  const float shelfHalfHeight = 0.04;
  const float lowerShelf = 1.08;
  const float upperShelf = 1.60;
  const float shelfShade = 0.16;
  float shelfRun = bldPeriodicLine(metres.x / shelfPitch - 0.5, shelfHalfWidth / shelfPitch, footprint.x / shelfPitch);
  float shelves = shelfRun * max(bldLine(metres.y - lowerShelf, shelfHalfHeight, footprint.y),
    bldLine(metres.y - upperShelf, shelfHalfHeight, footprint.y));

  // Keep the counters below the shelves and centre the run with a small per-bay offset.
  const float counterPitch = 1.45;
  const float counterHalfWidth = 0.53;
  const float counterHalfHeight = 0.45;
  const float counterOffset = 0.28;
  const float counterShade = 0.22;
  float counterCount = max(1.0, floor(span.x / counterPitch));
  float firstCounter = 0.5 * (span.x - (counterCount - 1.0) * counterPitch) + counterOffset * (variation - 0.5);
  float counterIndex = clamp(floor((metres.x - firstCounter) / counterPitch + 0.5), 0.0, counterCount - 1.0);
  float counterX = firstCounter + counterIndex * counterPitch;
  float counter = bldBox(metres - vec2(counterX, counterHalfHeight), vec2(counterHalfWidth, counterHalfHeight), footprint);
  float interior = ceiling * (1.0 - max(counterShade * counter, shelfShade * shelves));
  float temperature = smoothstep(0.37, 0.72, fract(11.0 * variation));
  vec3 lamps = food ? mix(vec3(1.0, 0.43, 0.14), vec3(0.98, 0.51, 0.23), temperature) :
    mix(vec3(1.0, 0.52, 0.25), vec3(0.92, 0.84, 0.72), temperature);
  float power = food ? mix(0.15, 0.26, fract(13.0 * variation)) : mix(0.24, 0.41, fract(13.0 * variation));
  return lamps * (power * interior);
}

vec3 bldShopMean(bool hotel, bool food) {
  float hour = bldShopHour(food);
  float evening;
  if (food) evening = 1.0 - smoothstep(bldShopFoodStart, bldShopFoodEnd, hour);
  else {
    float late = 1.0 - smoothstep(bldShopHotelStart, bldShopHotelEnd, hour);
    float retail = 1.0 - smoothstep(bldShopRetailStart, bldShopRetailEnd, hour);
    evening = mix(retail, late, hotel ? 1.0 : bldShopLateShare);
  }
  float open = bldShopMorning(hour) * evening;
  // Mean open interior, including silhouettes and the legacy roller share.
  vec3 lamp = food ? vec3(0.99, 0.47, 0.185) * 0.11 : vec3(0.96, 0.68, 0.48) * 0.17;
  return lamp * mix(0.22 * 0.20, 1.0, open);
}

${houseGLSL}
${modernFacadeGLSL}
${facadeMapsGLSL}
${glazingFunctions}
${curtainMirrorPars}
${casingReliefGLSL}
BldSurface bldFacade() {
  int packedStyle = int(vBldIdentity.x + 0.5);
  int style = packedStyle % ${SUBURBAN_STYLE_STRIDE};
  int arch = int(vBldIdentity.y + 0.5);
  int surfaceCode = packedStyle / ${SUBURBAN_STYLE_STRIDE};
  float suburban = arch == ${ARCH.MODERN_APARTMENT} ? float(surfaceCode) : 0.0;
  int regionalHome = arch == ${ARCH.MODERN_APARTMENT} ? 0 : surfaceCode;
  float regionalMode = mod(suburban,4.0);
  int regionalFamily = bldRegionalApartment(style,regionalMode);
  int regionalApartment = suburban > 0.0 ? regionalFamily : 0;
  bool algarveApartment = regionalApartment == 3;
  int material = int(vBldSurface.x + 0.5);
  if (material >= 64) material &= 15;
  ${northGLSL.material}
  ${metroGLSL.material}
  ${beltGLSL.material}
  float seed = vBldIdentity.z;
  int flags = int(vBldIdentity.w);
  float u = vBldMetres.x, v = vBldMetres.y;
  vec2 uvDx = dFdx(vBldMetres), uvDy = dFdy(vBldMetres);
  vec2 footprint = abs(uvDx) + abs(uvDy);
  float wallWidth = max(0.01, vBldGrid.w);
  float groundH = max(0.3, vBldGrid.y);
  float roofline = vBldSurface.y;
  int profileWord = int(vBldAppearance.x + 0.5);
  if (profileWord == ${SUBURBAN_SHOP_PANEL} || profileWord == ${SUBURBAN_AWNING_PANEL}) {
    int service = int(vBldAppearance.y+.5);
    if (profileWord == ${SUBURBAN_AWNING_PANEL}) {
      float stripe = bldPeriodicLine(u*6.0,.245,footprint.x*6.0);
      vec3 canvas = mix(vec3(.095,.28,.18),vec3(.76,.71,.55),stripe);
      return BldSurface(canvas*bldNightAlbedo(uNight),vec3(0.0),0.0);
    }
    float open = bldShopOpen(seed,false,service==5);
    float drop = mix(.16+.27*step(.89,seed),.91,(1.0-open)*uNight);
    float shutter = bldLess(1.0-drop,v,footprint.y);
    float slats = bldFineRepeat(v*34.0,.13,footprint.y*34.0,.32);
    vec3 metal = vec3(.37,.40,.37)*(1.0-.33*slats);
    vec2 pane = vec2(u-.5,v-.46);
    float seal = bldBox(pane,vec2(.445,.377),footprint);
    float frames = max(bldLine(abs(pane.x)-.154,.013,footprint.x),bldLine(v-.70,.010,footprint.y));
    float shelves = bldPeriodicLine((v+.012)*4.5,.20,footprint.y*4.5);
    vec3 interior = mix(vec3(.115,.157,.17),vec3(.36,.265,.17),shelves*.66);
    interior = mix(interior,vec3(.49,.53,.52),frames);
    vec3 wall = mix(vec3(.123,.127,.123),interior,seal);
    wall = mix(wall,metal,shutter);
    float cross = 0.0;
    if (service == 7) {
      vec2 sign = vec2((u-.77)*vBldGrid.w,(v-.795)*2.46);
      vec2 signPx = footprint*vec2(vBldGrid.w,2.46);
      float board = bldBox(sign,vec2(.24),signPx);
      cross = max(bldBox(sign,vec2(.171,.052),signPx),bldBox(sign,vec2(.052,.171),signPx))*board;
      wall = mix(wall,mix(vec3(.026,.039,.037),vec3(.07,.69,.22),cross),board);
      seal *= 1.0-board;
    }
    return BldSurface(wall*bldNightAlbedo(uNight),
      (vec3(.38,.224,.117)*open*seal*(1.0-shutter)+vec3(.025,.54,.11)*cross)*uNight,
      .68*seal*(1.0-max(shutter,frames)));
  }
  if (profileWord == ${RELIEF_SHADED} || profileWord == ${RELIEF_FASCIA}) {
    vec3 surface = vBldColor;
    if (profileWord == ${RELIEF_FASCIA}) {
      ivec2 pixel = ivec2(clamp(floor(vec2(u,1.0-v)*vec2(6.,9.)),vec2(0.),vec2(5.,8.)));
      int row = pixel.y;
      uint mask = uint(vBldAppearance[1+row/3] + .5);
      uint shift = uint(14 - 5*(row%3) - min(pixel.x,4));
      float readable = 1.0-smoothstep(.58,1.05,max(footprint.x*6.,footprint.y*9.));
      surface = mix(surface,vec3(.69,.61,.48),float((mask>>shift)&1u)*readable*float(pixel.x<5));
    }
    #ifdef BLD_STREET_SURFACE
      if (profileWord == ${RELIEF_SHADED})
        surface *= 1.0-.032*uBldWeather*(1.0-smoothstep(.15,.55,footprint.y));
    #endif
    return BldSurface(surface * bldNightAlbedo(uNight),vec3(0.0),0.0);
  }
  if ((profileWord & ${BELA_VISTA_PROFILE}) != 0) {
    float grade = v - mix(vBldSurface.z,vBldSurface.w,clamp(u/wallWidth,0.,1.));
    vec4 estate = bldBelaVista(vBldLegacyPaint,vec2(u,v),footprint,wallWidth,
      vec3(vBldGrid.x,groundH,roofline),grade,seed,(profileWord & ${BELA_VISTA_AUTHORED}) != 0,true);
    return BldSurface(estate.rgb*bldNightAlbedo(uNight),estate.a*uNight*vec3(.49,.29,.135),0.0);
  }
  int profile = profileWord & ${SHOP_DISPLAY_MASK & ~(BELA_VISTA_PROFILE | STREET_PERIOD_MASK)};
  int finish = int(vBldAppearance.y + 0.5);
  bool suburbanBlock = arch == ${ARCH.MODERN_APARTMENT} && (regionalFamily > 0 || (${suburbanStyleGLSL})) &&
    (finish & ${RESIDENT_EARLY | RESIDENT_LATE}) != 0 && (flags & ${BF.HISTORIC | BF.LANDMARK}) == 0;
  bool hotel = arch == ${ARCH.HOTEL};
  bool food = !hotel && (finish & ${FOOD_VENUE_FINISH}) != 0;
  int wall = int(vBldAppearance.w + 0.5);
  bool porto = (wall & ${PORTO_WALL.house}) != 0;
  bool portoFront = (wall & ${PORTO_WALL.frontage}) != 0;
  ${historicStreetGLSL.seed}
  bool portoBlock = (finish & ${PORTO_BLOCK_FINISH}) != 0;
  float partyCover = porto ? float(wall >> ${PARTY_WALL_SHIFT}) * roofline / ${PARTY_WALL_STEPS}.0 : 0.0;
  ${regionalRowGLSL.flags}
  ${roofscapeGLSL.flags}
  vec4 windowStyle = texelFetch(uBldProfiles, ivec2(0, profile), 0);
  vec4 options = texelFetch(uBldProfiles, ivec2(13, profile), 0);
  vec4 street = texelFetch(uBldProfiles, ivec2(14, profile), 0);
  int styleBits = int(options.x);
  bool basaltTrim = (styleBits & 2) != 0 && (material == ${MAT.PLASTER} || material == ${MAT.AZULEJO});
  bool islandTown = (styleBits & 8) != 0 && basaltTrim;
  bool paintedBarra = (styleBits & 4) != 0 && material == ${MAT.PLASTER};
  bool alentejoTown = (styleBits & 16) != 0;
  bool minhoTown = (styleBits & 32) != 0;
  bool dryStoneSchist = (styleBits & 64) != 0;
  bool sash = (finish & ${TOWN_SASH_FINISH}) != 0;
  bool angra = (finish & ${ANGRA_CANTARIA_FINISH}) != 0 && basaltTrim;
  bool graniteTrim = sash && (style == ${STYLE.MINHO_GRANITE} || style == ${STYLE.TRAS_OS_MONTES} ||
    style == ${STYLE.BEIRA_GRANITE} || style == ${STYLE.BEIRA_SCHIST});
  vec3 trim = texelFetch(uBldProfiles, ivec2(1 + (finish & 3), profile), 0).rgb;
  if (basaltTrim) trim *= style == ${STYLE.AZORES} ? 0.71 : 0.82;
  vec3 frame = texelFetch(uBldProfiles, ivec2(5 + ((finish >> 2) & 3), profile), 0).rgb;
  vec3 shutterColor = texelFetch(uBldProfiles, ivec2(9 + ((finish >> 4) & 3), profile), 0).rgb;
  float hasBalcony = vBldSurface.x >= 64.0 && !northWall ? 0.0 : float((finish >> 6) & 1);
  float hasShutters = float((finish >> 7) & 1);
  float edge = min(u, wallWidth - u);
  float buildingEdge = edge;
  float buildingWidth = wallWidth;
  float buildingU = u;
  vec2 grade = vBldSurface.zw;
  float pavement = mix(grade.x, grade.y, clamp(u / wallWidth, 0.0, 1.0));
  float abovePavement = v - pavement;
  #ifdef BLD_GLAZING
    bldGlazeSite = vec4(vBldMetres.x, abovePavement, roofline - pavement, seed);
  #endif
  float pavementPx = footprint.y + footprint.x * abs(grade.y - grade.x) / wallWidth;
  vec3 paint = vBldColor * (0.96 + 0.08 * seed);
  BldSurface result = BldSurface(paint, vec3(0.0), 0.0);
  ${islandGLSL.gable}
  ${northGLSL.panels}
  ${utilityFacadeGLSL}

  #ifdef BLD_CURTAIN
  {
    // Own scope: the facade path below declares px and visibility too.
    vec2 period = vec2(1.52, max(vBldGrid.x, 1.0));
    vec2 grid = vec2(u, max(0.0, v)) / period;
    vec2 px = footprint / period;
    vec2 unit = floor(grid);
    if (arch == ${ARCH.RETAIL_BOX}) {
      float glazing = 0.0;
      vec3 emission = vec3(0.0);
      vec3 cladding = bldRetailGlass(vBldMetres, footprint, paint, wallWidth,
        period.y, groundH, roofline, seed, uBldHour, uNight, glazing, emission);
      return BldSurface(cladding * bldNightAlbedo(uNight), emission, glazing);
    }
    float vertical = bldFineRepeat(grid.x - 0.5, 0.02, px.x);
    float horizontal = bldFineRepeat(grid.y - 0.5, 0.021, px.y);
    float spandrel = bldFineRepeat(grid.y - 0.5, 0.095, px.y);
    float visibility = bldVisibility(max(px.x, px.y));
    float randomness = bldRoomHash(unit, seed, wallWidth, true);
    float variation = mix(0.5, randomness, visibility);
    vec3 glass = mix(vec3(0.046, 0.09, 0.13), max(paint, vec3(0.08, 0.15, 0.20)), 0.45 + variation * 0.42);
    float metal = mix(vertical, 1.0, mix(horizontal, spandrel, 0.78));
    result.color = mix(glass, vec3(0.13, 0.15, 0.16), metal);
    result.glazing = (1.0 - vertical) * (1.0 - spandrel);
${curtainMirrorPane}    if (uNight > 0.0 && arch != ${ARCH.ROOF_ONLY}) {
      result.emission = vec3(1.0, 0.63, 0.33) * step(bldRoomThreshold(uBldHour, true), randomness)
        * result.glazing * 1.2;
      if (visibility < 1.0) {
        vec3 points = bldRoomPoints(grid, vec2(wallWidth, roofline) / period, px, seed, wallWidth, uBldHour, true);
        result.color *= bldNightAlbedo(uNight * (1.0 - visibility));
        result.emission = mix(points * 0.80, result.emission, visibility);
      }
      result.emission *= uNight;
    }
    return result;
  }
  #endif

  #ifdef BLD_STANDIN
  {
    // Plain bays of glass in the wall paint. Everything below is dead code
    // in this program, which is what lets it link quickly.
    float standStorey = max(vBldGrid.x, 0.3);
    float standCount = max(1.0, floor(wallWidth / max(vBldGrid.z, 1.0) + 0.5));
    float standWidth = wallWidth / standCount;
    float standGround = 1.0 - step(groundH, v);
    vec2 standBay = vec2(standWidth, max(mix(standStorey, groundH, standGround), 0.3));
    vec2 standPx = footprint / standBay;
    float standRow = floor(max(v - groundH, 0.0) / standStorey) + 1.0 - standGround;
    float standStory = standGround > 0.5 ? v / groundH : fract((v - groundH) / standStorey);
    vec2 standCenter = vec2(fract(u / standWidth) - 0.5, standStory - 0.55);
    vec2 standHalf = 0.5 * clamp(windowStyle.xy, vec2(0.2), vec2(0.86));
    float standWall = step(1.15, wallWidth) * bldLess(v, roofline - 0.25, footprint.y) *
      bldLess(0.0, abovePavement, pavementPx) * bldVisibility(max(standPx.x, standPx.y), 0.40);
    float standOpen = bldBox(standCenter, standHalf, standPx) * standWall;
    float standCasing = bldBox(standCenter, standHalf + 0.07 / standBay, standPx) * standWall;
    float standHash = bldHash(vec2(floor(u / standWidth), standRow) + seed * 31.0);
    vec3 standGlass = mix(vec3(0.10, 0.125, 0.143), vec3(0.17, 0.21, 0.24), standHash);
    result.color = mix(mix(paint, trim, standCasing), standGlass, standOpen) * bldNightAlbedo(uNight);
    result.glazing = 0.45 * standOpen;
    result.emission = vec3(1.0, 0.63, 0.33) * standOpen * step(bldRoomThreshold(uBldHour, false), standHash) * uNight;
    return result;
  }
  #endif

  // Subdivide long elevations with filtered colour breaks and a local
  // window rhythm. Keep the grade on the original measured frontage.
  float storeyH = vBldGrid.x;
  if ((finish & ${TOWN_BAY_FINISH}) != 0 && wallWidth >= ${MIN_TWO_TOWN_BAYS}.0) {
    float plots = max(ceil(wallWidth / ${MAX_TOWN_FRONT}.0), floor(wallWidth / 7.0 + 0.5));
    wallWidth /= plots;
    float plot = min(plots - 1.0, floor(u / wallWidth));
    u -= plot * wallWidth;
    edge = min(u, wallWidth - u);
    float visible = bldVisibility(footprint.x / wallWidth, 0.55);
    float colour = fract(plot * 0.618034 + seed);
    paint *= mix(vec3(1.0), mix(vec3(0.82, 0.77, 0.71), vec3(1.08, 1.04, 1.02), colour), visible);
    paint *= 1.0 - 0.19 * visible * bldLess(edge, 0.11, footprint.x);
    seed = fract(seed + plot * 0.381966);
    storeyH *= mix(0.90, 1.07, colour);
    grade = mix(grade.xx, grade.yy, vec2(plot, plot + 1.0) / plots);
  }

  int motifWord = metro ? metroWord & ~${METRO_BITS} : metroWord;
  ${inlandTownGLSL.kind}
  ${islandGLSL.kind}
  ${facadeSurfacesGLSL.settings}
  int motif = (motifWord & 15360)==15360 ? -1 : (motifWord & 1023) - 1;
  bool wantsAtlas = !regionalRow && uBldHasAtlas > 0.5 && (wall & 7) != 0;
  float wallMapWeight = 0.0;
  float wallField = 1.0;
  bool limeField = false;
  // The composed island paint is lime over the substrate. Pico's exposed
  // basalt uses its own coursing, and needs neither lime nor mainland ashlar.
  int substrate = madeiraHome ? ${MAT.PLASTER} : material;
  int wallMaterial = madeiraHome ? ${MAT.PLASTER} :
    regionalRow && !porto ? (rowStone ? ${MAT.GRANITE} : ${MAT.PLASTER}) : material;
  #ifdef BLD_MATERIAL_MAPS
    float surfaceDistance = 1.0/max(.00001,gl_FragCoord.w);
    float modernDepth = 0.0;
    int wallMap = bldMaterialLayer(wallMaterial,style,arch);
    bool modernField = wallMap == 1 || wallMap == 5;
    bool ceramicField = rowCeramic || wantsAtlas || material == ${MAT.AZULEJO} ||
      (porto && (wall & 7) != 0) || (!regionalRow && (finish & 256) != 0);
    // Baixa paint covers the concrete or plaster substrate. Keep the
    // profile's limestone mouldings and a restrained grade-based patina.
    bool maintainedPaint = (style == ${STYLE.LISBOA_BAIXA_CHIADO} &&
      (wallMaterial == ${MAT.PLASTER} || wallMaterial == ${MAT.CONCRETE})) ||
      (style == ${STYLE.LISBOA_AVENIDAS} && wallMaterial == ${MAT.PLASTER});
    if (wallMap >= 0 && !maintainedPaint && !ceramicField && islandHome != ${PICO} && (flags & ${BF.LANDMARK}) == 0) {
      float exposed = metro && material == ${MAT.PLASTER} ? smoothstep(groundH-.12,groundH+.08,v) : 1.0;
      limeField = wallMap == 0;
      // The deep-night albedo is already dimmed. Keep geometric joints,
      // banding and lit windows while fading out the near diffuse detail.
      float atlasLight = 1.0-smoothstep(.72,.96,uNight);
      wallMapWeight = atlasLight*bldMapWeight(footprint,surfaceDistance,modernField,limeField)*exposed;
      #ifdef BLD_STREET_SURFACE
        if (limeField || modernField) wallMapWeight=0.0;
      #else
        if (modernField) modernDepth = bldModernDepth(surfaceDistance,footprint)*exposed;
      #endif
    }
  #endif
  bool masonry = substrate == ${MAT.GRANITE} || substrate == ${MAT.SCHIST} || substrate == ${MAT.LIMESTONE} ||
    substrate == ${MAT.BASALT} || substrate == ${MAT.STONE} || substrate == ${MAT.BRICK};
  if (wallMapWeight < .999 && substrate == ${MAT.SCHIST} && inland != 2) {
    float stoneFace = dryStoneSchist
      ? bldVillageStone(vBldMetres, footprint, vec2(0.43, 0.108), seed * 31.0, false)
      : bldSchist(vBldMetres, footprint, seed);
    paint *= mix(stoneFace,1.0,wallMapWeight);
  } else if (wallMapWeight < .999 && masonry) {
    vec2 stoneSize = substrate == ${MAT.BRICK} ? vec2(0.27, 0.095) :
      inland == 2 ? vec2(0.48, 0.16) : vec2(0.82, 0.36);
    float stoneFace = bldBrick(vBldMetres, stoneSize, footprint);
    #ifndef BLD_MATERIAL_MAPS
      if (surfaceWeather > .001 && substrate != ${MAT.BRICK})
        stoneFace = mix(stoneFace, bldDressedStone(vBldMetres,stoneSize,footprint,seed), surfaceWeather);
    #endif
    paint *= mix(stoneFace,1.0,wallMapWeight);
  } else if (material == ${MAT.METAL}) {
    paint *= 1.09 - 0.29 * bldFineRepeat(u / 0.29 - 0.5, 0.185, footprint.x / 0.29, 0.32);
  } else if (material == ${MAT.WOOD}) {
    float board = bldFineRepeat(u / 0.12 - 0.5, 0.028, footprint.x / 0.12, 0.20);
    if (options.z > 0.5) {
      paint = mix(vec3(0.84, 0.79, 0.67), paint, bldPeriodicLine(u / 0.70 - 0.75, 0.25, footprint.x / 0.70));
    }
    paint *= 1.0 - 0.16 * board;
  }
  bool motifAvailable = motif >= 0 && motif < ${PATTERN_COUNT} && uBldAtlasDimensions[motif].x > 0.0;
  if (wantsAtlas && (motif < 0 || motifAvailable)) {
    paint = bldCeramic(paint, motif, vBldMetres, uvDx, uvDy, footprint, wallWidth, roofline, vBldGrid.y);
  } else if (porto && (wall & 7) != 0) {
    paint = bldAzulejo(paint, vBldMetres, style, seed, footprint);
  } else if (material == ${MAT.AZULEJO} || wantsAtlas || (uBldHasAtlas < 0.5 && (finish & 256) != 0)) {
    paint = bldAzulejo(vBldLegacyPaint * (0.96 + 0.08 * seed), vBldMetres, style, seed, footprint);
  }
  if (suburban > 0.0 && regionalApartment == 0 && !rowCeramic && !wantsAtlas && material == ${MAT.PLASTER}) {
    float bays = max(1.0,floor(wallWidth/max(1.0,vBldGrid.z)+.5));
    vec2 grid = bldRoomGrid(u*bays/wallWidth,v,max(.3,storeyH),groundH);
    float older = float((finish & ${RESIDENT_EARLY}) != 0);
    paint = bldSuburbanSurface(vBldLegacyPaint,suburban + float(style == ${STYLE.PORTO_MODERN})*${SUBURBAN_PORTO}.0,
      older,seed,vBldMetres,footprint,grid,vec3(storeyH,groundH,roofline),abovePavement,wallWidth);
  } else {
    ${metroGLSL.paint}
  }
  if (porto) {
    #ifndef BLD_STREET_SURFACE
    float streaks = sin(6.7 * u + seed * 31.0) * sin(11.9 * u + 0.6 * v);
    float wash = 0.97 + 0.045 * sin(u * 1.12 + seed * 37.0) * sin(v * 0.79 - u * 0.45);
    paint *= wash - 0.065 * max(0.0, streaks) * bldVisibility(footprint.x * 2.1);
    paint *= 0.92 + 0.08 * smoothstep(0.01, 0.67, roofline - v);
    #endif
    float stoneBand = bldLess(v, groundH - 0.12, footprint.y) * (portoFront ? 0.94 : 0.38);
    vec2 plinthStone = vec2(.67,.35);
    float stoneFace = bldBrick(vBldMetres,plinthStone,footprint);
    #ifndef BLD_MATERIAL_MAPS
      if (surfaceWeather > .001)
        stoneFace = mix(stoneFace,bldDressedStone(vBldMetres,plinthStone,footprint,seed),surfaceWeather);
    #endif
    paint = mix(paint, trim * stoneFace, stoneBand);
  }
  paint *= mix(0.80, 1.0, smoothstep(-0.15, 0.42, abovePavement));
  if (street.x > 0.0) {
    float height = (angra ? 0.17 : street.x) * (0.9 + 0.20 * seed);
    paint = mix(paint, trim * (paintedBarra ? 1.0 : 0.86), bldLess(abovePavement, height, pavementPx));
    paint = mix(paint, trim, bldLine(abovePavement - height, 0.023, pavementPx));
  } else if (arch == ${ARCH.POMBALINE_BLOCK} || arch == ${ARCH.ART_DECO_APARTMENT}) {
    paint = mix(paint, trim * 0.91, bldLess(v, vBldGrid.y - 0.18, footprint.y) * 0.57);
  }
  if (alentejoTown) {
    float corner = bldLess(edge, min(0.22 + 0.12 * seed, wallWidth * 0.135), footprint.x)
      * bldLess(v, roofline - 0.12, footprint.y);
    paint = mix(paint, trim, corner);
    float limeWash = sin(1.59 * u + seed * 31.0) * sin(v * 2.71 - u * .43);
    paint *= 0.985 + 0.035 * limeWash * bldVisibility(max(footprint.x, footprint.y));
  }
  if (!dryStoneSchist && material != ${MAT.METAL} && arch != ${ARCH.ROOF_ONLY} && arch != ${ARCH.GREENHOUSE}) {
    if (!paintedBarra) {
      float course = basaltTrim ? 0.31 : 0.395;
      float stagger = bldPeriodicLine(v / (2.0 * course) - 0.75, 0.25, footprint.y / (2.0 * course));
      float quoinWidth = angra ? min(0.25, wallWidth * 0.055) : porto ? min(0.30, wallWidth * 0.085) :
        islandTown ? min(0.39, wallWidth * 0.09) : 0.34;
      float quoinLong = angra ? min(0.37, wallWidth * 0.09) : porto ? min(0.44, wallWidth * 0.13) :
        islandTown ? min(0.63, wallWidth * 0.16) : basaltTrim ? 0.49 : 0.58;
      float stoneEdge = angra ? buildingEdge : edge;
      float quoins = mix(bldLess(stoneEdge, quoinWidth, footprint.x), bldLess(stoneEdge, quoinLong, footprint.x), stagger)
        * step(basaltTrim ? 1.7 : 2.5, wallWidth);
      float joints = bldFineRepeat(v / course - 0.5, 0.019, footprint.y / course, 0.20);
      paint = mix(paint, trim * (0.97 - 0.20 * joints), quoins * (basaltTrim ? 1.0 : 0.81));
      wallField *= 1.0-.65*quoins;
    }
    float cornice = bldLine(v - roofline + 0.21, islandTown || minhoTown ? 0.18 : 0.13, footprint.y)
      + 0.55 * bldLine(v - vBldGrid.y, 0.065, footprint.y);
    if (angra) cornice = 0.0;
    paint = mix(paint, trim, clamp(cornice, 0.0, 1.0));
    #ifdef BLD_GLAZING
      if (!angra) bldReliefCourses(v, roofline, vBldGrid.y, islandTown || minhoTown ? 0.18 : 0.13, footprint.y, bldFxLime(style));
    #endif
  }
  if (street.w > 0.0) {
    float cap = bldLine(v - roofline + 0.12, 0.075, footprint.y);
    float stringcourse = bldLine(v - roofline + street.w * 0.77, 0.055, footprint.y);
    paint = mix(paint, trim, max(cap, stringcourse));
    if (street.w > 0.8) {
      float panel = bldPeriodicLine(u / 0.82 - 0.5, 0.41, footprint.x / 0.82);
      paint = mix(paint, trim, 0.23 * panel * bldLine(v - roofline + 0.39, 0.14, footprint.y));
    }
  }
  if (portoBlock && portoFront) {
    float pier = bldLess(edge, min(0.26, wallWidth * 0.095), footprint.x)
      * bldLess(v, roofline - 0.12, footprint.y);
    float cap = bldLine(v - roofline + 0.18, 0.145, footprint.y);
    float shadow = bldLine(v - roofline + 0.37, 0.055, footprint.y);
    paint *= 1.0 - 0.22 * shadow;
    paint = mix(paint, trim * bldBrick(vBldMetres, vec2(0.90, 0.39), footprint), max(pier, cap));
  }
  ${periodGLSL.paint}
  if (vBldSurface.x >= 208.0) paint = bldHousePaint(paint, edge, abovePavement, roofline, groundH, seed, style, footprint);
  else if (vBldSurface.x >= 64.0) paint = bldModernPaint(paint, footprint, wallWidth, seed, style);
  ${regionalGLSL.paint}
  ${northGLSL.paint}
  ${beltGLSL.paint}
  ${inlandTownGLSL.paint}
  ${craftGLSL.paint}
  ${districtGLSL.paint}
  ${coastGLSL.paint}
  bool farm = family >= 7 && family <= 11;
  if (farm) {
    bool stoneFarm = family==8 || family==9;
    vec3 lime = vec3(.967,.938,.833)*(.93+.07*seed);
    vec3 barra = seed<.52 ? vec3(.044,.183,.388) : vec3(.806,.409,.061);
    if (family==11) barra=vec3(.31,.281,.244);
    if (stoneFarm) {
      vec3 block = family==9 ? vec3(.237,.164,.118) : vec3(.474,.423,.361);
      float fallbackStone = family==9 ?
        bldVillageStone(vBldMetres,footprint,vec2(.48,.107),seed*31.0,false) :
        bldBrick(vBldMetres,vec2(.75,.35),footprint);
      bool mappedStone = family==9 ? wallMaterial == ${MAT.SCHIST} :
        wallMaterial == ${MAT.GRANITE} || wallMaterial == ${MAT.STONE};
      paint=block*(.81+.31*seed)*mix(fallbackStone,1.0,mappedStone ? wallMapWeight : 0.0);
      barra=family==9 ? vec3(.41,.309,.204) : vec3(.236,.213,.174);
    } else paint=lime;
    float pier=bldLess(edge,.153,footprint.x);
    if (family==11) {
      // Alternating long and short dressed stones at the corners of a quinta.
      float ashlar=abovePavement/.385;
      float width=.295+.217*mod(floor(ashlar),2.0);
      float joint=bldPeriodicLine(ashlar,.039,pavementPx/.385);
      pier=bldLess(edge,width,footprint.x)*(1.0-.52*joint);
      float stringCourse=bldLine(v-groundH,.071,footprint.y)*step(groundH+1.6,roofline);
      paint=mix(paint,barra,stringCourse);
    }
    float baseBand=bldLess(abovePavement,family==11?.809:.479,pavementPx);
    float farmDressing = max(pier,baseBand);
    paint=mix(paint,barra,farmDressing);
    if (stoneFarm) wallField *= 1.0-farmDressing;
    float crest=roofline-v;
    if (family==10) {
      float medallion=bldPeriodicLine(u/.58,.21,footprint.x/.58)*bldLine(crest-.362,.117,footprint.y);
      float frieze=bldLess(crest,.58,footprint.y);
      paint=mix(paint,mix(barra,lime,medallion),frieze);
    }
    paint=mix(paint,barra,bldLine(crest-.116,.085,footprint.y));
    paint*=1.0-.45*bldLine(crest-.225,.046,footprint.y);
    trim=barra;
    shutterColor=family==11 ? vec3(.018,.115,.068) : stoneFarm ? vec3(.125,.057,.024) : barra;
  }
  ${islandGLSL.paint}
  ${villageGLSL.paint}
  ${southernTownGLSL.paint}
  ${roofscapeGLSL.north}
  ${roofscapeGLSL.belt}
  ${regionalRowGLSL.paint}
  #ifndef BLD_STREET_SURFACE
    ${metroGLSL.weather}
  #endif
  ${historicStreetGLSL.paint}
  if (regionalHome > 0 && islandHome == 0) {
    bool stoneHouse = regionalHome == 1 || regionalHome == 3;
    vec3 coat = mix(paint,vBldLegacyPaint,stoneHouse ? .32 : .72);
    paint = bldHomeEnvelope(coat,regionalHome,vBldMetres,footprint,abovePavement,roofline,wallWidth,groundH,seed,false);
  }
  if (regionalApartment > 0 && !rowCeramic && !wantsAtlas && material == ${MAT.PLASTER}) {
    vec3 regionalCoat = bldRegionalWall(vBldLegacyPaint,regionalApartment,
      float((finish & ${RESIDENT_EARLY}) != 0),seed,vBldMetres,footprint,
      vec3(storeyH,groundH,roofline),abovePavement,wallWidth);
    float cornice=bldLine(v-roofline+.21,.16,footprint.y);
    float field=min(wallField,1.0-cornice);
    if (algarveApartment) field=1.0-cornice*.35;
    else if (belt || northWall || street.x > 0.0) field*=bldLess(groundH-.12,v,footprint.y);
    paint = mix(paint,mix(regionalCoat,paint,algarveApartment ? .04 : .12),field);
    if (regionalApartment == 1 && regionalMode == 2.0 && vBldClimate.w < 0.0 && uBldWeather > .001) {
      // North-only cold-season mineral residue near the pavement.
      float winter=1.0-smoothstep(.095,.23,min(uBldFacadeSeason,1.0-uBldFacadeSeason));
      if (winter>.001 && abovePavement<1.10) {
        float residue=bldSuburbanDamp(abovePavement,1.0,seed,u);
        paint=mix(paint,vec3(.62,.65,.66),winter*residue*.21);
      }
    }
  }
  if (suburbanBlock && material != ${MAT.GLASS}) {
    if (suburban > 0.0 && regionalApartment == 0 && !belt && !northWall && street.x <= 0.0 && v < groundH && material == ${MAT.PLASTER}) {
      float stone = bldBrick(vBldMetres,vec2(.73,.38),footprint);
      vec3 base = mix(vec3(.245,.251,.252),vec3(.317,.313,.294),seed)*stone;
      paint = mix(paint,base,bldLess(v,groundH-.12,footprint.y));
    }
    float close = 1.0-smoothstep(29.0,66.0,1.0/max(.00001,gl_FragCoord.w));
    if (close > 0.0) {
      float north = float(vBldClimate.w < 0.0);
      float old = (finish & ${RESIDENT_EARLY}) != 0 ? 1.0 : .46;
      #ifndef BLD_STREET_SURFACE
      if (abovePavement < 1.0)
        paint *= 1.0-close*(.30+.13*old)*(regionalFamily==2 || regionalFamily==3 ? .58 : 1.0)*
          bldSuburbanDamp(abovePavement,north,seed,u);
      #endif
      float ceramic = bldSuburbanCeramic(suburban,v,groundH,storeyH,footprint);
      float resolved = bldVisibility(max(footprint.x,footprint.y)/.112,.41);
      if (suburban > 0.0 && regionalApartment == 0 && ceramic > .001 && resolved > .001 && !rowCeramic && !wantsAtlas) {
        vec2 mortar = bldPastilhaGrid(vBldMetres,footprint);
        float enamel = (1.0-max(mortar.x,mortar.y))*ceramic;
        bldPastilhaGloss = enamel*resolved*close;
      }
    }
  }
  #ifndef BLD_CURTAIN
    float midDepth = 1.0/max(.00001,gl_FragCoord.w);
    float midWeight = bldMidWeight(midDepth);
    if (midDepth > ${MID_DISTANCE.start}.0 && (flags & ${BF.LANDMARK}) == 0) {
      float kind = rowCeramic || wantsAtlas || material == ${MAT.AZULEJO} ? ${MID_WALL.tile}.0 :
        masonry ? ${MID_WALL.stone}.0 : arch == ${ARCH.MODERN_APARTMENT} ? ${MID_WALL.apartment}.0 :
        ${MID_WALL.plaster}.0;
      if (masonry || kind != ${MID_WALL.plaster}.0 || material == ${MAT.PLASTER})
        paint = mix(paint,bldMidWall(paint,kind,vBldMetres,vec2(footprint.x,pavementPx),
          abovePavement,roofline,wallWidth,seed),midWeight*.68);
    }
  #endif
  #ifdef BLD_STREET_SURFACE
    if ((flags & ${BF.LANDMARK}) == 0) {
      bool coated = !masonry && !rowCeramic && !wantsAtlas &&
        (wallMaterial==${MAT.PLASTER} || wallMaterial==${MAT.CONCRETE});
      float weather = surfaceWeather * (.58+.85*climate.y) * wallField;
      // uBldFacadeFx: 0 keeps the legacy wall, 1 swaps in the new render and
      // 2 also replaces the legacy damp and eave bands with the new weathering.
      float facadeFx = uBldFacadeFx;
      paint *= bldStreetWall(vBldMetres,footprint,abovePavement,roofline,seed,
        facadeFx > 1.5 ? 0.0 : weather*(coated ? 1.0 : .30),facadeFx > .5 ? 0.0 : float(coated)*wallField);
      if (facadeFx > .5 && coated && wallField > .01) {
        vec3 relief;
        vec3 rendered = bldFxWall(paint,vBldMetres,footprint,seed,abovePavement,roofline,groundH,storeyH,
          vBldGrid.z,wallWidth,fxClimate,surfaceWeather*wallField,bldFxLime(style),facadeFx,relief);
        paint = mix(paint,rendered,wallField);
        #ifdef BLD_MATERIAL_MAPS
          bldWallResponse = relief*wallField;
        #endif
      }
      if ((metro || beltWall) && !steppedBlock && coated) {
        float pigment=max(paint.r,max(paint.g,paint.b))-min(paint.r,min(paint.g,paint.b));
        float neutral=1.0-smoothstep(.045,.15,pigment);
        paint=mix(paint,vec3(.69,.683,.653),.15*neutral*bldLess(groundH,v,footprint.y));
        float slabHeight=fract((v-groundH)/storeyH)*storeyH;
        float ledge=bldLine(slabHeight-.17,.048,footprint.y)*bldLess(groundH,v,footprint.y);
        paint=mix(paint,mix(paint,vec3(.79,.775,.737),.26),ledge);
      }
    }
  #elif !defined(BLD_MATERIAL_MAPS)
    ${facadeSurfacesGLSL.wall}
  #endif
  if (insetFloor && v >= roofline-storeyH) {
    float cap = bldLine(v-roofline+storeyH-.853,.069,footprint.y);
    return BldSurface(mix(trim,vec3(.132,.162,.178),cap),vec3(0.0),0.0);
  }
  #ifdef BLD_MATERIAL_MAPS
    float fieldWeight = wallMapWeight*wallField;
    #ifndef BLD_STREET_SURFACE
    if (maintainedPaint && !ceramicField && surfaceDistance<36.0 && surfaceWeather>.001) {
      // Broad, shallow trowel passes also remain visible on a shaded wall.
      vec2 trowel = vBldMetres*vec2(11.0,12.6);
      float repair = sin(trowel.x*.37-trowel.y*.23+seed*21.0);
      float wash = sin(trowel.x+1.6+seed*17.0+1.45*repair)
        * sin(trowel.y*.85+.70*repair+seed*13.0);
      float patina = surfaceWeather*wallField*(1.0-smoothstep(21.0,36.0,surfaceDistance));
      paint *= 1.0+patina*(.074*wash+.012*repair);
      bldWallResponse.xy = patina*.018*vec2(wash,repair);
    }
    if (surfaceWeather > .001 && (abovePavement<1.3 || roofline-v<1.1)) {
      float patina = surfaceWeather*wallField*(ceramicField ? .25 : 1.0);
      paint *= bldAtlasPatina(vBldMetres,seed,abovePavement,roofline,patina,climate);
    }
    if (modernDepth > .008) {
      float panel = bldModernPanelling(vBldMetres,footprint,seed,groundH,storeyH,buildingWidth,roofline,
        hasBalcony > .5 || metro || belt,uBldWeather);
      paint *= mix(1.0,panel,modernDepth*wallField*(style == ${STYLE.LISBOA_AVENIDAS} ? .72 : 1.0));
    }
    #endif
    if (fieldWeight > .008) {
      bldMapCoverage = fieldWeight;
      bldMapInput = vec3(float(wallMap),seed,surfaceDistance);
      bldMapGradients = vec4(uvDx,uvDy);
    }
  #endif
  result.color = paint;
  if (regionalApartment == 2) trim=bldRegionalCasing(regionalApartment,seed);
  if ((profileWord & ${RELIEF_SOLID}) != 0)
    return BldSurface(mix(paint,trim,.44) * bldNightAlbedo(uNight),vec3(0.0),0.0);
  // The gable field continues above the roofline without a painted extra
  // storey. The periodic sash and sill grid ends at the measured eave.
  if (regionalRow && v > roofline) return BldSurface(paint*bldNightAlbedo(uNight),vec3(0.0),0.0);
  if (arch == ${ARCH.ROOF_ONLY} || arch == ${ARCH.RUIN} || arch == ${ARCH.FORTIFICATION} ||
      wallWidth < 1.15 || (porto && !portoFront)) return result;
  float abovePartyWall = partyCover > 0.0 ? bldLess(partyCover, v, footprint.y) : 1.0;
  if (abovePartyWall <= 0.0) return result;

  float count = max(1.0, floor(wallWidth / max(vBldGrid.z, 1.0) + 0.5));
  if (porto) {
    count = wallWidth < 4.1 ? 1.0 : wallWidth < 6.35 ? 2.0 : wallWidth < 8.9 ? 3.0 :
      max(3.0, floor(wallWidth / 2.48 + 0.5));
  }
  float width = wallWidth / count;
  float bay = u / width;
  float isGround = 1.0 - step(groundH, v);
  vec2 baySize = vec2(width, max(mix(storeyH, groundH, isGround), 0.3));
  vec2 px = footprint / baySize;
  float visibility = bldVisibility(max(px.x, px.y), 0.40);
  bool access = (flags & ${NO_GROUND_ACCESS}) == 0;
  bool arcadeFront = (portoFront || alentejoTown) && (wall & ${PORTO_WALL.arcade}) != 0;
  bool commercial = access && ((flags & ${BF.HAS_SHOPS}) != 0 || arcadeFront || arch == ${ARCH.RETAIL_BOX} || arch == ${ARCH.MARKET_HALL});
  float clearance = bldLess(-abovePavement, 0.0, pavementPx) * abovePartyWall;
  BldSurface mean = result;
  if (visibility < 1.0) {
    float groundCoverage = bldLess(v, groundH, footprint.y);
    float meanOpening = clamp(windowStyle.x * windowStyle.y, 0.0, 1.0);
    float meanGlass = (commercial ? mix(meanOpening, 0.46, groundCoverage * (0.40 + 0.53 * options.w)) : meanOpening) * clearance;
    if (portoBlock) meanGlass *= bldLess(v, roofline - 0.08, footprint.y);
    float rowGlass = meanGlass;
    if (v >= groundH && px.x > px.y + 0.15 && uNight < 1.0) {
      // When the bays merge along a grazing wall, keep the storey rhythm.
      // Remove the perspective shear parallel to the bays before filtering
      // height, so a change of bay within a quad cannot erase a whole row.
      float along = length(vec2(uvDx.x, uvDy.x));
      float across = abs(uvDx.x * uvDy.y - uvDy.x * uvDx.y) / max(along, 0.00001);
      float rowV = (v - groundH) / baySize.y - 0.55;
      float row = bldPeriodicLine(rowV, windowStyle.y * 0.5, across / baySize.y);
      float rows = smoothstep(0.15, 0.45, px.x - px.y) * (1.0 - uNight) * (1.0 - groundCoverage);
      rowGlass *= mix(1.0, row / max(windowStyle.y, 0.01), rows);
    }
    mean.color = mix(paint, vec3(0.10, 0.125, 0.143), rowGlass);
    mean.glazing = rowGlass * 0.8;
    if (uNight > 0.0) {
      float floorH = max(storeyH, 0.3);
      vec2 grid = bldRoomGrid(bay, v, floorH, groundH);
      vec2 extent = bldRoomGrid(count, roofline, floorH, groundH);
      vec3 points = bldRoomPoints(grid, extent, px, seed, wallWidth, uBldHour, false);
      vec3 apertureLight = vec3(meanGlass * 0.67);
      if (commercial && groundCoverage > 0.0) {
        // The tint in bldShopMean already includes the lamp spectrum.
        apertureLight = mix(apertureLight, bldShopMean(hotel, food) * meanGlass / vec3(0.36, 0.26, 0.17), groundCoverage);
      }
      mean.color *= bldNightAlbedo(uNight);
      mean.emission = points * apertureLight * uNight;
    }
    if (visibility <= 0.0) {
      #ifdef BLD_MATERIAL_MAPS
        bldMapCoverage *= 1.0-rowGlass;
      #endif
      return mean;
    }
  }
  float column = floor(bay);
  float upper = (v - groundH) / max(storeyH, 0.3);
  float row = mix(floor(upper) + 1.0, 0.0, isGround);
  float story = mix(fract(upper), v / groundH, isGround);
  float randomness = bldRoomHash(vec2(column, row), seed, wallWidth, false);
  bool irregular = (styleBits & 1) != 0;
  float offset = irregular ? (bldHash(vec2(column, seed * 39.0)) - 0.5) * 0.15 : 0.0;
  if (alentejoTown) offset = arcadeFront && isGround > 0.5 ? 0.0 :
    1.48 * offset + (randomness - 0.5) * 0.15;
  vec2 center = vec2(fract(bay) - 0.5 + offset, story - 0.55);
  vec2 halfSize = windowStyle.xy * 0.5;
  bool church = arch == ${ARCH.CHURCH} || arch == ${ARCH.CHAPEL};
  bool utility = arch == ${ARCH.INDUSTRIAL_SHED} || arch == ${ARCH.AGRICULTURAL} || arch == ${ARCH.GARAGE_SHED};
  float entranceColumn = min(count - 1.0, floor(count * (0.34 + seed * 0.32)));
  bool entranceBay = column == entranceColumn;
  if (angra && buildingWidth < 24.0 && buildingWidth > wallWidth) {
    entranceBay = entranceBay && floor(buildingU / wallWidth) == floor(buildingWidth / wallWidth * 0.5);
  }
  float threshold = mix(grade.x, grade.y, clamp((column + 0.5 - offset) / count, 0.0, 1.0)) + 0.035;
  float headroom = min(groundH, roofline) - threshold - 0.12;
  bool arcade = access && arcadeFront && isGround > 0.5 && headroom > 2.07;
  bool shop = commercial && isGround > 0.5 && headroom > 1.45 &&
    (arcade || entranceBay || randomness < 0.40 + 0.53 * options.w);
  // Reuse the opening pass for main-road glazing, preserving the lobby.
  if (vBldSurface.x >= 64.0 && ((int(vBldSurface.x + .5) >> 4) - 4) % 3 == 1)
    shop = access && isGround > 0.5 && headroom > 1.45 && !entranceBay;
  ${beltGLSL.shop}
  ${roofscapeGLSL.shop}
  bool entry = access && !shop && isGround > 0.5 && headroom > 1.45 && entranceBay && !utility;
  bool townBalcony = alentejoTown && hasBalcony > 0.5 && row == 1.0 &&
    (entranceBay || (arcadeFront && randomness > 0.62));
  if (alentejoTown && !arcade) {
    center.y = story - (0.44 + 0.19 * randomness);
    halfSize *= vec2(0.72 + 0.58 * randomness, 0.82 + 0.40 * seed);
    if (townBalcony) {
      halfSize.y = 0.35;
      center.y = story - 0.44;
    }
  }
  if (minhoTown && row > 0.5) {
    halfSize *= vec2(0.86 + 0.28 * randomness, 0.94 + 0.16 * seed);
  }
  if (porto && row > 0.5) {
    // The street storey has the tallest French doors. A few top storeys
    // use short sashes and the gable above the main cornice stays solid.
    float highSash = step(roofline - vBldGrid.x * 1.18, groundH + (row - 1.0) * vBldGrid.x);
    float shortSash = highSash * step(0.45, seed) * step(1.5, row);
    float sill = mix(${PORTO_BALCONY.sill}, 0.23, shortSash);
    halfSize.y = 0.5 * (mix(0.84 + 0.06 * seed, 0.77, shortSash) - sill);
    center.y = story - sill - halfSize.y;
    halfSize.x *= 0.88 + 0.23 * seed + 0.12 * randomness;
  }
  if (church) {
    halfSize *= vec2(0.58, 1.02);
    center.y -= 0.045;
  }
  if (utility) {
    halfSize *= vec2(1.10, 0.33);
    center.y -= 0.21;
  }
  if (dryStoneSchist) halfSize = min(halfSize, vec2(0.31, 0.41) / baySize);
  if (shop || entry) {
    float height = min(headroom, arcade ? 3.38 : shop ? 2.40 + options.w * 0.70 : street.z + 0.22 * seed);
    center.y = (v - threshold - height * 0.5) / groundH;
    halfSize = vec2(shop ? 0.34 + 0.06 * options.w : min(0.24, (0.43 + 0.14 * seed) / width), height * 0.5 / groundH);
    if (arcade) halfSize.x = min(0.41, 1.21 / width);
  }
  if (angra && isGround > 0.5) {
    halfSize.x = min(halfSize.x, (shop ? 0.55 : entry ? 0.41 : 0.30) / width);
    if (!shop && !entry) halfSize.y = min(halfSize.y, 0.48 / groundH);
  }
  if (sash && alentejoTown && !shop && !entry && !townBalcony) halfSize *= vec2(0.88, 0.94);
  float enclosure = hasBalcony * step(3.5, windowStyle.z) * step(0.5, row) * step(0.36, randomness) *
    (arch == ${ARCH.MODERN_APARTMENT} || arch == ${ARCH.TERRACED_HOUSE} ? 1.0 : 0.0);
  halfSize.x += 0.17 * enclosure;
  ${houseOpeningGLSL}
  ${periodGLSL.frenchDoor}
  ${regionalGLSL.windows}
  ${northGLSL.windows}
  ${beltGLSL.windows}
  ${coastGLSL.windows}
  ${metroGLSL.windows}
  ${inlandTownGLSL.windows}
  ${historicStreetGLSL.size}
  if (regionalHome == 4 && !entry && !shop) halfSize *= vec2(.69,.72);
  bool resident = (finish & ${RESIDENT_EARLY | RESIDENT_LATE}) != 0 && row>.5 && !entry &&
    !shop && uBldOccupants>.001 && visibility>.32;
  bool residentEarly = (finish & ${RESIDENT_EARLY}) != 0;
  bool enclosedByResident = resident && enclosure<.5 &&
    (metro || beltWall ? loggia : hasBalcony>.5) && randomness < (residentEarly ? .52 : .34);
  if (enclosedByResident) {
    halfSize = max(halfSize,vec2(.407,.33));
    enclosure=1.0;
    frame=mix(vec3(.73,.73,.68),vec3(.91,.90,.82),randomness*1.6);
  }
  float aperture = bldBox(center, halfSize, px);
  vec2 surround = porto ? vec2(arcade ? 0.21 : 0.135, arcade ? 0.23 : 0.14) / baySize :
    alentejoTown ? (arcade ? vec2(0.22, 0.24) : vec2(0.14, 0.17) * (0.77 + 0.50 * seed)) / baySize :
    angra ? vec2(0.075, 0.095) / baySize :
    dryStoneSchist ? vec2(0.068, 0.092) / baySize :
    islandTown || minhoTown || graniteTrim ? vec2(0.16, 0.17) / baySize : vec2(0.048, 0.040);
  ${periodGLSL.casing}
  ${regionalGLSL.casing}
  ${beltGLSL.casing}
  ${districtGLSL.casing}
  ${coastGLSL.casing}
  if (farm) surround=(family==11 ? (entry ? vec2(.26,.31) : vec2(.173,.186)) :
    vec2(.123,.148))/baySize;
  if(islandHome>0 && !shop) surround=(entry ? vec2(.192,.209) : vec2(.143,.158))/baySize;
  ${inlandTownGLSL.casing}
  ${regionalRowGLSL.casing}
  ${historicStreetGLSL.casing}
  if ((regionalHome == 1 || regionalHome == 3 || regionalHome == 6 || (regionalHome == 7 && style == ${STYLE.MADEIRA})) && !shop)
    surround=max(surround,vec2(.17,.18)/baySize);
  if (!shop && !arcade && (regionalApartment == 1 || regionalApartment == 2 || algarveApartment)) {
    float casingWidth = algarveApartment ? .12 : mix(.14,.20,seed);
    surround=vec2(casingWidth)/baySize;
  }
  float casing = bldBox(center, halfSize + surround, px);
  aperture *= clearance;
  casing *= clearance;
  float ringJoints = 0.0;
  if (arcade || (porto && (shop || entry) && seed > 0.47)) {
    float rise = min(halfSize.y * 0.86, halfSize.x * width * 0.80 / groundH);
    float crown = center.y - halfSize.y + rise;
    vec2 arc = vec2(center.x / halfSize.x, max(0.0, crown) / rise);
    float arcPx = px.x / halfSize.x + px.y / rise;
    aperture *= bldLess(length(arc), 1.0, arcPx);
    casing *= bldLess(length(vec2(center.x / (halfSize.x + surround.x),
      max(0.0, crown) / (rise + surround.y))), 1.0, arcPx);
    // Granite voussoir joints above the spring line, free of angular
    // derivatives so the filtered coverage stays stable at low mip levels.
    float angle = atan(max(0.0001, arc.y), arc.x);
    ringJoints = step(0.0, crown) * bldFineRepeat(angle * 2.23, 0.035, arcPx * 2.23);
  } else if (church) {
    float arc = length(vec2(center.x / max(halfSize.x, 0.01), max(0.0, center.y - 0.09) / 0.20));
    float arcPx = px.x / max(halfSize.x, 0.01) + px.y / 0.20;
    aperture *= bldLess(arc, 1.0, arcPx);
    casing *= bldLess(arc, 1.28, arcPx);
  } else if (windowStyle.w == 1.0 && !shop && !entry) {
    float arc = (center.x / halfSize.x) * (center.x / halfSize.x) * 0.069;
    aperture *= bldLess(center.y + arc, halfSize.y + 0.025, px.x * 0.6 + px.y);
    casing *= bldLess(center.y + arc, halfSize.y + 0.067, px.x * 0.6 + px.y);
  }
  if ((porto || alentejoTown || minhoTown) && row > 0.5) {
    float belowCornice = bldLess(v, roofline - 0.08, footprint.y);
    aperture *= belowCornice;
    casing *= belowCornice;
  }
  if (windowStyle.w == 3.0 && row > 0.5) {
    float fins = bldLine(abs(center.x) - (halfSize.x + 0.077), 0.023, px.x);
    paint = mix(paint, trim, fins * 0.72);
  }
  float fascia = shop && !arcade && !(estate && retailEdge) ? bldBox(vec2(center.x, center.y - halfSize.y - 0.059), vec2(0.42, 0.033), px) : 0.0;
  #ifdef BLD_GLAZING
    // The glazing tier paints its own sign board once the opening is final.
    bool signBoard = shop && !arcade && !(estate && retailEdge);
    fascia = 0.0;
  #else
    paint = mix(paint, frame * 0.72, fascia);
  #endif
  vec3 glazing = entry ? frame * (0.54 + 0.19 * randomness) :
    mix(vec3(0.015, 0.027, 0.033), vec3(0.12, 0.17, 0.19), 0.43 * randomness + 0.24 * clamp(center.y + 0.5, 0.0, 1.0));
  if (entry && dryStoneSchist) {
    float boards = bldFineRepeat(center.x * width / 0.14, 0.055, footprint.x / 0.14, 0.35);
    glazing = frame * (0.88 - 0.24 * boards);
  }
  if (shop && aperture > 0.0 && uNight < .99) {
    vec2 pane = center/halfSize;
    int display = ((profileWord & ${RELIEF_BACK}) != 0 ? profileWord >> ${SHOP_DISPLAY_SHIFT} : 0) & 7;
    // The central door looks deeper than the lit shop window displays.
    float lit = step(.29,abs(pane.x))*clamp(2.0-4.1*abs(pane.y+.40),0.0,1.0);
    float slot = abs(fract(4.0*pane.x+.5)-.5);
    float height = display==1 ? .33 : display==3 || food ? .12 : display==2 ? .18 : .23;
    float silhouetteWidth = display==3 ? .39 : display==1 ? .19 : .28;
    float product = step(slot,silhouetteWidth)*step(abs(pane.y+.33),height);
    float stock = product*clamp(1.15-4.0*max(px.x,px.y),0.0,1.0);
    float sky = clamp((footprint.x-footprint.y)*3.2,0.0,.38);
    vec3 room = vec3(.135,.119,.10);
    if (style == ${STYLE.LISBOA_BAIXA_CHIADO}) {
      float exposure = smoothstep(.8*footprint.y,1.8*footprint.y,footprint.x)*step(.29,abs(pane.x));
      room += exposure*vec3(.078,.062,.047);
      lit = max(lit,.73*exposure);
    }
    vec3 rack = vec3(.18,.13,.09)+stock*(display==4 ? vec3(.22,.31,.23) : display==2 ? vec3(.34,.20,.09) : vec3(.27,.19,.15));
    glazing = mix(glazing,room+lit*rack+sky*vec3(.12,.22,.33),1.0-uNight);
  }
  if (arcade) {
    float recess = bldLess(center.y, halfSize.y * 0.24, px.y);
    glazing *= mix(mix(0.25,0.60,shop ? 1.0-uNight : 0.0), 0.95, recess);
  }
  vec2 openingSpan = 2.0 * halfSize;
  float muntin = 0.0;
  if (aperture > 0.0) {
    float verticalMuntin = windowStyle.w == 2.0 ? 0.42 : 1.0;
    float horizontalMuntin = windowStyle.w == 4.0 ? 0.25 : 0.78;
    float stile = shop ? abs(center.x) - halfSize.x*.29 : center.x;
    float crossbar = shop ? halfSize.y*.68 : halfSize.y*.28;
    muntin = bldOpeningLine(stile, 0.022, px.x, openingSpan.x) * verticalMuntin;
    muntin = mix(muntin, 1.0, horizontalMuntin * bldOpeningLine(center.y - crossbar, 0.017, px.y, openingSpan.y));
    muntin = mix(muntin, 1.0, enclosure * bldOpeningLine(abs(center.x) - halfSize.x * 0.58, 0.013, px.x, halfSize.x));
  }
  if (sash && !shop && !entry && !utility && !church) {
    if (aperture > 0.0) muntin = bldTownSash(center, openingSpan, px, baySize, !alentejoTown && randomness > 0.42);
    frame = mix(vec3(0.61, 0.58, 0.51), vec3(0.79, 0.77, 0.71), seed);
  }
  float shutterHalf = islandTown ? min(halfSize.x * 0.46, 0.23 / width) : 0.043;
  float shutterOffset = islandTown ? surround.x + shutterHalf : 0.049;
  float shutter = hasShutters * step(islandTown ? 0.16 : 0.35, randomness) * (1.0 - isGround) * (1.0 - enclosure) *
    bldLine(abs(center.x) - (halfSize.x + shutterOffset), shutterHalf, px.x) * bldLine(center.y, halfSize.y, px.y);
  ${islandGLSL.shutters}
  float roller = shop || (!entry && isGround < 0.5 && options.y > 0.5) ? hasShutters * step(0.81, randomness) : 0.0;
  float shopLight = 0.0;
  if (shop && uNight > 0.0) {
    float open = bldShopOpen(randomness, hotel, food);
    float closedType = fract(17.0 * randomness);
    if (closedType >= 0.22 && closedType < 0.59) roller = max(roller, uNight * (1.0 - open));
    shopLight = mix(closedType < 0.22 ? 0.20 : 0.0, 1.0, open);
  }
  vec3 slattedColor = algarveApartment && !shop ? mix(vec3(.82,.83,.80),vec3(.98,.96,.89),seed) : shutterColor;
  ${historicStreetGLSL.shutters}
  if (regionalHome == 1 || regionalHome == 3) {
    slattedColor = seed < .66 ? vec3(.067,.20,.108) : vec3(.20,.107,.067);
    if (!entry && !shop && enclosure < .5 && randomness < .72)
      shutter=max(shutter,bldBox(vec2(abs(center.x)-halfSize.x-.077,center.y),vec2(.044,halfSize.y),px));
  }
  if (regionalHome == 7 && style == ${STYLE.MADEIRA} && islandHome == 0 && !shop && !entry && enclosure<.5) {
    slattedColor=mix(vec3(.016,.11,.050),vec3(.029,.24,.093),seed);
    float panel=min(.13/width,max(0.0,.48-halfSize.x-surround.x)*.5);
    if (randomness>.19 && panel>.017)
      shutter=max(shutter,bldBox(vec2(abs(center.x)-halfSize.x-surround.x-panel,center.y),vec2(panel,halfSize.y),px));
  }
  if (shutter > 0.0 || roller > 0.0) {
    // The panel ends at the sides of the opening. Use the larger wall
    // footprint so foreshortened panels lose fine stripes before they dash.
    slattedColor *= 1.0 - 0.17 * bldFineRepeat(v / 0.074 - 0.215, 0.215, max(footprint.x, footprint.y) / 0.074, 0.32);
  }
  // The narrow bars mask albedo and night emission. Collapse their contrast
  // sooner than the wider roller slats.
  float grille = shop ? (1.0 - roller) * step(0.72, randomness) *
    bldFineRepeat(u / 0.17, 0.077, footprint.x / 0.17, 0.21) : 0.0;
  if (alentejoTown && !shop && !entry && !townBalcony) {
    float grilleBars = bldFineRepeat(center.x * width / 0.135, 0.079, footprint.x / 0.135, 0.20);
    float crossBar = bldFineLine(abs(center.y) - halfSize.y * 0.42, 0.008, px.y);
    grille = max(grilleBars, crossBar) * step(isGround > 0.5 ? 0.18 : 0.54, randomness);
  }
  vec2 reveal = min(halfSize * 0.28, street.y / baySize);
  ${inlandTownGLSL.reveal}
  // Keep the existing opening grid and its filtered inset on unsplit walls.
  // Rich L0 front faces use a deeper optical return even on storeys whose
  // physical cuts did not fit. Physical panes carry only the backing flag.
  if ((profileWord & ${RICH_REVEAL_FRONT | RELIEF_BACK}) == ${RICH_REVEAL_FRONT} && aperture > 0.0 &&
      enclosure < 0.5 && !infilled && min(halfSize.x*baySize.x, halfSize.y*baySize.y) >= 0.20) {
    reveal = max(reveal, min(halfSize*0.36, vec2(0.145,0.17)/baySize));
  }
  float inset = bldBox(center + reveal * vec2(-0.18, 0.26), halfSize - reveal, px) * clearance;
  float sill = bldBox(vec2(center.x, center.y + halfSize.y + 0.017), vec2(halfSize.x + 0.058, 0.015), px) * clearance;
  if (porto) {
    inset *= aperture;
    sill *= bldLess(v, roofline - 0.08, footprint.y);
  }
  float depth = bldVisibility(max(footprint.x, footprint.y) / max(street.y * 4.0, 0.01));
  if (entry && aperture > 0.0) muntin = 0.28 * bldOpeningLine(center.x, 0.012, px.x, openingSpan.x);
  if (entry && dryStoneSchist) muntin = 0.0;
  vec3 surroundStone = graniteTrim ? vec3(0.28, 0.265, 0.237) * (0.89 + 0.22 * seed) : trim;
  ${periodGLSL.openings}
  ${regionalGLSL.openings}
  ${northGLSL.openings}
  ${beltGLSL.openings}
  ${inlandTownGLSL.openings}
  ${craftGLSL.openings}
  ${districtGLSL.openings}
  ${coastGLSL.openings}
  if (farm) {
    surroundStone=trim;
    frame=shutterColor;
    if (entry) glazing=shutterColor*(.86-.43*bldPeriodicLine(u/.123,.061,footprint.x/.123));
  }
  ${islandGLSL.openings}
  ${southernTownGLSL.openings}
  ${metroGLSL.openings}
  if (suburbanBlock && entry && aperture > 0.0) {
    float lower = bldLess(center.y,-halfSize.y*.67,px.y);
    vec3 glass = mix(vec3(.070,.123,.155),vec3(.225,.318,.349),clamp(.52+center.y,0.0,1.0));
    glazing = mix(glass,vec3(.278,.288,.280),lower);
    frame = vec3(.51,.55,.55);
    muntin = max(bldOpeningLine(center.x,.021,px.x,openingSpan.x),
      bldOpeningLine(center.y-halfSize.y*.62,.018,px.y,openingSpan.y));
  }
  if (enclosedByResident) {
    float panels = bldFineRepeat((center.x+halfSize.x)/.272,.08,px.x/.272);
    float rail = bldLine(center.y+.23,.046,px.y);
    muntin=max(muntin,max(panels,rail));
    glazing=mix(vec3(.059,.127,.151),vec3(.151,.238,.256),clamp(story,0.0,1.0));
    roller=0.0;
  }
  ${regionalRowGLSL.openings}
  ${historicStreetGLSL.openings}
  if (regionalHome > 0 && !shop && islandHome == 0) {
    surroundStone=bldHomePigment(regionalHome,seed);
    if (regionalHome == 1 || regionalHome == 3) surroundStone *= 1.22;
    if (regionalHome == 2) frame=vec3(.68,.71,.70);
  }
  if ((regionalApartment == 1 || regionalApartment == 2 || algarveApartment || regionalApartment >= 5) && !shop && !arcade)
    surroundStone = bldRegionalCasing(regionalApartment,seed);
  if ((regionalApartment == 2 || regionalApartment == 1 && style == ${STYLE.ALENTEJO_WHITE}) && !shop && !arcade)
    frame = mix(vec3(.74,.73,.68),vec3(.86,.85,.77),seed);
  if (algarveApartment && !shop) slattedColor=max(slattedColor,vec3(.79,.80,.77));
  #ifdef BLD_STREET_SURFACE
    if ((metro || beltWall) && !steppedBlock && row>.5 && !entry && !shop && aperture>.0) {
      frame=mix(frame,vec3(.76,.77,.745),.27);
      float inner=bldBox(center,max(vec2(.001),halfSize-vec2(.047,.046)/baySize),px);
      muntin=max(muntin,(1.0-inner)*.78);
    }
  #endif
  ${glazingDress({ ARCH, STYLE, RELIEF_BACK, RICH_REVEAL_FRONT })}
  #ifdef BLD_HERO_OPENINGS
    // Hero walls build their surrounds, sills, shutters, sashes and leaves
    // (hero-openings.js), so none of them is painted.
    if ((profileWord & ${RICH_REVEAL_FRONT}) != 0 && !church && !utility) {
      casing = 0.0;
      sill = 0.0;
      shutter = 0.0;
      grille = 0.0;
      if ((profileWord & ${RELIEF_BACK}) != 0) {
        inset = aperture;
        if (!shop) muntin = 0.0;
      }
    }
  #endif
  result.color = mix(mix(paint, surroundStone * (0.95 - 0.23 * ringJoints), casing), slattedColor, shutter);
  vec3 sillStone = alentejoTown && !rowMarbleCasing ? mix(vec3(0.31, 0.30, 0.27), vec3(0.63, 0.60, 0.53), step(0.63, seed)) : trim * 1.10;
  if (regionalApartment == 1 || regionalApartment == 2) sillStone = surroundStone*1.06;
  result.color = mix(result.color, sillStone, sill * depth * (shop || entry ? 0.0 : 1.0));
  vec3 opening = mix(mix(glazing, frame, muntin), frame * 0.32, grille);
  // An opaque roller sits in front of the glazing and its sash.
  opening = mix(opening, slattedColor * (algarveApartment && !shop ? .97 : .74), roller);
  ${glazingCover}
  result.color = mix(result.color, opening, aperture);
  vec3 jambTrim = regionalApartment == 1 || regionalApartment == 2 ? surroundStone : trim;
  vec3 jamb = jambTrim * (0.35 + 0.18 * bldLess(center.x, 0.0, px.x));
  float paintedReveal = max(0.0, aperture - inset) * depth;
  if ((profileWord & ${RELIEF_BACK}) == 0) {
    // The streamed wall keeps the same apertures and night mask. Carry a
    // little more indirect shade at the head and the less lit side.
    float head = bldLine(center.y-halfSize.y*.83,.051,px.y);
    jamb *= 1.0 - surfaceWeather * (.36 * head + .21 * step(0.0,center.x));
  }
  result.color = mix(result.color, jamb, paintedReveal);

  float balcony = hasBalcony * step(0.5, windowStyle.z) * (1.0 - step(3.5, windowStyle.z)) *
    step(0.5, row) * step(islandTown ? 0.14 : 0.30, randomness);
  if (alentejoTown) balcony = townBalcony ? clearance : 0.0;
  if (porto) {
    bool projected = row == 1.0 && (wall & ${PORTO_WALL.balcony}) != 0 &&
      ((wall & ${PORTO_WALL.running}) != 0 || entranceBay);
    if (projected || row < 0.5 || v > roofline) balcony = 0.0;
    else if (row == 1.0) balcony = portoBlock ? 1.0 : hasBalcony * step(0.38, randomness);
    else balcony *= step(0.61, randomness);
  }
  float balconyWidth = min(0.41, halfSize.x + 0.09);
  float railY = center.y + halfSize.y + 0.01;
  bool woodenSacada = minhoTown && windowStyle.z == 2.0;
  float railHeight = islandTown || alentejoTown || minhoTown ? min(0.38, 0.87 / baySize.y) : 0.17;
  float rail=0.0, slab=0.0;
  if (balcony > 0.0 && !historicFrench) {
    float bars = bldFineRepeat(bay * 14.0 - 0.5, woodenSacada ? 0.22 : islandTown ? 0.105 : 0.078, px.x * 14.0, 0.21);
    rail = mix(bars, 1.0, bldLine(railY - railHeight, islandTown ? 0.016 : 0.010, px.y));
    if (islandTown || alentejoTown) {
      float scroll = bldFineRepeat(bay * 7.0 - 0.5, 0.16, px.x * 7.0);
      rail = max(rail, scroll * bldFineLine(railY - railHeight * 0.76, 0.029, px.y));
    }
    rail *= bldBox(vec2(center.x, railY - railHeight * 0.5),
      vec2(balconyWidth, railHeight * 0.5 + (islandTown ? 0.013 : 0.010)), px) * balcony;
    slab = bldBox(vec2(center.x, railY + 0.026), vec2(balconyWidth + 0.028, 0.019), px) * balcony;
  }
  ${periodGLSL.rails}
  ${regionalGLSL.rails}
  ${northGLSL.rails}
  ${beltGLSL.rails}
  ${districtGLSL.rails}
  ${coastGLSL.rails}
  ${metroGLSL.rails}
  ${historicStreetGLSL.rails}
  if ((profileWord & ${RICH_REVEAL_FRONT | RELIEF_BACK}) == ${RICH_REVEAL_FRONT | RELIEF_BACK} && !shop) {
    rail=0.0;
    slab=0.0;
  }
  #ifdef BLD_HERO_OPENINGS
    if ((profileWord & ${RICH_REVEAL_FRONT}) != 0) {
      rail = 0.0;
      slab = 0.0;
      balcony = 0.0;
    }
  #endif
  if (regionalApartment == 3 && row > .5 && !shop && !entry && (balcony > 0.0 || loggia)) {
    float shade = bldBox(vec2(center.x,story-.90),vec2(.45,.095),px);
    result.color *= 1.0-.12*shade*(1.0-aperture);
  }
  #ifndef BLD_STREET_SURFACE
  if (suburbanBlock && row > .5 && !shop && !entry) {
    float close = 1.0-smoothstep(29.0,63.0,1.0/max(.00001,gl_FragCoord.w));
    if (close > 0.0) {
      float age = residentEarly ? 1.0 : .48;
      float runoff = bldSuburbanSillDirt(center*baySize,halfSize*baySize,footprint,
        randomness,max(.30,storeyH));
      float visibleWall = (1.0-max(max(casing,aperture),max(rail,slab)))*clearance;
      float underSlab = bldBox(vec2(center.x,story-.055),vec2(.45,.065),px);
      float drip = max(balcony,loggia ? 1.0 : 0.0);
      result.color *= 1.0-close*age*(.49*runoff*visibleWall+.32*underSlab*drip*visibleWall);
      trim *= 1.0-close*age*.33;
    }
  }
  #endif
  if (balcony > 0.0 && !historicFrench) result.color *= mix(1.0, 0.76, balcony * bldBox(vec2(center.x, railY + 0.055), vec2(balconyWidth + 0.035, 0.037), px));
  vec3 slabStone = regionalHome == 1 || regionalHome == 3 ? bldHomePigment(regionalHome,seed) :
    alentejoTown || regionalApartment == 2 ? sillStone : trim;
  if (historicFrench) slabStone=historicTimber && seed<.77 ? historicStone*.69 : historicStone;
  result.color = mix(mix(result.color, slabStone, slab),
    historicFrench ? (historicTimber && seed<.77 ? vec3(.145,.065,.028) : vec3(.034,.031,.026)) :
    woodenSacada ? vec3(0.11, 0.056, 0.034) :
    islandTown || alentejoTown || minhoTown ? vec3(0.022, 0.022, 0.023) : frame * 0.18, rail);
  #ifdef BLD_GLAZING
  if (!shop && !arcade && !church) {
    // Slab geometry of the generic and the period railing; other families draw their own.
    bool plainSlab = balcony > 0.0 && !(metro || beltWall || belt || villa || flats ||
      granite || district || estate || historicFrench || woodenSacada);
    vec4 reliefSlab = periodFront && row > .5 ? vec4(.01*baySize.y+.091,min(.46*width,halfSize.x*width+.265)+.076,.091,1.0) :
      vec4(.036*baySize.y,(balconyWidth+.028)*width,.019*baySize.y,1.0);
    result.color = bldReliefWindow(result.color,center*baySize,halfSize*baySize,surround*baySize,baySize,footprint,
      vec4(casing,aperture,sill,max(shutter,rail)),depth*float(!entry),
      periodFront && !barraHouse ? vec3(.19,(halfSize.x+.29/width)*width,.105) : vec3(0.0),reliefSlab*float(plainSlab && !entry),
      periodFront || graniteTrim || islandTown || angra,seed,surfaceWeather,visibility);
  }
  #endif
  #ifdef BLD_MATERIAL_MAPS
    if (limeField) climate.z *= 1.43;
  #endif
  #ifdef BLD_STREET_SURFACE
    if (surfaceWeather>.008 && !shop && !entry && (profileWord & ${RELIEF_BACK}) == 0) {
      float belowSlab=(1.0-story)*baySize.y;
      // A projecting slab occupies the same bay on the next storey.
      float drip=max(balcony,loggia ? 1.0 : 0.0);
      if (uBldFacadeFx > 1.5) {
        // Tracks leave both ends of every sill and run on into the storey
        // below, where the window above would have put them. Whitewash stays
        // clean. Slabs drip from their corners.
        vec2 pane = center*baySize, sillHalf = halfSize*baySize;
        float own = bldFxStreak(pane.x,-pane.y-sillHalf.y,sillHalf.x,randomness,seed,footprint);
        float aboveSill = v-story*baySize.y+baySize.y+(.55-halfSize.y)*storeyH;
        float hasAbove = step(aboveSill+2.0*halfSize.y*storeyH,roofline-.25);
        float flowAbove = bldRoomHash(vec2(column,row+1.0),seed,wallWidth,false);
        float carried = hasAbove*bldFxStreak(pane.x,aboveSill-v,sillHalf.x,flowAbove,seed+.37,footprint);
        float slabEnd = (balconyWidth+.02)*width;
        float slabTrack = bldStreetRain(belowSlab,1.5)*drip *
          bldLine(abs(center.x*width)-slabEnd+.07,.05+.03*randomness,footprint.x+.02) *
          (.45+.45*randomness)*(.6+.4*bldSurfaceNoise(vec2(belowSlab*3.3+seed*7.0,abs(center.x)*19.0)));
        float lime = bldFxLime(style);
        float stain = (.20+.55*max(climate.z,.09))*(1.0-.72*lime);
        result.color*=1.0-surfaceWeather*stain*(max(own,carried)+.7*slabTrack)*
          vec3(.95,1.0,1.06)*(1.0-max(casing,aperture))*clearance;
      } else {
        float runoff=bldStreetSill(center*baySize,halfSize*baySize,footprint,randomness);
        float slabRunoff=bldStreetRain(belowSlab,.82)*drip *
          bldLine(center.x*width,halfSize.x*width*.85,footprint.x) *
          (.36+.48*randomness);
        result.color*=1.0-surfaceWeather*(.10+.26*climate.z)*
          (runoff+.58*slabRunoff)*(1.0-max(casing,aperture))*clearance;
      }
    }
  #else
    ${facadeSurfacesGLSL.opening}
  #endif
  #ifdef BLD_MATERIAL_MAPS
    #ifndef BLD_STREET_SURFACE
    if (modernDepth > .008 && row > .5 && !entry && !shop && uBldWeather > .001) {
      float below = (-center.y-halfSize.y)*baySize.y;
      float runoff = bldLine(abs(center.x)*width-halfSize.x*width*.73,.14,footprint.x) *
        smoothstep(.01,.12,below)*(1.0-smoothstep(.22,.91,below));
      result.color *= 1.0-modernDepth*uBldWeather*.22*runoff*(1.0-max(casing,aperture));
    }
    #endif
    if (bldMapCoverage > .008) {
      float visiblePaint = 1.0-clamp(max(max(casing,aperture),max(max(shutter,sill),max(slab,rail))),0.0,1.0);
      bldMapCoverage *= mix(1.0-mean.glazing,visiblePaint,visibility);
    }
    #ifdef BLD_STREET_SURFACE
    else if (dot(bldWallResponse,bldWallResponse) > 1e-8) {
      // Rendered relief belongs to the plaster only, not to glass, casings or rails.
      bldWallResponse *= 1.0-clamp(max(max(casing,aperture),max(max(shutter,sill),max(slab,rail))),0.0,1.0);
    }
    #endif
    else if (maintainedPaint && aperture > 0.0) {
      bldWallResponse.xy *= 1.0-aperture;
    }
  #endif
  result.glazing = mix(aperture, min(aperture, inset), depth) * (1.0 - muntin) * (1.0 - grille) *
    (1.0 - rail) * (1.0 - roller) * (entry && !suburbanBlock ? 0.0 : 1.0);
  result.glazing *= 1.0 - historicShutterCover;
  ${glazingWeight}
  bldPastilhaGloss *= 1.0-clamp(max(max(casing,aperture),max(slab,rail)),0.0,1.0);
  ${villageGLSL.details}
  ${metroGLSL.details}
  ${facadeSurfacesGLSL.occupants}
  if (resident && !infilled && !enclosedByResident && enclosure<.5) {
    float residentVisibility=bldVisibility(max(footprint.x,footprint.y),.52)*clearance;
    if (randomness > (residentEarly ? .95 : .90)) {
      vec2 unit = vec2((center.x-.29)*width,(story-.225)*baySize.y);
      float casing = bldBox(unit,vec2(.36,.228),footprint);
      float vent = bldBox(unit,vec2(.22,.127),footprint);
      result.color=mix(result.color,mix(vec3(.67,.67,.61),vec3(.17,.192,.183),vent)*
        bldNightAlbedo(uNight),casing*residentVisibility);
    } else if (!metro && hasBalcony>.5 && randomness>.74 && randomness<.83) {
      float line = bldBox(vec2(center.x,story-.33),vec2(.32,.011),px);
      float sheet = bldBox(vec2(center.x-.12,story-.26),vec2(.091,.088),px);
      vec3 cloth = mix(vec3(.82,.78,.70),vec3(.43,.58,.63),metroSpan);
      result.color=mix(result.color,mix(vec3(.23,.24,.22),cloth,sheet)*bldNightAlbedo(uNight),
        max(line,sheet)*residentVisibility);
    }
  }
  #ifndef BLD_CURTAIN
    if (midDepth > ${MID_DISTANCE.start}.0 && arch == ${ARCH.MODERN_APARTMENT} && row > .5 && !entry &&
        !shop && (flags & ${BF.HISTORIC | BF.LANDMARK}) == 0 && uBldOccupants > .001) {
      float strength = midWeight*uBldOccupants*(1.0-uNight)*clearance;
      float height = mix(-.72,.69,fract(row*.381966+seed))*halfSize.y;
      float blind = (1.0-bldLess(height,center.y,px.y))*float(randomness < .37);
      float open = float(randomness > .90);
      vec3 shadow = mix(algarveApartment ? vec3(.87,.86,.81) : vec3(.30,.28,.24),vec3(.048,.056,.055),open);
      #ifndef BLD_GLAZING
      result.color = mix(result.color,shadow,max(blind,open)*result.glazing*strength*.85);
      #endif
      if ((balcony > .0 || hasBalcony > .5 || loggia) && randomness > .73 && randomness < .84) {
        float plant = bldBox(vec2(center.x-.24,story-.23),vec2(.085,.085),px);
        result.color = mix(result.color,vec3(.106,.182,.095),plant*strength);
      }
    }
  #endif
  if (shop) {
    if (shopLight > 0.0 && result.glazing > 0.0) {
      vec2 metres = (center + halfSize) * baySize;
      result.emission = bldShopInterior(metres, openingSpan * baySize, footprint, randomness, food) * result.glazing * uNight * shopLight;
    }
  } else if (uNight > 0.0) {
    result.emission = vec3(1.0, 0.60 + randomness * 0.15, 0.29 + randomness * 0.22) *
      result.glazing * step(bldRoomThreshold(uBldHour, false), randomness) * uNight * (0.58 + 0.68 * randomness);
    ${glazingNight}
  }
  ${glazingFront}
  return BldSurface(mix(mean.color, result.color, visibility), mix(mean.emission, result.emission, visibility),
    mix(mean.glazing, result.glazing, visibility));
}
`;

function profileTexture(three) {
  const width = 15;
  const data = new Float32Array(width * PROFILES.length * 4);
  for (const [row, profile] of PROFILES.entries()) {
    const offset = row * width * 4;
    data.set([profile.window.width, profile.window.height, balconyType(profile.balcony.type), windowType(profile.window.type)], offset);
    for (const [column, colors] of [[1, profile.trimColors], [5, profile.frameColors], [9, profile.shutters.colors]]) {
      for (let i = 0; i < 4; i++) {
        const color = new three.Color((colors[i] ?? colors[0])[0]);
        data.set([color.r, color.g, color.b, 1], offset + (column + i) * 4);
      }
    }
    const barra = profile.decoration.includes('painted-barra');
    const basalt = profile.decoration.some(type => type === 'dark-stone-surround' || type === 'basalt-surround');
    const islandTown = profile.decoration.includes('island-town-cantaria');
    const alentejoTown = profile.decoration.includes('alentejo-town');
    const minhoTown = profile.decoration.includes('minho-town');
    const dryStoneSchist = profile.decoration.includes('dry-stone-schist');
    const layout = Number(profile.bays.rhythm === 'irregular') | (basalt ? 2 : 0) | (barra ? 4 : 0)
      | (islandTown ? 8 : 0) | (alentejoTown ? 16 : 0) | (minhoTown ? 32 : 0) | (dryStoneSchist ? 64 : 0);
    data.set([layout, Number(profile.shutters.type === 'roller'),
      Number(profile.wall.finish === stripeFinish),
      (profile.groundFloors.find(([type]) => type === 'shopfront')?.[1] ?? 0) / 100], offset + 13 * 4);
    const stonePlinth = basalt || profile.door.includes('granite');
    const plinth = alentejoTown ? .71 : barra ? .62 : islandTown ? .42 :
      profile.decoration.includes('painted-plinth') ? .38 : stonePlinth ? .29 : 0;
    const depth = alentejoTown ? .16 : /deep|recess|stone/.test(profile.window.type + profile.door) ? .094 : .069;
    const doorHeight = /tall|portal/.test(profile.door) ? 2.38 : 1.99;
    const platibanda = profile.decoration.includes('acoteia') ? .88 :
      profile.decoration.includes('parapet-geometric-band') ? .66 : 0;
    data.set([plinth, depth, doorHeight, platibanda], offset + 14 * 4);
  }
  const texture = new three.DataTexture(data, width, PROFILES.length, three.RGBAFormat, three.FloatType);
  texture.minFilter = texture.magFilter = three.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

function standard(three, key, options) {
  const material = new three.MeshStandardMaterial(options);
  material.name = key;
  material.customProgramCacheKey = () => key;
  return material;
}

function streetSurfaceQuality(settings) {
  return settings?.quality === 'high' || settings?.quality === 'ultra';
}

// What the facade programs add to the projected position. The render pipeline's depth pre-pass repeats it,
// so that both passes rasterise the same depth for every wall.
export const FACADE_DEPTH_VERTEX = Object.freeze({
  pars: 'attribute vec4 aAppearance;',
  project: `gl_Position.z += step(${FACADE_DEPTH_BIAS}.0, mod(aAppearance.w, ${2 * FACADE_DEPTH_BIAS}.0)) * 0.000002 * gl_Position.w;`,
});

function facadeMaterial(three, key, uniforms, curtain, facadeMaps, settings, glazing = true, standIn = false) {
  const material = standard(three, key, { color: 0xffffff, roughness: curtain ? 0.27 : 0.89, metalness: curtain ? 0.23 : 0 });
  material.depthVertex = FACADE_DEPTH_VERTEX;
  // Read at each compile: a quality change switches the program in place.
  const street = () => !standIn && !curtain && streetSurfaceQuality(settings);
  // Coated mirror panes for the curtain walls of the rich tiers.
  const mirror = () => curtain && !standIn && streetSurfaceQuality(settings);
  // Hero-detail trial: the walls whose openings are built stop painting them.
  const hero = () => street() && glazing && heroDetailEnabled();
  // Calmer blocks, crisp joints and close-range grain for mapped masonry (dressed-stone.js).
  const dressed = () => street() && Boolean(facadeMaps) && dressedStoneEnabled();
  material.customProgramCacheKey = () => key + (facadeMaps ? ':material-maps' : '') +
    (street() ? ':street-surface' + (glazing ? ':glazing' : '') : '') + (mirror() ? ':mirror' : '') + (hero() ? ':hero' : '') +
    (dressed() ? ':dressed-stone' : '');
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    if (facadeMaps) Object.assign(shader.uniforms, facadeMaps.uniforms);
    const glazed = glazing && street();
    const glazeDefine = glazed ? '#define BLD_GLAZING\n' : '';
    shader.vertexShader = (glazeDefine + glazingVertexPars + facadeVertex + shader.vertexShader)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${facadeTransfer}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        // Resolve coincident facades using the frontage priority from the builder.
        ${FACADE_DEPTH_VERTEX.project}
        ${glazingVertex}
      `);
    const surfaceDefine = standIn ? '#define BLD_STANDIN\n' : curtain ? '#define BLD_CURTAIN\n' :
      facadeMaps ? '#define BLD_MATERIAL_MAPS\n' : '';
    const streetDefine = street() ? '#define BLD_STREET_SURFACE\n' : '';
    const mirrorDefine = mirror() ? '#define BLD_CURTAIN_MIRROR\n' : '';
    const heroDefine = hero() ? '#define BLD_HERO_OPENINGS\n' : '';
    // Only the tiers with mirror glass declare the probe cube, so the other tiers keep their sampler list.
    const probePars = glazeDefine || mirrorDefine ? glazingProbePars : '';
    shader.fragmentShader = (surfaceDefine + streetDefine + glazeDefine + mirrorDefine + heroDefine + probePars + facadeFunctions +
      shader.fragmentShader)
      .replace('#include <color_fragment>', '#include <color_fragment>\nBldSurface bld = bldModern(bldFacade()); diffuseColor.rgb *= bld.color;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${glazingRoughness}roughnessFactor = mix(mix(roughnessFactor, 0.39, bldPastilhaGloss), 0.25, bld.glazing);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += bld.emission;')
      // Look gloss: window glass mirrors the sky. Runs after the global gloss override in lights_physical_fragment.
      // Guarded by LOOK_GLOSS and uLookGloss > 0, so it is a no-op when the look has no gloss.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>${glazingSurface('bld.glazing', glossGlazingGLSL('bld.glazing'))}${curtainMirrorSurface}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${glazingNormal}${casingReliefNormal}${curtainMirrorNormal}`)
      .replace('#include <lights_fragment_end>', `${glazingReflection('bld.glazing')}${curtainMirrorReflection}#include <lights_fragment_end>${casingReliefLights}`)
      .replace('#include <opaque_fragment>', `${glazingOpaque('bld.glazing')}${curtainMirrorOpaque}#include <opaque_fragment>${glazingMirror('bld.glazing')}${curtainMirrorMarker}`);
    if (facadeMaps) {
      shader.fragmentShader = shader.fragmentShader
        .replace('diffuseColor.rgb *= bld.color;', `
          if (bldMapCoverage > .008) bld.color = bldMapPaint(bld.color,int(bldMapInput.x),
            bldMapCoverage,bldMapInput.y,bldMapGradients.xy,bldMapGradients.zw,
            int(vBldIdentity.x+.5) % ${SUBURBAN_STYLE_STRIDE},bldMapInput.z);
          diffuseColor.rgb *= bld.color;`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = bldMapNormal(normal,viewMatrix[1].xyz);')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor+bldWallResponse.z,.35,1.0);');
      if (dressed()) shader.fragmentShader = applyDressedStone(shader.fragmentShader);
    }
    if (curtain) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          if (int(vBldIdentity.y + 0.5) == ${ARCH.RETAIL_BOX}) roughnessFactor = 0.72;`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
          if (int(vBldIdentity.y + 0.5) == ${ARCH.RETAIL_BOX}) metalnessFactor *= bld.glazing;`);
    } else {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', limeShadowLights);
    }
  };
  return material;
}

const roofShader = `
varying vec2 vBldRoofUV;
varying vec2 vBldCeramicSlope;
flat varying float vSlopeSpan;
flat varying float vBldRoofDetail;
${buildingHashGLSL}
${patternFilterGLSL}
${roofFinishGLSL}
${roofWeatherGLSL}
${utilityRoofGLSL}
${schistSurfaceGLSL}
float bldRoofPattern(vec2 tiles) {
  float course = floor(tiles.y);
  tiles.x += mod(course, 2.0) * 0.5;
  float barrel = 0.5 + 0.5 * sin(tiles.x * 6.2831853);
  float overlap = smoothstep(0.01, 0.17, fract(tiles.y));
  float relief = barrel * (0.70 + 0.30 * overlap);
  return relief;
}
float bldSlatePattern(vec2 uv, vec2 footprint) {
  const vec2 period = vec2(0.39, 0.21);
  vec2 cell = uv / period;
  vec2 px = footprint / period;
  cell.x += mod(floor(cell.y), 2.0) * 0.5;
  float course = bldPeriodicLine(cell.y, 0.048, px.y);
  float side = bldPeriodicLine(cell.x, 0.022, px.x);
  float tint = mix(0.5, bldHash(floor(cell)), bldVisibility(max(px.x, px.y)));
  return 0.97 + tint * 0.07 - 0.24 * course - 0.13 * (1.0 - course) * side;
}
`;

function tileMaterial(three, uBldAA, uBldRoofPatina, settings) {
  const tileMap = roofTileTexture(three);
  const material = standard(three, 'bld.roof.tile', { color: 0xffffff, vertexColors: true, roughness: 0.86 });
  material.customProgramCacheKey = () => 'bld.roof.tile' + (detailPitchedRoof(settings?.quality) ? ':ceramic' : '');
  if (tileMap) material.addEventListener?.("dispose", () => tileMap.dispose());
  material.onBeforeCompile = shader => {
    if (tileMap) shader.uniforms.uBldRoofTileMap = { value: tileMap };
    shader.uniforms.uBldAA = uBldAA;
    shader.uniforms.uBldRoofPatina = uBldRoofPatina;
    shader.vertexShader = (roofFinishVertex + roofWeatherVertex +
      'attribute float aRoofDetail; varying vec2 vBldRoofUV; varying vec2 vBldCeramicSlope; flat varying float vBldRoofDetail; flat varying float vSlopeSpan;\n' + shader.vertexShader)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBldRoofUV = uv;
        vBldRoofDetail = aRoofDetail;
        vBldRoofFinish = aRoofFinish;
        ${slopeVertex}
        vBldCeramicSlope = vec2(uv.y < -4096.0 && aRoofDetail < 128.0 ? -vBldRoofUV.y : -1.0, vSlopeSpan);
        vBldRoofPatina = bldRoofWeatherCoords(vBldRoofUV, true);
        ${utilityVertexGLSL('uv')}
      `);
    modernDetailShader(shader, true);
    const maps = tileMap ? "#define BLD_ROOF_MAPS\nuniform highp sampler2DArray uBldRoofTileMap;\n" : "";
    const richRoof = detailPitchedRoof(settings?.quality);
    shader.fragmentShader = (maps + (richRoof ? '#define BLD_RICH_PITCH\n' + ceramicTileGLSL : '') +
      roofShader + shader.fragmentShader)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 bldRoofFootprint = fwidth(vBldRoofUV);
        int bldRoofSurface = int(vBldRoofDetail);
        bool bldMarselha = (bldRoofSurface & ${ROOF_SURFACE.marselha}) != 0;
        bool bldCanal = (bldRoofSurface & ${ROOF_SURFACE.canal}) != 0;
        vec2 bldPeriod = bldMarselha ? vec2(0.235, 0.325) : bldCanal ? vec2(0.197, 0.37) : vec2(0.22, 0.39);
        bool bldRichPitch = false;
        int bldCeramic = 0;
        #ifdef BLD_RICH_PITCH
        bldRichPitch = bldCeramicRoof(vBldRoofFinish);
        if (bldRichPitch) {
          bldCeramic = int(vBldRoofFinish)-${PITCHED_CERAMIC};
          bldPeriod = bldCeramicSpacing(bldCeramic);
          bldMarselha = (bldCeramic & 1) != 0;
        }
        #endif
        vec2 bldCell = vBldRoofUV / bldPeriod;
        vec2 bldRoofPx = bldRoofFootprint / bldPeriod;
        #ifdef BLD_RICH_PITCH
        BldCanal bldTiles = BldCanal(1.0, vec2(0.0), .86, 0.0, 0.0);
        if (bldRichPitch) bldTiles = bldCanalTiles(vBldRoofUV, bldRoofFootprint, bldCeramic);
        #endif
        float bldTileVisibility = bldVisibility(max(bldRoofPx.x, bldRoofPx.y));
        bool bldThatch = (bldRoofSurface & ${ROOF_SURFACE.thatch}) != 0;
        bool bldFibre = vBldRoofFinish >= ${VILLAGE_FIBRE_FINISH}.0 && vBldRoofFinish < 34000.0;
        bool bldNormalRelief = vBldRoofFinish < 34000.0 && (bldRoofSurface & ${ROOF_SURFACE.relief}) != 0 &&
          !bldFibre && (bldRoofSurface & ${ROOF_SURFACE.slate | ROOF_SURFACE.thatch}) == 0;
        bool bldClay = vBldRoofFinish < 34000.0 && !bldFibre && (bldRoofSurface & ${ROOF_SURFACE.stack | ROOF_SURFACE.slate | ROOF_SURFACE.thatch}) == 0;

        vec2 roofTilt = vec2(0.0);
        float roofRoughness = .86;
        #ifdef BLD_ROOF_MAPS
        vec2 roofDx = dFdx(vBldRoofUV), roofDy = dFdy(vBldRoofUV);
        bool bldStone = (bldRoofSurface & ${ROOF_SURFACE.slate}) != 0;
        if (((bldClay || bldStone) && vBldRoofFinish < 34000.0) || (bldRichPitch && bldTileVisibility > .015)) {
          bool bldSchist = (bldRoofSurface & ${ROOF_SURFACE.schist}) != 0;
          float kind = bldStone ? (bldSchist ? 3.0 : 2.0) : (bldMarselha ? 0.0 : 1.0);
          vec2 spacing = bldStone ? (bldSchist ? vec2(.49,.23) : vec2(.39,.21)) : bldPeriod;
          vec2 repeatMetres = spacing * 4.0;
          vec4 tiles = textureGrad(uBldRoofTileMap, vec3(vBldRoofUV / repeatMetres,kind),
            roofDx / repeatMetres, roofDy / repeatMetres);
          float tileTone = bldRichPitch ? .89 + tiles.r * .17 : .48 + tiles.r * .66;
          roofTilt = (tiles.gb-.5)*(.82*bldTileVisibility);
          roofRoughness = tiles.a;
          #ifdef BLD_RICH_PITCH
          if (bldTiles.fine > 0.0) {
            tileTone = mix(tileTone, bldTiles.tone, bldTiles.fine);
            roofTilt = mix(roofTilt, bldTiles.tilt, bldTiles.fine);
            roofRoughness = mix(roofRoughness, bldTiles.rough, bldTiles.fine);
          }
          #endif
          diffuseColor.rgb *= tileTone;
          if (!bldRichPitch && vSlopeSpan < 0.0) {
            float dampEdge = 1.0-smoothstep(.09,.72,-vBldRoofUV.y);
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.113,.127,.056),dampEdge*.39*tiles.r);
          }
        }
        #else
        float bldRelief = 0.0;
        if (bldNormalRelief || (bldClay && bldTileVisibility > 0.0)) {
          if (bldMarselha) {
            float seam = bldFineRepeat(bldCell.x, 0.12, bldRoofPx.x);
            float lap = bldFineRepeat(bldCell.y, 0.09, bldRoofPx.y);
            bldRelief = (1.0 - seam) * (1.0 - 0.58 * lap);
          } else if (bldCanal) {
            float barrel = 1.0 - bldFineRepeat(bldCell.x + 0.35, 0.23, bldRoofPx.x);
            float lap = bldFineRepeat(bldCell.y - 0.33 * step(0.5, fract(bldCell.x)), 0.065, bldRoofPx.y);
            bldRelief = barrel * (1.0 - 0.66 * lap);
          } else bldRelief = bldRoofPattern(bldCell);
        }
        if ((bldRoofSurface & ${ROOF_SURFACE.schist}) != 0) {
          diffuseColor.rgb *= bldVillageStone(vBldRoofUV, bldRoofFootprint, vec2(0.49, 0.23), 17.0, true);
        } else if ((bldRoofSurface & ${ROOF_SURFACE.slate}) != 0) {
          diffuseColor.rgb *= bldSlatePattern(vBldRoofUV, bldRoofFootprint);
        } else if (bldClay) {
          float tone = 0.98;
          if (bldTileVisibility > 0.0) {
            tone = mix(tone, 0.77 + bldRelief * 0.30 + bldHash(floor(bldCell)) * 0.11, bldTileVisibility);
          }
          diffuseColor.rgb *= tone;
        }
        #endif
        if (bldThatch) {
          float fibre = bldFineRepeat(vBldRoofUV.x / 0.075, 0.18, bldRoofFootprint.x / 0.075);
          float bundle = bldFineRepeat(vBldRoofUV.y / 0.54, 0.07, bldRoofFootprint.y / 0.54);
          diffuseColor.rgb *= 1.06 - 0.17 * fibre - 0.13 * bundle;
          if ((bldRoofSurface & ${ROOF_SURFACE.relief}) != 0) {
            float tie = bldPeriodicLine(vBldRoofUV.y/.68,.044,bldRoofFootprint.y/.68);
            float reed = bldFineRepeat(vBldRoofUV.x/.19,.14,bldRoofFootprint.x/.19);
            float crown = bldLess(vBldRoofUV.y,.31,bldRoofFootprint.y);
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.497,.289,.115),.38)
              *(1.0-.45*tie-.24*reed-.38*crown);
          }
        }
        diffuseColor.rgb = bldTrimTone(diffuseColor.rgb, vViewPosition);
        #ifdef BLD_RICH_PITCH
        if (bldRichPitch) {
          diffuseColor.rgb = bldCeramicTone(diffuseColor.rgb, vBldRoofUV, bldRoofFootprint, bldCeramic, vBldCeramicSlope,
            bldTiles.fine, false);
          // Grime held in the channels, cooler and darker than the clay.
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.60,.62,.55), .55*bldTiles.dirt);
        } else if (bldCeramicTrim(vBldRoofFinish)) {
          diffuseColor.rgb = bldCeramicTone(diffuseColor.rgb, vBldRoofUV, bldRoofFootprint,
            int(vBldRoofFinish)-${PITCHED_CERAMIC_TRIM}, vec2(-1.0), 0.0, true);
        } else
        #endif
        if (vBldRoofFinish >= 34000.0) diffuseColor.rgb = bldUtilityRoof(diffuseColor.rgb, vViewPosition);
        else if (bldFibre) {
          float corrugation=bldFineRepeat(vBldRoofUV.x/.19,.13,bldRoofFootprint.x/.19);
          diffuseColor.rgb *= 1.0-.17*corrugation;
        } else if (vBldRoofFinish >= 256.0) {
          float course = bldCourseTone(vBldRoofUV.y, bldRoofFootprint.y, bldTileVisibility);
          diffuseColor.rgb = bldRoofWeather(diffuseColor.rgb, vViewPosition, course, vSlopeSpan < 0.0);
        }
        ${slopePaint}
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = roofRoughness;
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        #ifdef BLD_ROOF_MAPS
        if (dot(roofTilt,roofTilt) > 0.000001) {
          vec3 across = cross(viewMatrix[1].xyz, normal);
          across *= inversesqrt(max(dot(across,across), 0.00001));
          normal = normalize(normal + across*roofTilt.x - cross(normal,across)*roofTilt.y);
        }
        #else
        vec3 bldDpdx = dFdx(-vViewPosition);
        vec3 bldDpdy = dFdy(-vViewPosition);
        vec3 bldRx = cross(bldDpdy, normal);
        vec3 bldRy = cross(normal, bldDpdx);
        float bldDenom = dot(bldDpdx, bldRx);
        vec3 bldGradient = sign(bldDenom) * (dFdx(bldRelief) * bldRx + dFdy(bldRelief) * bldRy);
        if (bldNormalRelief && abs(bldDenom) > 0.00000001) {
          normal = normalize(abs(bldDenom) * normal - bldGradient * (0.013 * bldTileVisibility));
        }
        #endif
      `);
  };
  return material;
}

function compactMaterial(three, key, roughness, tone = 1) {
  const material = standard(three, key, { color: new three.Color(0xffffff).multiplyScalar(tone), vertexColors: true, roughness });
  material.onBeforeCompile = shader => {
    // The engine also accepts vertex streams with unnormalized integer attributes.
    shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\nobjectNormal = normalize(objectNormal);');
  };
  return material;
}

function compactTileMaterial(three, settings) {
  const material = compactMaterial(three, 'bld.roof.tile.far', .86, .98);
  const compile = material.onBeforeCompile;
  material.customProgramCacheKey = () => 'bld.roof.tile.far' + (detailPitchedRoof(settings?.quality) ? ':ceramic' : '');
  material.defaultAttributeValues = { aRoofFinish: [0] };
  material.onBeforeCompile = shader => {
    compile(shader);
    if (!detailPitchedRoof(settings?.quality)) return;
    shader.vertexShader = (roofFinishVertex + compactCeramicVertex + 'varying vec2 vBldCeramicSlope;\n' + shader.vertexShader)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBldRoofFinish = aRoofFinish;
        vBldCeramicSlope = vec2(-1.0);
        #ifdef BLD_CAPTURE_NORMAL
        vBldCeramicMetres = bldCompactCeramicUV(transformed, inputNormal);
        #else
        vBldCeramicMetres = bldCompactCeramicUV(transformed, normal);
        #endif
      `);
    shader.fragmentShader = ('flat varying float vBldRoofFinish; varying vec2 vBldCeramicMetres; varying vec2 vBldCeramicSlope;\n' +
      ceramicTileGLSL + shader.fragmentShader)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (bldCeramicRoof(vBldRoofFinish))
          diffuseColor.rgb = bldCeramicTone(diffuseColor.rgb, vBldCeramicMetres, fwidth(vBldCeramicMetres),
            int(vBldRoofFinish)-${PITCHED_CERAMIC}, vBldCeramicSlope, 0.0, false);
        else if (bldCeramicTrim(vBldRoofFinish))
          diffuseColor.rgb = bldCeramicTone(diffuseColor.rgb, vBldCeramicMetres, fwidth(vBldCeramicMetres),
            int(vBldRoofFinish)-${PITCHED_CERAMIC_TRIM}, vec2(-1.0), 0.0, true);
      `);
  };
  return material;
}

function roofTrimMaterial(material, uBldAA, uBldRoofPatina, settings, events) {
  const compile = material.onBeforeCompile;
  const deck = material.name === 'bld.roof.flat';
  if (deck) {
    let active = streetSurfaceQuality(settings);
    const update = () => {
      const next = streetSurfaceQuality(settings);
      if (next === active) return;
      active = next;
      material.needsUpdate = true;
    };
    const key = material.customProgramCacheKey;
    material.customProgramCacheKey = () => key() + (streetSurfaceQuality(settings) ? ':deck' : '');
    events?.addEventListener('qualitychange',update);
    material.addEventListener?.('dispose',() => events?.removeEventListener('qualitychange',update));
  }
  material.onBeforeCompile = shader => {
    compile?.(shader);
    const rich = deck && streetSurfaceQuality(settings);
    if (deck) {
      shader.uniforms.uBldAA = uBldAA;
      shader.uniforms.uBldRoofPatina = uBldRoofPatina;
    }
    shader.vertexShader = (roofFinishVertex + (deck ? roofWeatherVertex : '') + shader.vertexShader)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBldRoofFinish = aRoofFinish;
        ${deck ? 'vBldRoofPatina = bldRoofWeatherCoords(transformed.xz, false);' : ''}
        ${deck ? utilityVertexGLSL('transformed.xz') : ''}
        ${rich ? flatDeckVertexGLSL : ''}
      `);
    if (!deck) modernDetailShader(shader);
    const weather = deck ? patternFilterGLSL + roofWeatherGLSL + utilityRoofGLSL + (rich ? flatDeckGLSL : '') : '';
    const deckPaint = rich ? `if (vBldRoofFinish >= ${FLAT_DECK_FIRST}.0 && vBldRoofFinish < ${FLAT_DECK_END}.0)
      diffuseColor.rgb = bldFlatDeck(diffuseColor.rgb);
    else ` : '';
    shader.fragmentShader = (roofFinishGLSL + weather + shader.fragmentShader)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = bldTrimTone(diffuseColor.rgb, vViewPosition);
        ${deck ? deckPaint+'diffuseColor.rgb = vBldRoofFinish >= 34000.0 ? bldUtilityRoof(diffuseColor.rgb, vViewPosition) : bldRoofWeather(diffuseColor.rgb, vViewPosition, 0.0);' : ''}
      `);
  };
  return material;
}

function roofNight(material, uNight) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = shader => {
    compile(shader);
    shader.uniforms.uBldRoofNight = uNight;
    shader.fragmentShader = ('uniform float uBldRoofNight;\n' + shader.fragmentShader)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (uBldRoofNight > 0.0) {
          float bldRoofNight = uBldRoofNight * smoothstep(180.0, 660.0, length(vViewPosition));
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.32, 0.42, 0.60), bldRoofNight);
        }
      `);
  };
  return material;
}

function farFacadeMaterial(three, uniforms) {
  const material = compactMaterial(three, 'bld.facade.far', 0.89, 1.04);
  const compile = material.onBeforeCompile;
  const varyings = 'varying vec2 vBldLightMetres; flat varying vec3 vBldLightInfo; flat varying vec4 vBldLightGrid; flat varying float vBldMidWall;\n';
  material.onBeforeCompile = shader => {
    compile(shader);
    shader.uniforms.uNight = uniforms.uNight;
    shader.uniforms.uBldHour = uniforms.uBldHour;
    shader.uniforms.uBldAA = uniforms.uBldAA;
    shader.uniforms.uBldOccupants = uniforms.uBldOccupants;
    shader.vertexShader = (varyings + `attribute vec3 aBldLightMetres;
      attribute vec4 aBldLightGrid;
    ` + shader.vertexShader).replace('#include <begin_vertex>', `#include <begin_vertex>
      vBldLightMetres = aBldLightMetres.xy;
      vBldLightInfo = vec3(aBldLightMetres.z, aBldLightGrid.xy);
      float heights = aBldLightGrid.w;
      ${midRoofVertex}
      float suburban = 0.0;
      if ((vBldMidWall >= ${MID_WALL.early}.0 || vBldMidWall <= ${MID_WALL.tile}.0) &&
          aBldLightGrid.y < ${NIGHT_CURTAIN}.0) {
        suburban = floor(aBldLightGrid.y/${SUBURBAN_BAY_STRIDE}.0);
        vBldLightInfo.z = mod(aBldLightGrid.y,${SUBURBAN_BAY_STRIDE}.0);
      }
      vBldLightGrid = vec4(vec2(mod(heights, 256.0),floor(heights / 256.0))*.1,roofMetres,suburban);
    `);
    shader.fragmentShader = (varyings + buildingHashGLSL + nightWindowsGLSL + patternFilterGLSL + retailGlassGLSL +
      midFacadeGLSL + suburbanSurfaceGLSL + regionalHomeGLSL + belaVistaGLSL + compactDayGLSL + `
      uniform float uNight;
      uniform float uBldHour;
      uniform float uBldOccupants;
    ` + shader.fragmentShader).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 bldFarEmission = vec3(0.0);
      bool bldRetailCladding = vBldLightInfo.x < 0.0;
      if (bldRetailCladding) {
        vec2 footprint = fwidth(vBldLightMetres);
        float glazing = 0.0;
        diffuseColor.rgb = bldRetailGlass(vBldLightMetres, footprint, diffuseColor.rgb, -vBldLightInfo.x,
          max(vBldLightGrid.x, 0.3), max(vBldLightGrid.y, 0.3), vBldLightGrid.z,
          vBldLightInfo.y / 65536.0, uBldHour, uNight, glazing, bldFarEmission);
      }
      float bldFarWeight = bldMidWeight(1.0/max(.00001,gl_FragCoord.w));
      if (bldFarWeight > .001 && !bldRetailCladding && vBldMidWall > 0.0 && vBldLightInfo.z < ${NIGHT_CURTAIN}.0) {
        vec3 day = bldCompactDay(diffuseColor.rgb,vBldMidWall,vBldLightMetres,fwidth(vBldLightMetres),
          vBldLightInfo.x,vBldLightGrid.xyz,vBldLightInfo.z,vBldLightInfo.y / 65536.0,uBldOccupants,vBldLightGrid.w);
        diffuseColor.rgb = mix(diffuseColor.rgb,day,bldFarWeight*(1.0-uNight*.74));
      }
      if (uNight > 0.0) {
        vec2 bldFarFootprint = fwidth(vBldLightMetres);
        diffuseColor.rgb *= bldNightAlbedo(uNight);
        float wallWidth = abs(vBldLightInfo.x);
        bool curtain = vBldLightInfo.z >= ${NIGHT_CURTAIN}.0;
        float bays = mod(vBldLightInfo.z, ${NIGHT_CURTAIN}.0);
        if (bays > 0.0 && !bldRetailCladding) {
          float floorH = max(0.3, vBldLightGrid.x);
          float groundH = max(0.3, vBldLightGrid.y);
          vec2 period = vec2(curtain ? 1.52 : wallWidth / bays,
            curtain || vBldLightMetres.y >= groundH ? floorH : groundH);
          vec2 grid = vec2(vBldLightMetres.x / period.x, vBldLightMetres.y / period.y);
          vec2 extent = vec2(wallWidth / period.x, vBldLightGrid.z / period.y);
          if (!curtain) {
            grid = bldRoomGrid(grid.x, vBldLightMetres.y, floorH, groundH);
            extent = bldRoomGrid(extent.x, vBldLightGrid.z, floorH, groundH);
          }
          float aperture = curtain ? 0.80 : 0.135;
          bldFarEmission = bldRoomPoints(grid, extent, bldFarFootprint / period,
            vBldLightInfo.y / 65536.0, wallWidth, uBldHour, curtain) * (aperture * uNight);
        }
      }
    `).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += bldFarEmission;
    `);
  };
  return material;
}

export function createBuildingMaterials(ctx) {
  const three = ctx.THREE ?? THREE;
  const uBldAA = { value: ctx.settings?.buildingAA === false ? 0 : 1 };
  const uBldRoofPatina = { value: roofPatinaTexture(three) };
  const profiles = profileTexture(three);
  const atlas = createCeramicAtlas(ctx, three);
  const facadeMaps = ctx.settings?.buildingMaterialMaps === false ? undefined : createFacadeMaps(three,ctx.renderer,ctx.settings);
  let minute, zone, hour = 17;
  const uniforms = { ...atlas.uniforms, ...glazingUniforms(ctx.uniforms), uBldProfiles: { value: profiles }, uBldAA,
    uBldWeather: { value: ctx.settings?.buildingWeathering === false ? 0 : 1 },
    // Capture switch, read each frame only in ?profile=1 builds: 0 legacy walls,
    // 1 new plaster, 2 plaster and weathering (the default).
    // Otherwise the look decides (wallDetail in client/render/looks.js; 2 unless a drawn style asks for less).
    uBldFacadeFx: { get value() {
      const look = ctx.uniforms?.uLookWallDetail?.value ?? 2;
      return ctx.profile ? Math.max(0, Math.min(2, globalThis.__facadeFx ?? look)) : look;
    } },
    uBldFacadeSeason: ctx.uniforms?.uSeason ?? { value: .47 },
    uBldOccupants: { value: ctx.settings?.buildingOccupants === false ? 0 : 1 },
    uNight: ctx.uniforms?.uNight ?? { value: 0 },
    uBldSunDir: ctx.uniforms?.uSunDir ?? { value: { x: 0, y: 1, z: 0 } },
    uBldSunIntensity: ctx.uniforms?.uSunIntensity ?? { value: 0 },
    uBldHour: { get value() {
      const instant = ctx.settings?.date?.getTime();
      if (!Number.isFinite(instant)) return 17; // Standalone previews without a clock show open shops.
      const nextMinute = Math.floor(instant / 60_000);
      const nextZone = ctx.player?.zone ?? 0;
      if (nextMinute !== minute || nextZone !== zone) {
        hour = civilTime(instant, nextZone).hour;
        minute = nextMinute;
        zone = nextZone;
      }
      return hour;
    } },
  };
  // Capture switch for ?profile=1 builds: __facadeGlazing = 0 compiles the street tier without the glazing tier.
  const glazing = !(ctx.profile && globalThis.__facadeGlazing === 0);
  const facade = facadeMaterial(three, 'bld.facade', uniforms, false, facadeMaps, ctx.settings, glazing);
  // The full facade program takes the driver a minute or more to link on a
  // cold start. This one links in seconds and carries the walls until then.
  facade.standIn = facadeMaterial(three, 'bld.facade.standin', uniforms, false, null, ctx.settings, false, true);
  facade.addEventListener?.('dispose', () => facade.standIn.dispose());
  let streetSurface = streetSurfaceQuality(ctx.settings);
  const updateStreetSurface = () => {
    const next = streetSurfaceQuality(ctx.settings);
    if (streetSurface === next) return;
    streetSurface = next;
    facade.needsUpdate = true;
    curtain.needsUpdate = true;
    materials['bld.roof.tile'].needsUpdate = true;
    materials['bld.roof.tile.far'].needsUpdate = true;
  };
  ctx.events?.addEventListener('qualitychange',updateStreetSurface);
  const curtain = facadeMaterial(three, 'bld.glass', uniforms, true, null, ctx.settings);
  const profileUsers = new Set([facade, curtain]);
  function releaseTextures(event) {
    profileUsers.delete(event.target);
    if (event.target === facade) {
      ctx.events?.removeEventListener('qualitychange',updateStreetSurface);
      facadeMaps?.dispose();
    }
    if (!profileUsers.size) {
      profiles.dispose();
      atlas.dispose();
    }
  }
  facade.addEventListener?.('dispose', releaseTextures);
  curtain.addEventListener?.('dispose', releaseTextures);
  const materials = {
    'bld.facade': facade,
    'bld.facade.far': farFacadeMaterial(three, uniforms),
    'bld.roof.tile': roofNight(tileMaterial(three, uBldAA, uBldRoofPatina, ctx.settings), uniforms.uNight),
    'bld.roof.tile.far': roofNight(compactTileMaterial(three, ctx.settings), uniforms.uNight),
    'bld.roof.flat': roofNight(roofTrimMaterial(compactMaterial(three, 'bld.roof.flat', 0.96), uBldAA, uBldRoofPatina, ctx.settings, ctx.events), uniforms.uNight),
    'bld.detail': roofTrimMaterial(standard(three, 'bld.detail', { color: 0xffffff, vertexColors: true, roughness: 0.83 }), uBldAA),
    'bld.glass': curtain,
  };
  const roofUsers = new Set([materials['bld.roof.tile'], materials['bld.roof.flat']]);
  function releasePatina(event) {
    roofUsers.delete(event.target);
    if (!roofUsers.size) uBldRoofPatina.value.dispose();
  }
  for (const material of roofUsers) material.addEventListener?.('dispose', releasePatina);
  for (const material of Object.values(materials)) material.onBeforeRender = markSyntheticMesh;
  if (ctx.services) ctx.services.buildings = { stats: () => visibleBuildingInfillStats(ctx.world) };
  // The tile adapter merges these entries after the ground defaults. Share the
  // calçada key so polygon paving and the render plugin's street pools still work.
  if (ctx.player) {
    const ground = createGroundMaterials({ ...ctx, THREE: three });
    const key = 'gnd.calcada';
    materials[key] = patchIslandPaving(ground[key], ctx.player);
    for (const [name, material] of Object.entries(ground)) if (name !== key) material.dispose();
    if (ctx.uniforms?.uWetness) materials['fallback.blocks'] = createBlockMaterial(three, ctx, uniforms.uBldHour);
  }
  return materials;
}
