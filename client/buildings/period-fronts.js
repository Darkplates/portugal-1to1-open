import { ARCH, BF, MAT, STYLE } from '../../shared/enums.js';
import { ROOF_SURFACE } from './appearance.js';
import { townFront } from './town-craft.js';
import { districtFinish } from './district-finish.js';
import { minhoEdges } from './minho.js';
import { corniceSeat, wallPoint } from './vernacular-details.js';
import { PORTO_WALL, portoRoofFixture } from './porto.js';

export const PERIOD_FRONT = 1 << 15;
const styles = new Set([STYLE.LISBOA_ALFAMA_MOURARIA, STYLE.LISBOA_BAIRRO_ALTO,
  STYLE.LISBOA_BAIXA_CHIADO, STYLE.PORTO_HISTORIC, STYLE.COIMBRA, STYLE.EVORA_HISTORIC,
  STYLE.MINHO_GRANITE, STYLE.MADEIRA, STYLE.ALGARVE]);
const domestic = new Set([ARCH.HISTORIC_TOWNHOUSE, ARCH.POMBALINE_BLOCK, ARCH.ART_DECO_APARTMENT]);

// The mesh already has the slopes, the room grid and enough space for a
// finish bit. Keep all aperture, shop and night coverage in the same pass.
export const periodGLSL = {
  paint: `
  bool periodFront = (finish & ${PERIOD_FRONT}) != 0 && (!porto || portoFront);
  bool northStone = style == ${STYLE.PORTO_HISTORIC} || style == ${STYLE.MINHO_GRANITE};
  bool lime = style == ${STYLE.EVORA_HISTORIC} || style == ${STYLE.ALGARVE};
  vec3 stone = style == ${STYLE.MADEIRA} ? vec3(.098,.086,.078) :
    northStone ? vec3(.205,.194,.173) : lime ? vec3(.37,.308,.235) : vec3(.81,.727,.56);
  vec3 timber = seed < .36 ? vec3(.027,.088,.061) :
    seed < .68 ? vec3(.112,.044,.024) : vec3(.023,.055,.092);
  if (periodFront) {
    // Mineral render or a blue and white lozenge field. Preserve tagged
    // paint and the detailed atlas on actual tiled buildings.
    if (motif < 0 && material == ${MAT.AZULEJO}) {
      vec2 t = vBldMetres/.155;
      vec2 dt = footprint/.155;
      float diamond = bldFineRepeat(t.x+t.y,.103,dt.x+dt.y,.38);
      diamond = max(diamond,bldFineRepeat(t.x-t.y,.103,dt.x+dt.y,.38));
      paint = mix(vec3(.39,.55,.59),vec3(.039,.124,.199),diamond);
    }
    vec3 baseStone = lime ? (seed < .57 ? vec3(.055,.122,.209) : vec3(.51,.236,.065)) :
      northStone ? vec3(.116,.108,.096) : stone*.53;
    float base = bldLess(abovePavement,.68,pavementPx);
    float pier = bldLess(edge,min(.395,.11*wallWidth),footprint.x);
    paint = mix(paint,baseStone,base);
    paint = mix(paint,stone,pier);
    float cornice = bldLine(v-roofline+.18,.18,footprint.y);
    float stringer = bldLine(v-groundH+.065,.12,footprint.y);
    float shadow = max(bldLine(v-roofline+.456,.115,footprint.y),
      bldLine(v-groundH+.27,.087,footprint.y));
    #ifdef BLD_STREET_SURFACE
      // High and Ultra: the shadow under the stone darkens the render, it is
      // not a stripe of near-black paint.
      paint *= 1.0-.36*shadow;
    #else
      paint = mix(paint,vec3(.055,.046,.039),shadow);
    #endif
    paint = mix(paint,stone,max(cornice,stringer));
    paint = mix(paint,vec3(.86,.79,.64),bldLine(v-roofline+.062,.058,footprint.y));
    #ifdef BLD_MATERIAL_MAPS
      wallField *= 1.0-max(cornice,stringer);
    #endif
  }`,
  frenchDoor: `
  bool frenchDoor = periodFront && !porto && !minhoTown && row == 1.0 &&
    (alentejoTown ? townBalcony : randomness > .37);
  if (frenchDoor) {
    float sillHeight = .19/baySize.y;
    float lintel = min(.86,.55+halfSize.y);
    center.y = story-.5*(lintel+sillHeight);
    halfSize.y = .5*(lintel-sillHeight);
  }`,
  casing: `
  if (periodFront) surround = max(surround,vec2(.195,.215)/baySize);`,
  openings: `
  if (periodFront) {
    float wide = halfSize.x+.29/width;
    float head = bldBox(vec2(center.x,center.y-halfSize.y-.19/baySize.y),
      vec2(wide,.105/baySize.y),px);
    float headShade = bldBox(vec2(center.x,center.y-halfSize.y-.056/baySize.y),
      vec2(wide,.051/baySize.y),px);
    if (!barraHouse) {
      paint = mix(paint,stone,head*clearance);
      #ifdef BLD_MATERIAL_MAPS
        bldMapCoverage *= 1.0-head*clearance;
      #endif
    }
    #ifdef BLD_GLAZING
      // The lintel's soffit and cast shadow are lit as relief on this tier.
      headShade *= .5;
    #endif
    surroundStone = mix(stone,vec3(.06,.046,.034),headShade);
    if (entry && !historicWall) {
      // Recessed paired timber leaves with rails and a glazed transom.
      vec2 panel = center/max(halfSize,vec2(.001));
      vec2 pp = px/max(halfSize,vec2(.001));
      float field = bldBox(vec2(abs(panel.x)-.5,abs(panel.y+.13)-.386),
        vec2(.337,.262),pp);
      glazing = mix(timber,timber*1.86,field);
      glazing = mix(glazing,vec3(.014,.019,.016),bldLine(panel.x,.036,pp.x));
      glazing = mix(glazing,vec3(.072,.129,.15),bldLess(.72,panel.y,pp.y));
      muntin = 0.0;
    }
    if (shop && !arcade) {
      float kick = bldLess((center.y+halfSize.y)*baySize.y,.34,footprint.y);
      glazing = mix(glazing,timber,kick);
      grille = max(grille,kick);
      frame = timber;
      paint = mix(paint,timber,fascia);
    }
  }`,
  rails: `
  if (periodFront && !historicFrench && !woodenSacada && row > .5) {
    // Never paint a second railing where Porto already has a solid run.
    bool built = porto && row == 1.0 && (wall & ${PORTO_WALL.balcony}) != 0;
    if (frenchDoor) balcony = 1.0;
    if (!built && balcony > 0.0) {
      vec2 metres = vec2(center.x*width,railY*baySize.y);
      float extent = min(.46*width,halfSize.x*width+.265);
      float picket = bldFineRepeat(metres.x/.137,.108,footprint.x/.137,.34);
      vec2 curl = vec2((fract(metres.x/.34)-.5)*.34,metres.y-.395);
      float ring = bldFineLine(length(curl)-.136,.018,max(footprint.x,footprint.y));
      float iron = max(max(picket,ring),max(bldLine(metres.y-.78,.043,footprint.y),
        bldLine(metres.y-.114,.03,footprint.y)));
      rail = iron*bldBox(metres-vec2(0,.41),vec2(extent,.42),footprint)*clearance;
      slab = bldBox(metres+vec2(0,.091),vec2(extent+.076,.091),footprint)*clearance;
      result.color *= 1.0-.65*bldBox(metres+vec2(0,.27),vec2(extent+.06,.089),footprint);
      sillStone = stone;
      frame = vec3(.068,.063,.051);
    }
  }`,
};

