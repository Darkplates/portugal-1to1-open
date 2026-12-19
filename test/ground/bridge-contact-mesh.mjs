import { readFileSync, writeFileSync } from 'node:fs';
import { ROAD } from '../../shared/enums.js';
import { buildRoads, ROAD_LIFT } from '../../client/ground/roads.js';
import { waterfrontDecks } from '../../client/ground/decks.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { roadKind, roadWidth, SURFACE_KEY } from '../../client/ground/styles.js';
import { bridgeForLine } from '../../client/landmarks/bridge-decks.js';
import { readBridgeTile } from './bridge-contact-screen.mjs';

const paving = new Set(['gnd.asphalt', 'gnd.concrete', 'gnd.wood', ...Object.values(SURFACE_KEY)]);
const grid = 16;
const pitch = 131072;

// Test vertical rays against the actual triangle indices, using a local
// height band to reject independently stacked ways. Footprints come from
// each candidate's own baked segment and tested cross-section.
export function bridgeRays(meshes, probes, limit = 2) {
  const bins = new Map();
  for (const point of probes) {
    const key = Math.floor(point.y / grid) * pitch + Math.floor(point.x / grid);
    if (!bins.has(key)) bins.set(key, []);
    bins.get(key).push(point);
  }
  for (const mesh of meshes) {
    const { key, positions: p, indices } = mesh;
    const rail = key === 'gnd.rail';
    if (!rail && !paving.has(key)) continue;
    for (let i = 0; i < indices.length; i += 3) {
      const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
      const x = p[a], y = -p[a + 2], dx = p[b] - x, dy = -p[b + 2] - y, ex = p[c] - x, ey = -p[c + 2] - y;
      const minX = Math.min(x, p[b], p[c]), maxX = Math.max(x, p[b], p[c]);
      const minY = Math.min(y, -p[b + 2], -p[c + 2]), maxY = Math.max(y, -p[b + 2], -p[c + 2]);
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-8) continue;
      const i0 = Math.floor((minX - 0.001) / grid), i1 = Math.floor((maxX + 0.001) / grid);
      const j0 = Math.floor((minY - 0.001) / grid), j1 = Math.floor((maxY + 0.001) / grid);
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        for (const point of bins.get(j * pitch + k) ?? []) {
          if (point.rail !== rail || point.x < minX - 0.001 || point.x > maxX + 0.001 ||
              point.y < minY - 0.001 || point.y > maxY + 0.001) continue;
          const localX = point.x - x, localY = point.y - y;
          const u = (localX * ey - localY * ex) / det, v = (dx * localY - dy * localX) / det;
          if (u < -1e-5 || v < -1e-5 || u + v > 1 + 1e-5) continue;
          const h = p[a + 1] + (p[b + 1] - p[a + 1]) * u + (p[c + 1] - p[a + 1]) * v;
          const error = Math.abs(h - point.expected);
          if (error <= limit && error < (point.error ?? Infinity)) Object.assign(point, { h, error });
        }
      }
    }
  }
}

function bridgeProbes(tile, source) {
  const contact = waterfrontDecks(tile).roads.get(source) ?? profiledBridgeRoad(tile, source)?.road ?? source;
  const kind = roadKind(source);
  const width = roadWidth(source, kind), rail = kind === 'rail' || kind === 'tram';
  const offsets = rail ? [-width * 0.5, width * 0.5] : [-width * 0.29, 0, width * 0.29];
  const lift = kind === 'rail' ? 0.175 : kind === 'tram' ? 0.068 : ROAD_LIFT;
  const points = [];
  for (let i = 1; i < contact.z.length; i++) {
    const { pts, z } = contact, a = i * 2 - 2, b = i * 2;
    const dx = pts[b] - pts[a], dy = pts[b + 1] - pts[a + 1], span = Math.hypot(dx, dy);
    if (span < 0.02) continue;
    const divisions = Math.ceil(span / 4);
    for (let j = 0; j < divisions; j++) {
      const t = (j + 0.5) / divisions;
      const e = pts[a] + dx * t, n = pts[a + 1] + dy * t, expected = z[i - 1] + (z[i] - z[i - 1]) * t + lift;
      for (const across of offsets) {
        const x = e - dy * across / span, y = n + dx * across / span;
        if (x >= 0.12 && y >= 0.12 && x <= tile.size - 0.12 && y <= tile.size - 0.12) points.push({ x, y, expected, rail });
      }
    }
  }
  return points;
}

