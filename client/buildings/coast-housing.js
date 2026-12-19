import { ARCH, BF, MAT, ROOF } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { TOWN_BAY_FINISH } from './appearance.js';
import { isConvex } from './polygon.js';
import { MAIN } from './modern-frontage.js';
import { offsetContour } from './roofs.js';
import { RECENT, RENDER, POSTWAR } from './suburban-belts.js';

// Local motif bits 10..13. Keep the low atlas index and district flags.
export const FAMILY = 1024, SHORE = 1, CERAMIC = 2, NINETIES = 4, MILLENNIUM = 5, RECENT_GLASS = 6;
const ports = new Set(['101102','131322','131628','110906','101407','151102','081003']);
const cottages = new Set([ARCH.GENERIC,ARCH.TERRACED_HOUSE,ARCH.DETACHED_HOUSE,
  ARCH.RURAL_HOUSE,ARCH.HISTORIC_TOWNHOUSE]);
const protectedFlags = BF.LANDMARK | BF.PART | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;

export function housingFamily(b,g) {
  const f=g.finish, tags=b.tags??{}, code=b.caop?.parishCode;
  if (!b.caop || b.landmark || b.flags&protectedFlags || b.minHeight>.02 ||
      f.explicitColor || f.appearance[2]>=FAMILY || f.schist || f.porto || f.fabric ||
      f.material===MAT.GLASS || f.material===MAT.METAL || b.structureKind ||
      tags['building:colour'] || tags['building:color'] ||
      /^(stone|granite|glass|metal|wood|brick)$/i.test(tags['building:material']) ||
      g.area<19 || g.eave-g.ground<2.2 || g.roofShape===ROOF.NONE ||
      tags.building && !['yes','house','residential','terrace','detached','apartments','mixed_use'].includes(tags.building))
    return 0;
  const year=parseInt(tags.start_date,10);
  const choice=hash32(f.rawSeed,0x61707473)%100;
  if (b.levels>=1 && b.levels<=2 && cottages.has(f.arch) && ports.has(code) &&
      g.area<=185 && !g.holes.length && !(year>=2000) && (!f.variant || f.variant==='olhao-terrace')) {
    if (b.material && ![MAT.PLASTER,MAT.AZULEJO].includes(b.material)) return 0;
    const tiled=b.material===MAT.AZULEJO || /^(azulejos?|tiles?|ceramic_tiles)$/i.test(tags['building:material']);
    return tiled || !b.material && (code==='131322'||code==='131628') && choice<61 ? CERAMIC : SHORE;
  }
  if (b.levels<4 || b.levels>16 || g.area<95 || g.eave-g.ground<10 || b.flags&BF.HISTORIC ||
      g.centre || f.variant || f.belt===POSTWAR || b.material===MAT.AZULEJO ||
      !(f.arch===ARCH.MODERN_APARTMENT || f.arch===ARCH.CONTEMPORARY &&
        ['residential','apartments','mixed_use'].includes(tags.building))) return 0;
  if (Number.isFinite(year)) return year<1990 || year>2020 ? 0 :
    year<2000 ? NINETIES : year<2010 ? MILLENNIUM : RECENT_GLASS;
  const era=decodeAppearanceCode(b.appearanceCode).appearanceEra??b.appearanceEra;
  if (era && era!=='1990+' || !era && (f.belt===RENDER || g.modern?.generation===0)) return 0;
  if (!era && !f.belt && g.roofShape!==ROOF.FLAT && choice<65) return 0;
  return f.belt===RECENT ? (choice<55 ? MILLENNIUM : RECENT_GLASS) :
    choice<46 ? NINETIES : choice<81 ? MILLENNIUM : RECENT_GLASS;
}

export function dressHousing(b,g,allowStep) {
  const kind=housingFamily(b,g);
  if (!kind) return;
  const f=g.finish;
  f.appearance[2]|=kind*FAMILY;
  if (kind<NINETIES) {
    if (kind===CERAMIC && /^(azulejos?|tiles?|ceramic_tiles)$/i.test(b.tags?.['building:material'])) {
      f.material=MAT.AZULEJO;
      f.appearance[1]|=256;
    }
    f.appearance[1]|=TOWN_BAY_FINISH;
    return;
  }
  f.estate=kind;
  f.belt=kind===NINETIES ? RENDER : RECENT;
  if (g.modern?.edges) {
    const front=g.modern.edges.find(e=>e.kind>0);
    if (front && (g.modern.shops || front.kind===MAIN && g.area>255 && f.seed<.48)) front.shop=true;
  }
  if (!allowStep || g.pitch || g.roofShape!==ROOF.FLAT || g.holes.length || g.ring.length!==4 ||
      !isConvex(g.ring) || g.area<145 || f.floor<2.45 || f.floor>4.1 ||
      b.tags?.['roof:height'] || b.tags?.['roof:levels'] || b.roofHeight>.02 ||
      hash32(f.rawSeed,0x73746570)%100 >= [22,52,81][kind-NINETIES]) return;
  const inner=offsetContour(g.ring,kind===RECENT_GLASS ? 1.65 : 1.22);
  if (!inner || inner.some(([x,y],i)=>Math.hypot(x-inner[(i+1)%4][0],y-inner[(i+1)%4][1])<5)) return;
  g.penthouse=inner;
  f.appearance[2]|=8*FAMILY;
}

