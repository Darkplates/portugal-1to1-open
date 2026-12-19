import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';

export const HOME = Object.freeze({granite:1, maison:2, inland:3, monte:4, algarve:5, azores:6, lime:7});
const houses = new Set([ARCH.DETACHED_HOUSE,ARCH.TERRACED_HOUSE,ARCH.RURAL_HOUSE,ARCH.HISTORIC_TOWNHOUSE,ARCH.GENERIC]);
const protectedFlags = BF.PART | BF.LANDMARK | BF.HISTORIC | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND | BF.HAS_SHOPS;
const northern = new Set([STYLE.MINHO_GRANITE,STYLE.PORTO_MODERN]);
const interior = new Set([STYLE.TRAS_OS_MONTES,STYLE.BEIRA_GRANITE,STYLE.BEIRA_SCHIST]);
const colours = [
  [],
  [0x9d9586,0xa99f8d,0x918b82,0xb3a99a],
  [0xe3ccaa,0xd4ded8,0xe3d5bb,0xb8c9cd],
  [0x89887e,0x9b9485,0xa49c8b,0x948a79],
  [0xf8f2df,0xfff9eb,0xf5eddc],
  [0xfffbef,0xfcf7e8,0xfef5de],
  [0xf7f4e9,0xfaf8ef,0xf0eee5],
  [0xf8ead1,0xf1dfbb,0xfaf2df,0xeed4a7],
];

export function regionalHomeSurface(building,geometry,zone) {
  const {finish:f,area,centre,holes,roofShape,eave,ground}=geometry;
  const {style,arch}=f;
  const tags=building.tags ?? {};
  const material=f.suburbanSubstrate ?? f.material;
  if (!houses.has(arch) || building.flags & protectedFlags || building.landmark || building.heritage ||
      tags.wikidata || (tags.historic && tags.historic!=='no') || (tags.heritage && tags.heritage!=='no') ||
      tags.shop || tags.amenity || building.structureKind || building.userData?.synthetic || centre ||
      holes?.length || roofShape===ROOF.NONE || area<24 || area>600 || eave-ground<2.1 ||
      !(building.levels>=1 && building.levels<=3) || building.minHeight>.02 ||
      f.rowPaint || f.variant==='santana-thatch' || f.variant==='terceira-imperio' ||
      f.porto || f.protectedCeramic || f.appearance?.[3]&7 ||
      [MAT.AZULEJO,MAT.GLASS,MAT.METAL,MAT.WOOD].includes(material) ||
      building.material===MAT.AZULEJO || building.material===MAT.GLASS ||
      Number.isInteger(building.facadeColor) && building.facadeColor>=0 ||
      tags['building:colour'] || tags['building:color'] || tags.colour || tags.color) return;
  const kind=tags.building;
  if (kind && !/^(yes|house|detached|semidetached_house|terrace|residential|farm|farmhouse|villa|cottage)$/i.test(kind))
    return;
  if (arch===ARCH.GENERIC && !kind && (building.levels>2 || area>310)) return;
  const seed=hash32(building.id ?? f.rawSeed,0x686f6d65);
  const year=parseInt(tags.start_date,10);
  const stone=[MAT.GRANITE,MAT.SCHIST,MAT.STONE,MAT.BASALT].includes(building.material);
  const fixed=Boolean(building.material || tags['building:material']);
  let family;
  if (northern.has(style) && zone===ZONE.MAINLAND) {
    const later=(Number.isFinite(year) ? year>=1970 && year<2000 : building.appearanceEra==='1960-1990' ||
      building.appearanceEra!=='1930-1960' && building.appearanceEra!=='1880-1930' && (seed&7)<2);
    family=!fixed && later && arch!==ARCH.RURAL_HOUSE && building.levels===2 && area>=65 ? HOME.maison : HOME.granite;
  } else if (interior.has(style) && zone===ZONE.MAINLAND) family=HOME.inland;
  else if (style===STYLE.ALENTEJO_WHITE && zone===ZONE.MAINLAND) {
    const elongated=geometry.ring.some(([x,y],i)=>{
      const [a,b]=geometry.ring[(i+1)%geometry.ring.length];
      return (x-a)**2+(y-b)**2>=1.35*area;
    });
    const monte=f.farm===7 || building.levels===1 && elongated && area>=65 &&
      (arch===ARCH.RURAL_HOUSE || /^(monte|herdade)\b/i.test(building.name ?? tags.name ?? '') ||
        /^farm/.test(kind ?? ''));
    family=monte ? HOME.monte : HOME.lime;
  } else if (style===STYLE.ALGARVE && zone===ZONE.MAINLAND) family=HOME.algarve;
  else if (style===STYLE.AZORES && [ZONE.AZORES_W,ZONE.AZORES_C,ZONE.AZORES_E].includes(zone)) family=HOME.azores;
  else if (style===STYLE.MADEIRA && zone===ZONE.MADEIRA) family=HOME.lime;
  else if (zone===ZONE.MAINLAND && building.caop?.municipalityCode==='1512') family=HOME.lime;
  if (!family || fixed && !stone && building.material!==MAT.PLASTER) return;
  if (stone && family!==HOME.granite && family!==HOME.inland) return;
  const paints=colours[family];
  return {family,color:fixed || family===HOME.inland && material===MAT.SCHIST ? undefined : paints[(seed>>>8)%paints.length]};
}

