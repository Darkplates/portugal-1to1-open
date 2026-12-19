import { ROAD, RF, TILE_SIZE } from '../../shared/enums.js';
import { tileKey } from './lod.js';

export function mapBounds({ e, n, scale }, width, height) {
  return {
    west: e - width * scale / 2, east: e + width * scale / 2,
    south: n - height * scale / 2, north: n + height * scale / 2,
  };
}

export class MapPlaceStore {
  #query;
  #records = [];
  #controller;
  #timer;
  #retryAt = 0;

  constructor(changed, fetchPlaces = fetch) {
    this.changed = changed;
    this.fetchPlaces = fetchPlaces;
  }

  sync(view, width, height) {
    if (!width || !height) return [];
    const { west, south, east, north } = mapBounds(view, width, height);
    const query = this.#query;
    const sameZone = query?.zone === view.zone;
    if (sameZone && west >= query.west && south >= query.south &&
        east <= query.east && north <= query.north && view.scale >= query.scale * 0.6) return this.#records;
    if (!sameZone && query) this.#records = [];
    if (Date.now() < this.#retryAt) return this.#records;
    this.#controller?.abort();
    clearTimeout(this.#timer);
    const dx = (east - west) * 0.22, dy = (north - south) * 0.22;
    const area = this.#query = {
      zone: view.zone, scale: view.scale,
      west: west - dx, south: south - dy, east: east + dx, north: north + dy,
    };
    const controller = this.#controller = new AbortController();
    const params = new URLSearchParams({
      zone: area.zone, bbox: [area.west, area.south, area.east, area.north].map(value => value.toFixed(2)).join(','),
      limit: 500,
    });
    this.#timer = setTimeout(async () => {
      try {
        const response = await this.fetchPlaces(`/api/places?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Map labels returned HTTP ${response.status}`);
        const records = await response.json();
        if (controller.signal.aborted) return;
        this.#records = records.filter(place => place.z === area.zone && typeof place.n === 'string' &&
          Number.isFinite(place.x) && Number.isFinite(place.y) &&
          place.x >= area.west && place.x <= area.east && place.y >= area.south && place.y <= area.north)
          .map(({ n: name, x: e, y: n, z: zone }) => ({ name, e, n, zone }));
        this.changed();
      } catch {
        if (controller.signal.aborted) return;
        this.#query = undefined;
        this.#retryAt = Date.now() + 5_000;
      }
    }, 120);
    return this.#records;
  }

  close() {
    clearTimeout(this.#timer);
    this.#controller?.abort();
    this.#query = undefined;
    this.#records = [];
    this.#retryAt = 0;
  }
}

/**
 * The map tiles that cover the view, nearest to its centre first.
 * `bounds` (optional) holds the tile index range that exists per level ({ [level]: { minX, maxX, minY, maxY } }, as
 * tileBoundsFor reads it from /api/status): cells outside it are open sea and never requested. `limit` caps the count
 * so that a far zoom-out cannot ask for more tiles than the store keeps.
 */
export function mapTileRequests(view, width, height, { bounds, limit = Infinity } = {}) {
  const level = view.scale <= 48 ? 2 : 3;
  const size = TILE_SIZE[level];
  const { west, east, south, north } = mapBounds(view, width, height);
  const range = bounds?.[level];
  let x0 = Math.floor(west / size), x1 = Math.ceil(east / size) - 1;
  let y0 = Math.floor(south / size), y1 = Math.ceil(north / size) - 1;
  if (range) {
    x0 = Math.max(x0, range.minX); x1 = Math.min(x1, range.maxX);
    y0 = Math.max(y0, range.minY); y1 = Math.min(y1, range.maxY);
  }
  const requests = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      requests.push({ key: tileKey(view.zone, level, x, y), zone: view.zone, level, x, y });
    }
  }
  const distance = ({ x, y }) => Math.hypot((x + 0.5) * size - view.e, (y + 0.5) * size - view.n);
  requests.sort((a, b) => distance(a) - distance(b));
  return requests.length > limit ? requests.slice(0, limit) : requests;
}

/** The tile index range per level of `zone` across every tile source in a /api/status reply, or undefined. */
export function tileBoundsFor(status, zone) {
  let bounds;
  for (const source of status?.tiles?.sources ?? []) {
    for (const [level, range] of Object.entries(source?.zones?.[zone]?.levels ?? {})) {
      if (![range?.minX, range?.maxX, range?.minY, range?.maxY].every(Number.isFinite)) continue;
      bounds ??= {};
      const known = bounds[level];
      bounds[level] = known ? {
        minX: Math.min(known.minX, range.minX), maxX: Math.max(known.maxX, range.maxX),
        minY: Math.min(known.minY, range.minY), maxY: Math.max(known.maxY, range.maxY),
      } : { minX: range.minX, maxX: range.maxX, minY: range.minY, maxY: range.maxY };
    }
  }
  return bounds;
}

export function mapPoint({ e, n, scale }, width, height, x, y) {
  return [e + (x - width / 2) * scale, n - (y - height / 2) * scale];
}

export function compactMapTile(tile) {
  if (!tile) return null;
  return {
    landcover: { n: tile.landcover.n, cls: tile.landcover.cls.slice() },
    roads: tile.roads.filter(road => road.cls >= ROAD.MOTORWAY && road.cls <= ROAD.PRIMARY &&
      !(road.flags & RF.TUNNEL) && road.pts.length >= 4).map(({ cls, pts }) => ({ cls, pts })),
  };
}

export class MapTileStore {
  #wanted = new Map();
  #loading = new Map();
  #cache = new Map();
  #retry = new Map();

  constructor(load, changed, capacity = 192, concurrency = 4) {
    Object.assign(this, { load, changed, capacity, concurrency });
  }

  get(key) { return this.#cache.get(key); }

  sync(wanted) {
    this.#wanted = new Map(wanted.map(request => [request.key, request]));
    for (const [key, controller] of this.#loading) {
      if (!this.#wanted.has(key)) controller.abort();
    }
    for (const key of this.#retry.keys()) if (!this.#wanted.has(key)) this.#retry.delete(key);
    for (const key of this.#wanted.keys()) {
      if (!this.#cache.has(key)) continue;
      const tile = this.#cache.get(key);
      this.#cache.delete(key);
      this.#cache.set(key, tile);
    }
    this.#pump();
  }

  #pump() {
    for (const [key, request] of this.#wanted) {
      if (this.#loading.size >= this.concurrency) break;
      if (this.#cache.has(key) || this.#loading.has(key) || this.#retry.get(key) > Date.now()) continue;
      this.#retry.delete(key);
      const controller = new AbortController();
      this.#loading.set(key, controller);
      Promise.resolve().then(() => this.load(request, controller.signal)).then(tile => {
        if (controller.signal.aborted) return;
        this.#cache.set(key, compactMapTile(tile));
        if (this.#cache.size > this.capacity) this.#cache.delete(this.#cache.keys().next().value);
        this.changed();
      }).catch(() => {
        if (!controller.signal.aborted && this.#wanted.has(key)) this.#retry.set(key, Date.now() + 5_000);
      }).finally(() => {
        this.#loading.delete(key);
        this.#pump();
      });
    }
  }

  close() {
    this.sync([]);
    this.#cache.clear();
  }
}
