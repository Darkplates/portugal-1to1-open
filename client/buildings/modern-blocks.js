import { limitAccents, accentPhase, RENDER, beltFinish, POSTWAR, RECENT, shopCanopy } from './suburban-belts.js';
import { ARCH, BF, MAT, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { containsPoint } from './polygon.js';
import { minhoEdges } from './minho.js';
import { nightBayCount } from './night-windows.js';
import { terraceFixture, wallPoint } from './vernacular-details.js';
import { frontageCode, frontageIndex, generation, MAIN } from './modern-frontage.js';
import { ROOF_SURFACE } from './appearance.js';
import { metroApartment, metroBelt, metroFront, metroRoof, metroRoofCost } from './metro-apartments.js';

const styles = new Set([STYLE.DEFAULT, STYLE.SUBURBAN_GENERIC, STYLE.LISBOA_MODERN,
  STYLE.LISBOA_AVENIDAS, STYLE.COIMBRA, STYLE.CENTRO_LITORAL, STYLE.OESTE_RIBATEJO, STYLE.ALGARVE]);
const blocks = new Set([ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY, ARCH.TOWER]);
const radius = 250;
const regionalCities = new Set([STYLE.PORTO_MODERN, STYLE.MINHO_GRANITE, STYLE.MADEIRA]);
const roofOffset = 8192;
const aluminium = 0xcacbc6, graphite = 0x525c60, concrete = 0xc4bcb0;

// bld.detail has no texture. Reuse its UV pair for a common tile-local
// anchor so that an entire assembly drops out together, even across a rebase.
export function modernDetailShader(shader, tiled = false) {
  shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    if (${tiled ? 'aRoofDetail >= 128.0' : 'aRoofFinish >= 32768.0'}) {
      ${tiled ? 'vBldRoofFinish = 0.0;' : ''}
      bool rooftop = uv.x > 4096.0;
      vec3 anchor = (modelViewMatrix * vec4(uv.x - (rooftop ? ${roofOffset}.0 : 0.0),
        (aRoofFinish - 36864.0) * 0.125, uv.y, 1.0)).xyz;
      if (dot(anchor, anchor) > (rooftop ? 640000.0 : ${radius * radius}.0))
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`);
}

// Match bldFacade and bldRoomGrid. Glass offices use an unscaled module
// and no special ground storey. Never create a second emissive surface.
export function modernGrid(finish, length) {
  const glass = finish.material === MAT.GLASS;
  const bay = glass ? 1.52 : length / nightBayCount(Math.fround(length), Math.fround(finish.bay));
  const floor = Math.fround(finish.floor);
  return { bay, floor, first: glass ? floor : Math.fround(finish.ground), glass };
}

function streetEdge(plan, street) {
  if (plan.edges) return plan.edges[0];
  const { building, geometry: { ring, ground } } = plan;
  return minhoEdges(ring).filter(e => e.len >= 6).sort((a, b) => b.len - a.len)
    .find(e => [.08, .96].every(offset => !street.partyRanges(e, ground, building, offset).length));
}

// Each instance is a closed run of architectural detail. Expand into the
// existing indexed stream so no new model, material or draw per house is needed.
function legacyFacade(plan, edge, add, face) {
  const { building, geometry: { ground, finish, top, eave, pitch, area }, shops } = plan;
  const { bay, first, floor, glass } = modernGrid(finish, edge.len);
  const seed = finish.rawSeed;
  const year = parseInt(building.tags?.start_date, 10);
  const recent = Number.isFinite(year) ? year >= 1990 :
    finish.profile.massing.type === 'offset-volumes' || (area > 380 && building.levels >= 6 && seed % 3 === 0);
  const frame = recent ? graphite : aluminium;
  const point = (u, d, z) => wallPoint(edge, u, d, ground + z);
  const panel = (m, left, right, d, z, h, color) =>
    face(m, [point(left, d, z), point(right, d, z), point(right, d, z+h), point(left, d, z+h)], color);
  const shelf = (m, left, right, d, z, color, down = false) => {
    const corners = [point(left, d, z), point(right, d, z), point(right, 0, z), point(left, 0, z)];
    face(m, down ? corners.reverse() : corners, color);
  };
  const band = (m, left, right, d, z, h, color) => {
    panel(m, left, right, d, z, h, color);
    shelf(m, left, right, d, z+h, color);
    shelf(m, left, right, d, z, color, true);
    for (const u of [left, right]) {
      const side = [point(u, 0, z), point(u, d, z), point(u, d, z+h), point(u, 0, z+h)];
      face(m, u === left ? side : side.reverse(), color);
    }
  };
  const end = edge.len - .06;
  const rows = Math.min(20, Math.floor((eave - ground - first + .01) / floor));
  if (rows < 1 || floor < 2.15 || bay < 1.45) return;
  const column = Math.floor(edge.len / bay * .5 - .001);
  const centre = (column + .5) * bay;
  const width = bay * finish.profile.window.width;
  const left = centre - width / 2, right = centre + width / 2;
  const apartment = !glass && finish.arch === ARCH.MODERN_APARTMENT;
  if (shops) add(10, m => band(m, .06, end, .48, first-.12, .12, recent ? graphite : 0x995d48));
  if (apartment && (seed % 4 !== 1 || plan.full)) {
    // One vertical stack, with the original glazing visible through the
    // aluminium frame. Opaque aprons stop below the original window sill.
    const l = column * bay + .09, r = l + bay - .18;
    for (let i = 0; i < rows; i++) {
      const base = first + i * floor;
      const enclosed = hash32(seed, i, 73) % 10 < (recent ? 2 : 5);
      const h = Math.min(.69, floor * (.55 - finish.profile.window.height / 2) - .04);
      add(enclosed ? 28 : 20, m => {
        band(m, l, r, .98, base-.14, .14, finish.trim);
        const rail = enclosed ? floor-.16 : 1.03;
        panel(m, l, r, .95, base+rail-.065, .065, frame);
        for (const u of [l, r-.055]) panel(m, u, u+.055, .95, base, rail-.065, frame);
        if (enclosed) {
          panel(m, l+.055, r-.055, .95, base, h, concrete);
          panel(m, centre-.022, centre+.022, .954, base+h, rail-h-.065, aluminium);
          panel(m, l+.055, r-.055, .956, base+rail*.75, .045, aluminium);
          for (const u of [l, r]) {
            const side = [point(u, 0, base), point(u, .95, base), point(u, .95, base+rail), point(u, 0, base+rail)];
            face(m, u === l ? side : side.reverse(), 0x819398);
          }
          shelf(m, l, r, .97, base+rail, concrete);
        } else {
          for (const u of [l, r]) {
            const side = [point(u, 0, base+.965), point(u, .95, base+.965), point(u, .95, base+rail), point(u, 0, base+rail)];
            face(m, u === l ? side : side.reverse(), frame);
          }
        }
      });
    }
  } else if (!apartment) {
    for (let i = 0; i < rows; i++) {
      add(10, m => band(m, .06, end, recent ? .35 : .18, first+i*floor-.08, .16, frame));
    }
  }
  // Split the stone base at the entrance. Shop glazing keeps its full width.
  if (!shops && !glass && !edge.kind) {
    const door = Math.floor(edge.len / bay * (.34 + finish.seed * .32)) * bay;
    for (const [a, b] of [[.06, door], [door+bay, end]]) {
      if (b-a > .5) add(4, m => {
        panel(m, a, b, .055, -.25, .62, 0x908981);
        shelf(m, a, b, .055, .37, concrete);
      });
    }
  }
  if (!pitch) add(6, m => {
    panel(m, .02, end, .065, top-ground-.075, .095, frame);
    shelf(m, .02, end, .065, top-ground+.02, frame);
    shelf(m, .02, end, .065, top-ground-.075, frame, true);
  });
  if (glass) return;
  const half = floor * finish.profile.window.height / 2;
  // Glazed loggias in the shader can widen by 0.17 bay on each side.
  // Reserve that space instead of putting a jamb through a lit room.
  const pad = finish.balcony && apartment ? Math.min(.17 * bay, (bay - width) / 2 - .005) : .035;
  const shift = apartment ? (column + 2 <= Math.round(edge.len / bay) ? bay : -bay) : 0;
  const a = left + shift - pad, b = right + shift + pad;
  if (a < 0 || b > edge.len) return;
  for (let i = 0; i < rows; i++) {
    const z = first + (i+.55)*floor;
    add(24, m => {
      band(m, a, b, .22, z-half-.075, .075, aluminium);
      band(m, a, b, .15, z+half, recent ? .09 : .19, frame);
      for (const u of [a, b]) {
        const jamb = [point(u, 0, z-half), point(u, .13, z-half), point(u, .13, z+half), point(u, 0, z+half)];
        face(m, u === a ? jamb.reverse() : jamb, finish.trim);
      }
    });
  }
}

// A non-convex roof can still hold the service core if its entire
// circumscribed disc clears every boundary, including the parapet.
function serviceSite(ring) {
  const aligned = terraceFixture(ring, 3, 4);
  if (aligned) return aligned;
  const edges = minhoEdges(ring).sort((a, b) => b.len - a.len);
  for (const edge of edges.slice(0, 6)) {
    if (edge.len < 6) break;
    const [x, y] = wallPoint(edge, edge.len * .5, -3);
    if (containsPoint(ring, x, y) && edges.every(({ a, ux, uy, len }) => {
      const dx = x - a[0], dy = y - a[1];
      const u = Math.max(0, Math.min(len, dx * ux + dy * uy));
      return Math.hypot(dx - u * ux, dy - u * uy) >= 2.85;
    })) return { x, y, ux: edge.ux, uy: edge.uy };
  }
}

function legacyRoof(plan, add, face, box) {
  const { geometry: { ring, holes, pitch, finish }, deck } = plan;
  if (pitch || holes.length) return;
  const site = serviceSite(ring);
  if (!site) return;
  const { x, y, ux, uy } = site;
  const z = deck + 2.28;
  if (!add(22, m => {
    box(m, x, y, deck, ux, uy, 3.7, 2.7, 2.16, finish.color, 1);
    box(m, x, y, z-.12, ux, uy, 4, 3, .12, graphite, 3);
  })) return;
  const seed = finish.rawSeed;
  add(10, m => box(m, x-ux, y-uy, z, ux, uy, 1.14, .86, .75, aluminium));
  if ((seed >>> 9) % 3 === 0) {
    add(22, m => {
      const rim = Array.from({length: 8}, (_, i) =>
        [x+ux+.59*Math.cos(i*Math.PI/4), y+uy+.59*Math.sin(i*Math.PI/4), z+1.23]);
      face(m, rim, graphite);
      rim.forEach((p, i) => {
        const q = rim[(i+1)%8];
        face(m, [[p[0], p[1], z], [q[0], q[1], z], q, p], 0x777e79);
      });
    });
  } else {
    add((seed >>> 9) % 3 === 1 ? 22 : 34, m => {
      box(m, x+ux, y+uy, z, ux, uy, .055, .055, 2.1, graphite);
      if ((seed >>> 9) % 3 === 1) {
        const rim = Array.from({length: 8}, (_, i) => {
          const u = .41*Math.cos(i*Math.PI/4), v = .41*Math.sin(i*Math.PI/4);
          return [x+ux*(1+u)-uy*v*.4, y+uy*(1+u)+ux*v*.4, z+1.65+v];
        });
        face(m, rim, aluminium);
        face(m, rim.reverse(), graphite);
      } else {
        for (const h of [1.68, 2]) box(m, x+ux, y+uy, z+h, ux, uy, 1.18, .04, .04, aluminium, 3);
      }
    });
  }
}

// A clear disc covers every corner of the core and its projecting cap.
// Test inner contours too, since an otherwise valid centre can straddle a lightwell.
function coreSite({ ring, holes }) {
  const edges = minhoEdges(ring).sort((a,b) => b.len - a.len);
  const boundaries = edges.concat(holes.flatMap(minhoEdges));
  for (const [width, depth] of [[6.4,4.6], [4.8,3.8], [3.8,3.1]]) {
    const radius = Math.hypot(width,depth) / 2 + .55;
    for (const edge of edges.slice(0,8)) {
      for (const fraction of [.56,.31,.76]) {
        const [x,y] = wallPoint(edge, edge.len * fraction, -radius - .05);
        if (!containsPoint(ring,x,y) || holes.some(h => containsPoint(h,x,y))) continue;
        if (boundaries.every(({ a, ux, uy, len }) => {
          const dx = x-a[0], dy = y-a[1];
          const u = Math.max(0, Math.min(len, dx*ux + dy*uy));
          return Math.hypot(dx-u*ux,dy-u*uy) >= radius;
        })) return { x,y,ux:edge.ux,uy:edge.uy,width,depth };
      }
    }
  }
}

// A closed wedge and horizontal insulated cylinder. The rear of the
// collector intersects the underside of the cylinder. Both fit on the
// surveyed lift roof and use its existing long-distance anchor.
function solarThermal(m,site,z,face) {
  const {x,y,width,depth}=site;
  const sign=site.ux<0 ? -1 : 1;
  const ux=sign*site.ux,uy=sign*site.uy;
  const p=(u,v,h)=>[x+ux*u-uy*v,y+uy*u+ux*v,z+h];
  const w=width*.405, d=depth*.31;
  const a=p(-w,-d,0),b=p(w,-d,0),c=p(w,d,.94),e=p(-w,d,.94);
  const l=p(-w,d,0),r=p(w,d,0);
  face(m,[a,b,c,e],0x23415b);
  face(m,[e,c,r,l],aluminium);
  face(m,[a,e,l],graphite);
  face(m,[b,r,c],graphite);
  const cap=side=>Array.from({length:6},(_,i)=>{
    const theta=i*Math.PI/3;
    return p(side*w*.91,d-.08+.31*Math.cos(theta),1.11+.31*Math.sin(theta));
  });
  const left=cap(-1),right=cap(1);
  for(let i=0;i<6;i++) {
    const j=(i+1)%6;
    face(m,[left[i],left[j],right[j],right[i]],i<3?0xf5f2e7:aluminium);
  }
  face(m,left.reverse(),graphite);
  face(m,right,graphite);
}

function serviceCore({ site, deck, geometry, solar, terrace }, add, face, box) {
  const { x, y, ux, uy, width, depth } = site;
  const seed = geometry.finish.rawSeed;
  const h = 3.15 + (seed % 4) * .19;
  const z = deck + h;
  const cap = terrace ? (seed&8 ? 0xf8f5e7 : 0xb9c0bd) : 0xf3ecd8;
  // Ten triangles cover the four walls and lid, no hidden bottom.
  if (!add(10, m => {
    box(m,x,y,deck,ux,uy,width,depth,h,seed & 1 ? 0xb69b77 : 0xe2d6c3);
    m.colorVertices(m.count-4, cap);
  })) return;
  if (solar && add(26,m=>solarThermal(m,site,z,face))) return;
  const u = .16 * width;
  const px = x + ux*u, py = y + uy*u;
  const variant = (seed >>> 6) % 4;
  if (geometry.finish.metro && metroRoof(site, z, variant, seed, add, face, box)) return;
  if (geometry.finish.metroBelt) {
    if ((variant === 0 || variant === 3) && metroRoof(site,z,variant,seed,add,face,box)) return;
    if (variant === 1 && add(20,m=>{
      box(m,px,py,z,ux,uy,.27,.27,3.37,graphite);
      box(m,px,py,z+3.03,ux,uy,Math.min(width*.61,2.4),.15,.22,graphite);
    })) return;
    if (variant === 2 && add(10,m=>box(m,x,y,z,ux,uy,width*.53,depth*.62,1.35,0x40525e))) return;
  }
  if (variant === 0) {
    // Hexagonal water tank, closed at the top and seated on the lid.
    add(16, m => {
      const rim = Array.from({length:6}, (_, i) => [
        px+1.04*Math.cos(i*Math.PI/3), py+1.04*Math.sin(i*Math.PI/3), z+1.82]);
      face(m,rim,0x434d52);
      rim.forEach((p,i) => {
        const q = rim[(i+1)%6];
        face(m,[[p[0],p[1],z],[q[0],q[1],z],q,p],0x384750);
      });
    });
  } else if (variant === 1) {
    // A continuous mast. A subpixel crossbar can appear detached at range.
    add(20, m => {
      box(m,px,py,z,ux,uy,.78,.78,.96,0x737574);
      box(m,px,py,z+.96,ux,uy,.32,.32,3.14,graphite);
    });
  } else if (variant === 2) {
    add(10, m => box(m,x,y,z,ux,uy,width*.58,depth*.62,1.35,0x777a76));
  } else {
    add(38, m => {
      const d = depth*.4;
      for (const sign of [-1,1]) {
        box(m,x+sign*ux*width*.4-uy*d,y+sign*uy*width*.4+ux*d,z,
          ux,uy,.09,.09,1,graphite,0);
      }
      box(m,x-uy*d,y+ux*d,z+1,ux,uy,width*.8+.09,.1,.09,graphite,3);
      box(m,x,y,z,ux,uy,1.8,1.18,.92,0x687078);
    });
  }
}

// A wall-mounted slab is one opaque folded shell. The back is the
// existing wall, and the soffit has its own dark material value.
export function ledge(mesh, face, edge, a, b, depth, base, height, color, lid = 0xe8dfce, seat = 0) {
  const point = (u,d,z) => wallPoint(edge,u,d,z);
  const top = base + height;
  const l = point(a,depth,base), r = point(b,depth,base);
  const lt = point(a,depth,top), rt = point(b,depth,top);
  const w = point(a,-seat,base), e = point(b,-seat,base);
  const wt = point(a,-seat,top), et = point(b,-seat,top);
  face(mesh,[l,r,rt,lt],color);
  face(mesh,[lt,rt,et,wt],lid);
  face(mesh,[w,e,r,l],0x443c36);
  face(mesh,[w,l,lt,wt],color);
  face(mesh,[r,e,et,rt],color);
}

function projectingCourses({ geometry, generation, stepped }, edge, add, face) {
  const { ground, eave, finish } = geometry;
  const { bay, first, floor, glass } = modernGrid(finish,edge.len);
  if (floor < 2.15 || edge.len < 6 || first < 2.4) return;
  const rows = Math.min(20,Math.floor((eave-ground-first+.01)/floor));
  const balcony = !glass && finish.arch === ARCH.MODERN_APARTMENT;
  const depth = balcony ? 1.02 : .61;
  const height = balcony ? .48 : .34;
  const tone = finish.belt === RECENT ? 0xf6f5f0 : generation === 1 ? 0xe6cfac : 0xf3edde;
  const inset = balcony && edge.len > 5*bay ? bay+.12 : .18;
  // Allocate coherent runs. Avoid a random isolated shelf on a tall wall.
  const n = Math.min(8,rows-Number(!!geometry.penthouse));
  for (let count = n; count >= Math.min(3,n) && count > 0; count--) {
    if (add(10*count, m => {
      for (let i=0; i<count; i++) {
        const z = ground+first+i*floor;
        // Paired upper floors step back within the existing slab envelope.
        const step = stepped && balcony && generation === 0 && ((i+1) & 2);
        const strong = finish.belt === POSTWAR;
        const margin = inset + (step ? strong ? Math.min(1.7,bay*.53) : Math.min(.95,bay*.32) : 0);
        ledge(m,face,edge,margin,edge.len-margin,step ? strong ? .55 : .74 : depth,z-.13,strong ? .61 : height,step && strong ? 0x34606b : tone);
      }
    })) break;
  }
}

function streetDetails({ geometry, generation }, edge, add, face) {
  const { ground, eave, finish } = geometry;
  const { bay, first, floor, glass } = modernGrid(finish,edge.len);
  if (first < 2.65 || floor < 2.15) return;
  const entry = (Math.floor(edge.len/bay*(.34+finish.seed*.32))+.5)*bay;
  if (edge.kind === MAIN && !edge.shop) {
    const extent = Math.min(1.7,entry-.09,edge.len-.09-entry);
    if (extent > .6) add(10, m => ledge(m,face,edge,entry-extent,entry+extent,
      1.04,ground+first-.53,.19,generation === 0 ? 0x844133 : graphite));
  }
  if (finish.metro || glass || bay < 2) return;
  const left = Math.floor(edge.len/bay*.5-.001)*bay;
  const inset = bay*(1-finish.profile.window.width)*.5;
  const half = floor*finish.profile.window.height*.5;
  // One window grid only. Raised sills and shutter housings stay outside
  // its opening. Do not draw a second set of mullions in front of it.
  for (let z=ground+first; z+floor <= eave+.01; z+=floor) {
    const centre = z+floor*.55;
    if (!add(20,m => {
      ledge(m,face,edge,left+inset-.05,left+bay-inset+.05,.22,centre-half-.08,.08,aluminium);
      ledge(m,face,edge,left+inset-.05,left+bay-inset+.05,.18,centre+half,.14,graphite);
    })) break;
  }
}

export function modernBatch(env, opts) {
  const polish = opts.modernPolish !== false;
  if (!env.detail || env.tile.level !== 0 || (env.tile.zone !== 0 && !(polish && env.tile.zone === 1)) || opts.quality === 'low') return;
  const modernLayout = opts.quality === 'medium' || opts.quality === 'high' ||
    opts.quality === 'ultra' && opts.nearWindowReveals;
  const plans = [];
  let roads;
  return {
    prepare(building, geometry) {
      const { finish, centre, ring, area, ground, eave } = geometry;
      const standard = blocks.has(finish.arch) && (styles.has(finish.style) || polish && regionalCities.has(finish.style)) &&
        !centre && !finish.variant && !building.landmark && !(building.flags & (BF.HISTORIC | BF.PART)) &&
        area >= 70 && ['apartment-slab', 'offset-volumes'].includes(finish.profile.massing.type) &&
        building.levels >= 4 && eave-ground >= 10;
      const existingMetro = polish && opts.belts !== false &&
        env.detail === 1 && env.tile.zone === 0 && modernLayout &&
        metroApartment(building, geometry);
      const metro = existingMetro && opts.metroApartments !== false;
      const additionalMetro = polish && opts.belts !== false && !existingMetro &&
        env.roofscapes?.metro(building) && metroBelt(building,geometry);
      if (!standard && !metro && !additionalMetro) return;
      const x = ring.reduce((n, p) => n+p[0], 0) / ring.length;
      const y = ring.reduce((n, p) => n+p[1], 0) / ring.length;
      const distance = opts.detailCenter ? Math.hypot(x-opts.detailCenter[0], y-opts.detailCenter[1]) : 0;
      const decorate = distance <= Math.min(polish ? 800 : radius, opts.detailRadius ?? (polish ? 800 : radius));
      // The window grid and bearing shell belong to the tile. The distance
      // still controls optional roof equipment and facade fittings.
      if (!decorate && !opts.nearWindowReveals) return;
      const tags = building.tags;
      const shops = Boolean(finish.flags & BF.HAS_SHOPS || tags?.shop || tags?.amenity);
      const score = Math.sqrt(area) * Math.min(10, building.levels) * (shops ? 1.3 : 1) / (1+distance);
      const plan = { building, geometry, shops, x, y, score, distance, decorate };
      if (standard) geometry.modern = plan;
      if (!polish) return;
      plan.generation = generation(building, finish);
      if (standard && opts.belts !== false && modernLayout) {
        finish.belt = beltFinish(building,geometry,env,plan.generation);
      }
      plan.stepped = opts.regionalFinish !== false && env.detail === 1 && modernLayout;
      // Untagged roofs use an asphalt membrane or a red tiled terrace.
      finish.membrane = [0x675e55, 0x55595b, 0x925743, 0x706f6b][(finish.rawSeed >>> 12) & 3];
      if (finish.belt && opts.districtPolish!==false || opts.roofFlight!==false && building.caop &&
          !geometry.pitch && finish.arch===ARCH.MODERN_APARTMENT && plan.generation<=1 &&
          !building.tags?.['roof:material'] && !(parseInt(building.tags?.start_date,10)>=2000)) {
        plan.terrace=true;
        finish.membrane=[0xbab5a8,0x939594,0xb57760,0xd1cabe][(finish.rawSeed>>>12)&3];
      }
      roads ??= frontageIndex(env.tile, env.neighbours);
      const edges = minhoEdges(ring).filter(edge => edge.len >= 5);
      const street = env.context.street();
      const visible = new Map();
      for (const edge of edges) {
        if (street.partyRanges(edge, ground, building, .08).length) continue;
        edge.kind = roads(edge);
        if (street.partyRanges(edge, ground, building, 1.05).length) edge.kind = -1;
        visible.set(edge.a[0] + '/' + edge.a[1], edge);
      }
      plan.edges = edges.filter(e => e.kind >= 0).sort((a,b) =>
        Number(b.kind === MAIN) - Number(a.kind === MAIN) || b.len-a.len);
      if (metro) {
        finish.metro = metroFront(building, geometry, plan.edges, shops);
        // A short uncoded wall can belong to a block with long decorated
        // walls. Do not recolour that one edge in isolation.
        if (standard && visible.size) finish.metro.allowPastel = false;
      }
      if (additionalMetro) {
        finish.metroBelt = metroFront(building,geometry,plan.edges,shops);
        finish.metroBelt.recent = additionalMetro === 'recent';
      }
      if (!standard) {
        delete finish.membrane;
        return;
      }
      if (plan.edges[0]?.kind === MAIN) plan.score *= 1.55;
      if (finish.belt) {
        const front = plan.edges.find(edge=>edge.kind>0);
        if (front && (shops || front.kind===MAIN && area>=260 && finish.seed<.49)) front.shop=true;
      }
      let word = 0;
      if (finish.belt===RENDER && opts.roofFlight!==false) {
        plan.walls=[];
        plan.accent=(((finish.rawSeed>>>8)&65535)/65536*accentPhase[0]+accentPhase[1])%1;
      }
      finish.modern = (a, u, start, end) => {
        if (!u) {
          const edge = visible.get(a[0] + '/' + a[1]);
          word = !edge ? 0 : finish.belt ? finish.belt+Number(Boolean(edge.shop)) : frontageCode(plan,edge);
        }
        if (word && plan.walls) plan.walls.push(start,end);
        return word;
      };
    },
    collect(building, geometry, deck) {
      if (!geometry.modern || geometry.modern.decorate === false) return;
      geometry.modern.deck = deck;
      plans.push(geometry.modern);
    },
    emit(meshes, group, face, box, houseDistrict = false, spent = 0, facadeRelief = 0) {
      if (!plans.length) return;
      if (opts.roofFlight!==false) limitAccents(plans,meshes);
      const base = [...meshes.values()].reduce((n, m) => n + m.indexCount/3, 0) - spent - facadeRelief;
      // The pitched-roof stream has the same attributes plus aRoofDetail.
      // Use its untextured stack path when a fifth material would be needed.
      const reuseRoof = polish && meshes.size >= 4 && meshes.has('bld.roof.tile') && !meshes.has('bld.detail');
      // The Minho eave controls allow 8% in total, including the historic
      // soffits. Reserve most of the remaining headroom for roof silhouettes.
      const minho = polish && plans.some(plan => plan.geometry.finish.style === STYLE.MINHO_GRANITE);
      const limit = minho ? base * .05 : houseDistrict ? base * .092 : Math.max(360, base * .149);
      let budget = Math.floor(limit * (opts.quality === 'medium' ? .5 : 1)) - spent;
      const street = env.context.street();
      plans.sort((a, b) => b.score-a.score || a.building.id-b.building.id);
      // Reserve cheap service cores before the first few frontage runs
      // can consume the whole tile. Never split one overrun across LODs.
      let reserved = 0;
      if (polish) for (const plan of plans) {
        if (reserved + 10 > budget * .61) break;
        if (plan.geometry.pitch) continue;
        plan.site = coreSite(plan.geometry.penthouse ? {ring:plan.geometry.penthouse,holes:[]} : plan.geometry);
        if (plan.site) reserved += 10;
      }
      // Protect the original service-core allocation before sharing
      // spare triangles with collectors on separate buildings.
      for (const plan of plans) {
        if (reserved+26 > budget*.82) break;
        if (plan.terrace && plan.site && (plan.geometry.finish.rawSeed>>>6)%4>=2) {
          plan.solar=true;
          reserved+=26;
        }
      }
      // A few of the already reserved lift housings get a complete
      // silhouette before the floor ledges spend the remaining budget.
      // Keep the solar allocations and leave headroom for the frontages.
      for (const plan of plans) {
        if (!plan.site || !plan.geometry.finish.metro || plan.solar) continue;
        const cost = metroRoofCost(plan.geometry.finish.rawSeed);
        if (reserved + cost > budget * .89) continue;
        reserved += plan.metroRoofCost = cost;
      }
      for (const plan of plans) {
        if (budget < 4) break;
        plan.full = plans.length <= 12;
        const edge = streetEdge(plan, street);
        if (!edge && (!polish || plan.geometry.pitch)) continue;
        const mesh = group(reuseRoof ? 'bld.roof.tile' : 'bld.detail');
        const start = mesh.count, first = mesh.indexCount;
        if (plan.site) reserved -= plan.solar ? 36 : 10 + (plan.metroRoofCost ?? 0);
        const allowance = Math.min(budget - reserved, plans.length > 12 ? 128 : 460);
        function add(cost, draw) {
          if ((mesh.indexCount - first) / 3 + cost > allowance) return;
          const before = mesh.indexCount;
          draw(mesh);
          budget -= (mesh.indexCount-before)/3;
          return true;
        }
        let roofEnd = start, canopyStart = start, canopyEnd = start;
        if (polish) {
          if (plan.site) serviceCore(plan, add, face, box);
          const shop = (plan.geometry.finish.belt || plan.geometry.finish.metro) && plan.edges.find(e=>e.shop);
          if (shop) {
            canopyStart = mesh.count;
            shopCanopy(plan,shop,modernGrid(plan.geometry.finish,shop.len),env,add,face);
            canopyEnd = mesh.count;
          }
          if (edge) projectingCourses(plan, edge, add, face);
          roofEnd = mesh.count;
          if (edge && plan.distance <= radius) streetDetails(plan, edge, add, face);
        } else {
          const roofFirst = plan.geometry.finish.rawSeed % 3 === 0;
          if (roofFirst) legacyRoof(plan, add, face, box);
          legacyFacade(plan, edge, add, face);
          if (!roofFirst) legacyRoof(plan, add, face, box);
        }
        if (mesh.count === start) continue;
        const mid = (plan.geometry.ground + plan.geometry.top) * .5;
        if (reuseRoof) mesh.roofDetail.fill(128 | ROOF_SURFACE.stack, start, mesh.count);
        mesh.roofFinish.fill(Math.min(65535, Math.max(32768, 36864 + Math.round(mid * 8))), start, mesh.count);
        for (let i=start; i<mesh.count; i++) {
          const distant = i < roofEnd && (i < canopyStart || i >= canopyEnd);
          mesh.uvs[i*2] = plan.x + (distant ? roofOffset : 0);
          mesh.uvs[i*2+1] = -plan.y;
        }
        opts.onGeometry?.(plan.building, mesh.key, first, mesh.indexCount);
      }
    },
  };
}
