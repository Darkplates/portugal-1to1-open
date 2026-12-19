import { felgueiras } from './w343-gates.js';
import { leca } from './w343-profiles.js';
import { shops, queijo } from './w343-porto.js';
import { almas } from './w343-towers.js';
import { ildefonso } from './w343-orders-and-domes.js';
import { domus, market, penha } from './w343-masonry.js';
import { villa, museum, transparente } from './w343-modern.js';
import { ModelBuilder } from '../geometry.js';
import { frontages } from './w343-frontages.js';
import { disposeLandmark as disposeModel } from '../models.js';
import { TREE_MODELS } from '../../props/catalog.js';
import { BRIDGES } from './bridges.js';
import { fitDamNormals } from './dam-normals.js';
import { DAM_SITES } from './dam-sites.js';
import { buildDam } from './dams.js';
import { flushSurfaces } from './geometry.js';
import { norteMaterials } from './materials.js';
import * as other from './monuments.js';
import { PLACEMENTS } from './placements.js';
import * as porto from './porto.js';
import { LANDMARKS } from './registry.js';
import * as sets from './sets.js';
import { REMEDIOS_ID, remediosClearsTree, remediosIntersectsTile, remediosTerrainHeight, remediosViewDistance } from './sets.js';
import { WAVE4_MODELS } from './wave4-models.js';
import { WAVE4_PLACEMENTS } from './placements-wave4.js';
import { wallGround } from './wall-ground.js';
import { WAVE8_MODELS } from './wave8-models.js';
import { WAVE8_PLACEMENTS } from './placements-wave8.js';
import { lelloFacade } from './w236-bookshop.js';
import { briteiros, feiraCastle } from './w236-fortifications.js';
import { W236_PLANS } from './w236-plans.js';
import { bragaStadium } from './w236-stadium.js';
import { W249_PLANS } from './w249-plans.js';
import { penedaSanctuary, tibaesMonastery } from './w249-religious.js';
import { W264_PLANS } from './w264-plans.js';
import {
  medievalTownHall, oliveiraSquare, queenSquareFountain, vianaMisericordia, vilaRealCathedral, vilaRealTownHall,
} from './w264-sites.js';
import { stopStreamedLandmark, streamedLandmarkLOD } from './streamed-lod.js';
import { penedono, braganca, balio, braga, douro, pombeiro, ucanha, kadoorie, lanhoso } from './w343-r18.js';
import { numao, biscainhos, henrique, forteCao, jordao, camilo } from './w343-r22.js';
import { matosinhosMarket, vianaStation, cadeia, regufe, vilar, fafe } from './w343-r21.js';
import { donaChica, monteFarinha, pacoSousa, algoso } from './w343-r20.js';
import { lidador, freixoPalace, vidago, penedo, montedor, rivoli, quintela, travanca } from './w343-r19.js';
import { R19_PLANS } from './w343-r19-plans.js';
import { R20_PLANS } from './w343-r20-plans.js';
import { R21_PLANS } from './w343-r21-plans.js';
import { R22_PLANS } from './w343-r22-plans.js';
import { R18_PLANS } from './w343-r18-plans.js';
import { W343_PLANS } from './w343-plans.js';
import { bento, montalegre, torcato, coa } from './w343-inland.js';
import { W286_PLANS } from './w286-plans.js';
import { aroucaBridge, aroucaMonastery, bomJesusFunicular, bridgeViewDistance } from './w286-structures.js';

export { LANDMARKS };

export function disposeLandmark(object) {
  stopStreamedLandmark(object);
  disposeModel(object);
}

const bridgePalettes = {
  'ponte-do-infante': 'concrete granite',
  'ponte-maria-pia': 'iron granite',
  'ponte-sao-joao': 'concrete iron',
  'ponte-do-freixo': 'concrete iron',
  'ponte-eiffel-viana': 'iron granite',
  'ponte-de-lima': 'sandstone granite',
  'ponte-sao-goncalo': 'sandstone granite',
  'ponte-de-trajano': 'granite',
  'ponte-metalica-da-regua': 'iron granite',
  'ponte-rodoviaria-da-regua': 'concrete iron',
};

