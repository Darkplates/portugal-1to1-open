import { villageContext, VILLAGE, STREET } from './village-houses.js';
import { metroBeltWall, metroWallCode } from './metro-apartments.js';
import { islandBatch, gableMetres, MIGUEL, HILLSIDE, islandKind, ISLAND, SANTANA } from './island-houses.js';
import { finishSouthernTown, olhaoMirante, southernTowns } from './southern-towns.js';
import { finishInlandTown, inlandTownContext, removeInlandCeramics } from './inland-towns.js';
import { regionalFacadeRows, regionalRowPaint } from './regional-row-finishes.js';
import { domesticGranary, northWallFinish, roofscapeContext } from './regional-roofscapes.js';
import { openStairTriangles, openStoneStair, transmontanoStairs } from './exterior-stairs.js';
import { DECK, largeBatch } from './large-buildings.js';
import { frontageIndex, generation } from './modern-frontage.js';
import { BARROCAL } from './farmsteads.js';
import { dressHousing, FAMILY } from './coast-housing.js';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { corniceSeat, periodBatch } from './period-fronts.js';
import { northFabric, SHOWROOM } from './north-fabric.js';
import { houseBatch } from './house-details.js';
import { ledge, modernBatch } from './modern-blocks.js';
import { utilityBatch, utilityRoof, utilityWall } from './utility-archetypes.js';
import { buildingStyleProfile, floorHeights, hash32, roofOptionFor } from '../../shared/archetypes.js';
import { STYLE_PALETTES } from '../../shared/regions.js';
import { historicCentresNearTile, regionalChurchProfile, STYLE_VARIANTS } from '../../shared/style-data.js';
import { terrainSampler } from '../ground/terrain.js';
import { facesPlaza, townArcade } from './alentejo.js';
import { arcadeContext, planArcadeFrontages, recessedRing } from './arcades.js';
import { canopySupportPlanner } from './canopy-supports.js';
import { isSliver } from './sliver.js';
import { ANGRA_CANTARIA_FINISH, balconyType, facadeVariant, FACADE_DEPTH_BIAS, hasNorthernSlateRoof, industrialTileColor, islandFacadeProfile,
  ISLAND_MIN_HEIGHT_TOLERANCE, legacyRegionalVariant, NO_GROUND_ACCESS,
  profileRows, regionalChimney, ROOF_SURFACE, selectAzulejo, stripeFinish, townFacadeProfile, transmontanoStone,
  TOWN_BAY_FINISH, TOWN_SASH_FINISH, usesTesouraRoof, vernacularIslandProfile, wallMaterial, weightedIndex } from './appearance.js';
import { islandTownInTile } from './island-towns.js';
import { planBuildingInfill } from './infill.js';
import { SYNTHETIC_ATTRIBUTE } from './infill-metadata.js';
import { historicCentreAppearance, historicCentreLocation } from './historic-centres.js';
import { historicSlabPlan, historicStreetContext, STREET_PERIOD, STREET_PERIOD_SHIFT } from './historic-streets.js';
import { marineBuildingSupports } from './marine-support.js';
import { minhoEdges, onSobradoEdge } from './minho.js';
import { cleanRing, containsPoint, EPS, isConvex, signedArea, triangulateRings, validInsetRing } from './polygon.js';
import { FOOD_VENUE_FINISH, foodVenueMatcher } from './food-venues.js';
import { NIGHT_CURTAIN, nightBayCount } from './night-windows.js';
import { compactFacadeRoof, MID_WALL, midWallKind } from './mid-facade.js';
import { SUBURBAN_BAY_STRIDE, SUBURBAN_NORTH, SUBURBAN_PORTO, SUBURBAN_STYLE_STRIDE,
  regionalApartmentSurface, regionalSuburbanWord, suburbanSurface, isSuburbanStyle } from './suburban-surfaces.js';
import { emitSuburbanShop, MAX_SUBURBAN_SHOPS, suburbanShopIndex } from './suburban-commerce.js';
import { regionalHomeSurface } from './regional-homes.js';
import { belaVistaPaint, belaVistaRoof, belaVistaStoreys, belaVistaBayLayout, BELA_VISTA_AUTHORED, BELA_VISTA_COMPACT_AUTHORED, BELA_VISTA_COMPACT, BELA_VISTA_PROFILE } from './bela-vista.js';
import { RESIDENT_EARLY, RESIDENT_LATE, residentApartment, residentMembraneRepair, residentParapetDrips,
  residentAirConditioner, residentFlatPlans, residentRoofContrast, residentRoofEligible, residentRoofGeometry, residentRoofPlans } from './resident-roofs.js';
import { flatRoofDetail, roofCoping } from './flat-roofs.js';
import { northernTownContext } from './northern-towns.js';
import { partyWallIndex } from './party-walls.js';
import { facadePaint, facadePaintSource, hasWhitePaintComponent, roofPaint } from './paint.js';
import { mutedPortoColor, PARTY_WALL_SHIFT, PARTY_WALL_STEPS, PORTO_BALCONY, PORTO_BLOCK_FINISH, PORTO_WALL, portoBayCount, portoFrontages, portoHouse, portoRoofFixture } from './porto.js';
import { offsetContour, perimeterRoof, perimeterRoofEnabled, pitchedRoof, portoPitchedRoof, tesouraRoof } from './roofs.js';
import { emitNearRoof, nearRoofPlan } from './near-roofs.js';
import { ceramicCapTone, ceramicRoofCode, ceramicTrimCode, detailPitchedRoof, emitPitchedDetail, pitchedDetailPlan,
  placePitchedFixture } from './pitched-roof-detail.js';
import { roofSlopeCode, roofWeatherCode } from './roofscape.js';
import { compactVillageSlope, ordinaryVillageRoof, villageRoofFinish, villageRoofShape, VILLAGE_FIBRE_FINISH } from './village-roofs.js';
import { flightShape, flightFinish, slopeUV } from './roof-flight.js';
import { schistVillageFinish, schistVillagesNearTile, VILLAGE_SLATE_COLORS } from './schist-villages.js';
import { renderSettlementBuildings } from './settlement-vernacular.js';
import { quarterOffices } from './quarter-offices.js';
import { townRoads, townRoof } from './town-roofs.js';
import { exteriorRunClear, hearthWall, insideRoof, stoneStairSite, terraceFixture, wallPoint } from './vernacular-details.js';
import { emitFacadeRelief, facadeReliefContext, planFacadeRelief } from './facade-relief.js';
import { scale } from '../engine/quality-budgets.js';
import { streetGeometry } from './street-geometry.js';
import { wallClutterBatch } from './wall-clutter.js';
import { wallTrimBatch } from './wall-trim.js';
import { heroShellBatch } from './hero-shell.js';

const SKIP = BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const DEFAULT_ROOF = 0xaaa49a;
const MAX_REGIONAL_STACKS = 180;
const LINEAR_BYTES = Uint8Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return Math.round(255 * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4));
});
const facadeAttributes = {
  aStyle: [Uint8Array, 1], aArch: [Uint8Array, 1], aSeedGrade: [Uint16Array, 3],
  aFloorH: [Float32Array, 1], aGroundFloorH: [Float32Array, 1], aBayW: [Float32Array, 1],
  aColor: [Uint8Array, 3], aFlags: [Uint8Array, 1], aWallW: [Float32Array, 1],
  aFinish: [Uint8Array, 1], aRoofline: [Uint16Array, 1],
  aAppearance: [Uint16Array, 4],
  aLegacyPaint: [Uint8Array, 3],
};
const materialColors = {
  [MAT.GRANITE]: 0x969185, [MAT.SCHIST]: 0x716359, [MAT.LIMESTONE]: 0xd4c6a9,
  [MAT.BRICK]: 0xa66452, [MAT.CONCRETE]: 0xb5b0a7, [MAT.GLASS]: 0x71949e,
  [MAT.METAL]: 0x9e9d99, [MAT.WOOD]: 0xa98768, [MAT.BASALT]: 0x605958, [MAT.STONE]: 0xa29483,
};

function resize(array, length) {
  const result = new array.constructor(length);
  result.set(array);
  return result;
}

class Mesh {
  constructor(key, size, facades = false) {
    this.key = key;
    this.packed = key.endsWith('.far') || key === 'bld.roof.flat';
    this.positions = new Float32Array(size * 3);
    this.normals = this.packed ? new Int8Array(size * 3) : new Float32Array(size * 3);
    if (!this.packed) this.uvs = new Float32Array(size * 2);
    this.indices = new Uint32Array(size * 2);
    this.count = 0;
    this.indexCount = 0;
    if (facades) {
      this.attrs = Object.fromEntries(Object.entries(facadeAttributes).map(([name, [Type, itemSize]]) =>
        [name, { array: new Type(size * itemSize), itemSize }]));
    } else this.colors = new Uint8Array(size * 3);
    if (key === 'bld.roof.tile') this.roofDetail = new Uint8Array(size);
    if (key === 'bld.roof.tile' || key === 'bld.roof.flat' || key === 'bld.detail') this.roofFinish = new Uint16Array(size);
    if (key === 'bld.facade.far') {
      this.lightMetres = new Float32Array(size * 3);
      this.lightGrid = new Uint16Array(size * 4);
    }
  }

  reserve(vertices, indices) {
    if (this.count + vertices > this.positions.length / 3) {
      const size = Math.max(this.count + vertices, this.positions.length / 2);
      this.positions = resize(this.positions, size * 3);
      this.normals = resize(this.normals, size * 3);
      if (this.uvs) this.uvs = resize(this.uvs, size * 2);
      if (this.roofDetail) this.roofDetail = resize(this.roofDetail, size);
      if (this.roofFinish) this.roofFinish = resize(this.roofFinish, size);
      if (this.lightMetres) {
        this.lightMetres = resize(this.lightMetres, size * 3);
        this.lightGrid = resize(this.lightGrid, size * 4);
      }
      if (this.colors) this.colors = resize(this.colors, size * 3);
      else {
        for (const attr of Object.values(this.attrs)) attr.array = resize(attr.array, size * attr.itemSize);
      }
    }
    if (this.indexCount + indices > this.indices.length) {
      this.indices = resize(this.indices, Math.max(this.indexCount + indices, Math.ceil(this.indices.length * 1.5)));
    }
  }

  vertex(x, y, h, nx, ny, nz, u, v) {
    const i = this.count++;
    const k = i * 3;
    this.positions[k] = x; this.positions[k + 1] = h; this.positions[k + 2] = -y;
    if (this.packed) {
      this.normals[k] = Math.round(nx * 127);
      this.normals[k + 1] = Math.round(ny * 127);
      this.normals[k + 2] = Math.round(nz * 127);
    } else {
      this.normals[k] = nx; this.normals[k + 1] = ny; this.normals[k + 2] = nz;
      this.uvs[i * 2] = u; this.uvs[i * 2 + 1] = v;
    }
  }

  colorVertices(start, color, tone = 1) {
    const r = Math.min(255, Math.round(LINEAR_BYTES[(color >> 16) & 255] * tone));
    const g = Math.min(255, Math.round(LINEAR_BYTES[(color >> 8) & 255] * tone));
    const b = Math.min(255, Math.round(LINEAR_BYTES[color & 255] * tone));
    for (let k = start * 3; k < this.count * 3; k += 3) {
      this.colors[k] = r; this.colors[k + 1] = g; this.colors[k + 2] = b;
    }
  }

  facadeVertices(start, finish, width, leftGrade, rightGrade, groundAccess, depthBias, wallBits,
    historicStreet=finish.historicStreet ?? 0) {
    const { aStyle, aArch, aSeedGrade, aFloorH, aGroundFloorH, aBayW, aColor, aFlags, aWallW, aFinish, aRoofline,
      aAppearance, aLegacyPaint } = this.attrs;
    const seed = (finish.rawSeed >>> 8) & 65535;
    const flags = finish.flags | (groundAccess ? 0 : NO_GROUND_ACCESS);
    const roofline = Math.round(Math.max(-327.68, Math.min(983.02, finish.roofline)) * 50) + 16384;
    const row = finish.rowPaint;
    const appearance = row?.wall ? (finish.appearance[3] & 255) | row.wall : finish.appearance[3];
    const placement = (appearance | (row?.dressing ?? 0)) + wallBits + (depthBias ? FACADE_DEPTH_BIAS : 0);
    const suburban = finish.suburban;
    const rgb = finish.belaVista ?? suburban?.color ?? finish.regionalHomeSurface?.color;
    const red = row?.paint?.[0] ?? finish.red, green = row?.paint?.[1] ?? finish.green, blue = row?.paint?.[2] ?? finish.blue;
    const accent = rgb === undefined ? finish.legacyPaint :
      [LINEAR_BYTES[rgb >> 16],LINEAR_BYTES[rgb >> 8 & 255],LINEAR_BYTES[rgb & 255]];
    for (let i = start; i < this.count; i++) {
      const code = suburban ? suburban.mode + (this.normals[i*3+2] < -.35 ? SUBURBAN_NORTH : 0) :
        finish.regionalHomeSurface?.family ?? 0;
      aStyle.array[i] = finish.style + SUBURBAN_STYLE_STRIDE*code; aArch.array[i] = finish.arch;
      aSeedGrade.array[i * 3] = seed;
      aSeedGrade.array[i * 3 + 1] = leftGrade;
      aSeedGrade.array[i * 3 + 2] = rightGrade;
      aFloorH.array[i] = finish.floor; aGroundFloorH.array[i] = finish.ground; aBayW.array[i] = finish.bay;
      aColor.array[i * 3] = red; aColor.array[i * 3 + 1] = green; aColor.array[i * 3 + 2] = blue;
      aFlags.array[i] = flags; aWallW.array[i] = width; aFinish.array[i] = finish.material;
      aRoofline.array[i] = roofline;
      aAppearance.array[i * 4] = finish.appearance[0] | (finish.belaVista === undefined ? 0 : BELA_VISTA_PROFILE | (finish.belaVistaAuthored ? BELA_VISTA_AUTHORED : 0)) |
        (historicStreet << STREET_PERIOD_SHIFT);
      aAppearance.array[i * 4 + 1] = finish.appearance[1];
      aAppearance.array[i * 4 + 2] = row?.motif ?? finish.appearance[2];
      aAppearance.array[i * 4 + 3] = placement;
      aLegacyPaint.array[i * 3] = accent[0];
      aLegacyPaint.array[i * 3 + 1] = accent[1];
      aLegacyPaint.array[i * 3 + 2] = accent[2];
    }
  }

  farFacadeVertices(start, finish, width, ua, ub) {
    this.colorVertices(start, finish.belaVista ?? finish.suburban?.color ?? finish.regionalHomeSurface?.color ?? finish.color, finish.tone);
    const seed = (finish.rawSeed >>> 8) & 65535;
    const bays = width < 1.15 || finish.noLights ? 0 :
      Math.min(NIGHT_CURTAIN - 1, nightBayCount(width, finish.bay, finish.porto, finish.curtain));
    const grid = bays && finish.curtain ? bays | NIGHT_CURTAIN : bays;
    for (let i = start; i < this.count; i++) {
      const m = i * 3, g = i * 4;
      this.lightMetres[m] = i === start || i === start + 3 ? ua : ub;
      this.lightMetres[m + 1] = this.positions[m + 1] - finish.datum;
      // The compact stream uses the sign to carry the mixed-cladding subtype.
      this.lightMetres[m + 2] = finish.retailGlass ? -width : width;
      this.lightGrid[g] = seed;
      const suburban = finish.suburban;
      const north = this.normals[m+2] < -44;
      const code = finish.belaVista !== undefined ? (finish.belaVistaAuthored ? BELA_VISTA_COMPACT_AUTHORED : BELA_VISTA_COMPACT) : suburban?.family ? regionalSuburbanWord(suburban.family,north) :
        suburban ? suburban.mode + (suburban.porto ? SUBURBAN_PORTO : 0) + (north ? SUBURBAN_NORTH : 0) :
          finish.regionalHomeSurface?.family ?? 0;
      this.lightGrid[g + 1] = code && !finish.curtain && grid < SUBURBAN_BAY_STRIDE ?
        grid + SUBURBAN_BAY_STRIDE*code : grid;
      this.lightGrid[g + 2] = finish.lightTop;
      this.lightGrid[g + 3] = finish.lightHeights;
    }
  }

  tri(a, b, c) {
    this.indices[this.indexCount++] = a;
    this.indices[this.indexCount++] = b;
    this.indices[this.indexCount++] = c;
  }

  buffers() {
    const buffers = {
      key: this.key, positions: this.positions.slice(0, this.count * 3), normals: this.normals.slice(0, this.count * 3),
      indices: this.indices.slice(0, this.indexCount),
    };
    if (this.uvs) buffers.uvs = this.uvs.slice(0, this.count * 2);
    if (this.colors) buffers.colors = this.colors.slice(0, this.count * 3);
    else {
      for (const attr of Object.values(this.attrs)) attr.array = attr.array.slice(0, this.count * attr.itemSize);
      buffers.attrs = this.attrs;
    }
    if (this.roofDetail) {
      buffers.attrs = { aRoofDetail: { array: this.roofDetail.slice(0, this.count), itemSize: 1 } };
    }
    if (this.roofFinish) {
      (buffers.attrs ??= {}).aRoofFinish = { array: this.roofFinish.slice(0, this.count), itemSize: 1 };
    }
    if (this.lightMetres) buffers.attrs = {
      aBldLightMetres: { array: this.lightMetres.slice(0, this.count * 3), itemSize: 3 },
      aBldLightGrid: { array: this.lightGrid.slice(0, this.count * 4), itemSize: 4 },
    };
    if (this.syntheticRanges) {
      const Type = this.syntheticRanges.at(-1).id > 255 ? Uint16Array : Uint8Array;
      const array = new Type(this.count);
      for (const { start, end, id } of this.syntheticRanges) array.fill(id, start, end);
      (buffers.attrs ??= {})[SYNTHETIC_ATTRIBUTE] = { array, itemSize: 1 };
      buffers.userData = { synthetic: true };
      buffers.stats = { syntheticBuildings: this.syntheticRanges.length };
    }
    return buffers;
  }
}

function picked(colors, seed) {
  return colors[seed % colors.length];
}

function weightedColor(colors, seed) {
  return colors[weightedIndex(colors, seed)][0];
}

function validColor(value) {
  return Number.isInteger(value) && value >= 0 && value <= 0xffffff;
}

function setFacadeFloors(finish, building, area, eave, ground, profile = finish.profile) {
  const storeys = floorHeights(finish.arch, finish.style, area, finish.rawSeed, profile);
  const levels = building.levels > 0 ? building.levels : 1;
  const nominal = storeys.ground + (levels - 1) * storeys.floor;
  const scale = finish.porto && eave - ground > 0 ? Math.max(.15, (eave - ground) / nominal) :
    Math.min(1.7, Math.max(.60, (eave - ground) / nominal));
  finish.floor = storeys.floor * scale;
  finish.ground = storeys.ground * scale;
  finish.roofline = eave - ground;
  return finish;
}

function farFacade(finish, building, profile, arch, material, area, eave, ground, randomUnit) {
  finish.arch = arch;
  finish.suburbanSubstrate = material;
  finish.protectedCeramic = arch === ARCH.MODERN_APARTMENT && material === MAT.PLASTER &&
    selectAzulejo(profile,finish.rawSeed,building.material ?? MAT.AUTO,arch)[1] !== 0;
  finish.datum = ground;
  finish.curtain = material === MAT.GLASS;
  finish.retailGlass = finish.curtain && arch === ARCH.RETAIL_BOX;
  finish.noLights = arch === ARCH.ROOF_ONLY || arch === ARCH.RUIN || arch === ARCH.FORTIFICATION;
  finish.midWall = midWallKind(material, arch);
  if (arch === ARCH.MODERN_APARTMENT)
    finish.residentVintage = generation(building,{style:finish.style,seed:randomUnit,profile,arch});
  finish.bay = profile.bays.width * (profile.bays.rhythm === 'irregular' ? .87 + randomUnit * .28 : 1);
  setFacadeFloors(finish, building, area, eave, ground, profile);
  return finish;
}

const northernApartmentPaint = [
  [0xe8dec9, 3], [0xe7e2d7, 3], [0xded7c7, 2], [0xe5d2bd, 2], [0xe0d5ce, 1],
];

export function isNorthernRenderedApartment(building, style) {
  if (style !== STYLE.BEIRA_GRANITE && style !== STYLE.MINHO_GRANITE && style !== STYLE.TRAS_OS_MONTES) return false;
  const arch = building.archetype;
  const painted = building.material === undefined || building.material === MAT.AUTO || building.material === MAT.PLASTER;
  const material = building.tags?.['building:material']?.toLowerCase();
  return painted && !['stone', 'granite', 'ashlar', 'schist'].includes(material) &&
    (arch === ARCH.MODERN_APARTMENT || arch === ARCH.GENERIC || arch === ARCH.HISTORIC_TOWNHOUSE) &&
    (building.levels >= 5 || !(building.levels > 0) && building.height >= 15);
}

