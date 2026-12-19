import { hash32 } from '../../shared/hash.js';

// Match bldShopFoodStart/bldShopFoodEnd in buildings/materials.js. The bake
// has no business hours or bay IDs, so each POI gets a representative close.
export const FOOD_CLOSE_START = 23;
export const FOOD_CLOSE_END = 25;

export function eveningHour(hour) {
  return hour < 8 ? hour + 24 : hour;
}

export function venueCloses(id) {
  return FOOD_CLOSE_START + (FOOD_CLOSE_END - FOOD_CLOSE_START) * (hash32(id, 185) / 2 ** 32);
}

export function venueActivity(id, hour) {
  const evening = eveningHour(hour);
  if (evening <= FOOD_CLOSE_START - .12) return 1;
  if (evening >= FOOD_CLOSE_END + .12) return 0;
  const untilClose = venueCloses(id) - evening;
  const t = Math.max(0, Math.min(1, (untilClose + .12) / .24));
  return t * t * (3 - 2 * t);
}

export function outdoorDiningWeather(ctx) {
  return (ctx.uniforms?.uWetness?.value ?? 0) < .72 &&
    (ctx.services?.weather?.getState?.()?.rain ?? 0) <= .04;
}

const CELL = 64;

export class VenueIndex {
  bins = new Map();
  ids = new Set();

  add(venue) {
    if (this.ids.has(venue.id)) return;
    this.ids.add(venue.id);
    const key = `${Math.floor(venue.e / CELL)}/${Math.floor(venue.n / CELL)}`;
    if (!this.bins.has(key)) this.bins.set(key, []);
    this.bins.get(key).push(venue);
  }

  count(e, n, radius, hour, limit = 4) {
    const x0 = Math.floor((e - radius) / CELL), x1 = Math.floor((e + radius) / CELL);
    const y0 = Math.floor((n - radius) / CELL), y1 = Math.floor((n + radius) / CELL);
    let count = 0;
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const bin = this.bins.get(`${x}/${y}`);
      if (!bin) continue;
      for (const venue of bin) {
        if ((venue.e - e) ** 2 + (venue.n - n) ** 2 > radius ** 2) continue;
        const weight = hour === undefined ? 1 : venueActivity(venue.id, hour);
        count += weight;
        if (count >= limit) return limit;
      }
    }
    return count;
  }
}
