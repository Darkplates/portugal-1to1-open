import { ModelBuilder } from '../geometry.js';
import { patchLandmarkFloodlight } from '../materials.js';
import { disposeLandmark } from '../models.js';
import { CLIFF_ROCK, createCliffMaterial } from '../../landscape/cliff-lithology.js';
import { LANDMARKS } from './registry.js';
import { SURVEY } from './survey-data.js';
import { weatherLimestone } from './coastal-finish.js';
import { regionalMaterials } from './materials.js';
import { fortMasonry } from './fort-masonry.js';
import * as civic from './civic.js';
import * as forts from './fortifications.js';
import * as engineering from './infrastructure.js';
import { alqueva } from './alqueva.js';
import * as geology from './geology.js';
import { WAVE4_SURVEY } from './wave4-survey.js';
import * as wave4Forts from './wave4-forts.js';
import * as wave4Civic from './wave4-civic.js';
import * as wave4Sets from './wave4-sets.js';
import { layouts as wave7Survey } from './wave7-survey.js';
import { wave7Models } from './wave7-models.js';
import { layouts as wave8Survey } from './wave8-survey.js';
import { wave8Models } from './wave8-models.js';
import { wave9Layouts } from './wave9-survey.js';
import { layouts as w234Layouts } from './w234-plans.js';
import { elvas, santaCatarina } from './w234-forts.js';
import { coastalRocks, falesiaRibs } from './w234-coast.js';
import { plans as w240Plans } from './w240-plans.js';
import { queimada, santoAlberto, silvesCastle } from './w240-forts.js';
import { silvesCathedral } from './w240-cathedral.js';
import { plans as w263Plans } from './w263-plans.js';
import { bejaLoggia, bejaPillory, faroBandstand, gilEanes, lagosSquare, taviraGarden, taviraSquare } from './w263-civic.js';
import { addCivicPaving } from './w263-paving.js';
import { plans as w287Plans } from './w287-plans.js';
import { plans as w345Plans } from './w345-plans.js';
import { thirdPassSouth } from './w345-r16.js';
import { thirdPass } from './w345-third-pass.js';
import { southern } from './w345-southern.js';
import { regional } from './w345-regional.js';
import { dedicated } from './w345-dedicated.js';
import { rochaId } from './w287-rocha.js';
import { florDaRosa, loios, rocha } from './w287-sites.js';
import { vilaFormosa, vilaFormosaFixed, vilaFormosaId } from './w287-bridge.js';

export { LANDMARKS, disposeLandmark };

