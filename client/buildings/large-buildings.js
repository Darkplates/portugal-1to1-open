import { ARCH, AREA, BF, LC, PT, ROOF, STYLE } from '../../shared/enums.js';
import { cleanRing, containsPoint } from './polygon.js';
import { pitchedRoof } from './roofs.js';
import { minhoEdges } from './minho.js';
import { exteriorRunClear, wallPoint } from './vernacular-details.js';

// 5..11 occupy unused oriented roof words below the helipad range.
// Facades use family 3 with a local use code instead of a ceramic index.
export const DECK=5, SCHOOL=6, HEALTH=7, HALL=8, RETAIL=9, WORKS=10, FUEL=11;
const types=new Map([[ARCH.SCHOOL,SCHOOL],[ARCH.HOSPITAL,HEALTH],[ARCH.SPORTS_HALL,HALL],
  [ARCH.RETAIL_BOX,RETAIL],[ARCH.INDUSTRIAL_SHED,WORKS]]);
const protectedFlags=BF.LANDMARK|BF.OUTLINE_HAS_PARTS|BF.PART|BF.UNDERGROUND|BF.HISTORIC;

export function largeUse(b) {
  if (b.landmark || b.flags&protectedFlags || b.structureKind || b.userData?.synthetic) return 0;
  const t=b.tags??{}, use=t.building;
  if (b.archetype===ARCH.ROOF_ONLY || use==='roof') return t.amenity==='fuel' ? FUEL : 0;
  if (b.minHeight>.02) return 0;
  if ([t.amenity,use].some(s=>/^(school|college|kindergarten|university)$/.test(s))) return SCHOOL;
  if ([t.healthcare,t.amenity,use].some(s=>/^(hospital|clinic|doctors|health_centre)$/.test(s))) return HEALTH;
  if (/^(sports_hall|sports_centre|stadium_hall)$/.test(t.leisure??use)) return HALL;
  if (/^(supermarket|hypermarket|department_store|mall|wholesale|retail)$/.test(t.shop??use)) return RETAIL;
  if (/^(industrial|warehouse|factory)$/.test(use)) return WORKS;
  if (types.has(b.archetype)) return types.get(b.archetype);
  if (b.archetype===ARCH.GENERIC && (!use || use==='yes') && t.landuse==='industrial') return WORKS;
  return 0;
}

const count=m=>m.faces.reduce((n,f)=>n+f.length-2,0)+m.walls.length*2;
function room(ring,holes,bounds,x,y,r) {
  if (!containsPoint(ring,x,y) || holes.some(h=>containsPoint(h,x,y))) return false;
  return bounds.every(({a,ux,uy,len})=>{
    const dx=x-a[0],dy=y-a[1],u=Math.max(0,Math.min(len,dx*ux+dy*uy));
    return (dx-u*ux)**2+(dy-u*uy)**2>=r*r;
  });
}

// Work in the roof plane, not the footprint bounding box. Keep each whole
// fitting inside the deck even on L plans and around internal courts.
export function serviceSites(g,edges) {
  const bounds=edges.concat(g.holes.flatMap(minhoEdges));
  const sites=[];
  const core=g.modern?.site;
  for(const edge of edges.slice(0,8)) {
    if(edge.len<9) break;
    for(const fraction of [.28,.72,.5,.13,.87]) {
      const [x,y]=wallPoint(edge,edge.len*fraction,-6.2);
      if (core && Math.hypot(core.x-x,core.y-y)<10 ||
          sites.some(s=>Math.hypot(s.x-x,s.y-y)<9) ||
          !room(g.ring,g.holes,bounds,x,y,4.9)) continue;
      sites.push({x,y,ux:edge.ux,uy:edge.uy});
      if(sites.length===5) return sites;
    }
  }
  return sites;
}