function visualStyle(building, tile, ring, area, eave, ground, detail, islandDistrict, centre, regional, schist) {
  const arch = building.facadeArchetype ?? centre?.arch ?? building.archetype ?? ARCH.GENERIC;
  const style = STYLE_PALETTES[building.style] ? building.style : STYLE.DEFAULT;
  const palette = STYLE_PALETTES[style];
  const seed = Number.isFinite(building.seed) ? building.seed >>> 0 : hash32(building.id ?? 0);
  const randomUnit = ((seed >>> 8) & 65535) / 65536;
  const explicitColor = validColor(building.facadeColor);
  const source = explicitColor ? facadePaintSource(building.facadeColor, building.id,
    building.tags?.['building:colour'] ?? building.tags?.colour) : undefined;
  const taggedMaterial = hasWhitePaintComponent(source) && building.material !== MAT.AZULEJO
    ? MAT.PLASTER : building.material ?? MAT.AUTO;
  const worship = (arch === ARCH.CHURCH || arch === ARCH.CHAPEL) && !regional.variant && regionalChurchProfile(arch, style);
  let material = taggedMaterial;
  if (material === MAT.AUTO) {
    if (arch === ARCH.CONTEMPORARY || arch === ARCH.TOWER) {
      material = regional.town ? MAT.PLASTER : seed % 5 < 3 ? MAT.GLASS : MAT.CONCRETE;
    } else if (arch === ARCH.GREENHOUSE) material = MAT.GLASS;
    else if (arch === ARCH.INDUSTRIAL_SHED) material = MAT.METAL;
    else if (worship) material = MAT.PLASTER;
    else if (arch === ARCH.CHAPEL && (palette.facadeTreatment === 'granite' ||
        style === STYLE.PORTO_HISTORIC || style === STYLE.TRAS_OS_MONTES)) material = MAT.GRANITE;
    else if (arch === ARCH.CHURCH || arch === ARCH.PALACE || arch === ARCH.FORTIFICATION) {
      material = style === STYLE.MADEIRA || style === STYLE.AZORES ? MAT.BASALT :
        palette.facadeTreatment === 'granite' || style === STYLE.PORTO_HISTORIC || style === STYLE.TRAS_OS_MONTES
          ? MAT.GRANITE :
        palette.facadeTreatment === 'schist' ? MAT.SCHIST : MAT.LIMESTONE;
    } else if (palette.facadeTreatment === 'granite' && seed % 5 !== 0) material = MAT.GRANITE;
    else if (palette.facadeTreatment === 'schist') material = MAT.SCHIST;
    else if (randomUnit < palette.azulejoProbability) material = MAT.AZULEJO;
    else material = MAT.PLASTER;
  }
  const regionalRender = isNorthernRenderedApartment(building, style);
  let legacyColor = explicitColor ? building.facadeColor :
    materialColors[material] ?? weightedColor(palette.facadeColors, seed);
  const { coded, era, variant: regionalVariant, roofShape: shape } = regional;
  const stone = !coded && style === STYLE.TRAS_OS_MONTES
    ? transmontanoStone(building, tile, ring, area, arch) : MAT.AUTO;
  const explicitVariant = regionalVariant;
  const islandProfile = (islandDistrict && islandFacadeProfile(building, tile, ring, arch, style, era, explicitVariant)) ??
    (building.facadeArchetype === undefined ? undefined : vernacularIslandProfile(style));
  const localVariant = regional.northern && !coded ? facadeVariant(building, tile, ring, area, arch, style) : undefined;
  const northern = localVariant ? undefined : regional.northern;
  const farTone = (.96 + .08 * randomUnit) / 1.04;
  const regionalSlate = (style === STYLE.TRAS_OS_MONTES || style === STYLE.MINHO_GRANITE || style === STYLE.BEIRA_GRANITE) &&
    hasNorthernSlateRoof(building, tile, ring, area, shape, era, seed);
  const legacyFar = detail === 0 && !coded && !explicitVariant && !worship && !regionalSlate && !islandProfile && !centre &&
    building.facadeArchetype === undefined && stone === MAT.AUTO && style !== STYLE.BEIRA_SCHIST && style !== STYLE.PORTO_HISTORIC;
  if (legacyFar && !northern) {
    const facadeArea = area || signedArea(ring);
    // Most legacy far facades need no variant lookup. Explicit paint is
    // sparse and must share the near path's palheiro exception.
    const renderStone = regionalRender && material === MAT.GRANITE;
    const color = explicitColor
      ? facadePaint(legacyColor, { source,
        variant: facadeVariant(building, tile, ring, facadeArea, arch, style) })
      : renderStone ? weightedColor(northernApartmentPaint, hash32(seed, 0x7061696e)) : legacyColor;
    const finish = { style, palette, rawSeed: seed, color, tone: farTone, key: 'bld.facade.far' };
    const profile = buildingStyleProfile(arch, style, era, explicitVariant);
    return farFacade(finish, building, profile, arch, renderStone ? MAT.PLASTER : material, facadeArea, eave, ground, randomUnit);
  }

  const legacyCeramic = material === MAT.AZULEJO && (!(islandProfile || centre) || taggedMaterial === MAT.AZULEJO);
  const variant = explicitVariant || (!coded && ((localVariant ?? facadeVariant(building, tile, ring, area, arch, style)) ||
    (stone === MAT.SCHIST ? 'montesinho-schist' : '')));
  if (explicitColor) legacyColor = facadePaint(legacyColor, { source, variant });
  const town = townFacadeProfile(building, tile, ring, arch, style, era, variant);
  const profile = schist?.profile ?? (worship || (islandProfile ?? (variant ? undefined : centre?.profile) ??
    town ?? northern?.profile ?? buildingStyleProfile(arch, style, era, variant)));
  const specializedStone = !worship && !variant &&
    (arch === ARCH.CHURCH || arch === ARCH.CHAPEL || arch === ARCH.PALACE || arch === ARCH.FORTIFICATION);
  if (taggedMaterial === MAT.AUTO && (material === MAT.PLASTER || material === MAT.AZULEJO ||
      material === MAT.GRANITE || material === MAT.SCHIST || material === MAT.LIMESTONE || material === MAT.BASALT) &&
      !specializedStone) {
    material = wallMaterial(profile.wall.finish);
  }
  const renderStone = regionalRender && material === MAT.GRANITE;
  if (renderStone) material = MAT.PLASTER;
  if (schist) material = MAT.SCHIST;
  const northernCeramic = northern && selectAzulejo(profile, seed,
    explicitColor && taggedMaterial === MAT.AUTO ? MAT.PLASTER : taggedMaterial, arch, northern.tileProbability);
  if (northernCeramic?.[0]) material = MAT.AZULEJO;
  const useProfileColor = schist || (taggedMaterial === MAT.AUTO && !specializedStone) ||
    profile.wall.finish === stripeFinish || material === MAT.AZULEJO || material === MAT.PLASTER;
  const tileColor = northernCeramic?.[0] && industrialTileColor(northernCeramic[0]);
  const paint = explicitColor ? legacyColor : tileColor ||
    (renderStone && material === MAT.PLASTER ? weightedColor(northernApartmentPaint, hash32(seed, 0x7061696e)) : undefined) ||
    (useProfileColor ? weightedColor(profile.wall.colors, hash32(seed, 0x7061696e)) : materialColors[material] ?? legacyColor);
  const porto = portoHouse(building, profile);
  const color = porto ? mutedPortoColor(paint) : paint;
  const roofProfile = northern ? buildingStyleProfile(arch, style, era, variant) : profile;
  const preferred = style === STYLE.BEIRA_SCHIST || variant === 'montesinho-schist' ? roofOptionFor(profile, seed) : null;
  const roof = legacyFar ? undefined :
    schist ? schist.roof : preferred?.shape === shape ? preferred : roofOptionFor(roofProfile, seed, shape);
  const inferredSlate = stone !== MAT.AUTO && shape === ROOF.GABLED && hash32(seed, 0x736c6174) % 100 < 60;
  const slate = schist ? schist.slate : roof?.covering === 'stone-slab' || inferredSlate || regionalSlate;
  if (detail === 0) {
    const finish = { style, palette, profile: legacyFar ? undefined : profile, roofProfile: legacyFar ? undefined : roofProfile,
      roof, slate, schist, porto, regionalProtectedVariant: variant, rawSeed: seed, color, tone: farTone, key: 'bld.facade.far' };
    return farFacade(finish, building, profile, arch, material, area || signedArea(ring), eave, ground, randomUnit);
  }
  const trimSeed = hash32(seed, 0x7472696d);
  const trim = weightedIndex(profile.trimColors, trimSeed);
  const frame = weightedIndex(profile.frameColors, hash32(seed, 0x6672616d));
  const shutter = weightedIndex(profile.shutters.colors, hash32(seed, 0x73687574));
  const balcony = hash32(seed, 0x62616c63) / 4294967296 < profile.balcony.probability;
  const shutters = hash32(seed, 0x736c6174) / 4294967296 < profile.shutters.probability;
  // Keep the new detailing in the existing facade stream. In particular,
  // Baixa, Alfama and the original Porto frontage rules keep their profiles.
  const sash = !porto && (islandProfile || centre || regional.town || northern) &&
    (arch !== ARCH.ROOF_ONLY && arch !== ARCH.FORTIFICATION && arch !== ARCH.RUIN);
  const angra = islandProfile && tile.zone === ZONE.AZORES_C && style === STYLE.AZORES;
  const townBays = centre?.bays || sash && (arch === ARCH.HISTORIC_TOWNHOUSE || arch === ARCH.TERRACED_HOUSE ||
    arch === ARCH.DETACHED_HOUSE || arch === ARCH.GENERIC);
  const appearanceBits = trim | (frame << 2) | (shutter << 4) | (Number(balcony) << 6) |
    (sash ? TOWN_SASH_FINISH : 0) | (townBays ? TOWN_BAY_FINISH : 0) |
    (angra ? ANGRA_CANTARIA_FINISH : 0) |
    (Number(shutters) << 7) | (Number(legacyCeramic) << 8);
  const [motif, placement] = northernCeramic || selectAzulejo(profile, seed, taggedMaterial, arch);
  return setFacadeFloors({
    arch, style, profile, material, seed: randomUnit, rawSeed: seed,
    flags: (building.flags ?? 0) | (centre && arch === ARCH.HISTORIC_TOWNHOUSE ? BF.HISTORIC : 0) |
      (centre?.height !== undefined ? BF.HEIGHT_ESTIMATED : 0),
    appearance: [profileRows.get(profile), appearanceBits, motif, placement],
    roof, roofProfile, slate, schist, variant, balcony, porto, town: profile.decoration.includes('alentejo-town'), color, explicitColor,
    coastalTown: northern?.coastal,
    trim: profile.trimColors[trim][0],
    roofTrim: northern ? roofProfile.trimColors[weightedIndex(roofProfile.trimColors, trimSeed)][0] : undefined,
    red: LINEAR_BYTES[(color >> 16) & 255],
    green: LINEAR_BYTES[(color >> 8) & 255],
    blue: LINEAR_BYTES[color & 255],
    legacyPaint: [LINEAR_BYTES[(legacyColor >> 16) & 255], LINEAR_BYTES[(legacyColor >> 8) & 255], LINEAR_BYTES[legacyColor & 255]],
    bay: profile.bays.width * (profile.bays.rhythm === 'irregular' ? .87 + randomUnit * .28 : 1),
    key: material === MAT.GLASS ? 'bld.glass' : 'bld.facade',
  }, building, area, eave, ground);
}

function gradeWord(value, ground, bottom) {
  return Math.round(Math.max(-327.68, Math.min(327.67, Math.max(bottom, value) - ground)) * 100) + 32768;
}

function edgePointKey(x, y) {
  return `${Math.round(x * 100)},${Math.round(y * 100)}`;
}

function wallPriority(building) {
  const { flags, height, archetype } = building;
  if (flags & SKIP || archetype === ARCH.ROOF_ONLY || !Number.isFinite(height) || height <= 0) return -1;
  // Keep the measured-height preference. At equal provenance, a mapped part
  // supplies the facade where its outline shares the same frontage.
  return ((flags & BF.HEIGHT_ESTIMATED) ? 0 : 2) + ((flags & BF.PART) ? 1 : 0);
}

function preferredWallEdges(buildings, minHeightTolerance, ringFor) {
  let lowest = 4, highest = -1;
  for (const building of buildings) {
    const priority = wallPriority(building);
    if (priority < 0) continue;
    lowest = Math.min(lowest, priority);
    highest = Math.max(highest, priority);
  }
  if (lowest >= highest) return undefined;

  const edges = new Map();
  for (const building of buildings) {
    const priority = wallPriority(building);
    if (priority <= lowest) continue;
    const ring = ringFor ? ringFor(building) : cleanRing(building.ring);
    if (!ring) continue;
    const ground = Number.isFinite(building.groundZ) ? building.groundZ : Number.isFinite(building.baseZ) ? building.baseZ : 0;
    const base = Number.isFinite(building.baseZ) ? building.baseZ : ground;
    const bottom = building.minHeight > minHeightTolerance ? ground + building.minHeight : Math.min(ground, base) - .5;
    const top = ground + building.height - Math.max(0, building.roofHeight || 0);
    if (top <= bottom) continue;
    for (let i = 0; i < ring.length; i++) {
      const start = ring[i];
      const end = ring[(i + 1) % ring.length];
      const a = edgePointKey(start[0], start[1]), b = edgePointKey(end[0], end[1]);
      let ends = edges.get(a);
      if (!ends) edges.set(a, ends = new Map());
      const ranges = ends.get(b);
      if (ranges) ranges.push(bottom, top, priority);
      else ends.set(b, [bottom, top, priority]);
    }
  }
  return { edges, highest };
}

function overlapsPreferredWall(edges, priority, a, endX, endY, bottom, top) {
  if (!edges) return false;
  const ranges = edges.get(edgePointKey(a[0], a[1]))?.get(edgePointKey(endX, endY));
  if (!ranges) return false;
  for (let i = 0; i < ranges.length; i += 3) {
    if (ranges[i + 2] > priority && Math.min(top, ranges[i + 1]) - Math.max(bottom, ranges[i]) > .05) return true;
  }
  return false;
}

function portoPlotFinish(finish, front, ground) {
  const { plot } = front;
  const appearance = [...finish.appearance];
  if (front.block) appearance[1] |= PORTO_BLOCK_FINISH;
  if (!plot) return { ...finish, appearance };
  const { seed, index } = plot;
  const colors = finish.profile.wall.colors;
  let color = colors[(seed % colors.length + index) % colors.length][0];
  if (finish.explicitColor || (finish.material !== MAT.PLASTER && finish.material !== MAT.AZULEJO)) {
    // finish.color already includes the mapped paint gamut. Apply plot
    // variation to that colour so adjacent runs keep their shared hue.
    const tone = [.88, .95, 1][(seed % 3 + index) % 3];
    const channel = shift => Math.round(((finish.color >> shift) & 255) * tone);
    color = (channel(16) << 16) | (channel(8) << 8) | channel(0);
  }
  color = mutedPortoColor(color);
  const drop = [.10, .45, .82, 1.06][((seed >>> 8) + index) % 4];
  const roofline = finish.roofline - Math.min(drop, Math.max(0, finish.roofline * .10));
  const scale = finish.roofline > 0 ? roofline / finish.roofline : 1;
  const floor = finish.floor * scale, groundFloor = finish.ground * scale;
  front.sill = ground + groundFloor + PORTO_BALCONY.sill * floor;
  if (front.sill - front.grade <= 1.85) front.bits &= ~PORTO_WALL.balcony;
  return { ...finish, appearance, roofline, floor, ground: groundFloor,
    red: LINEAR_BYTES[(color >> 16) & 255], green: LINEAR_BYTES[(color >> 8) & 255], blue: LINEAR_BYTES[color & 255] };
}

function portoWallRing(edges, roofWalls, heightAt, eave, finish, ground) {
  const points = [];
  let roofIndex = 0;
  for (const edge of edges) {
    const { a, ux, uy, spans } = edge;
    if (roofWalls) roofIndex++; // The first roof vertex is the original corner.
    for (const [i, front] of spans.entries()) {
      const { from, len } = front;
      const end = spans[i + 1]?.from ?? edge.len;
      const x = a[0] + ux * from, y = a[1] + uy * from;
      if (front.block) front.finish = portoPlotFinish(finish, front, ground);
      points.push([x, y, heightAt?.([x, y]) ?? eave, 0, len, front]);
      // Keep every roof plane break between plot boundaries, with UVs local to the plot.
      while (roofWalls?.[roofIndex]?.[3] > 0 && roofWalls[roofIndex][3] < end - EPS) {
        const [rx, ry, rh, distance] = roofWalls[roofIndex++];
        if (distance > from + EPS) points.push([rx, ry, rh, distance - from, len, front]);
      }
    }
    while (roofWalls?.[roofIndex]?.[3] > 0) roofIndex++;
  }
  return points;
}

function wallQuad(mesh, a, b, bottom, ha, hb, ground, nx, nz, ua, ub) {
  const start = mesh.count;
  mesh.reserve(4, 6);
  mesh.vertex(a[0], a[1], bottom, nx, 0, nz, ua, bottom - ground);
  mesh.vertex(b[0], b[1], bottom, nx, 0, nz, ub, bottom - ground);
  mesh.vertex(b[0], b[1], hb, nx, 0, nz, ub, hb - ground);
  mesh.vertex(a[0], a[1], ha, nx, 0, nz, ua, ha - ground);
  mesh.tri(start, start + 1, start + 2);
  mesh.tri(start, start + 2, start + 3);
  return start;
}

function walls(mesh, ring, bottom, top, ground, finish, sampleGround, groundAccess = false, preferredEdges, priority, arcadeAt,
  openFront, wallInset, relief, legacyRelief=false, clutterSink) {
  let leftGrade = 32768, rightGrade = 32768;
  let depthBias = false, wallBits = 0;
  const terreiro = openFront?.[0]?.kind === 'terreiro';
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    const ha = a[2] ?? top, hb = b[2] ?? top;
    const wallBase = (terreiro ? terreiroWallBase(openFront, a, b) :
      openFront?.find(front => onSobradoEdge(front, a, b))?.ceiling) ?? bottom;
    if (length <= EPS || Math.min(ha, hb) <= wallBase) continue;
    const ua = a[3] ?? 0, ub = ua + length;
    const nx = dy / length, nz = dx / length;
    const inset = wallInset?.(a, b, wallBase, Math.max(ha, hb), length) ?? 0;
    const left = inset ? [a[0] - nx * inset, a[1] + nz * inset] : a;
    const right = inset ? [b[0] - nx * inset, b[1] + nz * inset] : b;
    const start = wallQuad(mesh, left, right, wallBase, ha, hb, ground, nx, nz, ua, ub);
    if (mesh.attrs) {
      const width = a[4] ?? length;
      if (ua === 0 || i === 0) {
        const x = a[0], y = a[1];
        const endX = x + dx * width / length, endY = y + dy * width / length;
        // Pitched wall fragments share the endpoints of the original frontage.
        const ox = nx * .18, oy = -nz * .18;
        leftGrade = sampleGround ? gradeWord(sampleGround(x + ox, y + oy), ground, bottom) : 32768;
        rightGrade = sampleGround ? gradeWord(sampleGround(endX + ox, endY + oy), ground, bottom) : 32768;
        const front = a[5];
        depthBias = front
          ? overlapsPreferredWall(preferredEdges, priority, front.edge.a, ...front.edge.b, bottom, top)
          : overlapsPreferredWall(preferredEdges, priority, a, endX, endY, bottom, top);
        const cover = front?.cover - ground;
        const coverWord = cover > 0 && (front.bits & PORTO_WALL.frontage)
          ? Math.min(PARTY_WALL_STEPS, Math.ceil(cover / finish.roofline * PARTY_WALL_STEPS)) : 0;
        const bits = (front?.bits ?? 0) | (coverWord << PARTY_WALL_SHIFT);
        wallBits = finish.porto ? PORTO_WALL.house | (depthBias ? 0 : bits) :
          !depthBias && arcadeAt?.({ a, ux: nz, uy: nx, len: width }) ? PORTO_WALL.arcade : 0;
        if (front) front.occluded = depthBias;
      }
      const facade = a[5]?.finish ?? finish;
      const historicStreet = facade.historicBalcony && onSobradoEdge(facade.historicBalcony,a,b)
        ? STREET_PERIOD.projectedTimber : facade.historicStreet;
      mesh.facadeVertices(start, facade, width, leftGrade, rightGrade, groundAccess, depthBias, wallBits,historicStreet);
      if (finish.gable) gableMetres(mesh,start,finish);
      if (finish.estate && !depthBias)
        mesh.attrs.aFinish.array.fill(finish.belt+Number(!finish.modern && groundAccess && !!(finish.flags&BF.HAS_SHOPS)),start,mesh.count);
      if (finish.utility) mesh.attrs.aFinish.array.fill(finish.material | utilityWall(finish.utility, a, depthBias), start, mesh.count);
      if ((finish.modern || finish.house) && !depthBias && groundAccess) {
        const code = (finish.modern ?? finish.house)(a, ua, start, mesh.count);
        if (code) mesh.attrs.aFinish.array.fill(finish.belt ? code : finish.material | code, start, mesh.count);
      }
      if (finish.fabric && !finish.belt && !depthBias) {
        const front = finish.fabric <= SHOWROOM && finish.utility?.front && groundAccess;
        mesh.attrs.aFinish.array.fill(finish.fabric + Number(Boolean(front)), start, mesh.count);
      }
      if (finish.village && !depthBias) {
        const plan = finish.village;
        if (!ua) plan.street = plan.front && a[0] === plan.front.a[0] && a[1] === plan.front.a[1];
        if (plan.street) {
          plan.first ??= start;
          plan.end = mesh.count;
        }
        mesh.attrs.aFinish.array.fill(plan.street ? STREET : VILLAGE, start, mesh.count);
      }
      if ((finish.metro || finish.metroBelt) && groundAccess && !depthBias) {
        const {aAppearance, aFinish} = mesh.attrs;
        const offset = start * 4;
        const code = finish.metro ? metroWallCode : metroBeltWall;
        const word = code(finish.metro ?? finish.metroBelt, a, ua, aFinish.array[start],
          aAppearance.array[offset + 1], aAppearance.array[offset + 2], aAppearance.array[offset + 3]);
        for (let j = start; j < mesh.count; j++) {
          if (finish.metro) aAppearance.array[j * 4 + 2] = word;
          else aAppearance.array[j * 4 + 3] |= word;
        }
      }
      const trimmed = clutterSink && !depthBias &&
        clutterSink({ a:left, b:right, length, ha, hb, bottom:wallBase, ua, width, groundAccess, material:mesh.attrs.aFinish.array[start],
          motif:mesh.attrs.aAppearance.array[start*4+2], placement:mesh.attrs.aAppearance.array[start*4+3],
          leftGrade:(leftGrade-32768)*.01, rightGrade:(rightGrade-32768)*.01, wallBits }) === true;
      if (relief && !depthBias && (relief.windows || groundAccess && !inset &&
          (relief.streamed || ua === 0 && Math.abs(width-length) < .001) &&
          !(wallBits & PORTO_WALL.arcade))) {
        const wall = { a:left, b:right, length, ground, first:mesh.indexCount-6, bottom:wallBase-ground, ha:ha-ground,hb:hb-ground,
          nx,nz,leftGrade:(leftGrade-32768)*.01,rightGrade:(rightGrade-32768)*.01,wallBits,
          uvOrigin:ua,frontageWidth:width,groundAccess,trimmed,legacyRelief:
            legacyRelief && groundAccess && !inset && !(wallBits&PORTO_WALL.arcade),
          materialWord:mesh.attrs.aFinish.array[start],
          motifWord:mesh.attrs.aAppearance.array[start*4+2],placementWord:mesh.attrs.aAppearance.array[start*4+3] };
        relief.defer?.(mesh,start,wall,facade);
        const plan = relief.defer ? null : planFacadeRelief(facade,wall,relief);
        if (plan) {
          const before = mesh.indexCount;
          emitFacadeRelief(mesh,start,wall,plan);
          relief.triangles += (mesh.indexCount-before)/3;
        }
      }
    }
    else if (mesh.lightMetres) mesh.farFacadeVertices(start, finish, a[4] ?? length, ua, ub);
    else mesh.colorVertices(start, finish);
  }
}

