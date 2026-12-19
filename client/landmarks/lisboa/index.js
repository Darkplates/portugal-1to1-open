import { ModelBuilder } from '../geometry.js';
import { disposeLandmark } from '../models.js';
import { CATALOG } from './catalog.js';
import { SURVEY } from './survey-data.js';
import { flushSurfaces } from './geometry.js';
import { regionalMaterials } from './materials.js';
import { LANDMARKS } from './registry.js';
import * as churches from './churches.js';
import * as palaces from './palaces.js';
import * as modern from './modern.js';
import * as structures from './structures.js';
import { WAVE4_CATALOG } from './wave4-catalog.js';
import { WAVE4_DEFINITIONS } from './wave4-models.js';
import { WAVE4_SURVEY } from './wave4-survey-data.js';
import { WAVE7_SURVEY } from './wave7-survey-data.js';
import { WAVE7_MODELS } from './wave7-models.js';
import { createWave7 } from './wave7-geometry.js';
import { WAVE8_SURVEY } from './wave8-survey-data.js';
import { WAVE8_MODELS } from './wave8-models.js';
import { W233_SURVEY } from './w233-data.js';
import { regaleira } from './w233-regaleira.js';
import { roca } from './w233-roca.js';
import { conventNovo, conventVelho, portinho } from './w233-arrabida.js';
import { W241_PLAN } from './w241-data.js';
import { sintra } from './w241-sintra.js';
import { monserrate } from './w241-monserrate.js';
import { W342_SURVEY } from './w342-survey.js';
import { W342_MODELS } from './w342-sites.js';

const definitions = {
  estrela: [churches.estrela, 'lioz marble tile dark'],
  pantheon: [churches.pantheon, 'marble lioz dark'],
  vicente: [churches.vicente, 'white tile lioz dark'],
  carmo: [churches.carmo, 'granite sandstone lioz dark'],
  antonio: [churches.antonio, 'lioz tile marble dark'],
  bicos: [palaces.bicos, 'lioz tile marble dark'],
  conceicao: [churches.conceicao, 'lioz marble tile dark'],
  martires: [churches.martires, 'lioz tile marble dark'],
  roque: [churches.roque, 'white tile lioz dark'],
  teatro: [palaces.teatro, 'lioz tile marble dark'],
  pacos: [palaces.pacos, 'lioz tile marble dark'],
  saobento: [palaces.saobento, 'lioz tile marble dark'],
  ajuda: [palaces.ajuda, 'lioz tile marble dark'],
  belem: [palaces.belem, 'pink tile lioz dark'],
  fronteira: [palaces.fronteira, 'white tile dark azulejo'],
  gulbenkian: [modern.gulbenkian, 'concrete wood glass white'],
  rossioStation: [modern.rossioStation, 'lioz tile marble dark'],
  oriente: [modern.oriente, 'concrete glass iron white'],
  gloria: [modern.gloria, 'iron yellow white glass'],
  bica: [modern.bica, 'iron yellow white glass'],
  lavra: [modern.lavra, 'iron yellow white glass'],
  jorge: [structures.jorge, 'sandstone tile granite dark'],
  jose: [structures.jose, 'lioz marble bronze'],
  rossioSquare: [structures.rossioSquare, 'lioz marble bronze glass'],
  pombal: [structures.pombal, 'lioz granite bronze'],
  obelisk: [structures.obelisk, 'lioz granite bronze'],
  maat: [modern.maat, 'white ceramic glass concrete'],
  ccb: [modern.ccb, 'sandstone lioz concrete glass'],
  amoreiras: [modern.amoreiras, 'concrete glass pink blue'],
  campo: [modern.campo, 'brick tile dark navy'],
  luz: [modern.luz, 'concrete red iron green'],
  alvalade: [modern.alvalade, 'concrete green yellow iron'],
  capuchos: [palaces.capuchos, 'granite tile white dark'],
  queluz: [palaces.queluz, 'pink lioz tile dark'],
  mafra: [palaces.mafra, 'lioz marble tile dark'],
  cidadela: [structures.cidadela, 'sandstone white tile dark'],
  marta: [structures.marta, 'white navy tile red'],
  juliao: [structures.juliao, 'sandstone granite glass tile'],
  bugio: [structures.bugio, 'sandstone granite dark red'],
  palmela: [structures.palmela, 'granite sandstone tile dark'],
  filipe: [structures.filipe, 'sandstone granite tile dark'],
  espichel: [churches.espichel, 'white lioz tile dark'],
  cerca: [palaces.cerca, 'white lioz tile dark'],
  seteais: [palaces.seteais, 'straw lioz tile dark'],
  jesus: [churches.jesus, 'lioz sandstone tile dark'],
  livramento: [modern.livramento, 'pink sage lioz azulejo'],
  ...WAVE4_DEFINITIONS,
};

