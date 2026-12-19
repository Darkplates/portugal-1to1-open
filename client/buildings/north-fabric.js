import { VILLAGE, STREET } from './village-houses.js';
import { ARCH, BF, LC, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { historicCentreAt } from '../../shared/style-data.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { frontageIndex } from './modern-frontage.js';
import { minhoEdges } from './minho.js';
import { exteriorRunClear, wallPoint } from './vernacular-details.js';
import { ROOF_SURFACE } from './appearance.js';
import { PORCH } from './house-details.js';

// CAOP municipality codes. Historic areas are excluded separately.
const district = new Set(['1310','1309','1305','1303','1311','1314','0308']);
const names = new Set(['Paredes','Paços de Ferreira','Lousada','Felgueiras','Penafiel','Santo Tirso','Guimarães']);
const industrial = new Set(['industrial','warehouse','commercial','retail']);
const homes = new Set([ARCH.GENERIC,ARCH.DETACHED_HOUSE,ARCH.RURAL_HOUSE,ARCH.TERRACED_HOUSE]);
const inside = b => district.has(b.caop?.municipalityCode) || names.has(b.caop?.municipality);

function graniteHouse(b) {
  if (!homes.has(b.archetype) && b.archetype!==ARCH.MODERN_APARTMENT) return false;
  const wall=b.tags?.['building:material'];
  if (wall==='stone' || wall==='granite' || b.material===MAT.GRANITE || b.material===MAT.STONE) return true;
  if (wall || b.material || b.tags?.['building:colour']) return false;
  const year=parseInt(b.tags?.start_date,10);
  if (Number.isFinite(year)) return year<1950;
  const era=decodeAppearanceCode(b.appearanceCode).appearanceEra ?? b.appearanceEra;
  if (era==='1960-1990' || era==='1990+') return false;
  return ['pre-1755','1755-1880','1880-1930'].includes(era) || b.archetype===ARCH.RURAL_HOUSE ||
    (b.userData?.synthetic && b.levels===1 && b.style===STYLE.MINHO_GRANITE);
}

// Finish nibble 3 is free between utility (1,2) and modern (4..12).
export const WORKS = 48, SHOWROOM = 50, VILLA = 52, FLATS = 53;

function classify(env,b) {
  const { tile, centreStyles, centres } = env;
  const tags = b.tags ?? {};
  const arch = b.archetype;
  const levels = b.levels || Math.round(b.height/3);
  const a = b.ring;
  if (!(a?.length >= 6 && b.height >= 2.45) || b.minHeight > .02 || b.landmark ||
      b.flags & (BF.HISTORIC|BF.PART|BF.LANDMARK|BF.OUTLINE_HAS_PARTS|BF.UNDERGROUND) ||
      b.roofShape === ROOF.NONE || b.appearanceVariant || tags.historic) return;
  let x=0,y=0,area=0,longest=0;
  for(let i=0,j=a.length-2;i<a.length;j=i,i+=2) {
    x+=a[i]; y+=a[i+1];
    area+=a[j]*a[i+1]-a[i]*a[j+1];
    longest=Math.max(longest,Math.hypot(a[i]-a[j],a[i+1]-a[j+1]));
  }
  area=Math.abs(area)*.5;
  x*=2/a.length; y*=2/a.length;
  if (centreStyles.has(b.style) && historicCentreAt(b.style,tile.zone,
      tile.originX+x,tile.originY+y,undefined,centres)) return;
  const grid=tile.landcover, n=grid?.n;
  const land=tags.landuse==='industrial' || x>=0 && y>=0 && x<tile.size && y<tile.size &&
    grid?.cls?.[Math.floor(y*n/tile.size)*n+Math.floor(x*n/tile.size)]===LC.INDUSTRIAL;
  const retail=tags.building==='retail'||tags.building==='commercial'||arch===ARCH.RETAIL_BOX;
  const hall=industrial.has(tags.building)||arch===ARCH.INDUSTRIAL_SHED||retail;
  const domestic=homes.has(arch), apartment=arch===ARCH.MODERN_APARTMENT;
  // The raster can straddle residential plots. Only infer workshops from
  // broad spans without a residential tag or a measured apartment height.
  const untyped=!tags.building || tags.building==='yes';
  if (hall || land && untyped && area>=240 && longest>=15 &&
      (domestic && levels<=3 || apartment && b.flags&BF.HEIGHT_ESTIMATED && area>=550)) {
    if (area>=45 && b.height<=24 && !b.userData?.synthetic) return retail ? SHOWROOM : WORKS;
    return;
  }
  if (b.material===MAT.GLASS || (!domestic && !apartment) || area<32) return;
  if (levels>=3 && levels<=6 && b.height>=7.4 && b.height<=24 &&
      (apartment || tags.building==='apartments' || arch===ARCH.GENERIC && area>245)) return FLATS;
  if (domestic && levels>=1 && levels<=3 && b.height<=13 && area<=580) return VILLA;
}

export function northFabric(env,opts,buildings) {
  const {tile,neighbours,detail}=env;
  if (tile.zone!==0 || tile.level!==0 || detail!==1 || opts.northFabric===false ||
      !['medium','high'].includes(opts.quality) || !buildings.some(inside)) return;
  // Infill has no CAOP field. Use the same styling only in unambiguous
  // districts, never borrowing a municipality across a known border.
  const uniform=buildings.every(b=>!b.caop?.municipality || inside(b));
  const candidates=[];
  let roads;
  return {
    prepare(b) {
      if (!(inside(b) || uniform && b.userData?.synthetic)) return b;
      const fabric=classify(env,b);
      if (!fabric) return b;
      if (fabric>=VILLA && opts.townCraft!==false && graniteHouse(b))
        return {...b,material:MAT.GRANITE};
      const result={...b,fabric};
      const inferred=!b.tags?.['roof:shape'] && !b.tags?.['roof:height'] && !b.minHeight;
      if (fabric<=SHOWROOM) {
        result.archetype=fabric===WORKS ? ARCH.INDUSTRIAL_SHED : ARCH.RETAIL_BOX;
        result.facadeArchetype=undefined;
        result.material=MAT.METAL;
        if (inferred && b.height>=3.3) {
          result.roofShape=ROOF.SKILLION;
          result.roofHeight=Math.min(1.45,b.height*.13);
        }
      } else if (fabric===VILLA && inferred && b.levels>=2 && b.height>=5.6 &&
                 (b.flags&BF.HEIGHT_ESTIMATED) && !b.holes?.length && b.ring.length<=16) {
        result.roofShape=ROOF.HIPPED;
        result.roofHeight=b.roofHeight || Math.min(1.6,b.height*.17);
      }
      return result;
    },
    collect(b,g) {
      if (!b.fabric || g.centre || g.minho || g.finish.variant || g.finish.key!=='bld.facade') return;
      const f=g.finish;
      f.fabric=b.fabric;
      if (b.fabric===VILLA) {
        if (g.pitch && !f.slate && !b.tags?.['roof:material'])
          f.clay=[0xac502f,0xdb8350,0x993f2a,0xc1643e][f.rawSeed&3];
        if (!b.userData?.synthetic && b.levels>=2 && !g.holes.length && g.area>=52)
          candidates.push({b,g});
      }
    },
    emit(meshes,base,box,facadeRelief = 0) {
      const m=meshes.get('bld.roof.tile');
      if (!candidates.length || !m || !env.sampleSynthetic) return;
      const used=[...meshes.values()].reduce((s,m)=>s+m.indexCount/3,0)-base-facadeRelief;
      // Share the existing five percent allowance with modern roofs and
      // houses where the historic Minho eave pass has already spent geometry.
      const limit=env.centreStyles.has(STYLE.MINHO_GRANITE) ? .05 : .145;
      let budget=Math.floor(base*limit*(opts.quality==='medium' ? .5 : 1))-used;
      for (const {b,g} of candidates) {
        if (budget<30) break;
        if (g.finish.village?.yard) continue;
        roads??=frontageIndex(tile,neighbours);
        const street=env.context.street();
        for (const edge of minhoEdges(g.ring)) {
          if (edge.len<6.4) continue;
          const setback=roads(edge,true);
          if (!(setback>=4.8 && setback<=14)) continue;
          const mid=edge.len*.5, half=Math.min(8,mid-.3), depth=setback-2.15;
          if (!exteriorRunClear(edge,mid-half,mid+half,depth,b,g.ground,tile,neighbours,street)) continue;
          const at=u=>wallPoint(edge,mid+u,depth);
          const grades=[-half,-1.55,0,1.55,half].map(s=>{
            const [x,y]=at(s);
            return x>0 && y>0 && x<tile.size && y<tile.size ? env.sampleSynthetic(x,y) : NaN;
          });
          const low=Math.min(...grades),high=Math.max(...grades);
          if (!Number.isFinite(low) || high-low>.66 || high+1.6>g.eave) continue;
          const [x,y]=at(0);
          const first=m.indexCount,start=m.count;
          // Sink both wall wings. The narrower metal gate has different
          // front and top planes. Its ends are buried inside the wings.
          for(const sign of [-1,1]) {
            const [u,v]=at(sign*(half+1.55)*.5);
            box(m,u,v,low-.19,edge.ux,edge.uy,half-1.55,.27,high-low+1.18,0xe5d8be);
          }
          box(m,x,y,low-.19,edge.ux,edge.uy,3.14,.135,high-low+1.54,
            g.finish.rawSeed&1 ? 0x384343 : 0x563c31);
          m.roofDetail.fill(128|ROOF_SURFACE.stack,start,m.count);
          m.roofFinish.fill(Math.max(32768,Math.min(65535,36864+Math.round(high*8))),start,m.count);
          for(let i=start;i<m.count;i++){m.uvs[i*2]=x;m.uvs[i*2+1]=-y;}
          budget-=(m.indexCount-first)/3;
          opts.onGeometry?.(b,m.key,first,m.indexCount);
          break;
        }
      }
    }
  };
}


// Keep the same room and night grid. All masks are evaluated once on the
// existing opaque facade, including the metal shutter and transom.
export const northGLSL = {
  material: `
  bool works = material == ${WORKS} || material == ${WORKS+1};
  bool showroom = material == ${SHOWROOM} || material == ${SHOWROOM+1};
  bool villageFront = material == ${STREET};
  bool village = villageFront || material == ${VILLAGE};
  bool villa = material == ${VILLA} || village;
  bool flats = material == ${FLATS};
  if (villa || flats) material = ${MAT.PLASTER};
  `,
  panels: `
  if (works || showroom) {
    float panel = bldFineRepeat(u/.257,.16,footprint.x/.257);
    float seam = bldPeriodicLine(u/3.6,.009,footprint.x/3.6);
    float curb = bldLess(abovePavement,.82,pavementPx);
    vec3 sheet = mix(vec3(.77,.78,.737),vec3(.497,.555,.585),seed);
    vec3 fascia = seed < .38 ? vec3(.035,.107,.194) : seed < .68 ? vec3(.43,.079,.03) : vec3(.038,.19,.146);
    vec3 shell = mix(sheet*(1.0-.27*panel-.43*seam),vec3(.231,.231,.212),curb);
    float topBand = bldLine(roofline-v-.87,.626,footprint.y);
    shell = mix(shell,fascia,topBand);
    bool front = (material & 1) != 0;
    // Keep a loading bay under the central canopy, with matched side bays.
    float run = 1.0+2.0*floor(wallWidth/(showroom ? 29.0 : 32.0));
    float span = wallWidth/run;
    float along = u - (floor(u/span)+.5)*span;
    float height = min(roofline-1.86,showroom ? 3.25 : 4.65);
    float head = height*.5;
    float wide = min(span*.39,showroom ? 4.65 : 2.36);
    float door = front && span>4.5 && height>1.92 ?
      bldBox(vec2(along,v-head),vec2(wide,head),footprint) : 0.0;
    float ribbon = bldLine(v-height+.58,.344,footprint.y)*step(2.42,height);
    float post = bldPeriodicLine(along/1.26,.045,footprint.x/1.26);
    float glazing = showroom ? door : ribbon;
    float blinds = bldPeriodicLine(v/.265,.105,footprint.y/.265);
    shell = mix(shell,vec3(.19,.21,.23)*(1.0-.49*blinds),door);
    shell = mix(shell,mix(vec3(.049,.103,.119),sheet,post),glazing);
    // Sign tray inset into the coloured band, with a square logomark.
    if (front) {
      float sign = bldBox(vec2(along,roofline-v-.87),vec2(min(2.42,span*.36),.409),footprint);
      shell = mix(shell,mix(vec3(.936,.927,.81),fascia,bldLine(along+1.87,.266,footprint.x)),sign);
    }
    glazing *= 1.0-post;
    return BldSurface(shell*bldNightAlbedo(uNight),vec3(.34,.265,.182)*glazing*uNight,glazing);
  }
  `,
  paint: `
  if (villa || flats) {
    // Separate short stair bays and alternating two to four room fronts.
    float unit = max(1.0,floor(wallWidth/max(vBldGrid.z,1.0)+.5));
    float spacing = wallWidth/unit;
    float groupWidth = seed < .5 ? 3.0 : 4.0;
    float moduleU = u/(groupWidth*spacing);
    float alternate = mod(floor(moduleU),2.0);
    float tone = fract(seed+alternate*.37);
    vec3 colour = tone < .21 ? vec3(.94,.903,.773) : tone < .4 ? vec3(.69,.789,.8) :
      tone < .62 ? vec3(.822,.576,.367) : tone < .8 ? vec3(.887,.684,.573) : vec3(.683,.758,.605);
    if (villa && seed < .45) {
      vec2 cell = vBldMetres/.165;
      float joint = max(bldFineRepeat(cell.x,.043,footprint.x/.165),bldFineRepeat(cell.y,.043,footprint.y/.165));
      float motifN = abs(fract(cell.x)-.5)+abs(fract(cell.y)-.5);
      colour *= 1.0-.3*joint-.32*bldLess(motifN,.218,(footprint.x+footprint.y)/.165);
    }
    float core = flats ? bldLess(fract(moduleU)*groupWidth,1.0,footprint.x/spacing) : 0.0;
    paint = mix(colour,vec3(.223,.245,.238),core);
    float plinth = bldLess(abovePavement,.66,pavementPx);
    float edgeStone = bldLess(edge,.233,footprint.x);
    trim = villa ? vec3(.32,.273,.221) : vec3(.923,.891,.784);
    paint = mix(paint,vec3(.218,.194,.169),max(plinth,edgeStone));
    paint = mix(paint,trim,bldLine(v-roofline+.119,.119,footprint.y));
    paint *= 1.0-.36*bldLine(v-roofline+.363,.106,footprint.y);
  }
  `,
  windows: `
  bool northernBalcony = false;
  bool marquise = false;
  if ((villa || flats) && !entry && !shop && !arcade) {
    float section = mod(column,seed < .5 ? 3.0 : 4.0);
    bool stairs = flats && section < .5 && count > 2.5;
    bool physical = villa && (finish & ${PORCH}) != 0 && row == 1.0;
    northernBalcony = !stairs && row >= 1.0 && (flats || (!village || villageFront) && column == floor(count*.5));
    marquise = northernBalcony && flats && randomness > .56;
    center.x = fract(bay)-.5;
    halfSize.x = stairs ? .116 : marquise ? .411 : northernBalcony ? .278 : .188+.032*step(.5,randomness);
    halfSize.y = stairs ? .316 : northernBalcony ? .352 : .244;
    center.y = story-(northernBalcony ? .471 : .556);
    if (physical) {
      northernBalcony = false;
      if (column == floor(count*.5)) {
        center.y = story-.435;
        halfSize.y = .395;
      }
    }
    enclosure = marquise ? 1.0 : 0.0;
    frame = marquise ? vec3(.793,.8,.754) : vec3(.116,.088,.071);
  }
  `,
  openings: `
  if (marquise) {
    muntin = max(bldPeriodicLine(center.x/.196,.067,px.x/.196),bldLine(center.y-.157,.017,px.y));
    glazing = mix(glazing,vec3(.085,.163,.189),.58);
  }
  `,
  rails: `
  if (villa || flats) {
    float openBay = northernBalcony && !marquise ? clearance : 0.0;
    rail = max(bldPeriodicLine(bay*12.0,.102,px.x*12.0),bldLine(story-.329,.022,px.y))*
      bldBox(vec2(center.x,story-.225),vec2(.416,.132),px)*openBay;
    slab = northernBalcony ? bldBox(vec2(center.x,story-.09),vec2(.452,.05),px)*clearance : 0.0;
    trim = vec3(.85,.788,.673);
    frame = vec3(.132,.156,.154);
    if (village && northernBalcony) {
      float h=story-.214;
      float spindle=.128+.177*bldLine(abs(h)-.049,.029,px.y);
      float spindleRow=bldFineRepeat(bay*10.,spindle,px.x*10.);
      rail=max(spindleRow,bldLine(abs(h)-.113,.022,px.y))*
        bldBox(vec2(center.x,h),vec2(.444,.131),px)*openBay;
      frame=vec3(.973,.904,.796)/.18;
    }
  }
  `,
};
