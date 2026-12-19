import { ARCH, BF, LC, MAT, PT, STYLE } from '../../shared/enums.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { wallPoint } from './vernacular-details.js';

// Unused aFinish words after the northern fronts. Odd words select
// shop-bearing street edges. All eight are opaque render surfaces.
export const RENDER = 54, RECENT = 56, POSTWAR = 58, MUTED = 60;

// Group visible older apartment owners by municipality within the tile.
// A stable seed ranking keeps the quota independent of source order.
export function limitAccents(plans, meshes) {
  const groups = new Map();
  for (const plan of plans) {
    if (!plan.walls?.length) continue;
    const key = plan.building.caop?.municipalityCode ?? plan.building.caop?.municipality;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(plan);
  }
  for (const group of groups.values()) {
    const rare = group.filter(p=>p.accent < .085);
    rare.sort((a,b)=>a.accent-b.accent || a.building.id-b.building.id);
    for (const p of rare.slice(Math.floor(group.length/7))) {
      const words=meshes.get(p.geometry.finish.key).attrs.aFinish.array;
      for(let j=0;j<p.walls.length;j+=2) for(let i=p.walls[j];i<p.walls[j+1];i++)
        if ((words[i]&254)===RENDER) words[i]=MUTED+(words[i]&1);
    }
  }
}
// The undated age classifier already partitions the seed range. Use
// separate phases for the substrate and for the rare terracotta trim.
export const renderPhase = [17.513,.173], accentPhase = [29.137,.13];
const municipalities = new Map([
  ['1111','Sintra'],['1115','Amadora'],['1116','Odivelas'],['1107','Loures'],
  ['1503','Almada'],['1510','Seixal'],['1504','Barreiro'],['1306','Maia'],
  ['1315','Valongo'],['1304','Gondomar'],['1317','Vila Nova de Gaia'],
  ['1308','Matosinhos'],['0303','Braga'],['0308','Guimarães'],
]);
const names = new Set(municipalities.values());
const coast = new Set(['Matosinhos','Vila Nova de Gaia']);

export function beltFinish(b,g,env,era) {
  const f=g.finish;
  if (env.detail!==1 || f.arch!==ARCH.MODERN_APARTMENT || f.material===MAT.GLASS ||
      b.levels<4 || b.levels>12 || g.area< 90 || g.eave-g.ground<10 ||
      b.flags&(BF.HISTORIC|BF.PART|BF.LANDMARK) || b.landmark || g.centre ||
      env.centreStyles.has(f.style) && f.town) return;
  const tags=b.tags??{};
  if (tags.building && !['apartments','residential','yes','mixed_use'].includes(tags.building)) return;
  const year=parseInt(tags.start_date,10);
  if (year<1950) return;
  const municipality=municipalities.get(b.caop?.municipalityCode) ?? b.caop?.municipality;
  // Keep the existing street codes on records of unknown provenance.
  const lisbon = municipality==='Lisboa' || b.caop?.municipalityCode==='1106' || names.has(municipality);
  if (lisbon && (f.style===STYLE.LISBOA_MODERN || f.style===STYLE.LISBOA_AVENIDAS) && era===0) return POSTWAR;
  if (!names.has(municipality) || b.levels<6 || g.area<115 || g.eave-g.ground<15) return;
  if (coast.has(municipality)) {
    const parish=b.caop?.freguesia??'';
    if (/Perafita|Leça da Palmeira|Canidelo|Madalena|Valadares|Arcozelo|São Félix da Marinha/i.test(parish) ||
        env.tile.landcover?.cls.includes(LC.SEA)) return;
  }
  if (Number.isFinite(year)) return year>=2000 ? RECENT : RENDER;
  const vintage=b.appearanceCode ? decodeAppearanceCode(b.appearanceCode)?.appearanceEra : b.appearanceEra;
  if (vintage && vintage!=='1990+') return RENDER;
  // The v10 sample rarely has dates. A broad, compact plan is more
  // likely to be recent than a long narrow slab. Never change its age tag.
  const longest=g.ring.reduce((max,p,i)=>{
    const q=g.ring[(i+1)%g.ring.length];
    return Math.max(max,Math.hypot(p[0]-q[0],p[1]-q[1]));
  },0);
  const compact=g.area>longest*longest*.53;
  return f.seed<(vintage==='1990+' ? .72 : compact ? .43 : .15) ? RECENT : RENDER;
}

