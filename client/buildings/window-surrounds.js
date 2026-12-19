import { ARCH, STYLE } from '../../shared/enums.js';
import { scale } from '../engine/quality-budgets.js';
import { TOWN_SASH_FINISH, balconyType } from './appearance.js';
import { PERIOD_FRONT } from './period-fronts.js';
import { PORTO_WALL } from './porto.js';

// Built stone work (cantaria) around the physically cut L0 windows on the
// rich tiers: a stepped architrave, a weathered sill with a drip, lintel
// cornices, pediments and keystones on the formal fronts, and stone slabs
// with wrought-iron railings where the facade paints a balcony. Geometry is
// emitted in wall space (s along the wall, h above wall.ground, d outwards)
// through the relief emitter. The painted casing is narrower than these
// pieces, so it stays hidden behind them and unchanged everywhere else.

// Triangles per L0 tile before the shared quality scale (High 2x, Ultra 4x).
export const WINDOW_SURROUND_BUDGET = Object.freeze({ low: 0, medium: 0, high: 12000 });
// Walls farther than this from the tile's load eye keep the painted surrounds.
export const WINDOW_SURROUND_RADIUS = 70;

const fract = v => v-Math.floor(v);
const jitter = (seed, k) => fract(Math.sin(seed*127.1+k*311.7)*43758.5453);

const FORMAL = { frame:.165, proj:.05, bead:[.05,.026], ears:.55, sill:[.10,.085,.07], drip:true, corbels:.6,
  hood:.75, pediment:.3, keystone:.45, balcony:true };
const TOWN = { frame:.135, proj:.036, bead:null, ears:.15, sill:[.075,.07,.05], drip:true, corbels:.15,
  hood:.3, pediment:0, keystone:.15, balcony:true };
const PORTO = { frame:.15, proj:.05, bead:[.04,.02], ears:.2, sill:[.09,.08,.06], drip:true, corbels:.5,
  hood:.4, pediment:.1, keystone:.1, balcony:true };
const GRANITE = { frame:.2, proj:.032, bead:null, ears:0, sill:[.065,.11,.05], drip:false, corbels:.3,
  hood:0, lintel:.6, pediment:0, keystone:.1, balcony:true };
const WHITE = { frame:.15, proj:.014, bead:null, ears:0, sill:[.045,.05,.025], drip:false, corbels:0,
  hood:0, pediment:0, keystone:0, balcony:false };
const DECO = { frame:.1, proj:.03, bead:[.035,.018], ears:0, sill:[.065,.06,.04], drip:true, corbels:0,
  hood:0, stepped:.7, pediment:0, keystone:0, balcony:true };
const MODERN = { frame:.055, proj:.016, bead:null, ears:0, sill:[.055,.05,.035], drip:true, corbels:0,
  hood:0, pediment:0, keystone:0, balcony:false, slim:.5 };

function kitOf(f) {
  if (f.arch===ARCH.MODERN_APARTMENT || f.style===STYLE.LISBOA_MODERN || f.style===STYLE.PORTO_MODERN ||
      f.style===STYLE.SUBURBAN_GENERIC || f.suburban) return MODERN;
  if (f.arch===ARCH.ART_DECO_APARTMENT || f.style===STYLE.LISBOA_AVENIDAS || f.style===STYLE.AVEIRO_NOUVEAU) return DECO;
  if (f.style===STYLE.PORTO_HISTORIC) return PORTO;
  if (f.style===STYLE.ALENTEJO_WHITE || f.style===STYLE.ALGARVE) return WHITE;
  if (f.style===STYLE.MINHO_GRANITE || f.style===STYLE.TRAS_OS_MONTES || f.style===STYLE.BEIRA_GRANITE ||
      f.style===STYLE.BEIRA_SCHIST) return GRANITE;
  if (f.style===STYLE.LISBOA_BAIXA_CHIADO || f.arch===ARCH.POMBALINE_BLOCK || f.style===STYLE.BELEM ||
      f.style===STYLE.COIMBRA || f.style===STYLE.SINTRA_ROMANTIC || f.style===STYLE.EVORA_HISTORIC ||
      f.arch===ARCH.PALACE) return FORMAL;
  return TOWN;
}

const graniteStone = seed => [.30,.285,.255].map(c=>c*(.9+.2*seed));
const IRON = [11,11,12];

