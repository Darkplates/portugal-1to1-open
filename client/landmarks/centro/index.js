import { finalSix } from './w344-round16.js';
import { thirdPass } from './w344-round15.js';
import { legacy14 } from './w344-legacy14.js';
import { remainingModels } from './w344-round14.js';
import { castleBuildings } from './w344-castle-buildings.js';
import { regionalModels } from './w344-round13.js';
import { historicModels } from './w344-historic.js';
import { gapParts } from './w344-r12-data.js';
import { gapModels } from './w344-round12.js';
import { schools, clara, miniatures } from './w344-round10.js';
import { ourem, novo, pombal, sabugal, palace, cathedral } from './w344-round9.js';
import { portoMos, caldas, vistaChapel, seNova } from './w344-round8.js';
import { chalets, vistaAlegre, santaCruz, barra } from './w344-round7.js';
import { withRanges } from './w344-faces.js';
import { palheiros, celas } from './w344-round6.js';
import { disposeLandmark } from '../models.js';
import { ARCHITECTURE_MODELS } from './architecture-models.js';
import { FOOTPRINTS } from './footprints.js';
import { FORTIFICATION_MODELS } from './fortifications.js';
import { CentroBuilder } from './geometry.js';
import { nazareFort, replaceFortLight } from './nazare-fort.js';
import { ascensor, INFRASTRUCTURE_MODELS } from './infrastructure.js';
import { centroMaterials } from './materials.js';
import { LANDMARKS } from './registry.js';
import { canalFront, SETTLEMENT_MODELS } from './settlements.js';
import { WAVE4_ARCHITECTURE } from './wave4-architecture.js';
import { WAVE4_FOOTPRINTS } from './wave4-footprints.js';
import { WAVE4_FORTS } from './wave4-forts.js';
import { WAVE4_SITES } from './wave4-sites.js';
import { WAVE4_WATER } from './wave4-water.js';
import { createWave7 } from '../lisboa/wave7-geometry.js';
import { WAVE7_SURVEY } from './wave7-survey-data.js';
import { WAVE7_MODELS } from './wave7-models.js';
import { WAVE8_SURVEY } from './wave8-survey-data.js';
import { WAVE8_MODELS } from './wave8-models.js';
import { createW237, getW237Parts } from './w237-models.js';
import { createW265, getW265Parts } from './w265-models.js';
import { createCentroDam, getDamParts } from './dams.js';
import { createW288, getW288Parts } from './w288-models.js';

const PARTS = { ...ARCHITECTURE_MODELS, ...FORTIFICATION_MODELS, ...INFRASTRUCTURE_MODELS, ...SETTLEMENT_MODELS };
const WAVE4_MODELS = { ...WAVE4_ARCHITECTURE, ...WAVE4_FORTS, ...WAVE4_SITES, ...WAVE4_WATER };
import { coimbraStadium, estrela, berlenga, monsanto, fruit, alcobaca } from './w344-round11.js';

import { quality18 } from './w344-round18.js';
import { quality22 } from './w344-round22.js';
import { churches24 } from './w344-round24-churches.js';
import { forts24 } from './w344-round24-forts.js';
import { fitWorldGround } from './w344-round26-ground.js';
import { fitWorldGroundNazare } from './w344-r27-nazare.js';
import { finishFortificationMasonry } from './w344-round25-masonry.js';

const quality18Compositions = quality18({ ...PARTS, ...WAVE4_MODELS });
const COMPOSITIONS = {
  ...quality18Compositions,
  ...gapModels,
  ...regionalModels,
  ...remainingModels,
  ...thirdPass,
  ...finalSix,
  ...castleBuildings(PARTS,WAVE4_MODELS),
  ...legacy14(PARTS,WAVE4_MODELS),
  ...historicModels({...PARTS,...WAVE4_MODELS}),
  'estadio-cidade-de-coimbra': withRanges(coimbraStadium),
  'torre-da-serra-da-estrela': withRanges(estrela),
  'farol-da-berlenga': withRanges(berlenga),
  'aldeia-de-monsanto': withRanges(monsanto),
  'praca-da-fruta': withRanges(fruit),
  'mosteiro-de-alcobaca': withRanges(alcobaca),
  'paco-das-escolas': withRanges(schools),
  'mosteiro-santa-clara-a-nova': withRanges(clara),
  'portugal-dos-pequenitos': withRanges(miniatures),
  'castelo-de-ourem': withRanges(ourem),
  'castelo-de-castelo-novo': withRanges(novo),
  'castelo-de-pombal': withRanges(pombal),
  'castelo-do-sabugal': withRanges(sabugal),
  'paco-dos-condes-de-ourem': withRanges(palace),
  'se-velha-de-coimbra': withRanges(cathedral),
  'castelo-de-porto-de-mos': withRanges(portoMos),
  'hospital-termal-caldas': withRanges(caldas),
  'capela-da-vista-alegre': withRanges(vistaChapel),
  'se-nova-de-coimbra': withRanges(seNova),
  'palheiros-da-costa-nova': withRanges(palheiros),
  'mosteiro-de-celas': withRanges(celas),
  'ascensor-da-nazare': withRanges(ascensor),
  'aveiro-arte-nova': canalFront,
  'farol-da-barra': withRanges(barra),
  'chales-das-penhas-douradas': withRanges(chalets),
  'fabrica-da-vista-alegre': withRanges(vistaAlegre),
  'mosteiro-de-santa-cruz': withRanges(santaCruz),
  ...quality22,
  ...churches24,
  ...forts24,
};
const records = new Map(LANDMARKS.map(record => [record.id, record]));
const wave7ById = new Map(WAVE7_SURVEY.map(record => [record.id, record]));
const wave8ById = new Map(WAVE8_SURVEY.map(record => [record.id, record]));
const QUALITY = new Map(['low', 'medium', 'high', 'ultra'].map((name, i) => [name, i]));
const SURVEY_DATUM = new Map([
  ['ponte-pedro-e-ines', 16.5],
  ['torre-da-serra-da-estrela', 1993],
]);

