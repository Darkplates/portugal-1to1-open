import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { minhoEdges } from './minho.js';
import { generation } from './modern-frontage.js';
import { containsPoint, signedArea } from './polygon.js';
import { wallPoint } from './vernacular-details.js';

const south = new Set([STYLE.ALGARVE,STYLE.ALENTEJO_WHITE,STYLE.EVORA_HISTORIC]);
const north = new Set([STYLE.MINHO_GRANITE,STYLE.TRAS_OS_MONTES,STYLE.BEIRA_GRANITE,STYLE.PORTO_HISTORIC]);
const houses = new Set([ARCH.GENERIC,ARCH.HISTORIC_TOWNHOUSE,ARCH.TERRACED_HOUSE,ARCH.DETACHED_HOUSE,
  ARCH.RURAL_HOUSE,ARCH.MODERN_APARTMENT,ARCH.ART_DECO_APARTMENT,ARCH.POMBALINE_BLOCK]);
const protectedFlags = BF.LANDMARK | BF.HISTORIC | BF.PART | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const allowedEra = new Set(['1930-1960','1960-1990','1990+']);
export const RESIDENT_EARLY = 16384;
export const RESIDENT_LATE = 32768;

export function residentRoofContrast(finish) {
  return finish.arch === ARCH.MODERN_APARTMENT && (finish.style === STYLE.LISBOA_MODERN ||
    finish.style === STYLE.LISBOA_AVENIDAS);
}

export function residentRoofEligible(building, geometry) {
  const { finish } = geometry;
  const tags = building.tags;
  return !building.landmark && !(building.flags & protectedFlags) && !building.heritage &&
    (!tags?.heritage || tags.heritage === 'no') && (!tags?.historic || tags.historic === 'no') &&
    !tags?.wikidata && !building.structureKind && !geometry.roofOnly && !(geometry.min > .02) &&
    houses.has(finish.arch) && finish.material !== MAT.GLASS && !finish.utility &&
    finish.roof?.covering !== 'thatch';
}

export function residentApartment(building, finish) {
  if (finish.arch !== ARCH.MODERN_APARTMENT || building.levels < 3) return;
  const year = parseInt(building.tags?.start_date,10);
  if (Number.isFinite(year)) return year >= 1950 && year < 2000 ? (year < 1980 ? 0 : 1) : undefined;
  if (building.appearanceEra && !allowedEra.has(building.appearanceEra)) return;
  const vintage = finish.profile ? generation(building,finish) : finish.residentVintage;
  if (vintage < 2) return vintage;
  if (building.appearanceEra === '1990+') return hash32(building.id ?? finish.rawSeed,0x64656361)%100 < 43 ? 1 : undefined;
}

export function residentRoofPlans(building, geometry, zone) {
  if (!residentRoofEligible(building,geometry)) return [];
  const { finish, pitch } = geometry;
  const area = geometry.area || signedArea(geometry.ring);
  const island = zone !== undefined && zone !== ZONE.MAINLAND;
  const sunny = island || south.has(finish.style);
  const seed = hash32(building.id ?? finish.rawSeed,0x72657369);
  const sample = seed & 255;
  const plans = [];
  const add = (kind,cost,era) => plans.push({kind,cost,era,seed:hash32(seed,plans.length,0x73697465)});
  if (pitch) {
    if (finish.slate || !pitch.heightAt || area < 25) return plans;
    const region = finish.style === STYLE.ALGARVE ? 'algarve' : north.has(finish.style) ? 'granite' : 'render';
    if (sample < (region === 'render' ? 155 : 221)) add(region,region === 'algarve' ? 60 : 20);
    if (area > 56 && (seed >>> 8 & 15) < 3) add('skylight',10);
    return plans;
  }
  if (geometry.roofShape !== ROOF.FLAT || area < 22) return plans;
  const era = residentApartment(building,finish);
  if (era === undefined) {
    if (finish.arch === ARCH.MODERN_APARTMENT) return plans;
    if (finish.style === STYLE.ALGARVE && building.levels<=3) {
      if (sample<229) add(sample<44 && area>=37 ? 'solar' : 'tank',sample<44 && area>=37 ? 26 : 7);
      if (area>=40 && (seed>>>8&31)<9) add('algarve',60);
    } else if (sunny && sample<177) add('solar',26);
    return plans;
  }
  const solar = sunny ? Math.max(1,Math.min(6,Math.round(area/75))) :
    area >= 155 ? Math.min(3,Math.max(2,Math.round(area/150))) : Number(sample < 78);
  const antenna = era === 0 ? Math.min(15,Math.round(area/46)) : Math.min(7,Math.round(area/91));
  if (area >= 115 && (seed >>> 16 & 7) < 6) add('bulkhead',20,era);
  for (let i=0;i<Math.max(antenna,solar);i++) {
    if (i<antenna) add('antenna',16,era);
    if (i<solar) add('solar',26,era);
  }
  if ((seed >>> 8 & 7) < 4) add('dish',18,era);
  const cooling = era === 0 ? Number(sample < 119) : 1+Number(sample < 172);
  for (let i=0;i<cooling;i++) add('ac',12,era);
  return plans;
}