function equipment(p,mesh,box,remaining) {
  const {g,deck,edges}=p;
  const rise=g.top-deck;
  if (!(rise>.36) || remaining<10) return;
  const start=mesh.indexCount;
  const limit=Math.min(remaining,g.area>1500 ? 98 : 50);
  const fits=n=>(mesh.indexCount-start)/3+n<=limit;
  let index=g.modern?.site ? 1 : 0;
  for(const {x,y,ux,uy} of serviceSites(g,edges)) {
    if (!fits(10)) break;
    if (p.kind===DECK) (g.equipmentSites ??= []).push([x,y]);
    const put=(u,v,z,w,d,h,color,caps=1)=>box(mesh,x+ux*u-uy*v,y+uy*u+ux*v,
      deck+z,ux,uy,w,d,h,color,caps);
    const h=rise*.91;
    if(index===0 && fits(20)) {
      put(0,0,0,5.9,3.55,h-.14,0xb6aea1,0);
      put(0,0,h-.14,6.27,3.88,.14,0xf5eddb,3);
    } else if(index===2 && fits(20)) {
      // Paired insulated tanks and their shared masonry plinth.
      put(0,0,0,4.7,2.4,.16,0x596068);
      put(-1.1,0,.16,1.79,1.85,h-.16,0x536874);
      if(fits(10)) put(1.1,0,.16,1.79,1.85,h-.16,0x607a85);
    } else if(index===3) {
      put(0,0,0,6.2,2.3,.19,0x344953);
      if(fits(10)) put(0,0,.19,5.86,1.98,.12,0x85a9bc);
    } else {
      put(0,0,0,4.5,2.54,h*.72,0xcacfcf);
      if(fits(20)) for(const u of [-1.04,1.04])
        put(u,0,h*.72,1.65,1.65,.09,0x384349);
    }
    index++;
  }
}

// A short run along an actual mapped pitch or car park. Never infer the
// parcel edge from the school or supermarket footprint.
function edgeRail(tile,env,p,mesh,box,used,remaining) {
  const school=p.kind===SCHOOL;
  if (remaining<50 || !school && p.kind!==RETAIL) return;
  for(const a of tile.areas??[]) {
    if (a.cls!==(school ? AREA.PITCH : AREA.PARKING) || used.has(a)) continue;
    const r=cleanRing(a.rings?.[0]);
    if (!r) continue;
    for(const edge of minhoEdges(r)) {
      if(edge.len<14) continue;
      const {ux,uy}=edge;
      const [x,y]=wallPoint(edge,edge.len*.5,-.22);
      if (Math.hypot(x-p.edge.a[0],y-p.edge.a[1])>95 ||
          x<9 || y<9 || x>tile.size-9 || y>tile.size-9) continue;
      if (![.5*edge.len-6,.5*edge.len,.5*edge.len+6].every(u=>{
        const [px,py]=wallPoint(edge,u,-.22);
        return containsPoint(r,px,py) && !containsPoint(p.g.ring,px,py);
      })) continue;
      const grades=[];
      for(let u=-6;u<=6;u+=2) grades.push(env.sampleSynthetic(x+ux*u,y+uy*u));
      if(!(Math.max(...grades)-Math.min(...grades)<.29)) continue;
      const z=Math.min(...grades)-.15,h=school?2.54:.81;
      for(const u of [-6,0,6]) box(mesh,x+ux*u,y+uy*u,z,ux,uy,.11,.14,h,0x344e48);
      for(const v of [.47,h-.09]) box(mesh,x,y,z+v,ux,uy,12.08,.095,.086,school?0x476158:0xc2c5bd);
      used.add(a);
      return;
    }
  }
}

