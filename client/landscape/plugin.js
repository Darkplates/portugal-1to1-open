import { scale, scaleProfiles } from '../engine/quality-budgets.js';
import { mountainEntry } from './rural-mountain.js';
import { greeneryTile } from './greenery.js';
import { createGreenery } from './greenery-mesh.js';
import { roadsideEntry, rowTransform, valley } from './rural-roadside.js';
import { backshoreEntry } from './rural-backshore.js';
import { vineyardModel } from './vineyard.js';
import { bindUplandFrame } from './azores-uplands.js';
import { AERIAL_MODELS, CLIFF_SCATTER, MODEL, MONSANTO_TOR_MODELS, MONSANTO_TOR_NEAR_MODELS,
  STRIDE, TILE_INSTANCE_LIMIT, UPLAND_TOR_MODELS, UPLAND_TOR_NEAR_MODELS } from './build.js';
import { createLandscapeMaterial, createScatterMaterial } from './materials.js';
import { createGroundCover } from './ground-cover.js';
import { createWoodlandModels, modelData, patchWoodlandHandoff, streetWallModel, woodlandModel, WOODLAND_MODELS } from './models.js';
import { buildCliffPatch, cliffScatterFilter, hasCliffMaterial, hasCliffSurvey } from './cliffs.js';
import { buildBeachPatch, marinhaSurface } from './marinha.js';
import { coastalFeatures, coastalShards, prepareCoastalSurvey } from './coastal-survey.js';
import { applyVolcanicTerrainFinish, CLIFF_ROCK, cliffRockName, createCliffMaterial, hasVolcanicTerrainFinish } from './cliff-lithology.js';
import { volcanicCoverMask } from './volcanic-cover.js';
import { TREE_MODELS } from '../props/catalog.js';
import { BIOME, CLOSED_CANOPY, COVER, isSintraForest } from './biomes.js';
import { arrabidaCrownWeight, CROWN, crownColor, fanalParkWeight } from './canopy.js';
import { BOULDER_LOD, TOR_LOD } from './tor-detail.js';
import { graniteBasis, graniteHeightScale } from './granite-seat.js';
import { filterMonsantoTors, monsantoTorForm } from './monsanto.js';
import { snowUniforms } from '../sky/snow-climate.js';
import { snowCover } from './snow-surface.js';
import { createCoverEdges } from './cover-filter.js';
import { clusterMontadoCanopies } from './montado.js';
import { terrainSampler } from '../ground/terrain.js';
import { MONTADO_FAR } from '../props/montado.js';
import { coastBox, coastForTile } from '../ground/coast-source.js';
import { prepare as prepareRegionalData } from '../../shared/regional-data.js';
import { hasHeadlandProfiles, headlandSurface, submergeHeadlandSand } from './headlands.js';
import { classifySagresFoam, intersectsSagresRock, sagresOverlayIndices } from './sagres-shore.js';
import { cliffTransfers } from './cliff-job.js';
import { trackCamellia } from './camellia.js';
import { teaWallMaterials } from './tea-walls.js';
import { intersectsTeaEstate } from './tea.js';
import { CEREAL, cerealDistanceAt, cerealRangeScale, visitCereal } from './cereal.js';

export const QUALITY = scaleProfiles({
  low: { index: 0, distance: 0.62, budget: 28000, density: 0.50, forestNear: 55, forestFar: 360 },
  medium: { index: 1, distance: 0.83, budget: 75000, density: 0.75, forestNear: 85, forestFar: 550 },
  high: { index: 2, distance: 1, budget: 150000, density: 1, forestNear: 115, forestFar: 760 },
  ultra: { index: 3, distance: 1.3, budget: 265000, density: 1, forestNear: 150, forestFar: 980 },
}, ['budget']);

// [full density radius, last instance radius, relative priority]
// Main-thread time per frame for planning the grass around a moving eye.
const GREENERY_BUDGET_MS = 1.5;
const RANGE = [
  [180, 640, 1.4], [150, 415, 2], [125, 365, 1], [180, 440, 1.1],
  [100, 260, 0.85], [240, 680, 1], [190, 500, 1], [365, 850, 1.1],
  [325, 850, 1], [300, 760, 1], [180, 480, 1], [140, 500, 0.95],
  [105, 235, 0.78], [220, 650, 1.14], [550, 940, 1.8], [550, 940, 1.7],
  [190, 560, 1.5],
  [180, 465, 1.2], [320, 825, 1], [325, 850, 1], [410, 745, 1.35],
  [0, 0, 1.05], [0, 0, 0.85], [0, 0, 1.05], [0, 0, 1.12],
  [0, 0, 1.52], [0, 0, 1.05], null, [135, 410, 1.14],
];
const FOREST_TREES = new Set([MODEL.TALL_TREE, MODEL.PINE, MODEL.EUCALYPTUS, MODEL.CRYPTOMERIA, MODEL.TREE_FERN]);
const CULTURAL_RANGE = {
  [MODEL.EIRA]: [280, 280, 1.8], [MODEL.GRANARY]: [280, 280, 1.8],
  [MODEL.BOARDWALK]: [310, 310, 1.8], [MODEL.CYPRESS]: [410, 410, 1.3],
  [MODEL.ICE_PLANT]: [105, 235, 0.84],
  [MODEL.TEA_HEDGE]: [285, 285, 1.45],
  [MODEL.POIO]: [760, 760, 2.4], [MODEL.POIO_WINDBREAK]: [290, 290, 1.2],
};
const DRY_STONE_BIOMES = new Set([BIOME.AZORES, BIOME.MADEIRA, BIOME.MINHO,
  BIOME.TRAS_OS_MONTES, BIOME.BEIRAS, BIOME.DOURO, BIOME.ALENTEJO, BIOME.ALGARVE]);
export const DRY_STONE_LOD = Object.freeze({ radius: 54, tilePremium: 0.08, scenePremium: 0.018 });
const CROP_DETAIL = { radius: 40, budgetShare: 0.20 };
// Visible detail fades by the radius. The additional refresh margin keeps
// the same stem pair available as the player crosses the selection boundary.
const HIGH_WOODLAND_CAPS = { pine: 70, eucalyptus: 70, mixed: 34, cork: 16, holm: 16, olive: 92, laurel: 42 };
const woodlandCaps = tier => Object.fromEntries(Object.entries(HIGH_WOODLAND_CAPS)
  .map(([species, high]) => [species, scale({ high }, tier)]));

export const WOODLAND_LOD = Object.freeze({
  refresh: 4,
  settleSeconds: 0.32,
  budgetShare: 0.28,
  low: { radius: 34, overlap: 7, caps: { pine: 18, eucalyptus: 18, mixed: 8, cork: 6, holm: 6, olive: 16, laurel: 7 } },
  medium: { radius: 46, overlap: 8, caps: { pine: 36, eucalyptus: 36, mixed: 18, cork: 10, holm: 10, olive: 44, laurel: 20 } },
  high: { radius: 60, overlap: 10, caps: woodlandCaps('high') },
  ultra: { radius: 60, overlap: 10, caps: woodlandCaps('ultra') },
});
const PROP_TREES = new Set(Object.values(TREE_MODELS));
const UPLAND_TOR_LODS = new Map(UPLAND_TOR_MODELS.map((model, i) => [model, UPLAND_TOR_NEAR_MODELS[i]]));
const SHADOW_TORS = [...MONSANTO_TOR_NEAR_MODELS, ...UPLAND_TOR_NEAR_MODELS];

export function isMaquisCanopy(variant, zone, e, n) {
  return variant === CROWN.BROADLEAF && arrabidaCrownWeight(zone, e, n) > 0;
}

export function scatterShaderModel(model) {
  if (model === MODEL.MAQUIS_CANOPY) return MODEL.CANOPY;
  if (model === MODEL.MAQUIS_CANOPY_DETAIL) return MODEL.CANOPY_DETAIL;
  return model;
}

