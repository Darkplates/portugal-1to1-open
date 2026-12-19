import { ARCH, BF, MAT, STYLE, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { modernVernacularEra, yearFromStartDate } from '../../shared/style-data.js';
import { PORTO_BALCONY, PORTO_WALL } from './porto.js';
import { MIN_TWO_TOWN_BAYS } from './town-roofs.js';

// The facade profile rows occupy seven bits. The next three record the
// historic frontage, below the estate and shop-display flags.
export const STREET_PERIOD_SHIFT = 7;
export const STREET_PERIOD_MASK = 7 << STREET_PERIOD_SHIFT;
export const STREET_PERIOD = Object.freeze({
  townhouse:1, tiles:2, granite:3, timber:4, algarve:5, paintedAlgarve:6, projectedTimber:7,
});
const { townhouse, tiles, granite, timber, algarve, paintedAlgarve, projectedTimber } = STREET_PERIOD;
export const OVAR_TILE_METRES = .14;

const districts = [
  ['0115',-8.6248,40.8584,390,townhouse,68],
  ['0105',-8.6537,40.6413,345,townhouse,49],
  ['1312',-8.6130,41.1418,390,townhouse,41],
  ['1312',-8.5995,41.1487,490,townhouse,48],
  ['1106',-9.1324,38.7171,320,townhouse,34],
  ['1106',-9.1285,38.7110,315,townhouse,12],
  ['0308',-8.2931,41.4428,335,timber,0],
  ['0303',-8.4270,41.5503,315,granite,0],
  ['1823',-7.9122,40.6603,315,granite,0],
  ['1607',-8.5838,41.7672,230,granite,0],
  ['0814',-7.6505,37.1263,335,algarve,0],
  ['0810',-7.8424,37.0253,420,algarve,0],
].map(([municipality,lon,lat,radius,kind,ceramic])=>{
  const [east,north]=project(ZONE.MAINLAND,lon,lat);
  return {municipality,east,north,radius,kind,ceramic};
});

const homes = new Set([ARCH.GENERIC,ARCH.HISTORIC_TOWNHOUSE,ARCH.TERRACED_HOUSE,ARCH.DETACHED_HOUSE,
  ARCH.POMBALINE_BLOCK,ARCH.ART_DECO_APARTMENT]);
const wallMaterials = new Set([MAT.AUTO,MAT.PLASTER,MAT.AZULEJO,MAT.GRANITE,MAT.LIMESTONE,MAT.STONE]);
const protectedFlags = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;

export function historicStreetContext(tile) {
  if (tile.zone!==ZONE.MAINLAND || (tile.level ?? 0)!==0) return;
  const {originX,originY,size}=tile;
  const nearby=districts.filter(({east,north,radius})=>east+radius>=originX && east-radius<=originX+size &&
    north+radius>=originY && north-radius<=originY+size);
  if (!nearby.length) return;
  return (building,geometry)=>historicStreetKind(building,geometry,tile,nearby);
}

export function historicStreetKind(building,geometry,tile,nearby=districts) {
  const {finish:f,ring,area,era,min}=geometry;
  const tags=building.tags ?? {};
  const year=yearFromStartDate(tags.start_date ?? tags['building:start_date']);
  const ordinary=homes.has(f.arch) && (homes.has(building.archetype) || year!==null && year<1930);
  if (tile.zone!==ZONE.MAINLAND || !ordinary || f.key!=='bld.facade' || f.utility || f.modern || f.estate ||
      f.metro || f.fabric || f.village || f.schist || f.farm || f.coastalTown ||
      !(area>=16 && area<=420) || !(building.levels>=1 && building.levels<=5) || min>.02 ||
      building.structureKind || building.userData?.synthetic || building.landmark || building.heritage ||
      building.flags & protectedFlags || tags.wikidata || tags.historic && tags.historic!=='no' ||
      tags.heritage && tags.heritage!=='no' || tags.amenity || tags.office ||
      (tags.building && !/^(yes|house|residential|detached|semidetached_house|terrace|apartments|mixed_use)$/i.test(tags.building)) ||
      year>=1950 || modernVernacularEra(era) || modernVernacularEra(building.appearanceEra) ||
      !wallMaterials.has(f.material) || building.material!=null && !wallMaterials.has(building.material)) return 0;
  if (geometry.holes?.length && area>220) return 0;
  if (f.variant && !['lisbon-azulejo','porto-townhouse','aveiro-nouveau','olhao-terrace'].includes(f.variant)) return 0;
  let x=0,y=0;
  for (const [e,n] of ring) { x+=e; y+=n; }
  x=tile.originX+x/ring.length; y=tile.originY+y/ring.length;
  const code=building.caop?.municipalityCode;
  let best,nearest=Infinity;
  for (const district of nearby) {
    if (code && code!==district.municipality) continue;
    const distance=(x-district.east)**2+(y-district.north)**2;
    if (distance<district.radius**2 && distance<nearest) { best=district; nearest=distance; }
  }
  if (!best) return 0;
  const material=tags['building:material'];
  const paint=f.explicitColor || building.facadeColor>=0 ||
    tags['building:colour'] || tags['building:color'] || tags.colour || tags.color;
  if (best.kind===algarve && (paint || material || building.material>MAT.PLASTER)) return paintedAlgarve;
  if (best.kind!==townhouse) return best.kind;
  if (building.material===MAT.AZULEJO || f.material===MAT.AZULEJO ||
      /^(azulejos?|tiles?|ceramic_tiles)$/i.test(material ?? '')) return tiles;
  if (!paint && !material && !building.material &&
      (f.variant==='lisbon-azulejo' || f.variant==='aveiro-nouveau')) return tiles;
  const eligibleTile=!paint && !material && !building.material &&
    f.material===MAT.PLASTER && !(f.appearance[3]&7);
  return eligibleTile && (year===null || year>=1800) &&
    hash32(building.id ?? f.rawSeed,0x617a756c)%100<best.ceramic ? tiles : townhouse;
}

export function historicSlabPlan(front,finish,geometry,building,street) {
  const { ground,eave }=geometry;
  if (!front || finish.historicStreet>=algarve || finish.porto || finish.balcony ||
      front.len<2.6 || front.len>=MIN_TWO_TOWN_BAYS || !(finish.floor>=2.1) ||
      building.levels<2 || front.eyeDistance>32) return [];
  const count=Math.max(1,Math.round(front.len/Math.max(1,finish.bay)));
  const bay=front.len/count;
  const width=Math.min(bay*.73,1.66);
  const slabs=[];
  for (let row=1; row<building.levels; row++) {
    const z=ground+finish.ground+(row-1)*finish.floor+.016;
    if (z+1.74>eave || z<ground+2.35) break;
    const occupied=street.partyRanges(front,z,building,.52);
    for (let column=0; column<count; column++) {
      const u=(column+.5)*bay;
      if (occupied.some(([a,b])=>b>u-width*.5 && a<u+width*.5)) continue;
      slabs.push({u,z,width});
    }
  }
  return slabs;
}

export const historicStreetGLSL = {
  seed: `
  int historicStreet = (profileWord >> ${STREET_PERIOD_SHIFT}) & 7;
  bool historicGranite = historicStreet == ${granite} || historicStreet == ${timber} || historicStreet == ${projectedTimber};
  bool historicTimber = historicStreet == ${timber} || historicStreet == ${projectedTimber};
  bool historicLime = historicStreet == ${algarve} || historicStreet == ${paintedAlgarve};
  bool historicWall = historicStreet != 0 && (!porto || portoFront);
  vec3 historicStone = historicGranite || porto ? vec3(.38,.343,.285) :
    historicLime ? vec3(.53,.415,.265) : vec3(.71,.631,.49);
  `,
  paint: `
  if (historicWall) {
    if (historicStreet == ${tiles} && style == ${STYLE.CENTRO_LITORAL}) {
      vec2 cell = vBldMetres / ${OVAR_TILE_METRES};
      vec2 px = footprint / ${OVAR_TILE_METRES};
      vec2 centre = abs(fract(cell)-.5);
      float grout = max(bldLine(centre.x-.5,.047,px.x),bldLine(centre.y-.5,.047,px.y));
      float motif = bldLine(centre.x+centre.y-.235,.077,px.x+px.y);
      vec3 ceramic = mix(vec3(.78,.82,.78),vec3(.11,.29,.49),motif*.79);
      ceramic = mix(ceramic,vec3(.57,.64,.65),grout);
      ceramic = mix(vec3(.59,.68,.71),ceramic,bldVisibility(max(px.x,px.y),.52));
      paint = mix(paint,ceramic,bldLess(.41,abovePavement,pavementPx)*bldLess(v,roofline-.74,footprint.y));
      wallField *= .20;
    } else if (historicStreet == ${tiles} && !(wantsAtlas && (wall & 7) == 1) && !rowCeramic && material != ${MAT.AZULEJO}) {
      vec3 ceramic = bldAzulejo(vec3(.738,.804,.79),vBldMetres,style,seed,footprint);
      paint = mix(paint,ceramic,bldLess(.41,abovePavement,pavementPx)*bldLess(v,roofline-.74,footprint.y));
      wallField *= .20;
    }
    if (historicGranite && v < groundH - .12 + footprint.y) {
      float ashlar = bldBrick(vBldMetres,vec2(.72,.344),footprint);
      float groundCourse = bldLess(v,groundH-.12,footprint.y);
      paint = mix(paint,historicStone*ashlar,groundCourse);
      wallField *= 1.0-groundCourse*.89;
    }
    if (historicStreet == ${algarve} && !wantsAtlas && !rowCeramic && material == ${MAT.PLASTER}) {
      float panel = bldLess(.71,abovePavement,pavementPx) * bldLess(v,roofline-.74,footprint.y);
      paint = mix(paint,mix(paint,vec3(.943,.913,.827),.77),panel);
      float ornament = bldPlatibanda(roofline-v,buildingU,footprint);
      paint = mix(paint,trim,ornament*.72);
    }
    float cornice = bldLine(roofline-v-.17,.13,footprint.y);
    float shadow = bldLine(roofline-v-.36,.062,footprint.y);
    paint = mix(paint*.98,historicStone*1.14,cornice);
    paint *= 1.0-.52*shadow;
    wallField *= 1.0-max(cornice,shadow);
  }`,
  size: `
  bool historicFrench = historicWall && !historicLime && !shop && !entry &&
    row>.5 && v<roofline && !arcade;
  if (historicFrench) {
    float sill = porto ? ${PORTO_BALCONY.sill} :
      historicStreet == ${projectedTimber} && row == 1.0 ? .23 : .16 / baySize.y;
    float lintel = min(.86,max(.61,(roofline-groundH)/baySize.y-row+1.0-.20/baySize.y));
    halfSize.x = clamp(halfSize.x,.33/width,.56/width);
    halfSize.y = .5*(lintel-sill);
    center.y = story-.5*(lintel+sill);
  }`,
  casing: `
  if (historicWall && !shop && !arcade)
    surround=max(surround,(entry ? vec2(.205,.221) : vec2(.146,.164))/baySize);
  `,
  shutters: `
  float historicShutterCover = 0.0;
  bool variedHistoricShutters = historicFrench &&
    (style == ${STYLE.AVEIRO_NOUVEAU} || style == ${STYLE.LISBOA_ALFAMA_MOURARIA});
  if (variedHistoricShutters) {
    float state = fract(randomness*5.31+.381966*row+.618034*column);
    float hue = fract(randomness*7.42 + seed*3.1);
    slattedColor = hue < .28 ? vec3(.10,.25,.13) :
      hue < .47 ? vec3(.72,.72,.64) : vec3(.23,.125,.061);
    float leaf = min(.29/width,max(0.,.49-halfSize.x-surround.x)*.5);
    shutter = bldBox(vec2(abs(center.x)-halfSize.x-surround.x-leaf,center.y),
      vec2(leaf,halfSize.y),px)*step(.013,leaf)*step(.57,state);
    historicShutterCover = state < .24 ? 1.0 : state < .57 ? bldLess(center.x,0.,px.x) : 0.0;
    roller=0.;
  } else if (historicFrench && randomness>.13 && v<roofline-.32) {
    float leaf = min(.235/width,max(0.,.48-halfSize.x-surround.x)*.5);
    shutter = max(shutter,bldBox(vec2(abs(center.x)-halfSize.x-surround.x-leaf,center.y),
      vec2(leaf,halfSize.y),px)*step(.013,leaf));
    slattedColor = seed < .46 ? vec3(.105,.058,.031) : seed < .76 ? vec3(.063,.14,.088) : vec3(.12,.092,.057);
    roller=0.;
  }`,
  openings: `
  if (historicWall && !shop && !arcade) {
    surroundStone = historicStone;
    if (historicFrench) frame = vec3(.24,.182,.123);
    if (entry && aperture > 0.0) {
      vec2 d = center / max(halfSize,vec2(.001));
      vec2 dp = px / max(halfSize,vec2(.001));
      float transom = bldLess(.61,d.y,dp.y);
      float spoke = bldLine(d.x,.045,dp.x) +
        bldLine(abs(d.x)-(.52-.28*d.y),.042,dp.x);
      vec3 timberDoor = seed < .56 ? vec3(.16,.080,.035) : vec3(.051,.114,.071);
      float leaf = bldLine(d.x,.030,dp.x);
      float panel = bldBox(vec2(abs(d.x)-.51,abs(d.y+.28)-.36),vec2(.325,.188),dp);
      glazing = mix(timberDoor*(.72+.39*panel)*(1.-.52*leaf),
        mix(vec3(.137,.194,.206),timberDoor*.48,clamp(spoke,0.,1.)),transom);
      frame = timberDoor;
      muntin = bldLine(d.y-.61,.049,dp.y);
    }
  }
  if (variedHistoricShutters && aperture > 0.) {
    if (historicShutterCover < .5 && fract(randomness*10.83) > .67) {
      float fabric = bldLess(halfSize.x*.42,abs(center.x),px.x) *
        bldLess(-halfSize.y*.24,center.y,px.y);
      glazing = mix(glazing,vec3(.52,.46,.36),fabric*.62);
    }
    glazing = mix(glazing,slattedColor,historicShutterCover);
    frame = mix(frame,slattedColor*.64,historicShutterCover);
    muntin = max(muntin*(1.-historicShutterCover),
      historicShutterCover*bldLine(center.x,.018,px.x));
  }`,
  rails: `
  if (historicFrench) {
    rail = 0.0;
    slab = 0.0;
    bool projected = row == 1.0 && (historicStreet == ${projectedTimber} ||
      porto && (wall & ${PORTO_WALL.balcony}) != 0 && ((wall & ${PORTO_WALL.running}) != 0 || entranceBay));
    if (!projected) {
      bool wood = historicTimber && seed < .77;
      vec2 metres = vec2(center.x*width,railY*baySize.y);
      float extent = min(.46*width,halfSize.x*width+(wood ? .37 : .23));
      if (abs(metres.x) < extent+.074+footprint.x) {
        if (metres.y > -.315-footprint.y && metres.y < .01+footprint.y) {
          slab = bldBox(metres+vec2(0.,.099),vec2(extent+.071,.091),footprint)*clearance;
          result.color *= 1.-.46*bldBox(metres+vec2(0.,.224),vec2(extent+.074,.087),footprint)*clearance;
        }
        float coverage = bldBox(metres-vec2(0.,.454),vec2(extent,.444),footprint)*clearance;
        if (coverage > 0.0) {
          float pitch = wood ? .17 : .135;
          float pickets = bldFineRepeat(metres.x/pitch,wood ? .22 : .103,footprint.x/pitch,.29);
          float bars = max(pickets,max(bldLine(metres.y-.855,wood ? .051 : .036,footprint.y),
            bldLine(metres.y-.135,wood ? .045 : .022,footprint.y)));
          if (!wood && abs(metres.y-.43) < .14+footprint.y) {
            vec2 turn = vec2((fract(metres.x/.31)-.5)*.31,metres.y-.43);
            bars = max(bars,bldFineLine(length(turn)-.110,.022,max(footprint.x,footprint.y)));
          }
          rail = bars*coverage;
        }
      }
    }
  }`,
};