// Infrastructure uses the plain vertex-colour batch at every LOD. In
// particular the distant facade shader would still light window grids.
function structureShell(mesh, geometry, building) {
  const { ring, holes, triangulation, bottom, ground } = geometry;
  const top = ground + building.height;
  const color = validColor(building.facadeColor) ? building.facadeColor :
    building.structureKind === 'chimney' ? 0xb98a70 : 0xe4ddca;
  const tank = bottom <= ground && building.structureKind === 'water_tower' && !holes.length && top - bottom > 8;
  const shoulder = tank ? top - Math.min(6, (top - bottom) * .22) : top;
  if (tank) {
    // Keep the surveyed perimeter at the tank and narrow the shaft.
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
    const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    const shaft = ring.map(([x, y]) => [cx + .82 * (x - cx), cy + .82 * (y - cy)]);
    walls(mesh, shaft, bottom, shoulder - .65, ground, color);
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      face(mesh, [[...shaft[i], shoulder - .65], [...shaft[j], shoulder - .65],
        [...ring[j], shoulder], [...ring[i], shoulder]], 0xbcb4a4);
    }
    walls(mesh, ring, shoulder, top - .35, ground, color);
    walls(mesh, ring, top - .35, top, ground, 0x918e85);
  } else {
    walls(mesh, ring, bottom, top, ground, color);
    for (const hole of holes) walls(mesh, hole, bottom, top, ground, color);
  }
  horizontal(mesh, triangulation, top, 0xbcb4a4);
  if (bottom > ground) horizontal(mesh, triangulation, bottom, color, true);
}

function horizontal(mesh, triangulation, h, color, down = false) {
  const { points, indices } = triangulation;
  const start = mesh.count;
  mesh.reserve(points.length, indices.length);
  for (const [x, y] of points) mesh.vertex(x, y, h, 0, down ? -1 : 1, 0, x, y);
  for (let i = 0; i < indices.length; i += 3) {
    mesh.tri(start + indices[i], start + indices[i + (down ? 2 : 1)], start + indices[i + (down ? 1 : 2)]);
  }
  mesh.colorVertices(start, color);
}

function face(mesh, points, color, weather = 0, flight, villageFinish, ceramic = 0) {
  const a = points[0];
  let nx = 0, ny = 0, nz = 0;
  let triangles = 0;
  const manyTriangles = points.length > 34 ? [] : null;
  for (let i = 2; i < points.length; i++) {
    const b = points[i - 1], c = points[i];
    const ux = b[0] - a[0], uy = b[2] - a[2], uz = a[1] - b[1];
    const vx = c[0] - a[0], vy = c[2] - a[2], vz = a[1] - c[1];
    const tx = uy * vz - uz * vy, ty = uz * vx - ux * vz, tz = ux * vy - uy * vx;
    nx += tx; ny += ty; nz += tz;
    if (tx * tx + ty * ty + tz * tz > EPS * EPS) {
      if (manyTriangles) manyTriangles.push(i);
      else triangles |= 1 << (i - 2);
    }
  }
  const length = Math.hypot(nx, ny, nz);
  if (length <= EPS) return;
  nx /= length; ny /= length; nz /= length;
  const start = mesh.count;
  mesh.reserve(points.length, (points.length - 2) * 3);
  // Align the tile courses perpendicular to the horizontal projection of the slope.
  const across = mesh.packed ? 0 : Math.hypot(nx, nz);
  const course = flight && (flight.pitch.courseAt?.(points) ?? flight);
  const courses = course && across > .04 && (course.top-course.eave) / across < 60;
  for (const [x, y, h] of points) {
    const u = across > EPS ? (x * nz + y * nx) / across : x;
    const v = courses ? slopeUV(h,course.eave,course.top,across,nz,flight.finish.wet) :
      across > EPS ? (x * nx - y * nz) * ny / across - h * across : y;
    mesh.vertex(x, y, h, nx, ny, nz, u, v);
  }
  if (manyTriangles) for (const i of manyTriangles) mesh.tri(start, start + i - 1, start + i);
  else for (let i = 2; i < points.length; i++) {
    if (triangles & (1 << (i - 2))) mesh.tri(start, start + i - 1, start + i);
  }
  mesh.colorVertices(start, color);
  if (villageFinish && mesh.packed) compactVillageSlope(mesh,start,points,nz,flight,villageFinish);
  if (ceramic) mesh.roofFinish.fill(ceramic + (nz < -.12 ? 2 : 0), start, mesh.count);
  else if (weather) mesh.roofFinish.fill(roofSlopeCode(weather, nx, nz), start, mesh.count);
}

function parapet(mesh, outer, holes, roof, finish, roofColor, weather, deckDetail) {
  const contours = [outer, ...holes];
  const offsets = contours.map(ring => offsetContour(ring, finish.modern ? .42 : .20));
  if (offsets.some(ring => !ring)) return null;
  const deckPoly = triangulateRings(offsets[0], offsets.slice(1));
  if (!deckPoly) return null;
  if (holes.length || !isConvex(outer)) {
    // Validate mitered offsets at concave corners and against other courtyard
    // bands. A low-width passage can make an otherwise valid offset overlap.
    if (!validInsetRing(outer, offsets[0])) return null;
    for (let i = 0; i < holes.length; i++) {
      if (!validInsetRing(offsets[i + 1].slice().reverse(), holes[i])) return null;
    }
  }
  const deck = roof - (finish.roof?.parapetHeight || (deckDetail ? .63 : .62 + finish.seed * .34));
  const deckStart = mesh.count;
  horizontal(mesh, deckPoly, deck, finish.terracePaving ?? roofColor);
  if (weather) mesh.roofFinish.fill(weather, deckStart, mesh.count);
  const trim = finish.island===HILLSIDE ? 0xfff8ec : finish.terracePaving ? 0xfff9e9 : finish.modern ? 0xeee7d6 : finish.roofTrim ?? finish.trim;
  for (let k = 0; k < contours.length; k++) {
    const points = contours[k], inner = offsets[k];
    walls(mesh, inner.slice().reverse(), deck, roof, deck, roofColor);
    if (deckDetail) roofCoping(mesh,points,inner,roof,deckDetail,face,deck,k===0);
    else for (let i = 0; i < inner.length; i++) {
      const j = (i + 1) % inner.length;
      const start = mesh.count;
      face(mesh, [[...points[i], roof], [...points[j], roof], [...inner[j], roof], [...inner[i], roof]], trim);
      mesh.roofFinish.fill(finish.modern ? 42 : 20, start, mesh.count);
    }
  }
  return deck;
}

const BOX_CAP = { top: 1, bottom: 2, both: 3 };

function box(mesh, x, y, z, ux, uy, width, depth, height, color, caps = BOX_CAP.top, trimThickness = 0) {
  const start = mesh.count;
  const u = width * .5, v = depth * .5;
  const ring = [
    [x - ux * u + uy * v, y - uy * u - ux * v], [x + ux * u + uy * v, y + uy * u - ux * v],
    [x + ux * u - uy * v, y + uy * u + ux * v], [x - ux * u - uy * v, y - uy * u + ux * v],
  ];
  walls(mesh, ring, z, z + height, z, color);
  const cap = { points: ring, indices: [0, 1, 2, 0, 2, 3] };
  if (caps & BOX_CAP.top) horizontal(mesh, cap, z + height, color);
  if (caps & BOX_CAP.bottom) horizontal(mesh, cap, z, color, true);
  if (trimThickness) mesh.roofFinish.fill(trimThickness, start, mesh.count);
}

function belaVistaRelief(mesh, building, geometry, street, gradeAt, refined, deep) {
  const { ring, finish, ground, eave } = geometry;
  for (const edge of minhoEdges(ring)) {
    const { a, len, ux, uy } = edge;
    if (len < 10) continue;
    let condenserPlaced = false;
    const parties = [.08,1.31].flatMap(offset=>street.partyRanges(edge,ground+.2,building,offset));
    const clear = (u,width) => !parties.some(([from,to]) => from < u+width*.5 && to > u-width*.5);
    const point = (u,depth) => [a[0]+u*ux+depth*uy,a[1]+u*uy-depth*ux];
    const panel = (u,width,z,depth,height,color) => {
      const first=wallQuad(mesh,point(u-width*.5,depth),point(u+width*.5,depth),z,z+height,z+height,z,uy,ux,0,width);
      mesh.colorVertices(first,color);
    };
    const plate = (u,width,z,depth,height,color,frontHeight=height,frontColor=color) => {
      const lo=u-width*.5,hi=u+width*.5;
      const points=[point(lo,depth),point(hi,depth),point(hi,-.05),point(lo,-.05)];
      const cap={points,indices:[0,1,2,0,2,3]};
      horizontal(mesh,cap,z+height,color);
      horizontal(mesh,cap,z,color,true);
      panel(u,width,z,depth,frontHeight,frontColor);
      if (depth>.5) {
        face(mesh,[[...points[0],z],[...points[0],z+frontHeight],[...points[3],z+height]],frontColor);
        face(mesh,[[...points[1],z],[...points[2],z+height],[...points[1],z+frontHeight]],frontColor);
      }
    };
    const closedPlate = (u,width,z,depth,thickness,color,soffit) => {
      const rear = -.045;
      const [x,y] = point(u,(rear+depth)*.5);
      box(mesh,x,y,z,ux,uy,width,depth-rear,thickness,color);
      const left = u-width*.5, right = u+width*.5;
      const points = [point(left,depth),point(right,depth),point(right,rear),point(left,rear)];
      horizontal(mesh,{points,indices:[0,1,2,0,2,3]},z,soffit,true);
    };
    const projectionClear = (u,width,z,depth) => clear(u,width) &&
      !street.partyRanges(edge,z,building,depth+.045)
        .some(([from,to]) => from < u+width*.5 && to > u-width*.5);
    const start = mesh.count;
    if (clear(len*.5,len-.26)) plate(len*.5,len-.15,eave-.36,.32,.24,0xf2e5ca);
    const {lots,span,wing,bay} = belaVistaBayLayout(len);
    for (let lot=0; lot<lots; lot++) {
      const u=(lot+.5)*span;
      const entry = Math.max(ground+.06,(gradeAt?.(...point(u,.18)) ?? ground)+.03);
      if (len>=12 && clear(u,2.52) && entry-ground<.8) {
        if (deep && projectionClear(u,2.52,entry+2.25,1.52))
          closedPlate(u,2.52,entry+2.25,1.52,.265,0xffedc4,0xa69b85);
        else plate(u,2.52,entry+2.25,1.12,.22,0xaaa18d,.28,0xffedc4);
      }
      if (len<19 || !refined && len>46 && lot%3===1 || finish.floor<=2) continue;
      const direction=lot%2 ? -1 : 1;
      const balcony=u+direction*(1.29+(refined ? wing : bay)*.5);
      const width=refined ? wing-.29 : Math.min(2.84,bay+.28);
      const upper=refined ? Math.round((eave-ground)/finish.floor)-1 :
        lot%3===0 && eave-ground>finish.floor*2+2.1 ? 2 : 1;
      for (let floor=1; floor<=upper; floor++) {
        const centre=refined || floor===1 ? balcony : 2*u-balcony;
        if (!clear(centre,width)) continue;
        const deck = ground+floor*finish.floor+.05;
        if (deep && projectionClear(centre,width,deck,1.62)) {
          const depth = 1.62;
          closedPlate(centre,width,deck-.19,depth,.20,0xb7aa93,0x9d9384);
          const [px,py] = point(centre,depth-.062);
          box(mesh,px,py,deck+.01,ux,uy,width,.105,.76,finish.belaVista);
          box(mesh,px,py,deck+.77,ux,uy,width,.126,.075,0x333d41);
        } else {
          plate(centre,width,deck-.16,1.24,.17,0xb7aa93,refined ? .94 : .66,finish.belaVista);
          panel(centre,width,deck+(refined ? .76 : .86),refined ? 1.245 : 1.20,.10,0x333d41);
        }
        if (!refined) {
          for (const shift of [-(width*.5-.06),width*.5-.06])
            panel(centre+shift,.076,deck+.46,1.201,.43,0x333d41);
        } else if (!condenserPlaced && len>=24 && width>2.65 && (lot+floor+finish.rawSeed)%3===0) {
          const [cx,cy] = point(u-direction*(1.29+bay*.5),.14);
          residentAirConditioner(mesh,cx,cy,deck+.06,ux,uy,face,box);
          condenserPlaced = true;
        }
      }
    }
    mesh.roofDetail?.fill(ROOF_SURFACE.stack,start,mesh.count);
  }
}
function canopyColumns(mesh, posts) {
  if (!posts.length) return;
  const start = mesh.count;
  const { ux, uy, width, color } = posts[0];
  const u = ux * width / 2, v = uy * width / 2;
  const corners = [[-u + v, -v - u], [u + v, v - u], [u - v, v + u], [-u - v, -v + u]];
  const normals = [[uy, ux], [ux, -uy], [-uy, -ux], [-ux, uy]];
  mesh.reserve(posts.length * 16, posts.length * 24);
  const { positions, normals: packedNormals } = mesh;
  const packed = mesh.packed ? normals.map(([nx, nz]) => [Math.round(nx * 127), Math.round(nz * 127)]) : null;
  for (const { x, y, base, top } of posts) {
    for (let i = 0; i < 4; i++) {
      const left = corners[i], right = corners[(i + 1) % 4], [nx, nz] = normals[i];
      const ax = x + left[0], ay = y + left[1], bx = x + right[0], by = y + right[1];
      const first = mesh.count;
      if (packed) {
        // All four vertices of a side share the same packed horizontal normal.
        const k = first * 3, [px, pz] = packed[i];
        positions[k] = positions[k + 9] = ax;
        positions[k + 3] = positions[k + 6] = bx;
        positions[k + 1] = positions[k + 4] = base;
        positions[k + 7] = positions[k + 10] = top;
        positions[k + 2] = positions[k + 11] = -ay;
        positions[k + 5] = positions[k + 8] = -by;
        for (let j = k; j < k + 12; j += 3) {
          packedNormals[j] = px; packedNormals[j + 1] = 0; packedNormals[j + 2] = pz;
        }
        mesh.count += 4;
      } else {
        mesh.vertex(ax, ay, base, nx, 0, nz, 0, 0);
        mesh.vertex(bx, by, base, nx, 0, nz, width, 0);
        mesh.vertex(bx, by, top, nx, 0, nz, width, top - base);
        mesh.vertex(ax, ay, top, nx, 0, nz, 0, top - base);
      }
      mesh.tri(first, first + 1, first + 2);
      mesh.tri(first, first + 2, first + 3);
    }
  }
  mesh.colorVertices(start, color);
  mesh.roofDetail?.fill(ROOF_SURFACE.stack, start, mesh.count);
}

function marineFoundation(mesh, geometry, placement) {
  const { ring, holes, triangulation } = geometry;
  const pontoon = placement.kind === 'pontoon';
  const expanded = offsetContour([...ring].reverse(), pontoon ? .8 : .55)?.reverse();
  const cap = expanded && triangulateRings(expanded, holes);
  const z = placement.z, bottom = pontoon ? -.20 : -.75;
  const color = pontoon ? 0x7d6953 : 0x81796a;
  walls(mesh, cap ? expanded : ring, bottom, z, z, color);
  for (const hole of holes) walls(mesh, hole, bottom, z, z, color);
  horizontal(mesh, cap ?? triangulation, z, color);
}

function villageYard(mesh, { ring, grades, back }, building, sampleGround) {
  const corner = i => [ring[i * 2], ring[i * 2 + 1]];
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const stone = building.material === MAT.STONE || building.material === MAT.GRANITE || building.material === MAT.SCHIST;
  const wall = stone ? 0x9a8b75 : 0xbfb5a0;
  const cap = stone ? 0xa99982 : 0xd5cabc;
  const height = .32 + (building.seed % 7) * .014;
  // Three low boundaries leave access from the house and a break on one side.
  for (const edge of [back, (back + 1) % 4, (back + 3) % 4]) {
    const next = (edge + 1) % 4, across = (edge + 3) % 4;
    const start = corner(edge), end = corner(next), inner = corner(across);
    const join = .16 / Math.hypot(end[0] - start[0], end[1] - start[1]);
    const side = edge === (back + 1) % 4;
    const a = side ? lerp(start, end, join) : start;
    const b = edge === back ? end : lerp(start, end, side ? .77 : 1 - join);
    const za = side ? sampleGround(...a) : grades[edge];
    const zb = edge === back ? grades[next] : sampleGround(...b);
    const shift = .16 / Math.hypot(inner[0] - start[0], inner[1] - start[1]);
    const dx = (inner[0] - start[0]) * shift, dy = (inner[1] - start[1]) * shift;
    const c = [b[0] + dx, b[1] + dy], d = [a[0] + dx, a[1] + dy];
    const lo = [[...a, za - .18], [...b, zb - .18], [...c, zb - .18], [...d, za - .18]];
    const hi = [[...a, za + height], [...b, zb + height], [...c, zb + height], [...d, za + height]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face(mesh, [lo[i], lo[j], hi[j], hi[i]], wall);
    }
    face(mesh, hi, cap);
  }
  // Vegetable beds are drawn by the Props horta pass (W169) and the settled
  // ground finish (W164); flat bed plates here read as green slabs at eye level.
}

function portoBalcony(mesh, front, seed, stone, timber = false, bayWidth) {
  const { x, y, ux, uy, len, sill, bits } = front;
  const running = Boolean(bits & PORTO_WALL.running);
  const count = bayWidth ? Math.max(1, Math.round(len / bayWidth)) : portoBayCount(len), bay = len / count;
  const column = Math.min(count - 1, Math.floor(count * (.34 + seed * .32)));
  const centre = running ? 0 : (column + .5) * bay - len * .5;
  const half = running ? len * .5 - bay * .18 : Math.min(.89, bay * .36);
  const depth = running ? .51 : .43;
  const rail = PORTO_BALCONY.railHeight;
  const at = (u, out, h) => [x + ux * (centre + u) + uy * out, y + uy * (centre + u) - ux * out, sill + h];
  const railColor = timber ? 0x624333 : 0x302d2b;
  const slab = at(0, (depth + PORTO_BALCONY.wallInset) * .5, -.14);
  box(mesh, ...slab, ux, uy, half * 2 + .12, depth - PORTO_BALCONY.wallInset, .14, stone);
  const lip = half + .06, back = PORTO_BALCONY.wallInset;
  face(mesh, [at(lip, depth, -.14), at(-lip, depth, -.14), at(-lip, back, -.14), at(lip, back, -.14)], stone);
  const bars = Math.max(4, Math.min(12, Math.ceil(half * 2 / .16)));
  const railDepth = depth - .042;
  for (let i = 0; i <= bars; i++) {
    const u = -half + i * (2 * half / bars), r = i === 0 || i === bars ? .032 : timber ? .035 : .018;
    face(mesh, [at(u - r, railDepth, 0), at(u + r, railDepth, 0),
      at(u + r, railDepth, rail), at(u - r, railDepth, rail)], railColor);
  }
  const railing = [[-half, .015], [-half, railDepth], [half, railDepth], [half, .015]];
  for (let i = 1; i < railing.length; i++) {
    const a = railing[i - 1], b = railing[i];
    face(mesh, [at(...a, rail - .038), at(...b, rail - .038), at(...b, rail + .022), at(...a, rail + .022)], railColor);
  }
}

function terreiroWallBase(fronts, a, b) {
  for (const front of fronts) {
    const { a: start, ux, uy, len, ceiling } = front;
    if ([a, b].every(p => {
      const dx = p[0] - start[0], dy = p[1] - start[1];
      const along = dx * ux + dy * uy;
      return Math.abs(dx * uy - dy * ux) <= .56 && along >= -.03 && along <= len + .03;
    }) || front.openStart && onReturn(front.a, front.back[0], a) && onReturn(front.a, front.back[0], b) ||
      front.openEnd && onReturn(front.b, front.back[1], a) && onReturn(front.b, front.back[1], b)) return ceiling;
  }
}

function onReturn(a, b, point) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const x = point[0] - a[0], y = point[1] - a[1];
  const along = x * dx + y * dy;
  return Math.abs(x * dy - y * dx) < .025 && along >= -.01 && along <= dx * dx + dy * dy + .01;
}