function planWoodland(ranked, observer, quality, lod, models) {
  const { refresh, budgetShare } = WOODLAND_LOD;
  const reach2 = (lod.radius + refresh) ** 2, watch2 = (lod.radius + TOR_LOD.anchorStep) ** 2;
  const limit = quality.budget * budgetShare;
  const candidates = [], picked = new Map(), speciesCounts = new Map(), firstExcluded = new Map(), groups = new Map();
  let watch = false, triangles = 0;
  for (const item of ranked) {
    const key = woodlandModel(item.renderModel, item.variant);
    if (!key) continue;
    const distance2 = (item.x - observer.e) ** 2 + (item.n - observer.n) ** 2 + (item.h - observer.h) ** 2;
    if (distance2 > watch2 || arrabidaCrownWeight(observer.zone, item.x, item.n) > 0) continue;
    watch = true;
    if (distance2 <= reach2) candidates.push({ item, key, distance2 });
  }
  // The earlier ordering is stable and gives ties a deterministic winner.
  candidates.sort((a, b) => a.distance2 - b.distance2);
  for (const { item, key, distance2 } of candidates) {
    const { species } = WOODLAND_MODELS[key];
    const count = speciesCounts.get(species) ?? 0;
    if (firstExcluded.has(species)) continue;
    const available = count < lod.caps[species] ? models.get(key) : undefined;
    if (!available || triangles + available.tris > limit) {
      firstExcluded.set(species, Math.sqrt(distance2));
      continue;
    }
    const { tris } = available;
    picked.set(item, { key, species, tris, distance2 });
    speciesCounts.set(species, count + 1);
    triangles += tris;
  }
  for (const [item, detail] of picked) {
    // Both the stem and the cutoff can move by one anchor step before the next plan.
    detail.end = Math.min(lod.radius, (firstExcluded.get(detail.species) ?? Infinity) - 2 * refresh);
    if (detail.end > 0 && detail.distance2 < (detail.end + refresh) ** 2) continue;
    picked.delete(item);
    triangles -= detail.tris;
  }
  return { picked, triangles, groups, watch };
}