export function largeBatch(env,opts,mapped) {
  const {tile}=env;
  if(!env.flight || opts.largeBuildings===false || env.detail!==1 || tile.level!==0 ||
      !['high','medium'].includes(opts.quality)) return;
  const plans=[],used=new Set();
  // Historic Minho eaves already consume most of their 8% allowance.
  const scale=(opts.quality==='medium' ? .5 : 1)*
    (env.centres.some(c=>c.style===STYLE.MINHO_GRANITE) ? .06 : 1);
  let cuts=0,limit;
  return {
    fold(b,ring,holes,shape,pitch,top,rise) {
      if (!pitch || !rise || holes.length || ring.length!==4 || shape!==ROOF.GABLED ||
          !b.caop && !b.tags || b.tags?.['roof:shape'] || !(b.flags&BF.HEIGHT_ESTIMATED)) return;
      const kind=largeUse(b);
      if(kind!==HALL && kind!==WORKS) return;
      limit??=Math.min(420,mapped.reduce((n,b)=>n+(b.ring?.length??0),0)*.10)*scale;
      if(cuts+20>limit) return;
      const fit=pitchedRoof(ring,kind===HALL?ROOF.ROUND:ROOF.SAWTOOTH,b.roofDirection,top-rise,rise,false);
      if(!fit) return;
      const delta=count(fit)-count(pitch);
      if(delta+cuts>limit) return;
      cuts+=delta;
      return fit;
    },
    prepare(b,g) {
      const f=g.finish;
      if ((!b.caop && !b.tags) || g.area<60 || b.flags&protectedFlags || b.landmark ||
          g.roofShape===ROOF.NONE || f.porto || f.farm || f.schist || g.penthouse ||
          g.centre && !types.has(b.archetype) && ![ARCH.GENERIC,ARCH.MODERN_APARTMENT,ARCH.CONTEMPORARY].includes(b.archetype) || g.ring.length>240) return;
      let kind=largeUse(b);
      const edges=minhoEdges(g.ring).sort((a,b)=>b.len-a.len),edge=edges[0];
      if (!edge || edge.len<5) return;
      if (g.roofOnly && !kind) {
        if(!(tile.points??[]).some(q=>q.kind===PT.FUEL &&
          (containsPoint(g.ring,q.x,q.y) || Math.hypot(q.x-edge.a[0],q.y-edge.a[1])<10))) return;
        kind=FUEL;
      }
      if(kind!==FUEL && (g.min>.02 || g.area<165 || g.eave-g.ground<2.4)) return;
      if(!kind && b.archetype===ARCH.GENERIC && g.area>=390 && b.levels<=2 &&
          (!b.tags?.building || b.tags.building==='yes')) {
        const grid=tile.landcover, [x,y]=wallPoint(edge,edge.len*.5,-3);
        if (grid && grid.cls[Math.floor(y*grid.n/tile.size)*grid.n+Math.floor(x*grid.n/tile.size)]===LC.INDUSTRIAL)
          kind=WORKS;
      }
      if(!kind && g.roofShape===ROOF.FLAT && !g.pitch && g.area>=350 &&
          [ARCH.GENERIC,ARCH.MODERN_APARTMENT,ARCH.CONTEMPORARY,ARCH.CIVIC,ARCH.HOTEL].includes(b.archetype))
        kind=DECK;
      if (!kind) return;
      if (!f.fabric && f.key==='bld.facade' && f.appearance[2]<1024 && (kind!==DECK || b.archetype===ARCH.GENERIC && !f.house))
        f.appearance[2]=3072+kind;
      // Only expand the existing cantilever over a mapped school court.
      if (f.utility && (kind===SCHOOL || kind===RETAIL) && edge.len>17) {
        const half=Math.min(edge.len*.4,kind===SCHOOL ? 12 : 9);
        const mid=edge.len*.5;
        const area=kind===SCHOOL ? AREA.SCHOOLYARD : AREA.PARKING;
        const [x,y]=wallPoint(edge,mid,3.35);
        if (tile.areas?.some(a=>a.cls===area && a.rings?.[0] &&
            containsPoint(cleanRing(a.rings[0])??[],x,y)) &&
            exteriorRunClear(edge,mid-half,mid+half,3.35,b,g.ground,tile,env.neighbours,env.context.street()))
          f.utility.shelter=half;
      }
      const p={kind,b,g,edges,edge};
      plans.push(p);
      return p;
    },
    inset(p) {
      if (p.g.roofShape!==ROOF.FLAT) return false;
      // Inner walls and coping add four triangles per contour segment.
      const cost=4*(p.edges.length+p.g.holes.reduce((n,h)=>n+h.length,0));
      limit??=Math.min(420,mapped.reduce((n,b)=>n+(b.ring?.length??0),0)*.10)*scale;
      if(cuts+cost>limit || p.kind!==RETAIL && p.kind!==WORKS) return false;
      cuts+=cost;
      return true;
    },
    collect(p,mesh,start,deck) {
      const {g,kind,edge}=p;
      p.mesh=mesh;
      p.deck=deck;
      const angle=(Math.round(Math.atan2(edge.uy,edge.ux)*180/Math.PI)+180)%180;
      for(let i=start;i<mesh.count;i++){
        if(mesh.normals[3*i+1]<=0 || !g.pitch && mesh.positions[3*i+1]!==Math.fround(deck)) continue;
        if(mesh.roofFinish[i]>=40000) {p.helipad=true;continue;}
        mesh.roofFinish[i]=34000+kind*180+angle;
        if(g.pitch) {
          mesh.uvs[i*2]=mesh.positions[i*3];
          mesh.uvs[i*2+1]=mesh.positions[i*3+2];
        }
      }
    },
    emit(base,box) {
      let budget=Math.floor(Math.min(1050,base*.07)*scale)-cuts;
      plans.sort((a,b)=>b.g.area-a.g.area || a.b.id-b.b.id);
      for(const p of plans) {
        if(budget<10) break;
        const {g,b,mesh}=p;
        if(!mesh || p.helipad || g.pitch || p.kind===FUEL) continue;
        const start=mesh.indexCount;
        // A failed pitch fitter is not a mapped flat terrace.
        if(g.roofShape===ROOF.FLAT) equipment(p,mesh,box,budget);
        edgeRail(tile,env,p,mesh,box,used,budget-(mesh.indexCount-start)/3);
        if(start!==mesh.indexCount) opts.onGeometry?.(b,mesh.key,start,mesh.indexCount);
        budget-=(mesh.indexCount-start)/3;
      }
    }
  };
}