const byId = new Map(LANDMARKS.map(item => [item.id, item]));
const wave7ById = new Map(WAVE7_SURVEY.map(item => [item.id, item]));
const wave8ById = new Map(WAVE8_SURVEY.map(item => [item.id, item]));
const qualityDetail = new Map([['low', 0], ['medium', 1], ['high', 2], ['ultra', 3]]);
const qualityDistance = { low: .60, medium: .80, high: 1, ultra: 1.10 };
const facadeDistance = { w4Casino: 330, w4Paula: 175, w4Coches: 340,
  w4Conhecimento: 260, w4Cinema: 145, w4Lopes: 280,
  gulbenkian: 370, juliao: 385, w4Champalimaud: 345, luz: 450, alvalade: 430, ccb: 380,
  w4Lx: 340, w4Arena: 455, w4Bocage: 210, w4Cordoaria: 390, w4Fluvial: 220,
  cidadela: 360, maat: 330, espichel: 315, queluz: 350, w4Oeiras: 255, w4Peninha: 195,
  marta: 205, w4Oceanario: 395, w4Domingos: 245, w4Santiago: 295,
  carmo: 305, fronteira: 295, w4Sodre: 325, w4Antiga: 335, w4Aquario: 260,
  saobento: 370, livramento: 275, w4Coliseu: 310, w4Agua: 215,
  vicente: 360, w4Apolonia: 345, w4Azulejo: 265,
  ajuda: 405, cerca: 205, w4Foz: 310, w4Ribeira: 340, w4Tejo: 365,
  martires: 235, jesus: 255, campo: 390, w4Carlos: 245, belem: 315,
  filipe: 325, oriente: 420, w4Bruno: 210, amoreiras: 430, w4Portugal: 315, w4Tecnico: 265 };
