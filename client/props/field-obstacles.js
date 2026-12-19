import { LC, RF, ROAD } from '../../shared/enums.js';
import { offsetPolyline } from '../ground/lines.js';
import { hasSidewalk, roadKind, roadWidth } from '../ground/styles.js';

const traversable = cls => cls >= ROAD.MOTORWAY && cls <= ROAD.LINK;
const mappedBarrier = line => line.cls === ROAD.WALL || line.cls === ROAD.CITY_WALL || line.barrier === 'hedge';
const ruralRoad = ({ cls, flags }) => cls >= ROAD.PRIMARY && cls <= ROAD.UNCLASSIFIED &&
  !(flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE | RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT));
const bakedWidth = ({ width }) => Number.isFinite(width) && width > 0 ? width : 4;
export const VERGE_WIDTH = 1.8;
export const VERGE_STEP = 0.25;
const VERGE_SETBACK = 1.23;
const vergeCover = lc => lc === LC.GRASS || lc === LC.FARMLAND || lc === LC.DEFAULT || lc === LC.SCRUB;

function roadCorners(line, halfWidth) {
  const maxOffset = halfWidth + (hasSidewalk(line, 1) || hasSidewalk(line, -1) ? 1.6 : 0);
  const { sections } = offsetPolyline(line.pts, line.z, maxOffset);
  const extra = new Map();
  for (const { x, y, lx, ly, rx, ry } of sections) {
    const excess = halfWidth * (Math.max(Math.hypot(lx, ly), Math.hypot(rx, ry)) - 1);
    if (excess < 0.001) continue;
    const key = `${x},${y}`;
    extra.set(key, Math.max(extra.get(key) ?? 0, excess));
  }
  return extra;
}

function rasterBox(n, step, x0, y0, x1, y1, visit) {
  const firstX = Math.max(0, Math.floor(x0 / step)), lastX = Math.min(n - 1, Math.floor(x1 / step));
  const firstY = Math.max(0, Math.floor(y0 / step)), lastY = Math.min(n - 1, Math.floor(y1 / step));
  for (let j = firstY; j <= lastY; j++) {
    for (let i = firstX; i <= lastX; i++) visit(j * n + i, (i + 0.5) * step, (j + 0.5) * step);
  }
}

function rasterLine(mask, n, step, x, y, u, v, radius) {
  const dx = u - x, dy = v - y, d2 = dx * dx + dy * dy;
  const reach = radius + step * Math.SQRT1_2;
  const reach2 = reach ** 2;
  rasterBox(n, step, Math.min(x, u) - reach, Math.min(y, v) - reach,
    Math.max(x, u) + reach, Math.max(y, v) + reach, (i, a, b) => {
      if (mask[i]) return;
      const t = Math.max(0, Math.min(1, ((a - x) * dx + (b - y) * dy) / d2));
      if ((a - x - t * dx) ** 2 + (b - y - t * dy) ** 2 <= reach2) mask[i] = 1;
    });
}

