import { ROAD, RF, STYLE } from '../../shared/enums.js';
import { styleAt } from '../../shared/regions.js';
import { STONE } from './masonry.js';

export const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
export const mod = (x, n) => ((x % n) + n) % n;
const dot = (ax, ay, bx, by) => ax * bx + ay * by;
const cross = (ax, ay, bx, by) => ax * by - ay * bx;

const granite = new Set([STYLE.MINHO_GRANITE, STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN,
  STYLE.TRAS_OS_MONTES, STYLE.BEIRA_GRANITE]);

export function paletteAt(tile, x, y, seed, fallbackStyle) {
  const style = Number.isFinite(tile.originX) && Number.isFinite(tile.originY)
    ? styleAt(tile.zone, tile.originX + x, tile.originY + y) : fallbackStyle;
  const alentejo = style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC;
  const south = alentejo || style === STYLE.ALGARVE;
  const island = style === STYLE.AZORES || style === STYLE.MADEIRA;
  const north = granite.has(style);
  const schist = style === STYLE.BEIRA_SCHIST;
  const stone = island ? 0x302d31 : north ? 0x81796f : schist ? 0xc8b79e : 0xcbbba1;
  return {
    body: island ? 0xfaf6eb : south ? 0xfbf4e4 : north ? 0xc6bbae : schist ? 0x736356 : 0xe7dfcd,
    stone,
    barra: island ? stone : south ? (seed % 3 ? 0x245d91 : 0xca872c) :
      style === STYLE.OESTE_RIBATEJO ? 0x477493 : stone,
    wall: island ? 0x736968 : north ? 0x949493 : schist ? 0x786052 :
      south ? (seed % 3 ? 0xc49966 : 0xd5bc91) : 0xb6ab92,
    roof: island ? 0x9a4e38 : 0xa76043,
    masonry: island ? STONE.basalt : north ? STONE.granite : schist ? STONE.schist :
      alentejo ? STONE.mixed : STONE.limestone,
    alentejo, south, island, north, schist, azores: style === STYLE.AZORES, oeste: style === STYLE.OESTE_RIBATEJO,
  };
}

export function frame(x, y, tx, ty) {
  return { x, y, tx, ty, nx: ty, ny: -tx };
}

export function footprint(ring) {
  if (!ring || ring.length < 6 || ring.length % 2) return null;
  const vertices = [];
  for (let i = 0; i < ring.length; i += 2) {
    const x = ring[i], y = ring[i + 1], previous = vertices.at(-1);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (!previous || Math.hypot(previous[0] - x, previous[1] - y) > 0.02) vertices.push([x, y]);
  }
  if (vertices.length > 2 && Math.hypot(vertices.at(-1)[0] - vertices[0][0],
    vertices.at(-1)[1] - vertices[0][1]) < 0.02) vertices.pop();
  let twiceArea = 0, cx = 0, cy = 0;
  const [ox, oy] = vertices[0];
  for (let i = 0; i < vertices.length; i++) {
    const [xa, ya] = vertices[i], [xb, yb] = vertices[(i + 1) % vertices.length];
    const weight = cross(xa - ox, ya - oy, xb - ox, yb - oy);
    twiceArea += weight;
    cx += (xa + xb - 2 * ox) * weight;
    cy += (ya + yb - 2 * oy) * weight;
  }
  if (Math.abs(twiceArea) < 0.3) return null;
  if (twiceArea < 0) vertices.reverse();
  return { vertices, area: Math.abs(twiceArea) * 0.5,
    x: ox + cx / (3 * twiceArea), y: oy + cy / (3 * twiceArea) };
}

const CELL = 32;

/** Index only the pedestrian and road corridors that can reach a portal. */
export function roadIndex(roads) {
  const cells = new Map();
  for (const { pts, z, cls, width, flags, layer } of roads) {
    if (cls < ROAD.MOTORWAY || cls > ROAD.LINK || flags & (RF.TUNNEL | RF.BRIDGE) || layer || !pts) continue;
    for (let i = 2; i + 1 < pts.length; i += 2) {
      const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1];
      const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
      if (!Number.isFinite(length) || length < 0.05 || length > 4000) continue;
      const segment = { ax, ay, dx, dy, length, az: z?.[i / 2 - 1], bz: z?.[i / 2],
        width: clamp(Number.isFinite(width) ? width : 2, 1, 12) };
      for (let j = Math.floor(Math.min(ay, by) / CELL); j <= Math.floor(Math.max(ay, by) / CELL); j++) {
        for (let k = Math.floor(Math.min(ax, bx) / CELL); k <= Math.floor(Math.max(ax, bx) / CELL); k++) {
          const key = `${k}/${j}`;
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push(segment);
        }
      }
    }
  }
  return {
    query(x0, y0, x1, y1) {
      const items = new Set();
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++) {
        for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) {
          for (const item of cells.get(`${i}/${j}`) ?? []) items.add(item);
        }
      }
      return items;
    },
  };
}

