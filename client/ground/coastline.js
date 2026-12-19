export const COAST_UNKNOWN = 0;
export const COAST_LAND = 1;
export const COAST_SEA = 2;

const BAND = 1024;
const bandOf = north => Math.floor(north / BAND);

function scanBands(chains, band = bandOf) {
  const bands = new Map();
  for (const chain of chains) {
    for (let i = 2; i < chain.length; i += 2) {
      const ax = chain[i - 2], ay = chain[i - 1], bx = chain[i], by = chain[i + 1];
      if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(bx) || !Number.isFinite(by)) continue;
      const edge = {
        low: Math.min(ay, by), high: Math.max(ay, by), west: Math.min(ax, bx), east: Math.max(ax, bx),
        x: ax, y: ay, bx, by, slope: (bx - ax) / (by - ay), enters: by < ay,
      };
      const last = band(edge.high);
      for (let b = band(edge.low); b <= last; b++) {
        let edges = bands.get(b);
        if (!edges) bands.set(b, edges = []);
        edges.push(edge);
      }
    }
  }
  return bands;
}

/** Directed coastline chains as flat east/north pairs, with land on the left. */
export function indexCoastline(chains, region, localBand = BAND) {
  const band = region ? value => Math.floor(value / 128) : localBand === BAND ? bandOf : value => Math.floor(value / localBand);
  chains = chains.filter(chain => chain?.length >= 4 && chain.length % 2 === 0);
  const bands = scanBands(chains, band);
  if (!bands.size) return undefined;
  const open = region ? [] : chains.filter(chain => chain[0] !== chain.at(-2) || chain[1] !== chain.at(-1));
  const endpoints = open.flatMap(chain => [[chain[0], chain[1]], [chain.at(-2), chain.at(-1)]]);
  // An extract can end partway along a shore. If there are no east-west
  // crossings, use north-south crossings of the open chains where available.
  // Reversing the flat pairs swaps the axes and preserves the land-left rule.
  let columns;
  const row = { positions: [], changes: [], count: 0 };
  const column = { positions: [], changes: [], count: 0 };

  function crossings(north, index = bands, output = row) {
    const { positions, changes } = output;
    const edges = index.get(band(north));
    let count = 0;
    if (edges) for (let i = 0; i < edges.length; i++) {
      const edge = edges[i];
      if (north >= edge.low && north < edge.high) {
        const east = edge.x + (north - edge.y) * edge.slope;
        if (region && !(east > region.west)) continue;
        let at = count++;
        while (at > 0 && positions[at - 1] > east) {
          positions[at] = positions[at - 1];
          changes[at] = changes[at - 1];
          at--;
        }
        positions[at] = east;
        changes[at] = edge.enters ? 1 : -1;
      }
    }
    output.count = count;
    return output;
  }

  function westWinding({ positions, changes, count }) {
    // Closed polygons have balanced crossings. An open mainland coast can
    // leave the east or west end of a row on land. Its direction gives the
    // starting side without drawing a false shoreline across the extract.
    let depth = 0, minimum = 0;
    for (let i = 0; i < count;) {
      const east = positions[i];
      do { depth += changes[i++]; } while (i < count && positions[i] === east);
      minimum = Math.min(minimum, depth);
    }
    return -minimum;
  }

  function depthInRow(row, east, depth = westWinding(row)) {
    const { positions, changes, count } = row;
    for (let i = 0; i < count; i++) {
      if (positions[i] > east) break;
      depth += changes[i];
    }
    return depth;
  }

  function sideInRow(row, east, depth = westWinding(row)) {
    const { positions, changes, count } = row;
    for (let i = 0; i < count; i++) {
      if (positions[i] > east) break;
      if (positions[i] === east) return COAST_LAND;
      depth += changes[i];
    }
    return depth > 0 ? COAST_LAND : COAST_SEA;
  }

  function withoutRow(east, north) {
    if (!endpoints.length) return COAST_SEA;
    columns ??= scanBands(open.map(chain => [...chain].reverse()), band);
    crossings(east, columns, column);
    return column.count ? sideInRow(column, north) : COAST_UNKNOWN;
  }

  function side(east, north) {
    if (!Number.isFinite(east) || !Number.isFinite(north)) return COAST_UNKNOWN;
    if (region) {
      const depth = westDepth(north);
      return depth >= 0 ? sideInRow(crossings(north), east, depth) : region.fallback.side(east, north);
    }
    crossings(north);
    return row.count ? sideInRow(row, east) : withoutRow(east, north);
  }

  function depth(east, north) {
    crossings(north);
    if (row.count) return depthInRow(row, east);
    const side = withoutRow(east, north);
    return side === COAST_UNKNOWN ? -1 : Number(side === COAST_LAND);
  }

  function westDepth(north) {
    const runs = region.depth;
    let a = 0, b = runs.length / 2;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (runs[2 * mid] <= north) a = mid + 1;
      else b = mid;
    }
    return a ? runs[2 * a - 1] : -1;
  }

  function uniform({ minX, minY, maxX, maxY }) {
    if (![minX, minY, maxX, maxY].every(Number.isFinite)) return COAST_UNKNOWN;
    if (endpoints.some(([x, y]) => (y >= minY && y <= maxY) || (x >= minX && x <= maxX))) return COAST_UNKNOWN;
    for (let b = band(minY); b <= band(maxY); b++) {
      for (const edge of bands.get(b) ?? []) {
        if (edge.low <= maxY && edge.high >= minY && edge.west <= maxX && edge.east >= minX) return COAST_UNKNOWN;
      }
    }
    if (region && (westDepth(minY) < 0 || region.depth.some((value, i) => i % 2 === 0 &&
      value > minY && value < maxY))) return COAST_UNKNOWN;
    const first = side(minX, minY);
    return first === side(maxX, maxY) ? first : COAST_UNKNOWN;
  }

  function edges({ minX, minY, maxX, maxY }) {
    const result = new Set();
    for (let b = band(minY); b <= band(maxY); b++) {
      for (const edge of bands.get(b) ?? []) {
        if (edge.low <= maxY && edge.high >= minY && edge.west <= maxX && edge.east >= minX) result.add(edge);
      }
    }
    return result;
  }

  function raster({ minX, minY, maxX, maxY, size }, n) {
    const entire = uniform({ minX, minY, maxX, maxY });
    if (entire !== COAST_UNKNOWN) return entire;
    const result = new Uint8Array(n * n);
    const step = size / n;
    for (let y = 0; y < n; y++) {
      const north = minY + (y + 0.5) * step;
      const { positions, changes, count } = crossings(north);
      const start = y * n;
      const west = region ? westDepth(north) : count ? westWinding(row) : -1;
      if (west < 0) {
        const fallback = region ? region.fallback.side : withoutRow;
        for (let x = 0; x < n; x++) result[start + x] = fallback(minX + (x + 0.5) * step, north);
        continue;
      }
      let depth = west, next = 0;
      for (let x = 0; x < n; x++) {
        const east = minX + (x + 0.5) * step;
        while (next < count && positions[next] < east) depth += changes[next++];
        result[start + x] = depth > 0 || next < count && positions[next] === east ? COAST_LAND : COAST_SEA;
      }
    }
    return result;
  }

  return { side, uniform, raster, edges, depth };
}
