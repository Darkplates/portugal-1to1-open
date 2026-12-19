import { sites19 } from './w346-sites19.js';
import { sites18 } from './w346-sites18.js';
import { sites17 } from './w346-sites17.js';
import { sites16 } from './w346-sites16.js';
import { rebuilt } from './w346-rebuilt.js';
import { heritageSites } from './w346-heritage.js';
import { publicSites } from './w346-public.js';
import { layouts as w346 } from './w346-sites.js';
import { regionalSites } from './w346-coast.js';
import { additions as existingSites } from './w346-models.js';
import { islandFronts } from './island-fronts.js';
import { buildFrontage, elevations } from './frontages.js';
import { ModelBuilder } from '../geometry.js';
import { disposeLandmark as disposeModel } from '../models.js';
import { LANDMARKS } from './registry.js';
import { layouts } from './survey-layouts.js';
import { layouts as wave4Layouts } from './wave4-layouts.js';
import { wave4Models, wave4Colors } from './wave4-models.js';
import { layouts as wave7Layouts } from './wave7-survey.js';
import { wave7Models } from './wave7-models.js';
import { layouts as wave8Layouts } from './wave8-survey.js';
import { wave8Models } from './wave8-models.js';
import { islandMaterials } from './materials.js';
import { rampartSurveys } from './rampart-surveys.js';
import { alignCoursedStoneAttributes, coursedSites } from './coursed-stone.js';
import { grounding } from './w221-survey.js';
import { angraTownHall } from './angra-town-hall.js';
import { buildFumaroles } from './furnas-geometry.js';
import { layouts as wave30 } from './w248-layouts.js';
import { biscoitos, machicoBay, machicoChapel, machicoFort } from './w248-coasts.js';
import { gorreana, monteGarden } from './w248-gardens.js';
import { furnasLagoon } from './w248-furnas.js';
import { stopIslandDetail, streamIslandDetail } from './w248-stream.js';
import { layouts as w289Layouts } from './w289-layouts.js';
import { w289Bootstrap, w289Models } from './w289-models.js';
import { madeiraHarbour } from './madeira-harbour.js';
import { madeiraMarket } from './madeira-market.js';
import { madeiraRunway } from './madeira-runway.js';
import { createLajidoMaterial, createPicoPlants, createPicoWall, picoLeafCover } from './pico-materials.js';
import { createSummitMaterial } from './summit-material.js';
import { buildSummit } from './summit.js';
import * as buildings from './buildings.js';
import * as sites from './sites-geometry.js';

const additions = { ...existingSites, ...regionalSites, ...publicSites, ...heritageSites, ...rebuilt, ...sites16, ...sites17, ...sites18, ...sites19 };

export { LANDMARKS };

export function disposeLandmark(object) {
  stopIslandDetail(object);
  disposeModel(object);
}