const models = {
  'castelo-de-numao': [numao, 'granite schist dark', [205, 650]],
  'museu-dos-biscainhos': [biscainhos, 'granite white dark tile', [145, 445]],
  'hotel-dom-henrique': [henrique, 'concrete glass dark iron', [175, 530]],
  'forte-do-cao': [forteCao, 'granite dark schist tile', [125, 400]],
  'teatro-jordao': [jordao, 'lioz granite glass dark', [145, 430]],
  'casa-museu-de-camilo-castelo-branco': [camilo, 'carCream carRed dark tile', [115, 370]],
  'mercado-municipal-de-matosinhos': [matosinhosMarket, 'white concrete glass dark', [175, 530]],
  'estacao-de-viana-do-castelo': [vianaStation, 'granite lioz dark tile', [150, 440]],
  'torre-da-cadeia': [cadeia, 'granite lioz dark', [120, 400]],
  'farol-de-regufe': [regufe, 'red glass white dark', [110, 375]],
  'torre-de-vilar': [vilar, 'granite dark schist', [115, 360]],
  'cine-teatro-de-fafe': [fafe, 'theatreRose lioz dark tile', [140, 400]],
  'castelo-da-dona-chica': [donaChica, 'granite dark carCream greenTile', [145, 420]],
  'santuario-de-nossa-senhora-da-graca': [monteFarinha, 'granite lioz dark', [125, 390]],
  'mosteiro-de-paco-de-sousa': [pacoSousa, 'granite lioz dark tile', [165, 490]],
  'castelo-de-algoso': [algoso, 'granite schist dark', [150, 450]],
  'torre-lidador': [lidador, 'glass blue white iron', [185, 580]],
  'palacio-do-freixo': [freixoPalace, 'granite white dark tile', [150, 460]],
  'vidago-palace-hotel': [vidago, 'theatreRose white dark iron', [170, 515]],
  'casa-do-penedo': [penedo, 'granite dark tile sandstone', [95, 300]],
  'farol-de-montedor': [montedor, 'granite glass red white', [130, 430]],
  'teatro-municipal-rivoli': [rivoli, 'white glass dark red', [150, 460]],
  'torre-de-quintela': [quintela, 'granite dark tile', [105, 330]],
  'mosteiro-de-travanca': [travanca, 'granite dark lioz tile', [160, 480]],
  'castelo-de-penedono': [penedono, 'granite dark lioz', [125, 380]],
  'catedral-de-braganca': [braganca, 'granite white dark tile', [175, 500]],
  'mosteiro-de-leca-do-balio': [balio, 'granite dark lioz tile', [150, 430]],
  'torre-de-menagem-de-braga': [braga, 'granite dark lioz', [110, 340]],
  'museu-do-douro': [douro, 'theatreRose granite dark tile', [150, 420]],
  'mosteiro-de-santa-maria-de-pombeiro': [pombeiro, 'granite dark lioz tile', [175, 510]],
  'torre-de-ucanha': [ucanha, 'sandstone dark tile', [105, 330]],
  'sinagoga-kadoorie': [kadoorie, 'white granite dark blue', [130, 390]],
  'castelo-de-lanhoso': [lanhoso, 'granite dark tile iron', [145, 410]],
  'basilica-de-sao-bento-da-porta-aberta': [bento, 'granite white dark tile', [140, 430]],
  'castelo-de-montalegre': [montalegre, 'granite dark white', [165, 490]],
  'basilica-de-sao-torcato': [torcato, 'granite lioz dark tile', [180, 550]],
  'museu-do-coa': [coa, 'schist dark glass', [175, 520]],
  ...Object.fromEntries(Object.entries(DAM_SITES).map(([id, site]) => [id, [
    buildDam, site.gates ? 'concrete dark damGate damWater' : 'concrete dark damGate',
    site.archRange ? [420, 1050] : site.gates ? [245, 585] : [220, 540],
  ]])),
  ...WAVE8_MODELS,
  ...WAVE4_MODELS,
  ...Object.fromEntries(Object.entries(BRIDGES).map(([id, build]) => [id, [build, bridgePalettes[id]]])),
  'sao-bento': [porto.saoBento, 'granite tile iron azulejo'],
  'camara-porto': [porto.cityHall, 'granite lioz dark tile', [200, 580]],
  'avenida-aliados': [sets.aliados, 'granite bronze glass iron lioz'],
  'carmo-carmelitas': [porto.carmo, 'granite tile dark azulejo', [170, 485]],
  'capela-das-almas': [almas, 'granite tile dark azulejo', [100, 320]],
  'santo-ildefonso': [ildefonso, 'granite tile dark azulejo', [145, 420]],
  'livraria-lello': [lelloFacade, 'white dark tile red', [90, 260]],
  'castelo-de-santa-maria-da-feira': [feiraCastle, 'granite dark', [160, 470]],
  'estadio-municipal-de-braga': [bragaStadium, 'concrete granite turf red', [245, 650]],
  'citania-de-briteiros': [briteiros, 'granite sandstone dark', [300, 740]],
  'palacio-da-bolsa': [porto.bolsa, 'granite glass tile dark', [200, 600]],
  'sao-francisco-porto': [porto.saoFrancisco, 'granite tile dark', [180, 520]],
  'mercado-do-bolhao': [porto.bolhao, 'granite tile iron glass'],
  'cafe-majestic': [shops, 'lioz granite dark tile', [85, 240]],
  'perola-do-bolhao': [shops, 'white azulejo dark tile', [75, 220]],
  'casa-de-serralves': [villa, 'penaRed white glass granite', [125, 345]],
  'estadio-do-dragao': [other.dragao, 'concrete white blue turf'],
  'castelo-do-queijo': [queijo, 'granite tile dark', [155, 440]],
  'farol-de-leca': [leca, 'white granite glass red', [180, 600]],
  'farolim-de-felgueiras': [felgueiras, 'granite glass red white', [105, 320]],
  'serra-do-pilar': [other.serraPilar, 'granite lioz tile dark', [170, 490]],
  'caves-de-gaia': [sets.gaia, 'granite white tile dark', [175, 530]],
  'se-de-braga': [other.cathedral, 'granite tile dark', [200, 600]],
  'sameiro': [other.sameiro, 'lioz granite tile dark', [185, 515]],
  'theatro-circo': [other.theatro, 'theatreRose granite dark tile', [145, 420]],
  'paco-dos-duques': [other.duques, 'granite tile red dark', [190, 540]],
  'mosteiro-de-tibaes': [tibaesMonastery, 'white granite tile dark', [160, 470]],
  'santuario-da-peneda': [penedaSanctuary, 'granite white tile dark', [310, 640]],
  'ponte-de-lima': [BRIDGES['ponte-de-lima'], bridgePalettes['ponte-de-lima'], [250, 510]],
  'santa-luzia-viana': [other.santaLuzia, 'granite lioz dark', [180, 520]],
  'sao-goncalo-amarante': [other.goncalo, 'granite lioz tile dark', [160, 460]],
  'castelo-de-lindoso': [other.lindoso, 'granite tile dark', [155, 450]],
  'espigueiros-de-lindoso': [sets.granaries, 'granite dark', [120, 335]],
  'castelo-de-braganca': [other.braganca, 'granite dark', [195, 570]],
  'domus-municipalis': [domus, 'granite tile dark', [95, 250]],
  [REMEDIOS_ID]: [sets.remediosStairs, 'granite white azulejo', [175, 440]],
  'santuario-dos-remedios': [other.remedios, 'white granite tile dark', [165, 490]],
  'palacio-de-mateus': [other.mateus, 'white granite tile dark', [145, 410]],
  'estacao-do-pinhao': [porto.pinhao, 'white dark tile azulejo', [100, 275]],
  'sao-miguel-do-castelo': [other.saoMiguel, 'granite tile dark', [85, 250]],
  'chafariz-praca-da-rainha': [queenSquareFountain, 'granite glass', [85, 200]],
  'antigos-pacos-viana': [medievalTownHall, 'granite dark iron', [110, 285]],
  'misericordia-de-viana': [vianaMisericordia, 'granite mourosGranite white dark tile iron', [135, 340]],
  'camara-de-vila-real': [vilaRealTownHall, 'granite white dark tile iron', [140, 370]],
  'se-de-vila-real': [vilaRealCathedral, 'granite tile dark glass red bronze white iron', [160, 410]],
  'largo-da-oliveira': [oliveiraSquare, 'granite tile dark glass lioz iron white bronze', [160, 410]],
  'antigos-pacos-guimaraes': [medievalTownHall, 'granite dark iron', [110, 285]],
  'elevador-do-bom-jesus': [bomJesusFunicular, 'granite white dark carCream carRed tile iron glass', [155, 385]],
  'ponte-516-arouca': [aroucaBridge, 'concrete cable bridgeGrate', [155, 450]],
  'mosteiro-de-arouca': [aroucaMonastery, 'white granite tile dark iron', [145, 410]],
};