function nearestStreet(face, roads) {
  let nearest = 45;
  for (const road of roads.query(face.x - 45, face.y - 45, face.x + 45, face.y + 45)) {
    const t = clamp(dot(face.x - road.ax, face.y - road.ay, road.dx, road.dy) / road.length ** 2, 0, 1);
    const dx = road.ax + t * road.dx - face.x, dy = road.ay + t * road.dy - face.y;
    const ahead = dot(dx, dy, face.nx, face.ny);
    if (ahead < 0.25) continue;
    const lateral = Math.abs(dot(dx, dy, face.tx, face.ty));
    nearest = Math.min(nearest, Math.max(0, ahead - road.width * 0.5) + lateral * 1.4);
  }
  return nearest;
}

/** Pick an exposed footprint edge, preferring nave ends in elongated plans. */
export function findFacade(ring, roads = roadIndex([]), plaza, towerFootprints = []) {
  const shape = footprint(ring);
  if (!shape) return null;
  const { vertices } = shape;
  const edges = [];
  let cos = 0, sin = 0;
  for (let i = 0; i < vertices.length; i++) {
    const [ax, ay] = vertices[i], [bx, by] = vertices[(i + 1) % vertices.length];
    const length = Math.hypot(bx - ax, by - ay);
    if (!(length > 0.02)) continue;
    const tx = (bx - ax) / length, ty = (by - ay) / length;
    const angle = 4 * Math.atan2(ty, tx);
    cos += length * Math.cos(angle);
    sin += length * Math.sin(angle);
    edges.push({ ...frame((ax + bx) / 2, (ay + by) / 2, tx, ty), width: length });
  }
  const bearing = Math.atan2(sin, cos) / 4;
  const u = [Math.cos(bearing), Math.sin(bearing)], v = [-u[1], u[0]];
  const span = ([x, y]) => {
    let min = Infinity, max = -Infinity;
    for (const p of vertices) {
      const d = dot(p[0] - shape.x, p[1] - shape.y, x, y);
      min = Math.min(min, d);
      max = Math.max(max, d);
    }
    return max - min;
  };
  const us = span(u), vs = span(v), longAxis = us > vs ? u : v;
  const depth = Math.max(us, vs), naveWidth = Math.min(us, vs);
  let best, bestScore = Infinity;
  for (const face of edges) {
    if (face.width < Math.min(naveWidth * 0.35, 2)) continue;
    let inset = 0;
    for (const [x, y] of vertices) {
      inset = Math.max(inset, dot(x - face.x, y - face.y, face.nx, face.ny));
    }
    const axisFit = Math.abs(dot(face.nx, face.ny, ...longAxis));
    const navePenalty = depth / Math.max(naveWidth, 0.1) > 1.28 ? (1 - axisFit) * 48 : 0;
    const widthPenalty = Math.max(0, 1 - face.width / naveWidth) * 12;
    const square = plaza && [4, 8, 12].some(d => plaza(face.x + d * face.nx, face.y + d * face.ny));
    const towers = [];
    if (face.width >= 6) {
      for (const other of towerFootprints) {
        const x = other.x - face.x, y = other.y - face.y;
        const u = dot(x, y, face.tx, face.ty), v = dot(x, y, face.nx, face.ny);
        if (v >= -2 && v < 3.8 && Math.abs(Math.abs(u) - face.width * 0.5) <= 2.2) {
          towers[u < 0 ? 0 : 1] = { u, v, width: Math.sqrt(other.area) };
        }
      }
    }
    const paired = Boolean(towers[0] && towers[1]);
    const street = nearestStreet(face, roads);
    const score = (square ? Math.min(street, 1.8) : street) + inset * 1.8 + navePenalty + widthPenalty
      - (paired ? 55 : 0)
      + face.nx * 0.14 - face.ny * 0.04;
    if (score < bestScore) {
      bestScore = score;
      best = { ...face, depth, naveWidth, shape, towers: paired ? towers : [] };
    }
  }
  return best ?? null;
}

export function crossing(ax, ay, dx, dy, road) {
  const det = cross(dx, dy, road.dx, road.dy);
  const sine = Math.abs(det) / (Math.hypot(dx, dy) * road.length);
  if (!(sine >= 0.38)) return null;
  const ox = road.ax - ax, oy = road.ay - ay;
  const t = cross(ox, oy, road.dx, road.dy) / det;
  const u = cross(ox, oy, dx, dy) / det;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return { t: clamp(t, 0, 1), sine, elevation: road.az + (road.bz - road.az) * u };
}
