import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { ARCH, BF } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { HISTORIC_CENTRES } from '../../shared/style-data.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { historicCentreAppearance } from '../../client/buildings/historic-centres.js';
import { cleanRing, signedArea } from '../../client/buildings/polygon.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { sizes } from './fixture.js';
import { siteTiles, tileset } from './infill-audit.mjs';
import { buildWindow, pixelHits, tour } from './wave21-audit.mjs';

const ref = process.argv[2] ?? '3c68998';
const root = new URL('../../', import.meta.url).href;
const query = '?wave23-baseline';
const files = new Set([
  'client/buildings/alentejo.js', 'client/buildings/appearance.js', 'client/buildings/build.js',
  'client/buildings/minho.js', 'shared/archetypes.js', 'shared/regions.js', 'shared/style-data.js',
]);
const hook = registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    return context.parentURL?.endsWith(query) && files.has(result.url.slice(root.length))
      ? { ...result, url: result.url + query } : result;
  },
  load(url, context, next) {
    if (!url.startsWith(root) || !url.endsWith(query)) return next(url, context);
    const path = url.slice(root.length, -query.length);
    return { format: 'module', shortCircuit: true,
      source: execFileSync('git', ['show', `${ref}:${path}`], { encoding: 'utf8' }) };
  },
});
let baseline, baselineAppearance;
try {
  baseline = (await import(root + 'client/buildings/build.js' + query)).buildBuildings;
  baselineAppearance = (await import(root + 'client/buildings/minho.js' + query)).minhoTownAppearance;
} finally {
  hook.deregister();
}

const counts = radius => ({ radius, records: 0, modernBefore: 0, modernAfter: 0, historicProfiles: 0 });
const modern = new Set([ARCH.MODERN_APARTMENT, ARCH.RETAIL_BOX, ARCH.CONTEMPORARY, ARCH.OFFICE]);
const cases = new Set(['Viseu', 'Leiria', 'Lamego', 'Lagos', 'Tomar', 'Guarda', 'Chaves', 'Óbidos', 'Beja']);

for (const centre of HISTORIC_CENTRES) {
  const audits = [counts(centre.radius)];
  if (cases.has(centre.name)) audits.push(counts(200));
  if (centre.name === 'Guimarães') audits.push(counts(45));
  const tiles = coverageWindow(centre, Math.max(...audits.map(audit => audit.radius)));
  for (const tile of tiles) {
    for (const record of tile.buildings) {
      const ring = cleanRing(record.ring);
      if (!ring || record.flags & (BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND)) continue;
      const e = tile.originX + ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
      const n = tile.originY + ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
      const distance = Math.hypot(e - centre.e, n - centre.n);
      const area = signedArea(ring);
      const before = baselineAppearance(record, tile, ring, area);
      const after = historicCentreAppearance(record, tile, ring, area);
      for (const result of audits) {
        if (distance > result.radius) continue;
        result.records++;
        result.modernBefore += Number(modern.has(before?.arch ?? record.archetype));
        result.modernAfter += Number(modern.has(after?.arch ?? record.archetype));
        result.historicProfiles += Number(after !== undefined && before === undefined);
      }
      if (centre.name === 'Guimarães' && distance < 45 && after && !before &&
          [ARCH.HOTEL, ARCH.CIVIC, ARCH.RETAIL_BOX].includes(record.archetype)) {
        console.log('oliveira record', record.id, record.name || '-', {
          arch: record.archetype, area: +area.toFixed(1), height: +record.height.toFixed(2), levels: record.levels,
          after: +(after.height ?? record.height).toFixed(2), profile: after.profile.label,
        });
      }
    }
  }
  console.log(centre.name, tiles.length ? JSON.stringify(audits) : 'no available tiles');
}

function coverageWindow(centre, radius) {
  const [x0, y0] = tileOf(0, centre.e - radius, centre.n - radius);
  const [x1, y1] = tileOf(0, centre.e + radius, centre.n + radius);
  const tiles = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const path = `${tileset}/${centre.zone}/0/${x}/${y}.bin.gz`;
    if (existsSync(path)) tiles.push(decodeTile(gunzipSync(readFileSync(path))));
  }
  return tiles;
}

function sum(batches) {
  return batches.reduce((total, { meshes }) => {
    const { triangles, groups, bytes } = sizes(meshes);
    return { triangles: total.triangles + triangles, draws: total.draws + groups, bytes: total.bytes + bytes };
  }, { triangles: 0, draws: 0, bytes: 0 });
}

const shots = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/wave23-W150.json', import.meta.url), 'utf8'));
const controls = [
  control('aveiro', 40.6418, -8.6537), control('elvas', 38.8804, -7.1629),
  control('setubal', 38.5237, -8.8944), control('viana-do-castelo', 41.6934, -8.8282),
  control('braga', 41.5503, -8.4270), { ...control('evora-away-from-giraldo', 38.5671, -7.91106), radius: 0 },
  ...['coimbra', 'alfama-golden', 'ribeira-quay', 'monsanto'].map(name => tour.find(shot => shot.name === name)),
];
function control(name, lat, lon) { return { name, lat, lon, time: 15 }; }

for (const shot of [...shots, ...controls]) {
  const window = siteTiles(shot, shot.radius);
  if (!window.tiles.length) continue;
  const before = buildWindow(window, shot, { build: baseline, trace: false });
  const after = buildWindow(window, shot, { trace: shot.h !== undefined });
  const tile = window.tiles.find(tile => window.e >= tile.originX && window.e < tile.originX + 512 &&
    window.n >= tile.originY && window.n < tile.originY + 512);
  const grade = tile && terrainSampler(tile)(window.e - tile.originX, window.n - tile.originY);
  const [hit] = shot.h === undefined ? [] : pixelHits(window, shot, after, { crop: [639, 359, 640, 360], step: 1 });
  console.log(shot.name, JSON.stringify({
    tiles: window.tiles.length, before: sum(before), after: sum(after),
    identical: isDeepStrictEqual(before.map(batch => batch.meshes), after.map(batch => batch.meshes)),
    clearance: shot.h !== undefined && grade !== undefined ? +(shot.h - grade).toFixed(2) : undefined,
    hit: hit && { id: hit.record.id, key: hit.key, profile: hit.profile, depth: +hit.depth.toFixed(2) },
  }));
}