export function planScatter(entries, observer, qualityName, catalogue, heritage, woodlandModels) {
  const maskedWalls = heritage?.maskedLineIds(observer.zone);
  const quality = QUALITY[qualityName] ?? QUALITY.high;
  const forestNear2 = quality.forestNear ** 2, forestFar2 = quality.forestFar ** 2;
  const wallNear2 = (DRY_STONE_LOD.radius * quality.distance) ** 2;
  const cropNearScore = (CROP_DETAIL.radius * quality.distance / RANGE[MODEL.CROP][2]) ** 2;
  const cerealScale = cerealRangeScale(quality);
  const cerealRadius = CEREAL.fadeEnd * cerealScale + CEREAL.anchorStep + Math.SQRT2;
  const cereals = [];
  const vineyardId = Object.keys(MODEL).length;
  const ranked = [];
  for (const tile of entries) {
    if (tile.zone !== observer.zone) continue;
    const dx = Math.max(tile.originX - observer.e, 0, observer.e - tile.originX - tile.size);
    const dy = Math.max(tile.originY - observer.n, 0, observer.n - tile.originY - tile.size);
    const socalcos = valley(tile);
    if (dx * dx + dy * dy > ((socalcos ? 1280 : 940) * quality.distance) ** 2) continue;
    if (catalogue[MODEL.WHEAT_BED] && dx * dx + dy * dy <= cerealRadius ** 2) {
      visitCereal(tile, observer, cerealRadius, (bale, x, n, h, yaw, variation, score, eastGrade, northGrade, margin) => {
        const model = bale ? MODEL.STRAW_BALE : MODEL.WHEAT_BED;
        const values = Float32Array.of(0, h, 0, yaw, 1, 1, 1, COVER.WHEAT, variation, 0);
        cereals.push({ model, values, i: 0, x, n, h, score, eastGrade, northGrade, cerealScale, margin });
      });
    }
    const wallTile = dx * dx + dy * dy <= wallNear2 && DRY_STONE_BIOMES.has(tile.biome) &&
      tile.groups.some(({ model }) => model === MODEL.WALL) ? tile : undefined;
    const omitCliffScatter = !tile.cliffScatterFiltered && tile.groups.some(({ model }) => CLIFF_SCATTER.has(model)) &&
      cliffScatterFilter(tile);
    for (const { model, values, lineId, tilts, backshore, roadside } of tile.groups) {
      if (lineId !== undefined && maskedWalls?.has(lineId)) continue;
      const upland = UPLAND_TOR_LODS.has(model), tor = model === MODEL.TOR || upland;
      const [full, far, priority] = roadside ? [360, 360, 2.4] :
        backshore ? (model === MODEL.GRASS ? [72, 254, 1] : [92, 275, 1.2]) :
        CULTURAL_RANGE[model] ?? RANGE[tor ? MODEL.TOR : model];
      const radius = far * quality.distance;
      const radius2 = radius ** 2;
      const forestTree = FOREST_TREES.has(model) || model === MODEL.OAK;
      // Only infer a grove in extensive Alentejo plantings. PEAR is also
      // the generic orchard fallback. Leave small fruit plots alone.
      const extensive = model === MODEL.ORCHARD && tile.biome === BIOME.ALENTEJO &&
        values.length / STRIDE >= 512;
      const northern = tile.biome === BIOME.MINHO || tile.biome === BIOME.TRAS_OS_MONTES;
      const renderModel = model === MODEL.OAK && tile.biome === BIOME.ALENTEJO ? MODEL.MONTADO_OAK : model;
      for (let i = 0; i < values.length; i += STRIDE) {
        const x = tile.originX + values[i], h = values[i + 1], n = tile.originY - values[i + 2];
        const dist2 = (x - observer.e) ** 2 + (n - observer.n) ** 2 + (h - observer.h) ** 2;
        if (model === MODEL.CROP && values[i + 7] === COVER.WHEAT && tile.cereal && tile.terrain &&
            dist2 < (CEREAL.fadeEnd + CEREAL.anchorStep) ** 2) {
          // A five-metre cluster can cross the edge even with its centre in
          // wheat. The cards already draw individually thinned stalks here.
          const x0 = values[i], y0 = -values[i + 2], yaw = values[i + 3];
          const u = Math.cos(yaw) * values[i + 4] * 0.5, v = Math.sin(yaw) * values[i + 4] * 0.5;
          if (cerealDistanceAt(tile, x0, y0) < CEREAL.margin ||
              cerealDistanceAt(tile, x0 - u, y0 - v) < CEREAL.margin + 0.70 ||
              cerealDistanceAt(tile, x0 + u, y0 + v) < CEREAL.margin + 0.70) continue;
        }
        // Treat linked flowering hedges as field boundaries. Random
        // thinning at this range otherwise breaks the line into dots.
        if (model === MODEL.SCRUB && values[i + 7] === 3 && tile.biome === BIOME.AZORES) {
          if (dist2 < (495 * quality.distance) ** 2) {
            ranked.push({ model, renderModel, values, i, x, h, n, hedge: true, score: dist2 / 3.24 });
          }
          continue;
        }
        if ((model === MODEL.TERRACE || model === MODEL.VINE) && values[i + 7] === COVER.TERRACE) {
          if (dist2 <= ((socalcos ? 1280 : 415) * quality.distance) ** 2) {
            const row = model === MODEL.VINE && catalogue[vineyardId];
            // Keep the 415 m neighbourhood and other scatter ahead of
            // the extended benches. The contour shader carries the rest.
            const distantBench = dist2 > (415 * quality.distance) ** 2;
            ranked.push({ model, renderModel: row ? vineyardId : model,
              values, i, x, h, n, distantBench, score: dist2 / 4 + (distantBench ? 4e6 : 0) });
          }
          continue;
        }
        let maquis = false;
        if (model === MODEL.CANOPY) {
          if (dist2 > forestFar2) continue;
          const park = values[i + 7] === CROWN.LAUREL && fanalParkWeight(tile.zone, x, n) > 0.05;
          maquis = !tile.maquisSurface && isMaquisCanopy(values[i + 7], tile.zone, x, n);
          // Stagger the handoff within the overlap band using the stable stem seed.
          if (dist2 < forestNear2 * (park || maquis ? 0.80 : 0.72 + 0.16 * values[i + 8])) continue;
        } else if (model === MODEL.TIL) {
          if (dist2 >= forestNear2 * 0.80) continue;
        } else if (tor) {
          // Keep piles together. The smaller upland stacks have a shorter reach.
          if (dist2 > ((upland ? 700 : 840) * quality.distance) ** 2) continue;
        } else if (forestTree && CLOSED_CANOPY.has(values[i + 7])) {
          const handoff = model === MODEL.TREE_FERN ? 0.50 : 0.77 + 0.23 * values[i + 8];
          if (dist2 > forestNear2 * handoff) continue;
        } else {
          if (dist2 > radius2) continue;
          if (far > full) {
            const t = Math.max(0, (Math.sqrt(dist2) - full * quality.distance) / ((far - full) * quality.distance));
            if (values[i + 8] >= quality.density * (1 - 0.88 * t)) continue;
          }
        }
        if (omitCliffScatter && CLIFF_SCATTER.has(model) && omitCliffScatter(x, n)) continue;
        // The worker uses PEAR for unclassified orchards. Keep the original
        // planting grid and payload, including the shared stem identity.
        const cover = values[i + 7];
        const variant = extensive && cover === COVER.PEAR ? COVER.OLIVE : cover;
        const broken = model === MODEL.TALL_TREE ? variant === COVER.LAUREL ||
          northern && (variant === COVER.HUMID_FOREST || variant === COVER.FOREST) :
          model === MODEL.CANOPY && (variant === CROWN.LAUREL || northern && variant === CROWN.BROADLEAF);
        ranked.push({ model, renderModel, variant, broken, values, i, x, h, n, score: dist2 / priority ** 2, tilts, maquis, wallTile,
          maquisSurface: tile.maquisSurface });
      }
    }
  }
  ranked.sort((a, b) => a.score - b.score || a.model - b.model || a.x - b.x || a.n - b.n || a.h - b.h);
  const groups = catalogue.map(() => []);
  const woodland = woodlandModels && planWoodland(ranked, observer, quality,
    WOODLAND_LOD[qualityName] ?? WOODLAND_LOD.high, woodlandModels);
  const detailPremium = catalogue[MODEL.CANOPY_DETAIL].tris - catalogue[MODEL.CANOPY].tris;
  // Spend a bounded share of the existing cap on crowns large enough on screen
  // to expose the silhouette. The forest still extends well past this near band.
  let distantBudget = quality.budget * 0.29;
  let detailBudget = quality.budget * 0.12;
  let torBudget = quality.budget * 0.12;
  let cropBudget = quality.budget * CROP_DETAIL.budgetShare;
  const wallTotals = new Map();
  let triangles = 0, count = 0;
  cereals.sort((a, b) => a.score - b.score || a.model - b.model || a.x - b.x || a.n - b.n);
  for (const item of cereals) {
    const tris = catalogue[item.model].tris;
    if (triangles + tris > quality.budget * CEREAL.budgetShare) continue;
    groups[item.model].push(item);
    triangles += tris;
    count++;
  }
  triangles += woodland?.triangles ?? 0;
  for (const item of ranked) {
    let model = item.renderModel;
    let monsantoNear;
    if (model === MODEL.TOR) {
      const form = monsantoTorForm(item.values, item.i, STRIDE);
      model = MONSANTO_TOR_MODELS[form];
      monsantoNear = MONSANTO_TOR_NEAR_MODELS[form];
    }
    if (model === MODEL.CANOPY && item.values[item.i + 7] === CROWN.LAUREL &&
        fanalParkWeight(observer.zone, item.x, item.n) > 0.05) model = MODEL.LAUREL_DOME;
    const crown = woodland?.picked.get(item);
    let tris = catalogue[model].tris;
    // Widen the earthen crossing under the harvest. Admit the entire
    // landing together so a tight triangle cap cannot strand a shed.
    const shed = model === MODEL.GREENHOUSE && item.values[item.i + 7] === COVER.SALT;
    if (shed || model === MODEL.SALT_MOUND) {
      tris += catalogue[MODEL.WALL].tris + (shed ? catalogue[MODEL.SALT_MOUND].tris : 0);
      if (triangles + tris > quality.budget) continue;
      const base = item.h + (shed ? 0.14 : 0);
      const deck = base + (shed ? 0.39 : 0.22);
      const place = (id, h, offset, dims) => {
        const values = item.values.slice(item.i, item.i + STRIDE);
        const dx = offset * Math.cos(values[3]), dn = offset * Math.sin(values[3]);
        values[0] += dx;
        values[1] = h;
        values[2] -= dn;
        if (dims) values.set(dims, 4);
        groups[id].push({ model: id, renderModel: id, values, i: 0, x: item.x + dx, n: item.n + dn,
          h, score: item.score });
        count++;
      };
      place(MODEL.WALL, base - 0.48, shed ? 1 : 0, [shed ? 10 : 4.7, deck - base + 0.48, shed ? 6.3 : 4.3, 51]);
      place(model, deck, 0);
      if (shed) place(MODEL.SALT_MOUND, deck, 4.2, [2.28, 1.06, 1.95, COVER.SALT]);
      triangles += tris;
      continue;
    }
    if (item.distantBench) {
      if (distantBudget < tris) continue;
      distantBudget -= tris;
    }
    if (triangles + tris > quality.budget) {
      if (crown) triangles -= crown.tris;
      continue;
    }
    if (model === MODEL.CANOPY && Math.max(item.values[item.i + 4], item.values[item.i + 5]) ** 2 >= item.score * 0.082 ** 2) {
      const sintra = observer.zone === 0 && isSintraForest(item.x, item.n);
      const detailed = sintra ? MODEL.SINTRA_CANOPY : MODEL.CANOPY_DETAIL;
      const premium = sintra ? catalogue[detailed].tris - tris : detailPremium;
      if (detailBudget >= premium && triangles + tris + premium <= quality.budget &&
          (sintra || Math.max(item.values[item.i + 4], item.values[item.i + 5]) ** 2 >= item.score * 0.145 ** 2)) {
        model = detailed;
        tris += premium;
        detailBudget -= premium;
      }
    }
    if (model === MODEL.ORCHARD && item.values[item.i + 7] === COVER.CHESTNUT) {
      const chestnutTris = catalogue[MODEL.CHESTNUT_NEAR].tris;
      if (triangles + chestnutTris <= quality.budget) {
        model = MODEL.CHESTNUT_NEAR;
        tris = chestnutTris;
      }
    }
    const uplandNear = UPLAND_TOR_LODS.get(model);
    const near = uplandNear ?? monsantoNear ?? (model === MODEL.GRANITE_BOULDER ? MODEL.GRANITE_BOULDER_NEAR : undefined);
    if (near !== undefined) {
      const lod = model === MODEL.GRANITE_BOULDER ? BOULDER_LOD : TOR_LOD;
      const premium = (catalogue[near]?.tris ?? Infinity) - tris;
      const { tilts, values, i } = item;
      const k = i / STRIDE * 2;
      const east = tilts?.[k] ?? 0, north = tilts?.[k + 1] ?? 0;
      const heightScale = tilts && uplandNear === undefined ? graniteHeightScale(values[i + 8]) : 1;
      const centre = 0.5 * values[i + 5] * heightScale / Math.hypot(east, 1, north);
      if (torBudget >= premium && triangles + tris + premium <= quality.budget &&
          (item.x - east * centre - observer.e) ** 2 + (item.n - north * centre - observer.n) ** 2 +
          (item.h + centre - observer.h) ** 2 < (lod.fadeEnd + lod.anchorStep) ** 2) {
        model = near;
        tris += premium;
        torBudget -= premium;
      }
    }
    // Reserve room for the visible stalks even when distant scatter fills the cap.
    if (model === MODEL.CROP && item.score < cropNearScore && cropBudget > 0) {
      const kind = item.values[item.i + 7];
      const close = kind === COVER.WHEAT ? MODEL.WHEAT_NEAR : kind === COVER.CORN ? MODEL.MAIZE_NEAR : undefined;
      const handoff = 0.82 + 0.18 * item.values[item.i + 8];
      const premium = (catalogue[close]?.tris ?? Infinity) - tris;
      if (premium <= cropBudget && triangles + tris + premium <= quality.budget &&
          item.score < cropNearScore * handoff ** 2) {
        model = close;
        tris += premium;
        cropBudget -= premium;
      }
    }
    triangles += tris;
    if (item.wallTile) wallTotals.set(item.wallTile, (wallTotals.get(item.wallTile) ?? 0) + tris);
    count++;
    if (item.maquis) model = model === MODEL.CANOPY ? MODEL.MAQUIS_CANOPY : MODEL.MAQUIS_CANOPY_DETAIL;
    const instance = model === item.model ? item : { ...item, model };
    if (crown) {
      instance.woodlandEnd = crown.end;
      let stems = woodland.groups.get(crown.key);
      if (!stems) woodland.groups.set(crown.key, stems = []);
      stems.push(instance);
      count++;
    }
    // A basalt footing beneath the hydrangea follows the same grade.
    // Charge it to the ordinary wall draw and triangle limit.
    if (item.hedge && triangles + catalogue[MODEL.WALL].tris <= quality.budget) {
      const { values, i } = item;
      const base = values.slice(i, i + STRIDE);
      base[4] /= 1.32;
      base[5] = 0.94;
      base[6] = 0.61;
      base[7] = 2;
      groups[MODEL.WALL].push({ ...item, model: MODEL.WALL, values: base, i: 0 });
      triangles += catalogue[MODEL.WALL].tris;
      count++;
    }
    groups[model].push(instance);
  }
  const walls = groups[MODEL.WALL];
  if (wallTotals.size && walls.length) {
    const premium = catalogue[MODEL.WALL_NEAR].tris - catalogue[MODEL.WALL].tris;
    const upgrades = [];
    for (const [index, item] of walls.entries()) {
      const length = item.values[item.i + 4];
      const dist2 = (item.x - observer.e) ** 2 + (item.n - observer.n) ** 2 + (item.h - observer.h) ** 2;
      if (!item.wallTile || dist2 >= wallNear2 || length < 0.9 || length > 8 ||
          (upgrades.length + 1) * premium > quality.budget * DRY_STONE_LOD.scenePremium) continue;
      const tileBudget = wallTotals.get(item.wallTile);
      if (tileBudget * DRY_STONE_LOD.tilePremium < premium) continue;
      wallTotals.set(item.wallTile, tileBudget - premium / DRY_STONE_LOD.tilePremium);
      upgrades.push(index);
    }
    // At saturation, free room from the least important distant submissions.
    // Keep the continuous wall and tea rows intact.
    while (triangles + upgrades.length * premium > quality.budget) {
      let furthest = 85 ** 2, model;
      for (let i = 0; i < groups.length; i++) {
        if (i === MODEL.WALL || i === MODEL.TEA_HEDGE) continue;
        const score = groups[i].at(-1)?.score;
        if (score > furthest) {
          furthest = score;
          model = i;
        }
      }
      if (model === undefined) upgrades.pop();
      else {
        groups[model].pop();
        triangles -= catalogue[model].tris;
        count--;
      }
    }
    for (const index of upgrades) groups[MODEL.WALL_NEAR].push({ ...walls[index], model: MODEL.WALL_NEAR });
    for (let i = upgrades.length - 1; i >= 0; i--) walls.splice(upgrades[i], 1);
    triangles += upgrades.length * premium;
  }
  const draws = groups.filter(group => group.length).length + (woodland?.groups.size ?? 0);
  return { groups, triangles, count, draws, ...(woodland && { woodland: woodland.groups, woodlandWatch: woodland.watch }) };
}