// Returns the emitter for one wall, or undefined where the wall keeps its
// painted surrounds. `quad(p0,p1,p2,p3,normal,color)` takes wall-space
// points and a wall-space unit normal [s,h,d].
export function windowSurrounds(f, wall, trim) {
  if (!trim || f.key!=='bld.facade' || f.utility || f.belaVista!==undefined) return;
  const kit=kitOf(f);
  const seed=f.seed ?? 0;
  const formal=Boolean(f.appearance?.[1] & PERIOD_FRONT);
  const pick=(k,chance)=>jitter(seed,k)<chance;
  // Building-wide choices so a front reads as one design; small dimensional
  // drift between buildings so neighbouring fronts are never identical.
  const scaleW=.9+.22*jitter(seed,1), scaleP=.85+.35*jitter(seed,2);
  const style={
    frame:kit.frame*scaleW, proj:kit.proj*scaleP, bead:kit.bead, sill:kit.sill,
    ears:pick(3,kit.ears), corbels:pick(4,kit.corbels), keystone:pick(5,kit.keystone),
    hood:pick(6,kit.hood*(formal ? 1.3 : 1)), pediment:pick(7,kit.pediment*(formal ? 1.5 : 1)),
    lintel:pick(8,kit.lintel ?? 0), stepped:pick(9,kit.stepped ?? 0),
    slim:kit.slim===undefined || pick(10,kit.slim), drip:kit.drip,
    pedimentAll:pick(11,.25), hoodAll:pick(12,.3),
  };
  // Match the painted surroundStone so near and far walls share one stone.
  const base=kit===GRANITE && f.appearance?.[1] & TOWN_SASH_FINISH ? graniteStone(seed) : trim;
  const tone=.97+.06*jitter(seed,13);
  const colour=(shade,k=0)=>base.map(c=>Math.round(255*Math.min(1,c*tone*shade*(1+(jitter(seed,k)-.5)*.06))));
  const bt=balconyType(f.profile?.balcony?.type ?? 'none');
  const porto=Boolean(f.porto);
  const portoBalcony=porto && (wall.wallBits & PORTO_WALL.balcony);
  // A window cut down to its floor is a French window and needs a rail.
  const french=o=>o.storey>=1 && o.z0-(f.ground+(o.storey-1)*f.floor)<.5;
  const balconyAt=o=>{
    if (!(o.storey>=1) || o.loggia || kit===MODERN) return false;
    if (french(o)) return true;
    if (!kit.balcony) return false;
    // Projected Porto balconies on the first floor are already built.
    if (porto) return o.storey===1 ? !portoBalcony && Boolean(f.balcony) && o.bay>=.38 :
      f.balcony && bt>0 && bt<4 && o.bay>=.61;
    return Boolean(f.balcony) && bt>0 && bt<4 && (o.bay ?? 0)>=.30;
  };
  const length=wall.length, ceiling=Math.min(wall.ha,wall.hb)-.06;

  function emit(o, openings, quad) {
    if (o.kind!=='window' || o.loggia) return;
    const {x0:l,x1:r,z0:b,z1:t}=o;
    // Free space around the opening: half the pier to each neighbour on
    // the same storey, the storey above and the storey below.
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
    left-=.02; right-=.02;
    const side=Math.min(left,right);
    const w=Math.min(style.frame,side), p=style.proj;
    if (w<.04 || up<.06) return;
    const front=colour(1), sideC=colour(.84), under=colour(.6), top=colour(1.02);
    const box=(s0,s1,h0,h1,d0,d1,faces,c=front,cs=sideC)=>{
      if (s1-s0<1e-3 || h1-h0<1e-3 || d1-d0<1e-3) return;
      if (faces.includes('f')) quad([s0,h0,d1],[s1,h0,d1],[s1,h1,d1],[s0,h1,d1],[0,0,1],c);
      if (faces.includes('t')) quad([s0,h1,d0],[s0,h1,d1],[s1,h1,d1],[s1,h1,d0],[0,1,0],top);
      if (faces.includes('b')) quad([s0,h0,d0],[s1,h0,d0],[s1,h0,d1],[s0,h0,d1],[0,-1,0],under);
      if (faces.includes('r')) quad([s1,h0,d0],[s1,h1,d0],[s1,h1,d1],[s1,h0,d1],[1,0,0],cs);
      if (faces.includes('l')) quad([s0,h0,d0],[s0,h0,d1],[s0,h1,d1],[s0,h1,d0],[-1,0,0],cs);
      if (faces.includes('k')) quad([s0,h0,d0],[s0,h1,d0],[s1,h1,d0],[s1,h0,d0],[0,0,-1],under);
    };
    const balcony=balconyAt(o);
    // Sill, or the balcony slab that replaces it.
    const [sillP,sillT,sillOver]=style.sill;
    let sillBottom=b;
    if (balcony) {
      const reach=Math.min(.32,side+.05), L=Math.max(.02,l-reach), R=Math.min(length-.02,r+reach);
      const full=french(o);
      const depth=full ? .34+.2*jitter(seed,20) : .2+.07*jitter(seed,20), thick=kit===WHITE ? .08 : .11;
      const railTop=b+(full ? .92+.08*jitter(seed,21) : .5+.08*jitter(seed,21));
      box(L,R,b-thick,b,0,depth,'ftblr');
      // Moulded edge: a set-back cyma under the slab nose.
      box(L+.03,R-.03,b-thick-.055,b-thick,0,depth-.045,'fblr',colour(.9),colour(.75));
      sillBottom=b-thick-.055;
      const consoleH=Math.min(.34,down-thick-.06);
      if (consoleH>.12) {
        const n=R-L>2.2 ? 3 : 2;
        for (let i=0;i<n;i++) {
          const c=L+.12+(R-L-.24)*i/(n-1), cw=.06;
          const h0=sillBottom-consoleH, h1=sillBottom, d1=depth-.1;
          // Tapered console: the front slopes back to the wall at its foot.
          quad([c-cw,h0,.05],[c+cw,h0,.05],[c+cw,h1,d1],[c-cw,h1,d1],
            norm([0,d1-.05,-(h1-h0)].map(v=>-v)),colour(.92));
          quad([c+cw,h0,0],[c+cw,h1,0],[c+cw,h1,d1],[c+cw,h0,.05],[1,0,0],sideC);
          quad([c-cw,h0,0],[c-cw,h0,.05],[c-cw,h1,d1],[c-cw,h1,0],[-1,0,0],sideC);
          quad([c-cw,h0,0],[c+cw,h0,0],[c+cw,h0,.05],[c-cw,h0,.05],[0,-1,0],under);
        }
        sillBottom-=consoleH;
      }
      railing(quad,L+.035,R-.035,b,railTop,depth-.035);
    } else {
      const L=Math.max(.02,l-w-Math.min(sillOver,Math.max(0,side-w))), R=Math.min(length-.02,r+w+Math.min(sillOver,Math.max(0,side-w)));
      const T=Math.min(sillT,down*.8);
      if (T>.025) {
        // Weathered top: falls towards the nose so rain clears the wall.
        const fall=Math.min(.018,T*.25);
        quad([L,b,0],[L,b-fall,sillP],[R,b-fall,sillP],[R,b,0],norm([0,sillP,fall]),top);
        box(L,R,b-T,b-fall,0,sillP,'fb');
        quad([R,b-T,0],[R,b,0],[R,b-fall,sillP],[R,b-T,sillP],[1,0,0],sideC);
        quad([L,b-T,0],[L,b-T,sillP],[L,b-fall,sillP],[L,b,0],[-1,0,0],sideC);
        sillBottom=b-T;
        if (style.drip) {
          box(L,R,b-T-.014,b-T,sillP-.03,sillP,'fblrk',colour(.95));
          sillBottom-=.014;
        }
        const room=down-(b-sillBottom);
        if (style.corbels && room>.14) {
          const h=Math.min(.16,room-.02);
          for (const c of [L+.07,R-.07]) box(c-.05,c+.05,sillBottom-h,sillBottom,0,sillP-.03,'fblr',colour(.93));
        }
      }
    }
    // Architrave: jambs and head band, with a raised bead at the arris.
    const lintel=style.lintel && !balcony;
    // The head covers the painted lintel bar, which sits above the casing.
    const headH=Math.min((lintel ? w*1.5 : w)+(kit===MODERN ? 0 : .05),up-.02);
    const lug=kit===MODERN || kit===WHITE ? 0 : Math.max(0,Math.min(.07,side-w-.02));
    if (headH<.03) return;
    const H=t+headH, jambBase=b;
    box(l-w,l,jambBase,t,0,p,'fl');
    box(r,r+w,jambBase,t,0,p,'fr');
    quad([l,jambBase,0],[l,t,0],[l,t,p],[l,jambBase,p],[1,0,0],sideC);
    quad([r,jambBase,0],[r,jambBase,p],[r,t,p],[r,t,0],[-1,0,0],sideC);
    box(l-w-lug,r+w+lug,t,H,0,p,'ftblr',colour(1,14));
    if (style.bead && w>.08) {
      const [bw,bp]=style.bead;
      box(l-bw,l,jambBase,t,p,p+bp,'flr');
      box(r,r+bw,jambBase,t,p,p+bp,'flr');
      box(l-bw,r+bw,t,t+bw,p,p+bp,'ftblr');
    }
    if (style.stepped && w>.06 && up>headH+.1) {
      box(l-w*.6,r+w*.6,H,H+.07,0,p*.6,'ftlr');
      box(l-w*.3,r+w*.3,H+.07,H+.12,0,p*.35,'ftlr');
      return {balcony,crown:H+.12};
    }
    // Orelhas: the lugs of the head drop down beside the jambs.
    if (style.ears && o.storey>=1 && lug>.04) {
      const drop=Math.min(.12,(t-b)*.15);
      box(l-w-lug,l-w,t-drop,t,0,p,'fbl');
      box(r+w,r+w+lug,t-drop,t,0,p,'fbr');
    }
    let crown=H;
    const main=o.storey===1 || style.hoodAll && o.storey>=1;
    const room=up-headH;
    if (style.hood && main && room>.2) {
      // Lintel cornice: frieze, cyma and a projecting slab.
      const reach=Math.min(.09,Math.max(0,side-w-.01));
      const L=l-w-reach, R=r+w+reach;
      const frieze=Math.min(.15,room*.35);
      box(l-w,r+w,H,H+frieze,0,p*.8,'flr',colour(.97,15));
      box(L+.02,R-.02,H+frieze,H+frieze+.04,0,p+.05,'fblr',colour(.95));
      box(L,R,H+frieze+.04,H+frieze+.1,0,p+.1,'ftblr');
      crown=H+frieze+.1;
      const rise=Math.min(.24,(R-L)*.2,room-frieze-.14);
      if (style.pediment && (style.pedimentAll || o.storey===1) && rise>.08) {
        const m=(L+R)*.5, d=p+.06;
        quad([L,crown,d],[R,crown,d],[m,crown+rise,d],[m,crown+rise,d],[0,0,1],front);
        const slope=(R-L)*.5;
        quad([L,crown,0],[L,crown,d],[m,crown+rise,d],[m,crown+rise,0],norm([-rise,slope,0]),top);
        quad([m,crown+rise,0],[m,crown+rise,d],[R,crown,d],[R,crown,0],norm([rise,slope,0]),top);
        crown+=rise;
      }
    } else if (style.keystone && o.storey>=1) {
      const m=(l+r)*.5, kw=Math.min(.09,(r-l)*.12), kt=Math.min(.06,room-.02);
      if (kt>0) {
        const k0=t-.05, k1=H+kt, d=p+.025;
        quad([m-kw*.75,k0,d],[m+kw*.75,k0,d],[m+kw,k1,d],[m-kw,k1,d],[0,0,1],colour(1.04,16));
        quad([m+kw*.75,k0,0],[m+kw,k1,0],[m+kw,k1,d],[m+kw*.75,k0,d],norm([1,.05,0]),sideC);
        quad([m-kw*.75,k0,0],[m-kw*.75,k0,d],[m-kw,k1,d],[m-kw,k1,0],norm([-1,.05,0]),sideC);
        quad([m-kw*.75,k0,0],[m+kw*.75,k0,0],[m+kw*.75,k0,d],[m-kw*.75,k0,d],[0,-1,0],under);
        quad([m-kw,k1,0],[m-kw,k1,d],[m+kw,k1,d],[m+kw,k1,0],[0,1,0],top);
      }
    }
    return {balcony,crown};
  }

  return {
    emit,
    cost(o, openings) {
      let quads=0;
      emit(o,openings,()=>quads++);
      return quads*2;
    },
  };
}

