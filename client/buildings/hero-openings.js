import { ARCH, STYLE } from '../../shared/enums.js';
import { balconyType } from './appearance.js';
import { heroDetailEnabled } from './hero-detail.js';
import { PERIOD_FRONT } from './period-fronts.js';

// Hero-detail openings: every physically cut opening of an L0 wall is built
// as joinery and stone work, without a triangle budget. A window is a deep
// reveal with a moulded stone architrave, a projecting sill with a drip, a
// timber frame, two casements or two sliding sashes with glazing bars, and
// the facade shader's glass and room set back behind them. French windows
// stand on a moulded stone slab carried by consoles, behind a wrought-iron
// railing of real bars, rings and posts. Street doors get a panelled pair
// of leaves under a barred fanlight in a stone doorway with a step, and
// shops a timber or metal shopfront with a stall riser and a folding awning.
//
// Geometry is emitted in wall space through the relief emitter: points are
// [s, h, d] with s along the wall, h above the wall's ground and d out of
// the wall, and colours are linear bytes. The facade shader stops painting
// casings, sills, rails and sashes on hero walls (BLD_HERO_OPENINGS), so the
// modelled parts are the only ones drawn.

// Depth from the wall face to the glass of a hero opening.
export const HERO_REVEAL_DEPTH = .30;

// Street walls within this distance of the tile's load eye are built; the
// rest of the tile keeps the ordinary near-window reveals.
export const HERO_RADIUS = 35;
// Openings closer than this to the eye get every part (rings, scrolls,
// louvres, curved mouldings); the farther ones on the same walls are built
// with plainer sections so a tile stays within what a browser can hold.
export const HERO_DETAIL_RADIUS = 24;

export function heroOpeningsEnabled(opts = {}) {
  return (opts.quality === 'high' || opts.quality === 'ultra') && heroDetailEnabled(opts);
}

export function heroWall(wall, eye) {
  if (!eye) return false;
  const x = (wall.a[0]+wall.b[0])*.5, y = (wall.a[1]+wall.b[1])*.5;
  return Math.hypot(x-eye[0], y-eye[1]) <= HERO_RADIUS + wall.length*.5;
}

const fract = v => v-Math.floor(v);
// Deterministic per-building and per-opening noise, seeded from the facade seed.
const jitter = (seed, k) => fract(Math.sin(seed*127.1+k*311.7)*43758.5453);

