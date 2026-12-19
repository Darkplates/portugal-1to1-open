import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { modernVernacularEra } from '../../shared/style-data.js';
import { TOWN_SASH_FINISH } from './appearance.js';
import { tesouraRoof } from './roofs.js';
import { terraceFixture } from './vernacular-details.js';

// Family 15 owns the island finishes. Its low four bits are the older
// island codes. The town treatment uses the next three bits.
export const SOUTHERN_TOWN = 16;
const ISLAND_FAMILY = 15 << 10;
const OLHAO = 32, TAVIRA = 64, LAGOS = 96;
const madeiraClay = [0xaa5339, 0xbc6745, 0xa65536, 0xbb7350, 0xc07b53, 0xb16242];
const taviraClay = [0xa65a3b, 0xb66b46, 0x9f4d36, 0xb5704b];
const domestic = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.DETACHED_HOUSE,
  ARCH.TERRACED_HOUSE, ARCH.RURAL_HOUSE]);
const protectedFlags = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const clay = /^(tiles?|roof_tiles|clay|terracotta|ceramic|ceramic_tiles|marselha|marseille|lusa)$/i;

const districts = [
  [ZONE.MADEIRA, '3103', STYLE.MADEIRA, 0, -16.9182, 32.6558, 660],
  [ZONE.MADEIRA, '3102', STYLE.MADEIRA, 0, -16.9784, 32.6511, 455],
  [ZONE.MADEIRA, '3104', STYLE.MADEIRA, 0, -16.7671, 32.7193, 510],
  [ZONE.AZORES_E, '4203', STYLE.AZORES, 0, -25.6695, 37.7414, 670],
  [ZONE.AZORES_C, '4301', STYLE.AZORES, 0, -27.2194, 38.6555, 535],
  [ZONE.AZORES_C, '4701', STYLE.AZORES, 0, -28.6287, 38.5345, 485],
  [ZONE.MAINLAND, '0810', STYLE.ALGARVE, OLHAO, -7.8424, 37.0253, 420],
  [ZONE.MAINLAND, '0814', STYLE.ALGARVE, TAVIRA, -7.6505, 37.1263, 335],
  [ZONE.MAINLAND, '0807', STYLE.ALGARVE, LAGOS, -8.6741, 37.1017, 320],
].map(([zone, code, style, kind, lon, lat, radius]) => {
  const [e, n] = project(zone, lon, lat);
  return { zone, code, style, kind, e, n, radius };
});

function authoredRoof(b) {
  const t = b.tags ?? {};
  return b.roofColor >= 0 || t['roof:color'] || t['roof:colour'] ||
    t['roof:shape'] || t['roof:height'] || t['roof:direction'] || t['roof:orientation'] ||
    t['roof:material'] || t['roof:levels'];
}

