import { ARCH, BF, MAT, STYLE } from '../../shared/enums.js';
import { scale } from '../engine/quality-budgets.js';
import { scaleBuildingBudget } from './quality-budgets.js';
import { ANGRA_CANTARIA_FINISH, TOWN_BAY_FINISH, TOWN_SASH_FINISH, balconyType, windowType } from './appearance.js';
import { PORCH } from './house-details.js';
import { frontageIndex } from './modern-frontage.js';
import { PERIOD_FRONT } from './period-fronts.js';
import { STREET_PERIOD } from './historic-streets.js';
import { cleanRing, containsPoint, triangulatePolygon } from './polygon.js';
import { PARTY_WALL_SHIFT, PARTY_WALL_STEPS, PORTO_BALCONY, PORTO_WALL, portoBayCount } from './porto.js';
import { MAX_TOWN_FRONT, MIN_TWO_TOWN_BAYS } from './town-roofs.js';
import { decodeRegionalRow, linearTrim, rowTrimLinear } from './regional-row-finishes.js';
import { southernBarraPigment } from './regional-finish.js';
import { RELIEF_FASCIA, SHOP_DISPLAY_SHIFT, shopFascia, shopFrontPoints } from './shopfronts.js';
import { belaVistaRevealWindows } from './bela-vista.js';
import { METRO, METRO_SHOPS } from './metro-apartments.js';
import { BELT_RECENT, BELT_SHOP, BELT_WALL, NORTH_WALL } from './regional-roofscapes.js';
import { RESIDENT_EARLY, RESIDENT_LATE } from './resident-roofs.js';
import { MUTED, POSTWAR, RECENT, RENDER } from './suburban-belts.js';
import { FLATS, VILLA } from './north-fabric.js';
import { STREET, VILLAGE } from './village-houses.js';
import { FAMILY, SHORE, CERAMIC } from './coast-housing.js';
import { selectWindowSurrounds, windowSurrounds } from './window-surrounds.js';
import { HERO_REVEAL_DEPTH, heroOpenings, heroOpeningsEnabled, heroWall } from './hero-openings.js';

// The profile index occupies the low 14 bits. Front and back retain the
// existing profile and room grid. Only the returns and mouldings are solid.
export const RELIEF_SOLID = 32768;
export const RELIEF_BACK = 16384;
// Shares the shop-display field on front faces only. Backing panes keep
// their existing shop display values.
export const RICH_REVEAL_FRONT = 8192;
export const RELIEF_SHADED = RELIEF_SOLID | (RELIEF_BACK-1);
export const MAX_RELIEF_TRIANGLES = 2200;
export const MAX_RELIEF_VERTICES = 4400;
const trianglesPerBuilding = 110;
const streamedTrianglesPerBuilding = 54;
const focusedTrianglesPerBuilding = 104;
const trianglesPerSimpleReveal = 28;
const richTier = quality => quality === 'high' || quality === 'ultra';
export const NEAR_WINDOW_REVEAL_DEPTH = .18;
export const NEAR_WINDOW_REVEAL_STOREYS = 4;
const nearbyStreet = {};
const eligible = new Set([ARCH.GENERIC, ARCH.POMBALINE_BLOCK, ARCH.ART_DECO_APARTMENT,
  ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.MODERN_APARTMENT]);
const protectedFlags = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const heavy = new Set([STYLE.PORTO_HISTORIC, STYLE.LISBOA_BAIXA_CHIADO, STYLE.MINHO_GRANITE,
  STYLE.BEIRA_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.EVORA_HISTORIC]);
const light = new Set([STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN, STYLE.PORTO_MODERN, STYLE.SUBURBAN_GENERIC]);
const order = (a,b) => a.distance-b.distance || (a.b.id ?? 0)-(b.b.id ?? 0) || a.b.seed-b.b.seed;

export function reliefTrim(f, wallBits) {
  const row=decodeRegionalRow(wallBits,f.appearance[2]);
  if (f.style===STYLE.AZORES && f.material===MAT.PLASTER) return [.064,.061,.064];
  if (f.style===STYLE.ALGARVE && f.material===MAT.PLASTER) return southernBarraPigment(f.seed);
  if (f.style===STYLE.ALENTEJO_WHITE && f.material===MAT.PLASTER && !row) return southernBarraPigment(f.seed);
  if (row && !f.porto) return rowTrimLinear(row.trim);
  return linearTrim(f.trim);
}

function windowTrim(f, wallBits, rich) {
  if (f.belaVista!==undefined) return [.76,.73,.66];
  // Match bldRegionalCasing(3) on the same suburban architecture. The
  // traditional painted barra is still used on Algarve houses.
  if (rich && f.arch===ARCH.MODERN_APARTMENT && f.style===STYLE.ALGARVE && f.suburban)
    return [.943,.914,.842];
  return reliefTrim(f,wallBits);
}

export function facadeReliefDimensions(style, arch) {
  if (heavy.has(style)) return { reveal:.35, cornice:.55 };
  if (light.has(style) || arch === ARCH.MODERN_APARTMENT) return { reveal:.12, cornice:.25 };
  if (style === STYLE.ALGARVE || style === STYLE.ALENTEJO_WHITE) return { reveal:.19, cornice:.31 };
  return { reveal:.25, cornice:.41 };
}

// Requests without a camera distribute work across the road-facing fronts.
// The capped farthest-point sweep is stable across input order and avoids
// spending all the slots on the rows with the smallest setbacks.
function spreadFronts(candidates, count, size) {
  const selected = [];
  const streets = new Map();
  for (const candidate of candidates) {
    const street = streets.get(candidate.front.road) ?? { x:0,y:0,fronts:0,chosen:0 };
    street.x += candidate.x;
    street.y += candidate.y;
    street.fronts++;
    streets.set(candidate.front.road,street);
    candidate.street=street;
  }
  for (const street of streets.values()) {
    street.x /= street.fronts;
    street.y /= street.fronts;
  }
  for (const candidate of candidates) {
    const {x,y,street,front}=candidate;
    candidate.coverage = size - Math.hypot(x-size*.5,y-size*.5);
    candidate.access = Math.sqrt(street.fronts)*front.priority;
    candidate.centrality = Math.hypot(x-street.x,y-street.y);
  }
  while (selected.length<count && candidates.length) {
    let best=0;
    let score=-Infinity;
    for (let i=0; i<candidates.length; i++) {
      const {access,centrality,street,coverage,front,distance}=candidates[i];
      const rank = selected.length>0 && selected.length%4===0
        ? Math.min(20,coverage) - 6*Math.abs(distance)
        : selected.length<count*.45
        ? 16*access/(1+street.chosen) - centrality*.65 + .12*coverage
        : coverage*front.priority;
      if (rank>score) {
        score=rank;
        best=i;
      }
    }
    const [next] = candidates.splice(best,1);
    selected.push(next);
    next.street.chosen++;
    for (const candidate of candidates) {
      const coverage=Math.hypot(next.x-candidate.x,next.y-candidate.y);
      candidate.coverage = selected.length===1 ? coverage : Math.min(candidate.coverage,coverage);
    }
  }
  return selected;
}