function splitTerreiroReturns(ring, fronts, eave) {
  const joins = [];
  for (const front of fronts) {
    if (front.openStart) joins.push(front.back[0]);
    if (front.openEnd) joins.push(front.back[1]);
  }
  if (!joins.length) return ring;
  return ring.flatMap((a, index) => {
    const b = ring[(index + 1) % ring.length];
    const p = joins.find(p => onReturn(a, b, p) && Math.hypot(p[0] - a[0], p[1] - a[1]) > .01 &&
      Math.hypot(p[0] - b[0], p[1] - b[1]) > .01);
    if (!p) return [a];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const offset = Math.hypot(p[0] - a[0], p[1] - a[1]);
    const height = a[2] ?? eave;
    const width = a[4] ?? length;
    return [[a[0], a[1], height, a[3] ?? 0, width],
      [...p, height + ((b[2] ?? eave) - height) * offset / length, (a[3] ?? 0) + offset, width]];
  });
}

function arcadeSoffit(mesh, front) {
  const { a, b, back, ceiling, bays, span, len, reveal, depth, kind } = front;
  const at = (u, t, h) => {
    const f = u / len;
    return [
      (a[0] + (b[0] - a[0]) * f) * (1 - t) + (back[0][0] + (back[1][0] - back[0][0]) * f) * t,
      (a[1] + (b[1] - a[1]) * f) * (1 - t) + (back[0][1] + (back[1][1] - back[0][1]) * f) * t,
      h,
    ];
  };
  const plaster = kind === 'giraldo' || kind === 'alentejo';
  const boards = kind === 'sobrado';
  const palette = boards ? [0x9d795a, 0x8d694f, 0xa78364, 0x987051] : [0x9a9286, 0xa39a8b, 0x928a80];
  if (!plaster) {
    const strips = Math.ceil(len / (boards ? .24 : .96));
    for (let i = 0; i < strips; i++) {
      const u = len * i / strips, v = len * (i + 1) / strips;
      face(mesh, [at(v, 0, ceiling), at(u, 0, ceiling), at(u, 1, ceiling), at(v, 1, ceiling)],
        palette[hash32(i, strips) % palette.length]);
    }
    return;
  }
  // Barrel vaults spring along each bay's sides. The drop is bounded by the
  // existing opening and leaves the collision planner's walk clearance intact.
  const drop = kind === 'giraldo' ? Math.min(.52, front.rise + .10) : .40;
  const start = reveal / depth;
  for (let bay = 0; bay < bays; bay++) {
    for (let i = 0; i < 10; i++) {
      const u = span * (bay + i / 10), v = span * (bay + (i + 1) / 10);
      const height = t => ceiling - drop * (1 - Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)));
      const hu = height(i / 10), hv = height((i + 1) / 10);
      face(mesh, [at(v, 0, ceiling), at(u, 0, ceiling), at(u, start, hu), at(v, start, hv)], 0xf0ebe0);
      face(mesh, [at(v, start, hv), at(u, start, hu), at(u, 1, hu), at(v, 1, hv)], 0xf0ebe0);
    }
  }
}

const terreiroArch = Array.from({ length: 11 }, (_, i) =>
  [-Math.cos(i * Math.PI / 10), Math.sin(i * Math.PI / 10)]);
const terreiroReveal = [[-1, -1], ...terreiroArch, [1, -1]];
const terreiroVault = [[0, 0], [.07, .51], [.25, .87], [.5, 1], [.75, .87], [.93, .51], [1, 0]];

function arcadeStrip(mesh, profile, sample, color, reverse = false) {
  const start = mesh.count;
  for (const [u, h] of profile) sample(u, h);
  for (let i = 0; i < profile.length - 1; i++) {
    const p = start + i * 2;
    if (reverse) { mesh.tri(p, p + 1, p + 2); mesh.tri(p + 2, p + 1, p + 3); }
    else { mesh.tri(p, p + 2, p + 1); mesh.tri(p + 2, p + 3, p + 1); }
  }
  mesh.colorVertices(start, color);
}

function terreiroArcade(mesh, front, bottom, stone) {
  const { a, b, back, ux, uy, ceiling, reveal, piers, openings, len } = front;
  const inner = 0xb5a991;
  const at = (u, h, behind = 0) => [a[0] + ux * u - uy * behind, a[1] + uy * u + ux * behind, h];
  const vertex = (u, h, d, nx, ny, nz) => mesh.vertex(a[0] + ux * u - uy * d, a[1] + uy * u + ux * d, h, nx, ny, nz);
  const returnWall = (p, q) => face(mesh, [[...p, bottom], [...q, bottom], [...q, ceiling], [...p, ceiling]], inner);
  if (!front.openStart) returnWall(a, back[0]);
  if (!front.openEnd) returnWall(back[1], b);
  // The cut has indexed strips with shared vertices and continuous normals.
  // Reserve once for the whole wing so the tile roof batch need not resize per bay.
  mesh.reserve(openings.length * 84 + piers.length * 8, openings.length * 228 + piers.length * 12);
  for (const [left, right] of piers) {
    face(mesh, [at(left, bottom), at(right, bottom), at(right, ceiling), at(left, ceiling)], stone);
    face(mesh, [at(right, bottom, reveal), at(left, bottom, reveal), at(left, ceiling, reveal), at(right, ceiling, reveal)], inner);
  }
  for (let bay = 0; bay < openings.length; bay++) {
    const { from, to, start, end, spring } = openings[bay];
    const center = (from + to) * .5, radius = (to - from) * .5;
    for (const d of [0, reveal]) {
      const sign = d === 0 ? 1 : -1;
      arcadeStrip(mesh, terreiroArch, (u, v) => {
        const x = center + radius * u, nx = sign * uy, nz = sign * ux;
        vertex(x, spring + radius * v, d, nx, 0, nz);
        vertex(x, ceiling, d, nx, 0, nz);
      }, d === 0 ? stone : inner, d > 0);
    }
    arcadeStrip(mesh, terreiroReveal, (u, v) => {
      const x = center + radius * u, h = v < 0 ? bottom : spring + radius * v;
      const ny = -Math.max(v, 0);
      vertex(x, h, reveal, -ux * u, ny, uy * u);
      vertex(x, h, 0, -ux * u, ny, uy * u);
    }, inner);
    const vaultStart = bay === 0 ? 0 : start;
    const vaultEnd = bay === openings.length - 1 ? len : end;
    arcadeStrip(mesh, terreiroVault, (u, v) => {
      const along = vaultStart + (vaultEnd - vaultStart) * u, fraction = along / len;
      const h = Math.max(spring + radius, ceiling - .8 * (1 - v));
      vertex(along, h, reveal, 0, -1, 0);
      mesh.vertex(back[0][0] + (back[1][0] - back[0][0]) * fraction,
        back[0][1] + (back[1][1] - back[0][1]) * fraction, h, 0, -1, 0);
    }, inner, true);
  }
}

function openArcade(mesh, front, bottom, stone, backWall) {
  const { a, b, back, ux, uy, ceiling, bays, span, pier, rise, spring, reveal, piers, kind } = front;
  if (kind === 'terreiro') {
    backWall(back, ceiling);
    return terreiroArcade(mesh, front, bottom, stone);
  }
  const at = (u, h, behind = 0) => [a[0] + ux * u - uy * behind, a[1] + uy * u + ux * behind, h];
  const half = (span - pier) * .5;
  const plaster = kind === 'giraldo' || kind === 'alentejo';
  const inner = plaster ? 0xede8dc : kind === 'sobrado' ? 0x9d9386 : 0x968d80;
  const wall = (p, q, color) => face(mesh, [[...p, bottom], [...q, bottom], [...q, ceiling], [...p, ceiling]], color);
  if (backWall) backWall(back, ceiling);
  else wall(back[0], back[1], inner);
  wall(a, back[0], inner);
  wall(back[1], b, inner);
  arcadeSoffit(mesh, front);
  for (const [left, right] of piers) {
    face(mesh, [at(left, bottom), at(right, bottom), at(right, ceiling), at(left, ceiling)], stone);
    face(mesh, [at(right, bottom, reveal), at(left, bottom, reveal),
      at(left, ceiling, reveal), at(right, ceiling, reveal)], inner);
  }
  for (let i = 0; i < bays; i++) {
    const center = (i + .5) * span;
    for (const [u, sign] of [[center - half, 1], [center + half, -1]]) {
      face(mesh, [at(u, bottom, sign < 0 ? reveal : 0), at(u, bottom, sign < 0 ? 0 : reveal),
        at(u, spring, sign < 0 ? 0 : reveal), at(u, spring, sign < 0 ? reveal : 0)], inner);
    }
    let left = center - half, low = spring;
    for (let segment = 1; segment <= 10; segment++) {
      const angle = Math.PI * segment / 10;
      const right = center - half * Math.cos(angle), high = spring + rise * Math.sin(angle);
      face(mesh, [at(left, low), at(right, high), at(right, ceiling), at(left, ceiling)], stone);
      face(mesh, [at(left, low, reveal), at(right, high, reveal), at(right, high), at(left, low)], inner);
      face(mesh, [at(right, high, reveal), at(left, low, reveal),
        at(left, ceiling, reveal), at(right, ceiling, reveal)], stone);
      left = right; low = high;
    }
  }
}

function openMinhoEdges(edges,street,eave,building) {
  return edges.filter(edge=>edge.len>=2.4 &&
    !street.partyRanges(edge,eave-.22,building,.38).some(([a,b])=>b-a>.28));
}

function minhoBalconyEdge(open,front,street,finish,building,ground,eave) {
  if (!finish.balcony || building.levels<2 || eave-ground<finish.ground+1.65) return;
  const sill=ground+finish.ground+finish.floor*.23;
  return front ?? open.filter(candidate=>candidate.len>=3 &&
    !street.partyRanges(candidate,sill-.20,building,.57).length)
    .reduce((longest,candidate)=>longest && longest.len>=candidate.len ? longest : candidate,null);
}

function minhoDetails(mesh, edges, front, street, finish, building, pitch, ground, bottom, eave, roofColor) {
  const open = openMinhoEdges(edges,street,eave,building);
  if (pitch && finish.roof?.eaves === 'portuguese-double') {
    for (const { a, b, ux, uy, len } of open) {
      const x = (a[0] + b[0]) * .5, y = (a[1] + b[1]) * .5;
      if (pitch.heightAt([x, y]) > eave + .12) continue;
      box(mesh, x + uy * .16, y - ux * .16, eave - .10, ux, uy, len, .38, .11, roofColor, BOX_CAP.both, 11);
      // The clay soffit covers the trim's top. Its last 5 mm sit inside the
      // wall, so a separate cap would add coplanar faces at the joint.
      box(mesh, x + uy * .10, y - ux * .10, eave - .21, ux, uy, len, .27, .11, finish.trim, BOX_CAP.bottom, 11);
    }
  }
  const edge = finish.historicBalcony ?? minhoBalconyEdge(open,front,street,finish,building,ground,eave);
  if (!edge) return;
  const { a, b, ux, uy, len } = edge;
  const sill = ground + finish.ground + finish.floor * .23;
  const timber = balconyType(finish.profile.balcony.type) === 2 || finish.historicStreet===STREET_PERIOD.timber && finish.seed<.77;
  portoBalcony(mesh, { x: (a[0] + b[0]) * .5, y: (a[1] + b[1]) * .5, ux, uy, len, sill,
    bits: timber && len >= 5 ? PORTO_WALL.running : 0 }, finish.seed, timber ? 0x6f4e3b : finish.trim, timber, finish.bay);
}

function pitchedRoofExtra(mesh, fixture, pitch, roofColor, trim, hipped = false, flight = false, capCode = 0) {
  const { x, y, ux, uy, kind } = fixture;
  const at = (u, v) => [x + ux * u - uy * v, y + uy * u + ux * v];
  const halfWidth = kind === 'dormer' ? .53 : .30;
  const halfDepth = kind === 'dormer' ? .49 : .30;
  const corners = (width, depth) => [at(-width, -depth), at(width, -depth), at(width, depth), at(-width, depth)];
  const heights = corners(halfWidth, halfDepth).map(pitch.heightAt);
  const base = Math.min(...heights) - .07;
  const high = Math.max(...heights);
  if (kind === 'chimney') {
    box(mesh, x, y, base, ux, uy, hipped ? .53 : .45, hipped ? .55 : .48, high - base + (hipped ? .60 : .49), 0x907062);
    if (!hipped) box(mesh, x, y, high + .49, ux, uy, .57, .60, .11, 0x6d5f56);
  } else if (kind === 'skylight' && flight) {
    // All four sides penetrate the clear face. The glazing closes the kerb.
    const pane = corners(.35,.38).map(p=>[...p,pitch.heightAt(p)+.16]);
    face(mesh,pane,0x345869);
    for(let i=0;i<4;i++){
      const a=pane[i], b=pane[(i+1)%4];
      face(mesh,[[a[0],a[1],a[2]-.20],[b[0],b[1],b[2]-.20],b,a],0xdfd1ac);
    }
  } else if (kind === 'skylight') {
    face(mesh, corners(.30, .39).map(p => [...p, pitch.heightAt(p) + .075]), 0x76685a);
    face(mesh, corners(.23, .31).map(p => [...p, pitch.heightAt(p) + .086]), 0x56646a);
  } else {
    const cap = high + .37;
    box(mesh, x, y, base, ux, uy, 1.02, .87, cap - base, trim);
    const downhill = at(0, -.441);
    const glazingBottom = Math.max(pitch.heightAt(downhill) + .06, cap - .56);
    if (glazingBottom < cap - .15) {
      if (hipped) {
        const left = at(-.28, -.443), right = at(.28, -.443);
        face(mesh, [[...left, glazingBottom], [...right, glazingBottom], [...right, cap - .13], [...left, cap - .13]], 0x484945);
      } else box(mesh, ...downhill, glazingBottom, ux, uy, .56, .055, cap - glazingBottom - .13, 0x484945);
    }
    const [a, b, c, d] = corners(.59, .50).map(p => [...p, cap]);
    const ridgeA = [...at(0, hipped ? -.23 : -.50), cap + .22], ridgeB = [...at(0, .50), cap + .22];
    const clay = mesh.count;
    face(mesh, [a, ridgeA, ridgeB, d], roofColor);
    face(mesh, [ridgeA, b, c, ridgeB], roofColor);
    if (hipped) face(mesh, [a, b, ridgeA], roofColor);
    // The dormer roof is clay from the host roof: grade it with the field.
    if (capCode && mesh.roofFinish) mesh.roofFinish.fill(capCode, clay, mesh.count);
    if (!hipped) face(mesh, [a, b, ridgeA], trim);
    face(mesh, [c, d, ridgeB], trim);
  }
}

function pombalineRoofDetails(mesh, ring, building, pitch, finish, color, eave, capCode = 0) {
  const shape = building.roofShape;
  if (!pitch.heightAt || building.levels < 4 || (building.flags & BF.PART) ||
      (shape !== ROOF.HIPPED && shape !== ROOF.GABLED && shape !== ROOF.MANSARD)) return;
  const seed = finish.rawSeed;
  const row = hash32(seed, 0x646f726d);
  const dormer = row / 4294967296 < (finish.roof?.dormerProbability ?? (shape === ROOF.MANSARD ? .85 : .45));
  const chimney = hash32(seed, 0x6368696d) / 4294967296 < finish.profile.chimney.probability;
  if (!dormer && !chimney) return;
  let length = 6.5, edge;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len <= length || pitch.heightAt([(a[0] + b[0]) * .5, (a[1] + b[1]) * .5]) > eave + .12) continue;
    edge = [a, b];
    length = len;
  }
  if (!edge) return;
  const [a, b] = edge;
  const ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length;
  const at = (u, depth) => [a[0] + ux * u - uy * depth, a[1] + uy * u + ux * depth];
  const add = (kind, u, depth, clearance) => {
    const [x, y] = at(u, depth);
    for (const along of [-clearance, clearance]) for (const inset of [-clearance, clearance]) {
      if (!containsPoint(ring, ...at(u + along, depth + inset))) return;
    }
    if (pitch.heightAt([x, y]) < eave + .28) return;
    pitchedRoofExtra(mesh, { x, y, ux, uy, kind }, pitch, color, finish.trim, true, false, capCode);
  };
  const start = mesh.count;
  if (dormer) {
    // The municipal survey records one trapeira every two or three bays.
    const bays = Math.max(2, Math.round(length / finish.bay));
    const step = 2 + (row & 1);
    const count = Math.min(4, Math.max(1, Math.floor(bays / step)));
    const spacing = step * length / bays;
    for (let i = 0; i < count; i++) add('dormer', length * .5 + spacing * (i - (count - 1) * .5), 1.35, .63);
  }
  if (chimney) add('chimney', length * .64, 3.2, .40);
  mesh.roofDetail.fill(ROOF_SURFACE.stack, start, mesh.count);
}

function dormers(mesh, ring, pitch, trim, top) {
  let edge = 0, longest = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length > longest) { edge = i; longest = length; }
  }
  if (longest < 6.5) return;
  const a = ring[edge], b = ring[(edge + 1) % ring.length];
  const ux = (b[0] - a[0]) / longest, uy = (b[1] - a[1]) / longest;
  const count = Math.min(7, Math.floor(longest / 3.2));
  for (let i = 1; i <= count; i++) {
    const u = i * longest / (count + 1);
    const x = a[0] + ux * u - uy * 1.0, y = a[1] + uy * u + ux * 1.0;
    const base = pitch.heightAt([x, y]) - .46;
    if (base > top - .80) continue;
    box(mesh, x, y, base, ux, uy, 1.05, .86, 1.14, trim);
    box(mesh, x + uy * .44, y - ux * .44, base + .37, ux, uy, .61, .05, .62, 0x403f3c);
    box(mesh, x, y, base + 1.14, ux, uy, 1.17, .98, .13, 0x9d543a);
  }
}

const noExtras = new Set([ARCH.ROOF_ONLY, ARCH.GREENHOUSE, ARCH.RUIN, ARCH.INDUSTRIAL_SHED, ARCH.GARAGE_SHED,
  ARCH.AGRICULTURAL, ARCH.RETAIL_BOX, ARCH.SPORTS_HALL, ARCH.TRANSPORT, ARCH.WINDMILL]);

const domestic = new Set([ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.GENERIC]);
const slateColors = STYLE_VARIANTS['montesinho-schist'].roof.colors;

function piercedStack(mesh, ring, pitch, deck, seed, regional, flight, barrocal=false, site) {
  if (!site && !isConvex(ring)) return false;
  let x = 0, y = 0;
  for (const [px, py] of ring) { x += px; y += py; }
  x = site?.x ?? x / ring.length; y = site?.y ?? y / ring.length;
  if (!site && !insideRoof(ring, x, y, barrocal ? .74 : pitch ? .43 : .65)) return false;
  const [dx, dy] = ring[1].map((p, i) => p - ring[0][i]);
  const length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length;
  const r=barrocal ? .34 : .20;
  const corners = [[-r,-r],[r,-r],[r,r],[-r,r]]
    .map(([u, v]) => [x + ux * u - uy * v, y + uy * u + ux * v]);
  const levels = pitch ? corners.map(pitch.heightAt) : [deck];
  const base = Math.min(...levels) - .06;
  const panel = Math.max(...levels) + (barrocal ? 1.83 : flight ? 1.34 : .98) + .24 * seed;
  const cap = panel + .51;
  const limewash = 0xf1eddf;
  box(mesh, x, y, base, ux, uy, 2*r, 2*r, panel - base, limewash, 0);
  for (let i = 0; i < corners.length; i++) {
    const [ax, ay] = corners[i], [bx, by] = corners[(i + 1) % corners.length];
    const at = (u, h) => [ax + u * (bx - ax), ay + u * (by - ay), panel + h];
    const outside = [at(0, 0), at(1, 0), at(1, .51), at(0, .51)];
    const hole = [at(.5, .065), at(.83, .255), at(.5, .445), at(.17, .255)];
    // Two diagonal pairs form the open lozenge. The centre bar subdivides it.
    for (let side = 0; side < 4; side++) {
      const next = (side + 1) % 4;
      face(mesh, [outside[side], outside[next], hole[side]], limewash);
      face(mesh, [outside[next], hole[next], hole[side]], limewash);
    }
    face(mesh, [at(.45, .083), at(.55, .083), at(.55, .427), at(.45, .427)], limewash);
  }
  const capTone = regional ? (seed < .55 ? 0x26508a : 0xad4f29) : 0xe7ddc9;
  box(mesh, x, y, cap, ux, uy, barrocal ? .90 : flight ? .65 : .52, barrocal ? .90 : flight ? .65 : .52, .12, capTone, BOX_CAP.both);
  return true;
}

