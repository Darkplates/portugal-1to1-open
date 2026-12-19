import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD, RF, TILE_SIZE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { clipLine } from '../../pipeline/bake/geometry.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { gradeCorridorTerrain } from '../../client/ground/bridge-corridor-terrain.js';
import { bridgeForLine } from '../../client/landmarks/bridge-decks.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';

const size = TILE_SIZE[0];
const tileKey = (zone, e, n) => `${zone}/${Math.floor(e / size)}/${Math.floor(n / size)}`;

export function readBridgeTile(root, key) {
  const [zone, x, y] = key.split('/');
  try { return decodeTile(gunzipSync(readFileSync(`${root}/${zone}/0/${x}/${y}.bin.gz`))); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

export function tilesForBridge(zone, pts) {
  const tiles = new Set();
  for (let i = 1; i < pts.length; i++) {
    const [ex, ny] = pts[i - 1], [e, n] = pts[i];
    for (let x = Math.floor(Math.min(ex, e) / size); x <= Math.floor(Math.max(ex, e) / size); x++) {
      for (let y = Math.floor(Math.min(ny, n) / size); y <= Math.floor(Math.max(ny, n) / size); y++) {
        const box = { minX: x * size, minY: y * size, maxX: (x + 1) * size, maxY: (y + 1) * size };
        if (clipLine([pts[i - 1], pts[i]], box).length) tiles.add(`${zone}/${x}/${y}`);
      }
    }
  }
  return tiles;
}

function contains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = ring[i + 1], b = ring[j + 1];
    if ((a > y) !== (b > y) && x < ring[i] + (ring[j] - ring[i]) * (y - a) / (b - a)) inside = !inside;
  }
  return inside;
}

export function surfaceBelow(tile, terrain = terrainSampler(tile)) {
  const water = tile.areas.filter(area => area.cls === AREA.WATER && Number.isFinite(area.z));
  const { n, cls } = tile.landcover;
  const cell = v => Math.max(0, Math.min(n - 1, Math.floor(v * n / size)));
  return (x, y) => {
    const ground = terrain(x, y), cover = cls[cell(y) * n + cell(x)];
    let surface = cover === LC.SEA ? Math.max(0, ground) : ground;
    let wet = cover === LC.SEA || cover === LC.WATER;
    for (const { rings, z } of water) {
      const [shell, ...holes] = rings;
      if (contains(shell, x, y) && !holes.some(ring => contains(ring, x, y))) {
        surface = Math.max(surface, z);
        wet = true;
      }
    }
    return { ground, surface, wet };
  };
}

function isRail(road) { return road.cls >= ROAD.RAIL && road.cls <= ROAD.SUBWAY; }

function approach(tile, bridge, e, n, de, dn, mounted) {
  const x = e - tile.originX, y = n - tile.originY;
  let best;
  for (const source of tile.roads) {
    if (source.id === bridge.id || source.cls > ROAD.SUBWAY || isRail(source) !== isRail(bridge) || source.flags & RF.TUNNEL) continue;
    const road = (mounted && profiledBridgeRoad(tile, source)?.road) || source;
    for (let i = 0; i < road.z.length; i++) {
      const distance = Math.hypot(road.pts[2 * i] - x, road.pts[2 * i + 1] - y);
      if (distance > 0.035) continue;
      for (const next of [i - 1, i + 1]) {
        if (next < 0 || next >= road.z.length) continue;
        const dx = road.pts[2 * next] - x, dy = road.pts[2 * next + 1] - y;
        const span = Math.hypot(dx, dy), alignment = (dx * de + dy * dn) / span;
        if (span < 0.04 || alignment < 0.7) continue;
        // A shared centimetre node and a forward continuation must agree.
        // Crossings elsewhere on the deck never participate in this query.
        const candidate = { id: road.id, h: road.z[i], layer: road.layer, alignment,
          sameClass: road.cls === bridge.cls, continuesBridge: Boolean(road.flags & RF.BRIDGE) };
        if (!best || (candidate.sameClass && !best.sameClass) ||
            candidate.sameClass === best.sameClass && alignment > best.alignment) best = candidate;
      }
    }
  }
  return best;
}

function metersToEnd(way, e, n) {
  return Math.min(Math.hypot(way.pts[0][0] - e, way.pts[0][1] - n),
    Math.hypot(way.pts.at(-1)[0] - e, way.pts.at(-1)[1] - n));
}