export function measureBridgeMeshes(screen, root, progress = () => {}) {
  const ofTile = new Map(), rows = [];
  const seamTiles = new Map(), seamProbes = [];
  function record(row, p, location) {
    const { mesh } = row;
    mesh.tested++;
    if (p.error === undefined) {
      mesh.unsupported++;
      mesh.holes.push(location);
    } else {
      if (p.error > 0.3) mesh.offsets.push({ m: p.error, h: p.h, ...location });
      if (p.error > mesh.max.m) mesh.max = { m: p.error, h: p.h, ...location };
    }
  }
  for (const row of screen.rows) {
    if (row.lengthOnDisk <= 60 || !(row.clearance.m > 4 || row.landmark)) continue;
    const mesh = { tested: 0, unsupported: 0, max: { m: 0 }, holes: [], offsets: [] };
    const record = { ...row, mesh };
    rows.push(record);
    for (const key of row.tiles) {
      if (!ofTile.has(key)) ofTile.set(key, new Map());
      ofTile.get(key).set(row.id, record);
    }
  }
  let processed = 0;
  for (const [key, ways] of ofTile) {
    const tile = readBridgeTile(root, key);
    if (!tile) throw new Error('Missing previously surveyed tile ' + key);
    const byWay = [];
    const probes = [];
    for (const source of tile.roads) {
      const row = ways.get(source.id);
      if (!row) continue;
      // These replacement meshes own their pavement. Test mounted models in
      // the landmark pass, where their mask and datum are known.
      if (bridgeForLine(tile.zone, source.id)?.modelSurface) continue;
      const points = bridgeProbes(tile, source);
      byWay.push({ row, points });
      for (const p of points) probes.push(p);
    }
    if (probes.length) bridgeRays(buildRoads(tile, { level: 0, detail: 1, quality: 'high' }), probes);
    for (const { row, points } of byWay) for (const p of points) {
      const location = { key, e: tile.originX + p.x, n: tile.originY + p.y, expected: p.expected };
      const dx = p.x < 9 ? -1 : p.x > tile.size - 9 ? 1 : 0;
      const dy = p.y < 9 ? -1 : p.y > tile.size - 9 ? 1 : 0;
      if (!(dx || dy) || p.error <= 0.3) {
        record(row, p, location);
        continue;
      }
      const pending = { row, p, location };
      seamProbes.push(pending);
      for (const [a, b] of [[dx, 0], [0, dy], [dx, dy]]) {
        if (!(a || b)) continue;
        const key = `${tile.zone}/${tile.x + a}/${tile.y + b}`;
        if (!seamTiles.has(key)) seamTiles.set(key, new Set());
        seamTiles.get(key).add(pending);
      }
    }
    if (++processed % 100 === 0) progress({ processed, total: ofTile.size });
  }
  for (const [key, pending] of seamTiles) {
    const tile = readBridgeTile(root, key);
    if (!tile) continue;
    const lines = new Set(tile.roads.map(road => road.id));
    const probes = [];
    for (const { row, p, location } of pending) {
      if (!lines.has(row.id)) continue;
      // Bridge strips can extend from the owning tile over the boundary.
      probes.push({ from: p, rail: p.rail, expected: p.expected,
        x: location.e - tile.originX, y: location.n - tile.originY });
    }
    if (!probes.length) continue;
    bridgeRays(buildRoads(tile, { level: 0, detail: 1, quality: 'high' }), probes);
    for (const { from, h, error } of probes) if (error < (from.error ?? Infinity)) Object.assign(from, { h, error });
  }
  for (const { row, p, location } of seamProbes) record(row, p, location);
  const endMeshes = new Map();
  for (const row of rows) {
    const point = row.float;
    if (!(point.m > 0.3) || row.landmark || !(row.cls <= ROAD.SERVICE || row.cls === ROAD.LINK)) continue;
    const { e, n, de, dn, h, key } = point;
    const rays = [-0.75, 0.75].map(offset => ({ e: e + de * offset, n: n + dn * offset,
      expected: h + ROAD_LIFT, rail: false }));
    const origin = readBridgeTile(root, key);
    for (const ray of rays) {
      const rx = Math.floor(ray.e / origin.size), ry = Math.floor(ray.n / origin.size);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = rx + dx, y = ry + dy;
        if (ray.e < x * origin.size - 8 || ray.e > (x + 1) * origin.size + 8 ||
            ray.n < y * origin.size - 8 || ray.n > (y + 1) * origin.size + 8) continue;
        const at = `${row.zone}/${x}/${y}`;
        if (!endMeshes.has(at)) {
          const tile = readBridgeTile(root, at);
          endMeshes.set(at, tile ? buildRoads(tile, { level: 0, detail: 1, quality: 'high' }) : []);
        }
        const probe = { ...ray, x: ray.e - x * origin.size, y: ray.n - y * origin.size };
        bridgeRays(endMeshes.get(at), [probe], 0.3);
        if (probe.error < (ray.error ?? Infinity)) ray.error = probe.error;
      }
    }
    // Both sides of the actual tile boundary were searched. A running
    // triangle was present on the deck side and no continuation at its grade
    // was present immediately beyond the elevated terminal.
    if (rays[0].error !== undefined && rays[1].error === undefined) row.confirmedFloat = point;
  }
  return { tiles: ofTile.size, rows };
}

if (import.meta.main) {
  const [input, output, root = 'data/tiles-v10'] = process.argv.slice(2);
  const screen = JSON.parse(readFileSync(input, 'utf8'));
  const result = measureBridgeMeshes(screen, root, row => console.log(JSON.stringify(row)));
  writeFileSync(output, JSON.stringify(result));
  console.log({ tiles: result.tiles, ways: result.rows.length,
    probes: result.rows.reduce((n, r) => n + r.mesh.tested, 0) });
}
