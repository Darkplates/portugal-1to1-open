import { ARCH, BF, ROOF, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';

const north = new Set([STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.BEIRA_GRANITE,
  STYLE.BEIRA_SCHIST, STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN, STYLE.CENTRO_LITORAL,
  STYLE.AVEIRO_NOUVEAU, STYLE.COIMBRA]);
const hip = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO, STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN,
  STYLE.ALENTEJO_WHITE, STYLE.EVORA_HISTORIC, STYLE.BELEM]);
const protectedFlags = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;

// Only re-profile small estimated house plans. Retain the source rise, contour,
// ridge direction and all specialised roofs, including courtyard systems.
export function flightShape(b, shape, style) {
  if (!b.caop || b.landmark || b.flags & protectedFlags || !(b.flags & BF.HEIGHT_ESTIMATED) ||
      b.minHeight > .02 || b.levels > 5 || b.archetype > ARCH.TERRACED_HOUSE ||
      b.archetype === ARCH.CONTEMPORARY || b.archetype === ARCH.TOWER ||
      (shape !== ROOF.GABLED && shape !== ROOF.HIPPED) || b.roofDirection >= 0 ||
      b.tags?.['roof:shape'] || b.tags?.['roof:height'] || b.tags?.['roof:direction'] ||
      b.tags?.['roof:orientation'] || b.userData?.synthetic) return shape;
  const choice = hash32(b.seed ?? b.id, 0x68697073) % 100;
  const urban = hip.has(style) || b.caop.municipalityCode === '1106';
  if (urban) return choice < 84 ? ROOF.HIPPED : ROOF.GABLED;
  if (north.has(style) && style !== STYLE.PORTO_HISTORIC)
    return choice < 78 ? ROOF.GABLED : ROOF.HIPPED;
  return shape;
}

const oldClay = [0x9e5035,0xbf6d45,0x964731,0xb35b39,0xd18c60,0xa65d47];
const newClay = [0xcf6435,0xaf4226,0xdf7841,0xc35329,0xd98852,0xb14b30];
const tiles = /^(tiles?|roof_tiles|clay|terracotta|ceramic|ceramic_tiles|marselha|marseille|lusa)$/i;

export function flightFinish(b,g) {
  const f=g.finish, tags=b.tags ?? {};
  if ((!b.caop && !b.userData?.synthetic) || b.landmark || b.flags & protectedFlags || b.structureKind ||
      f.arch > ARCH.TERRACED_HOUSE || f.utility || f.slate || f.roof?.covering==='thatch' ||
      tags['roof:colour'] || tags['roof:color'] || b.roofColor >= 0) return;
  const seed=hash32(f.rawSeed,0x74656c68);
  if (!g.pitch) {
    if (b.caop && g.roofShape===ROOF.FLAT && b.levels<=3 && !tags['roof:material'] &&
        (['0810','0814'].includes(b.caop.municipalityCode) || /^(Olhão|Tavira)$/.test(b.caop.municipality)))
      f.terracePaving=[0xf6efda,0xe3c39e,0xc77854,0xfdf6e3][seed&3];
    return;
  }
  const material=tags['roof:material'];
  if (material && !tiles.test(material) || ![ROOF.GABLED,ROOF.HIPPED,ROOF.MANSARD,
      ROOF.HALF_HIPPED,ROOF.PYRAMIDAL].includes(g.roofShape)) return;
  const year=parseInt(tags.start_date,10);
  const old=Number.isFinite(year) ? year<1980 :
    !!(b.flags & BF.HISTORIC || g.centre || f.town || b.appearanceEra==='1880-1930' ||
      b.appearanceEra==='1930-1960' || (seed>>>10)%100<37);
  f.clay=(old ? oldClay : newClay)[seed%6];
  const historicRoof=f.style===STYLE.LISBOA_BAIXA_CHIADO || f.style===STYLE.LISBOA_ALFAMA_MOURARIA ||
    f.style===STYLE.LISBOA_BAIRRO_ALTO || f.style===STYLE.PORTO_HISTORIC || g.centre;
  const lisbonSuburb=f.style===STYLE.LISBOA_AVENIDAS || f.style===STYLE.LISBOA_MODERN;
  f.marseille=/^(marseille|marselha)$/i.test(material) ||
    (!historicRoof && !/^lusa$/i.test(material) && (lisbonSuburb || (seed>>>17)%100 < 36));
  f.wet=north.has(f.style);
  f.flight=true;
}

// Store the slope length (5 cm steps) and distance from the eave in the
// unused negative UV range. Decoding before interpolation keeps the ridge
// continuous across triangulated planes without adding an attribute.
export function slopeUV(h,eave,top,slope,nz,wet) {
  const span=(top-eave)/slope;
  const band=Math.round(span*20)*2+Number(wet && nz<-.12);
  return -4096-64*band-(h-eave)/slope-1;
}

export const slopeVertex = `
  vSlopeSpan = 0.0;
  if (uv.y < -4096.0 && aRoofDetail < 128.0) {
    float band = floor((-uv.y-4096.0)/64.0);
    vSlopeSpan = floor(band*.5)*.05*(mod(band,2.0)>.5 ? -1.0 : 1.0);
    vBldRoofUV.y = uv.y+4097.0+band*64.0;
  }
`;

export const slopePaint = `
  if (vSlopeSpan != 0.0) {
    float px = clamp(bldRoofFootprint.y, .015, 1.1);
    float along = -vBldRoofUV.y;
    float ridge = abs(vSlopeSpan)-along;
    float cap = 1.0-smoothstep(.115-.5*px,.195+.5*px,ridge);
    float lip = 1.0-smoothstep(.12-.5*px,.22+.5*px,along);
    float shade = 1.0-smoothstep(.26-.5*px,.38+.5*px,ridge);
    float keep = 1.0-smoothstep(.32,1.1,px);
    vec3 clay = diffuseColor.rgb;
    clay *= 1.0 + keep*(.79*cap-.36*shade-.54*lip);
    diffuseColor.rgb = clay;
  }
`;