// Existing surveyed plans upgraded to independently buildable three-tier models.
const rebuilt = {
  'telecabine-lisboa': [...definitions.w4Telecabine, 245, 700],
  'rossio-coluna-e-fontes': [...definitions.rossioSquare, 245, 620],
  'estatua-de-dom-jose-i': [...definitions.jose, 220, 580],
  'boca-do-inferno': [...definitions.w4Inferno, 245, 655],
  'elevador-da-gloria': [...definitions.gloria, 160, 425],
  'elevador-da-bica': [...definitions.bica, 160, 430],
  'elevador-da-lavra': [...definitions.lavra, 155, 420],
  'obelisco-dos-restauradores': [...definitions.obelisk, 220, 540],
  'miradouro-de-sao-pedro-de-alcantara': [...definitions.w4Alcantara, 275, 675],
  'monumento-marques-de-pombal': [...definitions.pombal, 285, 740],
  'fragata-dom-fernando-ii-e-gloria': [...WAVE7_MODELS['fragata-dom-fernando-ii-e-gloria'], 295, 770],
  'castelo-de-sesimbra': [...definitions.w4Castelo, 355, 855],
  'ericeira-igreja-e-arriba': [...definitions.w4Ericeira, 315, 760],
  'miradouro-de-santa-luzia': [...definitions.w4Luzia, 215, 555],
  'cemiterio-dos-prazeres': [...definitions.w4Prazeres, 245, 620],
  'castelo-de-palmela': [...definitions.palmela, 365, 950],
  'castelo-de-sao-jorge': [...definitions.jorge, 410, 990],
  'igreja-e-miradouro-da-graca': [...definitions.w4Graca, 330, 810],
  'elevador-da-boca-do-vento': [...definitions.w4Elevador, 265, 695],
  'palacio-de-mafra': [...definitions.mafra, 445, 1090],
  'convento-dos-capuchos': [...definitions.capuchos, 170, 425],
  'casa-de-santa-maria-cascais': [...WAVE7_MODELS['casa-de-santa-maria-cascais'], 225, 555],
  'teatro-d-maria-ii': [...definitions.teatro, 295, 725],
  'chalet-da-condessa-d-edla': [...WAVE7_MODELS['chalet-da-condessa-d-edla'], 205, 495],
  'sinagoga-shaare-tikva': [...WAVE8_MODELS['sinagoga-shaare-tikva'], 195, 465],
  'conceicao-velha': [...definitions.conceicao, 215, 545],
  'casa-dos-bicos': [...definitions.bicos, 210, 520],
  'museu-condes-de-castro-guimaraes': [...definitions.w4Condes, 245, 610],
  'panteao-nacional': [...definitions.pantheon, 365, 880],
  'basilica-da-estrela': [...definitions.estrela, 335, 805],
  'pacos-do-concelho-lisboa': [...definitions.pacos, 285, 670],
  'convento-do-beato': [...WAVE8_MODELS['convento-do-beato'], 310, 710],
  'igreja-de-sao-roque': [...definitions.roque, 225, 555],
  'museu-do-aljube': [...WAVE8_MODELS['museu-do-aljube'], 195, 485],
  'estacao-do-rossio': [...definitions.rossioStation, 295, 705],
  'farol-do-bugio': [...definitions.bugio, 255, 665],
  'farol-da-guia': [...definitions.w4Guia, 250, 660],
  'palacio-biester': [...WAVE7_MODELS['palacio-biester'], 225, 560],
  'se-de-setubal': [...WAVE7_MODELS['se-de-setubal'], 255, 625],
  'farol-do-cabo-raso': [...WAVE8_MODELS['farol-do-cabo-raso'], 195, 510],
  'palacio-de-seteais': [...definitions.seteais, 255, 630],
  'igreja-da-madalena-lisboa': [...WAVE8_MODELS['igreja-da-madalena-lisboa'], 205, 515],
  'igreja-de-santo-antonio': [...definitions.antonio, 215, 535],
};
const surveyed = {
  ...rebuilt,
  ...W342_MODELS,
  'quinta-da-regaleira': [regaleira, 'lioz marble dark tile', 245, 585],
  'farol-do-cabo-da-roca': [roca, 'white tile glass red granite', 265, 650],
  'convento-da-arrabida': [conventNovo, 'white tile granite dark', 290, 680],
  'convento-velho-da-arrabida': [conventVelho, 'white tile granite dark', 275, 630],
  'portinho-da-arrabida': [portinho, 'white tile granite dark', 285, 690],
  'palacio-nacional-de-sintra': [sintra, 'white tile lioz dark', 225, 590],
  'palacio-de-monserrate': [monserrate, 'sandstone lioz dark tile', 200, 520],
};

function createSurveyed(record, ctx, tier) {
  const { THREE } = ctx;
  const [build, palette, middle, far] = surveyed[record.id];
  const materials = regionalMaterials(THREE, palette.split(' '), ctx.uniforms?.uNight ?? { value: 0 }, record.id);
  const scale = qualityDistance[ctx.settings?.quality] ?? 1;
  const detail = qualityDetail.get(ctx.settings?.quality) ?? 2;
  const site = W233_SURVEY[record.id];
  const addition = W342_SURVEY.find(row => row.id === record.id);
  const ownParts = addition?.parts ?? (rebuilt[record.id] ?
    wave7ById.get(record.id)?.parts ?? wave8ById.get(record.id)?.parts ??
    (SURVEY[record.id] ?? WAVE4_SURVEY[record.id])[3] : null);
  const plan = W241_PLAN[record.id];
  const used = new Set();
  const common = tier === undefined && !ownParts ? new ModelBuilder(THREE, materials, record.name) : null;
  if (common) {
    common.surfaces = new Map();
    common.landmarkId = record.id;
    common.geographicElevation = ctx.geographicElevation ?? Number.isFinite(ctx.groundZ);
    common.wallAudit = ctx.wallAudit;
  }
  const keys = new Map(Object.entries(materials).map(([key, material]) => [material, key]));
  function makeLevel(level) {
    const g = new ModelBuilder(THREE, materials, record.name);
    g.landmarkId = record.id;
    g.wallAudit = ctx.wallAudit;
    g.surfaces = new Map();
    g.detail = 2 - level;
    g.geographicElevation = ctx.geographicElevation ?? Number.isFinite(ctx.groundZ);
    g.siteYaw = record.rotationDeg * Math.PI / 180;
    // Pitched envelopes and footings have the same silhouette at every tier.
    // Give each LOD its own mesh but share their already registered geometry.
    if (common) g.commonEnvelopes = level === 0 ? common : false;
    if (ownParts) {
      g.flattenSurveyRings = true;
      build(g, ownParts, record.heightM);
    } else build(g, site?.parts ?? SURVEY[record.id][3], plan);
    flushSurfaces(g);
    if (common && level === 0) flushSurfaces(common);
    for (const mesh of common?.group.children ?? []) {
      g.mesh(keys.get(mesh.material), mesh.geometry);
    }
    const root = g.finish();
    for (const mesh of root.children) {
      used.add(mesh.material);
      mesh.castShadow = detail >= 2 && mesh.material !== materials.glass;
      mesh.receiveShadow = detail >= 1;
    }
    return root;
  }
  const root = tier === undefined ? new THREE.LOD() : makeLevel(tier);
  if (tier === undefined) {
    for (const [level, distance] of [0, middle, far].entries()) {
      const model = makeLevel(level);
      model.name = ['Near', 'Middle', 'Far'][level];
      model.visible = level === 0;
      root.addLevel(model, distance * scale, level === 0 ? 0 : .10);
    }
  }
  root.name = record.name;
  root.userData.landmark = record.id;
  for (const material of Object.values(materials)) {
    if (used.has(material)) continue;
    material.map?.dispose();
    material.dispose();
  }
  return root;
}