// Props are assembled independently before the landscape worker result arrives.
// Retain mapped specimens where the landscape supplies its own trees or crops.
export function forestPropFilter(data) {
  const shapeRows = rowTransform(data?.roadside?.roots);
  if (!data?.hasClosedCanopy && !data?.hasPoioCrops) return shapeRows;
  const { side, mask, size, mappedTrees } = data;
  const mapped = new Set();
  for (let i = 0; i < mappedTrees.length; i += 2) mapped.add(`${mappedTrees[i]},${mappedTrees[i + 1]}`);
  const scale = side / size;
  return matrices => {
    let kept;
    for (let i = 0; i < matrices.length; i += 16) {
      const x = matrices[i + 12], z = matrices[i + 14];
      const col = Math.floor(x * scale), row = Math.floor(-z * scale);
      const kind = row >= 0 && row < side && col >= 0 && col < side ? mask[(row * side + col) * 4 + 1] : COVER.NONE;
      const covered = CLOSED_CANOPY.has(kind) || kind === COVER.MADEIRA_BANANA_POIO || kind === COVER.MADEIRA_VINE_POIO;
      if (covered && (!mapped.size || !mapped.has(`${x},${z}`))) {
        kept ??= Array.from({ length: i / 16 }, (_, index) => index * 16);
      } else {
        kept?.push(i);
      }
    }
    if (!kept) return shapeRows ? shapeRows(matrices) : matrices;
    const result = new Float32Array(kept.length * 16);
    for (const [index, offset] of kept.entries()) result.set(matrices.subarray(offset, offset + 16), index * 16);
    return shapeRows ? shapeRows(result) : result;
  };
}

function filterTileProps(THREE, group, data, releases) {
  const filter = forestPropFilter(data);
  if (!filter) return;
  for (const mesh of group.children) {
    const key = mesh.userData?.meshKey;
    if (!mesh.isInstancedMesh || mesh.instanceColor || !key?.startsWith('prop.')) continue;
    const model = key.slice(5).replace(/@far$/, '');
    if (!PROP_TREES.has(model) && !(data.hasPoioCrops && model === 'orange-laden')) continue;
    const { instanceMatrix, count, boundingBox, boundingSphere } = mesh;
    const matrices = filter(instanceMatrix.array);
    if (matrices === instanceMatrix.array) continue;
    mesh.boundingBox = mesh.boundingSphere = null;
    mesh.count = matrices.length / 16;
    if (mesh.count) {
      // r170 disposes per-mesh instance buffers through the mesh's dispose event.
      // Dispose before changing the attribute so repeated hide/show does not leak buffers.
      mesh.dispose();
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(matrices, 16);
    }
    releases.push(() => {
      if (mesh.instanceMatrix !== instanceMatrix) {
        mesh.dispose();
        mesh.instanceMatrix = instanceMatrix;
      }
      mesh.count = count;
      mesh.boundingBox = boundingBox;
      mesh.boundingSphere = boundingSphere;
    });
  }
}

function clusterTileMontado(THREE, group, data, payload, releases) {
  if (!data?.mask?.length || data.level < 1 || data.level > 2 || !payload.terrain) return;
  for (const mesh of group.children) {
    if (!mesh.isInstancedMesh || mesh.userData?.meshKey !== `prop.${MONTADO_FAR}@far`) continue;
    const { instanceMatrix, boundingBox, boundingSphere } = mesh;
    const matrices = clusterMontadoCanopies(instanceMatrix.array, data, terrainSampler(payload));
    if (matrices === instanceMatrix.array) continue;
    mesh.dispose();
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(matrices, 16);
    mesh.boundingBox = null;
    mesh.boundingSphere = null;
    releases.push(() => {
      mesh.dispose();
      mesh.instanceMatrix = instanceMatrix;
      mesh.boundingBox = boundingBox;
      mesh.boundingSphere = boundingSphere;
    });
  }
}

function terrainMeshes(group) {
  const meshes = [];
  group.traverse(object => {
    const key = object.userData?.meshKey;
    if (object.isMesh && (key === 'gnd.terrain' || key === 'fallback.terrain')) meshes.push(object);
  });
  return meshes;
}

