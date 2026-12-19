import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { COAST_LAND, COAST_SEA, indexCoastline } from '../../client/ground/coastline.js';
import { l2CellOf, project, unproject } from '../../shared/geo.js';
import { readCoastlines } from '../bake/coastline.js';
import { openCopernicus } from './copernicus.js';
import { openTerrainStore } from './terrain-store.js';

const controls = [
  ['Cape St Vincent lighthouse', 0, 37.02297332, -8.99653455, 58],
  ['Cape St Vincent inland', 0, 37.0233, -8.9945],
  ['Cabo da Roca lighthouse', 0, 38.7818917, -9.4973161, 143],
  ['Cabo Espichel lighthouse', 0, 38.41556, -9.21639, 136],
  ['Cabo Carvoeiro lighthouse', 0, 39.36057173, -9.40785387, 30],
  ['Ponta de Sagres lighthouse', 0, 36.99456612, -8.94923801, 40],
  ['Ponta da Piedade lighthouse', 0, 37.08071, -8.66949, 46],
  ['Cabo Girão viewpoint', 1, 32.6565, -17.0044167, 580],
  ['Ponta de São Lourenço (Madeira peninsula)', 1, 32.7448853, -16.6833348],
  ['Ilhéu de Fora lighthouse', 1, 32.73033797, -16.65674919, 93],
];
const round = value => Math.round(value * 100) / 100;
const { values } = parseArgs({ options: {
  dem: { type: 'string', default: 'data/raw/dem' },
  features: { type: 'string', default: 'data/features-v4' },
  first: { type: 'string', default: 'data/terrain' },
  before: { type: 'string', default: 'data/terrain-v5' },
  after: { type: 'string' },
  out: { type: 'string' },
} });

const start = performance.now();
const first = openTerrainStore(values.first);
const before = openTerrainStore(values.before);
const after = values.after && openTerrainStore(values.after);
const chains = await readCoastlines(values.features);
const coasts = Object.fromEntries(Object.entries(chains).map(([z, ways]) => [z, indexCoastline(ways)]));
const hasRaw = existsSync(values.dem) && readdirSync(values.dem).some(name => /_DEM\.tif$/i.test(name));
const mosaic = hasRaw ? openCopernicus(values.dem) : null;

function raw(lon, lat) {
  if (!mosaic?.pairs.some(({ geo }) => lon >= geo.west && lon < geo.east &&
    lat > geo.south && lat <= geo.north)) return null;
  const sample = {};
  mosaic.sample(lon, lat, sample);
  return { dsm: round(sample.dsm), wbm: sample.water };
}

function at(store, zone, x, y, coast) {
  const dsm = store.sample(zone, x, y), open = store.sample(zone, x, y, 'open');
  const profiled = store.sampleWaterfront?.(zone, x, y, open) ?? open;
  const cut = store.shoreCutsFor?.(zone, { minX: x, minY: y, maxX: x, maxY: y }, coast)?.(x, y);
  return { dsm: round(dsm), open: round(open), wbm: store.sampleWater(zone, x, y), profiled: round(profiled), cut };
}

function station(name, zone, lat, lon, reference) {
  const [x, y] = project(zone, lon, lat);
  const coast = coasts[zone];
  const cell = l2CellOf(x, y);
  return {
    name, zone, lat, lon, cell, side: coast.side(x, y), reference, raw: raw(lon, lat),
    first: at(first, zone, x, y, coast), before: at(before, zone, x, y, coast),
    after: after?.getCell(zone, ...cell) ? at(after, zone, x, y, coast) : undefined,
  };
}