const byId = new Map(LANDMARKS.map(entry => [entry.id, entry]));
const qualityDetail = { low: 0, medium: 1, high: 2, ultra: 3 };
const qualityDistance = [.60, .80, 1, 1.10];
const bootstrapMaterials = {
  'fabrica-de-cha-gorreana': ['white', 'tile'],
  'monte-palace': ['white', 'tile'],
  'caldeiras-da-lagoa-das-furnas': ['basalt', 'boiling', 'sinter'],
};
const lodDistances = {
  'teleferico-funchal-monte': [210,630],
  'vila-baleira-igreja-e-largo': [145,415],
  'pico-do-arieiro': [215,565],
  'camara-de-angra': [155,435],
  'ermida-da-senhora-da-paz': [145,410],
  'faja-da-caldeira-de-santo-cristo': [205,530],
  'faja-dos-cubres': [165,440],
  'fortaleza-de-sao-tiago': [250,620],
  'misericordia-de-angra': [180,475],
  'se-do-funchal': [275,730],
  'farol-da-ribeirinha': [145,415],
  'forte-de-sao-bras-santa-maria': [135,420],
  'fortaleza-do-monte-brasil': [550,1200],
  'moinho-do-frade': [110,345],
  'furna-do-enxofre': [150,440],
  'algar-do-carvao': [145,440],
  'casas-de-santana': [125,390],
  'ponta-de-sao-lourenco': [235,575],
  'forte-de-sao-bras': [160, 425],
  'hotel-monte-palace-sete-cidades': [190, 520],
  'quinta-vigia': [140, 370],
  'mercado-da-graca': [130, 365],
  'palacio-de-santana': [125, 350],
  'teatro-baltazar-dias': [115, 320],
  'camara-municipal-do-funchal': [125, 350],
  'casa-de-abrigo-do-pico-ruivo': [70, 200],
  'casa-colombo': [65, 190],
  'pacos-do-concelho-praia-da-vitoria': [95, 250],
  'palacio-dos-capitaes-generais': [135, 390],
  'convento-de-sao-francisco-vila-do-porto': [105, 305],
  'fortaleza-do-pico': [155, 420],
  'se-de-angra': [200, 600],
  'igreja-do-monte': [180, 520],
  'igreja-matriz-de-sao-sebastiao': [200, 600],
  'mercado-dos-lavradores': [150, 415],
  'baia-de-camara-de-lobos': [185, 460],
  'aeroporto-da-madeira-pista': [850, 1850],
  'caldeiras-das-furnas': [145, 365],
  'caldeiras-da-lagoa-das-furnas': [150, 360],
  'piscinas-naturais-dos-biscoitos': [150, 390],
  'baia-de-machico': [215, 535],
  'capela-dos-milagres-machico': [100, 255],
  'forte-de-nossa-senhora-do-amparo': [120, 330],
  'monte-palace': [225, 490],
  'fabrica-de-cha-gorreana': [250, 560],
  'capela-de-nossa-senhora-das-vitorias': [110, 340],
  'pacos-do-concelho-da-ribeira-grande': [145, 370],
  'igreja-matriz-da-ribeira-grande': [185, 460],
  'igreja-da-misericordia-da-ribeira-grande': [125, 320],
};
export const madeiraLayouts = {
  'baia-de-camara-de-lobos': { model: 'madeira-harbour' },
  'aeroporto-da-madeira-pista': { model: 'madeira-runway' },
};
const wave30Models = {
  'caldeiras-da-lagoa-das-furnas': [furnasLagoon, ['basalt', 'boiling', 'sinter', 'wood']],
  'piscinas-naturais-dos-biscoitos': [biscoitos, ['basalt', 'water', 'concrete', 'iron'], {}, { basalt: 0x393638 }],
  'baia-de-machico': [machicoBay, ['basalt', 'concrete', 'slipway'], {},
    { concrete: 0x818082, slipway: 0xcaa569 }],
  'capela-dos-milagres-machico': [machicoChapel, ['white', 'tile', 'basalt', 'dark']],
  'forte-de-nossa-senhora-do-amparo': [machicoFort, ['white', 'concrete', 'ochre', 'dark', 'tile']],
  'monte-palace': [monteGarden, ['white', 'tile', 'basalt', 'dark', 'water', 'red', 'azulejo'], {}, { white: 0xe7d6a9 }],
  'fabrica-de-cha-gorreana': [gorreana, ['white', 'tile', 'dark', 'red', 'vine', 'scrub'], {},
    { vine: 0x3c5025, scrub: 0x52632b }],
};
const models = {
  ...wave4Models,
  'cathedral-funchal': [buildings.funchalCathedral, ['white', 'basalt', 'tile', 'azulejo'], { dark: 'basalt' }],
  'cathedral-angra': [buildings.angraCathedral, ['white', 'basalt', 'tile', 'azulejo'], { dark: 'basalt' }],
  'church-monte': [buildings.monteChurch, ['white', 'basalt', 'tile', 'dark', 'stairStone']],
  'church-machico': [buildings.islandChurch, ['white', 'basalt', 'tile', 'dark']],
  'church-sebastiao': [buildings.sebastiaoMatriz, ['white', 'basalt', 'tile', 'sandstone'], { dark: 'basalt' },
    { sandstone: 0xd7c9a7 }],
  market: [madeiraMarket, ['white', 'trim', 'dark', 'tile'], {},
    { white: 0xe9e1d3, dark: 0x3e4543 }],
  'madeira-harbour': [madeiraHarbour, ['basalt', 'white', 'red', 'blue', 'yellow', 'slipway'],
    {}, { red: 0xe63a2b, blue: 0x2999ff, white: 0xf8f2e3 }],
  'madeira-runway': [madeiraRunway, ['concrete', 'asphalt', 'white', 'light']],
  theatre: [buildings.civic, ['white', 'trim', 'dark', 'tile']],
  'town-hall': [angraTownHall, ['white', 'trim', 'dark', 'tile']],
  'city-gates': [buildings.cityGates, ['white', 'basalt']],
  'fort-tiago': [buildings.tiagoFort, ['ochre', 'basalt', 'tile', 'dark']],
  'palace-lourenco': [buildings.lourencoPalace, ['white', 'basalt', 'tile', 'dark']],
  'fort-bras': [buildings.brasFort, ['basalt', 'white', 'dark']],
  aquarium: [buildings.aquarium, ['basalt', 'white', 'dark', 'tile']],
  sardinha: [(g, layout, entry, detail) => {
    buildings.sardinha(g, layout, entry);
    sites.terrainLandmark(g, layout, entry, detail);
    sites.sardinhaLookout(g, layout);
  }, ['basalt', 'white', 'dark', 'tile']],
  'chapel-paz': [buildings.pazChapel, ['white', 'basalt', 'tile', 'azulejo']],
  cave: [buildings.caveEntrance, ['white', 'basalt', 'dark', 'iron']],
  skywalk: [sites.skywalk, ['iron', 'glass', 'concrete']],
  thatch: [sites.thatchedHouses, ['thatch', 'white', 'blue', 'red']],
  radar: [sites.radar, ['white', 'basalt', 'iron']],
  'lava-pools': [sites.lavaPools, ['basalt', 'water']],
  vista: [sites.lookouts, ['basalt', 'iron', 'white']],
  'lagoa-view': [sites.lookouts, ['basalt', 'iron', 'white']],
  fumaroles: [buildFumaroles, ['basalt', 'boiling', 'sinter']],
  'thermal-pool': [sites.thermalTank, ['basalt', 'ochreWater', 'white']],
  cristo: [sites.cristo, ['basalt', 'white']],
  pargo: [sites.lighthouse, ['white', 'basalt', 'tile', 'glass'], {}, {tile:0xa52b26}],
  albarnaz: [sites.lighthouse, ['white', 'basalt', 'red', 'glass']],
  'capelinhos-light': [sites.lighthouse, ['white', 'basalt']],
  'fort-monte-brasil': [sites.monteBrasil, ['basalt', 'white']],
  marina: [sites.paintedMarina, ['white', 'basalt', 'iron', 'murals']],
  summit: [buildSummit, ['white']],
  volcano: [sites.terrainLandmark, ['ash']],
  vineyards: [sites.vineyard, []],
  windmill: [sites.windmill, ['red', 'basalt', 'white']],
};