export function screenBridges(inventory, root, progress = () => {}, mounted = false) {
  const ofTile = new Map(), stats = new Map();
  for (const way of inventory.ways) {
    const keys = tilesForBridge(way.zone, way.pts);
    const { zone, id, name, length, highway, railway } = way;
    const row = { zone, id, name, length, highway, railway, tiles: [], lengthOnDisk: 0, samples: 0,
      clearance: { m: -Infinity }, sink: { m: 0 }, float: { m: 0 }, step: { m: 0 }, spike: { m: 0 }, joins: [],
      buriedSamples: [], steepSegments: [], detachedEnds: [], steppedEnds: [],
      landmark: bridgeForLine(zone, id)?.bridge.landmark };
    stats.set(`${zone}/${id}`, row);
    for (const key of keys) {
      if (!ofTile.has(key)) ofTile.set(key, new Map());
      ofTile.get(key).set(id, way);
    }
  }
  const endpoints = new Map();
  const disk = { requested: ofTile.size, read: 0, missing: 0, matchedFragments: 0 };
  for (const [key, ways] of ofTile) {
    const tile = readBridgeTile(root, key);
    if (!tile) { disk.missing++; continue; }
    disk.read++;
    const below = surfaceBelow(tile, terrainSampler(mounted ? gradeCorridorTerrain(tile) : tile));
    for (const bridge of tile.roads) {
      const way = ways.get(bridge.id);
      if (!way || !(bridge.flags & RF.BRIDGE) || bridge.flags & RF.TUNNEL) continue;
      const row = stats.get(`${tile.zone}/${bridge.id}`);
      row.cls ??= bridge.cls;
      if (row.tiles.at(-1) !== key) row.tiles.push(key);
      disk.matchedFragments++;
      const { pts, z } = (mounted && profiledBridgeRoad(tile, bridge)?.road) || bridge;
      function record(i, t, dx, dy) {
        const x = pts[2 * i] + dx * t, y = pts[2 * i + 1] + dy * t;
        const e = tile.originX + x, n = tile.originY + y, h = z[i] + t * (z[i + 1] - z[i]);
        const { surface, wet } = below(x, y), value = h - surface;
        const end = metersToEnd(way, e, n);
        const point = { key, e, n, h, surface, wet, end, de: dx, dn: dy };
        row.samples++;
        if (value > row.clearance.m) row.clearance = { m: value, ...point };
        if (end > 8 && -value > row.sink.m) row.sink = { m: -value, ...point };
        if (end > 8 && value < -0.3) row.buriedSamples.push([e, n, h, surface]);
        if (end < 0.04) {
          const direction = t === 0 ? -1 : 1, span = Math.hypot(dx, dy);
          const station = { ...point, id: bridge.id, zone: tile.zone, cls: bridge.cls,
            layer: bridge.layer, de: direction * dx / span, dn: direction * dy / span };
          const id = `${tile.zone}/${bridge.id}`;
          if (!endpoints.has(id)) endpoints.set(id, []);
          endpoints.get(id).push({ station, next: approach(tile, bridge, e, n, station.de, station.dn, mounted) });
        }
      }
      for (let i = 0; i + 1 < z.length; i++) {
        const dx = pts[2 * i + 2] - pts[2 * i], dy = pts[2 * i + 3] - pts[2 * i + 1];
        const span = Math.hypot(dx, dy);
        if (span < 0.001) continue;
        row.lengthOnDisk += span;
        record(i, 0, dx, dy);
        record(i, 0.5, dx, dy);
        if (i + 2 === z.length) record(i, 1, dx, dy);
        const vertical = Math.abs(z[i + 1] - z[i]);
        const excess = vertical - span * (isRail(bridge) ? 0.045 : 0.15);
        if (excess > 0.3) row.steepSegments.push([tile.originX + pts[2 * i], tile.originY + pts[2 * i + 1], z[i],
          tile.originX + pts[2 * i + 2], tile.originY + pts[2 * i + 3], z[i + 1], excess]);
        if (excess > row.spike.m) row.spike = { m: excess, vertical, span, key,
          e: tile.originX + (pts[2 * i] + pts[2 * i + 2]) / 2,
          n: tile.originY + (pts[2 * i + 1] + pts[2 * i + 3]) / 2,
          h: (z[i] + z[i + 1]) / 2, de: dx, dn: dy };
      }
    }
    if (disk.read % 500 === 0) progress({ ...disk });
  }
  const edgeTiles = new Map();
  for (const [id, stations] of endpoints) {
    const row = stats.get(id);
    for (const { station, next } of stations) {
      const { zone, e, n, h, de, dn } = station;
      const ahead = tileKey(zone, e + de * 0.5, n + dn * 0.5);
      let continuation = next;
      if (ahead !== station.key) {
        if (!edgeTiles.has(ahead)) edgeTiles.set(ahead, readBridgeTile(root, ahead));
        const tile = edgeTiles.get(ahead);
        continuation = (tile && approach(tile, station, e, n, de, dn, mounted)) ?? continuation;
      }
      if (!continuation) {
        if (!station.wet && h - station.surface > row.float.m) row.float = { m: h - station.surface, ...station };
        if (!station.wet && h - station.surface > 0.3) row.detachedEnds.push([e, n, h, station.surface]);
        row.joins.push(station);
        continue;
      }
      const m = Math.abs(h - continuation.h);
      if (m > row.step.m) row.step = { m, ...station, continuation };
      if (m > 0.3) row.steppedEnds.push([e, n, h, continuation.h, continuation.id]);
      row.joins.push({ ...station, continuation });
    }
  }
  const rows = [...stats.values()];
  return { disk, zones: inventory.zones, rows, eligible: rows.filter(row => row.lengthOnDisk > 60 && row.clearance.m > 4).length };
}

if (import.meta.main) {
  const [input, output, root = 'data/tiles-v10', mode] = process.argv.slice(2);
  const inventory = JSON.parse(readFileSync(input, 'utf8'));
  const result = screenBridges(inventory, root, row => console.log(JSON.stringify(row)), mode === '--mounted');
  writeFileSync(output, JSON.stringify(result));
  console.log({ ...result.disk, eligible: result.eligible });
}