const records = new Map(LANDMARKS.map(record => [record.id, record]));
const recessedModels = new Set([
  WAVE4_MODELS['batalha-centro-de-cinema'][0], WAVE4_MODELS['casa-de-cha-da-boa-nova'][0],
  numao, biscainhos, henrique, forteCao, jordao, camilo,
  matosinhosMarket, vianaStation, cadeia, regufe, vilar, fafe,
  donaChica, monteFarinha, pacoSousa, algoso,
  lidador, freixoPalace, vidago, penedo, montedor, rivoli, quintela, travanca,
  penedono, braganca, balio, braga, douro, pombeiro, ucanha, kadoorie, lanhoso,
  bento, montalegre, torcato, coa,
  WAVE4_MODELS['gil-eannes'][0],
  WAVE4_MODELS['jardim-de-santa-barbara'][0],
  WAVE4_MODELS['aqueduto-santa-clara-vila-do-conde'][0],
  WAVE4_MODELS['funicular-dos-guindais'][0],
  WAVE4_MODELS['she-changes'][0],
  sets.granaries, WAVE4_MODELS['palacio-de-cristal-porto'][0], WAVE4_MODELS['fortaleza-de-valenca'][0],
  WAVE4_MODELS['muralhas-fernandinas'][0], WAVE4_MODELS['paco-dos-condes-barcelos'][0],
  felgueiras, sets.gaia, other.lindoso, WAVE4_MODELS['forte-santiago-da-barra'][0],
  WAVE4_MODELS['arco-da-porta-nova-braga'][0], WAVE8_MODELS['castelo-de-mogadouro'][0],
  WAVE4_MODELS['piscina-das-mares'][0],
  WAVE4_MODELS['alfandega-do-porto'][0],
  WAVE8_MODELS['forte-de-sao-joao-da-foz'][0],
  WAVE4_MODELS['mosteiro-santa-clara-vila-do-conde'][0],
  WAVE8_MODELS['mosteiro-de-rendufe'][0],
  WAVE8_MODELS['igreja-de-castro-de-avelas'][0],
  WAVE4_MODELS['hospital-de-santo-antonio'][0], WAVE8_MODELS['terminal-de-cruzeiros-de-leixoes'][0],
  WAVE8_MODELS['convento-de-sao-francisco-guimaraes'][0], WAVE8_MODELS['convento-de-corpus-christi'][0],
  WAVE8_MODELS['mosteiro-de-salzedas'][0], WAVE8_MODELS['igreja-da-trindade-porto'][0],
  leca, other.braganca, WAVE4_MODELS['torre-do-relogio-caminha'][0],
  WAVE8_MODELS['mosteiro-de-grijo'][0], WAVE8_MODELS['casa-do-infante'][0],
  WAVE8_MODELS['capela-de-sao-frutuoso'][0], shops, queijo, WAVE4_MODELS['teatro-nacional-sao-joao'][0],
  WAVE4_MODELS['estacao-de-campanha'][0], WAVE4_MODELS['igreja-romanica-cedofeita'][0], almas, WAVE4_MODELS['torre-de-menagem-chaves'][0], WAVE4_MODELS['congregados-braga'][0],
  WAVE8_MODELS['igreja-de-sao-nicolau-porto'][0], villa, museum, transparente, domus, market, penha,
  other.santaLuzia, ildefonso, WAVE4_MODELS['paco-arquiepiscopal-braga'][0], WAVE4_MODELS['congregados-porto'][0],
  WAVE8_MODELS['palacio-da-brejoeira'][0], WAVE8_MODELS['paco-episcopal-do-porto'][0],
  porto.carmo, WAVE4_MODELS['se-de-miranda-do-douro'][0], WAVE4_MODELS['palacio-dos-carrancas'][0],
  WAVE8_MODELS['capela-do-senhor-da-pedra'][0], WAVE8_MODELS['torre-de-lapela'][0], WAVE8_MODELS['igreja-de-santa-marinha-gaia'][0],
  other.theatro, other.saoMiguel, WAVE4_MODELS['igreja-dos-grilos'][0], WAVE4_MODELS['igreja-do-bonfim'][0],
  WAVE4_MODELS['reitoria-universidade-porto'][0], WAVE4_MODELS['bom-jesus-de-matosinhos'][0],
  porto.cityHall, WAVE8_MODELS['igreja-dos-santos-passos'][0], WAVE8_MODELS['se-de-lamego'][0],
  WAVE4_MODELS['matriz-vila-do-conde'][0], WAVE4_MODELS['se-de-viana-do-castelo'][0], WAVE4_MODELS['matriz-barcelos'][0],
  other.goncalo, other.remedios, WAVE4_MODELS['igreja-da-lapa-porto'][0], WAVE4_MODELS['casino-da-povoa'][0],
  WAVE8_MODELS['igreja-de-santa-clara-porto'][0], WAVE8_MODELS['basilica-de-torre-de-moncorvo'][0],
  other.duques, other.mateus, other.serraPilar, other.sameiro,
  WAVE4_MODELS['coliseu-do-porto'][0], WAVE4_MODELS['palacio-do-raio'][0]]);
