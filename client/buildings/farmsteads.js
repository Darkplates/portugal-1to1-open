import { ARCH, BF, LC, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { urbanCentres } from './urban-centres.js';
import { exteriorRunClear, wallPoint } from './vernacular-details.js';
import { isConvex } from './polygon.js';

// Remaining local motif families. 12..14 encode stepped apartment roofs.
export const MONTE=7, GRANITE=8, XISTO=9, BARROCAL=10, QUINTA=11;
const douro=new Set(['1701','1704','1707','1708','1710','1711','1714','1801',
  '1805','1813','1815','1819','1820','0401','0403','0404','0409','0410','0914','0904','0909']);
const domestic=new Set([ARCH.GENERIC,ARCH.RURAL_HOUSE,ARCH.DETACHED_HOUSE,
  ARCH.TERRACED_HOUSE,ARCH.HISTORIC_TOWNHOUSE]);
const northern=new Set([STYLE.MINHO_GRANITE,STYLE.TRAS_OS_MONTES,STYLE.BEIRA_GRANITE,STYLE.BEIRA_SCHIST]);

// Sparse 80 m grid. Count local neighbours rather than using the density of
// the whole tile, which can include a settlement several fields away.
export function farmContext(tile,neighbours=[]) {
  const {originX:e,originY:n,size,landcover:grid}=tile;
  const towns=urbanCentres.filter(([zone,x,y])=>zone===tile.zone &&
    x>=e-3400 && x<=e+size+3400 && y>=n-3400 && y<=n+size+3400);
  let bins;
  function cluster(x,y) {
    if (!bins) {
      bins=new Map();
      for (const t of [tile,...(neighbours??[])]) {
        if (!t || t!==tile && t.originX===e && t.originY===n) continue;
        for (const b of t.buildings??[]) {
          if (!b.ring?.length || b.flags&(BF.PART|BF.UNDERGROUND)) continue;
          const a=b.ring[0]+(t.originX-e), c=b.ring[1]+(t.originY-n);
          const k=Math.floor(a/80)+1024*Math.floor(c/80);
          if (!bins.has(k)) bins.set(k,[]);
          bins.get(k).push([a,c]);
        }
      }
    }
    const key=Math.floor(x/80)+1024*Math.floor(y/80);
    let count=0;
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
      const bucket=bins.get(key+i+1024*j);
      if (bucket) for(const [a,c] of bucket) if ((x-a)**2+(y-c)**2<=6400 && ++count>16) return count;
    }
    return count;
  }
  return (b,g,x,y)=>{
    const code=b.caop?.municipalityCode, f=g.finish, tags=b.tags??{};
    if (!code || !domestic.has(b.archetype) || b.structureKind || b.landmark ||
        b.flags&(BF.LANDMARK|BF.PART|BF.OUTLINE_HAS_PARTS|BF.UNDERGROUND|BF.HAS_SHOPS) ||
        b.minHeight>.02 || b.userData?.synthetic || g.centre || g.holes.length ||
        g.area<26 || g.area>740 || g.roofShape===ROOF.NONE || g.eave-g.ground<2.35 ||
        !(b.levels>=1 && b.levels<=3) || f.porto || f.fabric || f.appearance[2]>=1024 ||
        b.facadeColor>=0 && b.facadeColor!==0xf0ebdc || tags['building:colour'] || tags['building:color'] ||
        tags.shop || tags.amenity || tags.building && !/^(yes|house|residential|farm|farmhouse|detached|terrace)$/.test(tags.building) ||
        parseInt(tags.start_date,10)>=1990) return;
    const south=f.style===STYLE.ALENTEJO_WHITE && /^(02|07|12|15)/.test(code);
    const algarve=code.startsWith('08') && f.style===STYLE.ALGARVE;
    if (!south && !algarve && !northern.has(f.style) && !douro.has(code)) return;
    if (towns.some(([,a,c,r])=>(x+e-a)**2+(y+n-c)**2 < [950,1850,3300][r]**2)) return;
    const i=Math.floor(x*grid?.n/size), j=Math.floor(y*grid?.n/size);
    const cover=(a,c)=>a>=0 && c>=0 && a<grid.n && c<grid.n ? grid.cls[c*grid.n+a] : LC.DEFAULT;
    if ([LC.INDUSTRIAL,LC.AIRPORT,LC.SEA,LC.WATER].includes(cover(i,j))) return;
    const mat=tags['building:material']?.toLowerCase();
    const lime=(!b.material || b.material===MAT.PLASTER) && (!mat || /^(plaster|render|whitewash)$/.test(mat));
    const named=/^(monte|herdade|quinta)\b/i.test(b.name??tags.name??'');
    const rural=b.archetype===ARCH.RURAL_HOUSE || named || /^farm/.test(tags.building);
    if (lime && douro.has(code) && g.area>=100 && (rural || g.area>=155)) {
      let vines=0;
      for(let a=-3;a<=3;a++) for(let c=-3;c<=3;c++) if (cover(i+a,j+c)===LC.VINEYARD) vines++;
      if ((vines>=3 || named && b.facadeColor===0xf0ebdc) && cluster(x,y)<=16) return QUINTA;
    }
    if (south && lime && b.levels===1 && g.area>=58 && g.eave-g.ground<=5) {
      const count=cluster(x,y);
      const long=g.ring.some(([a,c],k)=>{
        const [u,v]=g.ring[(k+1)%g.ring.length];
        return (a-u)**2+(c-v)**2>=1.48*g.area;
      });
      if (count<=12 && (named || count>=2 && long && (rural || count<=7))) return MONTE;
    }
    if (algarve && lime && b.levels<=2 && g.area<=310 && g.ground>=42 && g.ground<=520 &&
        (rural || b.levels===1) && cluster(x,y)<=13) return BARROCAL;
    if (!northern.has(f.style) || g.area>360 || b.facadeColor>=0 ||
        b.material && ![MAT.STONE,MAT.GRANITE,MAT.SCHIST].includes(b.material) ||
        mat && !/^(granite|stone|schist|slate)$/.test(mat)) return;
    if (f.schist || b.material===MAT.SCHIST || /^(schist|slate)$/.test(mat)) return XISTO;
    if (!rural && !mat && !b.material || cluster(x,y)>16) return;
    return f.style===STYLE.BEIRA_SCHIST && mat!=='granite' && b.material!==MAT.GRANITE ? XISTO : GRANITE;
  };
}