export function facadeReliefContext(tile, opts, buildings, detail) {
  const consistent = opts.nearWindowReveals === true;
  const rich = consistent && richTier(opts.quality);
  // Hero detail builds every cut opening near the load eye (hero-openings.js).
  const hero = rich && heroOpeningsEnabled(opts) && opts.detailCenter;
  if ((tile.level ?? 0) !== 0 || opts.facadeRelief === false ||
      !consistent && (detail !== 2 || opts.quality === 'low')) return;
  const centre = consistent ? undefined : opts.detailCenter;
  const radius = opts.detailRadius ?? 150;
  const streamed = opts.streamedFacadeRelief || consistent;
  const traceRankedCredit=!rich || !!opts.onNearWindowRevealBudget;
  const streets = streamed && frontageIndex(tile,opts.neighbours,true);
  const exposure = consistent && (opts.quality!=='ultra' || opts.onWindowFacadeCandidate) &&
    frontageIndex(tile,opts.neighbours,true,true);
  const openSpace = consistent && !rich && wallVisibility(tile,buildings,opts.neighbours);
  const shopPoints = streamed && shopFrontPoints(tile.points);
  const signedPoints = new Set();
  const candidates = [];
  for (const b of buildings) {
    const arch = b.facadeArchetype ?? b.archetype;
    const retail = streamed && Boolean(b.flags & BF.HAS_SHOPS) && arch === ARCH.CONTEMPORARY;
    if (!(b.ring?.length >= 6) || b.flags & (consistent ? BF.LANDMARK | BF.UNDERGROUND : protectedFlags) ||
        b.structureKind || b.landmark || !streamed && b.userData?.synthetic ||
        !consistent && (!eligible.has(arch) && !retail || b.minHeight > .02 || b.material === MAT.GLASS)) continue;
    let distance = 0;
    if (centre) {
      distance = Infinity;
      for (let i=0; i<b.ring.length; i+=2)
        distance = Math.min(distance, Math.hypot(b.ring[i]-centre[0], b.ring[i+1]-centre[1]));
    }
    if (!streamed && distance > radius) continue;
    if (!streets) {
      candidates.push({ b,distance });
      continue;
    }
    const ring = cleanRing(b.ring);
    if (!ring) continue;
    const streetFronts = (range, maximumLength, all=false) => ring.flatMap((a,i)=>{
      const end=ring[(i+1)%ring.length], len=Math.hypot(end[0]-a[0],end[1]-a[1]);
      if (len<(centre ? 1.75 : 2.6) || len>maximumLength) return [];
      const ux=(end[0]-a[0])/len, uy=(end[1]-a[1])/len;
      const rx=centre && centre[0]-a[0], ry=centre && centre[1]-a[1];
      const toward=centre ? rx*uy-ry*ux : 0;
      const along=centre ? rx*ux+ry*uy : 0;
      const eyeDistance=toward>.35 ? Math.hypot(toward,along-Math.max(0,Math.min(len,along))) : Infinity;
      if (eyeDistance<range)
        return [{a,ux,uy,len,setback:eyeDistance,priority:3,road:nearbyStreet,eyeDistance}];
      const access=streets({a,ux,uy,len}) ?? (all && len>=8 ? [0,.5].map(t=>streets({
        a:[a[0]+t*len*ux,a[1]+t*len*uy],ux,uy,len:len*.5,
      })).filter(Boolean).sort((a,b)=>a.setback-b.setback)[0] : undefined);
      return access || all ? [{a,ux,uy,len,setback:Infinity,priority:0,...access,eyeDistance:Infinity}] : [];
    }).sort((a,b)=>a.eyeDistance-b.eyeDistance || b.priority-a.priority || a.setback-b.setback || b.len-a.len);
    const oldFronts = streetFronts(48,32);
    const front = oldFronts[0];
    if (front || consistent) {
      candidates.push({b,distance:front?.setback ?? Infinity,front,ring,
        fronts:oldFronts[0]?.eyeDistance<48 ? oldFronts.filter(f=>f.eyeDistance<48) : oldFronts.slice(0,1),
      });
    }
  }
  candidates.sort(order);
  const high = Math.min(MAX_RELIEF_TRIANGLES, MAX_RELIEF_VERTICES/2);
  const legacyCap = opts.quality === 'medium' ? high*.5 : high;
  const cap = rich ? scale({ high },opts.quality) : legacyCap;
  const legacyService = opts.quality === 'low' ? 0 : Math.floor(legacyCap*.18);
  const allowance = consistent ? (opts.quality === 'low' ? 0 : Math.floor(cap*.18)) : cap;
  const decoratedBudget = centre ? focusedTrianglesPerBuilding : streamedTrianglesPerBuilding;
  const full = streamed ? Math.floor(allowance*.32/decoratedBudget) : 0;
  if (!streamed) {
    const count=Math.floor(allowance/trianglesPerBuilding);
    return new Map(candidates.slice(0,count).map(({b})=>[b.ring,{ centre,remaining:trianglesPerBuilding,triangles:0 }]));
  }
  const ready = [];
  const complete = [];
  const ranked = [];
  const result = new Map(candidates.map(candidate => [candidate.b.ring,{
    streamed:true,windows:consistent,front:candidate.front,triangles:0,
    defer(mesh,start,wall,f) {
      const {a,nx,nz}=wall;
      const matches=front=>
        nx*front.uy+nz*front.ux>=.99 && Math.hypot(a[0]-nz*wall.uvOrigin-front.a[0],
          a[1]-nx*wall.uvOrigin-front.a[1])<=.08;
      if (consistent) {
        const near = hero && heroWall(wall,opts.detailCenter);
        const floors = planWindowFloors(f,wall,rich,near);
        const access = floors.length ?
          (exposure && exposure({a,ux:nz,uy:nx,len:wall.length})) || candidate.fronts.find(matches) : undefined;
        // Hero detail builds the street fronts near the eye. In that trial the
        // rich front flag marks the walls whose openings are built.
        const built=near && access &&
          heroOpenings(f,wall,windowTrim(f,wall.wallBits,rich),opts.detailCenter);
        if (rich && f.key==='bld.facade' && !f.utility && (!hero || built)) {
          const words=mesh.attrs.aAppearance.array;
          for (let i=start; i<start+4; i++) words[i*4] |= RICH_REVEAL_FRONT;
        }
        if (floors.length) {
          const trim=windowTrim(f,wall.wallBits,rich);
          complete.push({b:candidate.b,wall,floors,mesh,start,access,estate:f.belaVista!==undefined,
            ...(!rich && openSpace(wall)),
            x:(wall.a[0]+wall.b[0])*.5,y:(wall.a[1]+wall.b[1])*.5,
            rank: access ? 7*access.priority-Math.abs(access.setback-10)*.36 : -24,
            trim,surround:built || (rich ? windowSurrounds(f,wall,trim) : undefined)});
        }
        const old=traceRankedCredit && rankedWindowFace(candidate.b,candidate.ring,wall,f,streets);
        if (old) ranked.push({...old,b:candidate.b,wall,mesh});
      }
      const front=candidate.fronts.find(matches);
      if (!front || !allowance) return;
      if (f.belaVista!==undefined) return;
      const simple=planFacadeRelief(f,wall,{streamed:true,simple:true,remaining:trianglesPerSimpleReveal,
        front,eye:centre,serviceOnly:consistent});
      if (!simple) return;
      const makePlan=decorate=>{
        const detailed = decorate && planFacadeRelief(f,wall,{streamed:true,remaining:decoratedBudget,
          front,eye:centre,shopPoints,signedPoints,ring:candidate.ring,serviceOnly:consistent});
        return detailed?.openings?.length ? detailed : simple;
      };
      const emit=plan=>{
        const before=mesh.indexCount;
        emitFacadeRelief(mesh,start,wall,plan,wall.first);
        for (const opening of plan.openings) {
          if (opening.fascia) signedPoints.add(opening.fascia.id);
          if (opening.kind === 'shop') opts.onShopfront?.(candidate.b,wall,opening,plan.reveal);
        }
        return (mesh.indexCount-before)/3;
      };
      ready.push({...candidate,front,wall,distance:front.setback,makePlan,emit,
        x:front.a[0]+front.ux*front.len*.5,y:front.a[1]+front.uy*front.len*.5});
    },
  }]));
  result.emit=baseTriangles=>{
    ready.sort(order);
    const count=full+Math.floor((allowance-full*decoratedBudget)/trianglesPerSimpleReveal);
    const close = ready.filter(candidate=>Number.isFinite(candidate.front.eyeDistance)).slice(0,Math.ceil(count*.6));
    const featured = new Set(close);
    const selected=[...close,...spreadFronts(ready.filter(candidate=>!featured.has(candidate)),count-close.length,tile.size ?? 512)];
    if (!consistent) return selected.reduce((sum,candidate,i)=>sum+candidate.emit(candidate.makePlan(i<full)),0);
    const dated=selected.map((candidate,i)=>{
      const plan=candidate.makePlan(i<full);
      for (const opening of plan.openings) if (opening.fascia) signedPoints.add(opening.fascia.id);
      return {candidate,plan};
    });
    const previous=opts.quality==='low' ? new Set() : sizeRankedWindows(ranked,baseTriangles,legacyCap,legacyService);
    const rankedTriangles=ranked.reduce((sum,face)=>sum+(previous.has(face.wall) ? face.cost : 0),0);
    result.emitWindows=()=>{
      const windows=selectWindowFloors(complete,baseTriangles,rankedTriangles,previous,tile.size??512,opts);
      for (const {candidate,plan} of dated) {
        const window=windows.selected.get(candidate.wall);
        if (window) window.service=plan;
        else candidate.emit(plan);
      }
      emitWindowFloors(windows,opts);
    };
    return 0;
  };
  return result;
}

const fract = v => v - Math.floor(v);
const float = Math.fround;

// Same float hash as night-windows.js. Narrow the cuts slightly so the
// original shader remains responsible for the frame around the reveal.
function hash(x, y) {
  let a = fract(float(float(x) * float(.1031)));
  let b = fract(float(float(y) * float(.1031)));
  const dot = float(float(float(a * float(b+33.33)) + float(b * float(a+33.33))) + float(a * float(a+33.33)));
  a = float(a + dot);
  b = float(b + dot);
  return fract(float(float(a+b) * a));
}

