import { gapEntries } from './w344-r12-data.js';
import { SURVEY } from './survey-index.js';
import { WAVE4_SURVEY } from './wave4-index.js';
import { wave7Entry } from '../lisboa/wave7-registry.js';
import { WAVE7_SURVEY } from './wave7-survey-data.js';
import { WAVE8_SURVEY } from './wave8-survey-data.js';
import { withReviewedBuildings } from '../reviewed-buildings.js';
import { W237_SURVEY } from './w237-data.js';
import { W265_SURVEY } from './w265-data.js';
import { W273_SURVEY } from './w273-data.js';
import { W288_SURVEY } from './w288-data.js';

const W237_ENVELOPES = {
  'castelo-de-almourol': { radius: 304, heightM: 44 },
  'palace-hotel-do-bucaco': { radius: 60, heightM: 56 },
  'aldeia-do-piodao': { radius: 137, heightM: 54 },
};

const earlierLandmarks = [...SURVEY, ...WAVE4_SURVEY].map(row => {
  const { aliases, sourceIds, groundM, heightRef, ...entry } = row;
  const surveyed = W237_SURVEY[entry.id];
  const refs = surveyed ? [...new Set(surveyed.parts.map(part => part.ref))]
    .map(ref => [ref[0], Number(ref.slice(2))]) : sourceIds;
  const osmIds = surveyed ? refs.filter(([type]) => type === 'b').map(([, id]) => id) : entry.osmIds;
  return Object.freeze({
    ...entry,
    ...(surveyed && { lat: surveyed.lat, lon: surveyed.lon, rotationDeg: surveyed.rotationDeg,
      groundM: surveyed.groundM, ...W237_ENVELOPES[entry.id] }),
    zone: 0,
    heightRef: heightRef ?? 'ground',
    mode: osmIds.length ? 'replace' : 'structure',
    notes: entry.palette
      ? 'Procedural exterior based on OSM v2 and the references in RESEARCH.md, Wave 4.'
      : 'Procedural exterior based on the local OSM extract and the references in RESEARCH.md.',
    match: Object.freeze({ names: Object.freeze([entry.name, ...aliases]) }),
    osmIds: Object.freeze(osmIds),
    sourceIds: Object.freeze(refs.map(pair => Object.freeze(pair))),
  });
});

const rossio = [
  ['pacos-do-concelho-viseu', 'Câmara Municipal de Viseu', 42, 17.6, 'building', ['Paços do Concelho de Viseu']],
  ['painel-de-azulejos-do-rossio-viseu', 'Painel de Azulejos do Rossio de Viseu', 38, 6.7, 'set', ['Painel de Azulejos de Joaquim Lopes']],
  ['balcoes-da-praca-rodrigues-lobo', 'Arcadas da Praça Rodrigues Lobo', 62, 16, 'set', ['Balcões de Leiria', 'Praça Rodrigues Lobo']],
].map(([id, name, radius, heightM, kind, aliases]) => {
  const { lat, lon, groundM, rotationDeg, parts } = W265_SURVEY[id];
  const ids = parts?.map(part => Number(part.ref.slice(2))) ?? [];
  const refs = ids.length ? ids.map(id => ['b', id]) : [['p', 377062004], ['a', 33185996]];
  if (id === 'balcoes-da-praca-rodrigues-lobo') refs.push(['a', 782556006]);
  return Object.freeze({ id, name, lat, lon, zone: 0, rotationDeg, groundM, radius, heightM, kind,
    heightRef: 'ground', mode: ids.length ? 'replace' : 'structure',
    osmIds: Object.freeze(ids), sourceIds: Object.freeze(refs.map(Object.freeze)),
    match: Object.freeze({ names: Object.freeze([name, ...aliases]) }),
    notes: 'Procedural exterior based on local survey controls and the references in NOTES.md.',
  });
});

const dams = Object.entries(W273_SURVEY).map(([id, survey]) => {
  const { name, lat, lon, height, length, crest, plant, road, refs } = survey;
  return Object.freeze({ id, name, lat, lon, zone: 0, rotationDeg: 0, groundM: crest,
    radius: Math.ceil(length * .72), heightM: height, kind: 'set', heightRef: 'ground', mode: 'replace',
    osmIds: Object.freeze([plant]), lineIds: Object.freeze([road]),
    sourceIds: Object.freeze(refs.map(ref => Object.freeze([ref[0], Number(ref.slice(2))]))),
    match: Object.freeze({ names: Object.freeze([name]) }),
    notes: 'Surveyed crest and procedural exterior using OSM and APA/CNPGB references in NOTES.md.',
  });
});

const beiraAndZezere = [
  ['torre-de-centum-cellas', 73, ['Torre de Centum-Cellas', 'Torre de São Cornélio']],
  ['castelo-de-pinhel', 245, ['Torre de Menagem de Pinhel', 'Torre do Relógio de Pinhel']],
  ['torre-de-dornes', 37, ['Torre Pentagonal de Dornes', 'Santuário de Nossa Senhora do Pranto']],
  ['castelo-mendo', 240, ['Castelo de Castelo Mendo', 'Porta da Vila de Castelo Mendo']],
].map(([id, radius, aliases]) => {
  const { name, lat, lon, groundM, heightM, parts, refs } = W288_SURVEY[id];
  return Object.freeze({ id, name, lat, lon, zone: 0, groundM, heightM, radius, rotationDeg: 0,
    kind: 'set', heightRef: 'ground', mode: 'replace',
    osmIds: Object.freeze(parts.map(part => part.ref)),
    sourceIds: Object.freeze(refs.map(ref => Object.freeze([ref[0], Number(ref.slice(2))]))),
    match: Object.freeze({ names: Object.freeze([name, ...aliases]) }),
    notes: 'Procedural exterior based on local OSM and the heritage references in NOTES.md.',
  });
});

export const LANDMARKS = Object.freeze([
  ...earlierLandmarks, ...WAVE7_SURVEY.map(wave7Entry), ...WAVE8_SURVEY.map(wave7Entry), ...rossio, ...dams, ...beiraAndZezere, ...gapEntries,
].map(withReviewedBuildings));