export function farmFinish(kind,b,g) {
  const f=g.finish;
  f.farm=kind;
  f.appearance[2]|=kind*1024;
  const stone=kind===GRANITE || kind===XISTO;
  f.material=stone ? (kind===XISTO ? MAT.SCHIST : MAT.GRANITE) : MAT.PLASTER;
  if (!g.pitch || f.schist || b.roofColor>=0 || f.roof?.covering==='thatch' ||
      b.tags?.['roof:color'] || b.tags?.['roof:colour']) return;
  const tag=b.tags?.['roof:material'];
  if (tag && !/^(slate|stone|schist|roof_tiles|tiles?|clay|terracotta)$/i.test(tag)) return;
  f.slate=tag ? /^(slate|stone|schist)$/i.test(tag) : stone && (f.slate ||
    (f.rawSeed>>>7)%100 < (kind===XISTO ? 64 : f.style===STYLE.TRAS_OS_MONTES ? 37 : 12));
  f.clay=f.slate ? undefined : [0xa5482d,0xbd6340,0xcc774b,0xb35434][(f.rawSeed>>>11)&3];
}

// A short gated court tied to the bearing wall. Avoid concave returns,
// check the run at intermediate depths and bury both ends below terrain.
export function farmCourt(plan,env,mesh,box) {
  const {b,g,edges}=plan;
  if (!isConvex(g.ring)) return;
  for (const edge of edges) {
    if (edge.len<9) break;
    // Leave the short walls available for a lean-to.
    if (Math.abs(edge.ux*edges[0].ux+edge.uy*edges[0].uy)<.85) continue;
    const span=Math.min(edge.len-1,12), u=(edge.len-span)/2, d=4.4;
    if (![1,2.2,3.3,d].every(depth=>exteriorRunClear(edge,u,u+span,depth,b,g.ground,
        env.tile,env.neighbours,env.context.street()))) continue;
    const grades=[g.ground];
    for (const v of [0,d/2,d]) for (const a of [u,u+span/2,u+span]) {
      const [x,y]=wallPoint(edge,a,v);
      grades.push(env.sampleSynthetic?.(x,y)??g.ground);
    }
    if (!(Math.max(...grades)-Math.min(...grades)<.54)) continue;
    const base=Math.min(...grades)-.24, h=g.ground+1.24-base;
    const wall=(a,v,width,depth)=>{
      const [x,y]=wallPoint(edge,a,v);
      box(mesh,x,y,base,edge.ux,edge.uy,width,depth,h,0xf5ebd6);
    };
    const wing=(span-3.08)/2;
    for(const sign of [-1,1]) {
      wall(u+span/2+sign*(span-.24)/2,d/2-.02,.24,d+.04);
      wall(u+span/2+sign*(span-.48-wing)/2,d-.12,wing,.24);
    }
    return;
  }
}