function plotOpenings(f, length, bottom, ceiling, leftGrade, rightGrade, seed, storey, period, wall) {
  const prop = f.profile;
  const count = f.porto ? portoBayCount(length) : Math.max(1, Math.round(length / Math.max(f.bay,1)));
  const width = length / count;
  const entrance = Math.min(count-1, Math.floor(count * (.34+.32*seed)));
  const shopShare = (prop.groundFloors.find(([kind]) => kind === 'shopfront')?.[1] ?? 0) / 100;
  const irregular = prop.bays.rhythm === 'irregular';
  const boxes = [];
  for (let row=0; wall || row<=5; row++) {
    const floorH = row === 0 ? f.ground : storey;
    const floor = row === 0 ? 0 : f.ground + (row-1)*floorH;
    if (floor + .66 > ceiling) break;
    for (let column=0; column<count; column++) {
      const random = hash(float(float(column+float(seed*31))+float(length)),float(row+float(seed*71)));
      const alentejo=wall && prop.decoration.includes('alentejo-town');
      const originalOffset = irregular ? (hash(column,float(seed*39))-.5)*.15 : 0;
      const offset=alentejo ? originalOffset*1.48+(random-.5)*.15 : originalOffset;
      let centre = (column+.5-offset)*width;
      const pavement = (leftGrade + (rightGrade-leftGrade) * (column+.5-offset)/count);
      const threshold = pavement + .035;
      const headroom = Math.min(f.ground,f.roofline)-threshold-.12;
      let shop = row === 0 && headroom > 1.45 && Boolean(f.flags & BF.HAS_SHOPS) &&
        (column === entrance || random < .40+.53*shopShare);
      const material=wall?.materialWord;
      if (wall && (material>=RENDER && material<=MUTED+1 && (material&1) ||
          (wall.motifWord & (METRO|METRO_SHOPS)) === (METRO|METRO_SHOPS)))
        shop = row===0 && headroom>1.55 && column!==entrance;
      if (wall && (wall.placementWord & (BELT_WALL | BELT_SHOP)) === (BELT_WALL | BELT_SHOP) &&
          row===0 && column!==entrance)
        shop = wall.groundAccess && headroom>1.55 && (random<.78 || count<3);
      if (wall && !wall.groundAccess) shop=false;
      const door = row === 0 && !shop && column === entrance && headroom > 1.45 && (!wall || wall.groundAccess);
      // Shop bays close to a hash threshold can differ by one float ulp
      // across GPUs. Keep those, and curved openings, in the shader.
      if (!wall && row === 0 && f.flags & BF.HAS_SHOPS && column !== entrance &&
          Math.abs(random - (.40 + .53*shopShare)) < .018) continue;
      const kind = shop ? 'shop' : door ? 'door' : 'window';
      let halfW = prop.window.width*.5, halfH = prop.window.height*.5, centreH = .55;
      // The balcony rail is still painted on these bays. Keep its continuous
      // silhouette on one plane instead of slicing it at a recessed sash.
      if (!wall && (f.porto && (shop || door) && seed > .47 ||
          kind === 'window' && windowType(prop.window.type) === 1 ||
          row>0 && (period && row===1 || f.balcony && balconyType(prop.balcony.type)>0))) continue;
      if (wall && row>0 && f.balcony &&
          ((f.arch===ARCH.MODERN_APARTMENT || f.arch===ARCH.TERRACED_HOUSE) &&
            balconyType(prop.balcony.type)>=4 && random>=.36 ||
           f.appearance[1] & (RESIDENT_EARLY | RESIDENT_LATE) &&
            random<(f.appearance[1]&RESIDENT_EARLY ? .52 : .34))) continue;
      if (wall && (alentejo || prop.decoration.includes('minho-town'))) {
        if (alentejo) {
          centreH=.44+.19*random;
          halfW*=.72+.58*random;
          halfH*=.82+.40*seed;
          if (f.balcony && row===1 && column===entrance) {
            centreH=.44;
            halfH=.35;
          } else if (f.appearance[1]&TOWN_SASH_FINISH) {
            halfW*=.88;
            halfH*=.94;
          }
        } else if (row>0) {
          halfW*=.86+.28*random;
          halfH*=.94+.16*seed;
        }
      }
      if (wall && kind==='window') {
        const family=Math.floor(wall.motifWord/FAMILY)&7;
        if (f.coastalTown || family===SHORE || family===CERAMIC) {
          halfW=Math.min(.246,.581/width);
          halfH=.248;
          centreH=.557;
        }
        if (material===VILLA || material===VILLAGE || material===STREET) {
          const balcony=row>=1 && material!==VILLAGE && column===Math.floor(count*.5);
          halfW=balcony ? .278 : .188+.032*Number(random>=.5);
          halfH=balcony ? .352 : .244;
          centreH=balcony ? .471 : .556;
        }
        if (f.appearance[1]&PORCH && row===1 && column===Math.floor(count*.5)) {
          centreH=.435;
          halfH=.395;
        }
        if (f.regionalHomeSurface?.family===4) {
          halfW*=.69;
          halfH*=.72;
        }
        // Row zero still uses the belt opening profile on metro walls.
        // The unstyled profile is wider and would cut over the curb trim.
        if (row===0 && material>=RENDER && material<=MUTED+1) {
          const stack=(material&254)===POSTWAR ? 3 : 3+Math.floor(fract(seed*13.71)*3);
          const landing=column%stack===0 && count>=3;
          centre=(column+.5)*width;
          halfW=landing ? .117 : .192+.04*Number(random>=.45);
          halfH=landing ? .303 : .228;
          centreH=.562;
        }
      }
      if (wall && period && !f.porto && !prop.decoration.includes('minho-town') && row===1 &&
          (alentejo ? f.balcony && column===entrance : random>.37)) {
        const sill=.19/floorH, lintel=Math.min(.86,.55+halfH);
        centreH=(sill+lintel)*.5;
        halfH=(lintel-sill)*.5;
      }
      if (f.porto && row > 0) {
        const short = row > 1 && seed >= .45 && floor >= f.roofline - f.floor*1.18;
        const sill = short ? .23 : PORTO_BALCONY.sill;
        halfH = .5*((short ? .77 : .84+.06*seed)-sill);
        centreH = sill+halfH;
        halfW *= .88+.23*seed+.12*random;
      }
      if (row>0 && f.historicStreet &&
          (f.historicStreet<STREET_PERIOD.algarve || wall && f.historicStreet===STREET_PERIOD.projectedTimber)) {
        const sill = f.porto ? PORTO_BALCONY.sill : f.historicStreet===STREET_PERIOD.projectedTimber && row===1 ?
          .23 : .16/floorH;
        const lintel=Math.min(.86,Math.max(.61,(f.roofline-floor-.20)/floorH));
        halfH=.5*(lintel-sill);
        centreH=sill+halfH;
        halfW=Math.min(.56/width,Math.max(.33/width,halfW));
      }
      let low = floor+(centreH-halfH)*floorH, high = floor+(centreH+halfH)*floorH;
      if (shop || door) {
        low = threshold;
        high = low + Math.min(headroom,shop ? 2.40+shopShare*.70 :
          (/tall|portal/.test(prop.door) ? 2.38 : 1.99) + .22*seed);
        halfW = shop ? .34+.06*shopShare : Math.min(.24,(.43+.14*seed)/width);
      }
      if (wall && f.appearance[1]&ANGRA_CANTARIA_FINISH && row===0) {
        halfW=Math.min(halfW,(shop ? .55 : door ? .41 : .30)/width);
        if (!shop && !door) {
          low=Math.max(low,(centreH-.48/floorH)*floorH);
          high=Math.min(high,(centreH+.48/floorH)*floorH);
        }
      }
      if (wall && (f.porto && (shop || door) && seed>.47))
        high-=.80*Math.min((high-low)*.43,halfW*width*.8);
      else if (wall && kind==='window' && windowType(prop.window.type)===1)
        high-=.055*floorH;
      const insetX=wall ? Math.min(.015,Math.max(0,halfW*width-.20)) : .019;
      const insetZ=wall ? Math.min(.015,Math.max(0,(high-low-.40)*.5)) : .018;
      const x0 = centre - halfW*width + insetX, x1 = centre+halfW*width-insetX;
      const z0 = Math.max(low+insetZ,bottom+.025,pavement+.023), z1 = high-insetZ;
      if (x1-x0 < (wall ? .3999 : .36) || z1-z0 < (wall ? .3999 : .45) ||
          z1 > ceiling-(wall ? .025 : .22) || x0 < .07 || x1 > length-.07) continue;
      boxes.push({ x0,x1,z0,z1,kind,...(wall && {storey:row,bay:random}) });
    }
  }
  return boxes;
}

function wallOpenings(f,length,bottom,ceiling,leftGrade,rightGrade,wall) {
  const period = Boolean(f.appearance[1] & PERIOD_FRONT);
  const plots = f.appearance[1] & TOWN_BAY_FINISH && length>=MIN_TWO_TOWN_BAYS
    ? Math.max(Math.ceil(length/MAX_TOWN_FRONT),Math.round(length/7)) : 1;
  if (plots===1) return plotOpenings(f,length,bottom,ceiling,leftGrade,rightGrade,f.seed,f.floor,period,wall);
  const span=length/plots, grade=plot=>leftGrade+(rightGrade-leftGrade)*plot/plots;
  return Array.from({length:plots},(_,plot)=>{
    const colour=fract(plot*.618034+f.seed), seed=fract(f.seed+plot*.381966);
    const offset=plot*span;
    return plotOpenings(f,span,bottom,ceiling,grade(plot),grade(plot+1),seed,f.floor*(.90+.17*colour),period,wall)
      .map(o=>({...o,x0:o.x0+offset,x1:o.x1+offset}));
  }).flat();
}

// Prefer ordinary service windows and stair sashes. Loggias and resident
// enclosures can change size in the shader, so their rails stay on the wall.
function nearApartmentWindows(f, wall, ceiling, legacy=false, balconies=false) {
  const length = wall.frontageWidth;
  const count = Math.max(1, Math.round(length / Math.max(f.bay,1)));
  const span = length / count;
  const material = wall.materialWord;
  const belt = material >= RENDER && material <= MUTED+1;
  const stepped = (material & 254) === POSTWAR;
  const metro = Boolean(wall.motifWord & METRO);
  const beltWall = Boolean(wall.placementWord & BELT_WALL);
  const recent = Boolean(wall.placementWord & BELT_RECENT);
  const balcony = (material<64 || wall.placementWord & NORTH_WALL) && f.balcony;
  const balconyStyle=balconyType(f.profile.balcony.type);
  const resident = f.appearance[1] & (RESIDENT_EARLY | RESIDENT_LATE);
  const residentThreshold = f.appearance[1] & RESIDENT_EARLY ? .52 : .34;
  const stack = stepped ? 3 : 3 + Math.floor(fract(f.seed*13.71)*3);
  const irregular = f.profile.bays.rhythm === 'irregular';
  if (legacy && windowType(f.profile.window.type)===1) return [];
  const openings = legacy ? [] : plotOpenings(f,length,wall.bottom,Math.min(ceiling,f.ground),
    wall.leftGrade,wall.rightGrade,f.seed,f.floor,false,wall);
  for (let row=1; !legacy || row<=NEAR_WINDOW_REVEAL_STOREYS; row++) {
    const floor = f.ground + (row-1)*f.floor;
    if (floor + .66 > ceiling) break;
    for (let column=0; column<count; column++) {
      const randomness = hash(float(float(column+float(f.seed*31))+float(length)),float(row+float(f.seed*71)));
      const offset = irregular ? (hash(column,float(f.seed*39))-.5)*.15 : 0;
      let centre = column+.5-offset;
      let halfW = f.profile.window.width*.5;
      let low = .55-f.profile.window.height*.5, high = .55+f.profile.window.height*.5;
      let openLoggia=false;
      if (metro || beltWall) {
        const phase = fract(randomness*11.37+row*.38197);
        const spread = fract(randomness*7.319+row*.1741);
        const slot = belt ? column%stack : (column+Math.floor(f.seed*3))%(3+Number(f.seed>=.57));
        const landing = slot===0 && count>=3;
        const widthMix = beltWall ? fract(f.seed*11.014+.39) : .5;
        const loggia = !landing && (slot<(recent || beltWall && widthMix<.29 ? 1.5 : 2.5) || phase>.61);
        const infill = recent ? .83 : beltWall ? .29+.39*widthMix : f.seed<.52 ? .44 : .57;
        if (loggia && (legacy || phase>infill || resident && randomness<residentThreshold)) continue;
        openLoggia=loggia;
        centre = column+.5+(loggia ? (spread-.5)*.081 : 0);
        halfW = landing ? .118 : loggia ? .248+.058*spread : .198+.039*spread;
        low = loggia ? .207 : .27+.07*spread;
        high = landing ? .83 : .77+.056*phase;
      } else if (belt) {
        const slot = column%stack;
        const landing = slot===0 && count>=3;
        const loggia = !landing && (slot<2.5 || stepped);
        if (loggia && (legacy || (material & 254)!==RECENT && randomness>(stepped ? .30 : .48)) ||
            balcony && resident && randomness<residentThreshold) continue;
        openLoggia=loggia;
        centre = column+.5;
        halfW = landing ? .117 : loggia ? .298 : .192+.04*Number(randomness>=.45);
        const midpoint=loggia ? .509 : .562;
        low = midpoint-(landing ? .303 : loggia ? .353 : .228);
        high = 2*midpoint-low;
      } else if (!legacy && material===FLATS) {
        const landing=column%(f.seed<.5 ? 3 : 4)===0 && count>=3;
        const loggia=!landing;
        if (loggia && (randomness>.56 || resident && randomness<residentThreshold)) continue;
        openLoggia=loggia;
        centre=column+.5;
        halfW=landing ? .116 : .278;
        const midpoint=landing ? .556 : .471;
        low=midpoint-(landing ? .316 : .352);
        high=2*midpoint-low;
      } else if (!legacy && material>=64 && material<112 && count>=3 && column!==Math.floor(count*.5)) {
        if (randomness>.42 || balcony && resident && randomness<residentThreshold) continue;
        openLoggia=true;
        halfW=.314;
        low=.215;
        high=.849;
      } else if (balcony && (resident && randomness<residentThreshold ||
        balconyStyle>=4 && randomness>=.36 || legacy && balconyStyle>0 && balconyStyle<4 && randomness>=.30)) continue;
      const x0 = (centre-halfW)*span+.013, x1 = (centre+halfW)*span-.013;
      const z0 = floor+low*f.floor+.013, z1 = floor+high*f.floor-.013;
      if (x1-x0 >= (legacy ? .36 : .4) && z1-z0 >= (legacy ? .45 : .4) && z1 <= ceiling-(legacy ? .16 : .025))
        openings.push({x0,x1,z0,z1,kind:'window',storey:row,...(balconies && openLoggia && {loggia:true})});
    }
  }
  return openings;
}