const stone = ['sandstone', 'granite'];
const church = ['white', 'lioz', 'dark', 'tile'];
const fortsPalette = ['sandstone', 'white', 'tile', 'dark'];
const w234Models = {
  city: [elvas, ['sandstone', 'lioz', 'coastalScrub']],
  fort: [santaCatarina, ['sandstone', 'lioz', 'white', 'tile']],
  rocks: [coastalRocks, geology.coastalPalette],
  cliff: [falesiaRibs, ['coastalStone']],
};
const w240Models = {
  'forte-de-santo-alberto-do-pessegueiro': [santoAlberto, ['sandstone', 'strata', 'lioz', 'dark']],
  'forte-de-nossa-senhora-da-queimada': [queimada, ['sandstone', 'lioz', 'dark', 'paleTimber']],
  'castelo-de-silves': [silvesCastle, ['redStone', 'sandstone', 'dark']],
  'se-de-silves': [silvesCathedral, ['redStone', 'white', 'dark', 'tile']],
};
const w263Models = {
  'praca-gil-eanes': [lagosSquare, ['townOchre', 'dark', 'tile']],
  'estatua-de-gil-eanes': [gilEanes, ['lioz', 'bronze']],
  'misericordia-de-beja': [bejaLoggia, ['white', 'lioz', 'dark', 'tile']],
  'pelourinho-de-beja': [bejaPillory, ['lioz', 'dark']],
  'coreto-manuel-bivar': [faroBandstand, ['brick', 'white', 'red', 'iron']],
  'praca-da-republica-tavira': [taviraSquare, ['white', 'lioz', 'dark', 'tile']],
  'jardim-do-coreto-tavira': [taviraGarden, ['lioz', 'iron', 'tile', 'gardenLeaf']],
};
const w287Models = {
  [rochaId]: [rocha, ['white', 'sandstone', 'tile', 'coastalScrub']],
  'loios-e-palacio-cadaval': [loios, ['white', 'evoraAshlar', 'tile', 'dark', 'lioz']],
  'mosteiro-de-flor-da-rosa': [florDaRosa, ['evoraAshlar', 'granite', 'tile', 'dark']],
  [vilaFormosaId]: [vilaFormosa, ['evoraAshlar', 'granite', 'bridgePaving']],
};
const definitions = {
  ...wave7Models,
  ...wave8Models,
  'sao-francisco-evora': [civic.saoFrancisco, church, [142,325]],
  'se-de-evora': [civic.evoraCathedral, ['evoraAshlar', 'marble', 'tile', 'dark'], [195, 560]],
  'aqueduto-agua-de-prata': [engineering.aguaDePrata, stone, [215,570]],
  'fonte-do-giraldo': [civic.giraldo, ['marble', 'water', 'bronze'], [92, 245]],
  'colegio-do-espirito-santo': [civic.college, church, [155,340]],
  'cromeleque-dos-almendres': [geology.cromlech, ['granite', 'schist'], [120,310]],
  'monsaraz': [forts.monsaraz, ['schist', 'sandstone', 'white', 'dark'], [187, 380]],
  'castelo-de-marvao': [forts.marvao, ['granite', 'sandstone', 'schist', 'dark'], [180, 395]],
  'castelo-de-vide': [forts.casteloDeVide, ['granite', 'sandstone', 'dark'], [130, 315]],
  'aqueduto-da-amoreira': [engineering.amoreira, stone, [255,720]],
  'forte-da-graca': [forts.forteDaGraca, fortsPalette, [135, 320]],
  'forte-de-santa-luzia': [forts.santaLuzia, fortsPalette, [135, 320]],
  'paco-ducal-vila-vicosa': [civic.ducalPalace, ['marble', 'lioz', 'dark', 'tile'], [180,425]],
  'torre-de-estremoz': [forts.estremozKeep, ['marble', 'lioz', 'dark', 'sandstone'], [118, 300]],
  'torre-de-beja': [forts.bejaKeep, ['marble', 'lioz', 'dark', 'sandstone'], [118, 300]],
  'castelo-de-mertola': [forts.mertolaCastle, ['schist', 'sandstone', 'dark'], [130, 315]],
  'mesquita-igreja-de-mertola': [civic.mertolaChurch, church, [125,285]],
  'barragem-de-alqueva': [alqueva, ['damArch', 'damConcrete', 'crestAsphalt', 'spillwaySteel'], [195, 570]],
  'castelo-de-sines': [forts.sinesCastle, ['granite', 'sandstone', 'dark'], [118, 300]],
  'ponta-da-piedade': [geology.pontaDaPiedade, geology.coastalPalette],
  'arco-natural-da-albandeira': [geology.albandeira, geology.coastalPalette],
  'forte-da-ponta-da-bandeira': [forts.bandeira, ['granite', 'sandstone', 'dark'], [98, 245]],
  'fortaleza-de-sagres': [forts.sagres, ['granite', 'sandstone', 'white', 'tile'], [172, 350]],
  'algar-de-benagil': [geology.benagil, ['coastalStone', 'sand']],
  'ponte-antiga-de-tavira': [engineering.taviraBridge, ['sandstone', 'lioz', 'bridgePaving'], [155, 390]],
  'igrejas-do-castelo-de-tavira': [civic.taviraChurches, church, [125,290]],
  'se-de-faro': [civic.faroCathedral, church, [115,280]],
  'arco-da-vila': [civic.arcoDaVila, ['white', 'lioz', 'bronze', 'dark'], [115, 275]],
  'mercados-de-olhao': [civic.olhaoMarkets, ['brick', 'white', 'tile', 'dark'], [150,335]],
  'mercado-de-loule': [civic.louleMarket, ['white', 'ochre', 'tile', 'dark'], [160,380]],
  'castelo-de-castro-marim': [forts.castroMarim, ['sandstone', 'lioz', 'dark'], [118,285]],
  'castelo-de-alcoutim': [forts.alcoutim, ['schist', 'sandstone', 'dark', 'tile'], [98, 225]],
  'ponte-internacional-do-guadiana': [engineering.guadianaBridge, ['concrete', 'cable'], [320, 850]],
  'igreja-da-misericordia-de-tavira': [civic.misericordia, ['white', 'lioz', 'tile', 'azulejo'], [95,240]],
  'forte-de-sao-sebastiao': [forts.saoSebastiao, ['sandstone', 'white', 'tile', 'dark'], [130, 315]],
  'castelo-de-evoramonte': [wave4Forts.evoramonte, ['granite', 'sandstone', 'dark'], [126, 315]],
  'castelo-de-arraiolos': [wave4Forts.arraiolos, ['granite', 'sandstone', 'white', 'tile'], [135, 320]],
  'castelo-de-moura': [wave4Forts.moura, ['ochre', 'sandstone', 'tile', 'dark'], [195, 380]],
  'muralhas-e-aqueduto-de-serpa': [wave4Forts.serpa, [...stone, 'dark'], [155,355]],
  'castelo-de-santiago-do-cacem': [wave4Forts.santiago, [...stone, 'dark'], [148, 315]],
  'castelo-de-alcacer-do-sal': [wave4Forts.alcacer, ['ochre', 'dark', 'white', 'tile'], [115, 300]],
  'fortaleza-de-juromenha': [wave4Forts.juromenha, ['schist', 'ochre', 'sandstone', 'dark'], [135, 320]],
  'se-de-portalegre': [wave4Civic.portalegre, church, [132,310]],
  'ermida-de-sao-bras-evora': [wave4Civic.saoBras, church, [125,295]],
  'praca-da-republica-elvas': [wave4Sets.elvasSquare, ['granite', 'dark'], [110, 255]],
  'se-de-elvas': [wave4Civic.seElvas, church, [125, 300]],
  'forte-de-sao-clemente': [wave4Forts.milfontes, ['granite', 'white', 'sandstone', 'dark'], [95, 235]],
  'anta-grande-do-zambujeiro': [wave4Sets.anta, ['granite', 'dark'], [100, 275]],
  'muralhas-de-lagos': [wave4Forts.lagosWalls, ['sandstone', 'lioz', 'dark'], [180, 395]],
  'igreja-de-santo-antonio-lagos': [wave4Civic.santoAntonio, church, [90,225]],
  'mercado-de-escravos-lagos': [wave4Civic.slaveMarket, church, [85,205]],
  'zona-ribeirinha-de-portimao': [wave4Sets.portimaoRiver, ['granite', 'dark', 'water'], [160, 380]],
  'igreja-matriz-de-portimao': [wave4Civic.portimaoChurch, church, [110,260]],
  foia: [wave4Sets.foia, ['granite', 'white', 'dark'], [175, 450]],
  'falesia-do-peneco': [wave4Sets.peneco, ['strata', 'concrete', 'glass', 'dark'], [150, 360]],
  'torre-do-relogio-albufeira': [wave4Sets.albufeiraClock, ['white', 'tile', 'dark', 'iron'], [95,225]],
  'enseada-do-carvoeiro': [wave4Sets.carvoeiro, church, [165, 380]],
  'farol-de-alfanzina': [wave4Sets.alfanzina, ['white', 'red', 'glass', 'granite'], [96, 245]],
  'igreja-do-carmo-faro': [wave4Civic.carmo, church, [125,305]],
  'capela-dos-ossos-faro': [wave4Civic.ossos, church, [55,140]],
  'porta-nova-faro': [wave4Sets.portaNova, ['sandstone', 'lioz'], [68, 165]],
  'farol-do-cabo-de-santa-maria': [wave4Sets.santaMaria, ['white', 'red', 'glass', 'granite'], [96, 245]],
  'igreja-matriz-de-cacela-velha': [wave4Civic.cacelaChurch, church, [95,235]],
  'forte-de-cacela-velha': [wave4Forts.cacelaFort, ['sandstone', 'white', 'tile', 'dark'], [85, 180]],
  'praca-marques-de-pombal-vrsa': [wave4Sets.vrsa, church, [130, 300]],
  'fontes-de-alte': [wave4Sets.alte, ['white', 'sandstone', 'water', 'dark'], [110,285]],
  'largo-da-igreja-de-querenca': [wave4Civic.querenca, church, [125,295]],
  'castelo-de-noudar': [wave4Forts.noudar, ['schist', 'sandstone', 'dark'], [130, 315]],
  'castelo-de-viana-do-alentejo': [wave4Forts.viana, ['granite', 'sandstone', 'white', 'tile'], [135, 320]],
  'castelo-de-paderne': [wave4Forts.paderne, ['ochre', 'sandstone', 'dark'], [105, 290]],
  'castelo-de-loule': [wave4Forts.loule, ['sandstone', 'lioz', 'dark'], [112, 262]],
  'igreja-matriz-de-alvor': [wave4Civic.alvor, church, [105,250]],
  'ermida-de-nossa-senhora-de-guadalupe': [wave4Civic.guadalupe, ['white', 'tile', 'dark', 'lioz'], [110,270]],
  'castelo-de-tavira': [wave4Forts.tavira, ['sandstone', 'lioz', 'dark'], [95, 235]],
  'farol-da-ponta-da-piedade': [wave4Sets.piedade, ['ochre', 'white', 'red', 'glass'], [96, 245]],
};
const records = new Map(LANDMARKS.map(row => [row.id, row]));
const quality = new Map([['low', 0], ['medium', 1], ['high', 2], ['ultra', 3]]);
const lodScale = [.60, .80, 1, 1.10];

