import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { createGunzip } from 'node:zlib';
import { importPlugin, PLUGIN_IDS } from '../../client/plugins.js';
import { AREA, STYLE, TREE } from '../../shared/enums.js';
import { l2CellOf, project, unproject, zoneForLonLat } from '../../shared/geo.js';
import { bounds, cleanPoints, overlaps, polygonMetrics, splitPolygonRings } from './geometry.js';
import { mapArea, nameOf, normalizeName, parcelBearing, PLACE_RANKS } from './mappings.js';

export async function* readRecords(path, compressed = false, missing = false) {
  if (missing) {
    try { await stat(path); } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
  }
  const file = createReadStream(path);
  const stream = compressed ? file.pipe(createGunzip()) : file;
  if (compressed) file.on('error', error => stream.destroy(error));
  // Split on '\n' only. node:readline also breaks lines at U+2028/U+2029, which are legal
  // inside JSON strings and do occur in OSM names (e.g. bucket 0/-14_-14).
  const decoder = new StringDecoder('utf8');
  let number = 0;
  let pending = '';
  function* parseLines(text) {
    let start = 0;
    for (let end = text.indexOf('\n'); end !== -1; end = text.indexOf('\n', start)) {
      const line = text.slice(start, end);
      start = end + 1;
      number++;
      if (!line.trim()) continue;
      try { yield JSON.parse(line); } catch (error) {
        throw new Error(`${path}:${number}: invalid JSON`, { cause: error });
      }
    }
    pending = text.slice(start);
  }
  try {
    for await (const chunk of stream) yield* parseLines(pending + decoder.write(chunk));
    yield* parseLines(pending + decoder.end() + '\n');
  } finally {
    stream.destroy();
    file.destroy();
  }
}

function prepareFeature(raw) {
  if (!raw || !Number.isSafeInteger(raw.id)) return [];
  const { t, id } = raw;
  const tags = raw.tags && typeof raw.tags === 'object' ? raw.tags : {};
  if (t === 'b' || t === 'a') {
    const area = t === 'a' ? mapArea(tags) : null;
    if (t === 'a' && !area) return [];
    return splitPolygonRings(raw.rings).map((rings, part) => {
      const angleByte = area ? parcelBearing(area.cls, rings[0]) : undefined;
      return { t, id, part, tags, rings, ...polygonMetrics(rings), box: bounds(rings[0]), ...area,
        ...(angleByte !== undefined ? { angleByte } : {}) };
    }).filter(feature => feature.area > 0);
  }
  if (t === 'l') {
    // Closed ways can be valid lines, e.g. a roundabout. Retain the closing segment.
    const pts = cleanPoints(raw.pts);
    return pts.length > 1 ? [{ t, id, tags, pts, box: bounds(pts) }] : [];
  }
  if (t === 'p' && Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
    const { x, y } = raw;
    return [{ t, id, tags, x, y, box: { minX: x, maxX: x, minY: y, maxY: y } }];
  }
  return [];
}

export const compareFeatures = (a, b) => a.id - b.id || a.t.localeCompare(b.t) || (a.part ?? 0) - (b.part ?? 0);
const featureKey = ({ t, id, part = 0 }) => `${t}/${id}/${part}`;
export const cellKey = (zone, bx, by) => `${zone}/${bx}_${by}`;

export function createFeatureStore(dir) {
  const cache = new Map();
  const MAX_RECORDS = 100_000, MAX_BUCKETS = 12;
  let recordCount = 0;

  async function get(zone, bx, by) {
    const key = cellKey(zone, bx, by);
    let features = cache.get(key);
    if (features) {
      cache.delete(key);
      cache.set(key, features);
      return features;
    }
    features = [];
    for await (const raw of readRecords(resolve(dir, `${key}.ndjson.gz`), true, true)) {
      for (const feature of prepareFeature(raw)) features.push(feature);
    }
    cache.set(key, features);
    recordCount += features.length;
    while ((cache.size > MAX_BUCKETS || recordCount > MAX_RECORDS) && cache.size > 1) {
      const oldest = cache.keys().next().value;
      recordCount -= cache.get(oldest).length;
      cache.delete(oldest);
    }
    return features;
  }

  return {
    async around(zone, bx, by, box, margin) {
      const expanded = {
        minX: box.minX - margin, minY: box.minY - margin,
        maxX: box.maxX + margin, maxY: box.maxY + margin,
      };
      const unique = new Map();
      const [x0, y0] = l2CellOf(expanded.minX, expanded.minY);
      const [x1, y1] = l2CellOf(expanded.maxX, expanded.maxY);
      // Prefer the owning bucket, then obtain features that enter the context halo.
      for (const feature of await get(zone, bx, by)) {
        if (overlaps(feature.box, expanded)) unique.set(featureKey(feature), feature);
      }
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          if (x === bx && y === by) continue;
          for (const feature of await get(zone, x, y)) {
            const key = featureKey(feature);
            if (!unique.has(key) && overlaps(feature.box, expanded)) unique.set(key, feature);
          }
        }
      }
      return [...unique.values()].sort(compareFeatures);
    },
  };
}

async function optional(url, exports, label, log) {
  try {
    const module = await import(url);
    if (!exports.every(key => typeof module[key] === 'function')) throw new TypeError('missing exports');
    log?.(`[bake] ${label}: shared module`);
    return module;
  } catch (error) {
    log?.(`[bake] ${label}: local fallback (${error.code ?? error.message})`);
    return null;
  }
}

