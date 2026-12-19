import { ARCH, BF, LC, MAT, ROOF, ZONE } from '../../shared/enums.js';
import { islandTownAt } from './island-towns.js';
import { ROOF_SURFACE } from './appearance.js';
import { minhoEdges } from './minho.js';
import { hearthWall, wallPoint } from './vernacular-details.js';
import { containsPoint } from './polygon.js';

// Family 15 uses the local motif slot on non-ceramic walls only.
// The two district flags stay independent of this finish.
export const ISLAND=15<<10, AZOREAN=1, MIGUEL=2, PICO=3, MADEIRA=4,
  HILLSIDE=5, SANTANA=6, PORTO_SANTO=7, TOWN=8;
const homes=new Set([ARCH.GENERIC,ARCH.HISTORIC_TOWNHOUSE,ARCH.DETACHED_HOUSE,
  ARCH.TERRACED_HOUSE,ARCH.RURAL_HOUSE]);
const excluded=BF.LANDMARK|BF.PART|BF.OUTLINE_HAS_PARTS|BF.UNDERGROUND;
const zones=new Set([ZONE.MADEIRA,ZONE.AZORES_C,ZONE.AZORES_E]);

export function islandKind(b,g,tile) {
  const {zone,landcover:grid}=tile;
  const f=g.finish,t=b.tags??{}, code=b.caop?.municipalityCode;
  // Many surveyed two-storey terraces are coded as modern apartments.
  // Limit this exception to small residential roofs on a sloping site.
  const terrace=zone===ZONE.MADEIRA && code?.startsWith('31') &&
    b.archetype===ARCH.MODERN_APARTMENT && b.levels<=3 && g.area<330 && !g.pitch &&
    g.roofShape===ROOF.FLAT && g.ground-b.baseZ>.72 && !(b.flags&BF.HAS_SHOPS);
  if (!zones.has(zone) || (!code && !b.tags) || b.landmark || b.flags&excluded || b.structureKind ||
      b.userData?.synthetic || g.min>.02 || b.minHeight>.02 || g.roofOnly || g.roofShape===ROOF.NONE ||
      f.key!=='bld.facade' || (!homes.has(b.archetype) || f.modern) && !terrace ||
      f.appearance[2]&0x3c00 || g.area<11 || g.area>535 || b.levels>4 ||
      f.variant==='terceira-imperio' || /imp[e\u00e9]rio\b/i.test(b.name||t.name||'') ||
      t.amenity || t.shop || t.building && !/^(yes|house|residential|detached|terrace|farm|villa|cottage)$/.test(t.building)) return 0;
  // The regional variant already requires the Santana source window and
  // a thatch tag or a recognised house name, including recovered v10 tags.
  if (f.variant==='santana-thatch') return zone===ZONE.MADEIRA && g.pitch && g.area<=95 &&
    b.levels<=1 && g.eave-g.ground<.65 ? SANTANA : 0;
  if (!(b.levels>=1 && g.eave-g.ground>=2.1) || f.explicitColor ||
      t['building:color'] || t['building:colour'] ||
      b.material && ![MAT.PLASTER,MAT.STONE,MAT.BASALT].includes(b.material) ||
      t['building:material'] && !/^(plaster|render|stone|basalt|whitewash)$/i.test(t['building:material'])) return 0;
  const x=g.ring.reduce((s,p)=>s+p[0],0)/g.ring.length;
  const y=g.ring.reduce((s,p)=>s+p[1],0)/g.ring.length;
  const i=Math.floor(x*grid?.n/tile.size),j=Math.floor(y*grid?.n/tile.size);
  const cover=i>=0 && j>=0 && i<grid.n && j<grid.n ? grid.cls[j*grid.n+i] : LC.DEFAULT;
  const town=islandTownAt(zone,tile.originX+x,tile.originY+y) ||
    b.archetype===ARCH.HISTORIC_TOWNHOUSE || b.archetype===ARCH.TERRACED_HOUSE;
  const urban=town ? TOWN : 0;
  const stone=b.material===MAT.BASALT || b.material===MAT.STONE || /^(basalt|stone)$/i.test(t['building:material']);
  if (zone===ZONE.MADEIRA) {
    if (stone) return 0;
    if (code==='3201') return PORTO_SANTO|urban;
    const hill=terrace || g.ground>35 || g.ground-b.baseZ>.9;
    return (hill && !g.pitch && g.roofShape===ROOF.FLAT ? HILLSIDE : MADEIRA)|urban;
  }
  if (zone===ZONE.AZORES_C && code?.startsWith('46')) {
    const rural=b.archetype===ARCH.RURAL_HOUSE || (!town && b.levels<=2 &&
      ![LC.BUILTUP,LC.RESIDENTIAL,LC.INDUSTRIAL].includes(cover));
    // Detached houses outside the urban cover include rendered homes.
    // Use a stable mixture only when the survey gives no material.
    const exposed=b.archetype===ARCH.RURAL_HOUSE || (b.seed>>>0)%100<(b.levels===1 ? 64 : 48);
    if (stone || rural && exposed && !b.material && !t['building:material'] &&
        !(parseInt(t.start_date,10)>=1980)) return PICO;
  }
  if (stone) return 0;
  return (zone===ZONE.AZORES_E && (code?.startsWith('42') || f.variant==='sao-miguel-chimney') ?
    MIGUEL : AZOREAN)|urban;
}