/** Build a new root in local metres. The caller owns placement and disposal. */
export function createLandmark(id, ctx, tier) {
  const record = byId.get(id);
  if (!record) throw new RangeError('Unknown regional landmark: ' + id);
  if (tier !== undefined && (!surveyed[id] || !Number.isInteger(tier) || tier < 0 || tier > 2)) {
    throw new RangeError('Invalid Lisboa landmark tier: ' + tier);
  }
  if (surveyed[id]) return createSurveyed(record, ctx, tier);
  const legacy = wave7ById.get(id) ?? wave8ById.get(id);
  const kind = legacy ? undefined : (CATALOG[id] ?? WAVE4_CATALOG[id])[3];
  const definition = legacy ? WAVE7_MODELS[id] ?? WAVE8_MODELS[id] : definitions[kind];
  // Only entries with a reviewed switch distance use the two-tier builder.
  const [build, palette, distance = facadeDistance[kind]] = definition;
  if (legacy && !distance) return createWave7(legacy, definition, ctx);
  const parts = legacy?.parts ?? (SURVEY[id] ?? WAVE4_SURVEY[id])[3];
  const { THREE } = ctx;
  const materials = regionalMaterials(THREE, palette.split(' '), ctx.uniforms?.uNight ?? { value: 0 }, record.id);
  const detail = qualityDetail.get(ctx.settings?.quality) ?? 2;
  function makeModel(level) {
    const builder = new ModelBuilder(THREE, materials, record.name);
    builder.landmarkId = id;
    builder.wallAudit = ctx.wallAudit;
    builder.detail = level;
    // Older builders have locked geometry budgets. Opt in only the reviewed plans.
    builder.flattenSurveyRings = Boolean(distance);
    builder.surfaces = new Map();
    builder.geographicElevation = ctx.geographicElevation ?? Number.isFinite(ctx.groundZ);
    build(builder, parts, record.heightM);
    flushSurfaces(builder);
    return builder.finish();
  }
  const root = distance && detail ? new THREE.LOD() : makeModel(detail);
  if (root.isLOD) {
    root.name = record.name;
    root.addLevel(makeModel(detail), 0);
    const far = makeModel(0);
    far.visible = false;
    root.addLevel(far, distance * (qualityDistance[ctx.settings?.quality] ?? 1), .1);
  }
  const used = new Set();
  root.userData.landmark = id;
  root.traverse(object => {
    if (!object.isMesh) return;
    used.add(object.material);
    object.castShadow = detail >= 2 && object.material.name !== 'landmark.glass';
    object.receiveShadow = detail >= 1;
  });
  for (const material of Object.values(materials)) {
    if (used.has(material)) continue;
    material.map?.dispose();
    material.dispose();
  }
  return root;
}

export { LANDMARKS, disposeLandmark };