/** Build a landmark in local metres. The engine owns placement, yaw and visibility. */
export function createLandmark(id, ctx, tier) {
  const entry = byId.get(id);
  if (!entry) throw new RangeError('Unknown island landmark: ' + id);
  const custom = islandFronts[id];
  const distances = custom?.distances ?? (w346[id] || rebuilt[id] ? [155,440] : lodDistances[id]);
  if (distances && tier !== undefined && (!Number.isInteger(tier) || tier < 0 || tier > 2)) {
    throw new RangeError('Invalid island landmark tier: ' + tier);
  }
  const layout = w346[id] ?? w289Layouts[id] ?? wave30[id] ?? layouts[id] ?? wave4Layouts[id] ?? wave7Layouts[id] ?? wave8Layouts[id] ?? madeiraLayouts[id];
  if (layout.model === 'vineyards' && ctx.services?.['landmarks-ilhas'] && ctx.settings?.landmarkPreview !== true) {
    // The full mapped vineyard is built by its visible tiles in the game.
    const root = new ctx.THREE.Group();
    root.name = entry.name;
    root.userData.landmark = id;
    return root;
  }
  const [build, palette, aliases = {}, colors] = additions[id] ?? w289Models[id] ?? wave30Models[id] ?? wave8Models[id] ?? wave7Models[id] ?? models[layout.model];
  const detail = Object.hasOwn(qualityDetail, ctx.settings?.quality) ? qualityDetail[ctx.settings.quality] : 2;
  if ((w289Layouts[id] || wave30[id] || id === 'caldeiras-das-furnas') && tier === undefined && ctx.world && Number.isFinite(ctx.e) &&
      typeof globalThis.requestIdleCallback === 'function') {
    const root = streamIslandDetail(ctx, entry, distances.map(d => d * qualityDistance[detail]),
      (level, initial) => createLandmark(id, initial ? { ...ctx, w248Bootstrap: true } : ctx, level),
      Object.hasOwn(w289Bootstrap, id) || Object.hasOwn(bootstrapMaterials, id));
    if (layout.model === 'fumaroles' || id === 'caldeiras-da-lagoa-das-furnas') root.userData.furnasLOD = true;
    claimGate(root, entry, ctx);
    return root;
  }
  const [bootstrapBuild, bootstrapPalette] = ctx.w248Bootstrap ? w289Bootstrap[id] ?? [] : [];
  const selectedPalette = bootstrapPalette ?? (ctx.w248Bootstrap ? bootstrapMaterials[id] : palette);
  const materialDetail = ctx.w248Bootstrap ? 0 : tier === 2 && (w289Layouts[id] || wave30[id]) ? Math.min(1, detail) : detail;
  const materials = islandMaterials(ctx, selectedPalette, materialDetail, layout.model ?? id,
    custom?.colors ?? colors ?? (w346[id] || w289Layouts[id] || wave30[id] || wave7Layouts[id] || wave8Layouts[id] || madeiraLayouts[id] ? undefined : wave4Colors(layout)), id);
  if (layout.model === 'summit') {
    materials.volcanicRock = createSummitMaterial(ctx, [0, ctx.groundZ ?? entry.groundM, 0]);
  }
  if (layout.model === 'vineyards') {
    materials.basalt = createPicoWall(ctx.THREE);
    materials.vine = createPicoPlants(ctx.THREE);
    materials.vine.userData.picoSeason.value = picoLeafCover(ctx.settings?.date);
    materials.lajido = createLajidoMaterial(ctx.THREE);
  }
  for (const [label, target] of Object.entries(aliases)) materials[label] = materials[target];
  if (distances) {
    const builder = custom?.build ?? (elevations[id] && !sites19[id] ? buildFrontage : bootstrapBuild ?? build);
    return buildLod(ctx, entry, layout, builder, materials, distances, detail, tier);
  }
  const builder = new ModelBuilder(ctx.THREE, materials, entry.name);
  builder.detail = detail;
  const unused = new Set(Object.values(materials));
  try {
    const usesContext = layout.model === 'fumaroles' || layout.model === 'summit';
    build(builder, layout, entry, detail, usesContext ? ctx : ctx.settings?.landmarkPreview === true);
    const object = builder.finish();
    object.userData.landmark = id;
    object.traverse(child => {
      if (!child.isMesh) return;
      unused.delete(child.material);
      child.castShadow = !child.userData.terrainSurface && !child.material.transparent;
      child.receiveShadow = true;
    });
    return object;
  } catch (error) {
    const unattached = new Set(builder.primitives.values());
    builder.group.traverse(child => {
      if (!child.isMesh) return;
      unused.delete(child.material);
      unattached.delete(child.geometry);
    });
    disposeLandmark(builder.group);
    for (const geometry of unattached) geometry.dispose();
    throw error;
  } finally {
    for (const material of unused) {
      material.map?.dispose();
      material.dispose();
    }
  }
}