function orthogonalPieces(length, bottom, ha, hb, openings) {
  const pieces = [];
  const horizontal = [...new Set(openings.flatMap(({z0,z1}) => [z0,z1]))].sort((a,b)=>a-b);
  let z = bottom;
  for (const top of horizontal) {
    const cuts = openings.filter(o => o.z0 < top && o.z1 >= top).sort((a,b)=>a.x0-b.x0);
    let x = 0;
    for (const cut of cuts) {
      if (cut.x0 > x+.001) pieces.push([x,cut.x0,z,top,top]);
      x = Math.max(x,cut.x1);
    }
    if (length > x+.001) pieces.push([x,length,z,top,top]);
    z = top;
  }
  pieces.push([0,length,z,ha,hb]);
  return pieces;
}

function complexFacade(f, wall, streamed) {
  return f.variant || f.coastalTown || f.fabric || f.schist || f.town ||
    f.profile.decoration.some(type => (!streamed && type === 'island-town-cantaria') ||
      type === 'minho-town' || type === 'dry-stone-schist') ||
    f.appearance[1] & (ANGRA_CANTARIA_FINISH | PORCH) ||
    !streamed && (f.appearance[1] & PERIOD_FRONT ||
      f.appearance[1] & TOWN_BAY_FINISH && wall.length>=MIN_TWO_TOWN_BAYS);
}

// Size the allowance already spent by Round 52. This reuses the former
// ranked plans without emitting any duplicate geometry. Credit only the
// accepted frontages, within the original triangle and transfer limits.
function rankedWindowFace(b,ring,wall,f,streets) {
  const {length,bottom,ha,hb,leftGrade,rightGrade,wallBits,uvOrigin,frontageWidth,a,nx,nz}=wall;
  const estate=f.belaVista!==undefined, modern=f.arch===ARCH.MODERN_APARTMENT;
  const arch=b.facadeArchetype??b.archetype;
  const retail=arch===ARCH.CONTEMPORARY && Boolean(b.flags&BF.HAS_SHOPS);
  if (!wall.legacyRelief || f.key!=='bld.facade' || f.utility || b.flags&protectedFlags ||
      b.minHeight>.02 || b.material===MAT.GLASS || !eligible.has(arch) && !retail ||
      !estate && (modern ? f.variant : complexFacade(f,wall,true)) ||
      (f.porto && (!(wallBits&PORTO_WALL.frontage) || wallBits>>PARTY_WALL_SHIFT)) ||
      uvOrigin>=.001 || Math.abs(length-frontageWidth)>=.001 || length<2.6 || length>100) return;
  const full=ring.map((point,i)=>{
    const end=ring[(i+1)%ring.length], dx=end[0]-point[0], dy=end[1]-point[1];
    const len=Math.hypot(dx,dy);
    return {a:point,ux:dx/len,uy:dy/len,len};
  }).find(edge=>edge.len>=2.6 && edge.len<=100 && nx*edge.uy+nz*edge.ux>=.99 &&
    Math.hypot(a[0]-nz*uvOrigin-edge.a[0],a[1]-nx*uvOrigin-edge.a[1])<=.08);
  if (!full) return;
  const highest=Math.min(ha,hb), ceiling=Math.min(highest,f.ground+(modern ? 2 : 3)*f.floor);
  if (highest-bottom<2.5) return;
  const openings=estate ? belaVistaRevealWindows(f,length,bottom,highest,true) :
    modern ? nearApartmentWindows(f,wall,ceiling,true) :
    wallOpenings(f,length,bottom,ceiling,leftGrade,rightGrade).filter(o=>o.kind==='window');
  if (!openings.length || openings.some((o,i)=>o.x0<.04 || o.x1>length-.04 ||
      openings.slice(0,i).some(other=>other.x0<o.x1 && other.x1>o.x0 && other.z0<o.z1 && other.z1>o.z0))) return;
  const panels=orthogonalPieces(length,bottom,ha,hb,openings);
  const tessellation=openings.length<=44 && panels.length>3*openings.length+1 ?
    triangulatePolygon([[0,bottom],[length,bottom],[length,hb],[0,ha]],openings.map(({x0,x1,z0,z1})=>
      [[x0,z0],[x0,z1],[x1,z1],[x1,z0]])) : undefined;
  const front=streets(full) ?? (full.len>=8 ? [streets({...full,len:full.len*.5}),
    streets({...full,a:[full.a[0]+full.ux*full.len*.5,full.a[1]+full.uy*full.len*.5],len:full.len*.5})]
    .filter(Boolean).sort((a,b)=>a.setback-b.setback)[0] : undefined);
  return {front,openings,residential:estate||modern,x:full.a[0]+full.ux*full.len*.5,y:full.a[1]+full.uy*full.len*.5,
    vertices:(tessellation?.points.length ?? panels.length*4)+openings.length*20,
    cost:(tessellation ? tessellation.indices.length/3 : panels.length*2)+openings.length*10-2};
}

function sizeRankedWindows(faces,base,cap,service) {
  const chosen=new Set(), rejected=new Set(), coverage=new Map(), buildings=new Map();
  let triangles=Math.min(cap-service,Math.floor(base*.10)+Math.min(1024,faces.length*12,
    Math.max(0,base-cap*.25)*8));
  let bytes=base>=cap*4 ? faces.length*1024 : Infinity;
  const originalCounts=new Map(faces.map(({mesh})=>[mesh,mesh.indexCount]));
  const stride=faces[0] && 32+Object.values(faces[0].mesh.attrs).reduce((sum,{array,itemSize})=>
    sum+array.BYTES_PER_ELEMENT*itemSize,0);
  faces.sort((a,b)=>(a.b.id ?? 0)-(b.b.id ?? 0) || a.wall.a[0]-b.wall.a[0] || a.wall.a[1]-b.wall.a[1]);
  function sector(face) {
    return Math.floor(face.x/64)*32+Math.floor(face.y/64);
  }
  while (triangles>=10) {
    let best,score=-Infinity;
    for (const face of faces) {
      if (face.cost>triangles || face.vertices*stride+face.cost*12>bytes ||
          chosen.has(face.wall)||rejected.has(face.wall)) continue;
      const road=face.front ? 12+2*face.front.priority-Math.min(face.front.setback,18)*.55 : 0;
      const rank=18*Number(face.residential)+road+Math.max(0,20-Math.hypot(face.x-256,face.y-256)*.065)
        +Math.min(face.wall.length,40)*.56+Math.min(face.openings.length,8)*.55-face.cost*.030
        -45*(coverage.get(sector(face)) ?? 0)-17*(buildings.get(face.b) ?? 0);
      if (rank>score) { best=face; score=rank; }
    }
    if (!best) break;
    if (coversOpening(best.mesh,best.wall,best.openings,originalCounts.get(best.mesh))) {
      rejected.add(best.wall);
      continue;
    }
    chosen.add(best.wall);
    triangles-=best.cost;
    bytes-=best.vertices*stride+best.cost*12;
    coverage.set(sector(best),(coverage.get(sector(best)) ?? 0)+1);
    buildings.set(best.b,(buildings.get(best.b) ?? 0)+1);
  }
  return chosen;
}

function planWindowFloors(f, wall, rich, lift=false) {
  const {length,frontageWidth,uvOrigin,bottom,ha,hb,leftGrade,rightGrade,wallBits} = wall;
  const modern = f.arch===ARCH.MODERN_APARTMENT;
  if (f.key!=='bld.facade' || f.utility || length<.45 || frontageWidth<1.15 ||
      !(f.floor>=.3) || !Number.isFinite(f.roofline) ||
      [ARCH.ROOF_ONLY,ARCH.RUIN,ARCH.FORTIFICATION].includes(f.arch) ||
      f.porto && !(wallBits & PORTO_WALL.frontage)) return [];
  const ceiling = Math.min(ha,hb,f.roofline);
  const gradeAt = u=>leftGrade+(rightGrade-leftGrade)*u/frontageWidth;
  const openings = f.belaVista!==undefined ? belaVistaRevealWindows(f,frontageWidth,bottom,ceiling,true,true,wall,rich)
    : modern ? nearApartmentWindows(f,wall,ceiling,false,rich)
    : wallOpenings(f,frontageWidth,bottom,ceiling,leftGrade,rightGrade,wall);
  const partySteps=wallBits>>PARTY_WALL_SHIFT;
  const party=partySteps>0 ? partySteps*f.roofline/PARTY_WALL_STEPS : -Infinity;
  const byStorey = new Map();
  for (let o of openings) {
    // Hero walls raise a street opening on sloping ground to its higher
    // end instead of leaving it painted; the built threshold fills the step.
    const grade=Math.max(bottom,party,gradeAt(o.x0),gradeAt(o.x1));
    if (lift && o.storey===0 && o.z0<grade && grade-o.z0<.4 && o.z1-grade>1.7)
      o={...o,z0:grade+.012,lift:grade+.012-o.z0};
    if (o.x0 < uvOrigin+.025 || o.x1 > uvOrigin+length-.025 ||
        o.z0< Math.max(bottom,party,gradeAt(o.x0),gradeAt(o.x1)) || o.z1>ceiling-.001) continue;
    const row=byStorey.get(o.storey) ?? [];
    row.push({...o,x0:o.x0-uvOrigin,x1:o.x1-uvOrigin});
    byStorey.set(o.storey,row);
  }
  return [...byStorey.entries()].sort((a,b)=>a[0]-b[0]).map(([storey,row])=>{
    row.sort((a,b)=>a.x0-b.x0);
    const low=Math.min(...row.map(o=>o.z0)), high=Math.max(...row.map(o=>o.z1));
    const aligned=row.every(o=>o.z0===low && o.z1===high);
    // The aligned route replaces a wall quad with the same outer caps plus
    // one pier split per opening. Sloping ground and mixed windows use the
    // same wall plane, split into columns up to the highest head in the row.
    return {storey,row,low,high,aligned,cost:row.length*(aligned ? 12 : 16)+(aligned ? 4 : 2)};
  });
}