export function createLandmark(id, ctx, tier) {
  const record = records.get(id);
  if (!record) throw new RangeError('Unknown southern landmark: ' + id);
  const survey = w345Plans[id] ?? w287Plans[id] ?? w263Plans[id] ?? w240Plans[id] ?? w234Layouts[id];
  const [build, palette, distances = survey?.lod] = thirdPassSouth[id] ?? thirdPass[id] ?? southern[id] ?? regional[id] ?? dedicated[id] ?? w287Models[id] ?? w263Models[id] ?? w240Models[id] ??
    (survey ? w234Models[survey.kind] : definitions[id]);
  if (tier !== undefined && (!distances || !Number.isInteger(tier) || tier < 0 || tier > 2)) {
    throw new RangeError('Invalid southern landmark tier: ' + tier);
  }
  const masonry = fortMasonry[id];
  const materials = regionalMaterials(ctx, palette, masonry, id);
  if (id === 'ponta-da-piedade' || id === 'algar-de-benagil') {
    weatherLimestone(materials.coastalStone);
  }
  if (id === rochaId) {
    const rock = createCliffMaterial({ THREE: ctx.THREE }, CLIFF_ROCK.CALCARENITE);
    rock.name = 'landmarks-sul.rocha-cliff';
    rock.emissiveIntensity = 0;
    const strata = rock.onBeforeCompile;
    patchLandmarkFloodlight(rock, ctx.uniforms?.uNight ?? { value: 0 });
    const night = rock.onBeforeCompile;
    rock.onBeforeCompile = function (shader, renderer) {
      strata.call(this, shader, renderer);
      night.call(this, shader, renderer);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aRochaLining;\nvarying float vRochaLining;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRochaLining = aRochaLining;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vRochaLining;')
        .replace('#include <opaque_fragment>', `
          outgoingLight = mix(outgoingLight, vec3(0.0296, 0.0242, 0.0212), vRochaLining);
          #include <opaque_fragment>
        `);
    };
    const cliffKey = rock.customProgramCacheKey;
    rock.customProgramCacheKey = function () { return `${cliffKey?.call(this) ?? rock.name}|rocha-lining`; };
    ctx.services?.sky?.patchMaterial?.(rock);
    materials.rochaCliff = rock;
  }
  const detail = quality.get(ctx.settings?.quality) ?? 2;
  const layout = wave9Layouts[id] ?? wave8Survey[id] ?? SURVEY[id] ?? WAVE4_SURVEY[id] ?? wave7Survey[id];
  function makeLevel(level, name = record.name) {
    const builder = new ModelBuilder(ctx.THREE, materials, name);
    builder.detail = detail;
    builder.fortCurtains = Boolean(masonry);
    builder.landmarkSite = id;
    builder.rawFoundations = Boolean(ctx.rawFoundations);
    if (!builder.rawFoundations) builder.landmarkId = id;
    if (ctx.traceFoundation) builder.traceFoundation = segment => ctx.traceFoundation(level ?? 0, segment);
    if (w345Plans[id]) build(builder, survey.parts, level);
    else if (survey) build(builder, survey, level);
    else build(builder, layout.parts, level);
    if (id === vilaFormosaId && tier !== undefined) vilaFormosaFixed(builder);
    builder.foundationMesh?.finish('Terrain-seated wall');
    return builder.finish();
  }
  let root;
  if (distances && tier === undefined) {
    root = new ctx.THREE.LOD();
    root.name = record.name;
    [0, ...distances].forEach((distance, level) => {
      const model = makeLevel(level, ['Near', 'Middle', 'Far'][level]);
      model.visible = level === 0;
      root.addLevel(model, distance * lodScale[detail], level === 0 ? 0 : .10);
    });
    if (id === vilaFormosaId) {
      const fixed = new ModelBuilder(ctx.THREE, materials, 'Deck and cutwaters');
      vilaFormosaFixed(fixed);
      root.add(fixed.finish());
    }
  } else {
    root = makeLevel(tier);
  }
  if (id === 'praca-gil-eanes') addCivicPaving(ctx, root, id, survey.parts.square, survey.parts.sebastiao.center);
  if (id === 'praca-da-republica-elvas') addCivicPaving(ctx, root, id, layout.parts.square);
  const used = new Set();
  root.traverse(child => { if (child.isMesh) used.add(child.material); });
  for (const material of Object.values(materials)) {
    if (used.has(material)) continue;
    material.map?.dispose();
    material.dispose();
  }
  root.userData.landmark = id;
  root.userData.detail = detail;
  return root;
}

export function countTriangles(object) {
  let triangles = 0;
  object.traverse(mesh => {
    if (!mesh.isMesh) return;
    const count = mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count;
    triangles += count / 3 * (mesh.isInstancedMesh ? mesh.count : 1);
  });
  return triangles;
}