function norm(v) {
  const n=Math.hypot(...v) || 1;
  return v.map(c=>c/n);
}

// Wrought-iron railing: square bars with thickness on the front and both
// returns, a moulded handrail and a lower rail, all real geometry.
function railing(quad, L, R, floor, top, depth) {
  const bar=.016, rail=.032, step=.125;
  const vert=(s,d,h0,h1,run)=>{
    // Four faces so the bar reads and shades from any street angle.
    const a=bar*.5;
    quad([s-a,h0,d+a],[s+a,h0,d+a],[s+a,h1,d+a],[s-a,h1,d+a],[0,0,1],IRON);
    quad([s+a,h0,d-a],[s+a,h1,d-a],[s+a,h1,d+a],[s+a,h0,d+a],[1,0,0],IRON);
    quad([s-a,h0,d-a],[s-a,h0,d+a],[s-a,h1,d+a],[s-a,h1,d-a],[-1,0,0],IRON);
    if (run) quad([s-a,h0,d-a],[s-a,h1,d-a],[s+a,h1,d-a],[s+a,h0,d-a],[0,0,-1],IRON);
  };
  const horizontal=(h0,h1,t)=>{
    // Front run and the two returns back to the wall.
    quad([L-t,h0,depth+t],[R+t,h0,depth+t],[R+t,h1,depth+t],[L-t,h1,depth+t],[0,0,1],IRON);
    quad([L-t,h1,depth-t],[L-t,h1,depth+t],[R+t,h1,depth+t],[R+t,h1,depth-t],[0,1,0],IRON);
    quad([L-t,h0,depth-t],[R+t,h0,depth-t],[R+t,h0,depth+t],[L-t,h0,depth+t],[0,-1,0],IRON);
    for (const [s,sign] of [[L,-1],[R,1]]) {
      quad(...(sign>0
        ? [[s+t,h0,0],[s+t,h1,0],[s+t,h1,depth+t],[s+t,h0,depth+t]]
        : [[s-t,h0,0],[s-t,h0,depth+t],[s-t,h1,depth+t],[s-t,h1,0]]),[sign,0,0],IRON);
      quad([s-t,h1,0],[s-t,h1,depth],[s+t,h1,depth],[s+t,h1,0],[0,1,0],IRON);
      quad(...(sign>0
        ? [[s-t,h0,0],[s-t,h0,depth-t],[s-t,h1,depth-t],[s-t,h1,0]]
        : [[s+t,h0,0],[s+t,h1,0],[s+t,h1,depth-t],[s+t,h0,depth-t]]),[-sign,0,0],IRON);
    }
  };
  horizontal(top-rail,top,rail*.6);
  horizontal(floor+.06,floor+.085,bar*.6);
  const frieze=top-rail-.11;
  horizontal(frieze-.018,frieze,bar*.5);
  const n=Math.max(2,Math.round((R-L)/step));
  for (let i=0;i<=n;i++) vert(L+(R-L)*i/n,depth,floor,top-rail,i===0 || i===n);
  // Short collars in the frieze give the bars a forged rhythm.
  for (let i=0;i<n;i++) {
    const s=L+(R-L)*(i+.5)/n, a=bar*.45;
    quad([s-a,frieze+.02,depth+a],[s+a,frieze+.02,depth+a],[s+a,top-rail-.02,depth+a],[s-a,top-rail-.02,depth+a],[0,0,1],IRON);
  }
  const m=Math.min(3,Math.max(1,Math.round(depth/step)));
  for (const s of [L,R]) for (let i=1;i<m;i++) vert(s,depth*i/m,floor,top-rail,false);
}