function makeVolcanicTexture(THREE, { side, pixels, marine }) {
  const texture = new THREE.DataTexture(pixels, side, side, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return { texture, side, marine };
}

function warnCliff(ctx, tileKey, reason) {
  const development = ctx.settings?.development ?? ['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname);
  if (development) console.warn(`Landscape cliff patch for ${tileKey}: ${reason}`);
}

function installCliffPatch(ctx, group, terrainMesh, key, payload, cache, cliffMaterial, shards, headland, result) {
  const { THREE } = ctx;
  const original = terrainMesh.geometry;
  const livePosition = original.getAttribute('position');
  const buffers = payload.meshes?.find(mesh => mesh.key === 'gnd.terrain');
  if (!livePosition || !buffers || livePosition.itemSize !== 3 || livePosition.array.length !== buffers.positions.length) {
    warnCliff(ctx, key, 'terrain buffer and live grid do not match');
    return undefined;
  }
  const quality = ctx.settings?.quality ?? 'high';
  let prepared = result ?? cache.get(livePosition);
  if (!result && (prepared?.quality !== quality || prepared.key !== key || prepared.buffers !== buffers)) {
    const liveMesh = { ...buffers, positions: livePosition.array,
      normals: original.getAttribute('normal')?.array ?? buffers.normals, indices: original.index?.array ?? buffers.indices };
    prepared = { key, buffers, quality, patch: buildCliffPatch(liveMesh, payload, quality, undefined, shards, headland) };
    cache.set(livePosition, prepared);
  }
  const { patch } = prepared;
  if (!patch) {
    if (!result && hasCliffSurvey(payload, shards)) warnCliff(ctx, key, 'unsupported terrain grid for the surveyed cut');
    return undefined;
  }

  const ground = new THREE.BufferGeometry();
  const position = patch.rasterOnly ? livePosition : new THREE.BufferAttribute(patch.ground.positions, 3);
  if (patch.rasterOnly) {
    for (const [name, attribute] of Object.entries(original.attributes)) ground.setAttribute(name, attribute);
    ground.boundingBox = original.boundingBox;
    ground.boundingSphere = original.boundingSphere;
  } else {
    ground.setAttribute('position', position);
    ground.setAttribute('aGroundUv', new THREE.BufferAttribute(patch.ground.uv, 2));
  }
  ground.setIndex(new THREE.BufferAttribute(patch.ground.indices, 1));
  if (patch.ground.normals) ground.setAttribute('normal', new THREE.BufferAttribute(patch.ground.normals, 3));
  else if (!patch.rasterOnly) ground.computeVertexNormals();
  const faces = patch.faces.map(batch => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(batch.positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(batch.uv, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(batch.colors, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(batch.normals, 3));
    const face = new THREE.Mesh(geometry, cliffMaterial(batch.rock));
    face.name = batch.rock === CLIFF_ROCK.CALCARENITE ? 'landscape.algarve-cliff' : 'landscape.cliff.' + cliffRockName(batch.rock);
    face.userData ??= {};
    face.userData.meshKey = 'landscape.cliff.' + cliffRockName(batch.rock);
    face.receiveShadow = true;
    face.castShadow = !patch.rasterOnly;
    return face;
  });
  let active = true;
  const mount = () => {
    if (!active || terrainMesh.geometry !== original) return;
    terrainMesh.geometry = ground;
    for (const face of faces) {
      group.add(face);
      face.updateWorldMatrix(false, false);
    }
  };
  const compiler = ctx.services.programs;
  let pending;
  if (compiler && faces.length) {
    const staged = new THREE.Group();
    staged.add(...faces);
    pending = compiler.prepareWorld(staged);
  }
  if (pending) pending.then(mount);
  else mount();
  const release = () => {
    active = false;
    if (terrainMesh.geometry === ground) {
      // Ocean may have already restored the original-size position onto our
      // replacement. Forward that restore to its original owner.
      const restored = ground.getAttribute('position');
      if (restored !== position && restored?.array.length === livePosition.array.length) {
        original.dispose();
        original.setAttribute('position', restored);
        original.boundingBox = ground.boundingBox;
        original.boundingSphere = ground.boundingSphere;
      }
      terrainMesh.geometry = original;
    }
    ground.dispose();
    for (const face of faces) {
      face.removeFromParent();
      face.geometry.dispose();
    }
  };
  return { release, pending };
}

function cliffWorker() {
  const worker = new globalThis.Worker(new URL('./cliff-worker.js', import.meta.url), { type: 'module', name: 'landscape-cliffs' });
  const waiting = new Map();
  let id = 0, active, stopped;
  function dispatch() {
    if (active || stopped) return;
    const entry = waiting.values().next().value;
    if (!entry) return;
    active = entry;
    const { id, input, shards } = entry;
    try { worker.postMessage({ id, input, shards }, cliffTransfers(input)); }
    catch (error) { complete(undefined, error); }
  }
  function complete(value, error) {
    const entry = active;
    active = undefined;
    entry?.finish(value, error);
    dispatch();
  }
  worker.onmessage = ({ data }) => {
    if (data.id !== active?.id) return;
    if (data.error !== undefined) complete(undefined, new Error(data.error));
    else complete(data.result);
  };
  const stop = error => {
    stopped = error ?? new Error('Cliff worker closed');
    worker.terminate();
    for (const { finish } of waiting.values()) finish(undefined, error);
    active = undefined;
  };
  worker.onerror = event => stop(new Error(event.message || 'Cliff worker failed'));
  return {
    stop: () => stop(),
    prepare(input, shards, signal) {
      return new Promise((resolve, reject) => {
        if (stopped) return reject(stopped);
        const job = ++id;
        const abort = () => finish();
        function finish(value, error) {
          waiting.delete(job);
          signal.removeEventListener('abort', abort);
          if (error) reject(error);
          else resolve(value);
        }
        if (signal.aborted) return finish();
        waiting.set(job, { id: job, input, shards, finish });
        signal.addEventListener('abort', abort, { once: true });
        dispatch();
      });
    },
  };
}

export function cliffMountInput(group, meshes, payload, quality) {
  const terrain = meshes.filter(mesh => mesh.userData.meshKey === 'gnd.terrain');
  const overlays = [];
  const sagres = intersectsSagresRock(payload);
  if (sagres || payload.meshes?.some(mesh => mesh.key === 'gnd.sand')) group.traverse(mesh => {
    const key = mesh.userData?.meshKey;
    if ((key === 'gnd.sand' || sagres && key === 'gnd.platform') && mesh.geometry?.getAttribute('position')) overlays.push(mesh);
  });
  const original = [...terrain, ...overlays].map(mesh => mesh.geometry);
  const position = original.map(geometry => geometry.getAttribute('position'));
  const snapshot = (mesh, i) => {
    const geometry = original[i], buffers = payload.meshes.find(({ key }) => key === mesh.userData.meshKey);
    return { key: mesh.userData.meshKey, positions: position[i].array.slice(),
      indices: (geometry.index?.array ?? buffers?.indices)?.slice() };
  };
  const { zone, level, originX, originY, size, landcover, coastlines, hasLand } = payload;
  const tile = { zone, level, originX, originY, size, hasLand, coastlines: structuredClone(coastlines),
    landcover: landcover && { n: landcover.n, cls: Uint8Array.from(landcover.cls) } };
  const input = { tile, quality, terrain: terrain.map((mesh, i) => {
    const buffers = payload.meshes.find(({ key }) => key === 'gnd.terrain');
    const normal = original[i].getAttribute('normal')?.array ?? buffers.normals;
    const uv = buffers.attrs?.aGroundUv?.array;
    return { ...snapshot(mesh, i), normals: normal?.slice(), attrs: uv && { aGroundUv: { array: uv.slice() } } };
  }), overlays: overlays.map((mesh, i) => snapshot(mesh, i + terrain.length)) };
  return { input, terrain, overlays, original, position };
}

function mountCliffOverlay(THREE, mesh, original, { positions, indices, normals }, releases) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, value] of Object.entries(original.attributes)) geometry.setAttribute(name, value);
  geometry.setIndex(indices ? new THREE.BufferAttribute(indices, 1) : original.index);
  if (positions) {
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  }
  mesh.geometry = geometry;
  releases.push(() => {
    mesh.geometry = original;
    geometry.dispose();
  });
}

function levelBeachMeshes(THREE, group, payload, cache, releases, shards, headland) {
  const sagres = intersectsSagresRock(payload);
  if (!sagres && !payload.meshes?.some(mesh => mesh.key === 'gnd.sand')) return;
  const { beachAt: nationalBeach } = coastalFeatures(payload, shards);
  const local = marinhaSurface(payload);
  const surface = { beachAt: (e, n, padding) => local?.beachAt(e, n, padding) || nationalBeach(e, n, padding) };
  group.traverse(mesh => {
    const key = mesh.userData?.meshKey;
    const sand = key === 'gnd.sand';
    if (!sand && !(sagres && key === 'gnd.platform')) return;
    const original = mesh.geometry;
    const attribute = original?.getAttribute('position');
    if (!attribute) return;
    if (sand && !cache.has(attribute)) {
      const beach = buildBeachPatch({ positions: attribute.array }, payload, surface);
      const submerged = sagres ? undefined : submergeHeadlandSand(beach ?? attribute.array, payload, headland);
      cache.set(attribute, submerged ?? beach);
    }
    const positions = sand && cache.get(attribute);
    const indices = sagres && sagresOverlayIndices(attribute.array, original.index?.array, payload);
    if (!positions && !indices) return;
    const geometry = new THREE.BufferGeometry();
    for (const [name, value] of Object.entries(original.attributes)) geometry.setAttribute(name, value);
    geometry.setIndex(indices ? new THREE.BufferAttribute(indices, 1) : original.index);
    if (positions) {
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.deleteAttribute('normal');
      geometry.computeVertexNormals();
    }
    mesh.geometry = geometry;
    releases.push(() => {
      mesh.geometry = original;
      geometry.dispose();
    });
  });
}

