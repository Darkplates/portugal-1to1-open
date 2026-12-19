import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { buildingStyleProfile, estimateLevels, floorHeights, nominalRoofRise, roofOptionFor } from '../../shared/archetypes.js';

// An office or a shop mapped inside a historic quarter is an old block with a
// new use, not a glass box or a retail shed. building=office|commercial
// classifies as CONTEMPORARY and building=retail as RETAIL_BOX when the tile
// is baked, which would line Rua Augusta with curtain walls and metal-clad
// boxes. Those footprints take the block type of their quarter and a tiled
// hipped roof, unless the map says they really are modern.
const quarterBlocks = new Map([
  [STYLE.LISBOA_BAIXA_CHIADO, ARCH.POMBALINE_BLOCK],
  [STYLE.LISBOA_ALFAMA_MOURARIA, ARCH.HISTORIC_TOWNHOUSE],
  [STYLE.LISBOA_BAIRRO_ALTO, ARCH.HISTORIC_TOWNHOUSE],
  [STYLE.PORTO_HISTORIC, ARCH.HISTORIC_TOWNHOUSE],
  [STYLE.EVORA_HISTORIC, ARCH.HISTORIC_TOWNHOUSE],
  [STYLE.SINTRA_ROMANTIC, ARCH.HISTORIC_TOWNHOUSE],
]);
const mapped = new Set([ARCH.CONTEMPORARY, ARCH.RETAIL_BOX]);
const excluded = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const modernMaterials = new Set([MAT.GLASS, MAT.METAL, MAT.CONCRETE]);
// Taller than any block of these quarters: a real tower keeps its glass.
export const QUARTER_OFFICE_LIMIT = Object.freeze({ levels: 8, height: 30, year: 1950, guessedArea: 1200 });

// The building as its quarter built it, or undefined when it stays as mapped.
export function quarterOffice(building) {
  const archetype = quarterBlocks.get(building.style);
  if (archetype === undefined || !mapped.has(building.archetype) || building.facadeArchetype !== undefined) return;
  if (building.flags & excluded || building.landmark || building.userData?.synthetic || building.minHeight > .02) return;
  if (modernMaterials.has(building.material)) return;
  if (parseInt(building.tags?.start_date, 10) >= QUARTER_OFFICE_LIMIT.year) return;
  const ring = building.ring ?? [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, area = 0;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]);
    minY = Math.min(minY, ring[i + 1]); maxY = Math.max(maxY, ring[i + 1]);
    const j = (i + 2) % ring.length;
    area += ring[i] * ring[j + 1] - ring[j] * ring[i + 1];
  }
  area = Math.abs(area) / 2;
  const seed = Number.isFinite(building.seed) ? building.seed >>> 0 : 0;
  const profile = buildingStyleProfile(archetype, building.style);
  const old = { ...building, archetype, sourceArchetype: building.archetype };
  if (building.archetype === ARCH.RETAIL_BOX) {
    // The shop stays on the ground floor of the old block.
    old.flags = (building.flags ?? 0) | BF.HAS_SHOPS;
    // The bake gives every retail floor the clearance of a big-box store, and one floor when the map
    // gives no height. An old block has the storeys of its quarter.
    const clearance = floorHeights(ARCH.RETAIL_BOX, building.style).floor;
    const guessed = Boolean(building.flags & BF.HEIGHT_ESTIMATED);
    // A large footprint the map says nothing about is more likely a market or a store hall than a block.
    if (guessed && area > QUARTER_OFFICE_LIMIT.guessedArea) return;
    const roof = Math.max(0, building.roofHeight ?? 0);
    const byClearance = building.levels >= 1 && Math.abs(building.height - roof - building.levels * clearance) < .05;
    if (guessed || byClearance) {
      const floors = floorHeights(archetype, building.style, area, seed, profile);
      old.levels = guessed ? estimateLevels(archetype, building.style, area, seed, profile) : building.levels;
      old.height = floors.ground + (old.levels - 1) * floors.floor + roof;
    }
  }
  if (old.levels > QUARTER_OFFICE_LIMIT.levels || old.height > QUARTER_OFFICE_LIMIT.height) return;
  // The bake forces a flat roof on these blocks. A mapped roof shape is kept.
  if ((building.roofShape ?? ROOF.FLAT) !== ROOF.FLAT || !(old.height > 0)) return old;
  const span = Math.min(maxX - minX, maxY - minY);
  if (!(span > 2)) return old;
  const option = roofOptionFor(profile, seed, ROOF.HIPPED);
  const rise = nominalRoofRise(ROOF.HIPPED, span, option, seed);
  // The mapped height was the parapet of the flat roof: the eave stays there and the ridge rises above it.
  return { ...old, roofShape: ROOF.HIPPED, roofHeight: rise, height: old.height + rise };
}

// High and Ultra only: Low and Medium keep the geometry their tests pin.
// Switch: `opts.quarterOffices === false` or
// `globalThis.PORTUGAL_QUARTER_OFFICES = 0` (tests that pin older counts).
export function quarterOfficesEnabled(opts = {}) {
  if (opts.quarterOffices === false) return false;
  const flag = globalThis.PORTUGAL_QUARTER_OFFICES;
  if (flag === 0 || flag === false || flag === '0') return false;
  return opts.quality === 'high' || opts.quality === 'ultra';
}

const resolved = new WeakMap();

// The tile's building list with every quarter office restored. The result is
// cached per list, so that every stage of a tile build sees the same objects.
export function quarterOffices(buildings, opts) {
  if (!buildings?.length || !quarterOfficesEnabled(opts)) return buildings;
  if (resolved.has(buildings)) return resolved.get(buildings);
  let adjusted;
  for (let i = 0; i < buildings.length; i++) {
    const old = quarterOffice(buildings[i]);
    if (!old) continue;
    adjusted ??= buildings.slice();
    adjusted[i] = old;
  }
  const result = adjusted ?? buildings;
  resolved.set(buildings, result);
  return result;
}
