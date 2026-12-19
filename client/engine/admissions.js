// An omitted tile with only the fallback plane has no texture, collision
// index or plugin geometry to prepare. Four of these consume one regular slot.
export function tileResultWeight(data) {
  const tile = data.payload;
  return tile?.sea && tile.meshes?.length === 1 && tile.meshes[0].key === 'fallback.sea' &&
    !Object.keys(tile.plugins ?? {}).length ? 0.25 : 1;
}

// The clock includes synchronous preparation and texture upload. Always admit
// one item so a slow previous frame cannot starve the stream indefinitely.
export class TileAdmissions {
  #results = [];
  #sorted = true;
  #weight = 0;

  get length() { return this.#results.length; }
  get weight() { return this.#weight; }
  keys() { return this.#results.map(({ request }) => request.key); }

  push(request, data) {
    const weight = tileResultWeight(data);
    this.#results.push({ request, data, weight });
    this.#weight += weight;
    this.#sorted = false;
  }

  drain(rank, admit, { clock, budgetMs, limit }) {
    if (!this.length || !(limit > 0)) return;
    if (!this.#sorted) {
      this.#results.sort((a, b) => rank(a.request, b.request));
      this.#sorted = true;
    }
    const deadline = budgetMs === Infinity ? Infinity : clock() + budgetMs;
    let remaining = limit;
    let first = true;
    while (this.length) {
      if (!first && (this.#results[0].weight > remaining || clock() >= deadline)) break;
      const { request, data, weight } = this.#results.shift();
      this.#weight -= weight;
      remaining -= weight;
      first = false;
      admit(request, data);
    }
  }

  clear(discard = data => data.payload?.bitmap?.close()) {
    for (const { data } of this.#results) discard(data);
    this.#results.length = 0;
    this.#weight = 0;
  }
}