const qualityDetail = { low: 0, medium: 1, high: 2, ultra: 3 };
const qualityDistance = { low: .60, medium: .80, high: 1, ultra: 1.10 };

/** Build a landmark in local metres for the W10/W26 placement contract. */
export function createLandmark(id, ctx, tier) {
  const record = records.get(id);
  if (!record) throw new RangeError('Unknown Norte landmark: ' + id);
  const { THREE } = ctx;
  const [build, palette, thresholds] = models[id];
  const frontage = frontages[id];
  const distances = thresholds ?? frontage?.slice(1);
  if (tier !== undefined && (!distances || !Number.isInteger(tier) || tier < 0 || tier > 2)) {
    throw new RangeError('Invalid Norte landmark tier: ' + tier);
  }
  const detail = qualityDetail[ctx.settings?.quality] ?? qualityDetail.high;
  const materials = norteMaterials(THREE, palette.split(' '), ctx.uniforms, record, detail);
  const surveyed = DAM_SITES[id] ?? R22_PLANS[id] ?? R21_PLANS[id] ?? R20_PLANS[id] ?? R19_PLANS[id] ?? R18_PLANS[id] ?? W343_PLANS[id] ?? W286_PLANS[id] ?? W264_PLANS[id] ?? W249_PLANS[id] ?? W236_PLANS[id];
  const placement = surveyed ?? WAVE8_PLACEMENTS[id] ?? WAVE4_PLACEMENTS[id] ?? PLACEMENTS[id];
  // The engine adds groundZ outside the returned object.
  const datum = placement.datumM ?? (surveyed || id === REMEDIOS_ID ? placement.groundM : ctx.groundZ);
  const offset = Number.isFinite(ctx.groundZ) ? datum - ctx.groundZ : 0;
  function makeLevel(level) {
    const radius = (DAM_SITES[id] ?? R22_PLANS[id] ?? R21_PLANS[id] ?? R20_PLANS[id] ?? R19_PLANS[id] ?? R18_PLANS[id] ?? W343_PLANS[id] ?? W286_PLANS[id])?.radius ?? (id === REMEDIOS_ID ? record.radius : undefined);
    const g = new ModelBuilder(THREE, materials, record.name, radius);
    g.surfaces = new Map();
    g.wallGround = wallGround(record, Number.isFinite(ctx.groundZ) &&
      Math.abs(ctx.groundZ - placement.groundM) < 15 ? datum : undefined);
    if (ctx.inspectWallBase) g.wallBase = (a, b) => ctx.inspectWallBase(level ?? 0, datum, a, b);
    g.detail = (id === REMEDIOS_ID || frontage) && level > 0 ? Math.min(detail, 2 - level) : detail;
    build(g, placement, record, level);
    if (frontage && level < 2) frontage[0](g, placement, level === 0 && detail >= 1);
    flushSurfaces(g);
    return g.finish();
  }
  let model;
  if (distances && tier === undefined) {
    const scale = qualityDistance[ctx.settings?.quality] ?? 1;
    const streamed = ctx.camera && ctx.origin && [ctx.e, ctx.n, ctx.groundZ].every(Number.isFinite);
    if (streamed && (recessedModels.has(build) ||
        frontage || id === 'estacao-do-pinhao' || DAM_SITES[id] || W286_PLANS[id] || W264_PLANS[id] || W249_PLANS[id] ||
        id === 'ponte-de-lima' || id === REMEDIOS_ID)) {
      const measure = id === REMEDIOS_ID ? remediosViewDistance(ctx.groundZ) :
        id === 'ponte-516-arouca' ? bridgeViewDistance(placement, ctx.groundZ) : undefined;
      model = streamedLandmarkLOD(ctx, record.name, distances.map(distance => distance * scale), makeLevel, measure);
    } else {
      model = new THREE.LOD();
      model.name = record.name;
      for (const [level, distance] of [0, ...distances].entries()) {
        const object = makeLevel(level);
        object.name = ['Near', 'Middle', 'Far'][level];
        object.visible = level === 0;
        model.addLevel(object, distance * scale, level === 0 ? 0 : .10);
      }
    }
  } else {
    model = makeLevel(tier);
  }
  model.userData.landmark = id;
  model.userData.quality = detail;
  for (const child of model.children) child.position.y += offset;
  return model;
}

