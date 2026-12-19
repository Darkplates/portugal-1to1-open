import { lakeShoreDistance, lakesForTile } from '../ocean/lake-mesh.js';
import { MeshBatch } from './buffers.js';
import { triangulateRings } from './polygons.js';
import { SOLAR_KEY, SOLAR_ROW } from './solar-tags.js';
import { terrainSampler, tileSize } from './terrain.js';
import { waterFootprint } from './water-footprint.js';

export const SOLAR_TILT = 25 * Math.PI / 180;
const SLOPE = Math.tan(SOLAR_TILT);
const NORMAL_Y = Math.cos(SOLAR_TILT), NORMAL_Z = Math.sin(SOLAR_TILT);

function clip(polygon, axis, limit, sign) {
  const result = [];
  let a = polygon.at(-1), da = (a[axis] - limit) * sign;
  for (const b of polygon) {
    const db = (b[axis] - limit) * sign;
    if (da * db < 0) {
      const t = da / (da - db);
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      p[axis] = limit;
      result.push(p);
    }
    if (db <= 0) result.push(b);
    a = b;
    da = db;
  }
  return result;
}

function bounds(polygon, axis, lower, upper) {
  const above = clip(polygon, axis, lower, -1);
  return above.length >= 3 ? clip(above, axis, upper, 1) : [];
}

function distance2(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
}

function surfaceHeight(tile, polygon) {
  const [a, b, c] = polygon;
  const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3;
  const e = (tile.originX ?? 0) + x, n = (tile.originY ?? 0) + y;
  for (const lake of lakesForTile(tile)) {
    if (lakeShoreDistance(lake, e, n, 2) > 0) return lake.height;
  }
  return waterFootprint(tile)?.level(x, y);
}

export function buildSolarMeshes(tile, sites, level, ground) {
  if (!sites.length) return [];
  const size = tileSize(tile);
  ground ??= terrainSampler(tile);
  const batch = new MeshBatch(tile);
  const writer = batch.get(SOLAR_KEY);
  for (const site of sites) {
    const { points, indices } = triangulateRings(site.rings);
    const { floating, anchor, eastAnchor } = site;
    const pitch = floating ? SOLAR_ROW.floatPitch : SOLAR_ROW.landPitch;
    const width = floating ? SOLAR_ROW.floatWidth : SOLAR_ROW.landWidth;
    // Narrow standalone generators already map the physical strip itself.
    const mappedStrip = site.generator && site.north - site.south <= 3.8;
    let datum, rowStart;
    for (let i = 0; i < indices.length; i += 3) {
      const triangle = indices.slice(i, i + 3).map(index => points[index]);
      const eastWest = bounds(triangle, 0, 0, size);
      if (eastWest.length < 3) continue;
      const patch = bounds(eastWest, 1, 0, size);
      if (patch.length < 3) continue;
      if (floating) {
        datum ??= surfaceHeight(tile, patch) ?? -Infinity;
        if (!Number.isFinite(datum)) continue;
      }
      if (level > 0 || mappedStrip) {
        rowStart = anchor;
        fan(patch);
        continue;
      }
      const south = Math.min(...patch.map(point => point[1]));
      const north = Math.max(...patch.map(point => point[1]));
      const first = Math.floor((south - anchor) / pitch);
      for (let row = first; anchor + row * pitch < north; row++) {
        rowStart = anchor + row * pitch;
        const strip = bounds(patch, 1, rowStart, rowStart + width);
        if (strip.length < 3) continue;
        if (floating) {
          fan(strip);
          const float = bounds(strip, 1, rowStart + 0.04, rowStart + 0.36);
          if (float.length >= 3) pontoon(float);
        }
        else {
          // Splitting the long axis directly avoids recursively subdividing
          // thin triangles along the original footprint diagonal.
          const west = Math.min(...strip.map(point => point[0]));
          const east = Math.max(...strip.map(point => point[0]));
          const span = 16;
          for (let x = Math.floor(west / span) * span; x < east; x += span) fan(bounds(strip, 0, x, x + span));
        }
      }
    }

    function vertex([x, y]) {
      const top = floating ? datum + 0.21 : ground(x, y) + 0.72;
      const rise = level === 0 || mappedStrip ? (y - rowStart) * SLOPE : width * SLOPE * 0.5;
      const mode = level === 0 || mappedStrip ? 0 : floating ? 2 : 1;
      return writer.vertex(x, y, top + rise, 0, NORMAL_Y, NORMAL_Z, x - eastAnchor, y - anchor, mode);
    }

    function fan(polygon) {
      for (let i = 2; i < polygon.length; i++) triangle(polygon[0], polygon[i - 1], polygon[i]);
    }

    function pontoon(polygon) {
      const top = polygon.map(([x, y]) => writer.vertex(x, y, datum + 0.23, 0, 1, 0, 0, 0, 3));
      for (let i = 2; i < top.length; i++) writer.triangle(top[0], top[i - 1], top[i]);
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const [ax, ay] = polygon[j], [bx, by] = polygon[i];
        const length = Math.abs(bx - ax);
        // Only skirt the two longitudinal sides, never a triangulation or tile seam.
        if (length <= 1e-5 || ay !== by ||
            (ay !== rowStart + 0.04 && ay !== rowStart + 0.36)) continue;
        const nz = Math.sign(bx - ax);
        const a = writer.vertex(ax, ay, datum + 0.23, 0, 0, nz, 0, 0, 3);
        const b = writer.vertex(bx, by, datum + 0.23, 0, 0, nz, 0, 0, 3);
        const c = writer.vertex(bx, by, datum - 0.03, 0, 0, nz, 0, 0, 3);
        const d = writer.vertex(ax, ay, datum - 0.03, 0, 0, nz, 0, 0, 3);
        writer.quad(a, d, c, b);
      }
    }

    function triangle(a, b, c) {
      if (((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) <= 1e-7) return;
      if (!floating && (level > 0 || mappedStrip)) {
        const ab = distance2(a, b), bc = distance2(b, c), ca = distance2(c, a);
        const limit = level === 0 ? 12 : level === 1 ? 32 : 64;
        if (Math.max(ab, bc, ca) > limit ** 2) {
          if (bc > ab && bc >= ca) [a, b, c] = [b, c, a];
          else if (ca > ab && ca > bc) [a, b, c] = [c, a, b];
          const middle = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
          triangle(a, middle, c);
          triangle(middle, b, c);
          return;
        }
      }
      writer.triangle(vertex(a), vertex(b), vertex(c));
    }
  }
  return batch.finish();
}