export function southernTowns(tile, opts, buildingCount) {
  if (opts.southernTowns === false || opts.quality !== 'high' && opts.quality !== 'medium') return;
  const { originX, originY, size } = tile;
  const nearby = districts.filter(({zone,e,n,radius}) => zone === tile.zone &&
    e + radius >= originX && e - radius <= originX + size &&
    n + radius >= originY && n - radius <= originY + size)
    .map(district => ({ ...district, roofscape:district.kind === OLHAO && opts.olhaoRoofscape !== false }));
  if (!nearby.length) return;
  let roofBudget = Math.min(360, Math.floor(buildingCount * (opts.quality === 'high' ? .48 : .24)));
  return {
    find(b, ring, area, ground, base, min, era) {
      const tags = b.tags ?? {};
      if ((!domestic.has(b.archetype) && b.archetype !== ARCH.MODERN_APARTMENT) ||
          b.flags & protectedFlags || b.landmark || b.userData?.synthetic || b.facadeArchetype !== undefined ||
          b.structureKind || min > .02 || b.levels < 1 || b.levels > 4 || !(area >= 12 && area <= 400) ||
          modernVernacularEra(era) || modernVernacularEra(b.appearanceEra) || parseInt(tags.start_date,10) >= 1960 ||
          b.material > MAT.AUTO && b.material !== MAT.PLASTER ||
          tags['building:material'] && !/^(plaster|render|whitewash|stucco)$/i.test(tags['building:material']) ||
          tags.amenity || tags.office || /imp[e\u00e9]rio\b/i.test(b.name || tags.name || '') ||
          tags.building && !/^(yes|house|residential|detached|terrace|farm|villa|cottage|apartments)$/.test(tags.building))
        return;
      const x = originX + ring.reduce((sum,p) => sum + p[0],0) / ring.length;
      const y = originY + ring.reduce((sum,p) => sum + p[1],0) / ring.length;
      const district = nearby.find(({style,code,e,n,radius}) => b.style === style &&
        (!b.caop?.municipalityCode || b.caop.municipalityCode === code) && (x-e)**2 + (y-n)**2 <= radius**2);
      if (!district) return;
      // Some low houses on Madeira's cut slopes are coded as apartments.
      // The measured footprint, floor count and slope constrain that case.
      const terrace = district.style === STYLE.MADEIRA && ground - base >= .72 && b.levels <= 3 &&
        area <= 235 && !(b.flags & BF.HAS_SHOPS) && !tags.shop && !tags.office;
      if (b.archetype === ARCH.MODERN_APARTMENT && !terrace) return;
      return district;
    },
    shape(district, building, shape, area) {
      if (district?.roofscape && shape === ROOF.HIPPED && area <= 220 &&
          building.levels <= 2 && building.roofDirection < 0 && building.flags & BF.HEIGHT_ESTIMATED &&
          !authoredRoof(building)) return ROOF.FLAT;
      return shape;
    },
    pitch(district, building, ring, pitch, shape, eave, rise) {
      if (district?.kind !== TAVIRA || !pitch || pitch.rooms || shape !== ROOF.HIPPED || rise < 1.05 ||
          roofBudget < 8 || !(building.flags & BF.HEIGHT_ESTIMATED) || authoredRoof(building)) return pitch;
      // Subdivide compact, nearly rectangular hips at their surveyed eave
      // and ridge. Retain the original hip if the fitter cannot seat them.
      const rooms = tesouraRoof(ring, building.roofDirection, eave, rise, false, 6.8);
      if (!rooms) return pitch;
      const count = roof => roof.faces.reduce((sum,face) => sum + face.length - 2,0);
      const extra = Math.max(0, count(rooms) - count(pitch) + 2*(ring.length - pitch.walls.length));
      if (extra > roofBudget) return pitch;
      roofBudget -= extra;
      return rooms;
    },
  };
}

export function finishSouthernTown(b, g) {
  const { southern, finish:f, pitch, roofShape } = g;
  if (!southern || f.key !== 'bld.facade') return;
  if (f.variant && f.variant !== 'olhao-terrace' && f.variant !== 'sao-miguel-chimney') return;
  const tags = b.tags ?? {};
  const [,,motif,placement] = f.appearance;
  const family = motif & 15360;
  const mappedPaint = f.explicitColor || tags['building:colour'] || tags['building:color'] || tags.colour || tags.color;
  if (!mappedPaint && !placement && (!(motif & 16383) || family === ISLAND_FAMILY) && f.material === MAT.PLASTER &&
      !f.modern && !f.village && !f.utility && !f.porto) {
    f.appearance[2] = motif | ISLAND_FAMILY | SOUTHERN_TOWN | southern.kind;
    if (southern.style !== STYLE.ALGARVE || southern.kind === LAGOS)
      f.appearance[1] |= TOWN_SASH_FINISH;
  }
  if (b.roofColor >= 0 || tags['roof:color'] || tags['roof:colour'] ||
      tags['roof:material'] && !clay.test(tags['roof:material']) || f.slate || f.roof?.covering === 'thatch') return;
  const seed = hash32(f.rawSeed, 0x636f7273);
  if (southern.style === STYLE.MADEIRA && pitch && roofShape === ROOF.HIPPED && !tags['roof:material']) {
    f.clay = madeiraClay[seed % madeiraClay.length];
  } else if (southern.kind === TAVIRA && pitch?.rooms && !tags['roof:material']) {
    f.clay = taviraClay[seed % taviraClay.length];
  } else if (southern.kind === OLHAO && roofShape === ROOF.FLAT && !authoredRoof(b)) {
    f.terracePaving = [0xf3e7d0, 0xe9d2b2, 0xd8956e, 0xece1cb][seed & 3];
    f.olhaoRoofscape = southern.roofscape;
    f.olhaoMirante = f.variant === 'olhao-terrace' ||
      f.olhaoRoofscape && g.area >= 55 && g.area <= 220 && b.levels <= 3 && seed % 100 < 6;
  }
}

