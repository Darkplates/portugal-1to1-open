import { ARCH, BF, LC, MAT, PT, ROOF, STYLE } from '../../shared/enums.js';
import { unproject } from '../../shared/geo.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { ROOF_SURFACE } from './appearance.js';
import { frontageIndex } from './modern-frontage.js';
import { minhoEdges } from './minho.js';
import { offsetContour, pitchedRoof } from './roofs.js';
import { placeScale, settlementReach } from './settlement-heights.js';
import { settlementAnchors } from './settlement-anchors.js';
import { urbanCentres } from './urban-centres.js';
import { exteriorRunClear, wallPoint } from './vernacular-details.js';

// Last two opaque material slots before the modern facade codes.
// Only the street-facing wall can receive the driveway and porch.
export const VILLAGE=62, STREET=63;
const homes=new Set([ARCH.DETACHED_HOUSE,ARCH.GENERIC,ARCH.RURAL_HOUSE,ARCH.TERRACED_HOUSE]);
const excluded=BF.HISTORIC|BF.PART|BF.LANDMARK|BF.OUTLINE_HAS_PARTS|BF.UNDERGROUND|BF.HAS_SHOPS;

function dated(b) {
  const era=decodeAppearanceCode(b.appearanceCode).appearanceEra??b.appearanceEra;
  return Number.isFinite(parseInt(b.tags?.start_date,10)) || era==='1960-1990' || era==='1990+';
}

function villageCentres(tile,neighbours) {
  // Include houses straddling the catalogue's core boundary.
  const reach=settlementReach(0)+18, centres=[];
  const add=(e,n)=>{
    const x=e-tile.originX,y=n-tile.originY;
    if(x>=-reach && x<=tile.size+reach && y>=-reach && y<=tile.size+reach) centres.push([x,y]);
  };
  for(const [zone,e,n,rank] of urbanCentres) if(zone===tile.zone && rank===0) add(e,n);
  for(const [e,n,rank] of settlementAnchors[tile.zone]??[]) if(rank===0) add(e,n);
  for(const source of [tile,...neighbours??[]]) if(source.level===0 && source.zone===tile.zone) {
    for(const point of source.points??[]) if(point.kind===PT.PLACE_LABEL && placeScale(point.attr)===0)
      add(source.originX+point.x,source.originY+point.y);
  }
  return (x,y)=>centres.some(([u,v])=>(x-u)**2+(y-v)**2<=reach**2);
}
export function villageCandidate(b) {
  const t=b.tags??{}, type=t.building;
  if (!homes.has(b.archetype) || (!b.caop && !type) || b.flags&excluded || b.landmark ||
      b.structureKind || b.userData?.synthetic || b.minHeight>.02 || b.appearanceVariant ||
      t.amenity || t.shop || t.historic || t['building:colour'] || t['building:color'] ||
      b.facadeColor>=0 || b.material && b.material!==MAT.PLASTER ||
      t['building:material'] && !/^(render|plaster)$/.test(t['building:material']) ||
      type && !/^(house|detached|residential|yes)$/.test(type) ||
      !(b.levels>=1 && b.levels<=3 && b.height>=3 && b.height<=13) ||
      b.holes?.length || b.roofShape===ROOF.NONE) return false;
  const year=parseInt(t.start_date,10);
  if(Number.isFinite(year)) return year>=1965 && year<=2005;
  const era=decodeAppearanceCode(b.appearanceCode).appearanceEra??b.appearanceEra;
  if(era && era!=='1960-1990' && era!=='1990+') return false;
  return b.archetype!==ARCH.RURAL_HOUSE || type==='detached' || !!era;
}