export async function loadDependencies(options, log) {
  const [archetypes, regions, terrain, registry, bridgeDecks, ...regional] = await Promise.all([
    optional(new URL('../../shared/archetypes.js', import.meta.url), ['classifyBuilding'], 'classifier', log),
    optional(new URL('../../shared/regions.js', import.meta.url), ['styleAt', 'defaultTreeSpecies'], 'regions', log),
    options.terrain === 'none' ? null : import('../dem/terrain-store.js'),
    loadRegistry(import('../../client/landmarks/registry.js'), 'national', log),
    optional(new URL('../../client/landmarks/bridge-decks.js', import.meta.url), ['bridgeForLandmark'], 'bridge decks', log),
    ...PLUGIN_IDS.filter(id => id.startsWith('landmarks-'))
      .map(id => loadRegistry(importPlugin(id, 'registry.js'), id, log)),
  ]);
  const landmarkIndex = indexLandmarkRegistries([registry, ...regional], bridgeDecks?.bridgeForLandmark);
  return {
    archetypes,
    landmarks: landmarkIndex.entries,
    landmarkIndex,
    styleAt(zone, x, y) {
      try { return regions?.styleAt(zone, x, y) ?? STYLE.DEFAULT; } catch { return STYLE.DEFAULT; }
    },
    treeFor(style, lc) {
      try { return regions?.defaultTreeSpecies(style, lc) ?? TREE.BROADLEAF; } catch { return TREE.BROADLEAF; }
    },
    terrain: terrain ? await terrain.openTerrainStore(options.terrain) : null,
  };
}

async function loadRegistry(importing, label, log) {
  try {
    const { LANDMARKS } = await importing;
    if (!Array.isArray(LANDMARKS)) throw new TypeError('missing LANDMARKS array');
    return LANDMARKS;
  } catch (error) {
    log?.(`[bake] landmark registry ${label}: skipped (${error.message})`);
    return [];
  }
}

export function indexLandmarkRegistries(registries, bridgeForLandmark) {
  const byId = new Map();
  for (const registry of registries) {
    for (const entry of registry) {
      if (!entry) continue;
      const { id, name, mode, lat, lon, radius } = entry;
      if (!nameOf(id) || !Number.isFinite(lat) || !Number.isFinite(lon) ||
          Math.abs(lat) > 85 || Math.abs(lon) > 180) continue;
      const zone = zoneForLonLat(lon, lat);
      const [x, y] = project(zone, lon, lat);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const names = (Array.isArray(entry.match?.names) ? entry.match.names : []).map(normalizeName).filter(Boolean);
      const osmIds = (Array.isArray(entry.osmIds) ? entry.osmIds : []).filter(id => Number.isSafeInteger(id) && id !== 0);
      // Norte includes non-building controls in osmIds and supplies buildingIds separately.
      const buildingIds = Array.isArray(entry.buildingIds) ?
        entry.buildingIds.filter(id => Number.isSafeInteger(id) && id !== 0) : osmIds;
      const deck = bridgeForLandmark?.(id);
      const lineIds = new Set([...(Array.isArray(entry.lineIds) ? entry.lineIds : []),
        ...(deck?.zone === zone ? deck.ids : [])].filter(id => Number.isSafeInteger(id) && id !== 0));
      byId.delete(id);
      byId.set(id, { id, name, mode, lat, lon, radius, zone, x, y, names, osmIds, buildingIds, lineIds: [...lineIds] });
    }
  }
  const entries = [...byId.values()];
  const explicit = new Map();
  const lines = new Map();
  const nearby = new Map();
  for (const entry of entries) {
    for (const osmId of entry.lineIds) lines.set(`${entry.zone}/${osmId}`, entry.id);
    if (entry.mode !== 'replace') continue;
    if (entry.buildingIds.length) {
      for (const osmId of entry.buildingIds) explicit.set(`${entry.zone}/${osmId}`, entry.id);
    } else if (!entry.osmIds.length && entry.radius > 0) {
      if (!nearby.has(entry.zone)) nearby.set(entry.zone, []);
      nearby.get(entry.zone).push(entry);
    }
  }
  return { entries, explicit, nearby, lines };
}

export function matchLandmark(landmarks, zone, building) {
  // The array form also accepts legacy pre-projected caller fixtures.
  if (Array.isArray(landmarks)) {
    const exact = landmarks.findLast(entry => entry.zone === zone && entry.mode === 'replace' &&
      (entry.buildingIds ?? entry.osmIds)?.includes(building.id));
    if (exact) return exact.id;
  } else {
    const exact = landmarks.explicit.get(`${zone}/${building.id}`);
    if (exact) return exact;
    landmarks = landmarks.nearby.get(zone) ?? [];
  }
  const [x, y] = building.centroid;
  const name = normalizeName(building.tags.name);
  let best, nearest = Infinity;
  for (const landmark of landmarks) {
    if (landmark.zone !== zone || landmark.mode !== 'replace' || landmark.osmIds?.length ||
        landmark.buildingIds?.length || !(landmark.radius > 0)) continue;
    const distance = Math.hypot(x - landmark.x, y - landmark.y);
    if (distance > landmark.radius || distance >= nearest) continue;
    if (name ? landmark.names.some(part => name.includes(part)) : distance <= landmark.radius / 3) {
      best = landmark;
      nearest = distance;
    }
  }
  return best?.id ?? '';
}

export function localPlace(feature, zone) {
  let k;
  if (feature.t === 'p') {
    k = feature.tags.natural === 'peak' ? 'peak' : PLACE_RANKS[feature.tags.place] ? feature.tags.place : '';
  } else if (feature.t === 'a' && feature.cls === AREA.PLAZA) {
    k = 'square';
  }
  const n = nameOf(feature.tags.name);
  if (!k || !n) return null;
  const [x, y] = feature.centroid ?? [feature.x, feature.y];
  const [lon, lat] = unproject(zone, x, y);
  return { n, k, z: zone, x, y, lat, lon, p: Math.max(0, Number.parseInt(feature.tags.population, 10) || 0) };
}