// Fill what the original resident pass did not supply. The two budgets are
// separate so a dense compact tile never loses its existing aerial array
// because another building needed an access housing.
export function residentFlatPlans(building, geometry) {
  const { flatRoofDetail: detail, finish } = geometry;
  const { area, estate, sunny, seed, ultra } = detail;
  if (!detail.apartment) {
    const plans = sunny && area>50 ? [{kind:'drain',cost:18,seed,premium:true,desired:1}] : [];
    const olhao = finish.variant === 'olhao-terrace' || finish.olhaoMirante;
    const add = (kind,cost,ordinal) => plans.push({kind,cost,seed:hash32(seed,ordinal,0x6f6c6861),
      premium:true,desired:1});
    if (olhao && area>=42) {
      // A stepped upper level on every terrace pushed three Olhao tiles past their
      // submitted-mesh threshold (53 draws against 50). Dropped to keep the frame
      // draw count unchanged; the contra-mirante carries the stepped silhouette.
      if ((seed & 3)!==0) add('contra-mirante',58,2);
      if ((seed >>> 4 & 3)!==0) add('laundry',24,3);
      if ((seed >>> 8 & 3)<2) add('planter',16,4);
    }
    return plans;
  }
  const era = residentApartment(building,finish) ?? 1;
  const plans = [];
  const add = (kind,cost,desired=1) => plans.push({
    kind,cost,era,desired,premium:true,seed:hash32(seed,plans.length,0x73746169),
  });
  if (area >= 115) add('stair',24);
  if (area >= 235 && (estate || !geometry.modern?.site)) add('lift',24);
  add('tank',7);
  if (estate && area >= 540) add('tank',7,2);
  add('drain',18);
  if (area >= 90) add('ac',12);
  if (area >= 160) add('dish',18);
  const aerials = estate ? Math.min(ultra ? 8 : 6,Math.round(area/105)) :
    Math.min(era===0 ? 7 : 4,Math.round(area/(era===0 ? 70 : 142)));
  const collectors = sunny ? Math.min(6,Math.max(1,Math.round(area/120))) :
    estate ? Math.min(3,Number(area>330)+Number(area>950)) : 0;
  for (let i=1;i<=Math.max(aerials,collectors);i++) {
    if (i<=aerials) add('antenna',16,i);
    if (i<=collectors) add('solar',26,i);
    if (i===2 && estate && area>460) add('ac',12,2);
    if (i===3 && estate && area>1100) add('stair',24,2);
    if (i===4 && estate && area>780) add('tank',7,2);
  }
  return plans;
}