export function fieldObstacles(tile, size, n, sampleStep, accessRadius, roadside) {
  const blocked = new Uint8Array(n * n);
  const step = size / n, clearance = 1.4 + sampleStep / 2;
  const accessN = Math.ceil(size / 32), accessStep = size / accessN;
  const access = accessRadius ? new Uint8Array(accessN * accessN) : undefined;
  const village = roadside ? new Uint8Array(n * n) : undefined;
  const vergeN = Math.ceil(size / 16), vergeStep = size / vergeN;
  const vergeBins = roadside ? new Array(vergeN ** 2) : undefined;
  for (const { ring } of tile.buildings ?? []) {
    if (!ring?.length) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      minX = Math.min(minX, ring[i]); maxX = Math.max(maxX, ring[i]);
      minY = Math.min(minY, ring[i + 1]); maxY = Math.max(maxY, ring[i + 1]);
    }
    rasterBox(n, step, minX - clearance, minY - clearance, maxX + clearance, maxY + clearance,
      i => { blocked[i] = 1; });
    if (village) rasterBox(n, step, minX - 18, minY - 18, maxX + 18, maxY + 18,
      i => { village[i] = 1; });
  }
  const bearings = [];
  for (const line of [...(tile.roads ?? []), ...(tile.barriers ?? [])]) {
    const { pts, flags, cls } = line;
    if (!pts || flags & RF.TUNNEL) continue;
    const barrier = mappedBarrier(line);
    const road = traversable(cls);
    if (!barrier && !road && !(cls >= ROAD.RAIL && cls <= ROAD.DRAIN)) continue;
    const width = road ? bakedWidth(line) : Number.isFinite(line.width) && line.width > 0 ? line.width : 1;
    const verge = road && flags & (RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT) ? 2 : 0;
    const pavedHalf = vergeBins && !barrier ? roadWidth(line, roadKind(line)) / 2 : width / 2;
    const corners = vergeBins && road ? roadCorners(line, pavedHalf) : undefined;
    for (let i = 2; i < pts.length; i += 2) {
      const x = pts[i - 2], y = pts[i - 1], u = pts[i], v = pts[i + 1];
      if (![x, y, u, v].every(Number.isFinite) || (x === u && y === v)) continue;
      if (vergeBins) {
        const radius = pavedHalf + verge + (barrier ? 1.5 : 0);
        // A capsule using the larger endpoint extent covers the mitered
        // carriageway between the two corners, even on the outside of a bend.
        const excess = corners?.size ? Math.max(corners.get(`${x},${y}`) ?? 0, corners.get(`${u},${v}`) ?? 0) : 0;
        const reach = radius + excess + 1.5;
        const dx = u - x, dy = v - y;
        const segment = { x, y, dx, dy, invLength2: 1 / (dx * dx + dy * dy), radius, excess, rural: ruralRoad(line) };
        rasterBox(vergeN, vergeStep, Math.min(x, u) - reach, Math.min(y, v) - reach,
          Math.max(x, u) + reach, Math.max(y, v) + reach, index => { (vergeBins[index] ??= []).push(segment); });
      }
      rasterLine(blocked, n, step, x, y, u, v, width / 2 + clearance + verge + (barrier ? 1.5 : 0));
      if (barrier || road && !(flags & (RF.BRIDGE | RF.AREA_EDGE))) {
        bearings.push([x, y, u, v, barrier ? 1.5 : 1]);
        if (access && road) rasterLine(access, accessN, accessStep, x, y, u, v,
          ruralRoad(line) ? accessRadius : 125);
      }
    }
  }
  function nearAccess(x, y) {
    return access?.[Math.min(accessN - 1, Math.floor(y / accessStep)) * accessN +
      Math.min(accessN - 1, Math.floor(x / accessStep))] === 1;
  }
  function clearVerge(x, y) {
    if (!vergeBins || x < 2.5 || y < 2.5 || x > size - 2.5 || y > size - 2.5) return false;
    const index = Math.floor(y / step) * n + Math.floor(x / step);
    if (village[index]) return false;
    const segments = vergeBins[Math.floor(y / vergeStep) * vergeN + Math.floor(x / vergeStep)];
    if (!segments) return false;
    let setback = Infinity, outwardX = 0, outwardY = 0;
    for (const { x: a, y: b, dx, dy, invLength2, radius, excess, rural } of segments) {
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) * invLength2));
      const east = x - a - t * dx, north = y - b - t * dy;
      const distance = Math.hypot(east, north), gap = distance - radius;
      // The sampling margin also protects the footprint between samples.
      if (gap < excess + VERGE_WIDTH / 2 + VERGE_STEP / 2 + 0.01) return false;
      if (rural && gap < setback) {
        setback = gap;
        outwardX = east / distance;
        outwardY = north / distance;
      }
    }
    if (setback > 1.5 - VERGE_STEP / 2) return false;
    const { cls } = tile.landcover;
    if (cls[index] === LC.ROAD_SURFACE) {
      // The 4 m raster can label part of the verge as road. Accept it only
      // with rural cover immediately landward of the actual carriageway.
      const col = Math.floor(x / step + outwardX), row = Math.floor(y / step + outwardY);
      if (col < 0 || col >= n || row < 0 || row >= n || !vergeCover(cls[row * n + col])) return false;
    } else if (!vergeCover(cls[index])) return false;
    const villageClearance = 8 + VERGE_STEP / 2;
    const left = Math.max(0, Math.floor((x - villageClearance) / step));
    const right = Math.min(n - 1, Math.floor((x + villageClearance) / step));
    const bottom = Math.max(0, Math.floor((y - villageClearance) / step));
    const top = Math.min(n - 1, Math.floor((y + villageClearance) / step));
    for (let row = bottom; row <= top; row++) for (let col = left; col <= right; col++) {
      const lc = cls[row * n + col];
      if (lc === LC.RESIDENTIAL || lc === LC.BUILTUP || lc === LC.PLAZA || lc === LC.INDUSTRIAL) return false;
    }
    return true;
  }
  return { blocked, bearings, nearAccess, clearVerge };
}

// Offset consecutive centreline segments with a shared, capped join at each
// bend. Breaks and clipped tile edges are handled by the verge validator.
export function visitRoadVerges(roads, visit) {
  for (const road of roads) {
    const input = road.pts;
    if (!ruralRoad(road) || !input || input.length < 4 || input.length % 2 || !input.every(Number.isFinite)) continue;
    const pts = [input[0], input[1]];
    for (let i = 2; i < input.length; i += 2) {
      if (pts.at(-2) !== input[i] || pts.at(-1) !== input[i + 1]) pts.push(input[i], input[i + 1]);
    }
    const offset = roadWidth(road, 'road') / 2 + VERGE_SETBACK;
    const normals = [];
    for (let i = 2; i < pts.length; i += 2) {
      const dx = pts[i] - pts[i - 2], dy = pts[i + 1] - pts[i - 1];
      const length = Math.hypot(dx, dy);
      normals.push(length > 0 ? [-dy / length, dx / length] : [0, 0]);
    }
    for (const side of [-1, 1]) {
      let a;
      for (let i = 0; i <= normals.length; i++) {
        const [u, v] = normals[Math.max(0, i - 1)], [x, y] = normals[Math.min(i, normals.length - 1)];
        const reach = side * offset / Math.max(1.35, 1 + u * x + v * y);
        const b = [pts[i * 2] + (u + x) * reach, pts[i * 2 + 1] + (v + y) * reach];
        if (a) visit([a[0], a[1], b[0], b[1]]);
        a = b;
      }
    }
  }
}

export function hardFieldCover(lc) {
  return lc === LC.SEA || lc === LC.WATER || lc === LC.ROAD_SURFACE || lc === LC.BUILTUP ||
    lc === LC.RESIDENTIAL || lc === LC.RAILWAY || lc === LC.PLAZA || lc === LC.INDUSTRIAL ||
    lc === LC.AIRPORT || lc === LC.WETLAND;
}