export const regionalHomeGLSL = `
vec3 bldHomePigment(int family,float seed) {
  if (family==4) return seed<.62 ? vec3(.76,.44,.060) : vec3(.069,.19,.40);
  if (family==5) return seed<.62 ? vec3(.12,.31,.53) : vec3(.74,.52,.17);
  if (family==6) return vec3(.035,.037,.041);
  if (family==7) return vec3(.48,.318,.156);
  if (family==2) return mix(vec3(.39,.38,.35),vec3(.53,.49,.42),seed);
  return mix(vec3(.36,.34,.30),vec3(.49,.46,.39),seed);
}

vec3 bldHomeEnvelope(vec3 paint,int family,vec2 p,vec2 px,float grade,float roof,float width,float ground,float seed,bool contrast) {
  vec3 trim=bldHomePigment(family,seed);
  float height=family==4 ? .71+.15*seed : family==5 ? .47+.10*seed : family==6 ? .82 :
    family==7 ? .48 : family==2 ? max(.85,ground-.16) : .59;
  float base=bldLess(grade,height,px.y);
  float azoresWidth=.29+.18*mod(floor(grade/.34),2.0);
  float corner=bldLess(min(p.x,width-p.x),family==6 ? azoresWidth : family==5 ? .11 : .17,px.x);
  float fascia=bldLine(roof-p.y-(family==5 ? .34 : .18),family==5 ? .20 : .095,px.y);
  if (family<=3 && base>.001) {
    float course=bldFineRepeat(p.y/.29,.044,px.y/.29,.29);
    float head=bldFineRepeat(p.x/.55+fract(floor(p.y/.29)*.5),.03,px.x/.55,.26);
    trim*=1.0-.26*max(course,head);
  }
  if (family==2 && !contrast) {
    float joints=max(bldFineRepeat(p.x/.16,.059,px.x/.16,.31),bldFineRepeat(p.y/.16,.059,px.y/.16,.31));
    paint=mix(paint,paint*(1.0-.19*joints),1.0-base);
  }
  if (family==6 && max(base,corner)>.001) {
    float joint=bldPeriodicLine(grade/.34,.043,px.y/.34);
    trim*=1.0+.81*joint;
  }
  float edging=max(base,corner*(family==4 ? .13 : family==6 ? 1.0 : .69));
  vec3 body=mix(paint,trim,edging*(family<=3 ? .85 : .94));
  if (family==5) {
    float horizontal=bldLine(roof-p.y-.53,.055,px.y);
    return mix(body,trim,max(fascia*.59,horizontal*.83));
  }
  return mix(body,paint*(family==6 ? .79 : 1.11),fascia*.77);
}
`;
