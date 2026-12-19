import { ARCH, MAT, STYLE, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { HISTORIC_CENTRES } from '../../shared/style-data.js';

const regions = new Map([
  [STYLE.LISBOA_MODERN, 'lisbon'], [STYLE.LISBOA_AVENIDAS, 'lisbon'],
  [STYLE.PORTO_MODERN, 'porto'], [STYLE.ALGARVE, 'algarve'],
  [STYLE.SUBURBAN_GENERIC, 'lisbon'],
]);

const palettes = {
  lisbon: [[0xd6c398,0xacc6ce,0xa7ba9b,0xb79a80], [0xd6ac6f,0xdbac9e,0xe9d5a5,0xe3d5bd,0xddd8cd]],
  porto: [[0xcacaad,0xaebfc5,0xa6b5a3,0xb1a296], [0xceaf84,0xcdb0a4,0xdfd5bd,0xd3cfc6,0xc4c5c2]],
  algarve: [[0xede1c5,0xc5d6db,0xb9c9b2,0xd1bb9c], [0xe3c48c,0xe2baaa,0xf0dfb8,0xeee4d0,0xeee9dc]],
};

export const SUBURBAN_STYLE_STRIDE = 32;
export const SUBURBAN_BAY_STRIDE = 1024;
export const SUBURBAN_NORTH = 4;
export const SUBURBAN_PORTO = 8;
export const isSuburbanStyle = style => regions.has(style);
export const suburbanStyleGLSL = [...regions.keys()].map(style=>`style == ${style}`).join(' || ');

export function suburbanSurface(building, finish, zone, era) {
  const region = regions.get(finish.style);
  if (!region || zone !== ZONE.MAINLAND || building.levels < 4 || finish.arch !== ARCH.MODERN_APARTMENT ||
      era === undefined || finish.porto || finish.rowPaint || finish.variant || finish.town ||
      (finish.suburbanSubstrate ?? finish.material) !== MAT.PLASTER || finish.curtain) return;
  const tags = building.tags ?? {};
  const year = parseInt(tags.start_date,10);
  if (Number.isFinite(year) && (year < 1960 || year >= 2000)) return;
  if (building.appearanceEra === '1930-1960' && !Number.isFinite(year)) return;
  if (tags.building && !['yes','apartments','residential'].includes(tags.building)) return;
  const painted = Number.isInteger(building.facadeColor) && building.facadeColor >= 0 && building.facadeColor <= 0xffffff;
  if ((building.material && building.material !== MAT.AUTO) || painted || finish.explicitColor || finish.protectedCeramic ||
      ['building:material','building:colour','building:color','colour','color'].some(key => tags[key]) ||
      finish.appearance && (finish.appearance[1] & 256 || finish.appearance[2] !== 0 || finish.appearance[3] & 7)) return;
  const seed = hash32(building.id ?? finish.rawSeed,0x70617374);
  // Use two independently seeded choices so the tile density does not depend
  // on palette cardinality. A band has its own substrate below each sill.
  const roll = seed % 100;
  const mode = era === 0 && roll < 67 ? (roll < 41 ? 3 : 2) : 1;
  const colours = palettes[region][mode >= 2 ? 0 : 1];
  return { mode, porto:region === 'porto', color:colours[(seed >>> 9) % colours.length] };
}

export const REGIONAL_SUBURBAN = Object.freeze({granite:1,alentejo:2,algarve:3,madeira:4,azores:5,coastal:6,tagus:7});
const regionalStyles = new Map([
  [STYLE.BEIRA_GRANITE,1], [STYLE.TRAS_OS_MONTES,1], [STYLE.MINHO_GRANITE,1],
  [STYLE.ALENTEJO_WHITE,2], [STYLE.EVORA_HISTORIC,2],
  [STYLE.ALGARVE,3], [STYLE.MADEIRA,4], [STYLE.AZORES,5],
  [STYLE.CENTRO_LITORAL,6], [STYLE.OESTE_RIBATEJO,7],
]);
const regionalPaint = [
  [],
  [[0xb7b9b5,0xc0beb0,0xadb2b4,0xc6bcac],[0xc9cbc5,0xb6b8b1,0xc5c0b5,0xd4cdc0]],
  [[0xf4eee1,0xf5ebd2,0xf5f2e7],[0xf7f4e9,0xf5eee0,0xf5ead2]],
  [[0xfffcf4,0xfdf9ee,0xfdfbf5],[0xfffcf8,0xfefaf1,0xfefcf5]],
  [[0xe5ca9d,0xf0e2c5,0xe6cbbb,0xe8c28c],[0xf3e8d5,0xecd4ad,0xe7d3b9,0xefdcc3]],
  [[0xe5e4d9,0xeeeade,0xe9e9df],[0xf0ede2,0xe8e5da,0xefecdf]],
  [[0xe1ddce,0xe8e0cd,0xd1dad6,0xe2cdb0],[0xe9e6da,0xe8dec8,0xdedbd2,0xe8d8c0]],
  [[0xe7d5b3,0xe8dbc4,0xded4c2,0xe3c7b5],[0xeee5d3,0xead8b9,0xe2d6c6,0xe9ddc9]],
];
export const regionalSuburbanWord = (family,north) => 16+family*2+Number(north);
export const regionalSuburbanGLSL = [...regionalStyles].map(([style,family])=>
  `if (style == ${style}) return ${family};`).join(' ');

// The compact tiles omit administrative enrichment. Use existing town anchors
// and urban-scale reaches only to refine otherwise generic southern stock.
const townOverrides = [
  ['Castelo Branco','0502',4200], ['Setúbal','1512',4900],
].map(([name,code,radius])=>({centre:HISTORIC_CENTRES.find(c=>c.name===name),code,radius}));

function regionalMunicipality(building,tile,ring) {
  const mapped=building.caop?.municipalityCode;
  if (mapped || !tile || !ring?.length) return mapped;
  let left=Infinity, right=-Infinity, bottom=Infinity, top=-Infinity;
  for (const [e,n] of ring) {
    left=Math.min(left,e); right=Math.max(right,e);
    bottom=Math.min(bottom,n); top=Math.max(top,n);
  }
  const e=tile.originX+(left+right)*.5, n=tile.originY+(bottom+top)*.5;
  return townOverrides.find(({centre,radius})=>centre &&
    (centre.e-e)**2+(centre.n-n)**2<radius**2)?.code;
}

export function regionalApartmentSurface(building,finish,zone,era,altitude,tile,ring) {
  const southernStyle=finish.style===STYLE.ALENTEJO_WHITE;
  const municipality=southernStyle && regionalMunicipality(building,tile,ring);
  const inlandBeira=southernStyle && municipality==='0502';
  const lowerSado=southernStyle && municipality==='1512';
  const family=inlandBeira ? REGIONAL_SUBURBAN.granite : lowerSado ? REGIONAL_SUBURBAN.tagus : regionalStyles.get(finish.style);
  if (!family || finish.arch!==ARCH.MODERN_APARTMENT || building.levels < 3 || era===undefined ||
      (family===2 && building.levels>4) || (family<4 || family>5 ? zone!==ZONE.MAINLAND :
        family===4 ? zone!==ZONE.MADEIRA : ![ZONE.AZORES_W,ZONE.AZORES_C,ZONE.AZORES_E].includes(zone)) ||
      finish.porto || finish.rowPaint || (finish.variant ?? finish.regionalProtectedVariant) || finish.curtain ||
      (finish.suburbanSubstrate ?? finish.material)!==MAT.PLASTER) return;
  const tags=building.tags ?? {};
  const year=parseInt(tags.start_date,10);
  if (Number.isFinite(year) && (year<1960 || year>=2000) ||
      !Number.isFinite(year) && building.appearanceEra==='1930-1960' ||
      tags.building && !['yes','apartments','residential'].includes(tags.building)) return;
  if (building.material && building.material!==MAT.AUTO || finish.explicitColor ||
      Number.isInteger(building.facadeColor) && building.facadeColor>=0 && building.facadeColor<=0xffffff ||
      finish.protectedCeramic || ['building:material','building:colour','building:color','colour','color'].some(key=>tags[key]) ||
      finish.appearance && (finish.appearance[1]&256 || finish.appearance[2]&0xc3ff || finish.appearance[3]&7)) return;
  const seed=hash32(building.id ?? finish.rawSeed,0x72656734);
  const colours=regionalPaint[family][era===0 ? 0 : 1];
  // Keep the original style ID for every other material feature.
  return { family, mode:inlandBeira ? 3 : lowerSado || family===REGIONAL_SUBURBAN.granite && altitude>=610 ? 2 : 1,
    color:colours[(seed>>>8)%colours.length] };
}

export const suburbanSurfaceGLSL = `
int bldRegionalApartment(int style,float mode) {
  if (style == ${STYLE.ALENTEJO_WHITE} && mode > 1.5) return mode > 2.5 ? 1 : 7;
  ${regionalSuburbanGLSL}
  return 0;
}

vec3 bldRegionalTrim(int region,float seed) {
  if (region==1) return mix(vec3(.24,.248,.251),vec3(.39,.385,.363),seed);
  if (region==2) return seed<.61 ? vec3(.79,.49,.079) : vec3(.055,.185,.435);
  if (region==3) return seed < .71 ? vec3(.83,.63,.24) : vec3(.31,.53,.74);
  if (region==4) return mix(vec3(.43,.285,.157),vec3(.67,.47,.29),seed);
  if (region==5) return vec3(.116,.115,.120)*(.88+.21*seed);
  if (region==6) return mix(vec3(.47,.44,.37),vec3(.65,.62,.54),seed);
  return mix(vec3(.54,.44,.31),vec3(.74,.66,.54),seed);
}

vec3 bldRegionalCasing(int region,float seed) {
  if (region==1) return mix(vec3(.51,.53,.53),vec3(.73,.71,.67),seed);
  if (region==2 && seed>.91) return vec3(.47,.473,.46);
  if (region==3) return vec3(.943,.914,.842);
  return bldRegionalTrim(region,seed);
}

vec3 bldRegionalWall(vec3 paint,int region,float old,float seed,vec2 p,vec2 px,vec3 heights,float grade,float width) {
  float storey=max(.3,heights.x);
  float floors=(p.y-heights.y)/storey;
  float level=floor(floors);
  vec3 trim=bldRegionalTrim(region,seed);
  paint *= .96+.095*fract(level*.381966+seed)+.029*fract(floor(p.x/11.0)*.618+seed);
  if (region==3 || region==2) {
    // Bleached lime and warmer exposed faces, without a grey Lisbon wash.
    float bleached=smoothstep(.12,1.,p.y/max(heights.z,1.))*(region==3 ? .30 : .14)*mix(.68,1.0,old);
    paint=mix(paint,vec3(.94,.918,.855),bleached);
    float band=bldLine(fract(floors)-.14,region==3 ? .075/storey : .073,px.y/storey)*step(heights.y,p.y);
    paint=mix(paint,trim,band*(region==2 ? .80 : .37));
    if (region==2) return mix(paint,trim,bldLess(grade,.64+.23*seed,px.y));
    return mix(paint,trim,.29*bldLess(grade,.16,px.y));
  }
  float baseHeight=region==1 ? min(heights.y-.14,2.4+.46*seed) : region==5 ? .80 : .55;
  float base=bldLess(region==1 ? p.y : grade,baseHeight,px.y);
  float edge=bldLess(min(p.x,width-p.x),region==5 ? .24 : .18,px.x);
  if (base > .001 && (region==1 || region==5)) {
    float course=bldFineRepeat(p.y/.36,.034,px.y/.36,.23);
    float head=bldFineRepeat(p.x/.69+fract(floor(p.y/.36)*.5),.034,px.x/.69,.23);
    trim *= 1.0-.17*max(course,head)*base;
  }
  return mix(paint,trim,max(base,edge*.90)*(region==4 ? .71 : 1.));
}

float bldSuburbanCeramic(float code,float vertical,float ground,float storey,vec2 px) {
  float finish = mod(code,4.0);
  float upper = smoothstep(ground-.06,ground+.06,vertical);
  float floorY = fract((vertical-ground)/max(.3,storey));
  float band = bldLine(floorY-.13,.095,px.y/max(.3,storey))*upper;
  return finish > 2.5 ? upper : finish > 1.5 ? band : 0.0;
}

vec2 bldPastilhaGrid(vec2 p,vec2 px) {
  return vec2(bldFineRepeat(p.x/.112,.039,px.x/.112,.31),
    bldFineRepeat(p.y/.112,.039,px.y/.112,.31));
}

float bldSuburbanSillDirt(vec2 pane,vec2 opening,vec2 footprint,float variation,float storey) {
  // Wrap once so the previous floor's sill still casts runoff on the wall
  // just below the floor line. The glazed aperture itself masks the stain.
  float below = mod(-pane.y-opening.y,storey);
  float lengthMetres = min(storey-.06,1.12+1.75*variation);
  float lengthFade = smoothstep(.02,.15,below)*(1.0-smoothstep(lengthMetres*.34,lengthMetres,below));
  float underWidth = opening.x * (.72-.22*below/max(.24,lengthMetres));
  float wash = bldLess(abs(pane.x),underWidth,max(.15,footprint.x));
  float wings = bldLine(abs(pane.x)-opening.x*.65,.10+.035*below,max(.045,footprint.x));
  return lengthFade*(.32*wash+.68*wings);
}

float bldSuburbanDamp(float grade,float north,float seed,float u) {
  float dampHeight = .64+.23*seed+.13*sin(u*.77+seed*19.0);
  return (1.0-smoothstep(.15,dampHeight,grade))*mix(.37,1.0,north);
}

vec3 bldSuburbanSurface(vec3 paint,float code,float old,float seed,vec2 p,vec2 px,vec2 grid,
    vec3 heights,float grade,float width) {
  float porto = step(8.0,code);
  float north = step(4.0,mod(code,8.0));
  float finish = mod(code,4.0);
  float floorY = fract(grid.y);
  float upper = smoothstep(heights.y-.06,heights.y+.06,p.y);
  float stairWidth = mix(9.2,15.6,seed);
  float stairCount = max(1.0,floor(width/stairWidth+.25));
  float stair = floor(clamp(p.x/max(1.0,width),0.0,.9999)*stairCount);
  float section = fract((stair+seed)*.618034);
  float row = fract(floor(grid.y)*.381966+seed);
  #ifdef BLD_STREET_SURFACE
    paint *= .97 + .064*section + .021*row;
  #else
    paint *= .87 + .26*section + .065*row;
  #endif
  float band = bldLine(floorY-.13, .095,px.y/max(heights.x,.3))*upper;
  float ceramic = finish > 2.5 ? upper : finish > 1.5 ? band : 0.0;
  paint *= 1.0-band*(finish < 1.5 ? .19 : .25);
  if (ceramic > .001) {
    vec2 joints = bldPastilhaGrid(p,px);
    paint *= 1.0-.29*max(joints.x,joints.y)*ceramic;
  }
  float brick = (1.0-porto)*step(.61,seed);
  vec3 plinth = mix(vec3(.29,.284,.26),vec3(.32,.147,.10),brick);
  float baseHeight = mix(.92,1.30,seed);
  float base = bldLess(grade,baseHeight,px.y);
  paint = mix(paint,plinth,base);
  #ifdef BLD_STREET_SURFACE
    return paint;
  #else
  float shoulder = smoothstep(.49,.74,floorY)*(1.0-smoothstep(.83,1.0,floorY));
  float runoff = bldLine(abs(fract(grid.x)-.5)-.27,.063,px.x/2.5)*shoulder;
  float balconyRunoff = bldLine(floorY-.91,.065,px.y/max(heights.x,.3));
  float damp = 1.0-smoothstep(.09,baseHeight,grade);
  float parapet = 1.0-smoothstep(.05,1.0,heights.z-p.y);
  float faded = smoothstep(.32,.92,p.y/max(heights.z,1.0));
  float age = mix(.47,1.0,old)*mix(1.0,1.32,north);
  float repaint = bldLine(fract(clamp(p.x/max(1.0,width),0.0,.9999)*stairCount)-section,.22,.07)*
    bldLine(p.y/max(heights.z,1.0)-(.25+.56*section),.13,.07);
  paint = mix(paint,vec3(.33,.32,.294),(faded*.11+parapet*.15)*age);
  paint *= 1.0 + repaint*.07*age;
  return paint*(1.0-age*(.22*damp+.21*runoff+.075*balconyRunoff+.095*parapet));
  #endif
}
`;
