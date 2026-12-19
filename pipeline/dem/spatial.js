export const BIN = 128;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function smooth(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

export class SpatialBins {
  bins = new Map();

  add(zone, item, minX, minY, maxX, maxY) {
    for (let j = Math.floor(minY / BIN); j <= Math.floor(maxY / BIN); j++) {
      for (let i = Math.floor(minX / BIN); i <= Math.floor(maxX / BIN); i++) {
        const key = `${zone}/${i}/${j}`;
        if (!this.bins.has(key)) this.bins.set(key, []);
        this.bins.get(key).push(item);
      }
    }
  }

  at(zone, i, j) {
    return this.bins.get(`${zone}/${i}/${j}`) ?? [];
  }

  near(zone, x, y) {
    return this.at(zone, Math.floor(x / BIN), Math.floor(y / BIN));
  }
}

export function insideRings(rings, x, y) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
    }
  }
  return inside;
}

/** Repeated containment tests on large water bodies only need edges crossing the query row. */
export function indexRingRows(rings) {
  const rows = new Map();
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [x0, y0] = ring[j], [x1, y1] = ring[i];
      if (y0 === y1) continue;
      const low = Math.min(y0, y1), high = Math.max(y0, y1);
      const edge = { x0, y0, low, high, slope: (x1 - x0) / (y1 - y0) };
      for (let row = Math.floor(low / BIN); row <= Math.floor(high / BIN); row++) {
        if (!rows.has(row)) rows.set(row, []);
        rows.get(row).push(edge);
      }
    }
  }
  return (x, y) => {
    let inside = false;
    for (const { x0, y0, low, high, slope } of rows.get(Math.floor(y / BIN)) ?? []) {
      if (y >= low && y < high && x < x0 + (y - y0) * slope) inside = !inside;
    }
    return inside;
  };
}

export function geometryBounds(rings) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return [minX, minY, maxX, maxY].every(Number.isFinite) ? [minX, minY, maxX, maxY] : null;
}
