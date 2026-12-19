import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { indexCoastline } from '../../client/ground/coastline.js';
import { readCoastlines } from '../bake/coastline.js';
import { COASTAL_PLATEAU_CONTROLS, intersectsPlateau, planCoastalPlateaus, repairPlateauCell } from './coastal-plateaus.js';
import { inlandRepairCells, planInlandRepair, repairInlandCell } from './inland-relief-repair.js';
import { collectReliefLines, readReliefBuckets } from './relief-lines.mjs';
import { CALDERAS, SUMMITS } from './relief-sites.js';
import { planRelief, reconstructCell } from './relief.js';
import { planCliffFeet } from './shore-cuts.js';
import { CELL_SIZE, openTerrainStore, writeTerrainCell } from './terrain-store.js';
import { collectWaterfront, flattenWaterfront, planWaterfront } from './waterfront.js';

const USAGE = 'Usage: node pipeline/dem/refine-terrain.mjs [--base data/terrain-v2] [--features data/features-v3] ' +
  '[--pbf data/raw/portugal-latest.osm.pbf|none] [--lines cached.json] [--out data/terrain-v4] ' +
  '[--threads 4] [--cell Z/BX/BY ...]\nFor shore cuts, use --base data/terrain-v4 --features data/features-v4 --out NEW_DIR.' +
  '\nFor coastal plateau repair, use --base data/terrain-v5 --features data/features-v4 --out NEW_DIR.' +
  '\nFor inland cliff repair, use --base data/terrain-v6 --features data/features-v2 --pbf data/raw/portugal-latest.osm.pbf --out NEW_DIR.' +
  '\nThe inland repair also accepts --lines for the edition 2 geometry and --first, --relief-base and --previous for its ancestor stores.';

function listCells(base) {
  const cells = [];
  for (let zone = 0; zone < 5; zone++) {
    const root = join(base, String(zone));
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const key = /^(-?\d+)_(-?\d+)\.bin$/.exec(entry.name);
      if (!entry.isFile() || !key) continue;
      cells.push({ zone, bx: Number(key[1]), by: Number(key[2]), relativePath: join(String(zone), entry.name) });
    }
  }
  if (!cells.length) throw new Error(`No PTR1 cells found in ${base}`);
  return cells;
}