function wallStack(mesh, ring, holes, finish, pitch, deck, eave, type, building, environment, ground) {
  const azorean = type === 'azorean-hearth', tall = type === 'tall-hearth';
  const wing = finish.profile.decoration.includes('hearth-wing');
  const inland = finish.inland?.hearth && !building.tags?.chimney && !building.tags?.['roof:chimney'];
  let width = azorean ? 1.55 : 1.42, depth = azorean ? .82 : .72;
  let site = inland && hearthWall(ring, holes, pitch, pitch ? eave : deck, 1.72, .87);
  if (site) { width = 1.72; depth = .87; }
  else site = hearthWall(ring, holes, pitch, pitch ? eave : deck, width, depth);
  if (!site) return false;
  const { edge, u, roof } = site;
  const { ux, uy } = edge;
  const projection = wing ? .34 : .10;
  const showWing = wing && exteriorRunClear(edge, u - width / 2, u + width / 2, projection, building,
    ground, environment.tile, environment.neighbours, environment.context.street());
  const out = showWing ? projection : .055;
  const [outsideX, outsideY] = wallPoint(edge, u, out);
  const grade = showWing ? environment.sampleSynthetic?.(outsideX, outsideY) ?? ground : ground;
  const base = showWing ? Math.min(eave - .30, ground, grade) - .15 : (pitch ? eave : deck) - .21;
  const neck = Math.max(roof, deck) + (inland ? 1.33 + .36 * finish.seed :
    azorean || tall ? .76 + .30 * finish.seed : environment.flight && building.caop ? 1.03 : .58);
  const lower = [[-width / 2, out], [width / 2, out], [width / 2, -depth], [-width / 2, -depth]];
  const centre = (out - depth) / 2;
  const upper = lower.map(([along, offset]) => wallPoint(edge, u + along * .54, (offset - centre) * .67 + centre, neck));
  const limewash = 0xeee7d6;
  if (showWing) {
    const [x, y] = wallPoint(edge, u, (out - depth) / 2);
    box(mesh, x, y, base, ux, uy, width, out + depth, eave - .18 - base, limewash, 0);
  }
  for (let i = 0; i < lower.length; i++) {
    const j = (i + 1) % lower.length;
    const at = ([along, offset]) => wallPoint(edge, u + along, offset, showWing ? eave - .18 : base);
    face(mesh, [at(lower[i]), at(lower[j]), upper[j], upper[i]], limewash);
  }
  const [x, y] = wallPoint(edge, u, (out - depth) / 2);
  box(mesh, x, y, neck, ux, uy, width * .54, (depth + out) * .67, .40, limewash, 0);
  box(mesh, x, y, neck + .40, ux, uy, width * .63, (depth + out) * .79, .10, finish.island===MIGUEL ? 0x413c38 : 0xe4dbc5);
  if (tall || azorean) box(mesh, x, y, neck + .50, ux, uy, .29, .28, .09, azorean ? 0xa99984 : 0x736159);
  return true;
}

function regionalStack(mesh, geometry, building, type, deck, environment) {
  const { ring, holes, finish, pitch, eave, min, ground, roofShape } = geometry;
  if (!domestic.has(finish.arch) || finish.material !== MAT.PLASTER || building.levels > 3 || min > 0 ||
      building.flags & BF.PART || (!pitch?.heightAt && roofShape !== ROOF.FLAT) ||
      hash32(finish.rawSeed, 0x6368696d) / 4294967296 >= finish.profile.chimney.probability) return false;
  const start = mesh.count;
  const built = type === 'pierced'
    ? !holes.length && piercedStack(mesh, ring, pitch, deck, finish.seed, finish.regional, environment.flight && building.caop, finish.farm===BARROCAL)
    : wallStack(mesh, ring, holes, finish, pitch, deck, eave, type, building, environment, ground);
  mesh.roofDetail?.fill(ROOF_SURFACE.stack, start, mesh.count);
  return built;
}

function stoneStair(mesh, { edge, from, depth, landing, deck, foot, base, steps, stepRun }, trim, porch, doorOffset = .018) {
  const { ux, uy } = edge;
  const rise = (deck - foot) / steps;
  const at = (u, offset, z) => wallPoint(edge, u, offset, z);
  const returned = porch === 'return-rail';
  for (let i = 0; i <= steps; i++) {
    const u = from + i * stepRun, end = u + (i === steps ? landing : stepRun);
    const h = Math.min(deck, foot + rise * (i + 1));
    const grain = returned ? ((i * 13 + 3) % 17) - 8 : 0;
    const side = trim + grain * 0x010101;
    const tread = returned ? side + 0x070707 : trim;
    const riser = returned ? side - 0x040404 : trim;
    face(mesh, [at(u, depth, h), at(end, depth, h), at(end, 0, h), at(u, 0, h)], tread);
    face(mesh, [at(u, depth, base), at(end, depth, base), at(end, depth, h), at(u, depth, h)], side);
    if (i < steps) {
      face(mesh, [at(u, 0, h - rise), at(u, depth, h - rise), at(u, depth, h), at(u, 0, h)], riser);
    } else {
      face(mesh, [at(end, depth, base), at(end, 0, base), at(end, 0, h), at(end, depth, h)], riser);
    }
  }
  const u = from + steps * stepRun + landing * .5;
  face(mesh, [at(u - .34, doorOffset, deck), at(u + .34, doorOffset, deck),
    at(u + .34, doorOffset, deck + 1.74), at(u - .34, doorOffset, deck + 1.74)], 0x4d4036);
  if (!porch) return;
  const rail = 0x5e4d3d;
  for (const shift of [-.51, .51]) {
    const [x, y] = at(u + shift, depth - .07);
    box(mesh, x, y, deck, ux, uy, .095, .10, .83, rail, 0);
  }
  const [x, y] = at(u, depth - .07);
  box(mesh, x, y, deck + .72, ux, uy, 1.13, .12, .12, rail);
  if (returned) {
    box(mesh, x, y, deck, ux, uy, .073, .082, .74, rail, 0);
    const far = u + .51;
    const [postX, postY] = at(far, .10);
    box(mesh, postX, postY, deck, ux, uy, .095, .097, .83, rail, 0);
    const railStart = .055, railEnd = depth - .13;
    const [railX, railY] = at(far, (railStart + railEnd) * .5);
    box(mesh, railX, railY, deck + .72, ux, uy, .10, railEnd - railStart, .12, rail);
  }
}

function stairWalls(shell, start, end) {
  const { positions, uvs, attrs } = shell;
  const walls = [];
  for (let i=start; i<end; i+=4) {
    walls.push({
      a: [positions[i*3],-positions[i*3+2]],
      b: [positions[i*3+3],-positions[i*3+5]],
      top: [positions[i*3+7],positions[i*3+10]],
      bottom: positions[i*3+1],
      u: uvs[i*2], span: attrs.aWallW.array[i], bay: attrs.aBayW.array[i],
      material: attrs.aFinish.array[i], profileRow: attrs.aAppearance.array[i*4] & ((1<<STREET_PERIOD_SHIFT)-1),
      appearance: attrs.aAppearance.array[i*4+1], wallBits: attrs.aAppearance.array[i*4+3],
      seed: attrs.aSeedGrade.array[i*3]/65536,
    });
  }
  return walls;
}

function mirante(mesh, ring, deck, trim) {
  const site = terraceFixture(ring, 1.55, 2.15);
  if (!site) return;
  const { x, y, ux, uy } = site;
  box(mesh, x, y, deck - .02, ux, uy, 2.15, 1.55, 1.19, 0xeee9da);
  for (const sign of [-1, 1]) {
    box(mesh, x - uy * sign * .72, y + ux * sign * .72, deck + 1.17, ux, uy, 2.15, .12, .53, trim);
    box(mesh, x + ux * sign * 1.01, y + uy * sign * 1.01, deck + 1.17, ux, uy, .13, 1.32, .53, trim);
  }
}

function imperioFront(mesh, ring, pitch, ground, eave, trim) {
  const edges = minhoEdges(ring).filter(edge => edge.len >= 2.75 && edge.len <= 9);
  const roofAt = edge => pitch?.heightAt?.(wallPoint(edge, edge.len * .5, 0)) ?? eave;
  const edge = edges.sort((a, b) => roofAt(b) - roofAt(a) || a.len - b.len)[0];
  if (!edge || eave - ground < 2.1) return;
  const { len, ux, uy } = edge;
  for (const u of [.22, len - .22]) {
    const [x, y] = wallPoint(edge, u, .05);
    box(mesh, x, y, ground, ux, uy, .24, .16, eave - ground, trim);
  }
  const [x, y] = wallPoint(edge, len / 2, .07);
  box(mesh, x, y, eave - .17, ux, uy, len, .18, .16, trim);
  const crown = Math.max(eave, roofAt(edge));
  box(mesh, x, y, crown - .08, ux, uy, .14, .16, .46, trim);
  box(mesh, x, y, crown + .18, ux, uy, .38, .16, .11, trim);
}

function vernacularDetails(mesh, geometry, building, environment, deck, near) {
  const { ring, holes, pitch, eave, ground, finish, min, roofShape } = geometry;
  const { profile, trim, rawSeed } = finish;
  const start = mesh.count;
  if (finish.variant === 'terceira-imperio') imperioFront(mesh, ring, pitch, ground, eave, trim);
  const miranteRoll = hash32(rawSeed, 0x6d697261) % 100;
  const legacyMirante = profile.decoration.includes('mirante') && miranteRoll < 13;
  const localMirante = finish.olhaoRoofscape && finish.olhaoMirante && (finish.variant !== 'olhao-terrace' ||
    geometry.area >= 48 && miranteRoll < 26);
  if (roofShape === ROOF.FLAT && !holes.length && deck < geometry.top &&
      (legacyMirante || localMirante)) {
    const upperDeck = finish.olhaoRoofscape && geometry.area >= 70 && hash32(rawSeed, 0x636f6e74) % 100 < 31;
    if ((!finish.olhaoMirante || !olhaoMirante(mesh, ring, deck, trim, box, face, upperDeck)) && legacyMirante)
      mirante(mesh, ring, deck, trim);
  }
  const porch = profile.decoration.includes('balcao-porch');
  if (min === 0 && profile.decoration.includes('external-stair') &&
      (finish.variant === 'minho-solar' || finish.arch === ARCH.RURAL_HOUSE && !geometry.centre &&
        (finish.style !== STYLE.MINHO_GRANITE || environment.centres.length === 0) &&
        hash32(rawSeed, 0x65737461) % 100 < (near ? 18 : 10))) {
    const stair = environment.stairSite(ring,building,finish,geometry);
    if (stair) environment.emitStair(building,mesh,stair,finish.regional ? 0x877967 : trim,porch,finish.regional ? .065 : .018);
  }
  mesh.roofDetail?.fill(ROOF_SURFACE.stack, start, mesh.count);
}

function extras(mesh, ring, finish, building, pitch, ground, bottom, eave, top, chimneyInRoof, explicitRoofPaint) {
  if (noExtras.has(finish.arch)) return;
  const profile = finish.profile;
  const trim = finish.trim;
  const balcony = finish.balcony ? balconyType(profile.balcony.type) : 0;
  const historic = !finish.schist &&
    ((finish.flags & BF.HISTORIC) || [ARCH.ART_DECO_APARTMENT, ARCH.PALACE, ARCH.CHURCH].includes(finish.arch));
  const courses = finish.roof?.eaves === 'portuguese-double' ? 2 : finish.roof?.eaves === 'plain-clay' ? 1 : 0;
  const eaveColor = explicitRoofPaint ??
    (courses ? weightedColor(finish.roof.colors ?? profile.roof.colors, hash32(finish.rawSeed, 0x726f6f63)) : 0);
  if (pitch?.heightAt && building.roofShape === ROOF.MANSARD &&
      hash32(finish.rawSeed, 0x646f726d) / 4294967296 < (finish.roof?.dormerProbability ?? 1)) {
    dormers(mesh, ring, pitch, trim, top);
  }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (len < 2.4) continue;
    const ux = dx / len, uy = dy / len;
    const x = (a[0] + b[0]) * .5, y = (a[1] + b[1]) * .5;
    // On rows of houses, a valley can be below the nominal eave.
    const bearing = pitch?.townBays && (historic || courses)
      ? corniceSeat(pitch,{a,b,len,ux,uy},eave)+.045 : eave;
    if (historic) box(mesh, x + uy * .055, y - ux * .055, bearing - .24, ux, uy, len, .17, .18, trim, BOX_CAP.both, 18);
    if (courses && pitch?.heightAt && pitch.heightAt([x, y]) <= eave + .12) {
      for (let course = 0; course < courses; course++) {
        const depth = .24 - course * .08;
        box(mesh, x + uy * depth * .35, y - ux * depth * .35, bearing - .12 - course * .08,
          ux, uy, len, depth, .08, course === 0 ? eaveColor : trim, BOX_CAP.both, 8);
      }
    }
    if (building.levels < 2 || finish.ground + 1 > eave - ground || eave - bottom < 4) continue;
    if ((balcony === 1 && historic) || balcony === 3) {
      const bays = Math.max(1, Math.min(5, Math.round(len / finish.bay)));
      const band = len / bays;
      for (let j = 0; j < bays; j++) {
        const u = (j + .5) * band;
        const level = Math.max(bottom + .1, ground + finish.ground + .16);
        const depth = balcony === 3 ? .38 : .51;
        box(mesh, a[0] + ux * u + uy * depth * .5, a[1] + uy * u - ux * depth * .5,
          level, ux, uy, Math.min(band * .73, 2.15), depth, .14, trim);
      }
    } else if (balcony === 4 && (finish.rawSeed + i) % 3 === 0) {
      box(mesh, x + uy * .12, y - ux * .12, Math.max(bottom, ground + finish.ground) + .4, ux, uy, .74, .33, .42, 0xc3c5bf);
    }
  }
  if (chimneyInRoof || !pitch) return;
  if (finish.material === MAT.GLASS || [ARCH.CHURCH, ARCH.CONTEMPORARY, ARCH.TOWER].includes(finish.arch)) return;
  let x = 0, y = 0;
  for (const p of ring) { x += p[0]; y += p[1]; }
  x /= ring.length; y /= ring.length;
  if (hash32(finish.rawSeed, 0x6368696d) / 4294967296 >= profile.chimney.probability) return;
  const chimney = profile.chimney.type;
  if (/lattice|pierced/.test(chimney)) return;
  const color = /stone|granite|basalt/.test(chimney) ? trim : 0x965b48;
  box(mesh, x, y, eave, 1, 0, .52, .49, top - eave + .55, color);
  box(mesh, x, y, top + .55, 1, 0, .66, .63, .12, color);
}

function buildingContext(tile, opts) {
  const requestedDetail = opts.detail === 0 || opts.detail === 1 || opts.detail === 2 ?
    opts.detail : (opts.level ?? tile.level ?? 0) > 0 ? 0 : 1;
  const detail = requestedDetail === 2 && opts.streamedFacadeRelief ? 1 : requestedDetail;
  const sampleGround = detail > 0 && tile.terrain?.n >= 2 &&
    tile.terrain.heights?.length === tile.terrain.n ** 2 ? terrainSampler(tile) : null;
  let nearbyGround;
  const sampleSynthetic = sampleGround && opts.neighbours?.length ? (x, y) => {
    if (x >= 0 && y >= 0 && x <= tile.size && y <= tile.size) return sampleGround(x, y);
    nearbyGround ??= opts.neighbours.filter(other => other.zone === tile.zone && other.level === 0 &&
      other.size === tile.size && Math.abs(other.x - tile.x) <= 1 && Math.abs(other.y - tile.y) <= 1 &&
      (other.x !== tile.x || other.y !== tile.y)).map(other => ({
      x: other.originX - tile.originX, y: other.originY - tile.originY, tile: other,
    }));
    for (const other of nearbyGround) {
      const u = x - other.x, v = y - other.y;
      if (u >= 0 && v >= 0 && u <= tile.size && v <= tile.size) {
        other.sample ??= terrainSampler(other.tile);
        return other.sample(u, v);
      }
    }
    return sampleGround(x, y);
  } : sampleGround;
  // PTT1 encodes heights relative to a tile minimum, so a true zero can decode
  // a few millimetres above zero and accidentally suppress ground-floor doors.
  const islandDistrict = islandTownInTile(tile);
  const schistVillages = schistVillagesNearTile(tile);
  const centres = historicCentresNearTile(tile.zone, tile.originX, tile.originY, tile.size, true);
  const centreStyles = new Set(centres.map(centre => centre.style));
  const minHeightTolerance = islandDistrict ? ISLAND_MIN_HEIGHT_TOLERANCE : 0;
  return { tile, neighbours: opts.neighbours, detail, sampleGround, sampleSynthetic, islandDistrict, centres, centreStyles,
    minHeightTolerance, schistVillages, northernTown: northernTownContext(tile),
    context: arcadeContext(tile, opts.neighbours), quality: opts.quality,
    perimeterRoofs: detail > 0 && (tile.level ?? opts.level ?? 0) <= 1 && perimeterRoofEnabled(opts) };
}

