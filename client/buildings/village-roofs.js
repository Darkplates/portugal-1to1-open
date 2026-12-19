import { ARCH, BF, ROOF, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';

const homes = new Set([ARCH.GENERIC,ARCH.DETACHED_HOUSE,ARCH.TERRACED_HOUSE,ARCH.RURAL_HOUSE,ARCH.HISTORIC_TOWNHOUSE]);
const north = new Set([STYLE.MINHO_GRANITE,STYLE.TRAS_OS_MONTES,STYLE.BEIRA_GRANITE,STYLE.BEIRA_SCHIST]);
const pitched = new Set([ROOF.GABLED,ROOF.HIPPED,ROOF.HALF_HIPPED,ROOF.PYRAMIDAL,ROOF.MANSARD,ROOF.SKILLION]);
const protectedRoof = BF.PART | BF.LANDMARK | BF.HISTORIC | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const clayRoof = /^(tiles?|roof_tiles|clay|terracotta|ceramic|ceramic_tiles|marselha|marseille|lusa)$/i;
const stoneRoof = /^(slate|schist|stone|stone_slab)$/i;
const cementRoof = /^(fibre[_ -]?cement|fiber[_ -]?cement|cement[_ -]?fibre|asbestos[_ -]?cement)$/i;
const omitted = [0x634536,0x76513f,0x90614b,0x9d5436];
const fresh = [0xd87545,0xc45e36,0xb65a34,0xd18d60,0xa86645];
const slate = [0x4e5053,0x5d5a58,0x45484b];
const sheets = [0x8d8c85,0xa19c91,0x777a79];
const terraces = [0xf4eee2,0xe9e5d9,0xfcf7ed,0xece7db];
export const VILLAGE_FIBRE_FINISH = 33600;

export function ordinaryVillageRoof(b) {
  const tags = b.tags ?? {};
  return homes.has(b.archetype) && !b.landmark && !b.heritage && !(b.flags & protectedRoof) &&
    !b.structureKind && !b.userData?.synthetic && !(b.minHeight>.02) && b.levels>=1 && b.levels<=3 &&
    !tags.historic && !tags.heritage && !tags.amenity && !tags.office;
}

export function villageRoofShape(b,shape,style) {
  const tags=b.tags ?? {};
  if (!ordinaryVillageRoof(b) || !(b.flags & BF.HEIGHT_ESTIMATED) || !(b.roofHeight>0) ||
      b.roofDirection>=0 || tags['roof:shape'] || tags['roof:height'] || tags['roof:direction'] ||
      tags['roof:orientation'] || tags['roof:material'] || tags['roof:colour'] || tags['roof:color'] ||
      b.roofColor>=0 || shape!==ROOF.GABLED && shape!==ROOF.HIPPED) return shape;
  const roll=hash32(b.id ?? b.seed,0x726f6f66)%100;
  if (north.has(style) || style===STYLE.AZORES) return roll<76 ? ROOF.GABLED : ROOF.HIPPED;
  if (style===STYLE.ALGARVE || style===STYLE.ALENTEJO_WHITE || style===STYLE.MADEIRA)
    return roll<76 ? ROOF.HIPPED : ROOF.GABLED;
  return shape;
}

export function villageRoofFinish(b,g,compact=false) {
  const { finish:f,roofShape,pitch,centre,holes,area }=g;
  const tags=b.tags ?? {};
  const covering=tags['roof:material'] ?? '';
  if (!ordinaryVillageRoof(b) || centre || holes.length || area<18 || area>600 || f.utility || f.porto || f.town ||
      f.roof?.covering==='thatch' || f.variant==='santana-thatch' || f.regionalProtectedVariant==='santana-thatch' ||
      tags['roof:colour'] || tags['roof:color'] || b.roofColor>=0) return;
  const seed=hash32(b.id ?? f.rawSeed,0x76696c72);
  if (!pitch && roofShape===ROOF.FLAT)
    return f.style===STYLE.ALGARVE && !covering ? {color:terraces[seed&3],terrace:true} : undefined;
  // The compact fitter has a strict allowance for recovering notched roofs.
  // Keep the intended covering on the remaining positive-rise lid.
  if (!pitch && (!compact || !(b.roofHeight>0) || b.roofShape===ROOF.FLAT)) return;
  if (!pitched.has(roofShape)) return;
  const old=omitted[seed%omitted.length];
  const existingSlate=f.inlandSlate ?? f.slate;
  if (covering && !clayRoof.test(covering) && !stoneRoof.test(covering) && !cementRoof.test(covering)) return;
  if (existingSlate || stoneRoof.test(covering)) return {slate:true,color:slate[seed%slate.length]};
  if (cementRoof.test(covering)) return {fibre:true,color:sheets[seed%sheets.length]};
  if (f.style===STYLE.TRAS_OS_MONTES && !covering && b.levels<=2) {
    const roll=(seed>>>8)%100;
    if (roll<9) return {slate:true,color:slate[seed%slate.length]};
    if (roll<17 && area<155) return {fibre:true,color:sheets[seed%sheets.length]};
  }
  const year=parseInt(tags.start_date,10);
  const age=Number.isFinite(year) ? Math.min(.95,Math.max(.05,(2026-year)/110)) : (seed>>>16)/65536;
  const wet=f.style===STYLE.MINHO_GRANITE || f.style===STYLE.AZORES;
  return {color:age>(wet ? .45 : .57) ? old : fresh[seed%fresh.length],wet};
}

export function compactVillageSlope(mesh,start,points,nz,g,covering) {
  const span=g.top-g.eave;
  if (span<=.02 || !mesh.colors) return;
  for (const [i,[x,y,h]] of points.entries()) {
    const ridge=Math.max(0,Math.min(1,(h-g.eave)/span));
    const damp=covering.wet && nz<-.12 ? (1-ridge)*(.24+.27*((hash32(Math.round(x),Math.round(y))>>>16)/65536)) : 0;
    const rgb=(start+i)*3;
    const shade=.86+.18*ridge;
    mesh.colors[rgb]=Math.round(mesh.colors[rgb]*shade*(1-damp)+21*damp);
    mesh.colors[rgb+1]=Math.round(mesh.colors[rgb+1]*shade*(1-damp)+28*damp);
    mesh.colors[rgb+2]=Math.round(mesh.colors[rgb+2]*shade*(1-damp)+9*damp);
  }
}