function windowWallPanels(wall, floors) {
  const {length,bottom,ha,hb}=wall;
  const panels=[];
  let base=bottom;
  for (const {row,low,high,aligned} of floors) {
    if (aligned && low>base) panels.push([0,length,base,low,low]);
    let left=0;
    for (const o of row) {
      if (o.x0>left) panels.push([left,o.x0,aligned ? low : base,high,high]);
      if (!aligned && o.z0>base) panels.push([o.x0,o.x1,base,o.z0,o.z0]);
      if (o.z1<high) panels.push([o.x0,o.x1,o.z1,high,high]);
      left=o.x1;
    }
    if (left<length) panels.push([left,length,aligned ? low : base,high,high]);
    base=high;
  }
  panels.push([0,length,base,ha,hb]);
  return panels;
}

// Estimate the view from the available public realm, not from a viewer.
// Opposite footprints close short alley views, while open courts and
// street junctions give their upper apertures room to be read.
function wallVisibility(tile, buildings, neighbours=[]) {
  const cells=new Map(), seen=new Set(), size=32;
  const key=(x,y)=>Math.floor(x/size)*65536+Math.floor(y/size);
  for (const [source,records] of [[tile,buildings],...neighbours.map(source=>[source,source.buildings??[]])]) {
    const dx=(source.originX??0)-(tile.originX??0), dy=(source.originY??0)-(tile.originY??0);
    for (const building of records) {
      if (building.id && seen.has(building.id) || !building.ring || !(building.height>=2.2) ||
          building.minHeight>=3 || building.flags&BF.UNDERGROUND) continue;
      const local=cleanRing(building.ring);
      if (!local) continue;
      if (building.id) seen.add(building.id);
      const ring=dx || dy ? local.map(([x,y])=>[x+dx,y+dy]) : local;
      let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
      for (const [x,y] of ring) {
        left=Math.min(left,x);
        right=Math.max(right,x);
        bottom=Math.min(bottom,y);
        top=Math.max(top,y);
      }
      const footprint={ring,left,right,bottom,top};
      for (let x=Math.max(-48,Math.floor(left/size)); x<=Math.min(64,Math.floor(right/size)); x++)
        for (let y=Math.max(-48,Math.floor(bottom/size)); y<=Math.min(64,Math.floor(top/size)); y++) {
          const c=x*65536+y, entries=cells.get(c)??[];
          entries.push(footprint);
          cells.set(c,entries);
        }
    }
  }
  return ({a,b,nx,nz})=>{
    const x=(a[0]+b[0])*.5,y=(a[1]+b[1])*.5;
    const facing=Math.round(Math.atan2(nx,-nz)*4/Math.PI+4)%8;
    const observerCells=new Set();
    let space=0;
    for (const spread of [-.40,0,.40]) {
      for (const distance of [4,8,13,19,26,34,44,55,67]) {
        const px=x+distance*(nx+spread*nz), py=y+distance*(-nz+spread*nx);
        if (cells.get(key(px,py))?.some(({ring,left,right,bottom,top})=>
          px>=left && px<=right && py>=bottom && py<=top && containsPoint(ring,px,py))) break;
        space=Math.max(space,distance);
        if (distance>=13) observerCells.add((Math.floor(px/24)*16384+Math.floor(py/24))*8+facing);
      }
    }
    return {space,observerCells};
  };
}

function allocateVisibleFronts(faces, allowance, previous, size, rich) {
  const neighbourhoods=new Map(), roads=new Map(), lots=new Map(), seenBy=new Map();
  for (const face of faces) for (const floor of face.floors) floor.kept=false;
  for (const face of faces) {
    const tx=Math.floor(face.x/64),ty=Math.floor(face.y/64);
    face.neighbourhood=[tx,ty].join('/');
    const centrality=Math.hypot(face.x-64*(tx+.5),face.y-64*(ty+.5));
    face.lot=[face.b.id,face.neighbourhood].join('/');
    const roadFacing=Math.round(Math.atan2(face.wall.nx,-face.wall.nz)*2/Math.PI+2)%4;
    face.corridor=face.access && [face.access.road.id,roadFacing].join('/');
    // Footprints are owned by one tile even when a frontage sits inside
    // the neighbouring one. Count the outward-facing perimeter there too.
    const east=face.x<-8 ? -1 : face.x>size+8 ? 1 : 0;
    const north=face.y<-8 ? -1 : face.y>size+8 ? 1 : 0;
    face.crossesTile=(east*face.wall.nx-north*face.wall.nz)>.22;
    // Keep the first upper windows in the same assignment as the ground
    // frontage. Otherwise an entire dense district can consume the cap
    // before one vertical rhythm survives at street height.
    face.pack=face.floors.slice(0,face.b.levels>=3 ? 3 : 2);
    face.price=face.pack.reduce((sum,floor)=>sum+floor.cost,0);
    face.priority=face.rank+Math.min(face.wall.length,24)*.36+
      Math.min(32,face.space)*.62+4.5*Math.min(4,face.pack.length) -
      .015*face.price+9*Number(previous.has(face.wall))-centrality*.75;
  }
  let perimeter=Math.min(225,Math.floor(allowance*.048));
  // Rich tiers still cover different streets before paying for the higher
  // floors, then extend the selected fronts all the way up where they fit.
  const upperReserve=rich ? Math.floor(allowance*.44) : 0;
  allowance-=upperReserve;
  while (allowance>=16) {
    let best, score=-Infinity;
    for (const face of faces) {
      if (face.price>allowance || face.floors[0].kept) continue;
      let novelView=0;
      for (const observer of face.observerCells) novelView+=1/(1+(seenBy.get(observer) ?? 0));
      const priority=face.priority+12*novelView/(5+face.observerCells.size)
        -30*(neighbourhoods.get(face.neighbourhood) ?? 0)
        -8*(roads.get(face.corridor) ?? 0)-25*(lots.get(face.lot) ?? 0)+
        60*Number(face.crossesTile && face.price<=perimeter);
      if (priority>score || priority===score && (face.b.id<best.b.id ||
          face.b.id===best.b.id && (face.x<best.x || face.x===best.x && face.y<best.y))) {
        best=face;
        score=priority;
      }
    }
    if (!best) break;
    allowance-=best.price;
    if (best.crossesTile) perimeter-=best.price;
    neighbourhoods.set(best.neighbourhood,(neighbourhoods.get(best.neighbourhood) ?? 0)+1);
    if (best.corridor) roads.set(best.corridor,(roads.get(best.corridor) ?? 0)+1);
    lots.set(best.lot,(lots.get(best.lot) ?? 0)+1);
    for (const observer of best.observerCells) seenBy.set(observer,(seenBy.get(observer) ?? 0)+1);
    for (const floor of best.pack) floor.kept=true;
  }
  allowance+=upperReserve;
  if (rich) {
    const fronts=faces.filter(face=>face.floors[0].kept).sort((a,b)=>
      b.priority-a.priority || a.b.id-b.b.id || a.x-b.x || a.y-b.y);
    for (const face of fronts) {
      for (const floor of face.floors) {
        if (floor.kept) continue;
        if (floor.cost>allowance) break;
        floor.kept=true;
        allowance-=floor.cost;
      }
    }
  }
  // Spend a remainder on another complete floor. Add from the wall base
  // upwards, with lower structures first and stable frontage tie breaks.
  const remaining=faces.flatMap(face=>face.floors.map(floor=>({face,floor})))
    .sort((a,b)=>a.floor.storey-b.floor.storey || b.face.priority-a.face.priority ||
      a.face.b.height-b.face.b.height || a.face.b.id-b.face.b.id || a.face.x-b.face.x || a.face.y-b.face.y);
  for (const {face,floor} of remaining) {
    if (!floor.kept && floor.cost<=allowance &&
        face.floors.every(lower=>lower.storey>=floor.storey || lower.kept)) {
      floor.kept=true;
      allowance-=floor.cost;
    }
  }
}

