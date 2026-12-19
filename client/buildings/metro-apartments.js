import { ARCH, BF, MAT, ROOF } from '../../shared/enums.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { hash32 } from '../../shared/hash.js';
import { MAIN } from './modern-frontage.js';
import { BELT_PAINT, BELT_RECENT, BELT_SHOP, BELT_WALL } from './regional-roofscapes.js';

const districts = new Map([
  ['1115', 'Amadora'], ['1116', 'Odivelas'], ['1107', 'Loures'], ['1111', 'Sintra'],
  ['1503', 'Almada'], ['1504', 'Barreiro'], ['1510', 'Seixal'], ['1506', 'Moita'],
  ['1304', 'Gondomar'], ['1308', 'Matosinhos'], ['1306', 'Maia'], ['1317', 'Vila Nova de Gaia'],
]);
const districtNames = new Set(districts.values());
const protectedFlags = BF.HISTORIC | BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const apartmentTags = new Set(['apartments', 'residential']);
const rendered = new Set([MAT.PLASTER, MAT.AZULEJO, MAT.CONCRETE]);

// Bits 6..9 are above the ceramic atlas index and below the facade
// families. Keep the whole original word, including district flags.
export const METRO = 512, METRO_MASK = METRO;
export const METRO_PLAIN = 64, METRO_SHOPS = 128, METRO_GARAGE = 256, METRO_MOTIF = 63;
export const METRO_BITS = METRO | METRO_PLAIN | METRO_SHOPS | METRO_GARAGE;

function residentialBlock(b, g) {
  const { tags = {}, caop } = b;
  const f = g.finish;
  if (!caop || !(caop.municipalityCode ? districts.has(caop.municipalityCode) :
      districtNames.has(caop.municipality)) ||
      b.landmark || b.flags & protectedFlags || b.structureKind || b.userData?.synthetic ||
      g.centre || g.location || g.roofOnly || g.roofShape === ROOF.NONE || b.minHeight > .02 ||
      f.variant || f.porto || f.town || f.key !== 'bld.facade' ||
      f.appearance[2] & 0x3c00 || g.area < 80 || g.eave - g.ground < 12.5) return false;
  const levels = b.levels || 0;
  if (levels > 12 || b.height > 43 || !(levels >= 5 || b.height >= 15)) return false;
  const use = tags.building;
  if (use && use !== 'yes' && !apartmentTags.has(use)) return false;
  if (!apartmentTags.has(use) && f.arch !== ARCH.MODERN_APARTMENT) return false;
  if (b.material && !rendered.has(b.material) || f.material === MAT.GLASS || f.material === MAT.METAL ||
      /^(stone|granite|glass|metal|wood|brick)$/i.test(tags['building:material'] ?? '') ||
      tags.historic || !apartmentTags.has(use) && (tags.office || tags.industrial)) return false;
  return true;
}

export function metroApartment(b, g) {
  if (!residentialBlock(b,g)) return false;
  const { tags = {} } = b;
  const year = parseInt(tags.start_date ?? tags['building:start_date'], 10);
  if (Number.isFinite(year)) return year >= 1960 && year < 2000;
  const era = decodeAppearanceCode(b.appearanceCode).appearanceEra ?? b.appearanceEra;
  if (era && era !== '1960-1990' && era !== '1990+') return false;
  if (era === '1960-1990') return true;
  // The merged late-century era also includes new builds. Infer most
  // older stock from its slab plan, with fewer compact footprints.
  const longest = g.ring.reduce((max, a, i) => {
    const c = g.ring[(i + 1) % g.ring.length];
    return Math.max(max, Math.hypot(a[0] - c[0], a[1] - c[1]));
  }, 0);
  const slab = g.area < longest * longest * .46;
  const choice = hash32(g.finish.rawSeed, 0x6d617271) % 100;
  return choice < (era === '1990+' ? slab ? 46 : 23 : slab ? 94 : 78);
}

