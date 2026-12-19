import { CATALOG } from './catalog.js';
import { SURVEY } from './survey-data.js';
import { WAVE4_CATALOG } from './wave4-catalog.js';
import { WAVE4_SURVEY } from './wave4-survey-data.js';
import { wave7Entry } from './wave7-registry.js';
import { WAVE7_SURVEY } from './wave7-survey-data.js';
import { WAVE8_SURVEY } from './wave8-survey-data.js';
import { withReviewedBuildings } from '../reviewed-buildings.js';
import { W233_SURVEY } from './w233-data.js';
import { W241_PLAN } from './w241-data.js';
import { W342_SURVEY } from './w342-survey.js';

const seaLevel = new Set(['bugio', 'w4Telecabine', 'w4Inferno', 'w4Elevador']);

function entry(id, [name, heightM, , kind], [lat, lon, rotationDeg, parts]) {
  const osmIds = parts.filter(part => part.type === 'b').map(part => part.id);
  const names = new Set([name, ...parts.map(part => part.name).filter(Boolean)]);
  const points = parts.flatMap(part => part.points.flat());
  const xs = points.map(([x]) => x), zs = points.map(([, z]) => z);
  const width = Math.max(...xs) - Math.min(...xs);
  const depth = Math.max(...zs) - Math.min(...zs);
  const radius = Math.max(12, Math.ceil(Math.max(...points.map(([x, z]) => Math.hypot(x, z))) + 4));
  return Object.freeze({
    id, name, lat, lon, radius, rotationDeg, heightM,
    match: Object.freeze({ names: Object.freeze([...names]) }),
    mode: osmIds.length ? 'replace' : 'structure',
    heightRef: seaLevel.has(kind) ? 'sea' : 'ground',
    osmIds: Object.freeze(osmIds),
    footprint: Object.freeze({ width, depth }),
    notes: 'OSM survey ' + width.toFixed(1) + ' × ' + depth.toFixed(1) +
      ' m; model height reference ' + heightM + ' m. See RESEARCH.md for provenance.',
  });
}

const arrabida = {
  'convento-da-arrabida': ['Convento Novo da Arrábida', 8, 0, 'convent'],
  'convento-velho-da-arrabida': ['Convento Velho da Arrábida', 5, 0, 'convent'],
  'portinho-da-arrabida': ['Portinho da Arrábida', 8, 0, 'village'],
};

function surveyedEntry(id, label) {
  const { lat, lon, rotationDeg, parts, groundM } = W233_SURVEY[id];
  const plan = parts.map(part => ({ ...part, points: part.points ?? [part.line ?? [part.at]] }));
  const record = entry(id, label, [lat, lon, rotationDeg, plan]);
  const names = new Set([record.name, ...(SURVEY[id]?.[3] ?? []).map(part => part.name).filter(Boolean)]);
  if (id === 'convento-da-arrabida') names.add('Convento de Nossa Senhora da Arrábida');
  if (id === 'portinho-da-arrabida') names.add('Forte de Santa Maria da Arrábida');
  if (id === 'farol-do-cabo-da-roca') names.add('Cabo da Roca');
  return Object.freeze({ ...record, groundM, match: Object.freeze({ names: Object.freeze([...names]) }),
    sourceIds: Object.freeze(parts.map(({ type, id }) => Object.freeze([type, id]))),
    lineIds: Object.freeze(parts.filter(part => part.type === 'l').map(part => part.id)),
    notes: 'Surveyed procedural exterior. See NOTES.md (W233).',
  });
}

function palaceEntry(id, label) {
  const [lat, lon, rotationDeg, parts] = SURVEY[id];
  const plan = W241_PLAN[id];
  const buildings = plan.parts.filter(({ type }) => type === 'b');
  const record = entry(id, label, [lat, lon, rotationDeg, [...parts, ...buildings]]);
  return Object.freeze({ ...record, groundM: plan.groundM, notes: 'Surveyed procedural exterior. See NOTES.md (W241).' });
}

export const LANDMARKS = Object.freeze([
  ...Object.entries(CATALOG).map(([id, label]) =>
    W233_SURVEY[id] ? surveyedEntry(id, label) :
      W241_PLAN[id] ? palaceEntry(id, label) : entry(id, label, SURVEY[id])),
  ...Object.entries(WAVE4_CATALOG).map(([id, label]) => entry(id, label, WAVE4_SURVEY[id])),
  ...WAVE7_SURVEY.map(wave7Entry),
  ...WAVE8_SURVEY.map(wave7Entry),
  ...Object.entries(arrabida).map(([id, label]) => surveyedEntry(id, label)),
  ...W342_SURVEY.map(wave7Entry),
].map(withReviewedBuildings));