export function villageContext(env,opts) {
  const {tile}=env;
  if(tile.zone!==0 || !env.flight || env.detail!==1 || opts.villageHouses===false ||
      opts.houses===false || !Number.isFinite(tile.originY) || tile.originY < -25000) return;
  let roads, oldCoreAt;
  const plans=[];
  return { prepare(b,g) {
    const f=g.finish;
    if(!villageCandidate(b) || g.location || g.centre || g.minho || f.farm || f.town || f.variant ||
        f.schist || f.porto || f.modern || f.belt || f.utility || f.key!=='bld.facade' ||
        f.explicitColor || f.appearance[2]&0x3c00 || g.area<53 || g.area>345 ||
        g.eave-g.ground<2.4 || g.ring.length>14) return;
    const ring=g.ring;
    const x=ring.reduce((s,p)=>s+p[0],0)/ring.length;
    const y=ring.reduce((s,p)=>s+p[1],0)/ring.length;
    if(!(unproject(0,tile.originX+x,tile.originY+y)[1]>39.5)) return;
    // A generic footprint carries no age evidence. Leave the inherited
    // granite in mapped village cores unless the survey indicates a
    // post-war date or the newer detached-house pass already classed it.
    if(!f.fabric && !dated(b) && f.material===MAT.GRANITE) {
      oldCoreAt??=villageCentres(tile,env.neighbours);
      if(oldCoreAt(x,y)) return;
    }
    const grid=tile.landcover, n=grid?.n, i=Math.floor(x*n/tile.size),j=Math.floor(y*n/tile.size);
    const cover=i>=0 && j>=0 && i<n && j<n ? grid.cls[j*n+i] : LC.DEFAULT;
    if(cover===LC.INDUSTRIAL || cover===LC.WATER || cover===LC.SEA) return;
    const edges=minhoEdges(ring).filter(e=>e.len>=4.5).sort((a,b)=>b.len-a.len);
    const street=env.context.street();
    if(edges.length<3 || edges.some(e=>street.partyRanges(e,g.ground,b,.2)
      .some(([a,c])=>c-a>1.3))) return;
    roads??=frontageIndex(tile,env.neighbours);
    const front=edges.find(e=>roads(e) && !street.partyRanges(e,g.ground,b,1.08).length);
    const detached=b.archetype===ARCH.DETACHED_HOUSE || b.tags?.building==='detached';
    if(!front && !(detached && (cover===LC.RESIDENTIAL || cover===LC.BUILTUP))) return;
    if(!detached && (g.area>246 || b.levels===1 && !b.tags?.building)) return;
    f.village={front,x,y};
    plans.push({b,g});
    const tags=b.tags??{};
    if(g.pitch && !f.roof?.chimney && b.levels>=2 && g.roofShape===ROOF.GABLED && b.flags&BF.HEIGHT_ESTIMATED &&
        b.roofDirection<0 && !tags['roof:shape'] && !tags['roof:height'] &&
        !tags['roof:orientation'] && !tags['roof:direction'] && !f.slate &&
        ring.length===4 && (f.rawSeed>>>9)%100<68) {
      const hip=pitchedRoof(ring,ROOF.HIPPED,-1,g.eave,g.top-g.eave,false);
      if(hip) {
        g.pitch=hip;
        g.roofShape=ROOF.HIPPED;
      }
    }
    return f.village;
  }, emit(meshes,base,face,box,facadeRelief = 0) {
    if(!plans.length) return;
    const total=[...meshes.values()].reduce((sum,m)=>sum+m.indexCount/3,0)-facadeRelief;
    const historic=env.centres.some(c=>c.style===STYLE.MINHO_GRANITE);
    const cap=Math.min(opts.quality==='medium' ? 294 : 648,
      Math.floor(base*(historic ? .05 : .14)*(opts.quality==='medium' ? .5 : 1)));
    let remaining=Math.min(cap-(total-base), Math.floor(base*.075));
    if(remaining<10) return;
    plans.sort((a,b)=>Number(!!b.g.finish.village.front)-Number(!!a.g.finish.village.front) ||
      a.g.finish.rawSeed-b.g.finish.rawSeed || a.b.id-b.b.id);
    for (const {b,g} of plans) {
      const {finish:f,pitch}=g;
      const plan=f.village;
      const mesh=meshes.get(pitch ? 'bld.roof.tile' : 'bld.roof.flat');
      if(!mesh) continue;
      const first=mesh.indexCount,start=mesh.count;
      const room=cost=>remaining-(mesh.indexCount-first)/3>=cost;
      const seed=f.rawSeed, front=plan.front;
      const street=env.context.street();
      const clear=(edge,a,c,depth)=>exteriorRunClear(edge,a,c,depth,b,g.ground,env.tile,env.neighbours,street);
      if(front && front.len>=6.2) {
        const u=front.len*.5, half=Math.min(3.55,u-.46);
        const width=half*2;
        const deep=seed%5===1 && (seed>>>6)%3!==0;
        const porchCost=deep ? 102 : 62;
        if(plan.first!==undefined && b.levels>=2 && g.eave-g.ground-f.ground>1.3 && (seed>>>12)%5<3 &&
            room(porchCost) && clear(front,u-half,u+half,1.37)) {
          const grades=[-half,0,half].map(d=>{
            const [x,y]=wallPoint(front,u+d,1.28);
            return env.sampleSynthetic?.(x,y)??g.ground;
          });
          const low=Math.min(...grades), high=Math.max(...grades);
          const deck=g.ground+f.ground-.065;
          if(!deep || deck-high>2.42 && high-low<.76) {
            veranda(front,mesh,face,box,half,deep,deck,low);
            plan.balcony=true;
            const appearance=meshes.get('bld.facade').attrs.aAppearance.array;
            for(let i=plan.first;i<plan.end;i++) appearance[i*4+1]|=1<<14;
          }
        }
        if(room(50) && (seed>>>20)%5<3)
          plan.yard=frontCourt(b,g,front,width,env,roads,clear,mesh,box);
      }
      if(pitch && g.ring.length===4 && g.roofShape===ROOF.HIPPED && (seed>>>2)%7<5 &&
          room(6*g.ring.length) && minhoEdges(g.ring).every(e=>clear(e,.16,e.len-.16,.72)))
        plan.eaves=hipEaves(g,mesh,face);
      if(mesh.count===start) continue;
      if(mesh.uvs) {
        mesh.roofDetail.fill(128|ROOF_SURFACE.stack,start,mesh.count);
        mesh.roofFinish.fill(36864,start,mesh.count);
        for(let i=start;i<mesh.count;i++) {
          mesh.uvs[i*2]=plan.x+8192;
          mesh.uvs[i*2+1]=-plan.y;
        }
      }
      remaining-=(mesh.indexCount-first)/3;
      opts.onGeometry?.(b,mesh.key,first,mesh.indexCount);
      if(remaining<10) break;
    }
  }};
}