// Project a short pitched awning above a shop bay beside the lobby.
// Leave POI frontages to decor, which knows each named shop's precise site.
export function shopCanopy(plan,edge,grid,env,add,face) {
  const {geometry:g}=plan;
  if (!edge.shop || plan.distance>250 || grid.first<2.8 || edge.len<7) return;
  const count=Math.round(edge.len/grid.bay);
  const lobby=Math.floor(count*(.34+g.finish.seed*.32));
  const bay=lobby>0 ? lobby-1 : lobby+1;
  const x=(bay+.5)*grid.bay;
  const width=Math.min(grid.bay*.48,2.18);
  if (width<.85 || x+width>=edge.len || x-width<=0) return;
  const [u,v]=wallPoint(edge,x,0);
  if (env.tile.points?.some(p=>(p.kind===PT.POI_SHOP || p.kind===PT.POI_FOOD) &&
      Math.hypot(p.x-u,p.y-v)<6)) return;
  const top=g.ground+grid.first-.26;
  for (const s of [x-width,x,x+width]) {
    const [a,b]=wallPoint(edge,s,.93);
    if (top-(env.sampleSynthetic?.(a,b)??g.ground)<2.57) return;
  }
  const tone=[0x963c2b,0x195055,0x1e4165,0xa76b27][g.finish.rawSeed&3];
  const p=(s,d,h)=>wallPoint(edge,x+s*width,d,top-h);
  // Folded front and closed sides. Back is embedded 4 cm into the wall.
  add(10,m=>{
    const a=p(-1,-.04,0),b=p(1,-.04,0),c=p(1,.95,.27),d=p(-1,.95,.27);
    const e=p(-1,-.04,.16),f=p(1,-.04,.16),h=p(1,.95,.43),i=p(-1,.95,.43);
    face(m,[d,c,b,a],tone);
    face(m,[i,h,c,d],tone);
    face(m,[e,f,h,i],0x473b32);
    face(m,[e,i,d,a],tone);
    face(m,[h,f,b,c],tone);
  });
}


