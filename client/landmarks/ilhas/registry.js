import { entries as w346 } from './w346-sites.js';
import { entries } from './survey-registry.js';
import { entries as wave4 } from './wave4-registry.js';
import { entries as wave7 } from './wave7-survey.js';
import { entries as wave8 } from './wave8-survey.js';
import { madeiraEntries } from './madeira-survey.js';
import { entries as wave30 } from './w248-registry.js';
import { entries as w289 } from './w289-registry.js';
import { withReviewedBuildings } from '../reviewed-buildings.js';

export const LANDMARKS = Object.freeze([...entries, ...wave4, ...wave7, ...wave8, ...madeiraEntries, ...wave30, ...w289, ...w346].map(entry => Object.freeze({
  ...entry,
  // Tiles-v5 puts the landward attachment between 584.13 and 584.66 m.
  ...(entry.id === 'cabo-girao' && { deckM: 584.75 }),
  osmIds: Object.freeze(entry.osmIds),
  ...(entry.lineIds && { lineIds: Object.freeze(entry.lineIds) }),
  sourceRefs: Object.freeze(entry.sourceRefs.map(row => Object.freeze(row))),
  match: Object.freeze({ names: Object.freeze(entry.match.names) }),
  ...(entry.rebakeCells && { rebakeCells: Object.freeze(entry.rebakeCells) }),
})).map(withReviewedBuildings));

const replacements = new Map(LANDMARKS.flatMap(entry => entry.osmIds.map(osmId => [osmId, entry.id])));

/** Return the regional id of a replaced building, or the tile codec's empty landmark id. */
export function replacementId(osmId) {
  return replacements.get(osmId) ?? '';
}
