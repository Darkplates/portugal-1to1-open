import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PLACE, ZONE } from '../shared/enums.js';

const zones = new Set(Object.values(ZONE));
const ranks = new Map([
  'city', 'town', 'village', 'landmark', 'suburb', 'neighbourhood', 'square', 'peak',
  'hamlet', 'quarter', 'locality', 'island', 'isolated_dwelling',
].map((kind, rank) => [kind, rank]));
ranks.set('neighborhood', ranks.get('neighbourhood'));
const kindNames = new Map(Object.entries(PLACE).map(([name, id]) => [id, name.toLowerCase()]));
export const MAP_PLACE_LIMIT = 500;

export function placeFilters(params) {
  const rawZone = params.get('zone'), rawBounds = params.get('bbox');
  const zone = rawZone === null ? undefined : Number(rawZone);
  const bounds = rawBounds?.split(',').map(value => value.trim() ? Number(value) : NaN);
  if (rawZone !== null && (!/^\d+$/.test(rawZone) || !zones.has(zone))) return null;
  if (bounds && (zone === undefined || bounds.length !== 4 || !bounds.every(Number.isFinite) ||
      bounds[0] > bounds[2] || bounds[1] > bounds[3])) return null;
  return { zone, bounds };
}

export async function readTileMetadata(directory, name, onError = console.warn) {
  try {
    return JSON.parse(await readFile(join(directory, name), 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') onError(`Could not read ${join(directory, name)}: ${error.message}`);
    return null;
  }
}

function normalize(value) {
  return value.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function matchQuality(name, words, query, terms) {
  if (!query) return 0;
  if (name === query) return 5;
  if (name.startsWith(query + ' ')) return 4;
  if (name.startsWith(query)) return 3;
  let wordIndex = 0;
  let exact = true;
  for (const term of terms) {
    while (wordIndex < words.length && !words[wordIndex].startsWith(term)) wordIndex++;
    if (wordIndex === words.length) return -1;
    exact &&= words[wordIndex] === term;
    wordIndex++;
  }
  return exact ? 2 : 1;
}

export function createPlaceSearch(lists) {
  const entries = [];
  const seen = new Set();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const place of list) {
      if (!place || typeof place.n !== 'string' || !zones.has(place.z) ||
          ![place.x, place.y, place.lat, place.lon].every(Number.isFinite)) continue;
      const name = normalize(place.n);
      if (!name) continue;
      const kind = typeof place.k === 'string' ? place.k.toLowerCase() : kindNames.get(place.k);
      const key = JSON.stringify([name, place.z, place.x, place.y]);
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push({
        place, name, words: name.split(' '), rank: ranks.get(kind) ?? Infinity,
        population: Number.isFinite(place.p) ? place.p : 0, order: entries.length,
      });
    }
  }

  const byImportance = (a, b) => a.rank - b.rank || b.population - a.population || a.order - b.order;
  entries.sort(byImportance);
  const byZone = new Map([...zones].map(zone => [zone, entries.filter(({ place }) => place.z === zone)]));

  function search(query = '', limit = 10, { zone, bounds } = {}) {
    const requested = Number(limit);
    const cap = zone === undefined ? 20 : MAP_PLACE_LIMIT;
    const count = Number.isFinite(requested) ? Math.min(cap, Math.max(0, Math.trunc(requested))) : 10;
    if (!count) return [];
    const normalized = normalize(query);
    if (query.trim() && !normalized) return [];
    const terms = normalized.split(' ');
    const matches = [];
    for (const entry of zone === undefined ? entries : byZone.get(zone) ?? []) {
      const { x, y } = entry.place;
      if (bounds && (x < bounds[0] || x > bounds[2] || y < bounds[1] || y > bounds[3])) continue;
      const quality = matchQuality(entry.name, entry.words, normalized, terms);
      if (quality >= 0) matches.push({ entry, quality });
      if (!normalized && matches.length === count) break;
    }
    if (normalized) matches.sort((a, b) => b.quality - a.quality || byImportance(a.entry, b.entry));
    return matches.slice(0, count).map(({ entry }) => entry.place);
  }

  return { search, count: entries.length };
}