// Keep the full fitting clear of both parapets and holes, including
// concave roofs where a bounding-box centre can be outside the deck.
function fixtureSite(geometry,plan) {
  const { ring, holes, penthouse, modern } = geometry;
  const contour = penthouse ?? ring;
  const edges = minhoEdges(contour).sort((a,b)=>b.len-a.len);
  const boundaries = penthouse ? edges : edges.concat(holes.flatMap(minhoEdges));
  const margin = plan.kind === 'stair' ? 2.55 : plan.kind === 'lift' ? 1.78 :
    plan.kind === 'bulkhead' ? 2.30 : plan.kind === 'olhao-step' ? 2.0 :
    plan.kind === 'contra-mirante' ? 1.42 : plan.kind === 'laundry' ? 1.26 :
    plan.kind === 'solar' ? (geometry.flatRoofDetail?.estate ? 1.62 : 1.20) :
    plan.kind === 'antenna' ? plan.premium ? .97 : .92 : plan.kind === 'membrane' ? 3.34 : .80;
  const core = modern?.site;
  const coreRadius = core ? Math.hypot(core.width,core.depth)*.5 : 0;
  const occupied = geometry.residentSites ?? [];
  const step = Math.max(2.4,margin*2+.38);
  const search = edges.slice(0,10);
  if (plan.premium && search.length > 1) {
    const rotation = (plan.seed >>> 24) % search.length;
    search.push(...search.splice(0,rotation));
  }
  for (const edge of search) {
    const count = Math.max(1,Math.floor(edge.len/step));
    const phase = plan.seed%count;
    for (let i=0;i<count*3;i++) {
      const part = ((i+phase)%count+.5)/count;
      const [x,y] = wallPoint(edge,edge.len*part,-margin-.06-Math.floor(i/count)*step);
      if (!containsPoint(contour,x,y) || (!penthouse && holes.some(h=>containsPoint(h,x,y)))) continue;
      if (core && Math.hypot(x-core.x,y-core.y)<margin+coreRadius+.3) continue;
      if (geometry.equipmentSites?.some(([u,v])=>Math.hypot(x-u,y-v)<margin+3.75)) continue;
      if (plan.kind!=='membrane' && occupied.some(site=>Math.hypot(x-site.x,y-site.y)<margin+site.margin+.25)) continue;
      if (geometry.preexistingRoof?.some(([loX,loY,hiX,hiY])=>x>loX-margin && x<hiX+margin && y>loY-margin && y<hiY+margin)) continue;
      if (boundaries.every(({a,len,ux,uy})=>{
        const dx=x-a[0], dy=y-a[1], u=Math.min(len,Math.max(0,dx*ux+dy*uy));
        return Math.hypot(dx-u*ux,dy-u*uy)>=margin;
      })) return { x,y,ux:edge.ux,uy:edge.uy,margin };
    }
  }
}

export function residentAirConditioner(mesh,x,y,z,ux,uy,face,box) {
  const vent = (u,h) => [x+ux*u+uy*.152,y+uy*u-ux*.152,z+h];
  box(mesh,x,y,z,ux,uy,.80,.30,.60,0xe5e7db);
  face(mesh,[vent(-.31,.10),vent(.31,.10),vent(.31,.49),vent(-.31,.49)],0x495655);
}

