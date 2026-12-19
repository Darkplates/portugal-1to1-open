import { l2CellOf } from '../../shared/geo.js';
import { boundariesIntersect, boundsOf, intersectsBounds, pointPosition, segmentsIntersect, signedDoubleArea } from './geometry.js';

function cells(zone, bounds) {
  const [minX, minY] = l2CellOf(bounds[0] / 100, bounds[1] / 100);
  const [maxX, maxY] = l2CellOf(bounds[2] / 100, bounds[3] / 100);
  const keys = [];
  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) keys.push(`${zone}/${x}/${y}`);
  }
  return keys;
}

function polygonParts(rings) {
  const parts = [];
  for (const ring of rings) {
    if (signedDoubleArea(ring) > 0) parts.push({ rings: [ring], bounds: boundsOf([ring]) });
    else parts.at(-1).rings.push(ring);
  }
  return parts;
}

function inside(point, [outer, ...holes]) {
  return pointPosition(point, outer) === 1 && holes.every(hole => pointPosition(point, hole) === -1);
}

function touches(pavement, water) {
  if (!intersectsBounds(pavement.bounds, water.bounds)) return false;
  if (water.segment) {
    const [a, b] = water.segment;
    return inside(a, pavement.rings) || pavement.rings.some(ring =>
      ring.some((point, i) => segmentsIntersect(point, ring[(i + 1) % ring.length], a, b)));
  }
  return inside(pavement.rings[0][0], water.rings) || inside(water.rings[0][0], pavement.rings) ||
    pavement.rings.some(ring => water.rings.some(other => boundariesIntersect(ring, other)));
}

export function waterfrontKind({ t, tags }) {
  if (t !== 'a' && t !== 'l') return undefined;
  if (tags.man_made === 'quay') return 'quay';
  if (tags.leisure === 'slipway') return 'slipway';
  if (tags.man_made === 'pier') return 'pier';
  return undefined;
}

export function isWaterfrontPavement({ t, tags }) {
  return t === 'a' && (tags.place === 'square' || tags.highway === 'pedestrian' ||
    tags['area:highway'] === 'pedestrian') &&
    !['grass', 'grass_paver', 'ground', 'dirt', 'earth', 'sand', 'mud', 'unpaved'].includes(tags.surface);
}

export class WaterfrontIndex {
  #buckets = new Map();

  clear() {
    this.#buckets.clear();
  }

  #add(zone, entry) {
    for (const key of cells(zone, entry.bounds)) {
      if (!this.#buckets.has(key)) this.#buckets.set(key, []);
      this.#buckets.get(key).push(entry);
    }
  }

  add(zone, { t, tags }, paths) {
    if (t === 'a' && (tags.natural === 'water' || tags.waterway === 'riverbank' ||
        tags.waterway === 'dock' || tags.landuse === 'reservoir')) {
      for (const part of polygonParts(paths)) this.#add(zone, part);
    } else if (t === 'l' && tags.natural === 'coastline') {
      const [path] = paths;
      for (let i = 1; i < path.length; i++) {
        const segment = [path[i - 1], path[i]];
        this.#add(zone, { segment, bounds: boundsOf([segment]) });
      }
    }
  }

  touches(zone, paths) {
    return polygonParts(paths).some(part => {
      const candidates = new Set(cells(zone, part.bounds).flatMap(key => this.#buckets.get(key) ?? []));
      for (const water of candidates) {
        if (touches(part, water)) return true;
      }
      return false;
    });
  }
}
