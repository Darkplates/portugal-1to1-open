import { ARCH, BF, MAT, STYLE } from '../../shared/enums.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { islandTownAt } from './island-towns.js';
import { PORCH } from './house-details.js';

// High bits of the local motif word. The ceramic atlas index occupies
// the low bits and is decoded separately before the texture lookup.
export const DISTRICT = 0x8000, KEEP_COLOUR = 0x4000;
const centres = new Set(['Guarda','Bragança','Santarém','Tomar','Barcelos','Viana do Castelo']);
const municipalities = new Set(['4203','4301','4701','4205','3103','3104']);
const names = new Set(['Ponta Delgada','Angra do Heroísmo','Horta','Ribeira Grande','Funchal','Machico']);
const residential = new Set([ARCH.GENERIC,ARCH.HISTORIC_TOWNHOUSE,ARCH.DETACHED_HOUSE,
  ARCH.TERRACED_HOUSE,ARCH.RURAL_HOUSE,ARCH.ART_DECO_APARTMENT]);

export function districtFinish(b,g,tile) {
  const f=g.finish;
  const island=f.style===STYLE.AZORES || f.style===STYLE.MADEIRA;
  if (!island && f.style!==STYLE.EVORA_HISTORIC && !centres.has(g.location?.centre.name.split(',')[0])) return false;
  const quinta=f.variant==='funchal-quinta';
  if ((!residential.has(f.arch) && !quinta) || b.landmark || f.schist || f.modern ||
      b.flags&(BF.LANDMARK|BF.PART|BF.OUTLINE_HAS_PARTS|BF.UNDERGROUND) ||
      f.variant && !quinta && f.variant!=='sao-miguel-chimney' ||
      b.minHeight>.02 || !(b.levels>=1 && b.levels<=4) || g.area<18 ||
      g.area>(quinta?1100:535) || g.eave-g.ground<2.2 ||
      f.material===MAT.GLASS || f.material===MAT.METAL) return false;
  const tags=b.tags??{};
  if (tags.building && !['yes','house','residential','terrace','detached','apartments','mixed_use','villa'].includes(tags.building))
    return false;
  if (island) {
    if (!municipalities.has(b.caop?.municipalityCode) && !names.has(b.caop?.municipality)) return false;
    if (b.caop?.municipalityCode==='4203' || b.caop?.municipality==='Ponta Delgada') {
      const e=tile.originX+g.ring.reduce((s,p)=>s+p[0],0)/g.ring.length;
      const n=tile.originY+g.ring.reduce((s,p)=>s+p[1],0)/g.ring.length;
      if (islandTownAt(tile.zone,e,n)) return false;
    }
  } else {
    const year=parseInt(tags.start_date,10);
    const era=decodeAppearanceCode(b.appearanceCode).appearanceEra??b.appearanceEra;
    if (Number.isFinite(year) ? year>=1950 : era==='1960-1990' || era==='1990+') return false;
  }
  if (/^(azulejos?|tiles?|ceramic_tiles)$/i.test(tags['building:material'])) {
    f.material=MAT.AZULEJO;
    f.appearance[1]|=256;
  }
  f.appearance[2]|=DISTRICT;
  if (f.explicitColor || f.material===MAT.AZULEJO || f.appearance[3]) f.appearance[2]|=KEEP_COLOUR;
  // Retain the original slope, fixture sockets and the recorded roof paint.
  if (island && g.pitch && !f.slate && !tags['roof:material'] && f.roof?.covering!=='thatch')
    f.clay=[0xac5135,0xc96b48,0xb34f35,0xd38759][(f.rawSeed>>>9)&3];
  return true;
}

