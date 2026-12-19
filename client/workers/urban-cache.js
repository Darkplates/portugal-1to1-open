import { urbanCentresForTile } from '../buildings/urban-infill.js';
import { urbanNeighbourhood } from '../engine/urban-neighbours.js';

const MAX_VISITS = 2;
const MAX_TILES = 32;
const MAX_PLANS = 12;

function touch(entries, key, value) {
  entries.delete(key);
  entries.set(key, value);
}

export function canShareUrbanGeometry(tile, neighbours, styleRuralBuildings) {
  if (!styleRuralBuildings) return true;
  // The legacy planner styles only its primary tile. A style can alter
  // mapped footprints, so those visits still need an owner-specific plan.
  return [tile, ...neighbours].filter(urbanCentresForTile).every(raw => {
    const styled = styleRuralBuildings(raw);
    return styled.terrain === raw.terrain && styled.landcover === raw.landcover &&
      styled.roads === raw.roads && styled.areas === raw.areas && styled.buildings.length === raw.buildings.length &&
      styled.buildings.every(({ ring, holes, landmark }, i) => ring === raw.buildings[i].ring &&
        holes === raw.buildings[i].holes && landmark === raw.buildings[i].landmark);
  });
}

class UrbanVisit {
  #tiles = new Map();
  #plans = new Map();

  async read(address, load, signal, timings) {
    signal.throwIfAborted();
    const key = address.key;
    if (this.#tiles.has(key)) {
      const tile = this.#tiles.get(key);
      touch(this.#tiles, key, tile);
      if (timings) timings['prepare.urbanTileHit'] = 1;
      return tile;
    }
    const tile = await load(address, signal, timings);
    signal.throwIfAborted();
    if (tile === null || (tile?.zone === address.zone && tile.level === 0 &&
      tile.x === address.x && tile.y === address.y)) {
      touch(this.#tiles, key, tile);
      if (this.#tiles.size > MAX_TILES) {
        this.#tiles.delete(this.#tiles.keys().next().value);
        this.#plans.clear();
      }
    }
    return tile;
  }

  plan(request, neighbourhood, tiles, run, timings) {
    // Missing HTTP tiles can be stable 404s. Failed reads are absent from
    // the cache, so their conservative edge layout must not be memoised.
    if (!this.observations(neighbourhood, tiles)) return run();
    const key = JSON.stringify([request.key, request.pluginIds?.includes('landscape') ?? true,
      request.landmarkIds ?? []]);
    if (this.#plans.has(key)) {
      const plan = this.#plans.get(key);
      touch(this.#plans, key, plan);
      if (timings) timings['build.infillHit'] = 1;
      return plan;
    }
    const plan = run();
    this.#plans.set(key, plan);
    if (this.#plans.size > MAX_PLANS) this.#plans.delete(this.#plans.keys().next().value);
    return plan;
  }

  observations(neighbourhood, tiles) {
    const missing = [];
    for (const { key } of neighbourhood.requests) {
      const tile = this.#tiles.get(key);
      if (tile === null) missing.push(key);
      else if (!tiles.has(tile)) return undefined;
    }
    return missing;
  }
}

export class UrbanTileCache {
  #active = new Set();
  #visits = new Map();

  retain(keys) {
    this.#active = new Set(keys);
    for (const key of this.#visits.keys()) {
      if (!this.#active.has(key)) this.#visits.delete(key);
    }
  }

  visit(request) {
    if (!this.#active.size || request.mock || request.neighbours !== undefined ||
        request.landmarkFootprints !== undefined) return undefined;
    const neighbourhood = urbanNeighbourhood(request);
    if (!neighbourhood || !this.#active.has(neighbourhood.key)) return undefined;
    const visit = this.#visits.get(neighbourhood.key) ?? new UrbanVisit();
    touch(this.#visits, neighbourhood.key, visit);
    if (this.#visits.size > MAX_VISITS) this.#visits.delete(this.#visits.keys().next().value);
    return { visit, neighbourhood };
  }
}