function selectWindowFloors(faces,baseTriangles,rankedTriangles,previous,size,opts) {
  const high=baseTriangles+rankedTriangles;
  const rich=richTier(opts.quality);
  const buildings=(!rich || opts.onNearWindowRevealBudget) ? new Map() : undefined;
  let required=0, eligibleOpenings=0, requestedOpenings=0;
  for (const face of faces) {
    let building=buildings?.get(face.b);
    if (buildings && !building) {
      building={id:face.b.id,height:face.b.height,levels:face.b.levels,floors:new Map(),
        eligibleOpenings:0,selectedOpenings:0};
      buildings.set(face.b,building);
    }
    face.building=building;
    const admit=!rich || opts.quality==='ultra' || face.estate || !!face.access || Boolean(face.surround?.hero);
    for (const floor of face.floors) {
      if (building) {
        const peer=building.floors.get(floor.storey) ?? [];
        peer.push(floor);
        building.floors.set(floor.storey,peer);
        building.eligibleOpenings+=floor.row.length;
      }
      floor.kept=admit;
      if (admit) {
        required+=floor.cost;
        requestedOpenings+=floor.row.length;
      }
      eligibleOpenings+=floor.row.length;
    }
  }
  // The shared multiplier remains the starting point. The rich L0 purchase
  // grows to the demand of its tile-owned aperture scope, independent of eye.
  const dedicatedTriangles=rich ? scaleBuildingBudget({ high },opts.quality,baseTriangles+required)-high
    : Math.floor(high*.15);
  const allowance=rankedTriangles+dedicatedTriangles;
  const tall=buildings && [...buildings.values()];
  function trim(floors) {
    for (const floor of floors) {
      floor.kept=false;
      required-=floor.cost;
    }
  }
  const ground=faces.reduce((sum,{floors})=>sum+(floors.find(f=>f.storey===0)?.cost ?? 0),0);
  if (!rich && ground<=allowance) {
    const tops=tall.flatMap(b=>[...b.floors.entries()].map(([storey,floors])=>({b,storey,floors,
      top:Math.max(...floors.map(floor=>floor.high))}))).sort((a,b)=>
      b.top-a.top || b.b.height-a.b.height || a.b.id-b.b.id || b.storey-a.storey);
    for (const {storey,floors} of tops) {
      if (required<=allowance) break;
      if (storey>0) trim(floors);
    }
  } else if (!rich) {
    allocateVisibleFronts(faces,allowance,previous,size,rich);
  }
  const selected=new Map(), originalCounts=new Map(faces.map(({mesh})=>[mesh,mesh.indexCount]));
  const blockers=rich ? new Map([...originalCounts].map(([mesh,end])=>[mesh,openingBlockers(mesh,end)])) : undefined;
  let used=0, selectedOpenings=0, coveredOpenings=0;
  for (const face of faces) {
    const {wall,floors,mesh,building}=face;
    const kept=floors.filter(floor=>floor.kept);
    if (opts.onWindowFacadeCandidate) opts.onWindowFacadeCandidate(face.b,wall,
      {...face.access,score:face.priority,openSpace:face.space,lowestBandCost:face.price},
      floors.reduce((sum,f)=>sum+f.cost,0),Boolean(kept.length));
    let openings=kept.flatMap(floor=>floor.row);
    if (!openings.length) continue;
    // Do not count filled holes as reveals. Keep the affected plane solid
    // if another wall occupies it, and record the coverage separately.
    if (rich) {
      const covered=blockers.get(mesh)(wall);
      if (covered.length) {
        const unobscured=openings.filter(o=>!covered.some(bounds=>openingOverlaps(o,...bounds)));
        coveredOpenings+=openings.length-unobscured.length;
        if (!unobscured.length) continue;
        if (unobscured.length!==openings.length) {
          const visible=new Set(unobscured);
          for (let i=kept.length-1;i>=0;i--) {
            const floor=kept[i], row=floor.row.filter(o=>visible.has(o));
            if (!row.length) kept.splice(i,1);
            else if (row.length!==floor.row.length) kept[i]={...floor,row,partlyCovered:true};
          }
          openings=unobscured;
        }
      }
    } else if (coversOpening(mesh,wall,openings,originalCounts.get(mesh))) {
      coveredOpenings+=openings.length;
      continue;
    }
    const disjoint=kept.every((floor,i)=>i===0 || floor.low>=kept[i-1].high) &&
      kept.every(floor=>floor.row.every((o,i)=>i===0 || o.x0>=floor.row[i-1].x1));
    const panels=disjoint ? windowWallPanels(wall,kept) :
      orthogonalPieces(wall.length,wall.bottom,wall.ha,wall.hb,openings);
    const cost=panels.length*2+10*openings.length-2;
    if (!rich && used+cost>allowance) continue;
    used+=cost;
    selected.set(wall,{...face,openings,panels});
    if (building) for (const floor of floors) {
      const emitted=kept.find(keptFloor=>keptFloor.storey===floor.storey);
      if (emitted) floor.emitted=emitted.partlyCovered ? 'partial' : true;
    }
    selectedOpenings+=openings.length;
    if (building) building.selectedOpenings+=openings.length;
  }
  return {selected,report:opts.onNearWindowRevealBudget && {
    baseTriangles,rankedTriangles,dedicatedTriangles,allowance:rich ? Math.max(allowance,used) : allowance,
    used,eligibleOpenings,selectedOpenings,coveredOpenings,
    ...(rich && {requestedOpenings,effectiveMultiplier:1+(Math.max(allowance,used)-rankedTriangles)/Math.max(1,high)}),
    streetFallback:!rich && ground>allowance,trimmedBuildings:tall.filter(b=>b.eligibleOpenings!==b.selectedOpenings)
      .sort((a,b)=>b.height-a.height || a.id-b.id).map(
      ({id,height,levels,floors,eligibleOpenings,selectedOpenings})=>{
        const numbered=[...floors.entries()].sort((a,b)=>a[0]-b[0]);
        return {id,height,levels,eligibleOpenings,selectedOpenings,
          retainedStoreys:numbered.filter(([,rows])=>rows.every(f=>f.emitted===true)).map(([n])=>n),
          partiallyRetainedStoreys:numbered.filter(([,rows])=>rows.some(f=>f.emitted)&&!rows.every(f=>f.emitted===true)).map(([n])=>n),
          trimmedStoreys:numbered.filter(([,rows])=>!rows.some(f=>f.emitted)).map(([n])=>n).reverse()};
      })}};
}

function emitWindowFloors({selected,report},opts) {
  const fast=richTier(opts.quality);
  if (fast) {
    const capacities=new Map();
    for (const {mesh,openings,panels,service} of selected.values()) {
      const quads=panels.length+5*openings.length+12*(service?.openings.length ?? 0);
      capacities.set(mesh,(capacities.get(mesh) ?? 0)+quads);
    }
    for (const [mesh,quads] of capacities) mesh.reserve(4*quads,6*quads);
  }
  const standard=fast ? selectWindowSurrounds([...selected.values()].filter(face=>!face.surround?.hero),
    opts.quality,opts.detailCenter) : undefined;
  const everyOpening={ size:1, has:()=>true };
  for (const {b,wall,mesh,start,trim,openings,panels:outerPanels,service,surround} of selected.values()) {
    const hero=Boolean(fast && surround?.hero);
    const built=hero ? everyOpening : standard;
    let panels=outerPanels;
    const decorated=openings.map(o=>{
      if (o.kind==='window') return o;
      const fixture=service?.openings.find(s=>s.kind===o.kind && s.x0<o.x1 && s.x1>o.x0);
      // Hero shopfronts build their own transom bar and awning.
      if (fixture && hero)
        return {...fixture,...o,transom:undefined,awning:undefined,heroAwning:Boolean(fixture.awning)};
      return fixture ? {...fixture,...o} : o;
    });
    if (service && !openings.some(o=>o.storey===0)) {
      const upper=Math.min(...openings.map(o=>o.z0));
      const lower=service.openings.filter(o=>o.z1<upper);
      if (lower.length) {
        const [left,right,,highL,highR]=panels[0];
        const split=Math.min(upper,highL,highR);
        if (left===0 && right===wall.length && split>Math.max(...lower.map(o=>o.z1))) {
          decorated.push(...lower);
          panels=[...orthogonalPieces(wall.length,wall.bottom,split,split,lower),
            ...panels.slice(1)];
        }
      }
    }
    const backings=fast && opts.onNearWindowReveal ? new Map() : undefined;
    const onBacking=backings && ((opening,first)=>backings.set(opening,first));
    emitFacadeRelief(mesh,start,wall,{openings:decorated,panels,reveal:surround?.hero ? HERO_REVEAL_DEPTH : NEAR_WINDOW_REVEAL_DEPTH,
      simple:true,starter:true,cheap:true,fast,trim,cornice:service?.cornice,plinth:service?.plinth,onBacking,
      surround:built?.size && surround ? {built,emit:surround.emit,hero:surround.hero,
        onBuilt:opts.onWindowSurround && ((opening,result)=>opts.onWindowSurround(b,wall,opening,result))} : undefined},wall.first);
    for (const opening of openings) {
      const backingFirst=opening.kind==='window' ? backings?.get(opening) : undefined;
      opts.onNearWindowReveal?.(b,wall,opening,NEAR_WINDOW_REVEAL_DEPTH,{openingCount:openings.length,
        ...(backingFirst!==undefined && {mesh,backingFirst})});
    }
    for (const opening of decorated)
      if (opening.kind==='shop' && opening.board) opts.onShopfront?.(b,wall,opening,NEAR_WINDOW_REVEAL_DEPTH);
  }
  opts.onNearWindowRevealBudget?.(report);
}

// Reuse a tile-local broad phase for the original wall triangles. The full
// stock has thousands of openings, so scanning the entire batch for each
// frontage would make the near worker quadratic.
function openingBlockers(mesh,end) {
  const {positions,normals,indices}=mesh;
  const cells=new Map(), large=[];
  const cell=value=>Math.floor(value/16);
  for (let i=0;i<end;i+=3) {
    const p0=indices[i]*3, p1=indices[i+1]*3, p2=indices[i+2]*3;
    if (Math.abs(normals[p0+1])>.1) continue;
    const x0=cell(Math.min(positions[p0],positions[p1],positions[p2]));
    const x1=cell(Math.max(positions[p0],positions[p1],positions[p2]));
    const z0=cell(Math.min(positions[p0+2],positions[p1+2],positions[p2+2]));
    const z1=cell(Math.max(positions[p0+2],positions[p1+2],positions[p2+2]));
    if ((x1-x0+1)*(z1-z0+1)>64) {
      large.push(i);
      continue;
    }
    for (let x=x0;x<=x1;x++) for (let z=z0;z<=z1;z++) {
      const key=x*65536+z, entries=cells.get(key);
      if (entries) entries.push(i);
      else cells.set(key,[i]);
    }
  }
  return ({a,b,nx,nz,ground,first,length})=>{
    const found=[], visited=new Set();
    const overlap=i=>{
      if (i===first || i===first+3 || visited.has(i)) return;
      visited.add(i);
      const p0=indices[i]*3, p1=indices[i+1]*3, p2=indices[i+2]*3;
      if (normals[p0]*nx+normals[p0+2]*nz<.99) return;
      const e0=positions[p0]-a[0], e1=positions[p1]-a[0], e2=positions[p2]-a[0];
      const n0=positions[p0+2]+a[1], n1=positions[p1+2]+a[1], n2=positions[p2+2]+a[1];
      if (Math.abs(e0*nx+n0*nz)>.003 || Math.abs(e1*nx+n1*nz)>.003 || Math.abs(e2*nx+n2*nz)>.003) return;
      const s0=e0*nz-n0*nx, s1=e1*nz-n1*nx, s2=e2*nz-n2*nx;
      const minX=Math.min(s0,s1,s2), maxX=Math.max(s0,s1,s2);
      if (maxX<.03 || minX>length-.03) return;
      const h0=positions[p0+1]-ground, h1=positions[p1+1]-ground, h2=positions[p2+1]-ground;
      found.push([minX,maxX,Math.min(h0,h1,h2),Math.max(h0,h1,h2),s0,h0,s1,h1,s2,h2]);
    };
    const x0=cell(Math.min(a[0],b[0])-.004), x1=cell(Math.max(a[0],b[0])+.004);
    const z0=cell(-Math.max(a[1],b[1])-.004), z1=cell(-Math.min(a[1],b[1])+.004);
    for (let x=x0;x<=x1;x++) for (let z=z0;z<=z1;z++) {
      const entries=cells.get(x*65536+z);
      if (entries) for (const i of entries) overlap(i);
    }
    for (const i of large) overlap(i);
    return found;
  };
}