export { LANDMARKS, disposeLandmark };

export function getLandmarkParts(id) {
  if (!records.has(id)) return undefined;
  return gapParts.get(id) ?? getW288Parts(id) ?? getDamParts(id) ?? getW265Parts(id) ?? getW237Parts(id) ?? wave8ById.get(id)?.parts ?? wave7ById.get(id)?.parts ??
    WAVE4_FOOTPRINTS[id] ?? FOOTPRINTS[id];
}

// Material finishers can add attributes to a geometry after the model mounts.
// Retain the source for its first material and reuse one clone per additional material.
function isolateMaterialGeometries(model) {
  const variantsByGeometry = new Map();
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { geometry, material } = mesh;
    const variants = variantsByGeometry.get(geometry);
    if (!variants) {
      variantsByGeometry.set(geometry, new Map([[material, geometry]]));
      return;
    }
    if (!variants.has(material)) variants.set(material, geometry.clone());
    mesh.geometry = variants.get(material);
  });
}

/** Build a caller-owned, unrotated model in metres. */
export function createLandmark(id, ctx, tier) {
  const record = records.get(id);
  if (!record) throw new RangeError('Unknown Centro landmark: ' + id);
  const quality = QUALITY.get(ctx.settings?.quality) ?? 2;
  const surveyed = createW288(record, ctx, quality, tier) ?? createCentroDam(record, ctx, quality, tier) ??
    createW265(record, ctx, quality, tier) ?? createW237(record, ctx, quality, tier);
  if (surveyed) return finishFortificationMasonry(surveyed, ctx.THREE, quality);
  const fixedTier = Number.isInteger(tier) && tier >= 0 && tier <= 2 ? tier : undefined;
  const legacy = wave7ById.get(id) ?? wave8ById.get(id);
  if (legacy) {
    const [build, palette] = WAVE7_MODELS[id] ?? WAVE8_MODELS[id];
    const withTier = fixedTier === undefined ? build : (builder, parts, h) => {
      builder.fixedTier = fixedTier;
      build(builder, parts, h);
    };
    const grounded = fitWorldGround(legacy.parts, ctx);
    const model = createWave7(grounded === legacy.parts ? legacy : { ...legacy, parts: grounded }, [withTier, palette], ctx);
    return finishFortificationMasonry(model, ctx.THREE, quality);
  }
  const materials = centroMaterials(id, ctx, quality, record.palette);
  const builder = new CentroBuilder(ctx.THREE, materials, record.name, quality);
  builder.fixedTier = fixedTier;
  const parts = fitWorldGroundNazare(id, fitWorldGround(getLandmarkParts(id), ctx), ctx);
  const composition = COMPOSITIONS[id];
  if (composition) composition(builder, parts);
  else if (record.palette) {
    for (const part of parts) if (part.role !== 'reference') WAVE4_MODELS[part.role](builder, part);
  } else if (id === 'forte-de-sao-miguel-arcanjo') withRanges(nazareFort)(builder, parts, record, ctx);
  else for (const part of parts) PARTS[part.role](builder, part);
  let model = builder.finish();
  if (composition && composition === quality18Compositions[id]) isolateMaterialGeometries(model);
  if (id === 'forte-de-sao-miguel-arcanjo') replaceFortLight(model, parts[1]);
  const datum = SURVEY_DATUM.get(id);
  if (datum !== undefined && Number.isFinite(ctx.groundZ)) {
    model.position.y = datum - ctx.groundZ;
    const root = new ctx.THREE.Group();
    root.name = record.name;
    root.add(model);
    model = root;
  }
  model.userData.landmark = id;
  // Palettes are model-owned. Unused roles have no attached mesh to dispose them.
  const used = new Set();
  model.traverse(child => {
    if (!child.isMesh) return;
    used.add(child.material);
    if (id === 'praca-da-republica-tomar' && child.material === materials.detail &&
        !child.geometry.attributes.color) {
      const count = child.geometry.attributes.position.count;
      child.geometry.setAttribute('color', new ctx.THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3));
    }
  });
  for (const material of Object.values(materials)) if (!used.has(material)) {
    material.map?.dispose();
    material.dispose();
  }
  return finishFortificationMasonry(model, ctx.THREE, quality);
}