export function olhaoMirante(mesh, ring, deck, trim, box, face, upperDeck = false) {
  const site = terraceFixture(ring, 1.68, 2.22);
  if (!site) return false;
  const { x, y, ux, uy } = site;
  const at = (u, n, h) => [x + ux*u + uy*n, y + uy*u - ux*n, deck + h];
  const wall = 0xf0e8d5;
  box(mesh,x,y,deck-.02,ux,uy,2.14,1.60,1.84,wall);
  // A timber access door and a shadowed lintel mark the stair headhouse.
  face(mesh,[at(-.63,.835,.01),at(.16,.835,.01),at(.16,.835,1.60),at(-.63,.835,1.60)],0x475c59);
  face(mesh,[at(-.69,.845,1.60),at(.22,.845,1.60),at(.22,.845,1.72),at(-.69,.845,1.72)],trim);
  for (const sign of [-1,1]) {
    box(mesh,x-uy*sign*.745,y+ux*sign*.745,deck+1.81,ux,uy,2.14,.11,.44,wall);
    box(mesh,x+ux*sign*1.015,y+uy*sign*1.015,deck+1.81,ux,uy,.11,1.38,.44,wall);
  }
  if (upperDeck) {
    // A compact contramirante leaves the door and the lower parapet visible.
    // Seat it behind the stair opening, inside the headhouse footprint.
    const tx = x + uy * -.24, ty = y - ux * -.24;
    box(mesh,tx,ty,deck+1.83,ux,uy,1.27,.83,.72,wall);
    box(mesh,tx,ty,deck+2.55,ux,uy,1.40,.95,.12,trim);
  }
  return true;
}

export const southernTownGLSL = {
  paint: `
  int southernTown = family == 15 && (motifWord & ${SOUTHERN_TOWN}) != 0 ? 1 + ((motifWord >> 5) & 3) : 0;
  bool basaltTown = southernTown == 1;
  bool madeiraTown = basaltTown && style == ${STYLE.MADEIRA};
  vec3 townStone = madeiraTown ? vec3(.075,.070,.064) : vec3(.038,.040,.043);
  if (basaltTown) {
    // Keep the existing graded plinth and the bands below the eaves.
    float base = islandHome == 5 || vBldSurface.x >= 64. ? .96 :
      islandHome > 0 ? (islandStreet ? .47 : .628) : street.x*1.1;
    float field = bldLess(base + .105,abovePavement,pavementPx) *
      bldLess(v,roofline-.35,footprint.y);
    float course = v/.34;
    float joint = bldPeriodicLine(course,.040,footprint.y/.34);
    float longStone = bldPeriodicLine(course*.5-.25,.25,footprint.y/.68);
    float pierWidth = (madeiraTown ? .275 : .225) + (madeiraTown ? .19 : .10)*longStone;
    // The Azorean frontage grid also divides mapped rows into plots.
    // Carry the basalt pilasters through those plot boundaries.
    float stoneEdge = madeiraTown ? buildingEdge : edge;
    float pier = bldLess(stoneEdge,min(buildingWidth*.15,pierWidth),footprint.x) *
      bldLess(1.7,buildingWidth,footprint.x);
    float ashlar = .91+.16*bldHash(vec2(floor(course),seed))+.56*joint;
    float wash = bldVisibility(max(footprint.x,footprint.y)) *
      sin(u*1.34+seed*19.)*sin(v*1.92-u*.38);
    vec3 lime = madeiraTown ? vec3(.954,.930,.872) : vec3(.971,.962,.922);
    // The soft original colour retains a share of Angra's painted frontage.
    lime = mix(lime,paint,style==${STYLE.AZORES} && angra ? .34 : .16);
    paint = mix(paint,mix(lime*(.94+.06*seed+.018*wash),townStone*ashlar,pier),field);
  } else if (southernTown >= 2) {
    float crest = roofline-v;
    float band = southernTown == 2 ? .23 : .32;
    float moulding = bldLine(crest-band,.042,footprint.y);
    float shadow = bldLine(crest-band-.083,.021,footprint.y);
    float faceLight = bldLine(crest-band+.048,.024,footprint.y);
    paint = mix(paint,trim,moulding*.63);
    paint *= 1.-.33*shadow;
    paint = mix(paint,vec3(.951,.891,.766),faceLight*.42);
  }`,
  openings: `
  if (basaltTown && !shop) {
    surroundStone = townStone*(.90+.18*seed);
    float lintel = bldLine((center.y-halfSize.y)*baySize.y-.047,.031,footprint.y);
    surroundStone *= .94+.23*lintel;
    if (!entry) frame = madeiraTown ? vec3(.718,.671,.553) :
      mix(frame,vec3(.80,.79,.73),.24);
  } else if (southernTown == 4 && !shop) {
    // Lagos limestone jambs retain the current plinth and shop openings.
    surroundStone = mix(surroundStone,vec3(.507,.417,.289),.40);
  }`,
};
