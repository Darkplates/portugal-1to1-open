const step = 1024;
const margin = 560;
const limit = 500;
const kinds = new Set(['village', 'hamlet', 'square', 'landmark']);

export function createPlaceWindow(fetchPlaces) {
  let key, controller, entries = [], retryAt = 0;
  return {
    get entries() { return entries; },
    update({ zone, e, n }, time) {
      if (!fetchPlaces || ![zone, e, n].every(Number.isFinite)) return;
      const x = Math.floor(e / step) * step, y = Math.floor(n / step) * step;
      const id = `${zone}/${x}/${y}`;
      if (id === key && (controller || time < retryAt)) return;
      if (id !== key) {
        entries = entries.filter(p => p.z === zone && p.x >= x - margin && p.x <= x + step + margin &&
          p.y >= y - margin && p.y <= y + step + margin);
      }
      controller?.abort();
      const request = new AbortController();
      controller = request;
      key = id;
      const bounds = [x - margin, y - margin, x + step + margin, y + step + margin];
      Promise.resolve().then(() => fetchPlaces(`/api/places?zone=${zone}&bbox=${bounds.join(',')}&limit=${limit}`,
        { signal: request.signal })).then(async response => {
        if (!response.ok) throw new Error('Place query failed');
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new TypeError('Expected a place array');
        if (request === controller) {
          entries = rows.slice(0, limit).filter(p => p && kinds.has(p.k) && p.z === zone &&
            typeof p.n === 'string' && Number.isFinite(p.x) && Number.isFinite(p.y));
          retryAt = Infinity;
        }
      }).catch(() => {
        if (request === controller) retryAt = time + 12;
      }).finally(() => {
        if (request === controller) controller = undefined;
      });
    },
    dispose() {
      controller?.abort();
      controller = undefined;
      entries = [];
      key = undefined;
      retryAt = 0;
    },
  };
}