export const coastGLSL = {
  paint: `
  int family = (motifWord >> 10) & 15;
  bool insetFloor = family >= 12 && family <= 14;
  if (insetFloor) family-=8;
  bool fishing = family == 1 || family == 2;
  bool estate = family >= 4 && family <= 6;
  vec3 boatPaint = seed<.52 ? vec3(.022,.151,.426) :
    seed<.8 ? vec3(.827,.396,.028) : vec3(.023,.246,.151);
  if (fishing) {
    vec3 limewall = vec3(.969,.95,.886)*(.95+.05*seed);
    if (family==2) {
      if (wantsAtlas || material == ${MAT.AZULEJO}) limewall=paint;
      else {
        vec2 cell = vBldMetres/.153;
        vec2 dd = footprint/.153;
        vec3 pigment = seed<.6 ? vec3(.031,.158,.321) : vec3(.045,.236,.241);
        float net = max(bldFineRepeat(cell.x+cell.y,.136,dd.x+dd.y,.41),
                        bldFineRepeat(cell.x-cell.y,.136,dd.x+dd.y,.41));
        float joint=max(bldPeriodicLine(cell.x,.038,dd.x),bldPeriodicLine(cell.y,.038,dd.y));
        limewall=mix(mix(limewall,pigment,.31+.57*net),vec3(.858,.842,.765),joint);
      }
    }
    trim=family==2 ? vec3(.94,.91,.816) : boatPaint;
    float curb=bldLess(abovePavement,.42+.19*seed,pavementPx);
    float pier=bldLess(edge,.094,footprint.x);
    paint=mix(limewall,boatPaint,max(curb,pier));
    paint=mix(paint,trim,bldLine(v-roofline+.176,.083,footprint.y));
    paint*=1.0-.38*bldLine(v-roofline+.303,.053,footprint.y);
    shutterColor=boatPaint;
  }
  if (estate) {
    vec3 render=family==4 ? mix(vec3(.842,.733,.59),vec3(.945,.855,.759),seed) :
      family==5 ? mix(vec3(.793,.787,.728),vec3(.94,.909,.828),seed) :
      mix(vec3(.865,.871,.86),vec3(.973,.961,.926),seed);
    vec3 reveal=family==4 ? vec3(.427,.316,.25) :
      family==5 ? vec3(.298,.337,.343) : vec3(.125,.153,.177);
    float floorY=(v-groundH)/storeyH;
    float dy=footprint.y/storeyH;
    float beltShade=bldPeriodicLine(floorY+.076,.062,dy);
    float lobby=bldLess(v,groundH,footprint.y);
    float pier=bldLess(edge,family==6?.41:.215,footprint.x);
    paint=mix(render,reveal,pier*.76);
    paint*=1.0-.33*beltShade;
    paint=mix(paint,mix(reveal,render,.22)*bldBrick(vBldMetres,vec2(.91,.423),footprint),lobby);
    trim=render;
    if (retailEdge) {
      float fasciaBand=bldLine(v-groundH+.336,.322,footprint.y);
      paint=mix(paint,reveal*.57,fasciaBand);
      paint=mix(paint,render,bldLine(v-groundH+.594,.035,footprint.y));
    }
  }`,
  windows: `
  if (fishing && !entry && !shop && !arcade) {
    halfSize=vec2(min(.246,.581/width),.248);
    center.y=story-.557;
    frame=vec3(.891,.876,.813);
  }
  if (estate && retailEdge && (shop || entry)) {
    float head=min(groundH-.71,roofline-.3);
    float foot=min(head-.4,threshold+.045);
    center.y=(v-.5*(head+foot))/groundH;
    halfSize=vec2(entry?.208:.451,.5*(head-foot)/groundH);
  }`,
  casing: `
  if (fishing && !arcade) surround=vec2(.115,.131)/baySize;
  if (estate && retailEdge && isGround>.5) surround=vec2(.062,.065)/baySize;`,
  openings: `
  if (fishing && !arcade) {
    surroundStone=trim;
    if (entry) {
      vec2 panel=center/max(halfSize,vec2(.001));
      float grooves=bldPeriodicLine(panel.x*4.0,.052,px.x*4.0/halfSize.x);
      glazing=boatPaint*(1.0-.48*grooves);
      glazing=mix(glazing,vec3(.039,.079,.095),bldLess(.644,panel.y,px.y/halfSize.y));
      muntin=bldLine(panel.y-.64,.042,px.y/halfSize.y);
    }
  }`,
  rails: `
  if (estate && loggia && !infilled) {
    float extent=family==4?.383:.467;
    float pane=bldBox(vec2(center.x,story-.272),vec2(extent,.145),px)*clearance;
    float post=bldLine(abs(center.x)-extent+.018,.015,px.x);
    float bar=bldLine(story-.393,.024,px.y);
    bool glassGuard=family==6 || (family==5 && seed>.46);
    rail=pane*max(bar,glassGuard ? post : bldPeriodicLine(bay*11.0,.157,px.x*11.0));
    if (glassGuard) {
      vec3 glassTone=mix(vec3(.049,.139,.194),vec3(.17,.335,.384),seed);
      result.color=mix(result.color,glassTone,pane);
    }
    frame=family==4 ? vec3(.169,.173,.166) : vec3(.087,.113,.132);
  }`,
};
