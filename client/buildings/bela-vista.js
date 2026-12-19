import { ARCH, BF, MAT, ROOF, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { containsPoint } from './polygon.js';

// Bairro Amarelo's housing core. The outline follows the streets surveyed by
// the municipality and works in compact tiles without CAOP or OSM place labels.
const estate = [
  [-8.87098,38.52171], [-8.86955,38.52103], [-8.86746,38.52217],
  [-8.86761,38.52332], [-8.86870,38.52366], [-8.87045,38.52324],
].map(([lon,lat]) => project(ZONE.MAINLAND,lon,lat));
const bounds = [
  Math.min(...estate.map(p=>p[0])), Math.max(...estate.map(p=>p[0])),
  Math.min(...estate.map(p=>p[1])), Math.max(...estate.map(p=>p[1])),
];
const palette = [0xe8a647,0xe1b24f,0xe38a61,0xe3899c,0x78b5dd,0x76b18b];
const membrane = [0x93928d,0xa6a39a,0x888a88,0x9d9e97];
const excluded = BF.PART | BF.LANDMARK | BF.HISTORIC | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND | BF.HAS_SHOPS;
// This profile word bit is outside the profile table and below shop display bits.
export const BELA_VISTA_PROFILE = 1024;
export const BELA_VISTA_COMPACT = 8;
export const BELA_VISTA_COMPACT_AUTHORED = 16;
export const BELA_VISTA_AUTHORED = 2048;

// OSM outlines these two- to five-storey estate strips and the adjoining
// courtyard blocks, but supplies no roof geometry on the mapped buildings.
// The larger courtyard relations extend just beyond the painted estate.
export function belaVistaRoof(building, { ring, holes }, tile) {
  const { zone,originX,originY,size } = tile;
  const west=bounds[0]-75, east=bounds[1], south=bounds[2]-15, north=bounds[3]+30;
  if (zone!==ZONE.MAINLAND || originX>east || originX+size<west ||
      originY>north || originY+size<south) return;
  const tags=building.tags ?? {};
  if (building.flags & excluded || !(building.flags & BF.HEIGHT_ESTIMATED) || building.landmark || building.heritage ||
      ![ARCH.GENERIC,ARCH.TERRACED_HOUSE,ARCH.MODERN_APARTMENT].includes(building.archetype) ||
      building.roofShape===ROOF.NONE || building.roofColor>=0 || building.roofDirection>=0 ||
      tags.historic || tags.heritage || tags.amenity || tags.shop || tags.office ||
      tags.building && !/^(yes|apartments|residential|terrace)$/i.test(tags.building) ||
      ['roof:shape','roof:height','roof:material','roof:colour','roof:color','roof:direction','roof:angle']
        .some(key=>tags[key]!==undefined)) return;
  let e=0,n=0,area=0;
  for (let i=0;i<ring.length;i++) {
    const [x,y]=ring[i], [u,v]=ring[(i+1)%ring.length];
    e+=x; n+=y; area+=x*v-u*y;
  }
  area*=.5;
  e=originX+e/ring.length; n=originY+n/ring.length;
  if (area<330 || e<west || e>east || n<south || n>north) return;
  // The compact parent sheds courtyard holes but keeps the oversized shell.
  const courtyard=holes.length>=2 && area>=3000 || area>=8000 && building.height<10;
  if (!containsPoint(estate,e,n) && !courtyard &&
      !(area>=1600 && building.height<12 && n>bounds[3]-32 && e>=bounds[0])) return;
  return membrane[hash32(building.id ?? 0,0x726f6f66)%membrane.length];
}

export function belaVistaPaint(building, { ring, finish, centre, area }, tile, preserveAuthored = false) {
  const { zone,originX,originY,size } = tile;
  if (zone!==ZONE.MAINLAND || originX>bounds[1] || originX+size<bounds[0] ||
      originY>bounds[3] || originY+size<bounds[2]) return;
  const tags=building.tags ?? {};
  if (centre || building.flags & excluded || building.landmark || building.heritage ||
      building.caop?.municipalityCode && building.caop.municipalityCode!=='1512' ||
      tags.historic || tags.heritage || tags.amenity || tags.shop || tags.office ||
      tags.building && !/^(yes|apartments|residential|terrace)$/i.test(tags.building) ||
      building.levels<2 || building.levels>8 || area<(finish.arch===ARCH.MODERN_APARTMENT ? 130 : 330) ||
      ![ARCH.GENERIC,ARCH.TERRACED_HOUSE,ARCH.MODERN_APARTMENT].includes(finish.arch) ||
      (finish.suburbanSubstrate ?? finish.material)!==MAT.PLASTER || building.material>MAT.PLASTER ||
      finish.protectedCeramic || tags['building:material']) return;
  const authored=building.facadeColor>=0 || finish.explicitColor ||
    tags['building:colour'] || tags['building:color'] || tags.colour || tags.color;
  if (authored && !preserveAuthored) return;
  let e=0,n=0;
  for (const [x,y] of ring) { e+=x; n+=y; }
  if (!containsPoint(estate,originX+e/ring.length,originY+n/ring.length)) return;
  if (authored) return building.facadeColor>=0 ? building.facadeColor : finish.color;
  return palette[hash32(building.id ?? finish.rawSeed,0x62656c61)%palette.length];
}

export function belaVistaStoreys(building, height) {
  const tagged = Number.parseInt(building.tags?.['building:levels'],10);
  if (tagged > 0) return tagged;
  // The mapped strips have no levels or height tags. Use three floors when
  // the estimated envelope has room for them.
  return building.flags & BF.HEIGHT_ESTIMATED && height >= 6.9 && building.levels < 3
    ? 3 : building.levels;
}

export function belaVistaLots(width) {
  return Math.max(Math.ceil(width/16),Math.min(Math.floor(width/10),Math.round(width/13)),1);
}

export function belaVistaBayLayout(width) {
  const lots = belaVistaLots(width);
  const span = width/lots;
  const wing = Math.max(span*.5-1.29,1.4);
  const bays = Math.max(1,Math.round(wing/2.5));
  return { lots,span,wing,bay:wing/bays,bays };
}

export function belaVistaRevealWindows(finish,width,low,high,complete=false,allStoreys=false,wall,rich=false) {
  if (width<7 && !rich) return [];
  const { lots,span,bay,bays } = belaVistaBayLayout(width);
  const floor = Math.max(2.03,finish.floor);
  const windows = [];
  for (let row=complete ? 0 : 1; (allStoreys || row<=4) && row*floor+.56<high-.40; row++) {
    const z0=row*floor+.85, z1=z0+1.12;
    for (let lot=0;lot<lots;lot++) {
      const centre=(lot+.5)*span;
      const livingSide=lot%2 ? -1 : 1;
      if (width>=7 && allStoreys && row===0 && wall?.groundAccess) {
        const x0=centre-.696,x1=centre+.696;
        const grade=u=>wall.leftGrade+(wall.rightGrade-wall.leftGrade)*u/width;
        const z0=Math.max(grade(x0),grade(x1),low)+.025;
        const z1=Math.min(grade(x0),grade(x1))+2.11;
        if (z1-z0>=.4 && z1<=high-.025)
          windows.push({x0,x1,z0,z1,kind:'door',storey:row});
      }
      if (width>=7 && complete && row>0) {
        const sill=rich ? Math.max(row*floor+.56,low+.025) : row*floor+.56;
        const head=rich ? Math.min(row*floor+1.84,high-.401) : row*floor+1.84;
        if (sill>=low && head<high-.40 && (!rich || head-sill>=.4))
          windows.push({x0:centre-.43,x1:centre+.43,z0:sill,z1:head,kind:'window',storey:row});
      }
      if (!rich && (z0<low || z1>=high-.40)) continue;
      for (const direction of complete ? [-1,1] : [-livingSide]) {
        const living=width>=19 && row>0 && direction===livingSide;
        const half=living ? Math.min(.73,bay*.38) : Math.min(.54,bay*.32);
        for (let index=living && !allStoreys ? 1 : 0; index<bays; index++) {
          const x=centre+direction*(1.29+(index+.5)*bay);
          const glazed=living && index===0;
          const halfWidth=glazed ? Math.min(.86,bay*.42-.012) : half;
          const x0=rich ? Math.max(.081,x-halfWidth) : x-halfWidth;
          const x1=rich ? Math.min(width-.081,x+halfWidth) : x+halfWidth;
          const normalSill=glazed ? row*floor+.165 : z0;
          const normalHead=glazed ? Math.min(row*floor+2.055,high-.401) : z1;
          const sill=rich ? Math.max(normalSill,low+.025) : normalSill;
          const head=rich ? Math.min(normalHead,high-.401) : normalHead;
          if (x0>.08 && x1<width-.08 && (!allStoreys || x1-x0>=.4 && head-sill>=.4))
            windows.push({x0,x1,z0:sill,z1:head,kind:glazed ? 'door' : 'window',storey:row});
        }
      }
    }
  }
  return windows;
}

export const belaVistaGLSL = `
vec4 bldBelaVista(vec3 accent,vec2 p,vec2 px,float width,vec3 levels,float grade,float seed,bool authored,bool refined) {
  float lots=max(max(ceil(width/16.),min(floor(width/10.),floor(width/13.+.5))),1.);
  float span=width/lots, lot=floor(p.x/span);
  float x=fract(p.x/span)*span-span*.5;
  float floorH=max(2.03,levels.x);
  float row=floor(p.y/floorH), storey=p.y-row*floorH;
  float tone=fract(lot*.618034+seed);
  vec3 basePaint=refined ? vec3(.99,.961,.891) : vec3(.92,.887,.795);
  vec3 wall=mix(basePaint,accent,refined ? .012+.045*tone : .022+.095*tone)*(.96+.065*tone);
  if (authored) wall=accent*(.94+.08*tone);
  float core=bldLess(abs(x),1.24,px.x)*float(width>=7.0);
  wall=mix(wall,mix(wall,accent,.95),core);
  wall*=1.-.32*bldLine(abs(x)-1.24,.058,px.x)*float(width>=7.0);
  wall*=1.-.23*bldLine(x+span*.5,.048,px.x);

  float halfWing=max(span*.5-1.29,1.4);
  float wingBays=max(1.,floor(halfWing/2.5+.5));
  float bay=halfWing/wingBays;
  float run=max(abs(x)-1.29,.0);
  float ux=fract(run/bay)*bay-bay*.5;
  float state=fract(lot*.327+row*.38197+floor(run/bay)*.716+sign(x)*.113+seed);
  float service=1.-core;
  float high=bldLess(.35,p.y,px.y)*bldLess(p.y,levels.z-.40,px.y);
  float balconySide=1.-2.*mod(lot,2.);
  bool lower=row==1. && sign(x)==balconySide;
  bool upper=row==2. && sign(x)==-balconySide && mod(lot,3.)==0. && levels.z>floorH*2.+2.1;
  bool livingWing=refined && row>=1. && sign(x)==balconySide && width>=19.;
  float balcony=float(refined ? livingWing && run<bay : (lower || upper) && run<bay &&
    width>=19. && !(width>46. && mod(lot,3.)==1.))*service;
  float sill=mix(.85,refined ? .15 : .20,balcony);
  float halfH=mix(.56,refined ? .96 : .91,balcony);
  float regularWidth=livingWing ? min(.73,bay*.38) : min(.54,bay*.32);
  float halfW=mix(regularWidth,min(refined ? .87 : .68,bay*.42),balcony);
  vec2 opening=vec2(ux,storey-sill-halfH);
  float aperture=bldBox(opening,vec2(halfW,halfH),px)*high*service;
  float frame=bldBox(opening,vec2(halfW+.09,halfH+.06),px)*high*service;
  float recess=bldBox(opening+vec2(.042,-.030),vec2(halfW-.068,halfH-.071),px)*aperture;
  float slats=bldFineRepeat(storey*22.,.19,px.y*22.,.22);
  float rollerDrop=state<.30 ? .12 : state<.64 ? .54 : .97;
  float drop=sill+2.*halfH-(refined ? 2.*halfH*rollerDrop : mix(.04,1.27,smoothstep(.17,.79,state)));
  float shutter=bldLess(drop,storey,px.y)*recess;
  vec3 pane=mix(vec3(.039,.065,.078),vec3(.118,.156,.174),bldLine(ux,.026,px.x));
  pane=mix(pane,vec3(.74,.70,.60)*(1.-.22*slats),shutter);
  float sillEdge=bldBox(vec2(ux,storey-sill+.079),vec2(halfW+.21,refined ? .081 : .066),px)*high*service;
  float sillShadow=bldBox(vec2(ux,storey-sill+.211),vec2(halfW+.18,.05),px)*high*service;
  float housing=refined ? bldBox(vec2(ux,storey-sill-2.*halfH-.12),vec2(halfW+.13,.088),px)*high*service : 0.;
  float streak=refined ? (1.-smoothstep(.05,.24,abs(abs(ux)-halfW*.80)))*
    smoothstep(sill-1.45,sill-.35,storey)*(1.-bldLess(sill-.18,storey,px.y))*high*service : 0.;
  float drip=(1.-smoothstep(.055,.56,abs(ux+.29)))*
    smoothstep(sill-1.42,sill-.16,storey)*(1.-bldLess(sill-.14,storey,px.y))*service;
  #ifdef BLD_STREET_SURFACE
    float weather=uBldWeather*(1.0-smoothstep(.15,.55,max(px.x,px.y)));
    wall*=bldStreetWall(p,px,grade,levels.z,seed,weather,.78);
    wall*=1.0-weather*.16*service*bldStreetSill(opening,vec2(halfW,halfH),px,state);
  #else
    wall*=1.-drip*(.10+.12*state)-streak*(.17+.13*state);
  #endif
  wall=mix(wall,vec3(.44,.427,.385),frame);
  wall=mix(wall,vec3(.121,.108,.086),aperture);
  wall=mix(wall,pane,recess);
  wall*=1.-.29*sillShadow;
  wall=mix(wall,refined ? vec3(.99,.975,.928) : vec3(.92,.854,.725),sillEdge);
  wall=mix(wall,vec3(.86,.85,.82),housing);

  float stairs=bldBox(vec2(x,storey-1.20),vec2(.43,.64),px)*core*high*float(row>=1.);
  vec3 stairPane=mix(vec3(.047,.089,.115),vec3(.45,.46,.39),bldLine(storey-1.08,.048,px.y));
  wall=mix(wall,stairPane,stairs);
  float base=bldLess(grade,.53,px.y);
  float damp=(1.-smoothstep(.45,1.17+.11*tone,grade))*.17;
  #ifdef BLD_STREET_SURFACE
    float dampPaint=base>.001 ? bldStreetWall(p,px,grade,levels.z,seed,.8*weather,0.0) : 1.0;
    wall=mix(wall,vec3(.21,.19,.165)*(1.0+.13*tone)*dampPaint,base);
  #else
    wall=mix(wall*(1.-damp),vec3(.21,.19,.165)*(1.+.13*tone),base);
  #endif
  float entry=bldBox(vec2(x,grade-1.16),vec2(.89,1.16),px)*core;
  float door=bldBox(vec2(x,grade-1.07),vec2(.72,1.07),px)*entry;
  float doorPanel=bldBox(vec2(x,grade-1.22),vec2(.61,.77),px)*door;
  wall=mix(wall,vec3(.86,.798,.663),entry);
  wall=mix(wall,vec3(.077,.071,.062),door);
  wall=mix(wall,mix(vec3(.098,.164,.195),vec3(.57,.53,.44),bldLine(x-.17,.057,px.x)),doorPanel);
  wall*=1.-.27*bldBox(vec2(x,grade-2.33),vec2(1.11,.095),px)*core;
  float roofEdge=bldLess(levels.z-.34,p.y,px.y);
  wall=mix(wall,vec3(.88,.833,.72),roofEdge);
  wall*=1.-.35*bldLine(p.y-levels.z+.37,.075,px.y);
  return vec4(wall,recess*(1.-shutter)*step(.84,state)+doorPanel*.25);
}
`;
