export const REGIONAL_CELL_SIZE = 4096;
const DEFAULT_ROOT = new URL('../client/regional/', import.meta.url);
const MAX_FILE_BYTES = 256_000;
const RETRY_MS = 15_000;
const cellName = /^-?\d+_-?\d+$/;
const datasetName = /^[a-z][a-z0-9-]*$/;

export function abortable(promise, signal) {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    const finish = callback => value => {
      signal.removeEventListener('abort', abort);
      callback(value);
    };
    promise.then(finish(resolve), finish(reject));
  });
}

async function readText(url) {
  if (url.protocol === 'file:' && globalThis.process?.getBuiltinModule) {
    const { readFile } = await import('node:fs/promises');
    return readFile(url, 'utf8');
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Regional asset HTTP ${response.status}`);
  return response.text();
}

function readLocalText(url) {
  if (url.protocol !== 'file:') return;
  return globalThis.process?.getBuiltinModule?.('node:fs').readFileSync(url, 'utf8');
}

function query(index, zone, bbox) {
  const { minX, minY, maxX, maxY } = bbox ?? {};
  const keys = new Set(), coverage = index.zones[zone];
  if (!coverage || ![minX, minY, maxX, maxY].every(Number.isFinite) || maxX <= minX || maxY <= minY) return keys;
  const west = Math.floor(minX / REGIONAL_CELL_SIZE), east = Math.ceil(maxX / REGIONAL_CELL_SIZE) - 1;
  const south = Math.floor(minY / REGIONAL_CELL_SIZE), north = Math.ceil(maxY / REGIONAL_CELL_SIZE) - 1;
  const add = (key, value) => {
    if (value === true) keys.add(key);
    else if (Array.isArray(value)) for (const part of value) if (cellName.test(part)) keys.add(part);
  };
  // Large bounds should scan the index rather than walk empty cells.
  if ((east - west + 1) * (north - south + 1) > 1024) {
    for (const [key, value] of Object.entries(coverage)) {
      const [x, y] = key.split('_').map(Number);
      if (x >= west && x <= east && y >= south && y <= north) add(key, value);
    }
  } else {
    for (let y = south; y <= north; y++) for (let x = west; x <= east; x++) {
      const key = `${x}_${y}`;
      add(key, coverage[key]);
    }
  }
  return keys;
}

export function createRegionalData({ root = DEFAULT_ROOT, read = readText, readSync,
  maxEntries = 96, maxBytes = 8 * 1024 * 1024, retryMs = RETRY_MS } = {}) {
  const cache = new Map(), pending = new Map();
  let bytes = 0;

  function get(path) {
    const entry = cache.get(path);
    if (!entry) return;
    cache.delete(path);
    if (!entry.retryAt || entry.retryAt > Date.now()) {
      cache.set(path, entry);
      return entry;
    }
  }

  function remember(path, entry) {
    bytes -= cache.get(path)?.bytes ?? 0;
    cache.delete(path);
    cache.set(path, entry);
    bytes += entry.bytes;
    while (cache.size > maxEntries || bytes > maxBytes) {
      const first = cache.keys().next().value;
      bytes -= cache.get(first).bytes;
      cache.delete(first);
    }
    return entry.value;
  }

  function parse(path, text) {
    if (typeof text !== 'string' || text.length > MAX_FILE_BYTES) throw new Error('Invalid regional asset size');
    const value = JSON.parse(text), size = new TextEncoder().encode(text).byteLength;
    if (size > MAX_FILE_BYTES || !value || typeof value !== 'object' ||
      path.endsWith('/index.json') && (value.version !== 1 || !value.zones || typeof value.zones !== 'object')) {
      throw new Error('Invalid regional asset');
    }
    return remember(path, { value, bytes: size });
  }

  function failed(path) {
    return remember(path, { bytes: 0, retryAt: Date.now() + retryMs });
  }

  function load(path) {
    const cached = get(path);
    if (cached) return cached.value;
    if (!pending.has(path)) pending.set(path, Promise.resolve().then(() => read(new URL(path, root)))
      .then(text => parse(path, text)).catch(() => failed(path)).finally(() => pending.delete(path)));
    return pending.get(path);
  }

  function loadSync(path) {
    const cached = get(path);
    if (cached || pending.has(path)) return cached?.value;
    try { return parse(path, readSync(new URL(path, root))); }
    catch { return failed(path); }
  }

  const valid = (dataset, zone) => typeof dataset === 'string' && datasetName.test(dataset) &&
    Number.isSafeInteger(zone) && zone >= 0;
  const indexPath = dataset => `${dataset}/index.json`;
  const shardPath = (dataset, zone, key) => `${dataset}/${zone}/${key}.json`;

  function loaded(dataset, zone, bbox, collect) {
    if (!valid(dataset, zone)) return;
    const index = get(indexPath(dataset))?.value;
    if (!index) return;
    const result = [];
    for (const key of query(index, zone, bbox)) {
      const data = get(shardPath(dataset, zone, key))?.value;
      if (!data) return;
      if (collect) result.push({ x: Number(key.split('_')[0]), y: Number(key.split('_')[1]), data });
    }
    return collect ? result : true;
  }

  async function prepare(dataset, zone, bbox, signal) {
    if (!valid(dataset, zone)) return false;
    signal?.throwIfAborted();
    if (loaded(dataset, zone, bbox, false)) return true;
    const index = await abortable(Promise.resolve(load(indexPath(dataset))), signal);
    if (!index) return false;
    const paths = [...query(index, zone, bbox)].map(key => shardPath(dataset, zone, key));
    if (paths.length >= maxEntries) return false;
    const shards = await abortable(Promise.all(paths.map(load)), signal);
    return shards.every(Boolean) && Boolean(loaded(dataset, zone, bbox, false));
  }

  function prepareSync(dataset, zone, bbox) {
    if (!readSync || !valid(dataset, zone)) return false;
    const index = loadSync(indexPath(dataset));
    if (!index) return false;
    const keys = query(index, zone, bbox);
    if (keys.size >= maxEntries) return false;
    for (const key of keys) if (!loadSync(shardPath(dataset, zone, key))) return false;
    return Boolean(loaded(dataset, zone, bbox, false));
  }

  return {
    prepare, prepareSync,
    cells: (dataset, zone, bbox) => loaded(dataset, zone, bbox, true) ?? [],
    isPrepared: (dataset, zone, bbox) => Boolean(loaded(dataset, zone, bbox, false)),
    stats: () => ({ entries: cache.size, rawBytes: bytes, pending: pending.size, maxEntries, maxBytes }),
  };
}

export const { prepare, prepareSync, cells, isPrepared, stats } = createRegionalData({
  readSync: globalThis.process?.getBuiltinModule ? readLocalText : undefined,
});
