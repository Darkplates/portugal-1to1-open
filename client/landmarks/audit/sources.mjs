import * as registry from '../registry.js';
import * as nationalModels from '../models.js';
import * as lisboa from '../lisboa/index.js';
import * as norte from '../norte/index.js';
import * as centro from '../centro/index.js';
import * as sul from '../sul/index.js';
import * as ilhas from '../ilhas/index.js';
import { SURVEY as lisbonSurvey } from '../lisboa/survey-data.js';
import { WAVE4_SURVEY as lisbonWave4 } from '../lisboa/wave4-survey-data.js';
import { PLACEMENTS as northSurvey } from '../norte/placements.js';
import { WAVE4_PLACEMENTS as northWave4 } from '../norte/placements-wave4.js';
import { SURVEY as southSurvey } from '../sul/survey-data.js';
import { WAVE4_SURVEY as southWave4 } from '../sul/wave4-survey.js';
import { surveySites } from './survey-controls.mjs';

export const sources = { national: { ...registry, ...nationalModels }, lisboa, norte, centro, sul, ilhas };
const surveyRefs = new Map(surveySites.map(({ id, refs }) =>
  [id, refs.map(key => [key[0], Number(key.slice(2))])]));

// Some national models represent a substructure of a larger OSM site. Use its
// surveyed control instead of the containing polygon or a similarly named POI.
const nationalControls = {
  'torre-de-belem': [['b', -19133566], ['b', -20078925]],
  'mosteiro-dos-jeronimos': [['b', -11318401], ['b', -11318402]],
  'padrao-dos-descobrimentos': [['b', 152327819], ['b', 259346570]],
  'cristo-rei': [['b', 87891338]],
  'elevador-de-santa-justa': [['b', -19134074], ['b', 1387007997]],
  'arco-da-rua-augusta': [['b', 41683195], ...[1046307664, 1046307665, 1046307666, 1046307667].map(id => ['b', id])],
  'se-de-lisboa': [['b', -19372558]],
  'aqueduto-das-aguas-livres': [['w', 95408926]],
  'torre-vasco-da-gama': [['b', 1387099961], ['b', -19135703], ['b', 709779008]],
  'monumento-a-luis-de-camoes': [['p', 5457851239]],
  'torre-dos-clerigos': [['b', -19151212], ['b', 1387076528], ['b', 1387077934], ['b', 1387077935], ['b', 1387077936]],
  'se-do-porto': [['b', 210461448], ['b', 211055200]],
  'casa-da-musica': [['b', 603359226]],
  'palacio-da-pena': [['b', -5877463], ['b', 389974173], ['b', 389974174], ['b', 390376662]],
  'castelo-dos-mouros': [['a', 750508253], ['l', 169389713]],
  'convento-de-cristo-charola': [['b', 462184109]],
  'mosteiro-da-batalha': [['b', 444670164], ['b', -1632942]],
  'templo-romano-de-evora': [['b', 92158127]],
  'torre-da-universidade-de-coimbra': [['b', 115574903]],
  'bom-jesus-do-monte': [['b', 1539539849], ['a', 1539539003], ['l', 146376043], ['l', 146376049], ['l', 823903853]],
  'basilica-de-fatima': [['b', 1029122076]],
  'castelo-de-guimaraes': [['l', 346365692], ...[346365691, 807304448, 807304449, 807304450, 807304451, 807304452, 807304453, 1566632049].map(id => ['b', id])],
  'farol-do-cabo-de-sao-vicente': [['p', 199182482], ['b', 156529305]],
};

export function controlRefs(region, entry) {
  const { id } = entry;
  if (surveyRefs.has(id)) return surveyRefs.get(id);
  if (id === 'ponte-da-arrabida') return [460839288, 460839289, 12300807, 447313532].map(way => ['l', way]);
  if (region === 'national') return nationalControls[id] ?? entry.deckLineIds?.map(line => ['l', line]) ?? [];
  if (entry.sourceIds || entry.sourceRefs) return entry.sourceIds ?? entry.sourceRefs;
  if (region === 'lisboa') return (lisbonSurvey[id] ?? lisbonWave4[id])[3].map(part => [part.type, part.id]);
  if (region === 'norte') return (northSurvey[id] ?? northWave4[id]).parts.map(part => [part.type, part.id]);
  return Object.values((southSurvey[id] ?? southWave4[id]).parts).map(part => part.osm);
}