function hipEaves(g,mesh,face) {
  const outer=offsetContour(g.ring,-.63), inner=offsetContour(g.ring,.085);
  if(!outer || !inner) return false;
  for(let i=0;i<outer.length;i++) {
    const j=(i+1)%outer.length;
    const a=outer[i], b=outer[j], c=inner[j], d=inner[i];
    const low=g.eave-.235, edge=g.eave-.154, seat=g.eave+.009;
    face(mesh,[[...a,low],[...b,low],[...b,edge],[...a,edge]],0x883b27);
    face(mesh,[[...a,edge],[...b,edge],[...c,seat],[...d,seat]],g.roofTone??0xa95533);
    face(mesh,[[...d,low],[...c,low],[...b,low],[...a,low]],0xefe3cb);
  }
  return true;
}

function veranda(edge,mesh,face,box,half,deep,deck,grade) {
  const {ux,uy,len}=edge;
  const mid=len/2, depth=deep ? 1.33 : 1.09;
  const put=(u,out,z,w,d,h,color,caps)=> {
    const [x,y]=wallPoint(edge,mid+u,out);
    box(mesh,x,y,z,ux,uy,w,d,h,color,caps);
  };
  const stone=0xefe5d0, shade=0xbcb4a2;
  put(0,(depth-.09)/2,deck-.178,half*2,depth+.09,.178,stone,3);
  if(deep) {
    // Four pieces follow a shallow arch. The legs continue below local
    // grade and the outer ring stops inside the cast slab.
    const radius=half-.36, spring=deck-.72;
    const p=(u,out,z)=>wallPoint(edge,mid+u,out,z);
    const arc=[[-radius,spring],[-radius*.72,spring+.22],[0,spring+.41],
      [radius*.72,spring+.22],[radius,spring]];
    const out=depth-.095, inside=out-.27;
    for(const sign of [-1,1])
      put(sign*(half-.18),(out+inside)*.5,grade-.18,.36,.27,deck-grade+.012,shade,0);
    for(let i=1;i<arc.length;i++) {
      const [a,z]=arc[i-1],[b,h]=arc[i];
      face(mesh,[p(a,out,z),p(b,out,h),p(b,out,deck-.171),p(a,out,deck-.171)],stone);
      face(mesh,[p(b,inside,h),p(a,inside,z),p(a,inside,deck-.171),p(b,inside,deck-.171)],shade);
      face(mesh,[p(a,inside,z),p(b,inside,h),p(b,out,h),p(a,out,z)],shade);
    }
  }
  put(0,depth-.115,deck+.71,half*2,.21,.115,stone);
  for(const u of [-.89,-.45,0,.45,.89]) {
    const [x,y]=wallPoint(edge,mid+u*half,depth-.115);
    box(mesh,x,y,deck,ux,uy,.155,.184,.727,stone,0);
  }
}

