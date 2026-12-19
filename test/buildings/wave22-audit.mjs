import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { ARCH, BF } from '../../shared/enums.js';
import { MINHO_TOWN_CENTRES } from '../../shared/style-data.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { minhoTownAppearance } from '../../client/buildings/minho.js';
import { cleanRing, signedArea } from '../../client/buildings/polygon.js';
import { sizes } from './fixture.js';
import { siteTiles } from './infill-audit.mjs';
import { buildWindow, tour } from './wave21-audit.mjs';

async function baselineAt(ref) {
  const root = new URL('../../', import.meta.url).href;
  const files = new Set(['client/buildings/build.js', 'client/buildings/appearance.js',
    'shared/style-data.js', 'shared/archetypes.js', 'shared/regions.js']);
  const query = '?wave22-baseline';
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
  try {
    return (await import(root + 'client/buildings/build.js' + query)).buildBuildings;
  } finally { hook.deregister(); }
}

function sum(batches) {
  return batches.reduce((total, { meshes }) => {
    const { triangles, groups, bytes } = sizes(meshes);
    return { triangles: total.triangles + triangles, draws: total.draws + groups, bytes: total.bytes + bytes };
  }, { triangles: 0, draws: 0, bytes: 0 });
}

function countCentre(centre) {
  const { tiles } = siteTiles(centre, centre.radius);
  const counts = { records: 0, modern: 0, reclassified: 0, frontage: 0 };
  for (const tile of tiles) for (const record of tile.buildings) {
    const ring = cleanRing(record.ring);
    if (!ring || record.flags & (BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND)) continue;
    const centreX = tile.originX + ring.reduce((total, p) => total + p[0], 0) / ring.length;
    const centreY = tile.originY + ring.reduce((total, p) => total + p[1], 0) / ring.length;
    if (Math.hypot(centreX - centre.e, centreY - centre.n) > centre.radius) continue;
    counts.records++;
    if ([ARCH.MODERN_APARTMENT, ARCH.RETAIL_BOX, ARCH.CONTEMPORARY].includes(record.archetype)) counts.modern++;
    const minho = minhoTownAppearance(record, tile, ring, signedArea(ring));
    if (!minho) continue;
    counts.frontage++;
    if (minho.arch !== record.archetype) counts.reclassified++;
  }
  return counts;
}

const ref = process.argv[2] ?? 'd2b860c';
const baseline = await baselineAt(ref);
for (const centre of MINHO_TOWN_CENTRES) console.log(centre.name, JSON.stringify(countCentre(centre)));
const controls = ['ribeira-quay', 'evora', 'alfama-golden', 'baixa-noon', 'coimbra', 'boavista', 'pinhao'];
const targets = MINHO_TOWN_CENTRES.slice(0, 2).map(centre => ({ ...centre, time: 13 }));
for (const shot of [...targets, ...controls.map(name => tour.find(shot => shot.name === name))]) {
  const window = siteTiles(shot);
  if (!window.tiles.length) continue;
  const options = { trace: false };
  const before = buildWindow(window, shot, { ...options, build: baseline });
  const after = buildWindow(window, shot, { ...options, build: buildBuildings });
  console.log(shot.name, JSON.stringify({
    tiles: window.tiles.length, before: sum(before), after: sum(after),
    identical: isDeepStrictEqual(before.map(batch => batch.meshes), after.map(batch => batch.meshes)),
  }));
}