function openingOverlaps({x0,x1,z0,z1},minX,maxX,minZ,maxZ,a,az,b,bz,c,cz) {
  if (x0>=maxX-.002 || x1<=minX+.002 || z0>=maxZ-.002 || z1<=minZ+.002) return false;
  // Rectangle axis rejection above, then the three triangle edge axes.
  // A blocker crossing only the diagonal's bounding box must not remove
  // panes for which the backing would still be completely visible.
  const outside=(x,y,nx,ny,witnessX,witnessY)=>{
    const dx=nx-x, dy=ny-y;
    const side=dx*(witnessY-y)-dy*(witnessX-x);
    if (!side) return false;
    const atX=(dy>0)===(side>0) ? x0+.002 : x1-.002;
    const atY=(dx>0)===(side>0) ? z1-.002 : z0+.002;
    return (dx*(atY-y)-dy*(atX-x))*Math.sign(side)<=0;
  };
  return !outside(a,az,b,bz,c,cz) && !outside(b,bz,c,cz,a,az) && !outside(c,cz,a,az,b,bz);
}

// A protected building part or a second extrusion can share this plane even
// when the primary frontage wins its depth-bias comparison. Leave that face
// intact if a coplanar surface would plug any of its new apertures.
function coversOpening(mesh,wall,openings,end) {
  const {a,nx,nz,ground,first,length}=wall;
  const {positions,normals,indices}=mesh;
  for (let i=0;i<end;i+=3) {
    if (i===first || i===first+3) continue;
    const p0=indices[i]*3, p1=indices[i+1]*3, p2=indices[i+2]*3;
    if (normals[p0]*nx+normals[p0+2]*nz<.99) continue;
    const e0=positions[p0]-a[0], e1=positions[p1]-a[0], e2=positions[p2]-a[0];
    const n0=positions[p0+2]+a[1], n1=positions[p1+2]+a[1], n2=positions[p2+2]+a[1];
    if (Math.abs(e0*nx+n0*nz)>.003 || Math.abs(e1*nx+n1*nz)>.003 || Math.abs(e2*nx+n2*nz)>.003) continue;
    const s0=e0*nz-n0*nx, s1=e1*nz-n1*nx, s2=e2*nz-n2*nx;
    const minX=Math.min(s0,s1,s2), maxX=Math.max(s0,s1,s2);
    if (maxX<.03 || minX>length-.03) continue;
    const minZ=Math.min(positions[p0+1],positions[p1+1],positions[p2+1])-ground;
    const maxZ=Math.max(positions[p0+1],positions[p1+1],positions[p2+1])-ground;
    if (openings.some(o=>o.x0<maxX-.002 && o.x1>minX+.002 && o.z0<maxZ-.002 && o.z1>minZ+.002))
      return true;
  }
  return false;
}

export function planFacadeRelief(f, wall, budget) {
  const { a, b, length, bottom, ha, hb, nx, nz, leftGrade, rightGrade, wallBits } = wall;
  const { uvOrigin=0, frontageWidth=length } = wall;
  if (!budget || budget.remaining < 10 || f.key !== 'bld.facade' || f.utility || f.modern ||
      length < (budget.eye ? 1.75 : 2.3) || length > 32 || Math.min(ha,hb)-bottom < 2.5) return;
  const { centre } = budget;
  if (budget.front) {
    const f = budget.front;
    if (nx*f.uy+nz*f.ux < .99 || Math.abs(nx*(a[0]-f.a[0])-nz*(a[1]-f.a[1])) > .06) return;
  }
  if (centre && (centre[0]-(a[0]+b[0])*.5)*nx - (centre[1]-(a[1]+b[1])*.5)*nz < .2) return;
  if (f.porto && (!(wallBits & PORTO_WALL.frontage) || wallBits >> PARTY_WALL_SHIFT)) return;
  const { reveal, cornice } = facadeReliefDimensions(f.style,f.arch);
  const complex = complexFacade(f,wall,budget.streamed);
  const ceiling = Math.min(ha,hb);
  const candidates = complex && !budget.shopPoints ? []
    : wallOpenings(f,frontageWidth,bottom,ceiling,leftGrade,rightGrade);
  const windows = candidates
    .filter(o=>(!budget.serviceOnly || o.kind!=='window') && (!complex || o.kind==='shop') &&
      o.x0>=uvOrigin+.08 && o.x1<=uvOrigin+length-.08)
    .map(o=>({...o,x0:o.x0-uvOrigin,x1:o.x1-uvOrigin}));
  if (budget.eye) {
    const along=nz*(budget.eye[0]-a[0])+nx*(budget.eye[1]-a[1]);
    const focus = budget.simple ? [along] : [along-length*.27,along,along+length*.27]
      .map(value=>Math.max(1,Math.min(length-1,value)));
    const score=o=>Math.min(...focus.map(value=>Math.abs((o.x0+o.x1)*.5-value)))+
      Math.max(0,(o.z0+o.z1)*.5-2)*2.5;
    windows.sort((a,b)=>score(a)-score(b));
  }
  const openings = [];
  const corniceCost = !cornice || wall.trimmed || budget.simple || budget.streamed && f.appearance[1] & PERIOD_FRONT ? 0 : 10;
  let panels = [], used = corniceCost;
  for (const opening of windows) {
    const trial = [...openings,opening];
    const next = orthogonalPieces(length,bottom,ha,hb,trial);
    const cost = corniceCost + next.length*2 + trial.reduce((sum,o) =>
      sum + (budget.simple ? o.kind==='window' ? 20 : 18 : o.kind==='window' ? 26 : 18),0);
    if (cost > budget.remaining-(budget.simple ? 0 : 8) || trial.some((o,i) => i<trial.length-1 &&
        o.x0<opening.x1 && o.x1>opening.x0 && o.z0<opening.z1 && o.z1>opening.z0)) continue;
    openings.push(opening);
    panels = next;
    used = cost;
  }
  // Follow the pavement with a low socle. Keep its continuous course off
  // any recessed ground door or shop, and keep the new eave below the roof.
  const groundOpening = openings.find(o => o.kind !== 'window' && o.z0 < f.ground);
  const plinth = !budget.simple && !wall.trimmed && budget.remaining >= used+8 && Math.min(ha,hb)-Math.max(leftGrade,rightGrade) > 1.25
    ? Math.max(.035,Math.min(length*.30, (groundOpening?.x0 ?? length*.30)-.065)) : 0;
  if (plinth) used += 8;
  for (const opening of openings) {
    if (opening.kind !== 'shop' || !budget.shopPoints) continue;
    const { point, commerce, display } = budget.shopPoints(wall,opening,budget.ring);
    opening.display = display;
    if (budget.remaining-used < 2) continue;
    opening.transom = true;
    used += 2;
    const title = point && !budget.signedPoints.has(point.id) && shopFascia(point);
    const room = Math.min(ha,hb,f.ground)-opening.z1;
    if (room >= .22 && opening.x1-opening.x0 >= 1.15 && budget.remaining-used >= 2) {
      opening.board = Math.min(.25,room-.035);
      used += 2;
      if (title && budget.remaining-used >= title.glyphs.length*2+6) {
        opening.fascia = {...title,id:point.id};
        used += title.glyphs.length*2+6;
      }
    }
    if (!commerce && opening.z1-Math.max(leftGrade,rightGrade) >= 2.48 &&
        (f.style===STYLE.LISBOA_BAIXA_CHIADO || f.style===STYLE.COIMBRA || f.style===STYLE.PORTO_HISTORIC) &&
        budget.remaining-used >= 6) {
      opening.awning = true;
      used += 6;
    }
  }
  budget.remaining -= used;
  if (used===0) return;
  const trim = budget.streamed ? reliefTrim(f,wallBits) : undefined;
  return { openings,panels,plinth,reveal,cornice:corniceCost ? cornice : 0,simple:budget.simple,trim };
}