function createBatch(THREE, material, data, capacity, instanceSize, cerealBed) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  geometry.setAttribute('aLandscapePart', new THREE.BufferAttribute(data.parts, 1));
  if (data.torBase) {
    const coarse = new THREE.BufferAttribute(data.torBase, 3);
    geometry.setAttribute('aLandscapeTorBase', coarse);
    geometry.setAttribute('aLandscapeTorNormal', new THREE.BufferAttribute(data.torNormals, 3));
    geometry.setAttribute('position', coarse);
    geometry.computeBoundingSphere();
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  if (data.torBase && geometry.boundingSphere) {
    // Both endpoints bound the intermediate shader positions as well.
    const coarse = geometry.boundingSphere;
    geometry.boundingSphere = null;
    geometry.computeBoundingSphere();
    geometry.boundingSphere.union(coarse);
  }
  const variations = new THREE.InstancedBufferAttribute(new Float32Array(capacity * instanceSize), instanceSize);
  variations.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aLandscapeInstance', variations);
  let crownColors;
  if (data.normals) geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  else geometry.computeVertexNormals();
  if (data.crown || cerealBed) {
    crownColors = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    crownColors.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aLandscapeCrownColor', crownColors);
  }
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Only the nearby tors can opt into the shadow pass over snow.
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.count = 0;
  return { mesh, variations, crownColors, capacity };
}

function releaseBatch({ mesh }) {
  mesh.removeFromParent();
  mesh.dispose();
  mesh.geometry.dispose();
}

export function speciesFor(model, variant) {
  if (AERIAL_MODELS.has(model)) return variant;
  if (model === MODEL.PINE) return CROWN.PINE;
  if (model === MODEL.EUCALYPTUS) return CROWN.EUCALYPTUS;
  if (model === MODEL.CRYPTOMERIA) return variant === COVER.HUMID_FOREST ? CROWN.ARBORETUM_CONIFER : CROWN.CRYPTOMERIA;
  return variant === COVER.LAUREL ? CROWN.LAUREL : CROWN.BROADLEAF;
}

export function maquisCrownWeight(model, variant, zone, e, n) {
  if (!AERIAL_MODELS.has(model) && model !== MODEL.TIL &&
      !(FOREST_TREES.has(model) && CLOSED_CANOPY.has(variant))) return 0;
  return arrabidaCrownWeight(zone, e, n);
}

export function scatterStemMatrix(matrix, { values, i, x, h, n }, anchor, aerial, scale) {
  const yaw = values[i + 3], c = Math.cos(yaw), s = Math.sin(yaw);
  const sx = values[i + 4] / (scale?.width ?? 1), sy = values[i + 5] / (scale?.height ?? 1);
  const sz = values[i + 6] / (scale?.width ?? 1), grade = values[i + 9];
  matrix.set(c * sx, 0, s * sz, x - anchor.e,
    aerial ? 0 : grade * sx, sy, 0, h,
    -s * sx, 0, c * sz, -(n - anchor.n),
    0, 0, 0, 1);
}