// A downhill face and two roof planes meet at the gable. The glazing
// box penetrates the wall by 2 cm and projects 7 cm beyond it.
function dormer(mesh, fixture, pitch, tone, face, box) {
  const {x,y,ux,uy} = fixture;
  const at = (u,d,z) => [x+ux*u-uy*d,y+uy*u+ux*d,z];
  const corner = [[-.59,-.48],[.59,-.48],[.59,.48],[-.59,.48]];
  const h = corner.map(([u,d])=>pitch.heightAt(at(u,d)));
  const base = Math.min(...h)-.09, top = Math.max(...h)+.79;
  box(mesh,x,y,base,ux,uy,1.18,.96,top-base,0xeee1c5,0);
  const window = at(0,-.505);
  box(mesh,window[0],window[1],top-.72,ux,uy,.77,.09,.63,0x35454b,3);
  const [a,b,c,d] = corner.map(([u,v])=>at(u,v,top));
  const l = at(0,-.48,top+.39), r = at(0,.48,top+.39);
  face(mesh,[a,l,r,d],tone);
  face(mesh,[l,b,c,r],tone);
  face(mesh,[a,b,l],0xeee1c5);
  face(mesh,[c,d,r],0xeee1c5);
}

export { corniceSeat };

export function periodBatch(env,opts) {
  if (opts.periodFronts === false || env.detail !== 1 || env.tile.level !== 0 ||
      !['medium','high'].includes(opts.quality)) return;
  const plans = [];
  return {
    town(b,g) {
      if (opts.townCraft===false || !g.location || !townFront(b,g)) return false;
      g.finish.appearance[1]|=PERIOD_FRONT;
      return true;
    },
    prepare(b,g) {
      const f = g.finish;
      if (opts.districtPolish!==false && opts.townCraft!==false && districtFinish(b,g,env.tile)) {
        // Retain existing house balconies and avoid a second roof fixture.
        if (f.house) return false;
        const historicMadeira=f.style===STYLE.MADEIRA && (domestic.has(f.arch) || g.centre || b.flags&BF.HISTORIC);
        if (b.levels>=2 && f.style!==STYLE.AZORES && (f.style!==STYLE.MADEIRA || historicMadeira))
          f.appearance[1]|=PERIOD_FRONT;
        return true;
      }
      if (!(b.levels >= 2 && b.levels <= 5) || !styles.has(f.style) ||
          b.flags & (BF.PART|BF.LANDMARK) || b.landmark || f.schist ||
          f.material === MAT.GLASS || f.house || f.modern || parseInt(b.tags?.start_date,10)>=1950) return;
      if (!domestic.has(f.arch) && !([ARCH.TERRACED_HOUSE,ARCH.DETACHED_HOUSE,ARCH.GENERIC].includes(f.arch)
          && (g.centre || f.town || f.porto || b.flags & BF.HISTORIC))) return;
      f.appearance[1] |= PERIOD_FRONT;
      return true;
    },
    collect(b,g,tone) {
      if (!g.pitch?.heightAt || g.holes.length || g.finish.porto || g.minho ||
          g.finish.arch === ARCH.POMBALINE_BLOCK || g.ring.length > 32) return;
      plans.push({b,g,tone});
    },
    emit(meshes,base,face,box,ledge,fixture,facadeRelief = 0) {
      const mesh = meshes.get('bld.roof.tile');
      if (!mesh || !plans.length) return;
      const used = [...meshes.values()].reduce((s,m)=>s+m.indexCount/3,0)-base-facadeRelief;
      // The Guimaraes eave pass already spends the local triangle allowance.
      if (env.centres.some(c=>c.style === STYLE.MINHO_GRANITE)) return;
      let budget = Math.floor(Math.min(base*.055,base*.149-used)*(opts.quality === 'medium' ? .5 : 1));
      for (const {b,g,tone} of plans) {
        if (budget < 10) break;
        const {pitch,finish,ring,eave,ground} = g;
        const first = mesh.indexCount, start = mesh.count;
        const lime = finish.craft==='lime';
        const site = budget >= 26 && (lime || b.levels >= 3) && !finish.slate &&
          ![STYLE.ALGARVE,STYLE.EVORA_HISTORIC,STYLE.MADEIRA,STYLE.AZORES].includes(finish.style) &&
          portoRoofFixture(ring,pitch,finish.rawSeed);
        const lisbon = finish.flight && finish.style>=STYLE.LISBOA_BAIXA_CHIADO &&
          finish.style<=STYLE.LISBOA_BAIRRO_ALTO;
        if (lisbon && site?.kind==='skylight') {
          fixture(mesh,site,pitch,tone,finish.trim,false,true);
        } else if (lime && site) {
          // All four feet are within the same clear roof face. The shaft
          // crosses the slope and the projecting hood closes its top.
          const {x,y,ux,uy}=site;
          const feet=[-1,1].flatMap(a=>[-1,1].map(d=>pitch.heightAt([
            x+ux*a*.34-uy*d*.21,y+uy*a*.34+ux*d*.21])));
          const z=Math.min(...feet)-.08, cap=Math.max(...feet)+1.08;
          box(mesh,x,y,z,ux,uy,.68,.42,cap-z,0xf5ebd7,0);
          box(mesh,x,y,cap,ux,uy,.85,.58,.16,0xbe6743,3);
        } else if (site?.kind === 'dormer') dormer(mesh,site,pitch,tone,face,box);
        else {
          const street = env.context.street();
          const edge = minhoEdges(ring).find(e=>e.len>=3.4 &&
            pitch.heightAt(wallPoint(e,e.len*.5,0)) < eave+.08 &&
            !street.partyRanges(e,ground,b,.05).length && !street.partyRanges(e,ground,b,.39).length);
          if (!edge) continue;
          const anchored=opts.coastPolish!==false;
          const seat=anchored ? corniceSeat(pitch,edge,eave) : eave;
          if(!Number.isFinite(seat) || seat<ground+1.6) continue;
          ledge(mesh,face,edge,.035,edge.len-.035,.365,seat-.21,.21,finish.trim,tone,anchored ? .075 : 0);
        }
        mesh.roofDetail.fill(ROOF_SURFACE.stack,start,mesh.count);
        budget -= (mesh.indexCount-first)/3;
        opts.onGeometry?.(b,mesh.key,first,mesh.indexCount);
      }
    },
  };
}