export function residentRoofGeometry(mesh, geometry, deck, plan, face, box, piercedStack, compact = false) {
  const site = fixtureSite(geometry,plan);
  if (!site) return false;
  const {x,y,ux,uy} = site;
  const p = (u,v,z)=>[x+ux*u-uy*v,y+uy*u+ux*v,z];
  if (geometry.pitch) {
    const feet = [-1,1].flatMap(a=>[-1,1].map(b=>geometry.pitch.heightAt(p(a*.48,b*.42,0))));
    if (!feet.every(Number.isFinite) || Math.max(...feet)-Math.min(...feet)>1.1) return false;
    const low=Math.min(...feet)-.08, high=Math.max(...feet);
    if (plan.kind === 'algarve') {
      if (!piercedStack(mesh,geometry.ring,geometry.pitch,deck,plan.seed/4294967296,true,true,true,site)) return false;
    } else if (plan.kind === 'skylight') {
      const corners=[[-.43,-.34],[.43,-.34],[.43,.34],[-.43,.34]].map(([u,v],i)=>{
        const q=p(u,v,0);
        q[2]=geometry.pitch.heightAt(q)+.10;
        return q;
      });
      face(mesh,corners,0x51687a);
      corners.forEach((a,i)=>{
        const b=corners[(i+1)%4];
        face(mesh,[a,[a[0],a[1],a[2]-.14],[b[0],b[1],b[2]-.14],b],0x423e39);
      });
    } else {
      const stone = plan.kind === 'granite';
      const crown=high+1.53+(plan.seed&15)*.042;
      const paint=stone ? 0xaaa096 : 0xf2e5ce;
      box(mesh,x,y,low,ux,uy,.75,.66,crown-low,paint,0);
      box(mesh,x,y,crown,ux,uy,.94,.82,.16,stone ? 0x534c47 : 0x704132,3);
    }
    (geometry.residentSites ??= []).push(site);
    return true;
  }
  const z = geometry.penthouse ? geometry.top : deck;
  const contrast = residentRoofContrast(geometry.finish);
  const estate = geometry.flatRoofDetail?.estate;
  if (plan.kind === 'algarve') {
    if (!piercedStack(mesh,geometry.ring,null,z,plan.seed/4294967296,true,true,true,site)) return false;
  } else if (plan.kind === 'tank') {
    // A low-poly insulated vertical tank sits directly on its reinforced
    // terrace, with a bright lid and three broad walls.
    if (!estate) {
      const a=Array.from({length:3},(_,i)=>p(.58*Math.cos(i*2*Math.PI/3),.58*Math.sin(i*2*Math.PI/3),z));
      const b=a.map(([x,y,h])=>[x,y,h+1.23]);
      for (let i=0;i<3;i++) {
        const j=(i+1)%3;
        face(mesh,[a[i],a[j],b[j],b[i]],i===0 ? 0xe3e9e9 : i===1 ? 0xf9fcf8 : 0xc3cfd5);
      }
      face(mesh,b,0xffffff);
    } else {
      const radius=.78, height=1.72;
      const a=Array.from({length:6},(_,i)=>p(radius*Math.cos(i*Math.PI/3),radius*Math.sin(i*Math.PI/3),z));
      const b=a.map(([x,y,h])=>[x,y,h+height]);
      for (let i=0;i<6;i++) {
        const j=(i+1)%6;
        const shade=i%3===0 ? 0xc5cfd0 : i%3===1 ? 0xf8fbf6 : 0xdce3e1;
        face(mesh,[a[i],a[j],b[j],b[i]],shade);
        face(mesh,[p(radius*Math.cos(i*Math.PI/3),radius*Math.sin(i*Math.PI/3),z+height*.48),
          p(radius*Math.cos((i+1)*Math.PI/3),radius*Math.sin((i+1)*Math.PI/3),z+height*.48),
          p(radius*Math.cos((i+1)*Math.PI/3),radius*Math.sin((i+1)*Math.PI/3),z+height*.56),
          p(radius*Math.cos(i*Math.PI/3),radius*Math.sin(i*Math.PI/3),z+height*.56)],0x879293);
      }
      face(mesh,b,0xffffff);
    }
  } else if (plan.kind === 'solar') {
    // Orient the thermal collector towards south independently of the block.
    const span=estate ? 1.34 : 1, depth=estate ? .68 : .50, rise=estate ? .95 : .84;
    const q=(u,v,h)=>[x+u,y+v,z+h];
    face(mesh,[q(-span,-depth,.08),q(span,-depth,.08),q(span,depth,rise),q(-span,depth,rise)],
      estate ? contrast ? 0x061421 : 0x102a40 : contrast ? 0x071627 : 0x132d43);
    face(mesh,[q(-span,-depth,.08),q(-span,depth,rise),q(-span,depth,0)],estate ? 0x777e7a : 0x838984);
    face(mesh,[q(span,-depth,.08),q(span,depth,0),q(span,depth,rise)],estate ? 0x777e7a : 0x838984);
    face(mesh,[q(-span,depth,0),q(-span,depth,rise),q(span,depth,rise),q(span,depth,0)],estate ? 0xb8b8ae : 0xb1b2aa);
    if (estate) for (const fraction of [-.5,0,.5])
      face(mesh,[q(fraction*span,-depth,.1),q(fraction*span,-depth,.1),
        q(fraction*span,depth,rise+.01),q(fraction*span,depth,rise+.01)],0x627078);
    const rim = side => Array.from({length:6},(_,i)=>q(side*(estate ? 1.02 : .75),depth-.03+.26*Math.cos(i*Math.PI/3),
      (estate ? 1.08 : .97)+.26*Math.sin(i*Math.PI/3)));
    const a=rim(-1), b=rim(1);
    for (let i=0;i<6;i++) {
      const next=(i+1)%6;
      const tone = contrast ? (i<3 ? 0xffffff : 0xf7fbff) : i<3 ? 0xf4f3e8 : 0xe7e6dc;
      face(mesh,[a[i],a[next],b[next],b[i]],tone);
    }
    face(mesh,a.slice().reverse(),0xbec5c1);
    face(mesh,b,contrast ? 0xfffefa : 0xe5e8dd);
  } else if (plan.kind === 'stair' || plan.kind === 'lift') {
    const stair = plan.kind === 'stair';
    const w=stair ? estate ? 4.12 : 3.84 : 2.52;
    const d=stair ? estate ? 2.88 : 2.58 : 1.78;
    const h=stair ? estate ? 2.92 : 2.62 : 2.27;
    const paint=geometry.flatRoofDetail.sunny ? 0xe7d8bb : stair ? 0xcac3b6 : 0xb9b9af;
    box(mesh,x,y,z,ux,uy,w,d,h,paint,0);
    box(mesh,x,y,z+h,ux,uy,w+.26,d+.25,.13,0xe3ded0,3);
    const v=-d*.5-.006;
    if (stair && estate) {
      const doorTop=Math.min(2.22,h-.18), half=.48;
      face(mesh,[p(-.67,v,z+.02),p(-half,v,z+.02),p(-half,v,z+doorTop),p(-.67,v,z+doorTop)],0xe7e0d1);
      face(mesh,[p(half,v,z+.02),p(.67,v,z+.02),p(.67,v,z+doorTop),p(half,v,z+doorTop)],0xe7e0d1);
      face(mesh,[p(-.67,v,z+doorTop),p(.67,v,z+doorTop),p(.67,v,z+doorTop+.09),p(-.67,v,z+doorTop+.09)],0xe7e0d1);
      face(mesh,[p(-half,v,z+.07),p(half,v,z+.07),p(half,v,z+doorTop-.08),p(-half,v,z+doorTop-.08)],0x424e4c);
      face(mesh,[p(.30,v-.014,z+.94),p(.37,v-.014,z+.94),p(.37,v-.014,z+1.08),p(.30,v-.014,z+1.08)],0xd3b66f);
      face(mesh,[p(-.67,v,z+.015),p(.67,v,z+.015),p(.67,v-.13,z+.015),p(-.67,v-.13,z+.015)],0x9c917b);
    } else face(mesh,[p(-.52,v,z+.03),p(.52,v,z+.03),p(.52,v,z+2.01),p(-.52,v,z+2.01)],
      stair ? 0x635b4c : 0x586365);
  } else if (plan.kind === 'olhao-step') {
    box(mesh,x,y,z,ux,uy,3.20,2.20,.14,0xd7cbb4,3);
    box(mesh,x+ux*.30,y+uy*.30,z+.14,2.20,1.60,.17,0xe9ddc7,3);
    box(mesh,x+ux*.30,y+uy*.30,z+.31,2.35,1.75,.075,0xf1e8d8,3);
    for (let i=0;i<3;i++) box(mesh,x-ux*(.85+i*.40),y-uy*(.85+i*.40),z+.055+i*.055,
      ux,uy,.40,.65,.07,0xc8b99f,3);
    face(mesh,[p(-1.5,-1.08,z+.15),p(1.5,-1.08,z+.15),p(1.5,-1.08,z+.30),p(-1.5,-1.08,z+.30)],0xb5a78e);
  } else if (plan.kind === 'contra-mirante') {
    // A small whitewashed room on the terrace with its own parapet, a shaded
    // door and a window, plus the little stair that reaches it. Kept compact:
    // the anchor is only 1.42 m from every parapet and hole.
    const width=1.86, depth=1.44, height=1.58;
    box(mesh,x,y,z,ux,uy,width,depth,height,0xf4eddd,0);
    const rail=0xfbf7ec, railH=.30, railT=.10;
    for (const [u,v,w,d] of [[0,-depth*.5+railT*.5,width,railT],[0,depth*.5-railT*.5,width,railT],
      [-width*.5+railT*.5,0,railT,depth-2*railT],[width*.5-railT*.5,0,railT,depth-2*railT]])
      box(mesh,x+ux*u-uy*v,y+uy*u+ux*v,z+height,ux,uy,w,d,railH,rail,3);
    const front=-depth*.5-.008;
    face(mesh,[p(-.38,front,z+.02),p(.38,front,z+.02),p(.38,front,z+1.30),p(-.38,front,z+1.30)],0xeee6d5);
    face(mesh,[p(-.29,front-.006,z+.03),p(.29,front-.006,z+.03),p(.29,front-.006,z+1.20),p(-.29,front-.006,z+1.20)],0x3d4f4c);
    face(mesh,[p(-.29,front-.010,z+1.20),p(.29,front-.010,z+1.20),p(.29,front-.010,z+1.26),p(-.29,front-.010,z+1.26)],0xf1e9d8);
    face(mesh,[p(.46,front,z+.62),p(.76,front,z+.62),p(.76,front,z+1.06),p(.46,front,z+1.06)],0xeee6d5);
    face(mesh,[p(.51,front-.006,z+.68),p(.71,front-.006,z+.68),p(.71,front-.006,z+1.01),p(.51,front-.006,z+1.01)],0x44585a);
    face(mesh,[p(.42,front-.012,z+.56),p(.80,front-.012,z+.56),p(.80,front-.012,z+.62),p(.42,front-.012,z+.62)],0xfaf5e9);
    for (let i=0;i<4;i++) box(mesh,x-ux*(.68+i*.22)+uy*.52,y-uy*(.68+i*.22)-ux*.52,
      z+.09+i*.105,ux,uy,.38,.50,.085,0xc5b99f,3);
  } else if (plan.kind === 'laundry') {
    const poleHeight=1.72, half=.88, across=.36;
    for (const u of [-half,half]) box(mesh,x+ux*u,y+uy*u,z,ux,uy,.08,.08,poleHeight,0x716c5f,3);
    face(mesh,[p(-half,0,z+poleHeight),p(half,0,z+poleHeight),
      p(half,0,z+poleHeight-.035),p(-half,0,z+poleHeight-.035)],0x5c5b52);
    for (const [u,width,height,tone] of [[-.48,.42,.71,0xf0e9d8],[.08,.38,.62,0xadc4c5],[.52,.40,.77,0xe7d5c2]]) {
      face(mesh,[p(u-width*.5,0,z+poleHeight-.07),p(u+width*.5,0,z+poleHeight-.07),
        p(u+width*.43,across,z+poleHeight-height),p(u-width*.38,across,z+poleHeight-height+.04)],tone);
    }
  } else if (plan.kind === 'planter') {
    for (const u of [-.42,.42]) {
      box(mesh,x+ux*u,y+uy*u,z,ux,uy,.48,.42,.34,0xb8764f,3);
      const center=p(u,0,z+.38);
      face(mesh,[center,p(u-.29,-.08,z+1.06),p(u-.08,.03,z+.54)],0x556b43);
      face(mesh,[center,p(u+.31,-.02,z+1.15),p(u+.08,.06,z+.55)],0x687a48);
      face(mesh,[center,p(u-.02,.34,z+.96),p(u+.07,-.12,z+.54)],0x78844c);
    }
  } else if (plan.kind === 'drain') {
    const rim=[[-.62,-.52],[.62,-.52],[.62,.52],[-.62,.52]];
    // A water stain spreads from the drain across the deck. It stays inside
    // the anchor's 0.80 m clearance, and its ring leaves the grate unwritten.
    const outer=[[-.76,-.66],[.76,-.62],[.74,.64],[-.72,.68]];
    const ring=[[outer[0],outer[1],rim[1],rim[0]],[outer[1],outer[2],rim[2],rim[1]],
      [outer[2],outer[3],rim[3],rim[2]],[outer[3],outer[0],rim[0],rim[3]]];
    for (const [a,b,c,d] of ring) {
      const cross=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      const points=[a,b,c,d].map(([u,v])=>p(u,v,z+.024));
      face(mesh,cross>=0 ? points : points.reverse(),0x8d8679);
    }
    face(mesh,rim.map(([u,v])=>p(u,v,z+.024)),0x4c4844);
    box(mesh,x,y,z+.024,ux,uy,.45,.36,.069,0x353c3d);
    for (const u of [-.118,0,.118])
      face(mesh,[[u-.019,-.16],[u+.019,-.16],[u+.019,.16],[u-.019,.16]]
        .map(([a,b])=>p(a,b,z+.098)),0x70716c);
  } else if (plan.kind === 'bulkhead') {
    box(mesh,x,y,z,ux,uy,3.05,2.35,2.62,0xd5c8b3,0);
    box(mesh,x,y,z+2.62,ux,uy,3.25,2.51,.14,0xf2eadb,contrast ? 1 : 3);
    if (contrast) {
      face(mesh,[p(-1.00,-1.182,z+.60),p(-.79,-1.182,z+.83),
        p(-.65,-1.182,z+2.60),p(-1.06,-1.182,z+2.60)],0x925432);
    }
  } else if (plan.kind === 'ac') {
    residentAirConditioner(mesh,x,y,z,ux,uy,face,box);
  } else {
    const dish = plan.kind === 'dish';
    const height = dish ? 1.16 : estate ? 3.48 : 2.72;
    if (dish) {
      box(mesh,x,y,z,ux,uy,.12,.12,height,0x6a6d68);
      const rim=Array.from({length:6},(_,i)=>{
        const a=i*Math.PI/3;
        return p(.47*Math.cos(a),.02+(contrast ? .33 : .20)*Math.sin(a),z+1.17+.40*Math.sin(a));
      });
      face(mesh,rim,contrast ? 0xffffff : 0xe5e8e4);
      face(mesh,rim.slice().reverse(),contrast ? 0xebf1f3 : 0xb6bebd);
    } else {
      const metal = contrast ? 0x22292c : 0x343b3c;
      const halfMast = estate ? .165 : contrast ? (compact ? .143 : .114) : .086;
      const crossbarHeight = estate ? .31 : contrast ? (compact ? .25 : .21) : .14;
      const strip = (a,b,halfWidth) => {
        const [u,v,h]=a, [endU,endV,endH]=b;
        const points=[p(u-halfWidth,v,z+h),p(u+halfWidth,v,z+h),
          p(endU+halfWidth,endV,z+endH),p(endU-halfWidth,endV,z+endH)];
        face(mesh,points,metal);
        face(mesh,points.slice().reverse(),metal);
      };
      strip([0,0,0],[0,0,height],halfMast);
      const arm = (span,level,along)=>{
        const top = level+crossbarHeight;
        const points = along ? [p(-span,0,z+level),p(span,0,z+level),p(span,0,z+top),p(-span,0,z+top)] :
          [p(0,-span,z+level),p(0,span,z+level),p(0,span,z+top),p(0,-span,z+top)];
        face(mesh,points,metal);
        face(mesh,points.slice().reverse(),metal);
      };
      const side=[p(0,-halfMast,z),p(0,halfMast,z),p(0,halfMast,z+height),p(0,-halfMast,z+height)];
      face(mesh,side,metal);
      face(mesh,side.slice().reverse(),metal);
      for (const [span,level,along] of (estate ? [[1.14,2.62,true],[.96,3.02,false]] : [[.93,2.18,true],[.75,2.55,false]])) {
        arm(span,level,along);
      }
    }
  }
  (geometry.residentSites ??= []).push(site);
  return true;
}