const remediosTreeMeshes = new Set([...Object.values(TREE_MODELS).map(model => 'prop.' + model), 'prop.orange-laden']);

function clearPropTrees(THREE, mesh, { zone, originX, originY }, releases) {
  const { count, instanceMatrix, instanceColor } = mesh;
  const { array } = instanceMatrix;
  let retained;
  for (let i = 0; i < count * 16; i += 16) {
    const e = originX + array[i + 12], n = originY - array[i + 14];
    if (remediosClearsTree(zone, e, n, 2.5)) {
      retained ??= Array.from({ length: i / 16 }, (_, index) => index);
    } else retained?.push(i / 16);
  }
  if (!retained) return;
  const filtered = subsetInstances(THREE, instanceMatrix, retained);
  const colors = instanceColor && subsetInstances(THREE, instanceColor, retained);
  mesh.dispose();
  mesh.instanceMatrix = filtered;
  if (colors) mesh.instanceColor = colors;
  mesh.count = retained.length;
  releases.push(() => {
    if (mesh.instanceMatrix !== filtered) return;
    mesh.dispose();
    mesh.instanceMatrix = instanceMatrix;
    if (colors) mesh.instanceColor = instanceColor;
    mesh.count = count;
  });
}

function subsetInstances(THREE, attribute, retained) {
  const { array, itemSize, normalized } = attribute;
  const filtered = new array.constructor(retained.length * itemSize);
  for (const [i, instance] of retained.entries()) {
    const offset = instance * itemSize;
    filtered.set(array.subarray(offset, offset + itemSize), i * itemSize);
  }
  return new THREE.InstancedBufferAttribute(filtered, itemSize, normalized);
}

