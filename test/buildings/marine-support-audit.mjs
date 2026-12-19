import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { marineBuildingSupports, MARINE_SUPPORT_REACH } from '../../client/buildings/marine-support.js';
import { coarseCoastForZone } from '../../client/ground/coast-source.js';
import { renderSettlementBuildings } from '../../client/buildings/settlement-vernacular.js';
import { project, tileOf, unproject, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

export const ports = [
  ['Cascais', 38.692, -9.418, 600],
  ['Lisbon docks', 38.7195, -9.128, 5925],
  ['Vilamoura', 37.0767, -8.122, 700],
  ['Lagos', 37.1106, -8.6728, 900],
  ['Portimão', 37.1240, -8.5283, 1700],
  ['Funchal', 32.6457, -16.910, 1400],
  ['Horta', 38.5299, -28.625, 1250],
];

export function readTile(root, zone, level, x, y) {
  try {
    return decodeTile(gunzipSync(readFileSync(join(root, String(zone), String(level), String(x), y + '.bin.gz'))));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

// Only build.js changed. Keep the same live modules so appearance profiles
// retain object identity with the row tables used inside the builder.
export async function referenceBuildings(revision = 'efa5cb4') {
  const path = 'client/buildings/build.js';
  const root = new URL('../../', import.meta.url), url = new URL(path, root);
  url.searchParams.set('w304-baseline', revision);
  const source = execFileSync('git', ['show', revision + ':' + path], { cwd: root, encoding: 'utf8' });
  const hooks = registerHooks({
    load(id, context, next) {
      return id === url.href ? { format: 'module', source, shortCircuit: true } : next(id, context);
    },
  });
  try {
    const { buildBuildings } = await import(url.href);
    return buildBuildings;
  } finally {
    hooks.deregister();
  }
}

function visitAddresses(zone, level) {
  const { minX, maxX, minY, maxY } = level;
  const size = 512, reach = MARINE_SUPPORT_REACH;
  const coast = coarseCoastForZone(zone);
  const result = new Map();
  for (const edge of coast.edges({ minX: minX * size - reach, minY: minY * size - reach,
    maxX: (maxX + 1) * size + reach, maxY: (maxY + 1) * size + reach })) {
    const [west, south] = tileOf(0, edge.west - reach, edge.low - reach);
    const [east, north] = tileOf(0, edge.east + reach, edge.high + reach);
    for (let x = Math.max(minX, west); x <= Math.min(maxX, east); x++) {
      for (let y = Math.max(minY, south); y <= Math.min(maxY, north); y++) result.set(x + '/' + y, [x, y]);
    }
  }
  return result.values();
}

function audit(root) {
  const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
  const byMunicipality = new Map(), changed = [], visited = {};
  const checks = ports.map(([name, lat, lon, radius]) => {
    const zone = zoneForLonLat(lon, lat);
    const [x, y] = project(zone, lon, lat);
    return { name, zone, x, y, radius, tiles: 0, buildings: 0, changed: [] };
  });
  for (const [zoneText, { levels }] of Object.entries(manifest.zones)) {
    const zone = Number(zoneText);
    let tiles = 0, buildings = 0, addresses = 0;
    for (const [x, y] of visitAddresses(zone, levels[0])) {
      addresses++;
      const tile = readTile(root, zone, 0, x, y);
      if (!tile) continue;
      tiles++;
      buildings += tile.buildings.length;
      const siteChecks = checks.filter(site => site.zone === zone &&
        Math.hypot(tile.originX + 256 - site.x, tile.originY + 256 - site.y) <= site.radius + Math.hypot(256, 256));
      for (const site of siteChecks) {
        site.tiles++;
        site.buildings += tile.buildings.length;
      }
      const plan = marineBuildingSupports(tile, renderSettlementBuildings(tile));
      if (!plan) continue;
      for (const [building, decision] of plan) {
        const municipality = building.caop?.municipality ?? '(no CAOP assignment)';
        const list = byMunicipality.get(municipality) ?? [];
        byMunicipality.set(municipality, list);
        list.push(building.id);
        const east = tile.originX + building.ring[0], north = tile.originY + building.ring[1];
        const [lon, lat] = unproject(zone, east, north);
        changed.push({ id: building.id, municipality, address: [zone, x, y], lat, lon, ...decision });
        for (const site of siteChecks) {
          if (Math.hypot(east - site.x, north - site.y) <= site.radius) site.changed.push(building.id);
        }
      }
    }
    visited[zone] = { addresses, tiles, buildings };
  }
  return { visited, ports: checks.map(({ name, tiles, buildings, changed }) => ({ name, tiles, buildings, changed })),
    municipalities: Object.fromEntries([...byMunicipality].sort(([a], [b]) => a.localeCompare(b))),
    changed: changed.sort((a, b) => a.municipality.localeCompare(b.municipality) || a.id - b.id) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && !process.env.NODE_TEST_CONTEXT) {
  const report = audit(process.argv[2] ?? 'data/tiles-v10');
  for (const [part, data] of Object.entries(report)) console.log(part, JSON.stringify(data));
}