// --- small vector kit -------------------------------------------------------
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const add = (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const mul = (a,k) => [a[0]*k,a[1]*k,a[2]*k];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = a => { const l=Math.hypot(...a); return l>1e-12 ? mul(a,1/l) : [0,0,0]; };
const S=[1,0,0], H=[0,1,0], D=[0,0,1];

// Colour helpers on linear 0..1 triples, returned as linear bytes.
const bytes = c => c.map(v=>Math.max(0,Math.min(255,Math.round(255*v))));
const shadeOf = (c,k) => c.map(v=>v*k);

// The writer wraps the emitter's quad(p0,p1,p2,p3,normal,colour[,kind]).
// Faces are oriented from an outward hint, so every helper can list its
// corners in any order. Downward faces are baked a little darker, like the
// existing stone work, because the sky light alone leaves soffits too bright.
function writer(quad) {
  let faces = 0;
  function put(a,b,c,d,colour,hint) {
    let n = cross(sub(c,a),sub(d,b));
    const l = Math.hypot(...n);
    if (!(l > 1e-10)) return;
    n = mul(n,1/l);
    if (hint && dot(n,hint) < 0) { [b,d] = [d,b]; n = mul(n,-1); }
    const k = n[1] < -.5 ? .74 : n[1] < -.1 ? .86 : n[1] > .5 ? 1.04 : 1;
    quad(a,b,c,d,n,bytes(shadeOf(colour,k)));
    faces++;
  }
  const tri = (a,b,c,colour,hint) => put(a,b,c,c,colour,hint);
  // Axis-aligned block. `skip` lists faces to leave out: f front, k back,
  // t top, b bottom, l left, r right.
  function box(s0,s1,h0,h1,d0,d1,colour,skip='') {
    if (s1-s0<1e-4 || h1-h0<1e-4 || d1-d0<1e-4) return;
    if (!skip.includes('f')) put([s0,h0,d1],[s1,h0,d1],[s1,h1,d1],[s0,h1,d1],colour,D);
    if (!skip.includes('k')) put([s0,h0,d0],[s1,h0,d0],[s1,h1,d0],[s0,h1,d0],colour,[0,0,-1]);
    if (!skip.includes('t')) put([s0,h1,d0],[s1,h1,d0],[s1,h1,d1],[s0,h1,d1],colour,H);
    if (!skip.includes('b')) put([s0,h0,d0],[s1,h0,d0],[s1,h0,d1],[s0,h0,d1],colour,[0,-1,0]);
    if (!skip.includes('l')) put([s0,h0,d0],[s0,h1,d0],[s0,h1,d1],[s0,h0,d1],colour,[-1,0,0]);
    if (!skip.includes('r')) put([s1,h0,d0],[s1,h1,d0],[s1,h1,d1],[s1,h0,d1],colour,S);
  }
  // A square bar between two points, its faces turned to `front`.
  function bar(a,b,width,depth,colour,front=D,caps=false,skipBack=false) {
    const t = unit(sub(b,a));
    let u = unit(sub(front,mul(t,dot(front,t))));
    if (Math.hypot(...u) < .5) u = unit(cross(t,H));
    const v = unit(cross(t,u));
    const hu = depth*.5, hv = width*.5;
    const corner = (p,i,j) => add(add(p,mul(u,i*hu)),mul(v,j*hv));
    const ring = [[1,1],[1,-1],[-1,-1],[-1,1]];
    for (let i=0;i<4;i++) {
      if (skipBack && i===2) continue;
      const [i0,j0]=ring[i], [i1,j1]=ring[(i+1)%4];
      const hint = add(mul(u,i0+i1),mul(v,j0+j1));
      put(corner(a,i0,j0),corner(b,i0,j0),corner(b,i1,j1),corner(a,i1,j1),colour,hint);
    }
    if (caps) {
      put(...ring.map(([i,j])=>corner(a,i,j)),colour,mul(t,-1));
      put(...ring.map(([i,j])=>corner(b,i,j)),colour,t);
    }
  }
  // Sweeps an open profile along a polyline drawn clockwise around the body
  // in the plane (origin o, axes x and y, profile height along w). Profile
  // points are [offset out of the outline, height], traced clockwise with
  // the material on the inner side. Corners are mitred.
  function sweep(path, profile, colour, frame) {
    const { o=[0,0,0], x=S, y=H, w=D } = frame;
    const segs = [];
    for (let k=0;k<path.length-1;k++) {
      const dx=path[k+1][0]-path[k][0], dy=path[k+1][1]-path[k][1], l=Math.hypot(dx,dy);
      segs.push(l>1e-9 ? [-dy/l,dx/l] : [0,0]);
    }
    const mitre = path.map((p,k) => {
      if (k===0) return segs[0];
      if (k===path.length-1) return segs[k-1];
      const a=segs[k-1], b=segs[k], c=1+a[0]*b[0]+a[1]*b[1];
      return c>1e-3 ? [(a[0]+b[0])/c,(a[1]+b[1])/c] : a;
    });
    const at = (k,[off,hgt]) => {
      const px=path[k][0]+mitre[k][0]*off, py=path[k][1]+mitre[k][1]*off;
      return add(add(add(o,mul(x,px)),mul(y,py)),mul(w,hgt));
    };
    for (let k=0;k<path.length-1;k++) {
      const n3 = add(mul(x,segs[k][0]),mul(y,segs[k][1]));
      for (let j=0;j<profile.length-1;j++) {
        const p=profile[j], q=profile[j+1];
        const hint = add(mul(n3,-(q[1]-p[1])),mul(w,q[0]-p[0]));
        put(at(k,p),at(k+1,p),at(k+1,q),at(k,q),colour,hint);
      }
    }
  }
  // Extrudes a simple polygon given in the (u, v) plane at offsets a..b
  // along the third axis t: side walls and both caps.
  function extrude(poly, a, b, colour, { u=D, v=H, t=S, o=[0,0,0] } = {}) {
    const P = (p,k) => add(add(add(o,mul(u,p[0])),mul(v,p[1])),mul(t,k));
    let area=0;
    for (let i=0;i<poly.length;i++) {
      const p=poly[i], q=poly[(i+1)%poly.length];
      area += p[0]*q[1]-q[0]*p[1];
    }
    const sign = area>0 ? 1 : -1;
    for (let i=0;i<poly.length;i++) {
      const p=poly[i], q=poly[(i+1)%poly.length];
      const n2 = [(q[1]-p[1])*sign,-(q[0]-p[0])*sign];
      put(P(p,a),P(q,a),P(q,b),P(p,b),colour,add(mul(u,n2[0]),mul(v,n2[1])));
    }
    for (const [i,j,k] of earClip(poly)) {
      tri(P(poly[i],a),P(poly[j],a),P(poly[k],a),colour,mul(t,-1));
      tri(P(poly[i],b),P(poly[j],b),P(poly[k],b),colour,t);
    }
  }
  return { put, tri, box, bar, sweep, extrude, count: () => faces };
}

// Ear clipping for the small simple polygons of consoles and panels.
function earClip(poly) {
  const n = poly.length;
  if (n < 3) return [];
  let area = 0;
  for (let i=0;i<n;i++) {
    const p=poly[i], q=poly[(i+1)%n];
    area += p[0]*q[1]-q[0]*p[1];
  }
  const ccw = area > 0;
  const idx = [...Array(n).keys()];
  const out = [];
  const crossZ = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  const inside = (p,a,b,c) => {
    const d1=crossZ(a,b,p), d2=crossZ(b,c,p), d3=crossZ(c,a,p);
    return ccw ? d1>0 && d2>0 && d3>0 : d1<0 && d2<0 && d3<0;
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 400) {
    let clipped = false;
    for (let i=0;i<idx.length;i++) {
      const ia=idx[(i+idx.length-1)%idx.length], ib=idx[i], ic=idx[(i+1)%idx.length];
      const a=poly[ia], b=poly[ib], c=poly[ic];
      const z = crossZ(a,b,c);
      if (ccw ? z <= 1e-12 : z >= -1e-12) continue;
      if (idx.some(j => j!==ia && j!==ib && j!==ic && inside(poly[j],a,b,c))) continue;
      out.push([ia,ib,ic]);
      idx.splice(i,1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push([idx[0],idx[1],idx[2]]);
  return out;
}

// --- profiles (offset out of the outline, height), clockwise ---------------
// Architrave: a rounded inner arris, a flat fascia, a quirk and an outer
// bead standing proud of the fascia, then the outer fillet down to the wall.
function architraveProfile(width, proj) {
  const k = width/.17, p = proj/.05;
  return [[0,0],[0,.034*p],[.004*k,.042*p],[.014*k,.049*p],[.024*k,.05*p],[.112*k,.05*p],[.114*k,.043*p],
    [.12*k,.043*p],[.124*k,.054*p],[.133*k,.062*p],[.143*k,.065*p],[.153*k,.061*p],[.16*k,.052*p],
    [.163*k,.04*p],[.17*k,.036*p],[.17*k,0]];
}
// Slab, sill and cornice edges: from the inner top over the nose to the
// inner bottom. `depth` closes the band over the whole plan.
function noseProfile(depth, thick, kind='slab') {
  if (kind === 'sill') {
    // Weathered top, a rounded nose and a drip groove in the soffit.
    return [[-depth,0],[-.012,-.006],[0,-.012],[.008,-.018],[.012,-.03],[.01,-.045],[.004,-.054],
      [-.006,-.058],[-.02,-thick+.012],[-.028,-thick+.012],[-.028,-thick],[-depth,-thick]];
  }
  // Slab: square fillet, ovolo, fillet and a set-back cyma to the soffit.
  return [[-depth,0],[0,0],[0,-.028],[-.012,-.031],[-.024,-.04],[-.032,-.052],[-.036,-.066],
    [-.036,-.074],[-.046,-.074],[-.05,-.082],[-.062,-.094],[-.074,-.1],[-.074,-thick],[-depth,-thick]];
}
// Cornice over a lintel frieze, sitting on the frieze top (height 0).
function corniceProfile(depth, reach, rise) {
  const r = reach, z = rise;
  return [[-depth,z],[r,z],[r,z*.78],[r*.92,z*.72],[r*.82,z*.66],[r*.7,z*.62],[r*.66,z*.52],[r*.6,z*.5],
    [r*.5,z*.42],[r*.36,z*.3],[r*.22,z*.22],[r*.12,z*.14],[r*.1,z*.06],[0,0],[-depth,0]];
}

// --- palettes ---------------------------------------------------------------
const TIMBER = [
  [.80,.78,.71], [.86,.84,.78], [.70,.71,.66],         // whites and greys
  [.032,.085,.05], [.05,.11,.075],                       // bottle greens
  [.13,.045,.028], [.085,.045,.03],                      // oxblood and brown
];
const IRONS = [[.018,.018,.02],[.02,.04,.03],[.03,.026,.024]];
const BRASS = [.42,.3,.12];
const CANVAS = [[.40,.07,.05],[.12,.24,.14],[.62,.58,.48],[.07,.12,.26],[.48,.30,.10]];

function kitOf(f) {
  const formal = f.style===STYLE.LISBOA_BAIXA_CHIADO || f.arch===ARCH.POMBALINE_BLOCK || f.arch===ARCH.PALACE ||
    Boolean(f.appearance?.[1] & PERIOD_FRONT);
  const modern = f.arch===ARCH.MODERN_APARTMENT || f.style===STYLE.LISBOA_MODERN || f.style===STYLE.PORTO_MODERN ||
    f.style===STYLE.SUBURBAN_GENERIC || f.suburban;
  return { formal, modern };
}

// Returns the emitter for one wall, or undefined where the wall keeps the
// ordinary surrounds.
export function heroOpenings(f, wall, trim, eye, depth = HERO_REVEAL_DEPTH) {
  if (!trim || f.key!=='bld.facade' || f.utility || f.belaVista!==undefined) return;
  const seed = f.seed ?? 0;
  const { formal, modern } = kitOf(f);
  const pick = (k, chance) => jitter(seed,k) < chance;
  const stone = trim.map(c=>c*(.97+.06*jitter(seed,1)));
  const stoneDark = shadeOf(stone,.9);
  const timber = TIMBER[Math.floor(jitter(seed,2)*TIMBER.length)];
  const doorTimber = pick(3,.5) ? timber : TIMBER[3+Math.floor(jitter(seed,4)*4)];
  const iron = IRONS[Math.floor(jitter(seed,5)*IRONS.length)];
  const style = {
    archW: (modern ? .09 : formal ? .17 : .14)*(.92+.16*jitter(seed,6)),
    archP: (modern ? .025 : .05)*(.85+.3*jitter(seed,7)),
    // Window type: two casements, or two sliding sashes.
    sash: !modern && pick(8,formal ? .3 : .45),
    // A cornice over the first-floor heads, and over all heads on some fronts.
    hood: !modern && pick(9,formal ? .8 : .35), hoodAll: pick(10,.3),
    keystone: !modern && pick(11,.45),
    // What hangs in front of the glass: nothing, roller blinds, or louvred shutters.
    dress: modern ? (pick(12,.6) ? 'roller' : 'none') : jitter(seed,12) < .45 ? 'none' : jitter(seed,12) < .78 ? 'roller' : 'shutters',
    ringFrieze: pick(13,.65), twist: pick(14,.4),
    panes: 2+Math.floor(jitter(seed,15)*2),
  };
  const bt = balconyType(f.profile?.balcony?.type ?? 'none');
  const length = wall.length, ceiling = Math.min(wall.ha,wall.hb)-.06;
  const french = o => o.storey>=1 && o.z0-(f.ground+(o.storey-1)*f.floor) < .5;
  const balconette = o => o.storey>=1 && !modern && !o.loggia && Boolean(f.balcony) && bt>0 && bt<4 &&
    (o.bay ?? 0)>=.30;

  // Free space around an opening: half the pier to each neighbour.
  function room(o, openings) {
    const {x0:l,x1:r,z0:b,z1:t} = o;
    let left=l, right=length-r, up=ceiling-t, down=b-Math.max(wall.bottom,0)-.02;
    for (const other of openings) {
      if (other===o) continue;
      if (other.z0<t && other.z1>b) {
        if (other.x1<=l) left=Math.min(left,(l-other.x1)*.5);
        if (other.x0>=r) right=Math.min(right,(other.x0-r)*.5);
      }
      if (other.x0<r+.4 && other.x1>l-.4) {
        if (other.z0>=t) up=Math.min(up,(other.z0-t)*.5);
        if (other.z1<=b) down=Math.min(down,(b-other.z1)*.5);
      }
    }
    return { left:left-.02, right:right-.02, up, down };
  }

  // Plain sections for the openings beyond the detail radius.
  let full = true;
  const plainProfile = (w, p) => [[0,0],[0,p],[w,p],[w,0]];
  const plainNose = (reach, thick) => [[-reach,0],[0,0],[0,-thick],[-reach,-thick]];
  const ux = wall.a && wall.length ? (wall.b[0]-wall.a[0])/wall.length : 0;
  const uy = wall.a && wall.length ? (wall.b[1]-wall.a[1])/wall.length : 0;

  function emit(o, openings, quad) {
    if (o.loggia) return;
    const m = (o.x0+o.x1)*.5;
    full = !eye || !wall.a ||
      Math.hypot(wall.a[0]+ux*m-eye[0], wall.a[1]+uy*m-eye[1]) <= HERO_DETAIL_RADIUS;
    const g = writer(quad);
    const space = room(o, openings);
    const k = Math.floor(o.x0*7.31+o.z0*3.17);
    const local = i => jitter(seed+k*.013,i);
    let result;
    if (o.kind==='window') result = windowOpening(g, o, space, local);
    else if (o.kind==='door') result = door(g, o, space, local);
    else if (o.kind==='shop') result = shop(g, o, space, local);
    if (result) result.faces = g.count();
    return result;
  }

  // --- stone surround --------------------------------------------------------
  function architrave(g, l, r, b, t, width, proj, colour=stone) {
    g.sweep([[l,b],[l,t],[r,t],[r,b]],full ? architraveProfile(width,proj) : plainProfile(width,proj),colour,{});
  }
  function sill(g, L, R, top, reach, thick) {
    g.sweep([[L,0],[L,reach],[R,reach],[R,0]],full ? noseProfile(reach,thick,'sill') : plainNose(reach,thick),stone,
      { o:[0,top,0], x:S, y:D, w:H });
  }
  function headCornice(g, l, r, H0, width, proj, space, rich) {
    const reach = Math.min(.09,Math.max(.02,Math.min(space.left,space.right)-width-.01));
    const frieze = rich ? Math.min(.16,(space.up-.3)*.5) : 0;
    let top = H0;
    if (frieze > .05) {
      g.box(l-width,r+width,H0,H0+frieze,0,proj*.75,stone,'kb');
      // A sunk panel in the frieze.
      if (full) g.box(l+.04,r-.04,H0+.03,H0+frieze-.03,proj*.75,proj*.75+.008,stoneDark,'k');
      top += frieze;
    }
    const L = l-width-reach*.4, R = r+width+reach*.4, Dp = proj+.02;
    const rise = Math.min(.14,Math.max(.07,space.up-(top-H0)-.08));
    if (rise < .05) return top;
    g.sweep([[L,0],[L,Dp],[R,Dp],[R,0]],full ? corniceProfile(Dp,reach+.03,rise) :
      [[-Dp,rise],[reach+.03,rise],[reach+.03,rise*.6],[0,0],[-Dp,0]],stone,{ o:[0,top,0], x:S, y:D, w:H });
    return top+rise;
  }
  function keystone(g, m, t, top, proj) {
    const w0=.05, w1=.075, d=proj+.022;
    g.extrude([[m-w0,t-.06],[m+w0,t-.06],[m+w1,top],[m-w1,top]],0,d,shadeOf(stone,1.03),{ u:S, v:H, t:D });
  }

  // --- joinery inside the reveal -----------------------------------------------
  // Glazing bar with a chamfered front, between two points in the wall plane.
  function glazingBar(g, a, b, back, colour) {
    const front = back+.034, w = .011, c = .006;
    const t = unit(sub(b,a));
    const n = [-t[1],t[0],0];
    const poly = [[-w,back],[w,back],[w,front-c],[w-c,front],[-w+c,front],[-w,front-c]];
    const at = (p,[x,z]) => [p[0]+n[0]*x,p[1]+n[1]*x,z];
    for (let i=0;i<poly.length;i++) {
      const p=poly[i], q=poly[(i+1)%poly.length];
      const mid=[(p[0]+q[0])*.5,(p[1]+q[1])*.5-(back+front)*.5];
      g.put(at(a,p),at(b,p),at(b,q),at(a,q),colour,[n[0]*mid[0],n[1]*mid[0],mid[1]]);
    }
  }
  // A leaf of joinery (casement or sash): stiles and rails standing in front
  // of the glass, glazing bars, and an optional panelled foot.
  function leaf(g, l, r, b, t, back, colour, { cols=1, rows=3, panel=0, rail=.06, foot=.085, stile=.055 } = {}) {
    const front = back+.052;
    g.box(l,l+stile,b,t,back,front,colour,'k');
    g.box(r-stile,r,b,t,back,front,colour,'k');
    g.box(l+stile,r-stile,t-rail,t,back,front,colour,'klr');
    const glassB = b+(panel>0 ? panel : foot);
    // The bottom rail is deeper and carries a weather drip.
    g.box(l+stile,r-stile,b,b+foot,back,front+.008,colour,'klr');
    if (panel > 0) {
      g.box(l+stile,r-stile,glassB-rail*.8,glassB,back,front,colour,'klr');
      // Raised and fielded panel between the foot rail and the lock rail.
      const pl=l+stile, pr=r-stile, pb=b+foot, pt=glassB-rail*.8;
      if (pt-pb > .08 && pr-pl > .08) {
        g.box(pl,pr,pb,pt,back,back+.018,shadeOf(colour,.92),'klrtb');
        const e=.03, d0=back+.018, d1=back+.036;
        const P=[[pl+.008,pb+.008,d0],[pr-.008,pb+.008,d0],[pr-.008,pt-.008,d0],[pl+.008,pt-.008,d0]];
        const Q=[[pl+e,pb+e,d1],[pr-e,pb+e,d1],[pr-e,pt-e,d1],[pl+e,pt-e,d1]];
        for (let i=0;i<4;i++) {
          const j=(i+1)%4, mid=mul(add(add(P[i],P[j]),add(Q[i],Q[j])),.25);
          const centre=[(pl+pr)*.5,(pb+pt)*.5,d0];
          g.put(P[i],P[j],Q[j],Q[i],colour,add(sub(mid,centre),[0,0,.05]));
        }
        g.put(...Q,colour,D);
      }
    }
    const gl=l+stile, gr=r-stile, gb=glassB, gt=t-rail;
    const barBack = back+.004;
    for (let i=1;i<cols;i++) {
      const s=gl+(gr-gl)*i/cols;
      glazingBar(g,[s,gb,0],[s,gt,0],barBack,colour);
    }
    for (let i=1;i<rows;i++) {
      const h=gb+(gt-gb)*i/rows;
      glazingBar(g,[gl,h,0],[gr,h,0],barBack,colour);
    }
  }
  // Outer frame of the opening, its timber sill, and an optional transom.
  function frame(g, l, r, b, t, back, colour, transom) {
    const fw=.05, front=back+.075;
    g.box(l,l+fw,b,t,back,front,colour,'k');
    g.box(r-fw,r,b,t,back,front,colour,'k');
    g.box(l+fw,r-fw,t-fw,t,back,front,colour,'klr');
    // Timber sill of the frame with a sloped top.
    const sb=b, st=b+.045;
    g.extrude([[back,sb],[front+.03,sb],[front+.03,sb+.02],[front,st],[back,st]],l+fw,r-fw,colour,{ u:D, v:H, t:S });
    if (transom) g.box(l+fw,r-fw,transom-.035,transom+.035,back,front+.01,colour,'klr');
    return { l:l+fw, r:r-fw, b:st, t:t-fw };
  }
  function fanlight(g, l, r, b, t, back, colour, radial) {
    const cols = Math.max(2,Math.round((r-l)/.24));
    if (radial) {
      const m=[(l+r)*.5,b,0];
      for (let i=1;i<cols*2;i++) {
        const a=Math.PI*i/(cols*2);
        const dx=Math.cos(a), dy=Math.sin(a);
        const reach=Math.min(Math.abs(dx)>1e-6 ? (r-l)*.5/Math.abs(dx) : Infinity,(t-b)/Math.max(dy,1e-6));
        glazingBar(g,m,[m[0]+dx*reach,b+dy*reach,0],back,colour);
      }
      // Hub of the fan.
      g.box(m[0]-.07,m[0]+.07,b,b+.06,back,back+.045,colour,'k');
    } else {
      for (let i=1;i<cols;i++) {
        const s=l+(r-l)*i/cols;
        glazingBar(g,[s,b,0],[s,t,0],back,colour);
      }
    }
  }
  // Espagnolette: the iron rod down the meeting stile, with a lever handle.
  function espagnolette(g, s, b, t, d) {
    g.box(s-.007,s+.007,b+.08,t-.08,d,d+.012,iron,'k');
    const m=b+(t-b)*.42;
    g.box(s-.012,s+.012,m-.02,m+.02,d,d+.02,BRASS,'k');
    g.box(s+.008,s+.016,m-.11,m+.005,d+.016,d+.03,BRASS,'k');
  }

  // Exterior louvred shutters hinged at the reveal: open against the wall,
  // ajar, or closed in front of the glass.
  function shutterLeaf(g, hinge, b, t, w, angle, side, colour) {
    // `angle` 0 closed across the opening, PI folded back to the wall.
    const dir=[side*Math.cos(angle),0,Math.sin(angle)];
    const nrm=[side*-Math.sin(angle),0,Math.cos(angle)];
    const at = (u,h,off=0) => add(add([hinge[0],h,hinge[2]],mul(dir,u)),mul(nrm,off));
    const th=.028, st=.05;
    // Stiles and rails as thin boxes along the leaf.
    const plank = (u0,u1,h0,h1) => {
      const c=[at(u0,h0,-th*.5),at(u1,h0,-th*.5),at(u1,h1,-th*.5),at(u0,h1,-th*.5)];
      const e=[at(u0,h0,th*.5),at(u1,h0,th*.5),at(u1,h1,th*.5),at(u0,h1,th*.5)];
      g.put(...e,colour,nrm);
      g.put(...c,colour,mul(nrm,-1));
      g.put(c[0],c[1],e[1],e[0],colour,[0,-1,0]);
      g.put(c[3],c[2],e[2],e[3],colour,H);
      g.put(c[0],c[3],e[3],e[0],colour,mul(dir,-1));
      g.put(c[1],c[2],e[2],e[1],colour,dir);
    };
    plank(0,st,b,t);
    plank(w-st,w,b,t);
    plank(st,w-st,t-.06,t);
    plank(st,w-st,b,b+.08);
    const mid=b+(t-b)*.48;
    plank(st,w-st,mid-.035,mid+.035);
    if (!full) {
      plank(st,w-st,b+.08,t-.06);
      return;
    }
    // Louvres: tilted slats, front edge down.
    const pitch=.045;
    for (const [h0,h1] of [[b+.08,mid-.035],[mid+.035,t-.06]]) {
      const n=Math.floor((h1-h0)/pitch);
      for (let i=0;i<n;i++) {
        const h=h0+(i+.5)*(h1-h0)/n;
        const a=at(st,h+.016,-.01), c=at(w-st,h+.016,-.01), e=at(w-st,h-.016,.012), f=at(st,h-.016,.012);
        g.put(f,e,c,a,shadeOf(colour,.96),add(H,nrm));
        g.put(a,c,e,f,shadeOf(colour,.7),sub(mul(nrm,-1),H));
      }
    }
  }

  function rollerBlind(g, l, r, b, t, drop) {
    // Guides in the reveal and the slatted blind lowered part of the way.
    const d0=-.075, d1=-.04;
    const tone = pick(16,.5) ? [.74,.72,.66] : shadeOf(timber,1);
    g.box(l,l+.03,b,t,d0,d1,tone,'k');
    g.box(r-.03,r,b,t,d0,d1,tone,'k');
    const bottom=t-drop*(t-b);
    const pitch=full ? .05 : .12;
    const n=Math.max(1,Math.floor((t-bottom)/pitch));
    for (let i=0;i<n;i++) {
      const h1=t-i*pitch, h0=h1-pitch;
      g.put([l+.03,h1,d0+.012],[r-.03,h1,d0+.012],[r-.03,h0+.006,d0+.022],[l+.03,h0+.006,d0+.022],tone,[0,.2,1]);
      g.put([l+.03,h0+.006,d0+.022],[r-.03,h0+.006,d0+.022],[r-.03,h0,d0+.012],[l+.03,h0,d0+.012],shadeOf(tone,.8),[0,-.6,1]);
    }
    g.box(l+.03,r-.03,bottom-.035,bottom,d0+.005,d0+.03,shadeOf(tone,.7));
  }

  // --- wrought iron -------------------------------------------------------------
  // A railing along the three edges of a slab: posts, handrail, a ring frieze,
  // balusters (some twisted) and scrolls under the handrail.
  function railing(g, L, R, floor, top, depth, local) {
    const bw=.016;
    const path=[[L,0],[L,depth],[R,depth],[R,0]];
    // Handrail: a flat bar with a rounded top, swept with mitres.
    g.sweep(path,[[-.024,-.006],[-.024,.016],[-.018,.026],[-.006,.032],[.006,.032],[.018,.026],[.024,.016],[.024,-.006],[-.024,-.006]],
      iron,{ o:[0,top-.032,0], x:S, y:D, w:H });
    // Bottom rail and the frieze bars.
    const flat=(h,hh)=>g.sweep(path,[[-.009,0],[-.009,hh],[.009,hh],[.009,0],[-.009,0]],iron,{ o:[0,h,0], x:S, y:D, w:H });
    flat(floor+.035,.018);
    const frieze = full && style.ringFrieze && top-floor > .7;
    const f0=floor+.14, f1=floor+.32;
    if (frieze) { flat(f0-.009,.018); flat(f1,.018); }
    // Corner posts with a turned finial.
    for (const s of [L,R]) {
      g.box(s-.019,s+.019,floor,top-.03,depth-.019,depth+.019,iron);
      g.box(s-.026,s+.026,top+.002,top+.03,depth-.026,depth+.026,iron);
      if (!full) continue;
      const finial=[[-.02,0],[.02,0],[.026,.02],[.018,.042],[.006,.056],[-.006,.056],[-.018,.042],[-.026,.02]];
      g.extrude(finial,depth-.012,depth+.012,iron,{ u:S, v:H, t:D, o:[s,top+.03,0] });
      g.extrude(finial,s-.012,s+.012,iron,{ u:D, v:H, t:S, o:[0,top+.03,depth] });
    }
    // Balusters along the front: full height above the frieze, short below.
    const n=Math.max(2,Math.round((R-L)/.115));
    const front=[0,0,1];
    for (let i=1;i<n;i++) {
      const s=L+(R-L)*i/n;
      const twisted=full && style.twist && i%2===1;
      if (frieze) {
        g.bar([s,floor+.044,depth],[s,f0,depth],bw,bw,iron,front);
        g.bar([s,f1+.018,depth],[s,top-.03,depth],bw,bw,iron,front);
      } else g.bar([s,floor+.044,depth],[s,top-.03,depth],bw,bw,iron,front);
      if (twisted) {
        // A forged twist reads as a run of offset collars.
        const h0=(frieze ? f1 : floor)+.12, h1=top-.12;
        for (let h=h0;h<h1;h+=.09) g.box(s-.013,s+.013,h,h+.025,depth-.013,depth+.013,iron,'k');
      }
    }
    // Ring frieze: touching rings between the frieze bars.
    if (frieze) {
      const diameter=f1-f0-.006, count=Math.max(1,Math.floor((R-L-.04)/diameter));
      const step=(R-L)/count;
      for (let i=0;i<count;i++) ring(g,[L+step*(i+.5),(f0+f1)*.5,depth],Math.min(step,diameter)*.48,.012,iron,10);
    }
    // C-scrolls hanging from the handrail between balusters.
    const scrolls=full ? Math.max(1,Math.floor((R-L)/.23)) : 0;
    for (let i=0;i<scrolls;i++) {
      const c=L+(R-L)*(i+.5)/scrolls;
      arc(g,[c-.045,top-.085,depth],.045,0,Math.PI*1.25,.011,iron);
      arc(g,[c+.045,top-.085,depth],.045,-Math.PI*.25,Math.PI,.011,iron);
    }
    // Returns back to the wall.
    const m=Math.max(1,Math.round(depth/.115));
    for (const s of [L,R]) for (let i=1;i<m;i++) {
      const d=depth*i/m;
      if (frieze) {
        g.bar([s,floor+.044,d],[s,f0,d],bw,bw,iron,[s===L ? -1 : 1,0,0]);
        g.bar([s,f0,d],[s,top-.03,d],bw,bw,iron,[s===L ? -1 : 1,0,0]);
      } else g.bar([s,floor+.044,d],[s,top-.03,d],bw,bw,iron,[s===L ? -1 : 1,0,0]);
    }
  }
  function ring(g, c, radius, bw, colour, n) {
    for (let i=0;i<n;i++) {
      const a0=2*Math.PI*i/n, a1=2*Math.PI*(i+1)/n;
      g.bar([c[0]+radius*Math.cos(a0),c[1]+radius*Math.sin(a0),c[2]],
        [c[0]+radius*Math.cos(a1),c[1]+radius*Math.sin(a1),c[2]],bw,bw,colour,D,false,true);
    }
  }
  function arc(g, c, radius, a0, a1, bw, colour) {
    const n=Math.max(3,Math.round(Math.abs(a1-a0)/(Math.PI/5)));
    for (let i=0;i<n;i++) {
      const p=a0+(a1-a0)*i/n, q=a0+(a1-a0)*(i+1)/n;
      g.bar([c[0]+radius*Math.cos(p),c[1]+radius*Math.sin(p),c[2]],
        [c[0]+radius*Math.cos(q),c[1]+radius*Math.sin(q),c[2]],bw,bw,colour,D,false,true);
    }
  }
  // Moulded stone slab on consoles, with its railing.
  function balcony(g, L, R, floor, reach, space, local, railTop) {
    const thick=.13;
    g.sweep([[L,0],[L,reach],[R,reach],[R,0]],full ? noseProfile(reach,thick) : plainNose(reach,thick),stone,
      { o:[0,floor,0], x:S, y:D, w:H });
    const consoleH=Math.min(.42,space.down-thick-.06);
    if (consoleH > .14) {
      const n=R-L>2.1 ? 3 : 2;
      for (let i=0;i<n;i++) {
        const c=L+.16+(R-L-.32)*i/(n-1);
        if (full) consoleBracket(g,c,floor-thick,consoleH,reach-.1);
        else g.box(c-.05,c+.05,floor-thick-consoleH*.6,floor-thick,0,reach-.12,shadeOf(stone,.96),'k');
      }
    }
    railing(g,L+.04,R-.04,floor,railTop,reach-.045,local);
  }
  // Scrolled console: an S-curve from the slab soffit back into the wall,
  // with a volute disc at its head.
  function consoleBracket(g, c, top, height, reach) {
    const poly=[[0,top]];
    const n=8;
    for (let i=0;i<=n;i++) {
      const t=i/n, sm=t*t*(3-2*t);
      poly.push([.03+(reach-.03)*(1-sm),top-height*t]);
    }
    poly.push([0,top-height]);
    const w=.055;
    g.extrude(poly,c-w,c+w,shadeOf(stone,.96),{ u:D, v:H, t:S });
    // Volute discs either side of the console head.
    for (const side of [-1,1]) {
      const s=c+side*(w+.006);
      const disc=[];
      for (let i=0;i<10;i++) {
        const a=2*Math.PI*i/10;
        disc.push([reach-.06+.045*Math.cos(a),top-.06+.045*Math.sin(a)]);
      }
      g.extrude(disc,side<0 ? s-.006 : s-.012,side<0 ? s+.012 : s+.006,stone,{ u:D, v:H, t:S });
    }
  }

  // --- the openings -----------------------------------------------------------------
  function windowOpening(g, o, space, local) {
    const {x0:l,x1:r,z0:b,z1:t} = o;
    const side=Math.min(space.left,space.right);
    const isFrench=french(o);
    const withBalcony=isFrench || balconette(o);
    const width=Math.max(.06,Math.min(style.archW,side-.01)), proj=style.archP;
    if (side < .05 || space.up < .06) return;
    const back=-depth;
    // Stone surround: the architrave stands on the sill or on the balcony slab.
    let crown=t;
    if (withBalcony) {
      const reach=isFrench ? .5+.12*jitter(seed,20) : .28+.05*jitter(seed,20);
      const over=Math.min(.34,side+.04);
      const L=Math.max(.03,l-width-Math.min(over,.2)), R=Math.min(length-.03,r+width+Math.min(over,.2));
      const railTop=b+(isFrench ? .96+.06*jitter(seed,21) : .58);
      balcony(g,L,R,b,reach,space,local,railTop);
    } else {
      const reach=proj+.06, over=Math.min(.06,Math.max(0,side-width));
      const thick=Math.min(.1,Math.max(.05,space.down*.6));
      sill(g,l-width-over,r+width+over,b,reach,thick);
      // Two small corbels under a long sill.
      if (space.down-thick > .16 && formal)
        for (const c of [l-width*.5,r+width*.5]) g.box(c-.05,c+.05,b-thick-.13,b-thick,0,reach-.05,stoneDark);
    }
    const headW=Math.min(width,space.up-.03);
    architrave(g,l,r,b,t,width,proj);
    crown=t+width;
    const main=o.storey===1 || style.hoodAll;
    if (style.hood && main && space.up > width+.25) crown=headCornice(g,l,r,t+width,width,proj,space,isFrench);
    else if (style.keystone && space.up > width+.08) keystone(g,(l+r)*.5,t,t+width+.03,proj);
    void headW;

    // Joinery set back in the reveal.
    const tall=t-b;
    const transom=tall>1.75 ? t-Math.min(.48,tall*.2) : undefined;
    const inner=frame(g,l,r,b,t,back,timber,transom);
    const leafTop=transom!==undefined ? transom-.035 : inner.t;
    if (transom!==undefined) fanlight(g,inner.l,inner.r,transom+.035,inner.t,back+.004,timber,isFrench && pick(22,.5));
    const sashBack=back+.006;
    const lw=inner.r-inner.l, leaves=lw>.5 ? 2 : 1;
    if (style.sash && !isFrench) {
      // Two sliding sashes: the lower one in front, raised on some windows.
      const mid=inner.b+(leafTop-inner.b)*.5;
      const raise=local(30)<.18 ? (.12+.3*local(31))*(leafTop-inner.b)*.5 : 0;
      leaf(g,inner.l,inner.r,mid-.02,leafTop,sashBack,timber,{ cols:style.panes+1, rows:2, rail:.05, foot:.045 });
      leaf(g,inner.l,inner.r,inner.b+raise,mid+.02+raise,sashBack+.05,timber,{ cols:style.panes+1, rows:2, rail:.045, foot:.07 });
    } else {
      const rows=Math.max(2,Math.round((leafTop-inner.b-(isFrench ? .45 : 0))/.42));
      for (let i=0;i<leaves;i++) {
        const ll=inner.l+lw*i/leaves, lr=inner.l+lw*(i+1)/leaves;
        leaf(g,ll,lr,inner.b,leafTop,sashBack,timber,{ rows, panel:isFrench ? .42 : 0 });
      }
      if (leaves===2) {
        const m=(inner.l+inner.r)*.5;
        // Cover bead on the meeting stiles and the espagnolette.
        g.box(m-.016,m+.016,inner.b,leafTop,sashBack+.052,sashBack+.066,timber,'k');
        espagnolette(g,m,inner.b,leafTop,sashBack+.066);
      }
    }
    // Dress in front of the glass.
    if (style.dress==='roller' && !isFrench && local(40)<.7) rollerBlind(g,l+.002,r-.002,b,t-.002,.15+.85*local(41)*local(41));
    else if (style.dress==='shutters' && local(42)<.85) {
      const w=(r-l)*.5-.004;
      // Folded back flat over the surround, ajar into the street, or closed
      // inside the reveal. A leaf only opens where the pier has room for it.
      let state=local(43);
      if (state<.75 && side<w+.02) state=.8;
      const outside=proj+.024;
      for (const [hinge,turn,k] of [[l,1,0],[r,-1,1]]) {
        const a=state<.45 ? Math.PI-.03 : state<.75 ? Math.PI*.5+.35+local(44+k)*.8 : 0;
        shutterLeaf(g,[hinge,0,state<.75 ? outside : -.05],b+.004,t-.004,w,a,turn,timber);
      }
    }
    return { balcony:withBalcony, crown };
  }

  function door(g, o, space, local) {
    const {x0:l,x1:r,z0:b,z1:t} = o;
    const side=Math.min(space.left,space.right);
    if (side < .06) return;
    const width=Math.max(.08,Math.min(style.archW*1.35,side-.01)), proj=style.archP*1.3;
    const back=-depth;
    // Plinth blocks under the jambs, then the architrave over them.
    const plinth=Math.min(.32,(t-b)*.14);
    for (const [s0,s1] of [[l-width-.015,l],[r,r+width+.015]]) g.box(s0,s1,b,b+plinth,0,proj+.012,stone,'k');
    g.sweep([[l,b+plinth],[l,t],[r,t],[r,b+plinth]],architraveProfile(width,proj),stone,{});
    let crown=t+width;
    if (space.up > width+.3) crown=headCornice(g,l,r,t+width,width,proj,space,formal);
    // Stone step projecting into the street.
    const reach=.28;
    g.sweep([[l-width*.6,0],[l-width*.6,reach],[r+width*.6,reach],[r+width*.6,0]],
      [[-reach,0],[0,0],[.008,-.012],[.008,-.03],[0,-.04],[0,-.16-(o.lift ?? 0)],[-reach,-.16-(o.lift ?? 0)]],stone,
      { o:[0,b,0], x:S, y:D, w:H });
    // Frame, fanlight and two panelled leaves.
    const tall=t-b, fan=tall>2.1 ? Math.min(.62,tall*.24) : 0;
    const transom=fan ? t-fan : undefined;
    const inner=frame(g,l,r,b,t,back,doorTimber,transom);
    if (transom!==undefined) {
      fanlight(g,inner.l,inner.r,transom+.035,inner.t,back+.004,doorTimber,pick(23,.6));
      // An iron grille in front of the fanlight glass.
      const n=Math.max(3,Math.round((inner.r-inner.l)/.09));
      for (let i=1;i<n;i++) {
        const s=inner.l+(inner.r-inner.l)*i/n;
        g.bar([s,transom+.035,back+.06],[s,inner.t,back+.06],.012,.012,iron);
      }
    }
    const top=transom!==undefined ? transom-.035 : inner.t;
    const lw=inner.r-inner.l, leaves=lw>.85 ? 2 : 1;
    for (let i=0;i<leaves;i++) {
      const ll=inner.l+lw*i/leaves, lr=inner.l+lw*(i+1)/leaves;
      doorLeaf(g,ll,lr,inner.b,top,back+.006,doorTimber,local);
    }
    if (leaves===2) {
      const m=(inner.l+inner.r)*.5;
      g.box(m-.02,m+.02,inner.b,top,back+.064,back+.08,doorTimber,'k');
    }
    // Knocker and handle.
    const hs=leaves===2 ? (inner.l+inner.r)*.5+.09 : inner.r-.1;
    g.box(hs-.02,hs+.02,b+1.02,b+1.06,back+.07,back+.1,BRASS);
    ring(g,[hs,b+1.42,back+.09],.06,.014,BRASS,10);
    return { crown };
  }
  function doorLeaf(g, l, r, b, t, back, colour, local) {
    const stile=.11, front=back+.058;
    g.box(l,l+stile,b,t,back,front,colour,'k');
    g.box(r-stile,r,b,t,back,front,colour,'k');
    g.box(l+stile,r-stile,t-.12,t,back,front,colour,'klr');
    g.box(l+stile,r-stile,b,b+.2,back,front,colour,'klr');
    // Three panels: tall top, middle, short foot, separated by rails.
    const h=t-.12-(b+.2);
    const rails=[b+.2+h*.28,b+.2+h*.36];
    g.box(l+stile,r-stile,rails[0],rails[1],back,front,colour,'klr');
    for (const [pb,pt] of [[b+.2,rails[0]],[rails[1],t-.12]]) {
      const pl=l+stile, pr=r-stile;
      g.box(pl,pr,pb,pt,back,back+.02,shadeOf(colour,.9),'klrtb');
      const e=.04, d0=back+.02, d1=back+.042;
      const P=[[pl+.01,pb+.01,d0],[pr-.01,pb+.01,d0],[pr-.01,pt-.01,d0],[pl+.01,pt-.01,d0]];
      const Q=[[pl+e,pb+e,d1],[pr-e,pb+e,d1],[pr-e,pt-e,d1],[pl+e,pt-e,d1]];
      const centre=[(pl+pr)*.5,(pb+pt)*.5,d0];
      for (let i=0;i<4;i++) {
        const j=(i+1)%4, mid=mul(add(add(P[i],P[j]),add(Q[i],Q[j])),.25);
        g.put(P[i],P[j],Q[j],Q[i],colour,add(sub(mid,centre),[0,0,.05]));
      }
      g.put(...Q,colour,D);
      // Bolection moulding around the panel.
      g.box(pl,pl+.012,pb,pt,back+.02,front+.006,colour,'k');
      g.box(pr-.012,pr,pb,pt,back+.02,front+.006,colour,'k');
      g.box(pl,pr,pb,pb+.012,back+.02,front+.006,colour,'klr');
      g.box(pl,pr,pt-.012,pt,back+.02,front+.006,colour,'klr');
    }
    void local;
  }

  function shop(g, o, space, local) {
    const {x0:l,x1:r,z0:b,z1:t} = o;
    const side=Math.min(space.left,space.right);
    if (side < .05) return;
    const back=-depth;
    const tone=pick(24,.45) ? doorTimber : pick(25,.5) ? [.16,.17,.18] : [.55,.56,.55];
    const width=Math.max(.06,Math.min(.16,side-.01));
    // A stone threshold under an opening raised on sloping ground.
    if (o.lift) g.box(l-width,r+width,b-o.lift-.03,b,0,.045,stoneDark,'k');
    // Plain dressed-stone jambs and lintel band.
    if (!o.board) g.sweep([[l,b],[l,t],[r,t],[r,b]],architraveProfile(width,style.archP*.8),stone,{});
    else for (const [s0,s1] of [[l-width,l],[r,r+width]]) g.box(s0,s1,b,t,0,style.archP*.8,stone,'k');
    // Shopfront frame at the back of the reveal.
    const fw=.07, front=back+.09;
    g.box(l,l+fw,b,t,back,front,tone,'k');
    g.box(r-fw,r,b,t,back,front,tone,'k');
    g.box(l+fw,r-fw,t-fw,t,back,front,tone,'klr');
    const riser=Math.min(.62,Math.max(.32,.35+.25*local(50)));
    const width2=r-l-2*fw;
    // A door in the middle or to one side, flanked by display windows on a riser.
    const doorW=Math.min(.95,width2*.42);
    const doorAt=width2>2.2 ? (local(51)<.6 ? .5 : local(51)<.8 ? .2 : .8) : .5;
    const dl=l+fw+(width2-doorW)*doorAt, dr=dl+doorW;
    const transom=t-fw-Math.min(.45,(t-b)*.17);
    g.box(l+fw,r-fw,transom-.035,transom+.035,back,front+.01,tone,'klr');
    for (const [s0,s1] of [[l+fw,dl],[dr,r-fw]]) {
      if (s1-s0 < .12) continue;
      // Stall riser: a panelled base with a sill board.
      g.box(s0,s1,b,b+riser,back,front-.01,tone,'klr');
      g.box(s0+.05,s1-.05,b+.07,b+riser-.07,front-.01,front+.004,shadeOf(tone,.88),'k');
      g.extrude([[back,b+riser],[front+.035,b+riser],[front+.035,b+riser+.03],[back,b+riser+.045]],s0,s1,tone,{ u:D, v:H, t:S });
      // Glazing bars dividing the display.
      const n=Math.max(1,Math.round((s1-s0)/.75));
      for (let i=1;i<n;i++) {
        const s=s0+(s1-s0)*i/n;
        g.box(s-.022,s+.022,b+riser+.03,transom-.035,back,front-.02,tone,'k');
      }
      const lights=Math.max(1,Math.round((s1-s0)/.32));
      for (let i=1;i<lights;i++) glazingBar(g,[s0+(s1-s0)*i/lights,transom+.035,0],[s0+(s1-s0)*i/lights,t-fw,0],back+.004,tone);
    }
    // Door posts and the glazed door with a kick plate.
    g.box(dl-.03,dl,b,transom,back,front,tone,'k');
    g.box(dr,dr+.03,b,transom,back,front,tone,'k');
    leaf(g,dl,dr,b,transom-.035,back+.006,tone,{ rows:1, panel:.36, stile:.075, rail:.08 });
    g.box(dl+.1,dl+.13,b+.9,b+1.15,back+.06,back+.09,BRASS);
    // Folding awning on arms over the fascia, where the shop has one.
    if (o.heroAwning) awning(g,l-width*.5,r+width*.5,t+(o.board ?? 0)+.12,local);
    return { crown:t+width };
  }
  function awning(g, L, R, h, local) {
    const reach=1.15+.25*local(60), drop=.62+.18*local(61);
    const cloth=CANVAS[Math.floor(local(62)*CANVAS.length)];
    const stripe=local(63)<.5;
    const tip=[0,h-drop,reach];
    // Roller box on the wall.
    g.box(L-.05,R+.05,h-.02,h+.12,0,.16,shadeOf(cloth,.55));
    // The canvas, in stripes when it has them.
    const n=stripe ? Math.max(4,Math.round((R-L)/.24)) : 1;
    for (let i=0;i<n;i++) {
      const s0=L+(R-L)*i/n, s1=L+(R-L)*(i+1)/n;
      const c=stripe && i%2 ? [.86,.84,.78] : cloth;
      g.put([s0,h,.1],[s1,h,.1],[s1,tip[1],tip[2]],[s0,tip[1],tip[2]],c,[0,.8,.6]);
      g.put([s0,h,.1],[s0,tip[1],tip[2]],[s1,tip[1],tip[2]],[s1,h,.1],shadeOf(c,.6),[0,-.8,-.6]);
      // Scalloped valance.
      const v=.2;
      g.put([s0,tip[1],tip[2]],[s1,tip[1],tip[2]],[s1,tip[1]-v,tip[2]],[s0,tip[1]-v,tip[2]],c,D);
      g.put([s0,tip[1],tip[2]],[s0,tip[1]-v,tip[2]],[s1,tip[1]-v,tip[2]],[s1,tip[1],tip[2]],shadeOf(c,.6),[0,0,-1]);
      g.tri([s0,tip[1]-v,tip[2]],[s1,tip[1]-v,tip[2]],[(s0+s1)*.5,tip[1]-v-.06,tip[2]],c,D);
      g.tri([s0,tip[1]-v,tip[2]],[(s0+s1)*.5,tip[1]-v-.06,tip[2]],[s1,tip[1]-v,tip[2]],shadeOf(c,.6),[0,0,-1]);
    }
    // Front bar and the two folding arms.
    g.bar([L,tip[1]-.01,tip[2]-.01],[R,tip[1]-.01,tip[2]-.01],.035,.035,shadeOf(cloth,.5),D,true);
    for (const s of [L+.1,R-.1]) {
      const elbow=[s+(s<(L+R)*.5 ? .2 : -.2),h-drop*.85,reach*.45];
      g.bar([s,h-drop-.25,.02],elbow,.025,.025,[.5,.5,.5],D,true);
      g.bar(elbow,[s,tip[1]-.02,tip[2]-.03],.025,.025,[.5,.5,.5],D,true);
    }
  }

  return { emit, hero:true };
}