// Project across the ridge so both halves of a surveyed split gable share
// one door, even when a near-collinear OSM vertex divides the frontage.
export function gableMetres(mesh,start,f) {
  const {ux,uy,mid,height}=f.gable;
  for(let i=start;i<mesh.count;i++) {
    mesh.uvs[i*2]=mesh.positions[i*3]*uy+mesh.positions[i*3+2]*ux-mid;
    mesh.attrs.aRoofline.array[i]=16384+Math.round(height*50);
  }
}

function chimney(g,mesh,box) {
  const {pitch,eave,top,ring,holes}=g;
  const site=hearthWall(ring,holes,pitch,eave,1.52,.83);
  if (!site || site.roof>top-.87) return;
  const {edge,u}=site;
  const {ux,uy}=edge;
  const [x,y]=wallPoint(edge,u,-.48);
  for(const a of [-.75,.75]) for(const d of [-.14,-.82]) {
    const [px,py]=wallPoint(edge,u+a,d);
    if(!containsPoint(ring,px,py) || holes.some(h=>containsPoint(h,px,py))) return;
  }
  // The new capped shaft grows out of the low slope and ends at the
  // recorded ridge height. Existing hearth stacks keep their own sockets.
  const neck=top-.65;
  box(mesh,x,y,eave-.07,ux,uy,1.46,.65,neck-eave+.07,0xf6f1df);
  box(mesh,x,y,neck,ux,uy,.98,.55,.49,0xfffaeb,0);
  box(mesh,x,y,top-.16,ux,uy,1.27,.68,.16,0x443c37,3);
}