function buildingGeometry(building, { tile, detail, islandDistrict, centres, centreStyles, minHeightTolerance, bayBudget, ringFor,
    estateRoofs,
    schistVillages, northernTown, utility, large, flight, southernTowns, roofscapes, villageRoofs, villageBudget,
    perimeterRoofs }, placement) {
  if (building.flags & SKIP || !(building.height > 0) || !Number.isFinite(building.height)) return;
  const ring = ringFor ? ringFor(building) : cleanRing(building.ring);
  if (!ring) return;
  // Keep low, ground-level utility structures such as metre-wide booths.
  // Even a short elevated part can leave a disconnected strip overhead.
  if ((building.height > 3.5 || building.minHeight > .02 || building.flags & BF.PART ||
      building.archetype === ARCH.ROOF_ONLY) && isSliver(ring)) {
    // A compact flue can be narrower than a metre. Keep rejecting
    // elongated strips and detached overhead fragments.
    if (!building.structureKind || building.minHeight > .02 || building.flags & BF.PART ||
        ring.some(([x, y]) => Math.hypot(x - ring[0][0], y - ring[0][1]) > 2)) return;
  }
  let holes = building.holes?.length ? building.holes.map(hole => cleanRing(hole, true)).filter(Boolean) : [];
  let triangulation = triangulateRings(ring, holes);
  if (!triangulation && holes.length) {
    // Retain a valid outer shell when an OSM inner ring touches the outline,
    // overlaps another courtyard or otherwise cannot be triangulated.
    triangulation = triangulateRings(ring);
    if (!triangulation) return;
    const retained = [];
    for (const hole of holes) {
      const candidate = triangulateRings(ring, [...retained, hole]);
      if (candidate) {
        retained.push(hole);
        triangulation = candidate;
      }
    }
    holes = retained;
  }
  if (!triangulation) return;
  const ground = placement?.z ??
    (Number.isFinite(building.groundZ) ? building.groundZ : Number.isFinite(building.baseZ) ? building.baseZ : 0);
  const base = Number.isFinite(building.baseZ) ? building.baseZ : ground;
  if (building.structureKind) {
    const bottom = building.minHeight > .02 ? ground + building.minHeight : Math.min(ground, base) - .5;
    if (!(bottom < ground + building.height) || !Number.isFinite(Math.fround(bottom))) return;
    return { ring, holes, triangulation, bottom, ground };
  }
  const estateRoof = estateRoofs && !placement ? belaVistaRoof(building,{ring,holes},tile) : undefined;
  const inCentreStyle = centreStyles.has(building.style);
  const { style } = building;
  const regionalStyle = style === STYLE.ALENTEJO_WHITE || style === STYLE.ALGARVE || style === STYLE.AZORES ||
    style === STYLE.MADEIRA || style === STYLE.TRAS_OS_MONTES || style === STYLE.MINHO_GRANITE ||
    style === STYLE.BEIRA_GRANITE;
  const area = detail > 0 || regionalStyle || inCentreStyle || schistVillages.length ? signedArea(ring) : 0;
  const appearance = building.appearanceCode ? decodeAppearanceCode(building.appearanceCode) : null;
  const coded = appearance?.appearanceCode !== undefined;
  const era = coded ? appearance.appearanceEra : building.appearanceEra;
  const carriedVariant = coded ? appearance.appearanceVariant : building.appearanceVariant;
  const variant = Object.hasOwn(STYLE_VARIANTS, carriedVariant) ? carriedVariant :
    regionalStyle ? legacyRegionalVariant(building, tile, ring, area, era) : '';
  const location = inCentreStyle ? historicCentreLocation(style, tile, ring, centres) : undefined;
  const centre = location && variant !== 'minho-solar'
    ? historicCentreAppearance(building, tile, ring, area, centres, location) : undefined;
  const northern = !location && !carriedVariant && !variant ? northernTown?.(building, ring, area, era) : undefined;
  const minho = centre?.centre.style === STYLE.MINHO_GRANITE && !centre.bays && !centre.centre.appearanceOnly
    ? centre : undefined;
  const height = centre?.height ?? building.height;
  const top = ground + (building.facadeArchetype === undefined ? height : Math.min(height, building.height));
  if (!Number.isFinite(Math.fround(top))) return;
  const thatchedFrame = variant === 'santana-thatch' && (building.roofShape === ROOF.GABLED ||
    (building.flags & BF.HEIGHT_ESTIMATED) && !building.tags?.['roof:shape']) &&
    !(building.flags & BF.PART) && !(building.minHeight > .02) && !building.tags?.['roof:height'];
  const sourceShape = estateRoof !== undefined ? ROOF.FLAT :
    thatchedFrame ? ROOF.GABLED : centre?.roofShape ?? building.roofShape ?? ROOF.FLAT;
  let roofShape = estateRoof === undefined && flight && !placement && !variant && !building.fabric && !centre?.bays && !minho &&
    ring.length <= 8 && !holes.length && !schistVillages.length && !roofscapes?.preserveHip(building,era)
    ? flightShape(building,sourceShape,style) : sourceShape;
  if (estateRoof === undefined && villageRoofs && !placement && !variant && !building.fabric && !centre && !location &&
      ring.length===4 && !holes.length && !schistVillages.length && isConvex(ring) &&
      !roofscapes?.preserveHip(building,era))
    roofShape = villageRoofShape(building,roofShape,style);
  const schist = schistVillages.length && !variant ? schistVillageFinish(building, tile, ring, area, schistVillages, era,
    roofShape, Number.isFinite(building.seed) ? building.seed : hash32(building.id ?? 0)) : undefined;
  const roofOnly = building.archetype === ARCH.ROOF_ONLY;
  const tolerance = building.style === STYLE.PORTO_HISTORIC || building.style === STYLE.EVORA_HISTORIC ||
    building.style === STYLE.ALENTEJO_WHITE || centre || schist || building.facadeArchetype !== undefined
    ? ISLAND_MIN_HEIGHT_TOLERANCE : minHeightTolerance;
  const min = !placement && building.minHeight > tolerance && Number.isFinite(building.minHeight) ? building.minHeight : 0;
  const southern = !placement && !roofOnly && southernTowns?.find(building, ring, area, ground, base, min, era);
  if (estateRoof === undefined && southern && !holes.length) roofShape = southernTowns.shape(southern, building, roofShape, area);
  const bottom = roofOnly || min > 0 || placement ? ground + min : Math.min(ground, base) - .5;
  if (bottom >= top || !Number.isFinite(Math.fround(bottom))) return;
  const roofHeight = thatchedFrame ? Math.max(building.roofHeight ?? 0, top - ground - .32) :
    centre?.roofHeight ?? building.roofHeight;
  let rise = Number.isFinite(roofHeight) && roofShape !== ROOF.NONE && roofShape !== ROOF.FLAT ?
    Math.max(0, Math.min(roofHeight, top - bottom - .01)) : 0;
  const gableDirection = thatchedFrame ? -1 : building.roofDirection;
  let pitch = rise > EPS && style === STYLE.ALGARVE && usesTesouraRoof(building, tile, ring, area, era)
    ? tesouraRoof(ring, gableDirection, top - rise, rise, holes.length > 0) : null;
  if (!pitch && rise > EPS) pitch = pitchedRoof(ring, roofShape, gableDirection, top - rise, rise, holes.length > 0);
  if (!pitch && building.fabric <= SHOWROOM && roofShape === ROOF.SKILLION && rise > EPS) {
    pitch = portoPitchedRoof(ring, holes, triangulation, roofShape, gableDirection, top-rise, rise);
  }
  if (!pitch && schist && (schist.slate || schist.canal) && rise > EPS) {
    pitch = portoPitchedRoof(ring, holes, triangulation, roofShape, gableDirection, top - rise, rise);
  }
  if (!pitch && utility && !centre && !min && !placement) {
    const extra = utility.pitch(building, ring, holes, triangulation, roofShape, top, rise);
    if (extra) { pitch = extra.result; rise = extra.rise; }
  }
  // Recover ordinary notched houses where the convex fitter had to give
  // up. Clip triangles independently so no roof spans a missing corner.
  const compactVillage = !detail && villageRoofs && villageBudget.remaining>0 &&
    (style===STYLE.MINHO_GRANITE || style===STYLE.TRAS_OS_MONTES || style===STYLE.AZORES) &&
    ordinaryVillageRoof(building);
  let retainedPackedRoof = false;
  if (!pitch && (flight || compactVillage) && rise > EPS && !holes.length && !variant && !placement &&
      !centre && !location && !schist && min<=.02 && (building.caop || compactVillage) && !building.landmark &&
      !(building.flags & BF.PART) && domestic.has(building.archetype) &&
      (roofShape === ROOF.HIPPED || roofShape === ROOF.GABLED) &&
      ring.length <= 10 && top - rise - ground >= 2.4 && top - rise - ground >= building.levels*2.15) {
    const fit = portoPitchedRoof(ring, holes, triangulation, roofShape, gableDirection, top-rise, rise);
    // Compare with the cost of the old recessed deck and its parapet.
    if (fit) {
      const cost=fit.faces.reduce((sum,p)=>sum+p.length-2,0)+2*(fit.walls.length-ring.length);
      const extra=Math.max(0,cost-triangulation.indices.length/3);
      if (flight && cost<=5*ring.length-2 || compactVillage && extra<=villageBudget.remaining) {
        pitch=fit;
        if (compactVillage) {
          // Use the compact flat-material batch this roof already occupied.
          retainedPackedRoof=true;
          villageBudget.remaining-=extra;
        }
      }
    }
  }
  if (!pitch && roofShape !== sourceShape && rise > EPS) {
    roofShape = sourceShape;
    pitch = portoPitchedRoof(ring,holes,triangulation,sourceShape,gableDirection,top-rise,rise);
  }
  if (!holes.length && southern)
    pitch = southernTowns.pitch(southern, building, ring, pitch, roofShape, top-rise, rise);
  if (large && !placement && !centre && !min)
    pitch=large.fold(building,ring,holes,roofShape,pitch,top,rise) || pitch;
  let eave = pitch ? top - rise : top;
  const finish = visualStyle(building, tile, ring, area, eave, ground, detail, islandDistrict, centre,
    { coded, era, variant, roofShape, town: Boolean(location), northern }, schist);
  if (!pitch && (finish.porto || finish.town || centre) && rise > EPS) {
    pitch = portoPitchedRoof(ring, holes, triangulation, roofShape, building.roofDirection, top - rise, rise);
    if (pitch) {
      eave = top - rise;
      setFacadeFloors(finish, building, area, eave, ground);
    }
  }
  // High and Ultra: a notched block or one around a courtyard, which the convex fitter gave up on,
  // gets a roof that falls to every eave instead of a flat deck in the colour of its tiles.
  if (!pitch && perimeterRoofs && rise > EPS && !placement && !roofOnly && !variant && estateRoof === undefined &&
      !(building.flags & BF.PART) && !building.landmark) {
    pitch = perimeterRoof(ring, holes, triangulation, roofShape, top - rise, rise);
    if (pitch) {
      eave = top - rise;
      setFacadeFloors(finish, building, area, eave, ground);
    }
  }
  if (detail === 0) {
    finish.lightTop = compactFacadeRoof(eave-ground,finish.midWall);
    finish.lightHeights = Math.min(255, Math.round(finish.floor * 10)) |
      (Math.min(255, Math.round(finish.ground * 10)) << 8);
  }
  // Large mapped terraces need a separate allowance for their many
  // frontage cuts. Ordinary roofs keep their existing per-tile allowance.
  const largeTerrace = building.archetype === ARCH.TERRACED_HOUSE && area >= 4000 && ring.length >= 24;
  if (bayBudget && centre?.bays && (!bayBudget.compact || largeTerrace) &&
      !variant && !pitch?.rooms && roofShape !== ROOF.NONE && !building.tags?.['roof:shape']) {
    const oldWallCount = (pitch?.walls?.length ?? ring.length) +
      holes.reduce((sum, hole, i) => sum + (pitch?.holeWalls?.[i]?.length ?? hole.length), 0);
    const oldRoofCount = pitch
      ? pitch.faces.reduce((sum, face) => sum + face.length - 2, 0)
      : triangulation.indices.length / 3;
    const oldCount = 2 * oldWallCount + oldRoofCount;
    const remaining = largeTerrace ? bayBudget.terraces : bayBudget.remaining;
    bayBudget.roadsAt ??= townRoads(tile.roads);
    const bays = townRoof(ring, holes, bayBudget.roadsAt, ground, eave, top, finish.rawSeed, oldCount + remaining, largeTerrace);
    if (bays) {
      const extra = Math.max(0, bays.triangles - oldCount);
      if (largeTerrace) bayBudget.terraces -= extra;
      else bayBudget.remaining -= extra;
      pitch = bays;
    }
  }
  return { ring, holes, triangulation, area, ground, top, bottom, roofShape, roofOnly, min, pitch, eave, estateRoof,
    finish, minho, centre, location, southern, era, retainedPackedRoof };
}

function portoFrontagesFor(building, geometry, environment, gradeAt, contour, courtyard = false) {
  const { finish, min, bottom, eave, ground, area } = geometry;
  return portoFrontages(contour, building, finish, min, bottom, eave, ground,
    environment.context.street(), gradeAt, environment.quality !== 'low', area, courtyard);
}

function collisionPlan(geometry, fronts) {
  const { ring, holes, bottom, top } = geometry;
  const baseZ = fronts[0]?.kind === 'terreiro' ? Math.min(bottom, ...fronts.map(front => front.baseZ)) : bottom;
  return { fronts, ring, holes, groundRing: recessedRing(ring, fronts), baseZ, topZ: top };
}

export function planBuildingArcades(tile, opts = {}) {
  const plans = new Map();
  if (tile.level !== 0 || opts.detail === 0) return plans;
  let environment;
  const terreiro = arcadeContext(tile, opts.neighbours).terreiro();
  const mapped = quarterOffices(renderSettlementBuildings(tile, opts.neighbours), opts);
  const marine = marineBuildingSupports(tile, mapped);
  for (const buildings of [mapped, opts.infillPlan ?? []]) for (const building of buildings) {
    if (building.flags & SKIP || building.levels < 2 || building.archetype === ARCH.ROOF_ONLY ||
        building.minHeight > ISLAND_MIN_HEIGHT_TOLERANCE) continue;
    const { style } = building;
    const terreiroFronts = terreiro?.fronts(building);
    if (!terreiroFronts && style !== STYLE.PORTO_HISTORIC && style !== STYLE.EVORA_HISTORIC &&
        style !== STYLE.ALENTEJO_WHITE && style !== STYLE.MINHO_GRANITE) continue;
    environment ??= buildingContext(tile, opts);
    if (!terreiroFronts && (style === STYLE.MINHO_GRANITE
      ? !environment.centres.some(centre => centre.name === 'Guimarães')
      : !environment.context.paths()?.near(building.ring))) continue;
    const placement = marine?.get(building);
    if (placement?.kind === 'drop' || placement?.kind === 'pontoon') continue;
    const geometry = buildingGeometry(building, environment, placement);
    if (!geometry) continue;
    const { ring, finish } = geometry;
    const gradeAt = placement ? () => placement.z :
      building.userData?.synthetic ? environment.sampleSynthetic : environment.sampleGround;
    const fronts = finish.porto ? portoFrontagesFor(building, geometry, environment, gradeAt, ring) : undefined;
    const open = planArcadeFrontages(building, geometry, { ...environment, fronts, gradeAt, terreiro, terreiroFronts });
    if (open.length) plans.set(building.ring, collisionPlan(geometry, open));
  }
  return plans;
}

