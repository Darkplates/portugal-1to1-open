export class TileCache {
  #entries = new Map();
  #bytes = 0;

  constructor(maxBytes, dispose) {
    this.maxBytes = maxBytes;
    this.dispose = dispose;
  }

  get bytes() { return this.#bytes; }
  get size() { return this.#entries.size; }
  has(key) { return this.#entries.has(key); }
  peek(key) { return this.#entries.get(key)?.value; }
  values() { return Array.from(this.#entries.values(), entry => entry.value); }

  touch(key) {
    const entry = this.#entries.get(key);
    if (!entry) return;
    this.#entries.delete(key);
    this.#entries.set(key, entry);
  }

  #victims(extra, protectedKeys) {
    let total = this.#bytes + extra;
    const victims = [];
    for (const [key, entry] of this.#entries) {
      if (total <= this.maxBytes) break;
      if (protectedKeys.has(key)) continue;
      victims.push(key);
      total -= entry.bytes;
    }
    return { total, victims };
  }

  admit(key, value, bytes, protectedKeys = new Set(), essential = false, replace = false) {
    const old = this.#entries.get(key);
    if (old && !replace) return false;
    const { total, victims } = this.#victims(bytes - (old?.bytes ?? 0), protectedKeys);
    if (total > this.maxBytes && !essential) return false;
    for (const victim of victims) this.delete(victim);
    if (old) this.delete(key);
    this.#entries.set(key, { value, bytes });
    this.#bytes += bytes;
    return true;
  }

  grow(key, bytes) {
    const entry = this.#entries.get(key);
    if (!entry) return;
    entry.bytes += bytes;
    this.#bytes += bytes;
  }

  trim(protectedKeys) {
    for (const victim of this.#victims(0, protectedKeys).victims) this.delete(victim);
  }

  delete(key) {
    const entry = this.#entries.get(key);
    if (!entry) return;
    this.#entries.delete(key);
    this.#bytes -= entry.bytes;
    this.dispose(entry.value);
  }

  clear() {
    for (const key of this.#entries.keys()) this.delete(key);
  }
}