// Probe the directed coast, including closed island loops. A near-shore drop
// relative to a stable inland terrace identifies a candidate, even on a real
// slope or low rock platform. Only raw/reference evidence can confirm an error.
function scan(zone, ways, counts) {
  const coast = coasts[zone], candidates = [];
  for (const chain of ways) {
    for (let i = 2; i < chain.length; i += 2) {
      const x = chain[i - 2], y = chain[i - 1];
      const dx = chain[i] - x, dy = chain[i + 1] - y, length = Math.hypot(dx, dy);
      if (!(length > 0)) continue;
      const nx = -dy / length, ny = dx / length, pieces = Math.ceil(length / 32);
      counts.km += length / 1000;
      for (let part = 0; part < pieces; part++) {
        counts.probes++;
        const e = x + dx * (part + 0.5) / pieces, n = y + dy * (part + 0.5) / pieces;
        const xy = d => [e + nx * d, n + ny * d];
        const dsm = d => first.sample(zone, ...xy(d));
        const near = Math.max(dsm(24), dsm(48));
        const inland = [144, 176, 208, 240].map(dsm).sort((a, b) => a - b);
        const terrace = (inland[1] + inland[2]) / 2;
        const gap = terrace - near;
        if (terrace < 36 || gap < 25 || gap < terrace * 0.28 ||
            inland[3] - inland[0] > Math.max(12, terrace * 0.12)) continue;
        if (coast.side(...xy(-4)) !== COAST_SEA || coast.side(...xy(4)) !== COAST_LAND) continue;
        let connected = true;
        for (let d = 8; d <= 240; d += 8) {
          if (coast.side(...xy(d)) !== COAST_LAND) { connected = false; break; }
        }
        if (!connected || first.sampleWater(zone, ...xy(144)) !== 0 ||
            first.sampleWater(zone, ...xy(240)) !== 0) continue;
        const [lon, lat] = unproject(zone, e, n);
        const source = mosaic && [24, 48, 144, 176, 208, 240].map(d => raw(...unproject(zone, ...xy(d))));
        const rawNear = source?.[0] && source[1] && Math.max(source[0].dsm, source[1].dsm);
        candidates.push({ zone, lat, lon, cell: l2CellOf(e, n), near: round(near),
          terrace: round(terrace), gap: round(gap), ...(source && { raw: source,
            lossAfterResampling: rawNear == null ? null : round(rawNear - near) }) });
      }
    }
  }
  return candidates;
}

try {
  const coverage = {};
  const candidates = Object.entries(chains).flatMap(([key, ways]) => {
    const closedChains = ways.filter(way => way[0] === way.at(-2) && way[1] === way.at(-1)).length;
    const counts = coverage[key] = { chains: ways.length, closedChains, km: 0, probes: 0 };
    const result = scan(Number(key), ways, counts);
    counts.km = round(counts.km);
    counts.candidates = result.length;
    return result;
  }).sort((a, b) => b.gap - a.gap);
  const sites = controls.map(control => {
    const site = station(...control);
    const [x, y] = project(site.zone, site.lon, site.lat);
    const candidate = candidates.find(({ zone, lat, lon }) => {
      if (zone !== site.zone) return false;
      const [e, n] = project(zone, lon, lat);
      return Math.hypot(x - e, y - n) <= 350;
    });
    return { ...site, nearbyCandidate: candidate };
  });
  const [cape, inland] = sites;
  const [x0, y0] = project(cape.zone, cape.lon, cape.lat), [x1, y1] = project(inland.zone, inland.lon, inland.lat);
  const reach = Math.hypot(x1 - x0, y1 - y0);
  const transect = [-64, -48, -32, -16, 0, 16, 32, 48, 64, 96, 128, 160, reach].map(d => {
    const [lon, lat] = unproject(cape.zone, x0 + (x1 - x0) * d / reach, y0 + (y1 - y0) * d / reach);
    return station(round(d) + ' m from the lighthouse', cape.zone, lat, lon);
  });
  const result = { rawAvailable: hasRaw, coverage, sites, transect, candidates,
    elapsedMs: Math.round(performance.now() - start) };
  const json = JSON.stringify(result, null, 2) + '\n';
  if (values.out) writeFileSync(values.out, json, { flag: 'wx' });
  else process.stdout.write(json);
} finally {
  mosaic?.close();
}
