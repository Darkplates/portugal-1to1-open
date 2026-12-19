import { ARCH, BF, MAT, STYLE } from '../../shared/enums.js';
import { PERIOD_FRONT } from './period-fronts.js';
import { PORCH } from './house-details.js';

const barraPigments = [[.018,.096,.313],[.63,.258,.026],[.31,.052,.025],[.031,.153,.127]];
export const southernBarraPigment = seed => barraPigments[seed<.46 ? 0 : seed<.80 ? 1 : seed<.91 ? 2 : 3];
const pigmentGlsl = barraPigments.map(values=>`vec3(${values.map(value=>value.toFixed(3)).join(',')})`);

// Keep the existing wall, bay count, pavement and party-wall masks. The
// coloured reveals use the same opening as the night and shutter passes.
export const regionalGLSL = {
  functions: `
vec3 bldSouthernPigment(float seed) {
  return seed < .46 ? ${pigmentGlsl[0]} : seed < .80 ?
    ${pigmentGlsl[1]} : seed < .91 ? ${pigmentGlsl[2]} : ${pigmentGlsl[3]};
}

float bldPlatibanda(float crown, float along, vec2 footprint) {
  float cornice = bldLine(crown-.112,.112,footprint.y);
  float panel = bldLine(crown-.36,.145,footprint.y);
  float diamond = abs(fract(along/.68)-.5)+abs(crown-.36)/.49;
  float hole = bldLess(diamond,.26,(footprint.x+footprint.y)/.49);
  return max(max(cornice,panel*(1.0-hole)),bldLine(crown-.57,.042,footprint.y));
}`,
  paint: `
  bool whiteTownHouse = style == ${STYLE.ALGARVE} || style == ${STYLE.ALENTEJO_WHITE} || style == ${STYLE.AZORES};
  bool houseFront = arch == ${ARCH.DETACHED_HOUSE} || arch == ${ARCH.TERRACED_HOUSE} ||
    arch == ${ARCH.RURAL_HOUSE} || arch == ${ARCH.HISTORIC_TOWNHOUSE};
  bool cottage = (vBldSurface.x < 48.0 || vBldSurface.x >= 64.0) &&
    (houseFront || whiteTownHouse && arch == ${ARCH.GENERIC}) &&
    (flags & ${BF.PART | BF.LANDMARK}) == 0 && ((finish & ${PERIOD_FRONT}) == 0 || whiteTownHouse) &&
    !dryStoneSchist && roofline < 11.6 && roofline > 2.2;
  bool limeCottage = cottage && material == ${MAT.PLASTER} && !wantsAtlas && (finish & 256) == 0;
  bool southern = limeCottage && (style == ${STYLE.ALENTEJO_WHITE} || style == ${STYLE.ALGARVE});
  bool volcanic = limeCottage && (style == ${STYLE.MADEIRA} || style == ${STYLE.AZORES}) && !angra;
  bool granite = cottage && (style == ${STYLE.MINHO_GRANITE} || style == ${STYLE.TRAS_OS_MONTES})
    && (limeCottage || material == ${MAT.GRANITE} || material == ${MAT.STONE});
  bool localHouse = southern || volcanic || granite;
  vec3 localStone = volcanic ? vec3(.064,.061,.064) : vec3(.21,.187,.153);
  if (localHouse) {
    float course = floor((v+.04)/.355);
    float joint = bldPeriodicLine((v+.04)/.355,.033,footprint.y/.355);
    float tooth = mod(course,2.0);
    float skirting = southern ? .55+.28*seed : .46;
    float curb = bldLess(abovePavement,skirting,pavementPx);
    float quoin = bldLess(buildingEdge,southern ? .225 : .31+.19*tooth,footprint.x);
    float crown = roofline-v;
    if (southern) {
      localStone = bldSouthernPigment(seed);
      float stripe = bldLine(abovePavement-skirting-.081,.024,pavementPx);
      float cornice = style == ${STYLE.ALGARVE} ? bldPlatibanda(crown,buildingU,footprint) :
        bldLine(crown-.112,.112,footprint.y);
      vec3 limeField = (finish & ${PERIOD_FRONT}) != 0 ? paint : paint*.27+vec3(.676,.647,.585);
      paint = mix(limeField,localStone,max(max(curb,stripe),max(quoin,cornice)));
    } else {
      if (granite) {
        float block = bldPeriodicLine(buildingU/.76+tooth*.48,.019,footprint.x/.76);
        float mortar = max(block,joint);
        float ledge = bldLine(v-groundH+.11,.11,footprint.y)*step(groundH+1.6,roofline);
        // The ashlar atlas already supplies its own joints. Fade these
        // legacy joints only on exposed stone as the atlas takes over.
        float dressed = material == ${MAT.GRANITE} || material == ${MAT.STONE} ? wallMapWeight : 0.0;
        vec3 ashlar = vec3(.39,.347,.284)*(.84+.28*seed)*(1.0-.73*mortar*(1.0-dressed));
        float exposed = !limeCottage || arch == ${ARCH.RURAL_HOUSE} || seed < .47 ? 1.0 :
          bldLess(v,groundH,footprint.y)*step(groundH+1.6,roofline);
        paint = mix(paint,ashlar,exposed);
        curb = max(curb,ledge);
      } else paint = paint*.32+vec3(.627,.617,.594);
      float dressing = max(max(quoin,curb),bldLine(crown-.135,.135,footprint.y));
      paint = mix(paint,localStone*(1.0-.54*joint),dressing);
      if (granite && !regionalRow) wallField *= 1.0-dressing;
    }
    trim = localStone;
  }
  // High finish nibbles 4..6 are the existing pre-1980 apartment code.
  bool postwar = arch == ${ARCH.MODERN_APARTMENT} && vBldSurface.x >= 64.0 && vBldSurface.x < 112.0;
  `,
  windows: `
  bool veranda = postwar && count >= 3.0 && row >= 1.0 && column != floor(count*.5);
  bool enclosedBay = veranda && randomness > .42;
  if (veranda) {
    enclosure = enclosedBay ? 1.0 : 0.0;
    halfSize = enclosedBay ? vec2(.448,.32) : vec2(.314,.317);
    center.y = story-.532;
    frame = vec3(.77,.765,.70);
  }
  `,
  casing: `
  if (localHouse && !shop && !arcade) {
    surround = vec2(southern ? .168 : .19, southern ? .173 : .208)/baySize;
    if (!southern) surround.y += .041/baySize.y;
  }
  if (veranda) surround = vec2(.034,.047);
  `,
  openings: `
  if (localHouse && !shop && !arcade) {
    surroundStone = localStone;
    float head = bldLine((center.y-halfSize.y)*baySize.y-.108,.099,footprint.y);
    surroundStone *= .84+.3*head;
    if (!southern) surroundStone *= 1.0-.38*bldPeriodicLine(v/.355,.026,footprint.y/.355)*(1.0-head);
    if (entry) {
      float boards = bldPeriodicLine(center.x*baySize.x/.154,.056,footprint.x/.154);
      glazing = (southern ? localStone*.61 : vec3(.116,.046,.023))*(1.0-.62*boards);
    }
  }
  if (enclosedBay) {
    float sliders = bldPeriodicLine(center.x/.219,.058,px.x/.219);
    muntin = max(sliders,bldLine(center.y-.148,.014,px.y));
    glazing = mix(glazing,vec3(.065,.139,.174),.58);
  }
  `,
  rails: `
  if (granite && row == 1.0 && (finish & ${PORCH}) == 0 && seed < .7) {
    // Chestnut balcao with a kickboard, turned posts and broad top rail.
    float board = bldPeriodicLine(bay*9.0,.165,px.x*9.0);
    float hand = bldLine(railY-.22,.028,px.y);
    rail = max(board,hand)*bldBox(vec2(center.x,railY-.11),vec2(.457,.137),px)*clearance;
    slab = bldBox(vec2(center.x,railY+.028),vec2(.47,.043),px)*clearance;
    woodenSacada = true;
    trim = vec3(.081,.036,.014);
  }
  if (veranda) {
    float tier = mod(floor(row*.5),2.0);
    float widthStep = .484-.092*tier;
    rail = enclosedBay ? 0.0 : max(bldPeriodicLine(bay*11.0,.114,px.x*11.0),bldLine(story-.352,.024,px.y))*
      bldBox(vec2(fract(bay)-.5,story-.272),vec2(widthStep,.112),px)*clearance;
    slab = bldBox(vec2(fract(bay)-.5,story-.154),vec2(widthStep,.07),px)*clearance;
    frame = vec3(.105,.116,.11);
    trim = tier < .5 ? vec3(.9,.818,.652) : vec3(.244,.325,.326);
  }
  `,
};