function cutRemediosTerrain(THREE, geometry, { originX, originY }, releases) {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  if (!position || !normal || !geometry.index) return;
  const { array } = position;
  let positions;
  for (let i = 0; i < array.length; i += 3) {
    const height = remediosTerrainHeight(originX + array[i], originY - array[i + 2], array[i + 1]);
    if (height === array[i + 1]) continue;
    (positions ??= array.slice())[i + 1] = height;
  }
  if (!positions) return;
  const adjusted = new THREE.BufferAttribute(positions, 3);
  geometry.setAttribute('position', adjusted);
  geometry.setAttribute('normal', new THREE.BufferAttribute(
    fitDamNormals(array, positions, geometry.index.array, normal.array), 3, normal.normalized));
  geometry.boundingBox = geometry.boundingSphere = null;
  releases.push(() => {
    if (geometry.getAttribute('position') !== adjusted) return;
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.boundingBox = geometry.boundingSphere = null;
  });
}

/** Fit the live L0 terrain and clear Props within the Remédios corridor. */
export function applyRemediosClearance(THREE, group, payload, releases) {
  if (payload.level !== 0 || !remediosIntersectsTile(payload)) return;
  for (const mesh of group.children) {
    const key = mesh.userData?.meshKey;
    if (remediosTreeMeshes.has(key) && mesh.isInstancedMesh) clearPropTrees(THREE, mesh, payload, releases);
    else if (key === 'gnd.terrain' || key === 'fallback.terrain') cutRemediosTerrain(THREE, mesh.geometry, payload, releases);
  }
}