export function metroBelt(b, g) {
  if (!(b.levels >= 6 && b.levels <= 12) || !residentialBlock(b,g)) return false;
  const tags = b.tags ?? {};
  const year = parseInt(tags.start_date ?? tags['building:start_date'],10);
  if (Number.isFinite(year)) return year >= 2000 ? 'recent' : year >= 1960 && 'older';
  const era = decodeAppearanceCode(b.appearanceCode).appearanceEra ?? b.appearanceEra;
  if (era && era !== '1960-1990' && era !== '1990+') return false;
  // The merged 1990+ era also covers recent stock. Limit the inference
  // to the long, narrow slabs for which the source contains storeys.
  if (era === '1990+') {
    const longest = Math.max(...g.ring.map((p,i)=>{
      const q = g.ring[(i+1)%g.ring.length];
      return (p[0]-q[0])**2+(p[1]-q[1])**2;
    }));
    return g.area < longest*.53 ? 'older' : 'recent';
  }
  return 'older';
}

export function metroBeltWall(plan, a, u, surface, appearance, finish, wall) {
  if (u === 0) plan.street = plan.front && a[0]===plan.front.a[0] && a[1]===plan.front.a[1];
  const plain = plan.allowPastel && surface === MAT.PLASTER && finish === 0 &&
    (appearance & 256) === 0 && (wall & 7) === 0;
  return BELT_WALL | (plan.recent ? BELT_RECENT : 0) | (plain ? BELT_PAINT : 0) |
    (plain && plan.street && plan.use === METRO_SHOPS ? BELT_SHOP : 0);
}

export function metroWallCode(plan, a, u, surface, appearance, finish, wall) {
  if (u === 0) {
    const {front} = plan;
    plan.street = front && a[0] === front.a[0] && a[1] === front.a[1];
  }
  const plain = plan.allowPastel && surface === MAT.PLASTER && finish === 0 &&
    (appearance & 256) === 0 && (wall & 7) === 0;
  // A new street opening can cover stone even when all original colour
  // attributes survive. Reserve new openings for undecorated plaster.
  const use = plain && plan.street ? plan.use : 0;
  return finish | METRO | (plain ? METRO_PLAIN : 0) | use;
}

export function metroFront(building, geometry, edges, shops) {
  const f = geometry.finish;
  const front = edges.find(edge => edge.kind > 0);
  const retail = front && (shops ||
    front.kind === MAIN && geometry.area >= 180 && f.seed < .57);
  const use = retail ? METRO_SHOPS :
    front?.len >= 7 && !shops ? METRO_GARAGE : 0;
  const rgb = [f.color >> 16 & 255, f.color >> 8 & 255, f.color & 255];
  const high = Math.max(...rgb), low = Math.min(...rgb);
  const tags = building.tags ?? {};
  const allowPastel = !building.material && !f.explicitColor && f.material === MAT.PLASTER &&
    !tags['building:material'] && !tags['building:colour'] && !tags['building:color'] &&
    !tags.colour && !tags.color &&
    low >= 175 && high - low <= 25;
  return { front, use, allowPastel, street: false };
}

// Variants share the pre-existing lift lid. Their maximum heights stay
// inside the roof equipment envelopes already used by the four variants.
export function metroRoofCost(seed) {
  const variant = (seed >>> 6) % 4;
  if (variant === 1) return (seed >>> 13) % 5 === 0 ? 36 : 40;
  return variant === 3 ? 36 : 16;
}

