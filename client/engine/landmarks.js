import { PLUGIN_IDS, importPlugin } from '../plugins.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { tileKey } from './lod.js';
import { BRIDGE_MASK_ATTRIBUTE, bridgeForLandmark, bridgeStation } from '../landmarks/bridge-decks.js';

export async function loadLandmarkSources(importer = importPlugin) {
  const national = Promise.all([import('../landmarks/registry.js'), import('../landmarks/models.js')])
    .then(([registry, models]) => ({ ...registry, ...models })).catch(() => null);
  const regional = PLUGIN_IDS.filter(id => id.startsWith('landmarks-'))
    .map(id => importer(id, 'index.js').catch(() => null));
  return Promise.all([national, ...regional]);
}

export function indexLandmarks(sources) {
  const entries = new Map(), byTile = new Map();
  for (const source of sources) {
    if (typeof source?.createLandmark !== 'function' || !Array.isArray(source.LANDMARKS)) continue;
    for (const landmark of source.LANDMARKS) {
      if (!landmark?.id || !Number.isFinite(landmark.lat) || !Number.isFinite(landmark.lon) ||
          Math.abs(landmark.lat) > 85 || Math.abs(landmark.lon) > 180) continue;
      const zone = zoneForLonLat(landmark.lon, landmark.lat);
      const [e, n] = project(zone, landmark.lon, landmark.lat);
      if (![e, n].every(Number.isFinite)) continue;
      const bridge = bridgeForLandmark(landmark.id);
      entries.set(landmark.id, { ...landmark, zone, e, n, create: source.createLandmark,
        ...(bridge?.zone === zone && { deckLineIds: bridge.ids }) });
    }
  }
  for (const entry of entries.values()) {
    const key = tileKey(entry.zone, 0, ...(entry.mountTile ?? tileOf(0, entry.e, entry.n)));
    if (!byTile.has(key)) byTile.set(key, []);
    byTile.get(key).push(entry);
  }
  return { entries, byTile };
}

export function createLandmarkBridgeService() {
  const active = new Map(), tiles = new Map(), fallbacks = new Map();
  const deckTiles = new Map();

  function showFallbacks(bridge) {
    for (const { mesh, visible } of fallbacks.get(bridge.attribute) ?? []) {
      mesh.visible = visible && !active.has(bridge);
    }
  }

  function onTileRemoved(key) {
    const tile = tiles.get(key);
    if (!tile) return;
    tiles.delete(key);
    deckTiles.delete(key);
    for (const fallback of tile.fallbacks) {
      fallback.mesh.visible = fallback.visible;
      const group = fallbacks.get(fallback.attribute);
      group.delete(fallback);
      if (!group.size) fallbacks.delete(fallback.attribute);
    }
    for (const bridge of tile.bridges) {
      const count = active.get(bridge) - 1;
      if (count > 0) active.set(bridge, count);
      else {
        active.delete(bridge);
        showFallbacks(bridge);
      }
    }
  }

  return {
    onTileRemoved,
    maskedLineIds(zone) {
      const ids = new Set();
      for (const bridge of active.keys()) {
        if (bridge.zone === zone) for (const id of bridge.ids) ids.add(id);
      }
      return ids;
    },
    onTileAdded(key, group, payload) {
      onTileRemoved(key);
      if (payload?.level !== 0 || !Number.isInteger(payload.zone)) return;
      const zone = payload.zone;
      const tile = { bridges: new Set(), fallbacks: [] };
      for (const child of group?.children ?? []) {
        const bridge = bridgeForLandmark(child.userData?.landmark);
        if (bridge?.zone === zone && child.visible !== false) tile.bridges.add(bridge);
        const attribute = Object.keys(child.geometry?.attributes ?? {}).find(name => name.startsWith(BRIDGE_MASK_ATTRIBUTE));
        if (!attribute) continue;
        const fallback = { attribute, mesh: child, visible: child.visible };
        if (!fallbacks.has(attribute)) fallbacks.set(attribute, new Set());
        fallbacks.get(attribute).add(fallback);
        tile.fallbacks.push(fallback);
        for (const bridge of active.keys()) if (attribute === bridge.attribute) child.visible = false;
      }
      const decks = payload.plugins?.['landmarks-norte']?.decks;
      if (decks?.length) {
        deckTiles.set(key, { zone, e: payload.originX, n: payload.originY, size: payload.size, decks });
      }
      if (decks?.length || tile.bridges.size || tile.fallbacks.length) tiles.set(key, tile);
      for (const bridge of tile.bridges) {
        const count = active.get(bridge) ?? 0;
        active.set(bridge, count + 1);
        if (!count) showFallbacks(bridge);
      }
    },
    deckGround(zone, e, n, feet, terrain, mode) {
      if (!Number.isFinite(feet)) return undefined;
      let best, error = terrain?.water === false ? Math.abs(terrain.h - feet) : Infinity;
      for (const tile of deckTiles.values()) {
        if (tile.zone !== zone) continue;
        const x = e - tile.e, y = n - tile.n;
        if (x < -32 || y < -32 || x > tile.size + 32 || y > tile.size + 32) continue;
        for (const { pts, z, width, drive, boarding, axis } of tile.decks) {
          if (mode === 'drive' && !drive) continue;
          const station = boarding ? bridgeStation(axis, e, n) : Infinity;
          const atAbutment = boarding?.some(end => Math.abs(end - station) < 14);
          for (let i = 1; i < z.length; i++) {
            const j = 2 * i;
            const ax = pts[j - 2], ay = pts[j - 1], dx = pts[j] - ax, dy = pts[j + 1] - ay;
            const length2 = dx * dx + dy * dy;
            if (!length2) continue;
            const t = ((x - ax) * dx + (y - ay) * dy) / length2;
            if (t < 0 || t > 1 || Math.hypot(x - ax - t * dx, y - ay - t * dy) > width / 2) continue;
            const h = z[i - 1] + t * (z[i] - z[i - 1]);
            const difference = Math.abs(h - feet);
            // The coarse DEM can put an approach several metres below the
            // surveyed deck. Allow boarding only at either mapped end.
            if (difference > 2 && !(atAbutment && !best && difference <= 9 && h > feet)) continue;
            if ((best || !atAbutment) && difference > error) continue;
            error = difference;
            best = { h, water: false };
          }
        }
      }
      return best;
    },
    dispose() {
      for (const key of tiles.keys()) onTileRemoved(key);
    },
  };
}