// Preserve the existing room hash, night emission, depth bias and party
// masks. Balustrade glass is painted in this same opaque fragment.
export const beltGLSL = {
  material: `
  bool belt = material >= ${RENDER} && material <= ${MUTED+1};
  bool neutralBelt = (material & 254) == ${MUTED} || (material & 254) == ${POSTWAR};
  bool lightRender = belt && (material & 254) == ${RECENT};
  bool steppedBlock = belt && (material & 254) == ${POSTWAR};
  bool retailEdge = belt && (material & 1) != 0;
  if (belt) material = ${MAT.PLASTER};
  `,
  paint: `
  bool barraHouse = style == ${STYLE.ALENTEJO_WHITE} && material == ${MAT.PLASTER} &&
    (arch == ${ARCH.DETACHED_HOUSE} || arch == ${ARCH.TERRACED_HOUSE} ||
     arch == ${ARCH.RURAL_HOUSE} || arch == ${ARCH.HISTORIC_TOWNHOUSE} || periodFront) &&
    (roofline < 11.6 || periodFront) && !wantsAtlas && (finish & 256) == 0;
  if (barraHouse) {
    // One pigment per building, even where an elevation has several plot bays.
    float tint = fract(vBldIdentity.z*17.513+.173);
    trim = tint<.51 ? vec3(.835,.479,.054) : tint<.925 ? vec3(.042,.142,.402) :
      tint<.973 ? vec3(.314,.327,.341) : vec3(.371,.069,.049);
    float baseBar = bldLess(abovePavement,.49+.13*tint,pavementPx);
    float endBar = bldLess(buildingEdge,.125,footprint.x);
    vec3 limeCoat = vec3(.968,.949,.894)*(.96+.04*seed);
    paint = mix(limeCoat,trim,max(baseBar,endBar));
    paint *= 1.0-.17*bldLine(v-roofline+.14,.053,footprint.y);
  }
  float stackSize = steppedBlock ? 3.0 : 3.0+floor(fract(seed*13.71)*3.0);
  vec3 colourBand = !neutralBelt && fract(seed*${accentPhase[0]}+${accentPhase[1]})<.085 ? vec3(.514,.183,.092) :
    seed<.32 ? vec3(.40,.454,.43) : seed<.66 ? vec3(.554,.442,.361) : vec3(.425,.437,.46);
  if (belt) {
    float slots = max(1.0,floor(wallWidth/max(vBldGrid.z,1.0)+.5));
    float spacing = wallWidth/slots;
    float seq = u/spacing;
    // Accent selected stair landings only. Short frontages and some
    // entire blocks have continuous pale render between window stacks.
    float run = floor(seq/stackSize);
    float accent = step(.38,fract(seed*7.31+run*.618))*step(4.0,slots);
    float shaft = bldLess(mod(seq,stackSize),1.0,footprint.x/spacing)*accent;
    float unitY = (v-groundH)/max(.3,vBldGrid.x);
    float floorPx = footprint.y/max(.3,vBldGrid.x);
    // Decouple wall colour from the seed thresholds used to infer age.
    float wash = fract(seed*${renderPhase[0]}+${renderPhase[1]});
    vec3 ivory = lightRender || wash>.81 ? vec3(.937,.923,.872) :
      wash<.24 ? vec3(.853,.752,.603) : wash<.50 ? vec3(.906,.842,.703) :
      wash<.63 ? vec3(.887,.729,.689) : vec3(.752,.756,.736);
    if (suburban > 0.0) ivory = mix(ivory,paint,.78);
    #ifdef BLD_STREET_SURFACE
      if (steppedBlock) ivory=mix(ivory,max(ivory,vec3(.75,.735,.697)),.30);
    #endif
    if (lightRender) colourBand = mix(colourBand,vec3(.177,.214,.234),.73);
    float stripe = bldPeriodicLine(unitY-.049,.084,floorPx);
    vec3 body = mix(ivory,colourBand,.086*mod(run,2.0));
    body = mix(body,colourBand,shaft);
    body = mix(body,mix(colourBand,ivory,.52),stripe*(1.0-shaft));
    #ifdef BLD_STREET_SURFACE
      float soffitGain=steppedBlock ? .29 : .44;
      if (steppedBlock) body=mix(body,ivory*.95,.30*stripe*(1.0-shaft));
    #else
      const float soffitGain=.44;
    #endif
    body *= 1.0-soffitGain*bldPeriodicLine(unitY+.097,.051,floorPx);
    float upperWall = bldLess(groundH-.12,v,footprint.y);
    vec3 base = seed<.54 ? vec3(.355,.33,.287)*bldBrick(vBldMetres,vec2(.78,.365),footprint) :
      vec3(.255,.294,.306)*(1.0-.43*max(bldPeriodicLine(u/.18,.046,footprint.x/.18),
        bldPeriodicLine(v/.18,.046,footprint.y/.18)));
    paint = mix(base,body,upperWall);
    if (retailEdge) paint = mix(paint,colourBand,bldLine(v-groundH+.397,.323,footprint.y));
    paint = mix(paint,ivory,bldLine(v-roofline+.131,.131,footprint.y));
    trim = ivory;
  }
  `,
  shop: `
  if (retailEdge || metroShop) shop = access && isGround>.5 && headroom>1.55 && !entranceBay;
  `,
  windows: `
  bool loggia = false;
  bool infilled = false;
  if (belt && (!metro || row < .5) && !shop && !entry) {
    float slot = mod(column,stackSize);
    bool landing = slot<.5 && count>=3.0;
    loggia = row>=1.0 && !landing && (slot<2.5 || steppedBlock);
    infilled = loggia && !lightRender && randomness>(steppedBlock ? .30 : .48);
    enclosure = infilled ? 1.0 : 0.0;
    center = vec2(fract(bay)-.5,story-(loggia ? .509 : .562));
    halfSize = landing ? vec2(.117,.303) : infilled ? vec2(.442,.35) :
      loggia ? vec2(.298,.353) : vec2(.192+.04*step(.45,randomness),.228);
    frame = lightRender ? vec3(.073,.092,.103) : vec3(.84,.801,.717);
  }
  `,
  casing: `
  if (barraHouse && !shop && !arcade) surround = vec2(.084,.093)/baySize;
  if (belt && !shop && !entry) surround = vec2(.101,.136)/baySize;
  `,
  openings: `
  if (barraHouse && !shop && !arcade) surroundStone=trim;
  if (belt && loggia) {
    surroundStone = vec3(.124,.103,.08);
    if (infilled) {
      // Aluminium sliding leaves and a high fanlight across the whole bay.
      muntin = max(bldPeriodicLine(center.x/.212,.076,px.x/.212),bldLine(center.y-.139,.026,px.y));
      glazing = mix(glazing,vec3(.063,.188,.243),.79);
      #ifdef BLD_STREET_SURFACE
        if (steppedBlock) {
          float leafWidth=.212*width;
          float post=bldFineRepeat(center.x/.212,.035/leafWidth,footprint.x/leafWidth,.46);
          float header=bldLine(center.y-.139,.031/baySize.y,px.y);
          float inner=bldBox(center,max(vec2(.001),halfSize-vec2(.045,.044)/baySize),px);
          muntin=max(max(post,header),(1.0-inner)*.87);
          frame=mix(frame,vec3(.93,.925,.89),.55);
        }
      #endif
    }
  }
  `,
  rails: `
  if (belt) {
    float pair = mod(floor(row*.5),2.0);
    float extent = steppedBlock ? .488-.107*pair : .458;
    float section = bldBox(vec2(center.x,story-.268),vec2(extent,.143),px)*clearance;
    float handrail = bldLine(story-.387,.025,px.y);
    rail = 0.0;
    slab = 0.0;
    if (loggia) {
      slab = bldBox(vec2(center.x,story-.116),vec2(extent,.073),px)*clearance;
      trim = steppedBlock && pair>.5 ? colourBand : vec3(.956,.897,.767);
      #ifdef BLD_STREET_SURFACE
        if (steppedBlock) trim=mix(trim,vec3(.86,.835,.775),.26);
      #endif
      if (lightRender) {
        result.color = mix(result.color,vec3(.076,.205,.251),section*.86);
        rail = section*max(handrail,bldLine(abs(center.x)-.425,.012,px.x));
      } else if (!infilled) {
        rail = section*max(handrail,bldPeriodicLine(bay*9.0,.142,px.x*9.0));
      } else {
        result.color = mix(result.color,colourBand,bldLine(story-.235,.064,px.y)*section);
      }
    }
    aperture *= 1.0-max(slab,infilled ? section*bldLine(story-.235,.064,px.y) : 0.0);
    frame = vec3(.108,.158,.158);
  }
  `,
};