export function metroRoof(site, z, variant, seed, add, face, box) {
  const {x, y, ux, uy, width, depth} = site;
  const metal = 0x929996, dark = 0x353c3e;
  const point = (u, v, h) => [x + ux * u - uy * v, y + uy * u + ux * v, z + h];
  const block = (m, u, v, h, w, d, rise, color, caps = 1) => {
    const [a,b,c] = point(u, v, h);
    box(m, a,b,c,ux,uy,w,d,rise,color,caps);
  };
  const tank = (m, u, v, h, r) => {
    const rim = Array.from({length:6}, (_, i) =>
      point(u + r*Math.cos(i*Math.PI/3), v + r*Math.sin(i*Math.PI/3), h));
    face(m, rim, 0x3f515e);
    for (let i=0; i<rim.length; i++) {
      const a = rim[i], b = rim[(i+1)%rim.length];
      face(m, [[a[0],a[1],z], [b[0],b[1],z], b, a], 0x344653);
    }
  };
  const radius = Math.min(1.70, depth * .46);
  if (variant === 0) return add(16, m => tank(m, .09*width, 0, 1.82, radius));
  if (variant === 2) return add(16, m => tank(m, 0, 0, 1.35, radius));
  if (variant === 1) {
    const mast = .16 * width, dish = (seed >>> 13) % 5 === 0;
    return add(dish ? 36 : 40, m => {
      block(m, mast, 0, -.015, .44, .44, 4.115, dark);
      if (dish) {
        // A shallow dished surface with a matching reverse. Its centre
        // intersects the mast and angle bracket.
        const centre = point(mast, -.085, 2.67);
        const rim = Array.from({length:8}, (_, i) => {
          const a = i*Math.PI/4;
          return point(mast+.59*Math.cos(a), -.24+.32*Math.sin(a), 2.67+.55*Math.sin(a));
        });
        for (let i=0; i<rim.length; i++) {
          const a=rim[i], b=rim[(i+1)%rim.length];
          face(m, [centre,a,b], metal);
          face(m, [centre,b,a], dark);
        }
      } else {
        block(m, mast, 0, 3.76, width*.56, .26, .24, dark);
      }
      block(m, -mast, 0, -.015, .28, .28, 2.375, dark);
      if (!dish) block(m, -mast, 0, 2.035, .24, depth*.65, .25, metal);
    });
  }
  return add(36, m => {
    // Two supported aerials at different angles. The larger one reads
    // in the oblique aerial views while staying below the old peak.
    const side = .24 * width;
    for (const sign of [-1, 1]) {
      const u = sign * side;
      block(m, u, 0, -.015, .23, .23, 1.005, dark, 0);
    }
    block(m, -.62*side, 0, .81, .61*width, .27, .27, dark);
    block(m, side, 0, .78, .29, depth*.76, .24, metal);
  });
}