export function islandBatch(env,opts) {
  const {tile}=env;
  if(!env.flight || opts.islandPolish===false || env.detail!==1 || !zones.has(tile.zone)) return;
  const plans=[];
  return {
    prepare(b,g) {
      const kind=islandKind(b,g,tile);
      if(!kind) return;
      const f=g.finish;
      f.island=kind&7;
      if(!f.modern) f.appearance[2]=(f.appearance[2]&0xc000)|ISLAND|kind;
      if(f.island===SANTANA) {
        const {ux,uy}=minhoEdges(g.ring).sort((a,b)=>b.len-a.len)[0];
        const across=g.ring.map(([x,y])=>x*uy-y*ux);
        f.gable={ux,uy,mid:(Math.min(...across)+Math.max(...across))*.5,height:g.top-g.ground};
      }
    },
    collect(b,g,mesh,start,deck,occupied) {
      const kind=g.finish.island;
      // Measure straw courses from the ridge. Both slopes share the
      // existing relief flag, without a new material or extra roof faces.
      if(kind===SANTANA && g.pitch && g.finish.roof?.covering==='thatch') {
        for(let i=start;i<mesh.count;i++) {
          if(!(mesh.roofDetail[i]&ROOF_SURFACE.thatch)) continue;
          mesh.roofDetail[i]|=ROOF_SURFACE.relief;
          mesh.uvs[i*2+1]=g.top-mesh.positions[3*i+1];
        }
      }
      if(kind===MIGUEL && !occupied && g.pitch?.heightAt && g.top-g.eave>=1.35 &&
          g.area>=38 && g.area<310 && g.ring.length<=24)
        plans.push({b,g,mesh});
      if(kind!==HILLSIDE || deck>=g.top || b.roofColor>=0 || b.tags?.['roof:material']) return;
      const {ux,uy}=minhoEdges(g.ring).sort((a,b)=>b.len-a.len)[0];
      const code=34000+12*180+(Math.round(Math.atan2(uy,ux)*180/Math.PI)+180)%180;
      for(let i=start;i<mesh.count;i++) if(mesh.normals[3*i+1]>0 &&
          mesh.positions[i*3+1]===Math.fround(deck)) mesh.roofFinish[i]=code;
    },
    emit(base,box) {
      let budget=Math.floor(Math.min(720,base*(opts.quality==='medium'?.022:.046)));
      plans.sort((a,b)=>(b.g.top-b.g.eave)-(a.g.top-a.g.eave) || a.b.id-b.b.id);
      for(const {b,g,mesh} of plans) {
        if(budget<30) break;
        const start=mesh.count,first=mesh.indexCount;
        chimney(g,mesh,box);
        if(first===mesh.indexCount) continue;
        mesh.roofDetail.fill(ROOF_SURFACE.stack,start,mesh.count);
        budget-=(mesh.indexCount-first)/3;
        opts.onGeometry?.(b,mesh.key,first,mesh.indexCount);
      }
    }
  };
}

