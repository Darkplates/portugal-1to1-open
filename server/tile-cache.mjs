// The caller resolves the current layer and stats the open file before using
// this cache. The key is the file fingerprint, never the requested URL.
export class TileBodyCache {
  #entries = new Map();
  #loading = new Map();
  #bytes = 0;

  constructor(maxBytes = 16 * 1024 ** 2, maxEntryBytes = 512 * 1024) {
    this.maxBytes = maxBytes;
    this.maxEntryBytes = maxEntryBytes;
  }

  async read(key, size, readFile) {
    if (size <= 0 || size > this.maxEntryBytes || size > this.maxBytes) return null;
    if (this.#entries.has(key)) {
      const body = this.#entries.get(key);
      this.#entries.delete(key);
      this.#entries.set(key, body);
      return body;
    }
    if (this.#loading.has(key)) return this.#loading.get(key);
    const pending = (async () => {
      const body = await readFile();
      if (body.length !== size) return body;
      this.#entries.set(key, body);
      this.#bytes += size;
      for (const [oldKey, oldBody] of this.#entries) {
        if (this.#bytes <= this.maxBytes) break;
        this.#entries.delete(oldKey);
        this.#bytes -= oldBody.length;
      }
      return body;
    })();
    this.#loading.set(key, pending);
    try { return await pending; }
    finally { this.#loading.delete(key); }
  }
}
