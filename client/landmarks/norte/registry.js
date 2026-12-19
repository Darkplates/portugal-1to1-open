import { SURVEY } from './survey.mjs';
import { PLACEMENTS } from './placements.js';
import { WAVE4_PLACEMENTS } from './placements-wave4.js';
import { WAVE4_SURVEY } from './survey-wave4.mjs';
import { WAVE8_PLACEMENTS } from './placements-wave8.js';
import { WAVE8_SURVEY } from './wave8-survey.mjs';
import { BRIDGE_PLACEMENTS, bridgeForLandmark } from '../bridge-decks.js';
import { withReviewedBuildings } from '../reviewed-buildings.js';
import { W236_PLANS } from './w236-plans.js';
import { W249_PLANS } from './w249-plans.js';
import { W264_PLANS } from './w264-plans.js';
import { W274_PLANS } from './w274-plans.js';
import { R19_PLANS } from './w343-r19-plans.js';
import { R20_PLANS } from './w343-r20-plans.js';
import { R21_PLANS } from './w343-r21-plans.js';
import { R22_PLANS } from './w343-r22-plans.js';
import { R18_PLANS } from './w343-r18-plans.js';
import { W343_PLANS } from './w343-plans.js';
import { W286_PLANS } from './w286-plans.js';

const aliases = {
  'sao-bento': ['Porto - São Bento'],
  'camara-porto': ['Paços do Concelho do Porto'],
  'carmo-carmelitas': ['Igreja do Carmo', 'Igreja dos Carmelitas', 'Casa Escondida'],
  'livraria-lello': ['Livraria Lello e Irmão'],
  'castelo-de-santa-maria-da-feira': ['Castelo da Feira'],
  'estadio-municipal-de-braga': ['A Pedreira', 'Estádio Municipal de Braga'],
  'castelo-do-queijo': ['Forte de São Francisco Xavier'],
  'se-de-braga': ['Sé Catedral de Santa Maria Maior'],
  'sameiro': ['Santuário de Nossa Senhora da Conceição do Sameiro'],
  'santa-luzia-viana': ['Templo do Sagrado Coração de Jesus'],
  'ponte-de-lima': ['Ponte sobre o Lima'],
  'ponte-de-trajano': ['Ponte Romana de Chaves'],
  'palacio-de-mateus': ['Casa de Mateus'],
  'estacao-do-pinhao': ['Estação do Pinhão'],
  'ponte-metalica-da-regua': ['Ponte Pedonal da Régua'],
  'mercado-ferreira-borges': ['Hard Club'],
  'palacio-de-cristal-porto': ['Super Bock Arena', 'Pavilhão Rosa Mota', 'Jardins do Palácio de Cristal'],
  'mosteiro-santa-clara-vila-do-conde': ['Convento de Santa Clara', 'The Lince - Convento de Santa Clara'],
  'aqueduto-santa-clara-vila-do-conde': ['Aqueduto de Vila do Conde'],
  'gil-eannes': ['Navio Hospital Gil Eanes'],
  'forte-santiago-da-barra': ['Forte de Santiago da Barra'],
  'largo-da-oliveira': ['Igreja de Nossa Senhora da Oliveira', 'Padrão do Salado'],
  'chafariz-praca-da-rainha': ['Chafariz da Praça da República de Viana do Castelo'],
  'camara-de-vila-real': ['Paços do Concelho de Vila Real'],
  'se-de-vila-real': ['Igreja de São Domingos'],
  'antigos-pacos-guimaraes': ['Paços Municipais de Guimarães'],
  'paco-arquiepiscopal-braga': ['Antigo Paço Episcopal Bracarense'],
  'se-de-miranda-do-douro': ['Concatedral de Miranda do Douro'],
  'forte-de-sao-joao-da-foz': ['Castelo da Foz do Douro'],
  'terminal-de-cruzeiros-de-leixoes': ['Terminal de Cruzeiros do Porto de Leixões'],
  'museu-de-serralves': ['Museu de Serralves'],
  'igreja-dos-santos-passos': ['Igreja de São Gualter'],
  'se-de-lamego': ['Catedral de Lamego'],
  'basilica-de-torre-de-moncorvo': ['Igreja Matriz de Torre de Moncorvo'],
};

/** W10-compatible records with OSM source IDs and exact building replacement IDs. */
const wave8Catalogue = WAVE8_SURVEY.map(([id, name, heightM]) =>
  [id, name, WAVE8_PLACEMENTS[id].parts.length > 1 ? 'set' : 'building', heightM]);

const w236Catalogue = Object.entries(W236_PLANS).filter(([id]) => id !== 'livraria-lello')
  .map(([id, { name, heightM }]) => [id, name, 'set', heightM]);
const peneda = W249_PLANS['santuario-da-peneda'];
const w249Catalogue = [['santuario-da-peneda', peneda.name, 'set', peneda.heightM]];
const w264Catalogue = Object.entries(W264_PLANS).filter(([, site]) => site.name)
  .map(([id, { name, kind, heightM }]) => [id, name, kind, heightM]);
const w274Catalogue = Object.entries(W274_PLANS)
  .map(([id, { name, heightM }]) => [id, name, 'set', heightM]);