export function windowSurroundBudget(quality) {
  return quality==='high' || quality==='ultra' ? scale(WINDOW_SURROUND_BUDGET,quality) : 0;
}

// Choose whole storeys of whole walls within the tile budget, street fronts
// and low storeys first, so a front is either built or painted per storey.
// Only tiles loaded near the eye build, and only within the radius.
export function selectWindowSurrounds(faces, quality, eye) {
  let budget=windowSurroundBudget(quality);
  const accepted=new Set();
  if (!budget || !eye) return accepted;
  const units=[];
  for (const face of faces) {
    if (!face.surround) continue;
    const byStorey=new Map();
    for (const o of face.openings) {
      if (o.kind!=='window' || o.loggia) continue;
      const list=byStorey.get(o.storey) ?? [];
      list.push(o);
      byStorey.set(o.storey,list);
    }
    const {a,b}=face.wall;
    const x=(a[0]+b[0])*.5, y=(a[1]+b[1])*.5;
    const distance=Math.hypot(x-eye[0],y-eye[1]);
    if (distance>WINDOW_SURROUND_RADIUS) continue;
    for (const [storey,row] of byStorey) {
      const cost=row.reduce((sum,o)=>sum+face.surround.cost(o,face.openings),0);
      if (!cost) continue;
      units.push({row,cost,score:(face.rank ?? 0)-5*storey-.35*distance});
    }
  }
  units.sort((a,b)=>b.score-a.score || a.cost-b.cost);
  for (const unit of units) {
    if (unit.cost>budget) continue;
    budget-=unit.cost;
    for (const o of unit.row) accepted.add(o);
  }
  return accepted;
}