function buildLod(ctx, entry, layout, build, materials, distances, detail, tier) {
  const { THREE } = ctx;
  const root = tier === undefined ? new THREE.LOD() : new THREE.Group();
  const unused = new Set(Object.values(materials));
  const spareGeometry = new Set();
  const levels = tier === undefined ? [0, 1, 2] : [tier];
  const thresholds = [0, ...distances];
  const survey = grounding[entry.id];
  const datum = survey?.anchorM ?? (rampartSurveys[entry.id] ? entry.groundM : undefined) ?? w346[entry.id]?.groundM ?? w289Layouts[entry.id]?.groundM ?? wave30[entry.id]?.groundM;
  const offset = Number.isFinite(datum) && Number.isFinite(ctx.groundZ) ? datum - ctx.groundZ : 0;
  const fumaroles = entry.id === 'caldeiras-das-furnas' || entry.id === 'caldeiras-da-lagoa-das-furnas';
  const seats = [], radarSeats = [];
  let finished = false;
  root.name = entry.name;
  root.userData.landmark = entry.id;
  if (fumaroles) root.userData.furnasLOD = true;
  if (tier === undefined) claimGate(root, entry, ctx);
  try {
    for (const level of levels) {
      const builder = new ModelBuilder(THREE, materials, ['Near', 'Middle', 'Far'][level]);
      if (rebuilt[entry.id] || sites16[entry.id] || sites17[entry.id] || sites18[entry.id] || layout.model === "radar") builder.detail = detail;
      if (survey) builder.bodySurfaces = new Map();
      const model = builder.group;
      model.position.y = offset;
      if (root.isLOD) {
        model.visible = level === 0;
        root.addLevel(model, thresholds[level] * qualityDistance[detail], level === 0 ? 0 : .10);
      } else {
        root.add(model);
      }
      try {
        build(builder, layout, entry, level, ctx);
        if (coursedSites[entry.id]) alignCoursedStoneAttributes(model, THREE);
        if (survey) buildings.finishChurchBody(builder);
        builder.finish();
        if (model.userData.seatArieiro) radarSeats.push(model.userData.seatArieiro);
        if (model.userData.seatFumaroles) seats.push(model.userData.seatFumaroles);
      } catch (error) {
        for (const geometry of builder.primitives.values()) spareGeometry.add(geometry);
        throw error;
      }
    }
    // The full line spans 3 km. Do not duplicate its cables, pylons and
    // cabins for each station tier or hide them on a station LOD switch.
    if (layout.model === 'cable-car') {
      const line = new ModelBuilder(THREE, materials, 'Funchal to Monte route');
      root.add(line.group);
      sites.cableRoute(line, layout, entry, detail);
      line.finish();
    }
    if (radarSeats.length) root.userData.seatArieiro = (ground, drape) => {
      let surface;
      const terrace = rings => surface ??= drape(rings);
      for (const seat of radarSeats) seat(ground, terrace);
    };
    if (seats.length) root.userData.seatFumaroles = sample => seats.forEach(seat => seat(sample));
    finished = true;
    return root;
  } finally {
    root.traverse(child => {
      if (!child.isMesh) return;
      unused.delete(child.material);
      spareGeometry.delete(child.geometry);
      if (child.geometry.name === 'clock: dial') child.name = child.geometry.name;
      child.castShadow = !child.userData.furnasSteam && !child.userData.terrainSurface;
      child.receiveShadow = true;
    });
    if (!finished) {
      disposeLandmark(root);
      for (const geometry of spareGeometry) geometry.dispose();
    }
    for (const material of unused) {
      material.map?.dispose();
      material.dispose();
    }
  }
}

function claimGate(root, entry, ctx) {
  if (entry.rebakeCells && (w346[entry.id] || w289Layouts[entry.id] || wave30[entry.id]) && ctx.services?.['landmarks-ilhas'] && Number.isFinite(ctx.e)) {
    // The old baked row already has an ordinary building mesh in the same footprint.
    root.userData.awaitBuildingClaim = true;
    root.visible = false;
  }
}