// Metric island finishes reuse the opening grid, including its filtered
// silhouettes and night masks. A-frame gables have no normal storey grid.
export const islandGLSL={
  kind:`
  int islandHome=(motifWord & ${ISLAND})==${ISLAND} ? (motifWord & 7) : 0;
  bool islandStreet=(motifWord & 8)!=0;
  bool madeiraHome=islandHome==${MADEIRA} || islandHome==${HILLSIDE} || islandHome==${PORTO_SANTO};`,
  gable:`
  if ((int(vBldAppearance.z+.5) & 16383)==${ISLAND|SANTANA}) {
    vec3 lime=vec3(.959,.945,.846);
    vec3 blue=vec3(.027,.152,.373);
    vec3 red=vec3(.56,.037,.018);
    vec2 p=vec2(abs(u),v);
    float base=bldLess(v,.27,footprint.y);
    float boards=bldFineRepeat(u/.147,.043,footprint.x/.147);
    vec3 wall=mix(lime,vec3(.153,.138,.117),base)*(1.-.088*boards);
    float roofPitch=max(.1,(roofline-.32)/2.54);
    float verge=bldLine((roofline-v)/roofPitch-p.x,.102,footprint.x+footprint.y/roofPitch);
    wall=mix(wall,red,verge);
    float door=bldBox(p-vec2(0.,1.02),vec2(.48,1.02),footprint);
    float frame=bldBox(p-vec2(0.,1.08),vec2(.594,1.08),footprint);
    wall=mix(mix(wall,red,frame),blue*(1.-.38*boards),door);
    vec2 pane=roofline>5.3 ? vec2(1.02,1.23) : vec2(.912,1.08);
    vec2 q=v>2.32 ? p-vec2(0.,2.85) : p-pane;
    float glass=bldBox(q,vec2(.224,.304),footprint);
    float muntins=max(bldLine(q.x,.021,footprint.x),bldLine(q.y,.023,footprint.y));
    wall=mix(wall,red,bldBox(q,vec2(.304,.392),footprint));
    wall=mix(wall,mix(vec3(.021,.071,.116),lime,muntins),glass);
    return BldSurface(wall*bldNightAlbedo(uNight),vec3(.9,.71,.41)*uNight*.41*glass,glass);
  }`,
  paint:`
  vec3 islandInk=vec3(.043,.047,.052);
  vec3 joinery=vec3(.016,.127,.067);
  if(islandHome>0) {
    float tint=fract(17.91*seed+.125);
    vec3 azure=vec3(.021,.132,.408);
    vec3 ochre=vec3(.767,.32,.022);
    vec3 carmine=vec3(.461,.036,.021);
    vec3 leaf=vec3(.019,.207,.123);
    vec3 stripe=tint<.32 ? azure : tint<.55 ? carmine : tint<.76 ? ochre : leaf;
    if(madeiraHome) {
      islandInk=vec3(.147,.135,.122);
      stripe=islandHome==7 ? (tint<.55 ? azure : ochre) :
        tint<.49 ? ochre : tint<.75 ? carmine : leaf;
      joinery=mix(vec3(.009,.065,.037),vec3(.013,.18,.074),seed);
    } else joinery=stripe;
    vec3 lime=vec3(.964,.949,.887)*(.93+.07*tint);
    if(madeiraHome && tint>.52) lime=mix(lime,vec3(.88,.592,.32),.47);
    paint=lime;
    if(islandHome==3) {
      vec3 lava=mix(vec3(.053,.054,.056),vec3(.134,.116,.106),tint);
      paint=lava*bldVillageStone(vBldMetres,footprint,vec2(.58,.235),seed*31.,false);
      joinery=tint<.61 ? carmine : leaf;
    }
    float course=abovePavement/.362;
    float pierWidth=(islandStreet?.243:.304)+.184*mod(floor(course),2.);
    float quoin=bldLess(edge,min(wallWidth*.145,pierWidth),footprint.x);
    float joint=bldPeriodicLine(course,.036,pavementPx/.362);
    vec3 block=islandInk*(.84+.21*bldHash(vec2(floor(course),seed))+.63*joint);
    float plinth=islandHome==5 ? .96 : islandStreet ? .47 : .628;
    float stoneBorder=max(quoin,bldLess(abovePavement,plinth,pavementPx));
    float baseStripe=bldLine(abovePavement-plinth,.052,pavementPx);
    paint=mix(paint,block,stoneBorder);
    paint=mix(paint,stripe,baseStripe);
    float lip=roofline-v;
    float cornice=bldLine(lip-.105,.106,footprint.y);
    float eaveStripe=bldLine(lip-.263,.058,footprint.y);
    paint=mix(paint,islandInk,cornice);
    paint=mix(paint,stripe,eaveStripe);
    wallField *= 1.0-max(max(stoneBorder,baseStripe),max(cornice,eaveStripe));
    trim=islandHome==3 ? vec3(.224,.201,.183) : islandInk;
    shutterColor=joinery;
  }`,
  shutters:`
  if(islandHome>0 && !shop && !entry) {
    float panel=min(.28/width,max(0.,.48-halfSize.x-surround.x)*.5);
    float dx=abs(center.x)-halfSize.x-surround.x-panel;
    shutter=step(.02,panel)*step(madeiraHome?.067:.67,randomness)*
      bldLine(dx,panel,px.x)*bldLine(center.y,halfSize.y,px.y)*clearance;
  }`,
  openings:`
  if(islandHome>0 && !shop) {
    surroundStone=trim;
    float outer=max((abs(center.x)-halfSize.x)/surround.x,(abs(center.y)-halfSize.y)/surround.y);
    float border=bldLess(.724,outer,max(px.x/surround.x,px.y/surround.y));
    surroundStone=mix(trim,joinery,border);
    frame=madeiraHome ? vec3(.88,.812,.638) : joinery;
    if(entry) {
      float plank=bldPeriodicLine(u/.149,.056,footprint.x/.149);
      float head=bldLess(halfSize.y-.118,center.y,px.y);
      glazing=mix(joinery*(.9-.48*plank),vec3(.028,.062,.088),head);
      muntin=bldLine(center.y-halfSize.y+.118,.016,px.y);
    }
  }`,
};