function frontCourt(b,g,edge,width,env,roads,clear,mesh,box) {
  if(!env.sampleSynthetic || !roads) return false;
  const setback=roads(edge,true);
  if(!(setback>=4.1 && setback<=13.8)) return false;
  const mid=edge.len*.5, half=Math.min(width*.5+.7,mid-.18);
  const depth=setback-1.42;
  if(half<2.8 || !clear(edge,mid-half,mid+half,depth+.19)) return false;
  const at=u=>wallPoint(edge,mid+u,depth);
  const grades=[-half,-1.34,0,1.34,half].map(u=>{
    const [x,y]=at(u);
    return x>.2 && y>.2 && x<env.tile.size-.2 && y<env.tile.size-.2
      ? env.sampleSynthetic(x,y) : NaN;
  });
  const low=Math.min(...grades),high=Math.max(...grades),seed=g.finish.rawSeed;
  if(!Number.isFinite(low) || high-low>.46 || high+1.54>=g.eave) return false;
  const z=low-.18, h=high-z;
  const color=seed&1 ? 0xb9a894 : 0xe7d9bb;
  for(const sign of [-1,1]) {
    const [x,y]=at(sign*(half+1.34)/2);
    box(mesh,x,y,z,edge.ux,edge.uy,half-1.26,.27,h+.73,color);
    const [u,v]=at(sign*1.35);
    box(mesh,u,v,z,edge.ux,edge.uy,.43,.45,h+1.41,0xc3b9a7);
  }
  const [x,y]=at(0);
  box(mesh,x,y,z,edge.ux,edge.uy,2.52,.092,h+1.14,seed&2 ? 0x384442 : 0x6a4832);
  return true;
}