const surveyedCatalogue = Object.entries({...W286_PLANS,...W343_PLANS,...R18_PLANS,...R19_PLANS,...R20_PLANS,...R21_PLANS,...R22_PLANS})
  .map(([id, { name, kind, heightM }]) => [id, name, kind, heightM]);

export const LANDMARKS = Object.freeze([
  ...SURVEY, ...WAVE4_SURVEY, ...wave8Catalogue, ...w236Catalogue, ...w249Catalogue, ...w264Catalogue, ...w274Catalogue, ...surveyedCatalogue,
].map(([id, name, kind, heightM]) => {
  const dam = W274_PLANS[id];
  if (dam) {
    const { lon, lat, radius, rotationDeg, relation, lineRefs, plant, road } = dam;
    const buildingIds = Object.freeze(plant.id ? [plant.id] : []);
    return Object.freeze({
      id, name, kind, lat, lon, radius, rotationDeg, heightM, heightRef: 'ground',
      mode: buildingIds.length ? 'replace' : 'structure',
      match: Object.freeze({ names: Object.freeze([name, ...(dam.aliases ?? [])]) }),
      osmIds: Object.freeze([relation, ...lineRefs, ...buildingIds]), buildingIds,
      lineIds: Object.freeze([...road]),
      notes: 'See the W274 survey and dimension evidence in the Norte NOTES.',
    });
  }
  const plan = W286_PLANS[id] ?? W343_PLANS[id] ?? R18_PLANS[id] ?? R19_PLANS[id] ?? R20_PLANS[id] ?? R21_PLANS[id] ?? R22_PLANS[id];
  if (plan) {
    const { lon, lat, radius, rotationDeg, osmIds, buildingIds, lineIds } = plan;
    return Object.freeze({
      id, name, kind, lat, lon, radius, rotationDeg, heightM, heightRef: 'ground',
      mode: buildingIds.length ? 'replace' : 'structure',
      match: Object.freeze({ names: Object.freeze(id === 'mosteiro-de-arouca' ? [name, 'Mosteiro de Arouca'] : [name]) }),
      osmIds: Object.freeze(osmIds), buildingIds: Object.freeze(buildingIds),
      ...(lineIds && { lineIds: Object.freeze(lineIds) }),
      notes: R22_PLANS[id] ? 'See W343 Round 22 in the Norte NOTES.' : R21_PLANS[id] ? 'See W343 Round 21 in the Norte NOTES.' : R20_PLANS[id] ? 'See W343 Round 20 in the Norte NOTES.' : R19_PLANS[id] ? 'See W343 Round 19 in the Norte NOTES.' : R18_PLANS[id] ? 'See W343 Round 18 in the Norte NOTES.' : W343_PLANS[id] ? 'See W343 Round 17 in the Norte NOTES.' : 'See the W286 survey and dimension evidence in the Norte NOTES.',
    });
  }
  const surveyed = W264_PLANS[id] ?? W249_PLANS[id] ?? W236_PLANS[id];
  if (surveyed) {
    const { lat, lon, radius, rotationDeg, parts } = surveyed;
    const controls = Object.values(parts);
    const buildingIds = Object.freeze(controls.filter(part => part.type === 'b').map(part => part.id));
    return Object.freeze({
      id, name, kind, lat, lon, radius, rotationDeg, heightM: surveyed.heightM, heightRef: 'ground',
      match: Object.freeze({ names: Object.freeze([name, ...(aliases[id] ?? [])]) }),
      mode: buildingIds.length ? 'replace' : 'structure',
      osmIds: Object.freeze(controls.map(part => part.id)), buildingIds,
      notes: `See the ${W264_PLANS[id] ? 'W264' : W249_PLANS[id] ? 'W249' : 'W236'} survey and dimension evidence in the Norte NOTES.`,
    });
  }
  const wave8 = WAVE8_PLACEMENTS[id];
  const wave4 = WAVE4_PLACEMENTS[id];
  const placement = wave8 ?? wave4 ?? PLACEMENTS[id];
  const { datumM, parts } = placement;
  const [lat, lon, rotationDeg, length] = BRIDGE_PLACEMENTS[id] ??
    [placement.lat, placement.lon, placement.rotationDeg, 0];
  const radius = Math.max(placement.radius, length / 2 + 5);
  const osmIds = Object.freeze(parts.map(part => part.id));
  const buildingIds = Object.freeze(parts.filter(part => part.type === 'b').map(part => part.id));
  const lineIds = wave8 ? parts.filter(part => part.type === 'l').map(part => part.id) : [];
  return Object.freeze({
    id, name, lat, lon, radius,
    match: Object.freeze({ names: Object.freeze([name, ...(aliases[id] ?? [])]) }),
    mode: buildingIds.length ? 'replace' : 'structure',
    heightRef: datumM === null ? 'ground' : 'sea',
    rotationDeg, heightM, kind, osmIds, buildingIds,
    ...(bridgeForLandmark(id) && { deckLineIds: bridgeForLandmark(id).ids }),
    ...(lineIds.length > 0 && { lineIds: Object.freeze(lineIds) }),
    notes: wave8 ? 'See RESEARCH-WAVE8.md for the signed OSM controls and dimension evidence.' : wave4
      ? 'See RESEARCH-WAVE4.md for period, materials and dimension evidence.'
      : 'See RESEARCH.md for references, period, materials and evidence for the reference dimensions.',
  });
}).map(withReviewedBuildings));