export function emitFacadeRelief(mesh, source, wall, plan, first) {
  const { a,b,length,bottom,ha,hb,nx,nz,leftGrade,rightGrade, ground } = wall;
  const { openings,panels,plinth,reveal,cornice,simple,trim,onBacking } = plan;
  const u = (b[0]-a[0])/length, v = (b[1]-a[1])/length;
  const attributes=plan.fast ? Object.values(mesh.attrs) : undefined;
  const uvOrigin=wall.uvOrigin ?? 0;
  const writeFast=(s,h,d,xNormal,yNormal,zNormal,kind,color)=>{
    const index=mesh.count;
    mesh.vertex(a[0]+u*s+nx*d,a[1]+v*s-nz*d,ground+h,xNormal,yNormal,zNormal,s+uvOrigin,h);
    for (const {array,itemSize} of attributes)
      array.copyWithin(index*itemSize,source*itemSize,(source+1)*itemSize);
    const appearance=mesh.attrs.aAppearance.array;
    if (kind) appearance[index*4]=(appearance[index*4]&~RICH_REVEAL_FRONT)|kind;
    if (color) {
      appearance[index*4]=RELIEF_SHADED;
      mesh.attrs.aColor.array.set(color,index*3);
    }
  };
  function fastQuad(s0,h0,d0,s1,h1,d1,s2,h2,d2,s3,h3,d3,x,y,z,kind=0,color) {
    const start=mesh.count;
    mesh.reserve(4,6);
    writeFast(s0,h0,d0,x,y,z,kind,color);
    writeFast(s1,h1,d1,x,y,z,kind,color);
    writeFast(s2,h2,d2,x,y,z,kind,color);
    writeFast(s3,h3,d3,x,y,z,kind,color);
    mesh.tri(start,start+1,start+2);
    mesh.tri(start,start+2,start+3);
  }
  // Wall-space surround pieces: [s,h,d] points and normal, baked colour.
  const surfaceQuad=(p0,p1,p2,p3,[ns,nh,nd],color)=>
    fastQuad(...p0,...p1,...p2,...p3,ns*u+nd*nx,nh,-ns*v+nd*nz,0,color);
  const returnColors=attributes && trim && [.62,.76,.79,.48].map(shade=>
    trim.map(channel=>Math.round(255*Math.min(1,channel*shade))));
  const point = (s,h,d=0) => [s,h,d];
  const quad = (vertices, kind=0, shade=1, glyph) => {
    const world = vertices.map(([s,h,d])=>[a[0]+u*s+nx*d,ground+h,-a[1]-v*s+nz*d]);
    const [p,q,r] = world;
    const x=q.map((value,i)=>value-p[i]),y=r.map((value,i)=>value-p[i]);
    const n=[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]];
    const span = Math.hypot(...n);
    if (span < 1e-8) return;
    const start = mesh.count;
    mesh.reserve(4,6);
    for (const [i,[s,h]] of vertices.entries()) {
      const [x,y,z] = world[i];
      mesh.vertex(x,-z,y,n[0]/span,n[1]/span,n[2]/span,
        glyph ? Number(i===1 || i===2) : s+(wall.uvOrigin??0),glyph ? Number(i>=2) : h);
      for (const {array,itemSize} of Object.values(mesh.attrs))
        array.copyWithin((start+i)*itemSize,source*itemSize,(source+1)*itemSize);
      const appearanceWord=(start+i)*4;
      mesh.attrs.aAppearance.array[appearanceWord]=kind
        ? (mesh.attrs.aAppearance.array[appearanceWord]&~RICH_REVEAL_FRONT)|kind
        : mesh.attrs.aAppearance.array[appearanceWord];
      if (trim && kind===RELIEF_SOLID || glyph) {
        const appearance = mesh.attrs.aAppearance.array;
        if (glyph) appearance.set([RELIEF_FASCIA,...glyph],(start+i)*4);
        else appearance[(start+i)*4]=RELIEF_SHADED;
        const colors=mesh.attrs.aColor.array;
        for (let channel=0;channel<3;channel++)
          colors[(start+i)*3+channel]=Math.round(255*Math.min(1,trim[channel]*shade));
      }
    }
    mesh.tri(start,start+1,start+2);
    mesh.tri(start,start+2,start+3);
  };
  function cap(lo,hi,lowL,lowR,highL,highR,d,caps=true) {
    const a=point(lo,lowL), b=point(hi,lowR), c=point(hi,highR), e=point(lo,highL);
    const j=point(lo,lowL,d), k=point(hi,lowR,d), l=point(hi,highR,d), m=point(lo,highL,d);
    quad([j,k,l,m],RELIEF_SOLID);
    quad([a,j,m,e],RELIEF_SOLID);
    quad([k,b,c,l],RELIEF_SOLID);
    quad([a,b,k,j],RELIEF_SOLID);
    if (caps) quad([m,l,c,e],RELIEF_SOLID);
  }
  const appended=mesh.indexCount;
  if (openings.length) {
    // Drop the original wall triangles but leave their metadata as the
    // template for the new wall, reveals and glazed back.
    if (first===undefined) mesh.indexCount -= 6;
    if (plan.tessellation) {
      const {points,indices}=plan.tessellation;
      const offset=mesh.count;
      mesh.reserve(points.length,indices.length);
      for (const [i,[s,h]] of points.entries()) {
        mesh.vertex(a[0]+u*s,a[1]+v*s,ground+h,nx,0,nz,s+(wall.uvOrigin??0),h);
        for (const {array,itemSize} of Object.values(mesh.attrs))
          array.copyWithin((offset+i)*itemSize,source*itemSize,(source+1)*itemSize);
      }
      for (let i=0;i<indices.length;i+=3)
        mesh.tri(offset+indices[i],offset+indices[i+1],offset+indices[i+2]);
    } else for (const [lo,hi,z,topL,topR] of panels) {
      if (attributes) {
        if (hi>lo+1e-8 && topR>z+1e-8)
          fastQuad(lo,z,0,hi,z,0,hi,topR,0,lo,topL,0,nx,0,nz);
      } else quad([point(lo,z),point(hi,z),point(hi,topR),point(lo,topL)]);
    }
  }
  for (const opening of openings) {
    const {x0:l,x1:r,z0:b,z1:t,kind,transom,board,fascia,awning,display}=opening;
    const d = -reveal;
    const lip=simple ? 0 : .035;
    if (attributes && !transom && !board && !awning) {
      const backingFirst=mesh.count;
      fastQuad(l,b,d,r,b,d,r,t,d,l,t,d,nx,0,nz,RELIEF_BACK | ((display ?? 0) << SHOP_DISPLAY_SHIFT));
      onBacking?.(opening,backingFirst);
      fastQuad(l,b,lip,l,b,d,l,t,d,l,t,lip,u,0,-v,RELIEF_SOLID,returnColors?.[0]);
      fastQuad(r,b,d,r,b,lip,r,t,lip,r,t,d,-u,0,v,RELIEF_SOLID,returnColors?.[1]);
      fastQuad(l,b,lip,r,b,lip,r,b,d,l,b,d,0,1,0,RELIEF_SOLID,returnColors?.[2]);
      fastQuad(l,t,d,r,t,d,r,t,lip,l,t,lip,0,-1,0,RELIEF_SOLID,returnColors?.[3]);
      const built=plan.surround?.built.has(opening) && plan.surround.emit(opening,openings,surfaceQuad);
      // A built balcony carries its own railing and slab: the pane stops painting them.
      // A hero opening builds its sashes and door leaves too (BLD_HERO_OPENINGS).
      if (built?.balcony || built && plan.surround.hero)
        for (let i=backingFirst;i<backingFirst+4;i++) mesh.attrs.aAppearance.array[i*4]|=RICH_REVEAL_FRONT;
      if (built) plan.surround.onBuilt?.(opening,built);
      continue;
    }
    const a=point(l,b,lip), f=point(r,b,lip), c=point(r,t,lip), e=point(l,t,lip);
    const j=point(l,b,d), k=point(r,b,d), n=point(r,t,d), m=point(l,t,d);
    const backingFirst=mesh.count;
    quad([j,k,n,m],RELIEF_BACK | ((display ?? 0) << SHOP_DISPLAY_SHIFT));
    if (mesh.count===backingFirst+4) onBacking?.(opening,backingFirst);
    quad([a,j,m,e],RELIEF_SOLID,.62);
    quad([k,f,c,n],RELIEF_SOLID,.76);
    quad([a,f,k,j],RELIEF_SOLID,.79);
    quad([m,n,c,e],RELIEF_SOLID,.48);
    if (!simple && trim && kind==='window') {
      quad([point(l-.07,b,lip),a,e,point(l-.07,t,lip)],RELIEF_SOLID);
      quad([f,point(r+.07,b,lip),point(r+.07,t,lip),c],RELIEF_SOLID);
      quad([point(l-.07,t,lip),point(r+.07,t,lip),point(r+.07,t+.085,lip),point(l-.07,t+.085,lip)],RELIEF_SOLID);
    }
    if (kind !== 'window' && !plan.cheap)
      cap(l-.045,r+.045,t,t,t+.085,t+.085,.045,false);
    if (kind === 'window' && !plan.starter)
      cap(l-.045,r+.045,b-.063,b-.063,b-.006,b-.006,.067);
    if (transom) {
      const y=t-Math.min(.39,(t-b)*.19), z=d+.045;
      quad([point(l,y-.025,z),point(r,y-.025,z),point(r,y+.025,z),point(l,y+.025,z)],RELIEF_SOLID,.48);
    }
    if (board) {
      // The decorator's optional street fixture sits forward of this fascia.
      // Keeping the integral fascia shallow also avoids coincident surfaces.
      const low=t+.095, high=low+board-.08;
      const fasciaPanel = (a,b,base,top,glyph) => quad(
        [point(a,base,.035),point(b,base,.035),point(b,top,.035),point(a,top,.035)],RELIEF_SOLID,.35,glyph);
      if (fascia) {
        const h=Math.min((high-low)*.79,(r-l)*1.28/fascia.glyphs.length);
        const step=h*6/9, x=(l+r-step*fascia.glyphs.length)/2;
        const y=(high+low-h)/2;
        fasciaPanel(l,r,low,y);
        fasciaPanel(l,r,y+h,high);
        fasciaPanel(l,x,y,y+h);
        fasciaPanel(x+step*fascia.glyphs.length,r,y,y+h);
        fascia.glyphs.forEach((glyph,i) => {
          const s=x+step*i;
          fasciaPanel(s,x+step*(i+1),y,y+h,glyph);
        });
      } else fasciaPanel(l,r,low,high);
    }
    if (awning) {
      const y=t+.09, z=.34;
      quad([point(l,y-.11,z),point(r,y-.11,z),point(r,y,.018),point(l,y,.018)],RELIEF_SOLID,.48);
      quad([point(l,y-.025,.018),point(r,y-.025,.018),point(r,y-.135,z),point(l,y-.135,z)],RELIEF_SOLID,.36);
      quad([point(l,y-.17,z),point(r,y-.17,z),point(r,y-.11,z),point(l,y-.11,z)],RELIEF_SOLID,.42);
    }
    // A hero shopfront under a sign board takes this route for its fascia.
    if (plan.surround?.hero && attributes && plan.surround.built.has(opening)) {
      const built=plan.surround.emit(opening,openings,surfaceQuad);
      if (built && mesh.count>=backingFirst+4)
        for (let i=backingFirst;i<backingFirst+4;i++) mesh.attrs.aAppearance.array[i*4]|=RICH_REVEAL_FRONT;
      if (built) plan.surround.onBuilt?.(opening,built);
    }
  }
  const seat = Math.min(ha,hb)-.045;
  if (cornice) cap(.035,length-.035,seat-.16,seat-.16,seat,seat,cornice);
  if (plinth > .36) {
    const g0 = Math.max(bottom,leftGrade+(rightGrade-leftGrade)*(wall.uvOrigin??0)/(wall.frontageWidth??length)-.06);
    const g1 = Math.max(bottom,leftGrade+(rightGrade-leftGrade)*((wall.uvOrigin??0)+plinth)/(wall.frontageWidth??length)-.06);
    cap(.035,plinth,g0,g1,g0+.26,g1+.26,.075,false);
  }
  if (first!==undefined && openings.length) {
    mesh.indices.copyWithin(first,appended,appended+6);
    mesh.indices.copyWithin(appended,appended+6,mesh.indexCount);
    mesh.indexCount -= 6;
  }
}

// Wall trim (wall-trim.js) keeps its string courses, socle and corners off
// the openings the facade draws. Rectangles are relative to the wall start
// and the building ground.
export function trimOpenings(f, wall, ground) {
  const { length, width=length, ua=0, bottom, ha, hb, leftGrade=0, rightGrade=0 } = wall;
  if (f.key!=='bld.facade' || !f.profile || !(f.floor>=.3) || !(f.bay>0)) return [];
  return wallOpenings(f,width,bottom-ground,Math.min(ha,hb)-ground,leftGrade,rightGrade,{
    groundAccess:wall.groundAccess,materialWord:wall.material,motifWord:wall.motif,placementWord:wall.placement,
  }).filter(o=>o.x1>ua && o.x0<ua+length).map(o=>({...o,x0:o.x0-ua,x1:o.x1-ua}));
}