export const villageGLSL={
  paint:`
  if (village) {
    if (style == ${STYLE.TRAS_OS_MONTES}) {
      vec3 granite = mix(vec3(.32,.288,.253),vec3(.445,.406,.344),seed);
      paint = granite * bldBrick(vBldMetres,vec2(.72,.32),footprint);
      trim = mix(granite,vec3(.65,.61,.535),.36);
      paint=mix(paint,trim,max(bldLess(edge,.169,footprint.x),bldLine(v-groundH,.087,footprint.y)));
    } else {
      // Separate the glaze, placement and base choices. Filter individual
      // diamonds to a coverage mean once they become smaller than a pixel.
      float tint=fract(seed*17.73);
      float scheme=fract(seed*11.37);
      vec3 lime=mix(vec3(.91,.845,.711),vec3(.975,.952,.893),tint);
      vec3 glaze=tint<.34 ? vec3(.399,.154,.064) :
        tint<.66 ? vec3(.066,.298,.205) : vec3(.071,.237,.492);
      vec2 cell=vBldMetres/.178;
      vec2 filterSize=footprint/.178;
      vec2 q=abs(fract(cell)-.5);
      float line=max(bldFineRepeat(cell.x,.031,filterSize.x),bldFineRepeat(cell.y,.031,filterSize.y));
      float size=max(filterSize.x,filterSize.y);
      float flower=bldLine(q.x+q.y-.36,.099,size);
      float glint=bldLine(q.y-.408,.041,filterSize.y);
      vec3 ceramic=mix(glaze,lime,tint>.66 ? .61 : .23);
      vec3 pattern=mix(glaze,lime,tint>.66 ? 1.-flower : .38*flower+.12*glint);
      ceramic=mix(ceramic,mix(pattern,lime,.55*line),1.-smoothstep(.24,1.,size));
      float base=bldLess(v,groundH,footprint.y);
      float stone=scheme<.43 ? base : bldLess(abovePavement,.585,pavementPx);
      vec3 granite=vec3(.405,.357,.313)*bldVillageStone(vBldMetres,footprint,vec2(.72,.296),seed*47.,false);
      paint=mix(lime,ceramic,villageFront || tint>.77 ? (scheme<.7 ? 1. : base) : base*.38);
      paint=mix(paint,granite,stone);
      trim=vec3(.885,.822,.711);
      paint=mix(paint,trim,max(bldLess(edge,.169,footprint.x),bldLine(v-groundH,.087,footprint.y)));
      float lip=roofline-v;
      paint*=1.-.49*bldLess(lip,.58,footprint.y);
      paint=mix(paint,vec3(.268,.086,.041),bldLess(lip,.162,footprint.y));
    }
  }`,
  details:`
  if (village && row==0. && access && villageFront) {
    float x=(fract(bay)-.5)*width;
    float h=min(groundH,roofline)-threshold;
    float y=v-threshold;
    vec3 stone=vec3(.869,.792,.665)*bldNightAlbedo(uNight);
    bool garage=count>1.5 && wallWidth>7. && h>2.26 && seed>.25 &&
      column==(entranceColumn<count*.5 ? count-1. : 0.);
    if(garage) {
      vec2 p=vec2(x,y-min(1.194,h*.424));
      vec2 span=vec2(min(width*.442,1.53),min(1.194,h*.424));
      float outer=bldBox(p,span+.103,footprint);
      float door=bldBox(p,span,footprint);
      float rib=bldPeriodicLine(y/.224,.093,footprint.y/.224);
      vec3 panel=seed<.62 ? vec3(.201,.099,.054) : vec3(.615,.572,.475);
      result.color=mix(mix(result.color,stone,outer),panel*(.91-.43*rib)*bldNightAlbedo(uNight),door);
      result.glazing*=1.-outer;
    } else if (h>2.37 && width>1.9 && (entry || fract(seed*7.9+column*.37)>.73)) {
      float rise=clamp(h*.215,.39,.69);
      float arc=max(0.,y-h+rise+.186)/rise;
      float radius=min(width*.436,1.88);
      float d=(length(vec2(x/radius,arc))-1.)*min(radius,rise);
      float mask=bldLess(0.,y,footprint.y);
      float frame=bldLine(d,.068,max(footprint.x,footprint.y))*mask;
      result.color=mix(result.color*(1.-.38*mask*bldLess(d,0.,footprint.y)),stone,frame);
      result.glazing*=1.-frame;
    }
  }`,
};