export const metroGLSL = {
  material: `
  int metroWord=int(vBldAppearance.z+.5);
  bool metro=(metroWord & ${METRO_MASK})==${METRO};
  bool metroPlain=metro && (metroWord & ${METRO_PLAIN})!=0;
  bool metroShop=metro && (metroWord & ${METRO_SHOPS})!=0;
  bool metroGarage=metro && (metroWord & ${METRO_GARAGE})!=0;
  `,
  paint: `
  if (metroPlain && !wantsAtlas && material==${MAT.PLASTER}) {
    float wash=fract(seed*17.513+.173);
    vec3 pastel=wash<.2 ? vec3(.914,.845,.711) :
      wash<.4 ? vec3(.827,.654,.593) :
      wash<.6 ? vec3(.875,.719,.458) :
      wash<.8 ? vec3(.661,.756,.607) : vec3(.64,.735,.786);
    if (fract(seed*23.811+.351)<.2) {
      float grout=max(bldFineRepeat(u/.175,.048,footprint.x/.175,.36),
        bldFineRepeat(v/.175,.048,footprint.y/.175,.36));
      float tile=bldPeriodicLine(v/.35,.21,footprint.y/.35);
      pastel=mix(pastel*.80,pastel,tile);
      pastel=mix(pastel,vec3(.667,.647,.60),grout);
    }
    // Quoins, cornices and the original ground-floor finish are applied
    // independently. Only the formerly plain upper wall takes new paint.
    paint=mix(paint,pastel,bldLess(groundH,v,footprint.y));
  }
  `,
  weather: `
  if (metro) {
    float edgeDamp=.41+.13*sin(u*.89+seed*17.)+.08*sin(u*2.15);
    float damp=(1.-smoothstep(.035,edgeDamp,max(0.,abovePavement)));
    paint*=1.-damp*(.32+.09*sin(u*.72+seed*19.));
  }
  `,
  windows: `
  float metroPhase=fract(randomness*11.37+row*.38197);
  float metroSpan=fract(randomness*7.319+row*.1741);
  vec3 metroMetal=metroSpan<.33 ? vec3(.914,.902,.831) :
    metroSpan<.62 ? vec3(.31,.248,.18) : vec3(.657,.691,.689);
  if ((metro && row>0.5 || beltWall && row>0.5) && !entry && !shop) {
    // Keep stair shafts on the original band grid where one exists.
    float slot=belt ? mod(column,stackSize) :
      mod(column+floor(seed*3.),3.0+step(.57,seed));
    bool landing=slot<.5 && count>=3.0;
    float widthMix = beltWall ? fract(seed*11.014+.39) : .5;
    loggia=!landing && (slot<(beltRecent || beltWall && widthMix<.29 ? 1.5 : 2.5) || metroPhase>.61);
    infilled=loggia && metroPhase>(beltRecent ? .83 : beltWall ? .29+.39*widthMix : seed<.52 ? .44 : .57);
    enclosure=infilled ? 1.0 : 0.0;
    float shift=loggia ? (metroSpan-.5)*.081 : 0.0;
    float bottom=infilled ? .17 : loggia ? .207 : .27+.07*metroSpan;
    float top=infilled ? .81+.09*metroPhase : landing ? .83 : .77+.056*metroPhase;
    center=vec2(fract(bay)-.5-shift,story-.5*(bottom+top));
    halfSize=vec2(landing ? .118 : infilled ? .325+.12*metroSpan :
      loggia ? .248+.058*metroSpan : .198+.039*metroSpan,.5*(top-bottom));
    if (infilled) frame=metroMetal;
  }
  `,
  openings: `
  if ((metro && row>0.5 || beltWall && row>0.5) && !entry && !shop) {
    if (infilled) {
      float leaves=2.0+floor(metroSpan*3.0);
      float leaf=halfSize.x*2.0/leaves;
      float posts=bldPeriodicLine((center.x+halfSize.x)/leaf,.065,px.x/leaf);
      float fanlight=bldLine(center.y-halfSize.y*.64,.025,px.y);
      float bottom=bldLess(story,.288+.047*metroSpan,px.y);
      muntin=max(max(posts,fanlight),bottom);
      float reflection=.64+.25*sin(2.6*center.y+12.*metroSpan)+.11*metroPhase;
      glazing=mix(vec3(.041,.114,.135),vec3(.16,.29,.327),reflection);
    }
    shutter=0.0;
    if (!infilled && metroPhase>(beltRecent ? .36 : .12)) {
      float bottom=halfSize.y-mix(.024,1.88*halfSize.y,metroPhase);
      roller=bldLess(bottom,center.y,px.y);
      float ribs=bldFineRepeat(v/.064,.096,footprint.y/.064,.32);
      slattedColor=mix(vec3(.61,.532,.421),vec3(.95,.922,.823),metroSpan)*(1.-.23*ribs);
    } else roller=0.0;
  }
  `,
  rails: `
  if ((metro || beltWall) && !belt && loggia && !infilled) {
    float guard=bldBox(vec2(center.x,story-.272),vec2(.416,.128),px)*clearance;
    float bar=bldLine(story-.378,.024,px.y);
    rail=guard*max(bar,bldPeriodicLine(bay*9.,.133,px.x*9.));
    slab=bldBox(vec2(center.x,story-.13),vec2(.432,.041),px)*clearance;
  }
  `,
  details: `
  if (metro) {
    if (row>0.5 && !entry && !shop) {
      #ifndef BLD_STREET_SURFACE
      float below=-(center.y+halfSize.y)*baySize.y;
      float drip=bldLess(.035,below,footprint.y)*(1.-smoothstep(.14,.46+.32*metroSpan,below));
      float xMetres=center.x*width;
      float sill=halfSize.x*width;
      float stain=max(bldLine(xMetres-sill*.76,.062+.049*metroSpan,footprint.x),
        .56*bldLine(xMetres+sill*.55,.079,footprint.x));
      result.color*=1.-.38*drip*stain*step(.40,metroPhase)*clearance;
      #endif
      if (!infilled) {
        float boxY=halfSize.y+.093/baySize.y;
        float boxHalf=.086/baySize.y;
        float widthHalf=halfSize.x+.068/width;
        float hood=bldBox(vec2(center.x,center.y-boxY),vec2(widthHalf,boxHalf),px)*clearance;
        float lip=bldLine(center.y-boxY+boxHalf*.81,.021/baySize.y,px.y);
        result.color=mix(result.color,metroMetal*(.74-.34*lip)*bldNightAlbedo(uNight),hood);
        result.glazing*=1.-hood;
      }
      // Laundry is seen only on a subset of open loggias and service bays.
      float laundry=fract(randomness*31.41+row*.2719+column*.618);
      if (!infilled && laundry<(loggia ? .333333 : .085)) {
        float x=fract(bay)-.5;
        float rack=loggia ? .48 : .331;
        float broad=loggia ? .447 : .27;
        float sag=.037*max(0.,1.-(x/broad)*(x/broad));
        float cord=bldLine(story-rack+sag,.015,px.y)*
          bldLine(x,broad,px.x);
        float upright=bldLine(abs(x)-broad+.016,.011,px.x)*
          bldLine(story-rack+.03,.045,px.y);
        float slotWidth=.5*broad;
        float peg=clamp(floor((x+broad)/slotWidth),0.,3.);
        float arrangement=fract(metroPhase*14.23+metroSpan*2.71);
        float first=floor(4.*arrangement);
        float second=mod(first+1.+floor(fract(9.47*arrangement)*3.),4.);
        float third=mod(first+1.,4.);
        if (third==second) third=mod(first+2.,4.);
        bool occupied=peg==first || (peg==second && arrangement>.39) ||
          (peg==third && arrangement>.93 && loggia);
        float jitter=fract(arrangement*17.73+peg*.616)-.5;
        float panel=(peg-1.5+.125*jitter)*slotWidth;
        float garment=fract(5.77*arrangement+.431*peg);
        float lengthMix=fract(8.27*arrangement+.617*peg);
        float hang=.037*max(0.,1.-(panel/broad)*(panel/broad));
        float hem=(rack-hang-story)*baySize.y+.018;
        vec2 cloth=vec2((x-panel)*width,hem);
        float maxSpan=.46*slotWidth*width;
        float garmentMask=0.;
        if (occupied) {
          if (garment<.28) {
            // A shirt has short sleeves, a tapered body and a small neck.
            float span=min(.28,maxSpan);
            float length=.385+.21*lengthMix;
            float torso=bldBox(cloth-vec2(0.,length*.5),vec2(span*.64,length*.5),footprint);
            float sleeves=bldBox(cloth-vec2(0.,.11),vec2(span,.098),footprint);
            float neck=bldBox(cloth-vec2(0.,.017),vec2(span*.24,.048),footprint);
            garmentMask=max(torso,sleeves)*(1.-neck);
          } else if (garment<.52) {
            // A short waistband joins two trouser legs.
            float span=min(.235,maxSpan);
            float length=.56+.25*lengthMix;
            float waist=bldBox(cloth-vec2(0.,.12),vec2(span,.12),footprint);
            float legs=bldBox(vec2(abs(cloth.x)-span*.53,cloth.y-length*.5),
              vec2(span*.394,length*.5),footprint);
            garmentMask=max(waist,legs);
          } else {
            bool sheet=garment>.81;
            float span=maxSpan*(sheet ? .99 : .62+.24*lengthMix);
            float length=sheet ? .65+.21*lengthMix : .29+.24*lengthMix;
            garmentMask=bldBox(cloth-vec2(0.,length*.5),vec2(span,length*.5),footprint);
          }
        }
        float dye=fract(arrangement*19.317+peg*.382);
        vec3 fabric=dye<.43 ? vec3(.93,.91,.847) :
          dye<.6 ? vec3(.58,.725,.833) :
          dye<.74 ? vec3(.805,.673,.632) :
          dye<.88 ? vec3(.676,.765,.626) :
          dye<.94 ? vec3(.081,.278,.491) : vec3(.643,.192,.177);
        fabric*=.82+.18*bldFineRepeat(cloth.x/.121,.235,footprint.x/.121,.51);
        float resolve=bldVisibility(max(px.x,px.y),.27)*clearance;
        result.color=mix(result.color,vec3(.47,.481,.452)*bldNightAlbedo(uNight),max(cord,upright)*resolve);
        result.color=mix(result.color,fabric*bldNightAlbedo(uNight),garmentMask*resolve);
        result.glazing*=1.-max(max(cord,upright),garmentMask)*resolve;
      }
    } else if (metroGarage && access && !entry && !shop && isGround>.5 && count>1.5 &&
              column==(entranceColumn<count*.5 ? count-1. : 0.) && wallWidth>6.8 && headroom>1.9) {
      float height=min(2.43,headroom);
      vec2 p=vec2(center.x*width,v-threshold-.5*height);
      vec2 span=vec2(min(width*.442,1.65),height*.5);
      float casing=bldBox(p,span+.11,footprint)*clearance;
      float door=bldBox(p,span,footprint)*clearance;
      float ribs=bldPeriodicLine(v/.19,.106,footprint.y/.19);
      vec3 plate=seed<.4 ? vec3(.31,.256,.212) : vec3(.521,.528,.503);
      result.color=mix(result.color,trim*.57*bldNightAlbedo(uNight),casing);
      result.color=mix(result.color,plate*(.91-.33*ribs)*bldNightAlbedo(uNight),door);
      result.glazing*=1.-casing;
    }
  }
  `,
};
