import { ARCH, MAT } from '../../shared/enums.js';
import { BELA_VISTA_COMPACT, BELA_VISTA_COMPACT_AUTHORED } from './bela-vista.js';

export const MID_WALL = Object.freeze({ none:0, plaster:1, stone:2, tile:3, apartment:4, early:5, late:6 });
const ROOF_WORD_STRIDE = 8192;
const PRECISE_ROOF_METRES = 72;
const PRECISE_ROOF_UNITS = PRECISE_ROOF_METRES*100;
const TALL_ROOF_STEP = .6;
export const MID_DISTANCE = Object.freeze({ start:28, full:76 });

export function midWallKind(material, arch) {
  if ([ARCH.ROOF_ONLY, ARCH.RUIN, ARCH.FORTIFICATION].includes(arch) || material === MAT.GLASS)
    return MID_WALL.none;
  if (material === MAT.AZULEJO) return MID_WALL.tile;
  if ([MAT.STONE, MAT.GRANITE, MAT.LIMESTONE, MAT.BASALT, MAT.SCHIST].includes(material)) return MID_WALL.stone;
  if (arch === ARCH.MODERN_APARTMENT) return MID_WALL.apartment;
  return material === MAT.PLASTER || material === MAT.AUTO || material == null ? MID_WALL.plaster : MID_WALL.none;
}

export function compactFacadeRoof(height, kind) {
  // Preserve centimetres through normal cornice heights, with a coarser
  // roofline above 72 m. That section still reaches the old 655 m maximum.
  const metres = Math.min(655.35,Math.max(0,height));
  const units = metres <= PRECISE_ROOF_METRES ? Math.round(metres*100) :
    PRECISE_ROOF_UNITS+Math.round((metres-PRECISE_ROOF_METRES)/TALL_ROOF_STEP);
  return kind*ROOF_WORD_STRIDE+units;
}

export const midRoofVertex = `
      vBldMidWall = floor(aBldLightGrid.z / ${ROOF_WORD_STRIDE}.0);
      float roofUnits = mod(aBldLightGrid.z,${ROOF_WORD_STRIDE}.0);
      float roofMetres = min(roofUnits,${PRECISE_ROOF_UNITS}.0)*.01 +
        max(0.0,roofUnits-${PRECISE_ROOF_UNITS}.0)*${TALL_ROOF_STEP};
`;

export const midFacadeGLSL = `
float bldMidWeight(float distance) {
  return smoothstep(${MID_DISTANCE.start}.0,${MID_DISTANCE.full}.0,distance);
}

vec3 bldMidWall(vec3 paint, float kind, vec2 p, vec2 px, float foot, float roof, float width, float seed) {
  // One stable, metre-scale wash. No periodic noise, texture or new attribute.
  float across = clamp(p.x/max(4.0,width),0.0,1.0)-.5;
  float rise = clamp(foot/max(3.0,roof),0.0,1.0);
  float variation = (seed-.5)*(.17*across+.11*rise);
  float base = 1.0-bldLess(kind >= ${MID_WALL.apartment}.0 ? .91 : .72,foot,px.y);
  float cap = bldLine(roof-p.y-.21,.19,px.y);
  float stone = float(kind == ${MID_WALL.stone}.0);
  float ceramic = float(kind == ${MID_WALL.tile}.0);
  vec3 colour = paint*(1.0+variation-.11*stone-.055*base)+vec3(.018,.021,.027)*ceramic;
  vec3 plinth = colour*mix(.61,.78,stone);
  vec3 crown = min(colour*1.12+vec3(.037,.034,.027),vec3(.95));
  return mix(mix(colour,plinth,base),crown,cap);
}
`;

export const compactDayGLSL = `
vec3 bldCompactDay(vec3 paint, float kind, vec2 p, vec2 px, float width, vec3 heights, float bays, float seed,
    float occupants, float suburban) {
  bool authored=suburban==${BELA_VISTA_COMPACT_AUTHORED}.0;
  bool belaVista=authored || suburban==${BELA_VISTA_COMPACT}.0;
  if (belaVista) return bldBelaVista(paint,p,px,width,heights,p.y,seed,authored,false).rgb;
  paint = bldMidWall(paint,kind,p,px,p.y,heights.z,width,seed);
  int home = !belaVista && kind <= ${MID_WALL.tile}.0 ? int(suburban) : 0;
  if (home > 0)
    paint = bldHomeEnvelope(paint,home,p,px,p.y,heights.z,width,heights.y,seed,true);
  if (bays <= 0.0) return paint;
  vec2 span = vec2(width/bays,max(.3,p.y < heights.y ? heights.y : heights.x));
  vec2 grid = bldRoomGrid(p.x/span.x,p.y,max(.3,heights.x),max(.3,heights.y));
  int region = suburban >= 16.0 ? int((suburban-16.0)*.5) : 0;
  if (region > 0)
    paint = bldRegionalWall(paint,region,float(kind == ${MID_WALL.early}.0),seed,p,px,heights,p.y,width);
  else if (!belaVista && suburban > 0.0 && home == 0)
    paint = bldSuburbanSurface(paint,suburban,float(kind == ${MID_WALL.early}.0),seed,p,px,grid,heights,p.y,width);
  vec2 footprint = px/span;
  float resolve = bldVisibility(max(footprint.x,footprint.y),.52);
  if (resolve <= 0.0) return paint;
  bool apartment = kind >= ${MID_WALL.apartment}.0;
  vec2 room = fract(grid)-vec2(.5,.53);
  vec2 apertureSize = apartment ? vec2(.31,.28) : vec2(.24,.28);
  if (home == 4) apertureSize *= vec2(.70,.76);
  float top = bldLess(p.y,heights.z-.29,px.y);
  float base = bldLess(.37,p.y,px.y);
  vec3 inside = mix(vec3(.067,.093,.106),paint*.42,.29);
  float plant = 0.0;
  if (apartment && occupants > .001) {
    vec2 cell = floor(grid);
    float state = bldRoomHash(cell,seed,width,false);
    float floorState = fract(cell.y*.381966+seed);
    if (cell.y >= 1.0 && kind > ${MID_WALL.apartment}.0 && state < (kind < ${MID_WALL.late}.0 ? .26 : .18)) {
      apertureSize = mix(apertureSize,vec2(.43,.32),occupants);
      float rail = max(bldLine(room.y+.23,.034,footprint.y),bldLine(room.x,.024,footprint.x));
      inside = mix(inside,vec3(.18,.30,.34),occupants);
      inside = mix(inside,vec3(.53,.56,.52),rail*occupants);
    }
    float blind = (1.0-bldLess(mix(-.19,.18,floorState),room.y,footprint.y))*float(state < .38);
    float open = float(state > .90);
    inside = mix(inside,region == 3 ? vec3(.91,.89,.83) : vec3(.38,.35,.29),blind*occupants);
    inside = mix(inside,vec3(.033,.043,.045),open*occupants);
    if (cell.y >= 1.0 && state > .73 && state < .84)
      plant = bldBox(room-vec2(.23,-.27),vec2(.075,.085),footprint);
  }
  float aperture = bldBox(room,apertureSize,footprint);
  float trim = bldBox(room,apertureSize+vec2(.045,.044),footprint);
  vec3 surround = home > 0 ? bldHomePigment(home,seed) : paint*.79+vec3(.026);
  paint = mix(paint,surround,trim*base*top*resolve);
  paint = mix(paint,inside,aperture*base*top*resolve);
  return mix(paint,vec3(.106,.182,.095),plant*base*top*resolve*occupants);
}
`;
