export const DEGREE_SCALE = 1e7;

export class NodeIndex {
  #chunks = [];
  #count = 0;
  #sorted = true;
  #last = -Infinity;

  add({ ids, lats, lons }) {
    if (this.#sorted) {
      for (const id of ids) {
        if (id <= this.#last) {
          this.#sorted = false;
          break;
        }
        this.#last = id;
      }
    }
    this.#chunks.push({ ids, lats, lons });
    this.#count += ids.length;
  }

  finish() {
    const ids = new Float64Array(this.#count);
    const lats = new Int32Array(this.#count);
    const lons = new Int32Array(this.#count);
    let offset = 0;
    for (const chunk of this.#chunks) {
      ids.set(chunk.ids, offset);
      lats.set(chunk.lats, offset);
      lons.set(chunk.lons, offset);
      offset += chunk.ids.length;
    }
    this.#chunks = [];
    if (this.#sorted) {
      Object.assign(this, { ids, lats, lons });
      return;
    }

    const order = new Uint32Array(ids.length);
    for (let i = 0; i < order.length; i++) order[i] = i;
    order.sort((a, b) => ids[a] - ids[b]);
    for (let i = 1; i < order.length; i++) {
      if (ids[order[i]] === ids[order[i - 1]]) throw new Error(`Duplicate OSM node id ${ids[order[i]]}`);
    }
    this.ids = Float64Array.from(order, i => ids[i]);
    this.lats = Int32Array.from(order, i => lats[i]);
    this.lons = Int32Array.from(order, i => lons[i]);
  }

  find(id) {
    let lo = 0;
    let hi = this.ids.length - 1;
    while (lo <= hi) {
      const mid = lo + ((hi - lo) >>> 1);
      const at = this.ids[mid];
      if (at === id) return mid;
      if (at < id) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  }

  resolve(refs) {
    const indices = new Uint32Array(refs.length);
    let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
    for (let i = 0; i < refs.length; i++) {
      const at = this.find(refs[i]);
      if (at < 0) return null;
      indices[i] = at;
      const lon = this.lons[at];
      const lat = this.lats[at];
      minLon = Math.min(minLon, lon);
      minLat = Math.min(minLat, lat);
      maxLon = Math.max(maxLon, lon);
      maxLat = Math.max(maxLat, lat);
    }
    return { indices, bounds: [minLon, minLat, maxLon, maxLat] };
  }
}