export const districtGLSL = {
  paint: `
  bool district = (motifWord & ${DISTRICT}) != 0;
  bool atlantic = style == ${STYLE.MADEIRA} || style == ${STYLE.AZORES};
  bool quintaWall = style == ${STYLE.MADEIRA};
  bool whiteTown = style == ${STYLE.EVORA_HISTORIC};
  bool riverside = style == ${STYLE.OESTE_RIBATEJO};
  vec3 localTrim = trim;
  if (district) {
    vec3 basalt = mix(vec3(.051,.049,.048),vec3(.143,.136,.128),seed);
    vec3 ochre = seed<.74 ? vec3(.638,.26,.034) : vec3(.026,.118,.292);
    vec3 granite = mix(vec3(.137,.131,.124),vec3(.31,.296,.26),seed);
    localTrim = atlantic ? basalt : whiteTown ? ochre :
      riverside ? vec3(.735,.646,.498) : granite;
    if ((motifWord & ${KEEP_COLOUR}) == 0 && !masonry && !wantsAtlas) {
      vec3 limewash = vec3(.959,.935,.863);
      if (quintaWall) limewash = seed<.32 ? vec3(.921,.69,.427) : vec3(.956,.87,.741);
      if (riverside) limewash = seed<.36 ? vec3(.85,.592,.311) :
        seed<.64 ? vec3(.848,.588,.505) : vec3(.905,.811,.659);
      paint = mix(paint,limewash,atlantic || whiteTown || riverside ? .88 : .43);
    }
    float joint = bldPeriodicLine(v/.385,.023,footprint.y/.385);
    float course = mod(floor(v/.385),2.0);
    float corner = bldLess(edge,whiteTown ? .282 : .322+.159*course,footprint.x);
    float foundation = bldLess(abovePavement,whiteTown ? .94 : .65,pavementPx);
    float lintel = bldLine(v-groundH+.126,.117,footprint.y)*step(groundH+1.6,roofline);
    float frieze = bldLine(v-roofline+.282,.187,footprint.y);
    float fillet = bldLine(v-roofline+.575,.043,footprint.y);
    vec3 ashlar = whiteTown ? ochre : localTrim*(1.0-.52*joint);
    paint = mix(paint,ashlar,corner);
    paint = mix(paint,whiteTown ? ochre :
      localTrim*bldBrick(vBldMetres,vec2(.73,.362),footprint),foundation);
    paint = mix(paint,localTrim,max(lintel,max(frieze,fillet)));
    paint *= 1.0-.52*bldLine(v-roofline+.476,.054,footprint.y);
    paint = mix(paint,quintaWall ? vec3(.41,.107,.041) : vec3(.894,.814,.663),
      bldLine(v-roofline+.074,.076,footprint.y));
    trim = localTrim;
    if (atlantic) shutterColor = quintaWall ? vec3(.021,.116,.085) :
      seed<.39 ? vec3(.018,.096,.156) : vec3(.155,.037,.023);
  }`,
  casing: `
  if (district && !arcade && !shop && !angra)
    surround = max(surround,vec2(.192,.211)/baySize);`,
  openings: `
  if (district && !arcade && !shop) {
    vec2 gap=(abs(center)-halfSize)*baySize;
    float bead=bldLine(max(gap.x,gap.y)-.122,.023,max(footprint.x,footprint.y));
    surroundStone=localTrim*(1.0+.61*bead);
    float hood=bldBox(vec2(center.x*width,(center.y-halfSize.y)*baySize.y-.216),
      vec2(halfSize.x*width+.284,.097),footprint);
    paint=mix(paint,localTrim,hood*clearance);
    if (atlantic) {
      frame=vec3(.909,.871,.779);
      if (entry) {
        float panels=bldPeriodicLine(center.x/.089,.068,px.x/.089);
        glazing=shutterColor*(1.0-.49*panels);
        muntin=0.0;
      }
    }
  }`,
  rails: `
  if (district && atlantic && row==1.0 && !shop && (finish & ${PORCH})==0 && randomness>.35) {
    float span=min(halfSize.x+.13,.45);
    vec2 p=vec2(center.x*width,railY*baySize.y);
    float guard=bldBox(p-vec2(0,.428),vec2(span*width,.436),footprint)*clearance;
    float barsLocal=bldFineRepeat(p.x/.144,.103,footprint.x/.144,.31);
    rail=guard*max(barsLocal,bldLine(p.y-.806,.044,footprint.y));
    slab=clearance*bldBox(p+vec2(0,.083),vec2(span*width+.09,.10),footprint);
    trim=quintaWall ? vec3(.878,.765,.592) : localTrim;
    frame=vec3(.092,.087,.081);
  }`,
};