/** Publish a new PTR1 store without changing the source or any pre-existing destination. */
export async function refineTerrain({ base, out, lines, features, pbf, threads, cell, log = console.log,
  first = 'data/terrain', reliefBase = 'data/terrain-v2', previous = 'data/terrain-v5' }) {
  const start = performance.now();
  const input = realpathSync(base);
  const parent = realpathSync(dirname(resolve(out)));
  const destination = join(parent, basename(resolve(out)));
  const withinInput = relative(input, destination);
  if (!isAbsolute(withinInput) && withinInput !== '..' && !withinInput.startsWith('..' + sep)) {
    throw new Error('The output must be separate from the input terrain store');
  }
  if (existsSync(destination)) throw new Error(`Output already exists: ${destination}`);
  const wanted = new Set(cell);
  const allCells = listCells(input);
  const cells = allCells.filter(({ zone, bx, by }) => !wanted.size || wanted.has(`${zone}/${bx}/${by}`));
  if (wanted.size && cells.length !== wanted.size) throw new Error('Every --cell must name an existing cell (Z/BX/BY)');
  const nearby = new Set();
  for (const { zone, bx, by } of cells) {
    for (let j = by - 1; j <= by + 1; j++) {
      for (let i = bx - 1; i <= bx + 1; i++) nearby.add(`${zone}/${i}/${j}`);
    }
  }
  const include = (zone, bx, by) => !wanted.size || nearby.has(`${zone}/${bx}/${by}`);
  const receipt = join(input, 'refinement.json');
  const sourceEdition = existsSync(receipt) ? JSON.parse(readFileSync(receipt, 'utf8')).version : 1;
  const shoreCuts = sourceEdition === 4;
  const repairPlateaus = sourceEdition === 5;
  const repairCliffs = sourceEdition === 6;
  if (shoreCuts && (!features || lines)) throw new Error('Wave 8 shore cuts require --features with a Wave 7 terrain store');
  if (repairPlateaus && (!features || lines)) throw new Error('Coastal plateau repair requires --features with a v5 terrain store');
  if (repairCliffs && !lines && (!features || !pbf)) {
    throw new Error('Inland cliff repair requires the edition 2 --lines cache, or its original --features and --pbf');
  }
  if (sourceEdition >= 3 && !shoreCuts && !repairPlateaus && !repairCliffs) {
    throw new Error('Use an original, v2, v4, v5 or v6 terrain store as the refinement input');
  }
  const legacy = sourceEdition < 3;
  const store = openTerrainStore(input);
  const inlandRepair = repairCliffs && await planInlandRepair({ first, reliefBase, previous, before: input,
    lines, features, pbf, threads, log });
  const inlandCells = inlandRepair && inlandRepairCells(inlandRepair);
  const waterfront = features && legacy ? await collectWaterfront(features, include) : null;
  const quays = waterfront && planWaterfront(store, waterfront);
  const relief = !legacy ? null : lines ? JSON.parse(readFileSync(lines, 'utf8')) : await collectReliefLines({
    features, pbf: sourceEdition === 2 ? null : pbf, threads, log,
    buckets: waterfront?.relief, preferBuckets: true,
  });
  if (legacy && (!Array.isArray(relief.features) || (!relief.features.length && !quays?.profiles.length))) {
    throw new Error('No relief or waterfront features found. Supply feature buckets or a local OSM PBF.');
  }
  // The v2 store already contains W43's corrections. Applying those again
  // would estimate a second crest from the reconstructed face.
  const plan = sourceEdition >= 2 ? null : planRelief(store, relief.features, { calderas: CALDERAS, summits: SUMMITS });
  const zones = new Set(cells.map(cell => cell.zone));
  let plateaus = [], plateauCoasts = {};
  const covers = ({ zone, bx, by }, plateau) => intersectsPlateau(plateau, zone, {
    minX: bx * CELL_SIZE, minY: by * CELL_SIZE, maxX: (bx + 1) * CELL_SIZE, maxY: (by + 1) * CELL_SIZE,
  });
  if (repairPlateaus) {
    const selected = COASTAL_PLATEAU_CONTROLS.filter(plateau => cells.some(cell => covers(cell, plateau)));
    if (selected.length) {
      const omitted = allCells.filter(cell => !wanted.has(`${cell.zone}/${cell.bx}/${cell.by}`) &&
        selected.some(plateau => covers(cell, plateau)));
      if (wanted.size && omitted.length) {
        throw new Error('Include every cell touched by the plateau: ' +
          omitted.map(({ zone, bx, by }) => `--cell ${zone}/${bx}/${by}`).join(' '));
      }
      const chains = await readCoastlines(features, new Set(selected.map(({ zone }) => zone)));
      plateauCoasts = Object.fromEntries(Object.entries(chains).map(([zone, ways]) => [zone, indexCoastline(ways)]));
      plateaus = planCoastalPlateaus(store, plateauCoasts, selected);
    }
  }
  let cuts;
  if (shoreCuts) {
    const featuresById = await readReliefBuckets(features, (zone, bx, by) => zones.has(zone) && include(zone, bx, by), true);
    const chains = await readCoastlines(features, zones);
    const coastlines = Object.fromEntries(Object.entries(chains).map(([zone, ways]) => [zone, indexCoastline(ways)]));
    const planned = planCliffFeet(store, [...featuresById.values()], coastlines,
      (zone, x, y) => include(zone, Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE)));
    const beaches = [...featuresById.values()].filter(({ kind }) => kind === 'beach' || kind === 'sand');
    cuts = { version: 1, ...planned, beaches };
  }
  const stage = mkdtempSync(join(parent, '.' + basename(destination) + '-'));
  const stats = {
    version: repairCliffs ? 7 : repairPlateaus ? 6 : shoreCuts ? 5 : features ? 4 : 2,
    format: 'PTR1', sourceEdition, cells: cells.length, changedCells: 0, changedSamples: 0, bytes: 0,
    zones: {}, bucketRecords: relief?.bucketRecords, pbfRecords: relief?.pbfRecords, unresolvedWays: relief?.unresolvedWays,
    acceptedProfiles: plan?.counts ?? {}, calderaRimSections: plan?.rimSections ?? {},
    waterfront: quays ? { candidates: waterfront.surfaces.length, shorePieces: waterfront.shore.length,
      profiles: quays.profiles.length, profileBytes: 0 } : undefined,
    coastalPlateaus: repairPlateaus ? plateaus.map(({ id }) => id) : undefined,
  };
  if (repairCliffs) stats.inlandRelief = { examinedCells: 0, profiles: inlandRepair.published.inlandPieces.length };
  try {
    for (const zone of zones) {
      mkdirSync(join(stage, String(zone)));
      stats.zones[zone] = { cells: 0, changedCells: 0, changedSamples: 0 };
    }
    for (const cell of cells) {
      const { zone, bx, by, relativePath } = cell;
      const localPlateaus = plateaus.filter(plateau => covers(cell, plateau));
      let after;
      if (inlandCells && inlandCells.has(`${zone}/${bx}/${by}`)) {
        const before = store.getCell(zone, bx, by);
        if (!before) throw new Error(`Source cell disappeared: ${relativePath}`);
        after = repairInlandCell(inlandRepair, store, zone, bx, by, before);
        stats.inlandRelief.examinedCells++;
      } else if (legacy || localPlateaus.length) {
        const before = store.getCell(zone, bx, by);
        if (!before) throw new Error(`Source cell disappeared: ${relativePath}`);
        const reliefCell = plan && reconstructCell(plan, zone, bx, by, before);
        after = localPlateaus.length ? repairPlateauCell(before, plateauCoasts[zone], localPlateaus) :
          quays ? flattenWaterfront(quays, zone, bx, by, before, reliefCell) : reliefCell;
      }
      stats.zones[zone].cells++;
      if (after) {
        stats.bytes += writeTerrainCell(stage, zone, bx, by, after);
        stats.changedCells++;
        stats.changedSamples += after.changed;
        stats.zones[zone].changedCells++;
        stats.zones[zone].changedSamples += after.changed;
      } else {
        const path = join(input, relativePath);
        const copy = join(stage, relativePath);
        copyFileSync(path, copy, constants.COPYFILE_EXCL);
        stats.bytes += statSync(copy).size;
      }
    }
    if (quays?.profiles.length) {
      const sidecar = JSON.stringify({ version: 1, profiles: quays.profiles, waters: quays.waters }) + '\n';
      writeFileSync(join(stage, 'waterfront.json'), sidecar, { flag: 'wx' });
      stats.waterfront.profileBytes = Buffer.byteLength(sidecar);
    }
    if (cuts || repairPlateaus) {
      const waterfrontPath = join(input, 'waterfront.json');
      if (existsSync(waterfrontPath)) copyFileSync(waterfrontPath, join(stage, 'waterfront.json'), constants.COPYFILE_EXCL);
    }
    if (cuts) {
      const sidecar = JSON.stringify(cuts) + '\n';
      writeFileSync(join(stage, 'shore-cuts.json'), sidecar, { flag: 'wx' });
      stats.shoreCuts = { feet: cuts.feet.length, beachEdges: cuts.beachEdges.length,
        beaches: cuts.beaches.length, bytes: Buffer.byteLength(sidecar) };
    }
    if (repairPlateaus) {
      const path = join(input, 'shore-cuts.json');
      if (existsSync(path)) copyFileSync(path, join(stage, 'shore-cuts.json'), constants.COPYFILE_EXCL);
      if (plateaus.length) {
        writeFileSync(join(stage, 'coastal-plateaus.json'), JSON.stringify({ version: 1, plateaus }) + '\n', { flag: 'wx' });
      }
    }
    if (repairCliffs) {
      for (const name of ['waterfront.json', 'shore-cuts.json', 'coastal-plateaus.json']) {
        const path = join(input, name);
        if (existsSync(path)) copyFileSync(path, join(stage, name), constants.COPYFILE_EXCL);
      }
    }
    stats.elapsedMs = Math.round(performance.now() - start);
    writeFileSync(join(stage, 'refinement.json'), JSON.stringify(stats, null, 2) + '\n', { flag: 'wx' });
    if (existsSync(destination)) throw new Error(`Output appeared during build: ${destination}`);
    renameSync(stage, destination);
  } catch (error) {
    if (realpathSync(stage) === stage && dirname(stage) === parent) rmSync(stage, { recursive: true, force: true });
    throw error;
  }
  log(JSON.stringify(stats, null, 2));
  return stats;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { values } = parseArgs({ options: {
      base: { type: 'string', default: 'data/terrain-v2' },
      features: { type: 'string', default: 'data/features-v3' },
      pbf: { type: 'string' },
      out: { type: 'string', default: 'data/terrain-v4' },
      lines: { type: 'string' },
      first: { type: 'string' },
      'relief-base': { type: 'string' },
      previous: { type: 'string' },
      threads: { type: 'string', default: '4' },
      cell: { type: 'string', multiple: true },
      help: { type: 'boolean', short: 'h' },
    } });
    if (values.help) console.log(USAGE);
    else {
      const threads = Number(values.threads);
      if (!Number.isSafeInteger(threads) || threads < 1 || threads > 8) throw new Error('--threads must be 1–8');
      await refineTerrain({ ...values, pbf: values.pbf === 'none' ? null : values.pbf, reliefBase: values['relief-base'], threads });
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