// The clearance disc keeps both felt patches inside the roof. Raise the
// geometry a few centimetres so it stays clear of the waterproof deck.
export function residentMembraneRepair(mesh, geometry, deck, seed, face) {
  const site = fixtureSite(geometry,{ kind:'membrane',seed });
  if (!site) return;
  const {x,y,ux,uy} = site;
  const z = geometry.penthouse ? geometry.top : deck;
  const p = (u,v,h)=>[x+ux*u-uy*v,y+uy*u+ux*v,z+h];
  face(mesh,[p(-2.75,-1.42,.022),p(1.0,-1.42,.022),p(2.46,-.90,.022),
    p(2.46,1.35,.022),p(-2.75,1.35,.022)],seed & 1 ? 0x454950 : 0x56514c);
  face(mesh,[p(-1.32,-1.06,.039),p(2.68,-1.06,.039),p(2.68,.22,.039),p(-1.32,.22,.039)],
    seed & 1 ? 0x313a43 : 0x414042);
}

// Use the original parapet wall as backing. Each tapered drip stands just
// off the courtyard face and has the colour of wet render, not black paint.
export function residentParapetDrips(mesh, contour, top, deck, seed, face, contrast = false) {
  const edges = minhoEdges(contour).filter(edge=>edge.len >= 3);
  if (edges.length < 2) return;
  for (const [i,edge] of edges.slice(0,3).entries()) {
    const phase = hash32(seed,i,0x64726970);
    const u = edge.len*(.26+(phase&255)*.002);
    const topZ=top-.035;
    const foot=Math.max(deck+.035,topZ-(contrast ? .36 : .17)-((phase>>>8)&255)*.0015);
    const offset=-.012;
    const width=contrast ? .22 : .11;
    const beam=[wallPoint(edge,u-width,offset,topZ),wallPoint(edge,u+width,offset,topZ),
      wallPoint(edge,u+.30*width,offset,foot),wallPoint(edge,u-.39*width,offset,foot)];
    face(mesh,beam,contrast ? 0x403b35 : 0x635950);
  }
}