export function buildBuildings(tile, opts = {}) {
  let mapped = quarterOffices(renderSettlementBuildings(tile, opts.neighbours), opts);
  const marine = marineBuildingSupports(tile, mapped);
  if (marine) mapped = mapped.filter(building => marine.get(building)?.kind !== 'drop');
  const infill = opts.infillPlan ?? planBuildingInfill(tile, opts);
  const buildings = infill.length ? [...mapped, ...infill] : mapped;
  const environment = buildingContext(tile, opts);
  const richPitched = opts.roofDetail !== false && opts.residentRoofscape === true &&
    (tile.level ?? opts.level ?? 0) <= 1 && detailPitchedRoof(opts.quality);
  const capTone = richPitched && ceramicCapTone(opts.quality);
  const ultraNear = opts.quality === 'ultra' && opts.nearWindowReveals && (tile.level ?? opts.level ?? 0) === 0;
  environment.estateRoofs=opts.belaVista!==false && opts.residentRoofscape===true &&
    (tile.level ?? opts.level ?? 0)<=1 && ['medium','high','ultra'].includes(opts.quality);
  const historicStreet = opts.historicStreets !== false && environment.detail>0 &&
    ['medium','high','ultra'].includes(opts.quality) && opts.residentRoofscape === true && historicStreetContext(tile);
  environment.villageRoofs = opts.villageRoofs !== false && opts.residentRoofscape === true &&
    (tile.level ?? opts.level ?? 0)<=1 && ['medium','high','ultra'].includes(opts.quality);
  if (environment.villageRoofs) environment.villageBudget={remaining:Math.min(195,Math.floor(mapped.length*.72))};
  environment.flight = opts.roofFlight !== false && tile.level === 0 && environment.detail > 0 &&
    (opts.quality === 'high' || opts.quality === 'medium' || ultraNear);
  if (environment.flight && environment.detail === 1)
    environment.southernTowns = southernTowns(tile, opts, mapped.length);
  const { detail, sampleGround, minHeightTolerance, context } = environment;
  const mappedVertices = detail > 0 && (mapped.length >= 128 || environment.centres.length)
    ? mapped.reduce((sum, b) => sum + (b.ring?.length ?? 0), 0) * .5 : 0;
  // Dense island tiles already have pitched silhouettes and a facade bay
  // stream. Keep their base job bounded while retaining full terrace roofs.
  const compact = detail === 1 && tile.zone !== ZONE.MAINLAND && mappedVertices > 4096;
  if (detail > 0 && environment.centres.length) {
    environment.bayBudget = { compact, remaining: Math.floor(mapped.length * .85),
      terraces: Math.min(900, Math.floor(mappedVertices * .5)) };
    const cleaned = new WeakMap();
    environment.ringFor = building => {
      const cached = cleaned.get(building);
      if (cached !== undefined) return cached;
      const ring = cleanRing(building.ring);
      cleaned.set(building, ring);
      return ring;
    };
  }
  const terreiro = detail > 0 ? context.terreiro() : null;
  const matchesFoodVenue = detail > 0 && (opts.level ?? tile.level ?? 0) === 0 ? foodVenueMatcher(tile.points) : undefined;
  const preferred = detail > 0 ? preferredWallEdges(mapped, minHeightTolerance, environment.ringFor) : undefined;
  const inset = detail > 0 && environment.centres.length && mapped.length &&
    (mapped.length > 1 || opts.neighbours?.length)
    ? partyWallIndex(tile, mapped, opts.neighbours, environment.ringFor) : undefined;
  const meshes = new Map();
  let startOfHouse;
  function group(key) {
    let mesh = meshes.get(key);
    if (!mesh) {
      const facades = key === 'bld.facade' || key === 'bld.glass';
      const estimate = facades || key === 'bld.facade.far' ? 16 : key.startsWith('bld.roof.tile') ? 12 : 4;
      const arcades = key === 'bld.roof.flat' && terreiro ? Math.ceil(terreiro.frontageMetres * 27) : 0;
      let capacity = buildings.length * estimate;
      if (mapped.length >= 128 && detail > 0) {
        // Ring edges predict shell demand better than record count. Roof
        // batches also expand near historic courtyards and parapets.
        if (key === 'bld.facade' || key === 'bld.roof.flat') capacity = Math.max(capacity, Math.ceil(mappedVertices * 4.75));
        if (key === 'bld.roof.tile') capacity = Math.max(capacity, Math.ceil(mappedVertices * 2.4));
      }
      mesh = new Mesh(key, Math.max(64, capacity + arcades), facades);
      if (richPitched && key === 'bld.roof.tile.far') mesh.roofFinish = new Uint16Array(mesh.positions.length / 3);
      meshes.set(key, mesh);
    }
    if (startOfHouse && !startOfHouse.has(mesh)) startOfHouse.set(mesh, [mesh.count, mesh.indexCount]);
    return mesh;
  }

  const periods = periodBatch(environment, opts);
  const regional = opts.regionalFinish !== false && detail === 1 && tile.level === 0 &&
    (opts.quality === 'high' || opts.quality === 'medium' || ultraNear);
  const houses = houseBatch(environment, opts);
  const village = villageContext(environment,opts);
  const roofscapes = environment.roofscapes = roofscapeContext(environment, opts);
  const modern = modernBatch(environment, opts);
  const islands = islandBatch(environment,opts);
  const large = environment.large = largeBatch(environment, opts, mapped);
  const utility = environment.utility = utilityBatch(mapped, opts, detail);
  const north = northFabric(environment, opts, buildings);
  const inland = inlandTownContext(environment, opts, mapped.length);
  const rows = regionalFacadeRows(tile, mapped, { ...opts, detail });
  const streetExtras = streetGeometry(tile,opts,context.street);
  const facadeOpts = streetExtras ? { ...opts, onNearWindowReveal(building, wall, opening, depth, range) {
    streetExtras.opening(building,wall,opening,range);
    opts.onNearWindowReveal?.(building,wall,opening,depth,range);
  } } : opts;
  const facadeRelief = facadeReliefContext(tile,facadeOpts,opts.streamedFacadeRelief ? buildings : mapped,
    opts.streamedFacadeRelief ? opts.detail : detail);
  const clutter = wallClutterBatch(opts, tile);
  // Hero detail (opt-in trial) replaces the wall trim with its own modelled shell and roofs.
  const heroShell = heroShellBatch(opts, tile);
  const trim = heroShell ?? wallTrimBatch(opts, tile);
  // Both passes see every wall; only the trim claims a wall's cornice.
  const wallSink = (clutter || trim) && ((building, geometry, gradeAt, court) => {
    const a = clutter?.walls(building, geometry, gradeAt, court), b = trim?.walls(building, geometry, gradeAt, court);
    return a && b ? wall => { a(wall); return b(wall); } : a ?? b;
  });
  const exteriorAccess = new WeakSet();
  // Trás-os-Montes uses the opening-aware pass with its own cell allowance.
  environment.stairSite = (ring,b,f,g) => exteriorAccess.has(b) || transmontanoStairs(b,g)
    ? undefined : stoneStairSite(ring,b,f,g,environment);
  environment.emitStair = (b,mesh,site,stone,porch,doorOffset) => {
    const first = mesh.indexCount;
    if (site.open) openStoneStair(mesh,site,stone,face,box);
    else stoneStair(mesh,site,stone,porch,doorOffset);
    exteriorAccess.add(b);
    opts.onExteriorStair?.(b,site,mesh.key,first,mesh.indexCount);
  };
  const coast=opts.coastPolish!==false && opts.modernPolish!==false && detail===1 &&
    tile.level===0 && (opts.quality==='high' || opts.quality==='medium' || ultraNear);
  const stepLimit=Math.max(1,Math.floor(mapped.length/(opts.quality==='medium' ? 24 : 12)));
  let stepSlots=stepLimit;
  const inlandStairs = [];
  const northernDetails = [];
  const nearRoofs = [], historicSlabs = [], pitchedDetails = [];
  const residents = [], detailedFlatRoofs = [];
  const residentsEnabled = opts.residentRoofscape === true && (tile.level ?? opts.level ?? 0) <= 1 &&
    ['medium','high','ultra'].includes(opts.quality);
  const suburbanShops = [];
  let shopSites, shopStreets;
  let regionalStacks = 0, infillId = 0, canopySupports;
  const { street } = context;
  for (const source of buildings) {
    const placement = marine?.get(source);
    const building = placement?.kind === 'pontoon' ? {
      ...source, archetype: ARCH.KIOSK, facadeArchetype: undefined, height: 2.45, levels: 1,
      minHeight: 0, roofShape: ROOF.FLAT, roofHeight: 0,
      material: MAT.PLASTER, flags: source.flags | BF.HAS_SHOPS,
    } : north && !placement ? north.prepare(source) : source;
    const geometry = buildingGeometry(building, environment, placement);
    if (!geometry) continue;
    if (building.structureKind) {
      const mesh = group('bld.roof.flat');
      const first = mesh.indexCount;
      structureShell(mesh, geometry, building);
      opts.onGeometry?.(building, mesh.key, first, mesh.indexCount);
      continue;
    }
    const { ring, holes, triangulation, ground, top, bottom, roofOnly, min, eave, finish, minho, centre } =
      geometry;
    let { pitch, roofShape } = geometry;
    if (matchesFoodVenue?.(ring, holes)) finish.appearance[1] |= FOOD_VENUE_FINISH;
    const near = detail === 2 && (!opts.detailCenter || ring.some(([x, y]) =>
      Math.hypot(x - opts.detailCenter[0], y - opts.detailCenter[1]) <= (opts.detailRadius ?? 150)));
    let stack = detail > 0 && geometry.estateRoof===undefined ? regionalChimney(finish.profile, finish.style) : '';
    const synthetic = building.userData?.synthetic;
    startOfHouse = synthetic || opts.onGeometry ? new Map() : undefined;
    const shell = group(finish.key);
    const wallBottom = roofOnly ? Math.max(eave - .22, bottom) : bottom;
    const groundBearing = !roofOnly && min === 0;
    if (regional && groundBearing && !synthetic && !placement && domestic.has(finish.arch) &&
        building.levels <= 3 && !(building.flags & BF.PART)) {
      finish.regional = finish.style === STYLE.MINHO_GRANITE ||
        finish.style === STYLE.TRAS_OS_MONTES || finish.style === STYLE.ALGARVE;
      // Tint the existing recessed deck only. Retain the original parapet,
      // pitch, explicit roof colours and all source dimensions.
      if (roofShape === ROOF.FLAT && finish.style === STYLE.ALGARVE && !validColor(building.roofColor))
        finish.terracePaving = finish.seed < .4 ? 0xdbac84 : 0xf3e9cf;
      if (pitch && finish.style === STYLE.MADEIRA && roofShape === ROOF.HIPPED &&
          !finish.slate && finish.roof?.covering !== 'thatch') finish.islandTile = true;
    }
    const craft = groundBearing && !synthetic && !placement && periods?.town(building,geometry);
    const house = !craft && groundBearing && !synthetic && !placement && houses?.prepare(building, geometry);
    if (groundBearing && !synthetic && !placement) modern?.prepare(building, geometry);
    const period = craft || groundBearing && !synthetic && !placement && periods?.prepare(building, geometry);
    if (utility && groundBearing && !synthetic && !placement && finish.arch >= ARCH.RETAIL_BOX)
      finish.utility = utility.prepare(building, geometry);
    if (north && groundBearing) north.collect(building, geometry);
    if (coast && !placement && !synthetic && !roofOnly && min<=.02 && finish.key==='bld.facade') {
      dressHousing(building,geometry,groundBearing && stepSlots>0);
      if (geometry.penthouse) stepSlots--;
    }
    if (village && !placement && !synthetic && groundBearing && !period && !craft &&
        village.prepare(building,geometry)) ({pitch,roofShape}=geometry);
    if (environment.flight && detail && !roofOnly && min<=.02 && !placement)
      flightFinish(building,geometry);
    if (islands && !placement && !synthetic) islands.prepare(building,geometry);
    if (geometry.southern) finishSouthernTown(building, geometry);
    if (detail > 0) removeInlandCeramics(building,finish,LINEAR_BYTES,opts.historicRowFinishes !== false);
    const complex=large && geometry.estateRoof===undefined && !placement && !synthetic && large.prepare(building,geometry);
    const residentUse = geometry.estateRoof===undefined && (!complex || complex.kind === DECK);
    if (residentsEnabled && opts.roofDetail !== false && !placement && !synthetic && (!complex || complex.kind === DECK))
      geometry.flatRoofDetail = flatRoofDetail(source,geometry,tile.zone,opts.quality);
    const inlandHome = groundBearing && !placement && !complex && inland?.find(building, geometry);
    if (inlandHome) finishInlandTown(building, geometry, inlandHome, LINEAR_BYTES);
    const regionalHome = groundBearing && !placement && !complex && roofscapes?.northern(building,geometry,source);
    if (regionalHome) northWallFinish(geometry,regionalHome,LINEAR_BYTES,building.levels);
    if (rows && groundBearing && !placement && !complex && !geometry.penthouse)
      finish.rowPaint = regionalRowPaint(rows.lookup.get(source.ring),finish,regionalHome,LINEAR_BYTES);
    const gradeAt = groundBearing ? (placement ? () => placement.z :
      synthetic ? environment.sampleSynthetic : sampleGround) : null;
    const priority = preferred ? wallPriority(building) : -1;
    const preferredEdges = priority >= 0 && priority < preferred.highest ? preferred.edges : undefined;
    const portoExtras = opts.quality !== 'low';
    const frontsFor = finish.porto && detail > 0
      ? (contour, courtyard) => portoFrontagesFor(building, geometry, environment, gradeAt, contour, courtyard) : null;
    const fronts = frontsFor?.(ring, false);
    const outline = fronts ? portoWallRing(fronts, pitch?.walls, pitch?.heightAt, eave, finish, ground) : pitch?.walls ?? ring;
    const square = finish.town && finish.style === STYLE.EVORA_HISTORIC && groundBearing && detail > 0
      ? context.giraldo() : undefined;
    const arcadeAt = finish.town && groundBearing && finish.ground >= 2.45
      ? edge => !(square && facesPlaza(edge, square.plaza)) &&
        townArcade(edge, context.plazas(), street, ground, building) : undefined;
    const edges = minho && roofShape !== ROOF.NONE && detail > 0 && groundBearing && opts.quality !== 'low'
      ? minhoEdges(ring) : null;
    const terreiroFronts = terreiro?.fronts(building);
    const open = finish.town || fronts || minho || terreiroFronts
      ? planArcadeFrontages(building, geometry, { context, fronts, edges, gradeAt, terreiro, terreiroFronts }) : undefined;
    const sobrado = open?.find(front => front.kind === 'sobrado');
    const wallOutline = open?.[0]?.kind === 'terreiro' ? splitTerreiroReturns(outline, open, eave) : outline;
    const wallInset = inset && !synthetic && !open?.length
      ? (a, b, bottom, top, length) => inset(building, a, b, bottom, top, length) : undefined;
    if (placement?.kind === 'mole' || placement?.kind === 'pontoon') {
      marineFoundation(group('bld.roof.flat'), geometry, placement);
    }
    const terrace=geometry.penthouse ? top-finish.floor : undefined;
    if (residentsEnabled && opts.regionalHomeSurfaces !== false && groundBearing && !placement &&
        !synthetic && !complex && !open?.length && !geometry.penthouse && !wallInset) {
      if (opts.belaVista !== false) finish.belaVista = belaVistaPaint(source,geometry,tile,true);
      if (finish.belaVista !== undefined) {
        finish.belaVistaAuthored = validColor(source.facadeColor);
        const storeys = belaVistaStoreys(source,eave-ground);
        finish.floor = finish.ground = (eave-ground)/storeys;
        const decimetres = Math.round(finish.floor*10);
        finish.lightHeights = decimetres | (decimetres<<8);
      }
      if (finish.belaVista === undefined) finish.regionalHomeSurface = regionalHomeSurface(source,geometry,tile.zone);
      // The island batch still owns its relief and terraces. Carry its exact
      // facade recipe into the streaming detail-two walls without extra meshes.
      if (opts.islandHomeDetail !== false && detail===2 && !finish.island &&
          (finish.style===STYLE.AZORES || finish.style===STYLE.MADEIRA)) {
        const kind=islandKind(source,geometry,tile);
        if (kind && (kind&7)!==SANTANA && !finish.modern && !(source.flags&BF.HISTORIC) && !source.heritage)
          finish.appearance[2]=(finish.appearance[2]&0xc000)|ISLAND|kind;
      }
    }
    if (residentsEnabled && residentUse && !placement && !synthetic && groundBearing && residentRoofEligible(source,geometry)) {
      const era = residentApartment(source,finish);
      if (era !== undefined) {
        if (opts.suburbanSurfaces !== false && !geometry.penthouse && !centre)
          finish.suburban = regionalApartmentSurface(source,finish,tile.zone,era,ground,tile,ring) ??
            suburbanSurface(source,finish,tile.zone,era);
        if (opts.suburbanCommerce !== false && tile.zone===ZONE.MAINLAND && shell.key==='bld.facade' &&
            !centre && !finish.porto && !open?.length && !wallInset && isSuburbanStyle(finish.style) &&
            source.levels>=4 && (source.flags & BF.HAS_SHOPS) && tile.points?.length &&
            suburbanShops.length<MAX_SUBURBAN_SHOPS) {
          shopSites ??= suburbanShopIndex(tile);
          shopStreets ??= frontageIndex(tile,opts.neighbours,true);
          const sites=shopSites(ring,holes,finish,shopStreets,
            (a,b)=>!overlapsPreferredWall(preferredEdges,priority,a,...b,wallBottom,eave));
          for (const site of sites.slice(0,MAX_SUBURBAN_SHOPS-suburbanShops.length))
            suburbanShops.push({site,source,finish,ground,gradeAt,shell});
        }
        if (finish.appearance) finish.appearance[1] |= era === 0 ? RESIDENT_EARLY : RESIDENT_LATE;
        if (finish.midWall === MID_WALL.apartment)
          finish.lightTop = compactFacadeRoof(eave-ground,era === 0 ? MID_WALL.early : MID_WALL.late);
        if (!pitch && roofShape === ROOF.FLAT && (finish.rawSeed & 3) === 0)
          finish.residentRoof = finish.rawSeed;
      }
    }
    if (historicStreet && groundBearing && !placement && !synthetic && !complex && !geometry.penthouse)
      finish.historicStreet=historicStreet(source,geometry);
    if (finish.historicStreet===STREET_PERIOD.timber && finish.balcony && edges) {
      const fronts=openMinhoEdges(edges,street(),eave,building);
      finish.historicBalcony=minhoBalconyEdge(fronts,sobrado,street(),finish,building,ground,eave);
    }
    const wallStart = shell.count;
    const windowRelief=facadeRelief?.get(source.ring);
    walls(shell, wallOutline, wallBottom, geometry.penthouse ? terrace+.94 : eave, ground, finish, gradeAt, groundBearing, preferredEdges, priority, arcadeAt,
      open?.length ? open : undefined, wallInset, windowRelief?.windows ? windowRelief : !open?.length && !geometry.penthouse && !placement &&
      (finish.belaVista===undefined || opts.streamedFacadeRelief)
        ? windowRelief : undefined,!open?.length && !geometry.penthouse && !placement,
      wallSink && groundBearing && !placement && !open?.length && !geometry.penthouse && !complex && !roofOnly &&
        shell.attrs ? wallSink(building,geometry,gradeAt) : undefined);
    const wallEnd = shell.count;
    if (groundBearing && !open?.length && shell.attrs && building.levels === 2 &&
        (regionalHome?.rural || transmontanoStairs(building,geometry)))
      geometry.stairWalls = () => stairWalls(shell,wallStart,wallEnd);
    if (geometry.penthouse) {
      const upper={...finish,appearance:[...finish.appearance],material:finish.belt,modern:null};
      upper.appearance[2]&=~(8*FAMILY);
      walls(shell,geometry.penthouse,terrace,top,ground,upper,undefined,false,undefined,undefined,undefined,
        undefined,undefined,windowRelief?.windows ? windowRelief : undefined);
    }
    for (const front of open ?? []) {
      const sobradoRear = front.kind === 'sobrado';
      const arcadeMesh = group(sobradoRear ? 'bld.roof.tile' : 'bld.roof.flat');
      const arcadeStart = arcadeMesh.count;
      const { ux, uy } = front;
      const arcadeBottom = front.baseZ ?? wallBottom;
      const stone = front.kind === 'terreiro' ? 0xd5c8ae : front.kind === 'giraldo' ? 0xb7aa93 : finish.trim;
      openArcade(arcadeMesh, front, arcadeBottom, stone, (back, ceiling) => {
        const [a, b] = back;
        const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const shop = { ...finish, flags: finish.flags | BF.HAS_SHOPS, ground: ceiling - ground, roofline: ceiling - ground,
          rowPaint: undefined };
        if (front.kind === 'giraldo' || front.kind === 'alentejo') {
          shop.red = LINEAR_BYTES[238]; shop.green = LINEAR_BYTES[232]; shop.blue = LINEAR_BYTES[220];
        }
        if (front.kind === 'terreiro') {
          shop.red = LINEAR_BYTES[182]; shop.green = LINEAR_BYTES[169]; shop.blue = LINEAR_BYTES[143];
        }
        const grade = ([x, y]) => gradeAt ? gradeWord(gradeAt(x + uy * .18, y - ux * .18), ground, arcadeBottom) : 32768;
        const fill = (from, to, p, q) => {
          const span = to - from;
          const start = wallQuad(shell, p, q, arcadeBottom, ceiling, ceiling, ground, uy, ux, 0, span);
          const leftGrade=grade(p), rightGrade=grade(q);
          shell.facadeVertices(start, shop, span, leftGrade, rightGrade, true, false, 0);
          if (windowRelief?.windows && shell.attrs) windowRelief.defer(shell,start,{
            a:p,b:q,length:span,ground,first:shell.indexCount-6,bottom:arcadeBottom-ground,
            ha:ceiling-ground,hb:ceiling-ground,nx:uy,nz:ux,leftGrade:(leftGrade-32768)*.01,
            rightGrade:(rightGrade-32768)*.01,wallBits:0,uvOrigin:0,frontageWidth:span,groundAccess:true,
            materialWord:shell.attrs.aFinish.array[start],motifWord:shell.attrs.aAppearance.array[start*4+2],
            placementWord:shell.attrs.aAppearance.array[start*4+3],
          },shop);
        };
        if (sobradoRear) {
          shop.red = LINEAR_BYTES[121]; shop.green = LINEAR_BYTES[100]; shop.blue = LINEAR_BYTES[81];
          shop.appearance = [shop.appearance[0], shop.appearance[1], 0, 0];
          shop.historicStreet = 0;
          const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          for (let bay = 0; bay < front.bays; bay++) {
            const from = bay / front.bays, to = (bay + 1) / front.bays;
            shop.bay = width / front.bays;
            shop.flags = (finish.flags & ~BF.HAS_SHOPS) | (bay % 2 ? BF.HAS_SHOPS : 0);
            fill(from*width, to*width, at(from), at(to));
          }
        } else fill(0, width, a, b);
      });
      if (sobradoRear) arcadeMesh.roofDetail.fill(ROOF_SURFACE.stack, arcadeStart, arcadeMesh.count);
      if (front.kind === 'giraldo') opts.onOpenGallery?.(building, front);
    }
    if (open?.length && opts.onArcades) opts.onArcades(building, collisionPlan(geometry, open));
    for (const [i, hole] of holes.entries()) {
      const roofWalls = pitch?.holeWalls?.[i];
      const contour = frontsFor
        ? portoWallRing(frontsFor(hole, true), roofWalls, pitch?.heightAt, eave, finish, ground)
        : roofWalls ?? hole;
      walls(shell, contour, wallBottom, eave, ground, finish, gradeAt,false,undefined,undefined,undefined,
        undefined,undefined,windowRelief?.windows ? windowRelief : undefined,false,
        wallSink && groundBearing && !placement && !open?.length && !geometry.penthouse && !complex && !roofOnly &&
          shell.attrs ? wallSink(building,geometry,gradeAt,true) : undefined);
    }
    const explicitRoofPaint = validColor(building.roofColor)
      ? roofPaint(building.roofColor, { pitched: Boolean(pitch), style: finish.style, seed: finish.rawSeed }) : undefined;
    const villageFinish=environment.villageRoofs && !complex && !placement && !synthetic &&
      villageRoofFinish(source,geometry,detail===0);
    if (villageFinish?.terrace) finish.terracePaving=villageFinish.color;
    if (roofShape !== ROOF.NONE) {
      const roof = group(pitch && !geometry.retainedPackedRoof
        ? (detail === 0 ? 'bld.roof.tile.far' : 'bld.roof.tile') : 'bld.roof.flat');
      if (finish.belaVista !== undefined)
        belaVistaRelief(roof,source,geometry,street(),gradeAt,detail>0,Boolean(streetExtras));
      if (finish.historicStreet && !open?.length && !wallInset && !minho && opts.detailCenter) {
        const front=facadeRelief?.get(source.ring)?.front;
        const slabs=historicSlabPlan(front,finish,geometry,building,street());
        if (slabs.length) historicSlabs.push({roof,front,slabs,finish,building});
      }
      const defaultFlat = finish.style === STYLE.ALGARVE ? 0xd5c8ae : DEFAULT_ROOF;
      const slate = villageFinish?.slate ?? finish.inlandSlate ?? finish.slate;
      const researched = pitch && slate ? (finish.schist ? VILLAGE_SLATE_COLORS : slateColors) :
        finish.roof?.colors ?? (pitch || finish.roof ? (finish.roofProfile ?? finish.profile)?.roof.colors : undefined);
      const color = explicitRoofPaint ?? geometry.estateRoof ?? villageFinish?.color ?? finish.clay ?? (!pitch && finish.modern ? finish.membrane :
        researched ? weightedColor(researched, hash32(finish.rawSeed, 0x726f6f63)) :
        pitch ? picked(finish.palette.roofColors, finish.rawSeed >>> 18) : defaultFlat);
      if (!placement && !synthetic) streetExtras?.collect(source,geometry,roof,color,gradeAt);
      if (pitch && !slate) trim?.roofColor(building,color);
      const heroRoof = Boolean(pitch && !slate && heroShell?.roof(building, geometry, color));
      const thatch = finish.roof?.covering === 'thatch';
      const wetRoof = residentsEnabled && detail > 0 && pitch && !slate &&
        (finish.style === STYLE.MINHO_GRANITE || finish.style === STYLE.AZORES) &&
        residentRoofEligible(source,geometry);
      const historicTesoura = finish.historicStreet>=STREET_PERIOD.algarve && pitch?.rooms > 1 &&
        pitch.rooms <= 3 && explicitRoofPaint===undefined;
      const slopeGeometry = villageFinish && pitch ? { ...geometry,finish:{wet:villageFinish.wet} } :
        wetRoof ? { ...geometry,finish:{...finish,wet:true} } : (finish.flight || historicTesoura) && geometry;
      const weather = detail > 0 && villageFinish?.fibre ? VILLAGE_FIBRE_FINISH :
        detail > 0 && !thatch && roofWeatherCode(building.id, finish.rawSeed,
        wetRoof || finish.flight && finish.wet ? STYLE.BEIRA_GRANITE : finish.style, color, slate,
        finish.flags, building.appearanceEra);
      const deckDetail = geometry.flatRoofDetail;
      const deckWeather = deckDetail?.code ?? weather;
      let deck = top;
      const roofStart = roof.count;
      let pitchedDetail, preparedPitchedEnd, capCode = 0;
      if (pitch) {
        const start = roof.count;
        const surface = (near ? ROOF_SURFACE.relief : 0) | (slate ? ROOF_SURFACE.slate : 0) |
          (finish.schist && finish.slate ? ROOF_SURFACE.schist : 0) | (finish.schist?.canal ? ROOF_SURFACE.canal : 0) |
          (finish.flight && !pitch.townBays && !minho && !pitch.rooms ? (finish.marseille ? ROOF_SURFACE.marselha : 0) :
          (finish.porto || finish.islandTile ? ROOF_SURFACE.marselha : 0) |
          (finish.town || minho || pitch.rooms || pitch.townBays || centre && finish.roof?.covering === 'clay-canal' ||
            regionalHome && !slate && roofShape === ROOF.HIPPED && !building.tags?.['roof:material'] ? ROOF_SURFACE.canal : 0) |
          (thatch ? ROOF_SURFACE.thatch : 0));
        const ceramic = richPitched && !geometry.retainedPackedRoof && !complex && !placement && !synthetic &&
          ceramicRoofCode(source, geometry, {
            marselha: Boolean(surface & ROOF_SURFACE.marselha),
            canal: Boolean(surface & ROOF_SURFACE.canal),
          }, explicitRoofPaint, slate, villageFinish?.fibre, thatch);
        capCode = capTone && ceramic ? ceramicTrimCode(ceramic) : 0;
        if (capCode) trim?.roofColor(building, color, capCode);
        if (ceramic) pitchedDetail = pitchedDetailPlan(source, geometry, ceramic, detail === 0,
          inset && (({x,y,ux,uy,length}) => {
            const half = length * .5;
            return inset(source,[x-ux*half,y-uy*half],[x+ux*half,y+uy*half],eave-.43,eave+.20,length) > 0;
          }));
        if (pitch.faceBays && explicitRoofPaint === undefined && !villageFinish) {
          for (const [i, patch] of pitch.faces.entries()) {
            const bayColor = weightedColor(finish.profile.roof.colors, hash32(finish.rawSeed, pitch.faceBays[i], 0x726f6f63));
            face(roof, patch, bayColor, weather, slopeGeometry, undefined, ceramic);
          }
        } else {
          for (const patch of pitch.faces) face(roof, patch, color, weather, slopeGeometry, villageFinish, ceramic);
        }
        preparedPitchedEnd = roof.count;
        if (surface) roof.roofDetail?.fill(surface, start, roof.count);
        if (finish.porto && detail > 0 && portoExtras) {
          const extra = portoRoofFixture(ring, pitch, finish.rawSeed);
          if (extra) {
            const start = roof.count;
            pitchedRoofExtra(roof, extra, pitch, color, finish.trim, false, finish.flight, capCode);
            roof.roofDetail.fill(ROOF_SURFACE.stack, start, roof.count);
          }
        } else if (!heroRoof && detail === 1 && finish.arch === ARCH.POMBALINE_BLOCK && finish.style === STYLE.LISBOA_BAIXA_CHIADO) {
          pombalineRoofDetails(roof, ring, building, pitch, finish, color, eave, capCode);
        }
      } else if (geometry.penthouse) {
        // The old outer wall continues up as the terrace guard. The inset
        // storey and its lid still reach the recorded roof elevation.
        parapet(roof,ring,holes,terrace+.94,{...finish,roof:{parapetHeight:.94}},0xc0ad95,0,deckDetail);
        face(roof,geometry.penthouse.map(p=>[...p,top]),color,deckWeather);
      } else {
        const useParapet = detail > 0 && !roofOnly && !noExtras.has(finish.arch) && top - bottom > 1.4;
        const rim=geometry.estateRoof!==undefined || useParapet || deckDetail || complex && !roofOnly && large.inset(complex);
        const deckFinish=geometry.estateRoof!==undefined ?
          {...finish,roof:{parapetHeight:.52},roofTrim:0xe6e1d3} :
          complex && !geometry.modern && top-ground>=5 && !finish.roof?.parapetHeight ?
          {...finish,roof:{parapetHeight:1.36}} : finish;
        const lowered = rim ? parapet(roof, ring, holes, top, deckFinish, color, deckWeather, deckDetail) : null;
        if (lowered === null) {
          const start = roof.count;
          horizontal(roof, triangulation, top, color);
          if (deckWeather) roof.roofFinish.fill(deckWeather, start, roof.count);
        } else deck = lowered;
      }
      if (finish.utility) utilityRoof(finish.utility, roof, roofStart, deck);
      if (complex && !deckDetail) large.collect(complex,roof,roofStart,deck);
      if (groundBearing && !synthetic) modern?.collect(building, geometry, deck);
      if (roofOnly || min > 0) horizontal(roof, triangulation, wallBottom, color, true);
      if (roofOnly && (tile.level ?? opts.level ?? 0) === 0) {
        canopySupports ??= canopySupportPlanner(tile, opts.neighbours, buildings, sampleGround);
        const firstVertex = roof.count, firstIndex = roof.indexCount;
        const posts = canopySupports(building, ring, holes, wallBottom);
        if (placement) for (const post of posts) post.base = placement.z;
        canopyColumns(roof, posts);
        if (posts.length) opts.onCanopySupports?.(building, posts, {
          key: roof.key, firstVertex, endVertex: roof.count, firstIndex, endIndex: roof.indexCount,
        });
      }
      if (!heroRoof && geometry.estateRoof===undefined && opts.detail === 2 && opts.streamedFacadeRelief && opts.detailCenter && opts.quality !== 'low' &&
          opts.nearRoofTrim !== false) {
        const [x,y]=opts.detailCenter;
        const distance=Math.min(...ring.map(p=>Math.hypot(p[0]-x,p[1]-y)));
        if (distance <= (opts.detailRadius ?? 150)) {
          const plan=nearRoofPlan(building,geometry);
          if (plan && (plan.edges.length || plan.seams.length || plan.tank))
            nearRoofs.push({building,roof,plan,deck,eave,color,distance,capCode});
        }
      }
      const beforeFixtures = roof.count;
      if (stack && regionalStacks < MAX_REGIONAL_STACKS &&
          regionalStack(roof, geometry, building, stack, deck, environment)) {
        regionalStacks++;
        opts.onRegionalChimney?.(building, stack);
      }
      const beforeVernacular = roof.count;
      if (detail > 0 && opts.quality !== 'low' && groundBearing &&
          (finish.variant === 'terceira-imperio' || finish.variant === 'olhao-terrace' || finish.olhaoMirante ||
            finish.profile.decoration.includes('external-stair'))) {
        vernacularDetails(roof, geometry, building, environment, deck, near);
      }
      const hasVernacularDetails = roof.count > beforeVernacular;
      if (!heroRoof && residentsEnabled && (residentUse || deckDetail?.estate) && !placement && !synthetic && groundBearing && !finish.porto) {
        const plans = (residentUse ? residentRoofPlans(source,geometry,tile.zone) : []).filter(plan=>pitch ?
          roof.count===beforeVernacular || plan.kind==='skylight' :
          plan.kind!=='algarve' || beforeFixtures===beforeVernacular);
        if (detail===0 && plans[0]?.era!==undefined) {
          // A compact parent can represent hundreds of roofs. Place the
          // first aerial and white tank before reserving larger bulkheads.
          const firstSolar = (plans[0].seed & 1)===0;
          for (const kind of firstSolar ? ['antenna','solar'] : ['solar','antenna']) {
            const index=plans.findIndex(plan=>plan.kind===kind);
            if (index>0) plans.unshift(...plans.splice(index,1));
          }
        }
        if (plans.length || deckDetail) {
          if (hasVernacularDetails) {
            let loX=Infinity,loY=Infinity,hiX=-Infinity,hiY=-Infinity;
            for(let vertex=beforeVernacular;vertex<roof.count;vertex++) {
              const x=roof.positions[vertex*3], y=-roof.positions[vertex*3+2];
              loX=Math.min(loX,x); loY=Math.min(loY,y); hiX=Math.max(hiX,x); hiY=Math.max(hiY,y);
            }
            geometry.preexistingRoof=[[loX,loY,hiX,hiY]];
          }
          if (plans.length) residents.push({building:source,geometry,roof,deck,plans,color,
            roomy:!pitch && plans[0].era!==undefined && (geometry.area || signedArea(ring))>=260});
          if (deckDetail) detailedFlatRoofs.push({building:source,geometry,roof,deck,detail:deckDetail,
            plans:residentFlatPlans(source,geometry),counts:{}});
        }
      }
      if (finish.island) islands.collect(building,geometry,roof,roofStart,deck,roof.count>beforeFixtures);
      if (period && roof.count === beforeFixtures) periods.collect(building, geometry, color);
      if (pitchedDetail && !heroRoof) pitchedDetails.push({ building: source, geometry, roof, deck, color, plan: pitchedDetail,
        existingFixture: roof.count > preparedPitchedEnd || period || finish.island || house });
      if (finish.village) geometry.roofTone=color;
      if (house) {
        house.decorated = roof.count > beforeFixtures;
        if (finish.farm) house.deck=deck;
        geometry.roofTone = color;
      }
      if (inland && geometry.stairWalls && transmontanoStairs(building,geometry) && !hasVernacularDetails)
        inlandStairs.push({building,geometry,roof,house});
      if (regionalHome && (regionalHome.solar || pitch))
        northernDetails.push({building,geometry,roof,house,
          plan:regionalHome,hasVernacularDetails,color});
      if (edges) {
        const detailMesh = group('bld.roof.tile');
        const start = detailMesh.count;
        minhoDetails(detailMesh, edges, sobrado, street(), finish, building, pitch, ground, bottom, eave, color);
        detailMesh.roofDetail.fill(ROOF_SURFACE.stack, start, detailMesh.count);
      }
    }
    if (fronts) for (const { spans } of fronts) {
      for (const front of spans) {
        if (!(front.bits & PORTO_WALL.balcony) || front.occluded) continue;
        const mesh = group('bld.roof.tile');
        const start = mesh.count;
        portoBalcony(mesh, front, finish.seed, finish.trim);
        mesh.roofDetail.fill(ROOF_SURFACE.stack, start, mesh.count);
      }
    }
    if (near && !finish.porto && !minho) {
      extras(group('bld.detail'), ring, finish, building, pitch, ground, bottom, eave, top, stack, explicitRoofPaint);
    }
    if (detail > 0 && building.userData?.yard) {
      villageYard(group('bld.roof.flat'), building.userData.yard, building, environment.sampleSynthetic);
    }
    if (startOfHouse) {
      if (synthetic) infillId++;
      for (const [mesh, [start, firstIndex]] of startOfHouse) {
        if (mesh.indexCount === firstIndex) continue;
        if (synthetic) (mesh.syntheticRanges ??= []).push({ start, end: mesh.count, id: infillId });
        opts.onGeometry?.(building, mesh.key, firstIndex, mesh.indexCount);
      }
    }
  }

  // Keep the new shell relief and the inset storey from growing the
  // existing allowances for roof fittings and projected house details.
  const reliefTriangles = facadeRelief?.emit ? facadeRelief.emit([...meshes.values()].reduce((sum,m)=>sum+m.indexCount/3,0))
    : facadeRelief ? [...facadeRelief.values()].reduce((sum,wall)=>sum+wall.triangles,0) : 0;
  const stepTriangles = 10*(stepLimit-stepSlots);
  const baseTriangles = (houses || periods) && [...meshes.values()].reduce((s,m)=>s+m.indexCount/3,0)
    - stepTriangles - reliefTriangles;
  if (historicSlabs.length) {
    const cap = streetExtras ? scale({low:216,medium:216,high:216},opts.quality) : 216;
    const share = streetExtras ? scale({low:.021,medium:.021,high:.021},opts.quality) : .021;
    let remaining=Math.min(cap,Math.floor([...meshes.values()].reduce((s,m)=>s+m.indexCount/3,0)*share));
    historicSlabs.sort((a,b)=>a.front.eyeDistance-b.front.eyeDistance || a.building.id-b.building.id);
    for (const {roof,front,slabs,finish,building} of historicSlabs) {
      if (slabs.length*12>remaining) continue;
      const first=roof.indexCount, start=roof.count;
      const tone=finish.historicStreet>=STREET_PERIOD.granite ? 0xaaa18d : 0xcbb99c;
      for (const {u,z,width} of slabs) {
        const [x,y]=wallPoint(front,u,.189);
        box(roof,x,y,z,front.ux,front.uy,width,.432,.141,tone,BOX_CAP.both);
      }
      roof.roofDetail?.fill(ROOF_SURFACE.stack,start,roof.count);
      remaining-=(roof.indexCount-first)/3;
      opts.onHistoricSlabs?.(building,slabs,{key:roof.key,first,end:roof.indexCount});
    }
  }
  modern?.emit(meshes, group, face, box, houses?.district, stepTriangles, reliefTriangles);
  utility?.emit(meshes, group, face, box);
  village?.emit(meshes, baseTriangles, face, box, reliefTriangles);
  north?.emit(meshes, baseTriangles, box, reliefTriangles);
  houses?.emit(meshes, baseTriangles, face, box, environment.emitStair, ledge, piercedStack, reliefTriangles);
  periods?.emit(meshes, baseTriangles, face, box, ledge, pitchedRoofExtra, reliefTriangles);
  large?.emit(baseTriangles || 0,box);
  islands?.emit(baseTriangles || 0,box);
  // Spend the inland stairs' own allowance after existing batches have
  // allocated their cornices, porches and roof fixtures.
  const stairShare = streetExtras ? scale({low:.05,medium:.05,high:.05},opts.quality) : .05;
  let stairAllowance = inlandStairs.length ? Math.floor(
    ([...meshes.values()].reduce((sum,m)=>sum+m.indexCount/3,0)-reliefTriangles)*stairShare) : 0;
  for (const {building,geometry,roof,house} of inlandStairs) {
    if (house?.exteriorAccess || exteriorAccess.has(building)) continue;
    const stair = inland.stair(building,geometry,stairAllowance);
    if (!stair) continue;
    const start = roof.count, firstIndex = roof.indexCount;
    environment.emitStair(building,roof,stair,stair.color,true,.065);
    stairAllowance -= (roof.indexCount-firstIndex)/3;
    roof.roofDetail?.fill(ROOF_SURFACE.stack,start,roof.count);
    opts.onGeometry?.(building,roof.key,firstIndex,roof.indexCount);
  }
  if (northernDetails.length) {
    const triangles = [...meshes.values()].reduce((sum,m)=>sum+m.indexCount/3,0)-reliefTriangles;
    const share = streetExtras ? scale({low:.017,medium:.017,high:.034},opts.quality)
      : opts.quality === 'high' ? .034 : .017;
    let spare = Math.floor(triangles*share);
    northernDetails.sort((a,b)=>Number(b.plan.rural)-Number(a.plan.rural) ||
      Number(b.plan.solar)-Number(a.plan.solar) || a.building.id-b.building.id);
    for (const entry of northernDetails) {
      if (spare < 10) break;
      const {building,geometry,roof,house,plan,hasVernacularDetails,color} = entry;
      if (!roof.roofDetail) continue;
      const {panel,stair,bin,eaves,seat} = roofscapes.attachments(building,geometry,plan,
        spare>=170 && !house?.exteriorAccess && !exteriorAccess.has(building) && !hasVernacularDetails,
        !geometry.minho && (plan.rural || geometry.finish.rawSeed % 5 === 0));
      const start = roof.count, first = roof.indexCount;
      const add = (cost, draw) => {
        if (spare < cost) return;
        const before = roof.indexCount;
        draw();
        spare -= (roof.indexCount-before)/3;
      };
      if (bin) add(70,()=>{
        domesticGranary(roof,bin,face,box);
        roofscapes.reserveGranary(bin);
      });
      if (stair) add(openStairTriangles(stair),()=>environment.emitStair(building,roof,stair,0x938776,true,.065));
      if (panel) add(10,()=>{
        const [x,y]=wallPoint(panel,panel.len*.5,.045);
        box(roof,x,y,geometry.ground+geometry.finish.ground-.28,panel.ux,panel.uy,.72,.16,.53,0xa9a092);
      });
      if (eaves) add(10,()=>ledge(roof,face,eaves,.03,eaves.len-.03,.46,seat-.19,.19,0xa05132,color,.075));
      if (roof.count === start) continue;
      roof.roofDetail.fill(ROOF_SURFACE.stack,start,roof.count);
      opts.onGeometry?.(building,roof.key,first,roof.indexCount);
    }
  }
  const pitchedCaps = new Set();
  const triangleTotal = () => [...meshes.values()].reduce((sum,m)=>sum+m.indexCount/3,0);
  const preDetailTriangles = triangleTotal();
  let pitchedSpent = 0;
  // Rounds 58-59 detail is a bounded share of the tile's own geometry, so a
  // small tile cannot grow past the tier multiplier (High 2x, Ultra 4x). A
  // fixed floor keeps near-empty tiles able to show their few roofs. Stacks
  // keep 30% of it back for the flat-roof and fitting passes below.
  // opts.roofDetail === false switches the Rounds 58-59 pass off (older budget tests measure without it).
  const detailTiers = opts.roofDetail === false ? 0 : scale({ low: 1, medium: 1, high: 1 }, opts.quality) - 1;
  let detailBudget = Math.floor(Math.max(2400, preDetailTriangles * .85) * detailTiers);
  const pitchedLimit = detail === 0 ? 4100 : 8100;
  let pitchedAllowance = Math.min(Math.floor(detailBudget * .7), scale({ low: 0, medium: 0, high: pitchedLimit }, opts.quality));
  const upgraded = [];
  pitchedDetails.sort((a,b) => a.plan.seed - b.plan.seed || a.building.id - b.building.id);
  for (const entry of pitchedDetails) {
    const { building, geometry, roof, plan, color } = entry;
    if (!plan.cost) continue;
    if (plan.cost > pitchedAllowance) continue;
    const first = roof.indexCount, start = roof.count;
    emitPitchedDetail(roof, plan, geometry.eave, color, face);
    roof.roofDetail?.fill(ROOF_SURFACE.stack, start, roof.count);
    if (capTone) roof.roofFinish?.fill(ceramicTrimCode(plan.code), start, roof.count);
    pitchedAllowance -= (roof.indexCount - first) / 3;
    pitchedSpent += (roof.indexCount - first) / 3;
    detailBudget -= (roof.indexCount - first) / 3;
    pitchedCaps.add(building.id);
    upgraded.push(entry);
    const range = { key: roof.key, first, end: roof.indexCount };
    opts.onPitchedRoofDetail?.(building, plan, range);
    opts.onGeometry?.(building, roof.key, first, roof.indexCount);
  }
  const roofCap = streetExtras ? scale({low:1152,medium:1152,high:1152},opts.quality) : 1152;
  const roofShare = streetExtras ? scale({low:.05,medium:.05,high:.05},opts.quality) : .05;
  let roofAllowance=nearRoofs.length ? Math.min(roofCap,Math.floor(
    [...meshes.values()].reduce((sum,m)=>sum+m.indexCount/3,0)*roofShare)) : 0;
  nearRoofs.sort((a,b)=>a.distance-b.distance || a.building.id-b.building.id);
  for(const {building,roof,plan,deck,eave,color,capCode} of nearRoofs){
    if(roofAllowance<6) break;
    if(pitchedCaps.has(building.id)) continue;
    const first=roof.indexCount, start=roof.count;
    roofAllowance-=emitNearRoof(roof,plan,eave,deck,color,roofAllowance,face,box);
    roof.roofDetail?.fill(ROOF_SURFACE.stack,start,roof.count);
    // Ceramic hosts are pitched, so these are only clay caps and eave courses.
    if(capCode) roof.roofFinish?.fill(capCode,start,roof.count);
    if(roof.indexCount>first) opts.onGeometry?.(building,roof.key,first,roof.indexCount);
  }
  // Spend a bounded share of each tile on silhouettes before the compact
  // geometry leaves the worker. All pieces reuse their host roof stream.
  // The new ceramic stacks are funded separately and must not inflate the
  // share that pays for the older rooftop fittings.
  const residentTriangles = triangleTotal() - pitchedSpent;
  residents.sort((a,b)=>a.plans[0].seed-b.plans[0].seed || a.building.id-b.building.id);
  const roomyRoofs = residents.filter(entry=>entry.roomy);
  const apartmentRoofs = residents.filter(entry=>!entry.roomy && entry.plans[0].era!==undefined);
  const terraceRoofs = residents.filter(({geometry,plans})=>!geometry.pitch &&
    plans[0].era===undefined && (plans[0].kind==='tank' || plans[0].kind==='solar') &&
    geometry.finish.style===STYLE.ALGARVE);
  const terraceSet = new Set(terraceRoofs);
  const houseRoofs = residents.filter(entry=>entry.plans[0].era===undefined && !terraceSet.has(entry));
  // Dense terrace ensembles need a larger number of much smaller objects.
  // The regional allowance only pays for the separate simple tank pass.
  const tankAllowance = Math.min(7800,terraceRoofs.length*7);
  let residentAllowance = Math.min(detail === 0 ? 5400 : 7200,Math.max(360,
    Math.floor(residentTriangles*(opts.quality==='medium' ? .24 : .70))))+tankAllowance;
  // Give each roof its first fittings before a large block claims its full
  // bank of antennas. Subsequent passes fill the larger apartment decks.
  const cappedRoofs = new Set([...pitchedCaps, ...nearRoofs.map(({building})=>building.id)]);
  const houseReserve = Math.min(houseRoofs.length*13,Math.floor(residentAllowance*.15));
  const apartmentReserve = Math.min(apartmentRoofs.length*16,Math.floor(residentAllowance*.13));
  const terraceAllowance = Math.min(terraceRoofs.length*19,Math.floor(residentAllowance*.84));
  const membraneRoofs = [];
  const detailedFlatByGeometry = new Map(detailedFlatRoofs.map(entry=>[entry.geometry,entry]));
  for (const [roofs,reserve] of [[roomyRoofs,houseReserve+apartmentReserve+terraceAllowance],
    [apartmentRoofs,houseReserve+terraceAllowance],[terraceRoofs,houseReserve],[houseRoofs,0]]) {
    const stages = Math.max(0,...roofs.map(entry=>entry.plans.length));
    for (let stage=0;stage<stages && residentAllowance-reserve>=10;stage++) {
      for (const {building,geometry,roof,deck,plans,color} of roofs) {
        const plan=plans[stage];
        if (!plan) continue;
        if (plan.cost>residentAllowance-reserve || plan.kind==='bulkhead' && geometry.modern?.site) continue;
        const first=roof.indexCount, start=roof.count;
        if (!residentRoofGeometry(roof,geometry,deck,plan,face,box,piercedStack,detail===0)) continue;
        const flat = detailedFlatByGeometry.get(geometry);
        if (flat) flat.counts[plan.kind]=(flat.counts[plan.kind] ?? 0)+1;
        const remaining = residentAllowance-reserve-(roof.indexCount-first)/3;
        const {finish,ring,top}=geometry;
        const contrast = !geometry.pitch && plan.era!==undefined && residentRoofContrast(finish);
        if (contrast && !geometry.residentMembrane && membraneRoofs.length<48) {
          membraneRoofs.push({ roof,geometry,deck,seed:plan.seed });
          geometry.residentMembrane=true;
        }
        if (remaining>=6 && !geometry.penthouse && top-deck>.3 && finish.residentRoof!==undefined) {
          const contour=offsetContour(ring,finish.modern ? .42 : .20);
          if (contour) residentParapetDrips(roof,contour,top,deck,finish.residentRoof,face,contrast);
          finish.residentRoof=undefined;
        }
        if (geometry.pitch && !(plan.seed & 3) && !cappedRoofs.has(building.id)) {
          const ridge=nearRoofPlan(building,geometry);
          if (ridge?.seams.length) emitNearRoof(roof,{...ridge,edges:[],seams:ridge.seams.slice(0,3)},
            geometry.eave,deck,color,Math.min(18,remaining),face,box);
          cappedRoofs.add(building.id);
        }
        roof.roofDetail?.fill(ROOF_SURFACE.stack,start,roof.count);
        residentAllowance-=(roof.indexCount-first)/3;
        opts.onResidentRoof?.(building,plan,{key:roof.key,first,end:roof.indexCount});
      }
    }
  }
  if (detailedFlatRoofs.length) {
    const cap = scale({ low:0,medium:0,high:detail===0 ? 690 : 920 },opts.quality);
    let remaining = Math.min(cap, detailBudget, Math.max(360,Math.floor(residentTriangles*.17)));
    detailedFlatRoofs.sort((a,b)=>a.detail.seed-b.detail.seed || a.building.id-b.building.id);
    for (const estate of [true,false]) {
      const roofs = detailedFlatRoofs.filter(entry=>entry.detail.estate===estate);
      const stages = Math.max(0,...roofs.map(entry=>entry.plans.length));
      for (let stage=0;stage<stages && remaining>=7;stage++) {
        for (const {building,geometry,roof,deck,plans,counts} of roofs) {
          const plan=plans[stage];
          if (!plan || plan.cost>remaining || (counts[plan.kind] ?? 0)>=plan.desired) continue;
          const first=roof.indexCount;
          if (!residentRoofGeometry(roof,geometry,deck,plan,face,box,piercedStack,detail===0)) continue;
          remaining-=(roof.indexCount-first)/3;
          detailBudget-=(roof.indexCount-first)/3;
          counts[plan.kind]=(counts[plan.kind] ?? 0)+1;
          opts.onResidentRoof?.(building,plan,{key:roof.key,first,end:roof.indexCount});
        }
      }
    }
  }
  for (const {roof,geometry,deck,seed} of membraneRoofs) residentMembraneRepair(roof,geometry,deck,seed,face);
  let pitchedFittings = Math.min(detailBudget, detail === 0 ? 512 : 1080);
  for (const { building, geometry, roof, deck, plan, color, existingFixture } of upgraded) {
    if (pitchedFittings < 66) break;
    if (existingFixture) continue;
    const first = roof.indexCount, start = roof.count;
    const fixture = placePitchedFixture(plan,geometry.residentSites);
    if (fixture && (!geometry.residentSites?.length || fixture.kind === 'skylight')) {
      pitchedRoofExtra(roof, fixture, geometry.pitch, color, geometry.finish.trim, true, true,
        capTone ? ceramicTrimCode(plan.code) : 0);
    } else if (!geometry.residentSites?.length && (plan.seed & 7) < 4) {
      const style = geometry.finish.style;
      const stone = style === STYLE.PORTO_HISTORIC || style === STYLE.MINHO_GRANITE ||
        style === STYLE.TRAS_OS_MONTES || style === STYLE.BEIRA_GRANITE;
      const kind = style === STYLE.ALGARVE ? 'algarve' : stone ? 'granite' : 'render';
      residentRoofGeometry(roof,geometry,deck,{ kind, seed: plan.seed },face,box,piercedStack,detail===0);
    }
    if (roof.indexCount === first) continue;
    pitchedFittings -= (roof.indexCount - first) / 3;
    roof.roofDetail?.fill(ROOF_SURFACE.stack, start, roof.count);
    opts.onGeometry?.(building, roof.key, first, roof.indexCount);
  }
  for (const {site,source,finish,ground,gradeAt,shell} of suburbanShops) {
    const first=shell.indexCount;
    const count=emitSuburbanShop(shell,site,finish,ground,gradeAt);
    if (count) opts.onSuburbanShop?.(source,site,{first,end:shell.indexCount});
  }
  const streetBase = streetExtras && [...meshes.values()].reduce((sum,m)=>sum+m.indexCount/3,0);
  facadeRelief?.emitWindows?.();
  streetExtras?.emit(streetBase,{ face,box,ledge },(roof,start)=>
    roof.roofDetail.fill(ROOF_SURFACE.stack,start,roof.count));
  if (trim?.candidates) {
    const roof = group(meshes.has('bld.roof.tile') ? 'bld.roof.tile' : 'bld.roof.flat');
    const start = roof.count;
    // Roofs that received the ceramic eave courses above keep them.
    const result = trim.emit(roof,context.street(),id => pitchedCaps.has(id));
    roof.roofDetail?.fill(ROOF_SURFACE.stack,start,roof.count);
    opts.onWallTrim?.(result);
  }
  if (clutter?.candidates) {
    // Same roof batch as the street extras: no new material or draw call.
    const roof = group(meshes.has('bld.roof.tile') ? 'bld.roof.tile' : 'bld.roof.flat');
    const start = roof.count;
    const result = clutter.emit(roof,box,context.street());
    roof.roofDetail?.fill(ROOF_SURFACE.stack,start,roof.count);
    opts.onWallClutter?.(result);
  }
  return [...meshes.values()].filter(mesh => mesh.indexCount > 0).map(mesh => mesh.buffers());
}