export function createLandscapePlugin({ regionalData } = {}) {
  let context, root, quality, terrain, coverEdges, material, scrubMaterial, catalogue, batches, matrix, unregister, unregisterScrub, snow;
  let baseWall;
  let dirty = true, lastQuality, lastHeritage, lastWallRevision, anchor, stats;
  let woodlandModels, greenery, groundCover, woodlandWatch = false;
  const woodlandBatches = new Map();
  const woodlandOverlap = { value: WOODLAND_LOD.high.overlap, progress: { value: 1 } };
  let woodlandRanges = new Map();
  const tiles = new Map(), cleanup = new Map(), camellias = new Set();
  const cliffMaterials = new Map();
  const teaWalls = teaWallMaterials();
  let cliffPatches = new WeakMap();
  let beachPatches = new WeakMap();
  let cliffJobs;
  const remove = key => {
    for (const release of cleanup.get(key) ?? []) release();
    cleanup.delete(key);
    greenery?.remove(key);
    groundCover?.remove(key);
    if (tiles.delete(key)) dirty = true;
  };
  const emptyStats = () => ({ count: 0, draws: 0, triangles: 0 });

  function materialForCliff(rock) {
    if (!cliffMaterials.has(rock)) cliffMaterials.set(rock, createCliffMaterial(context, rock));
    return cliffMaterials.get(rock);
  }

  async function mountWorkerCliffs(key, group, payload, releases, shards, signal) {
    const meshes = terrainMeshes(group);
    const name = context.settings?.quality ?? 'high';
    const { input, terrain, overlays, original, position } = cliffMountInput(group, meshes, payload, name);
    const result = await cliffJobs.prepare(input, shards, signal);
    if (signal.aborted || !result) return;
    const same = (mesh, i) => mesh.geometry === original[i] && mesh.geometry.getAttribute('position') === position[i];
    if (name !== (context.settings?.quality ?? 'high') || !terrain.every(same)) {
      return mountWorkerCliffs(key, group, payload, releases, shards, signal);
    }
    const pending = [];
    for (const [i, patch] of result.patches.entries()) {
      if (!patch) continue;
      const installed = installCliffPatch(context, group, terrain[i], key, payload, cliffPatches,
        materialForCliff, shards, undefined, { patch });
      if (installed) {
        releases.push(installed.release);
        if (installed.pending) pending.push(installed.pending);
      }
    }
    if (pending.length) await Promise.all(pending);
    if (signal.aborted) return;
    for (const [i, patch] of (result.overlays ?? []).entries()) if (patch && same(overlays[i], terrain.length + i)) {
      mountCliffOverlay(context.THREE, overlays[i], original[terrain.length + i], patch, releases);
    }
  }

  function mountCliffs(key, group, meshes, payload, releases, shards) {
    const headland = headlandSurface(payload, shards);
    const sagres = intersectsSagresRock(payload);
    if (!headland && !hasCliffMaterial(payload, shards)) {
      if (sagres) levelBeachMeshes(context.THREE, group, payload, beachPatches, releases, shards);
      return;
    }
    let cut = false;
    const pending = [];
    if (!meshes.some(mesh => mesh.userData.meshKey === 'gnd.terrain')) warnCliff(context, key, 'missing keyed terrain mesh');
    for (const mesh of meshes) {
      if (mesh.userData.meshKey !== 'gnd.terrain') continue;
      const patch = installCliffPatch(context, group, mesh, key, payload, cliffPatches,
        materialForCliff, shards, headland ?? null);
      if (patch) {
        releases.push(patch.release);
        if (patch.pending) pending.push(patch.pending);
        cut = true;
      }
    }
    if (!sagres && !headland && (!cut || !hasCliffSurvey(payload, shards))) return;
    const level = () => levelBeachMeshes(context.THREE, group, payload, beachPatches, releases, shards, headland);
    if (pending.length) {
      let active = true;
      releases.push(() => { active = false; });
      Promise.all(pending).then(() => { if (active) level(); });
    } else level();
  }

  function populate(model, instances) {
    let batch = batches[model];
    if (!instances.length) {
      if (batch) batch.mesh.visible = false;
      return;
    }
    const shaderModel = scatterShaderModel(model);
    const forestCrowns = model !== MODEL.SCRUB && shaderModel === model;
    if (!batch || batch.capacity < instances.length) {
      if (batch) releaseBatch(batch);
      const capacity = 2 ** Math.ceil(Math.log2(instances.length));
      batch = createBatch(context.THREE, forestCrowns ? material : scrubMaterial, catalogue[model], capacity,
        forestCrowns ? 4 : 3, model === MODEL.WHEAT_BED);
      root.add(batch.mesh);
      batches[model] = batch;
    }
    const { mesh, variations, crownColors } = batch;
    const transitioning = instances.some(item => item.woodlandEnd > 0);
    if (transitioning && !batch.woodlandEnd) {
      batch.woodlandEnd = new context.THREE.InstancedBufferAttribute(new Float32Array(batch.capacity * 2), 2);
      batch.woodlandEnd.setUsage(context.THREE.DynamicDrawUsage);
      mesh.geometry.setAttribute('aWoodlandEnd', batch.woodlandEnd);
    }
    const pigment = crownColors && [0, 0, 0];
    const aerial = AERIAL_MODELS.has(shaderModel);
    const clumped = model === MODEL.CANOPY || model === MODEL.CANOPY_DETAIL;
    let crownPadding = 0;
    for (let j = 0; j < instances.length; j++) {
      const { values, i, x, h, n, tilts, maquisSurface, cerealScale, eastGrade, northGrade, margin } = instances[j];
      const yaw = values[i + 3];
      const sx = values[i + 4], sy = values[i + 5], sz = values[i + 6], grade = values[i + 9];
      if (tilts) {
        const k = i / STRIDE * 2;
        const heightScale = UPLAND_TOR_LODS.has(model) || UPLAND_TOR_NEAR_MODELS.includes(model) ? 1 :
          graniteHeightScale(values[i + 8]);
        const m = graniteBasis(yaw, sx, sy * heightScale, sz, tilts[k], tilts[k + 1]);
        matrix.set(m[0], m[1], m[2], x - anchor.e,
          m[3], m[4], m[5], h, m[6], m[7], m[8], -(n - anchor.n), 0, 0, 0, 1);
      } else if (cerealScale) {
        const c = Math.cos(yaw), s = Math.sin(yaw);
        matrix.set(c, 0, s, x - anchor.e,
          eastGrade * c + northGrade * s, 1, eastGrade * s - northGrade * c, h,
          -s, 0, c, -(n - anchor.n), 0, 0, 0, 1);
      } else scatterStemMatrix(matrix, instances[j], anchor, aerial);
      mesh.setMatrixAt(j, matrix);
      if (batch.woodlandEnd) {
        batch.woodlandEnd.array[2 * j] = instances[j].woodlandStart ?? 0;
        batch.woodlandEnd.array[2 * j + 1] = instances[j].woodlandEnd ?? 0;
      }
      const variant = instances[j].variant ?? values[i + 7], variation = values[i + 8];
      if (forestCrowns) {
        const maquis = maquisSurface ? 0 : maquisCrownWeight(model, variant, anchor.zone, x, n);
        const broken = instances[j].broken && !maquis && (clumped || model === MODEL.TALL_TREE);
        variations.setXYZW(j, model, variant, variation, cerealScale ??
          (model === MODEL.BOARDWALK ? grade * sx / sy : broken ? -1 : maquis));
        if (broken) crownPadding = Math.max(crownPadding, 0.16 * Math.max(sx, sy, sz));
        // Include the procedural shoulder and lobe relief in the batch bounds.
        if (clumped && maquis > 0) crownPadding = Math.max(crownPadding, 0.5 * Math.max(sx, sy, sz));
      } else variations.setXYZ(j, shaderModel, variant, variation);
      if (margin) crownColors.setXYZW(j, ...margin);
      else if (crownColors) {
        crownColor(speciesFor(shaderModel, variant), variation, pigment);
        crownColors.setXYZW(j, pigment[0], pigment[1], pigment[2], aerial ? grade : 0);
      }
    }
    mesh.count = instances.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (batch.woodlandEnd) batch.woodlandEnd.needsUpdate = true;
    variations.needsUpdate = true;
    if (crownColors) crownColors.needsUpdate = true;
    mesh.computeBoundingSphere();
    if (crownPadding > 0) mesh.boundingSphere.radius += crownPadding;
    if (model === MODEL.BOARDWALK) mesh.boundingSphere.radius += 1;
    mesh.visible = true;
  }

  // Re-ranking a dense stand can move the species cutoff by metres in one
  // frame. Carry each surviving stem's live value into the new distance ramp.
  function retargetWoodland(groups) {
    const next = new Map(), progress = woodlandOverlap.progress;
    for (const stems of groups.values()) for (const stem of stems) {
      const previous = woodlandRanges.get(stem.values)?.get(stem.i);
      stem.woodlandStart = previous ? previous.woodlandStart +
        (previous.woodlandEnd - previous.woodlandStart) * progress.value : stem.woodlandEnd;
      let tile = next.get(stem.values);
      if (!tile) next.set(stem.values, tile = new Map());
      tile.set(stem.i, stem);
    }
    woodlandRanges = next;
    progress.value = 0;
  }

  function populateWoodland(groups) {
    const { THREE } = context;
    for (const [key, { mesh }] of woodlandBatches) if (!groups.has(key)) mesh.visible = false;
    for (const [key, stems] of groups) {
      const model = woodlandModels.get(key);
      let batch = woodlandBatches.get(key);
      if (!batch) {
        const capacity = WOODLAND_LOD.ultra.caps[model.species];
        const ends = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
        ends.setUsage(THREE.DynamicDrawUsage);
        model.geometry.setAttribute('aWoodlandEnd', ends);
        const mesh = new THREE.InstancedMesh(model.geometry, model.material, capacity);
        mesh.name = `landscape.woodland.${key}`;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.receiveShadow = true;
        root.add(mesh);
        batch = { mesh, ends };
        woodlandBatches.set(key, batch);
      }
      const { mesh, ends } = batch;
      for (const [i, stem] of stems.entries()) {
        scatterStemMatrix(matrix, stem, anchor, false, model);
        mesh.setMatrixAt(i, matrix);
        ends.array[2 * i] = stem.woodlandStart;
        ends.array[2 * i + 1] = stem.woodlandEnd;
      }
      mesh.count = stems.length;
      mesh.instanceMatrix.needsUpdate = ends.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.visible = true;
    }
  }

  return {
    id: 'landscape',
    order: 30,
    init(ctx) {
      context = ctx;
      root = new ctx.THREE.Group();
      root.name = 'landscape.scatter';
      ctx.scene.add(root);
      quality = { value: (QUALITY[ctx.settings?.quality] ?? QUALITY.high).index };
      terrain = createLandscapeMaterial(ctx, quality);
      coverEdges = createCoverEdges(terrain);
      material = patchWoodlandHandoff(createScatterMaterial(ctx), false, woodlandOverlap);
      scrubMaterial = createScatterMaterial(ctx, false);
      snow = snowUniforms(ctx.uniforms ?? {});
      ctx.services.sky?.patchMaterial?.(material);
      ctx.services.sky?.patchMaterial?.(scrubMaterial);
      unregister = ctx.services.materials?.register?.(material.name, material);
      unregisterScrub = ctx.services.materials?.register?.(scrubMaterial.name, scrubMaterial);
      catalogue = modelData();
      baseWall = catalogue[MODEL.WALL_NEAR];
      catalogue.push(vineyardModel());
      woodlandModels = createWoodlandModels(ctx, woodlandOverlap);
      batches = catalogue.map(() => null);
      matrix = new ctx.THREE.Matrix4();
      stats = emptyStats();
      ctx.services.landscapeMaterial = terrain;
      greenery = createGreenery(ctx);
      groundCover = createGroundCover(ctx);
      ctx.services.landscape = { stats: () => ({ ...stats }), greeneryStats: greenery.stats,
        groundCoverStats: groundCover.stats };
      lastQuality = undefined;
      dirty = true;
    },
    onTileAdded(key, group, payload) {
      remove(key);
      if (!context || !payload) return;
      classifySagresFoam(payload);
      const data = payload.plugins?.landscape;
      const nearTile = greeneryTile(data, payload, MODEL.WALL, STRIDE);
      greenery.add(key, nearTile);
      groundCover.add(key, nearTile);
      if (data && (data.groups.length || data.cereal || data.shoreSites || data.roadside)) {
        let entry = data;
        if (data.shoreSites) entry = backshoreEntry(entry, payload.terrain, MODEL, TILE_INSTANCE_LIMIT, STRIDE);
        entry = roadsideEntry(entry, payload.terrain, MODEL, TILE_INSTANCE_LIMIT, STRIDE);
        entry = mountainEntry(entry, MODEL, STRIDE, payload.terrain);
        if (data.cereal) entry = { ...entry, terrain: payload.terrain };
        if (data.groups.some(({ model }) => model === MODEL.TOR) && payload.colliders?.some(collider => collider.synthetic)) {
          const groups = entry.groups.map(group => group.model === MODEL.TOR
            ? filterMonsantoTors(group, payload.colliders, STRIDE, data.size) : group);
          entry = { ...entry, groups };
        }
        tiles.set(key, entry);
        dirty = true;
      }
      const releases = [];
      const camellia = trackCamellia(context.THREE, group, payload.zone);
      if (camellia) {
        camellias.add(camellia);
        camellia.update();
        releases.push(() => { camellias.delete(camellia); camellia.dispose(); });
      }
      if (intersectsTeaEstate(payload, 128) || data?.groups.some(({ model }) => model === MODEL.TEA_HEDGE)) {
        teaWalls.apply(group, releases);
      }
      filterTileProps(context.THREE, group, data, releases);
      clusterTileMontado(context.THREE, group, data, payload, releases);
      const meshes = terrainMeshes(group);
      const coverMaterials = [];
      const volcanic = hasVolcanicTerrainFinish(payload);
      let cover;
      for (const mesh of meshes) {
        if (!data?.mask?.length) {
          const releaseFrame = bindUplandFrame(mesh.material, payload);
          if (releaseFrame) releases.push(releaseFrame);
          if (!volcanic && !data?.graniteCover) continue;
        }
        const source = mesh.material;
        if (!source?.isMeshStandardMaterial || terrain.isApplied(source)) continue;
        // Ground owns a material per tile. The clone path supports standalone
        // consumers that supply their own shared terrain material.
        const owned = source.terrainEffects ? source : source.clone();
        if (owned !== source) {
          owned.onBeforeCompile = source.onBeforeCompile;
          owned.customProgramCacheKey = source.customProgramCacheKey;
          mesh.material = owned;
        }
        const release = terrain.apply(owned, data);
        coverMaterials.push(owned);
        if (volcanic) {
          if (cover === undefined) {
            const mask = data?.volcanicCover ?? volcanicCoverMask(payload.landcover, payload);
            cover = mask ? makeVolcanicTexture(context.THREE, mask) : null;
            if (cover) releases.push(() => cover.texture.dispose());
          }
          applyVolcanicTerrainFinish(owned, payload, cover);
        }
        releases.push(() => {
          release();
          if (owned !== source) {
            if (mesh.material === owned) mesh.material = source;
            owned.dispose();
          } else if (volcanic) {
            const state = owned.terrainEffects.volcanic;
            state.lsVolcanicEnabled.value = 0;
            state.lsCliffCover.value = null;
          }
        });
      }
      if (data?.mask?.length && coverMaterials.length) releases.push(coverEdges.add(key, data, coverMaterials));
      if (payload.sea && intersectsSagresRock(payload)) {
        levelBeachMeshes(context.THREE, group, payload, beachPatches, releases);
      }
      if (releases.length) cleanup.set(key, releases);
      if (payload.sea || !payload.meshes?.some(mesh => mesh.key === 'gnd.terrain')) return;
      const shards = coastalShards(payload, regionalData);
      const needsCoast = loaded => hasHeadlandProfiles(payload, loaded) && !payload.coastlines?.length &&
        !coastForTile(payload)?.precise;
      if (!regionalData && typeof globalThis.Worker === 'function') {
        const controller = new AbortController();
        releases.push(() => controller.abort());
        cleanup.set(key, releases);
        const run = async () => {
          const ready = payload.level >= 2 || shards || await prepareCoastalSurvey(payload, controller.signal);
          if (!ready || controller.signal.aborted) return;
          const loaded = shards ?? coastalShards(payload);
          if (!intersectsSagresRock(payload) && !hasHeadlandProfiles(payload, loaded) && !hasCliffMaterial(payload, loaded)) return;
          cliffJobs ??= cliffWorker();
          await mountWorkerCliffs(key, group, payload, releases, loaded, controller.signal);
        };
        return run().catch(error => {
          if (!controller.signal.aborted) warnCliff(context, key, error.message);
        });
      }
      if (payload.level >= 2 || shards && !needsCoast(shards)) {
        mountCliffs(key, group, meshes, payload, releases, shards ?? null);
        if (releases.length) cleanup.set(key, releases);
        return;
      }
      // Base streaming has no Landscape payload. Resolve in this realm too,
      // then use the live geometry after other tile plugins have run.
      const controller = new AbortController();
      releases.push(() => controller.abort());
      cleanup.set(key, releases);
      const ready = shards ? true : prepareCoastalSurvey(payload, controller.signal, regionalData);
      return Promise.resolve(ready).then(async ready => {
        if (!ready || controller.signal.aborted) return;
        const loaded = shards ?? coastalShards(payload, regionalData);
        if (!loaded) return;
        if (needsCoast(loaded)) {
          const { originX, originY, size, zone } = payload;
          await prepareRegionalData('coast', zone, coastBox(originX, originY, size), controller.signal);
          if (controller.signal.aborted) return;
        }
        mountCliffs(key, group, terrainMeshes(group), payload, releases, loaded);
        dirty = true;
      }).catch(error => {
        if (!controller.signal.aborted) warnCliff(context, key, error.message);
      });
    },
    onTileRemoved: remove,
    update(_dt, ctx) {
      if (!context) return;
      for (const camellia of camellias) camellia.update();
      coverEdges.update();
      const { origin, player, camera } = ctx;
      const local = origin.absolute?.(camera.position.x, camera.position.y, camera.position.z);
      const [e, n, h] = local ?? [player.e, player.n, player.h];
      if (![e, n, h].every(Number.isFinite)) return;
      const name = QUALITY[ctx.settings?.quality] ? ctx.settings.quality : 'high';
      const zone = player.zone;
      greenery.update({ zone, e, n, h }, name, ctx.uniforms?.uSeason?.value ?? .47, origin, GREENERY_BUDGET_MS);
      groundCover.update({ zone, e, n, h }, name, ctx.uniforms?.uSeason?.value ?? .47, origin);
      const heritage = ctx.services.heritage, wallRevision = heritage?.revision;
      quality.value = QUALITY[name].index;
      let anchorStep = batches[MODEL.WHEAT_BED]?.mesh.visible ? CEREAL.anchorStep : TOR_LOD.anchorStep;
      const progress = woodlandOverlap.progress;
      progress.value = Math.min(1, progress.value + _dt / WOODLAND_LOD.settleSeconds);
      if (woodlandWatch) anchorStep = Math.min(anchorStep, WOODLAND_LOD.refresh);
      if (dirty || name !== lastQuality || heritage !== lastHeritage || wallRevision !== lastWallRevision ||
          zone !== anchor?.zone ||
          (e - anchor.e) ** 2 + (n - anchor.n) ** 2 + (h - anchor.h) ** 2 >= anchorStep ** 2) {
        anchor = { zone, e, n, h };
        woodlandOverlap.value = WOODLAND_LOD[name].overlap;
        if (name !== lastQuality) {
          const wall = name === 'high' || name === 'ultra' ? streetWallModel(name) : baseWall;
          if (catalogue[MODEL.WALL_NEAR] !== wall) {
            if (batches[MODEL.WALL_NEAR]) releaseBatch(batches[MODEL.WALL_NEAR]);
            batches[MODEL.WALL_NEAR] = null;
            catalogue[MODEL.WALL_NEAR] = wall;
          }
        }
        const plan = planScatter(tiles.values(), anchor, name, catalogue, heritage, woodlandModels);
        retargetWoodland(plan.woodland);
        for (const [model, instances] of plan.groups.entries()) populate(model, instances);
        populateWoodland(plan.woodland);
        woodlandWatch = plan.woodlandWatch;
        stats = { count: plan.count, draws: plan.draws, triangles: plan.triangles };
        lastQuality = name;
        lastHeritage = heritage;
        lastWallRevision = wallRevision;
        dirty = false;
      }
      root.position.set(...origin.local(anchor.e, anchor.n));
      const snowCastsRockShadows = snow.lsSnowActive.value > 0.5 && snowCover({
          active: true, zone: snow.lsSnowZone.value, plain: snow.lsSnowPlain.value,
          north: snow.lsSnowNorth.value, estrela: snow.lsSnowEstrela.value,
      }, { e, n, h }) > 0;
      for (const model of SHADOW_TORS) {
        const tor = batches[model]?.mesh;
        if (tor) tor.castShadow = tor.visible && snowCastsRockShadows;
      }
    },
    selftest() {
      if (!context || stats.draws > Object.keys(MODEL).length + Object.keys(WOODLAND_MODELS).length ||
          stats.triangles > (QUALITY[lastQuality] ?? QUALITY.high).budget) {
        throw new Error('Landscape scatter budget failed');
      }
      return { ...stats };
    },
    dispose() {
      if (!context) return;
      for (const key of cleanup.keys()) remove(key);
      tiles.clear();
      greenery?.dispose();
      greenery = undefined;
      groundCover?.dispose();
      groundCover = undefined;
      for (const batch of batches ?? []) if (batch) releaseBatch(batch);
      for (const { mesh } of woodlandBatches.values()) {
        mesh.removeFromParent();
        mesh.dispose();
      }
      woodlandBatches.clear();
      woodlandRanges.clear();
      woodlandModels.dispose();
      woodlandModels = undefined;
      woodlandWatch = false;
      root?.removeFromParent();
      unregister?.();
      unregisterScrub?.();
      material?.dispose();
      scrubMaterial?.dispose();
      terrain?.dispose();
      for (const rockMaterial of cliffMaterials.values()) rockMaterial.dispose();
      cliffMaterials.clear();
      teaWalls.dispose();
      cliffJobs?.stop();
      cliffJobs = undefined;
      cliffPatches = new WeakMap();
      beachPatches = new WeakMap();
      if (context.services.landscapeMaterial === terrain) {
        delete context.services.landscapeMaterial;
        delete context.services.landscape;
      }
      context = root = anchor = unregister = unregisterScrub = null;
      lastHeritage = lastWallRevision = undefined;
      quality = terrain = material = scrubMaterial = catalogue = batches = matrix = stats = snow = baseWall = null;
    },
  };
}

export default createLandscapePlugin();
