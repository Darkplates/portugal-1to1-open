import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { project, unproject } from '../../shared/geo.js';
import { inlandRepairCells, planInlandRepair, repairInlandCell } from './inland-relief-repair.js';
import { inlandTrend } from './relief.js';
import { CELL_SIZE, STEP, openTerrainStore } from './terrain-store.js';

const threshold = 3;
const keyOf = (x, y) => `${x}/${y}`;
const sidecars = ['waterfront.json', 'shore-cuts.json', 'coastal-plateaus.json'];
const controls = [
  ['Cape St Vincent lighthouse', 0, 37.02297332, -8.99653455],
  ['Cape St Vincent inland', 0, 37.0233, -8.9945],
  ['Cabo da Roca lighthouse', 0, 38.7818917, -9.4973161],
  ['Cabo Espichel lighthouse', 0, 38.41556, -9.21639],
  ['Cabo Carvoeiro lighthouse', 0, 39.36057173, -9.40785387],
  ['Ponta de Sagres lighthouse', 0, 36.99456612, -8.94923801],
  ['Ponta da Piedade lighthouse', 0, 37.08071, -8.66949],
  ['Cabo Girão viewpoint', 1, 32.6565, -17.0044167],
  ['Ponta de São Lourenço peninsula', 1, 32.7448853, -16.6833348],
  ['Ilhéu de Fora lighthouse', 1, 32.73033797, -16.65674919],
];

function components(points, zone) {
  const found = [];
  while (points.size) {
    const [key, first] = points.entries().next().value;
    const pending = [first];
    const ids = new Set();
    const cells = new Set();
    let peak = first, samples = 0, edition5Raster = 0, edition6Raster = 0, edition6Preserved = 0;
    points.delete(key);
    while (pending.length) {
      const sample = pending.pop();
      samples++;
      ids.add(sample.id);
      cells.add(`${zone}/${Math.floor(sample.x / CELL_SIZE)}/${Math.floor(sample.y / CELL_SIZE)}`);
      edition5Raster += sample.edition5Raster;
      edition6Raster += sample.edition6Raster;
      edition6Preserved += sample.edition6Preserved;
      if (sample.excess > peak.excess) peak = sample;
      for (let dy = -STEP; dy <= STEP; dy += STEP) {
        for (let dx = -STEP; dx <= STEP; dx += STEP) {
          const adjacent = keyOf(sample.x + dx, sample.y + dy);
          const match = points.get(adjacent);
          if (!match) continue;
          points.delete(adjacent);
          pending.push(match);
        }
      }
    }
    const [lon, lat] = unproject(zone, peak.x, peak.y);
    const { x, y, excess, source, trend, before, after, eastUpslope, northUpslope } = peak;
    found.push({ zone, lat, lon, x, y, samples, areaM2: samples * STEP ** 2, excess, source, trend,
      before, after, eastUpslope, northUpslope, osmIds: [...ids].sort((a, b) => a - b), cells: [...cells].sort(),
      laterRaster: { edition5Raster, edition6Raster, edition6Preserved } });
  }
  return found;
}

const bySize = (a, b) => b.areaM2 - a.areaM2 || b.excess - a.excess || a.zone - b.zone || a.x - b.x || a.y - b.y;

// Match the store's Catmull–Rom stencil to measure changes without writing a national candidate.
function cubic(a, b, c, d, t) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

function coastalControls(baseline, candidate, previous, patchedSamples) {
  return controls.map(([name, zone, lat, lon]) => {
    const [x, y] = project(zone, lon, lat);
    const i = Math.floor(x / STEP), j = Math.floor(y / STEP);
    const fields = {};
    for (const field of ['dsm', 'open']) {
      const before = baseline.sample(zone, x, y, field);
      const rows = [];
      for (let dy = -1; dy <= 2; dy++) {
        const deltas = [];
        for (let dx = -1; dx <= 2; dx++) {
          deltas.push(patchedSamples.get(`${zone}/${(i + dx) * STEP}/${(j + dy) * STEP}`)?.[field] ?? 0);
        }
        rows.push(cubic(...deltas, x / STEP - i));
      }
      fields[field] = { edition5: previous.sample(zone, x, y, field), before,
        after: candidate?.sample(zone, x, y, field) ?? before + cubic(...rows, y / STEP - j) };
    }
    return { name, zone, lat, lon, ...fields };
  });
}

function sidecarHashes(dir) {
  return Object.fromEntries(sidecars.map(name => {
    const path = join(dir, name);
    return [name, existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null];
  }));
}

/** Count 8-connected hump components on the absolute PTR1 lattice in inland shoulders. */
export async function auditReliefHumps({ first, reliefBase, previous, before, after, lines, features, pbf, threads, log }) {
  const start = performance.now();
  const plan = await planInlandRepair({ first, reliefBase, previous, before, lines, features, pbf, threads, log });
  const baseline = openTerrainStore(before);
  const candidate = after ? openTerrainStore(after) : null;
  const controlStencil = new Set();
  for (const [, zone, lat, lon] of controls) {
    const [x, y] = project(zone, lon, lat);
    const i = Math.floor(x / STEP), j = Math.floor(y / STEP);
    for (let dy = -1; dy <= 2; dy++) {
      for (let dx = -1; dx <= 2; dx++) controlStencil.add(`${zone}/${(i + dx) * STEP}/${(j + dy) * STEP}`);
    }
  }
  const patchedSamples = new Map();
  const zones = Object.fromEntries(Array.from({ length: 5 }, (_, zone) => [zone, {
    before: new Map(), after: new Map(), cells: 0, changedCells: 0, changedSamples: 0,
  }]));
  for (const { zone, bx, by } of inlandRepairCells(plan).values()) {
    const source = plan.source.getCell(zone, bx, by);
    if (!source) continue;
    const refined = baseline.getCell(zone, bx, by);
    const final = candidate?.getCell(zone, bx, by);
    if (!refined || (candidate && !final)) throw new Error(`Missing a refined cell at ${zone}/${bx}/${by}`);
    const edition2 = plan.edition2.getCell(zone, bx, by);
    const edition5 = plan.edition5.getCell(zone, bx, by);
    if (!edition2 || !edition5) throw new Error(`Missing an ancestor terrain cell at ${zone}/${bx}/${by}`);
    const result = zones[zone];
    result.cells++;
    const repaired = repairInlandCell(plan, baseline, zone, bx, by, refined, ({ i, x, y, oldFace, face, dsmAfter, openAfter }) => {
      const before = refined.dsm[i];
      const after = final ? final.dsm[i] : dsmAfter;
      const key = `${zone}/${x}/${y}`;
      if (controlStencil.has(key)) patchedSamples.set(key, { dsm: after - before,
        open: (final ? final.open[i] : openAfter) - refined.open[i] });
      const shoulder = sight => sight?.piece.inland && sight.cross >= 0;
      for (const [phase, value, sight] of [['before', before, oldFace],
        ['after', after, shoulder(face) ? face : oldFace]]) {
        const sourceHeight = source.dsm[i];
        if (value - sourceHeight <= threshold || !shoulder(sight)) continue;
        const trend = inlandTrend(plan.source, sight.piece, x, y, sight.cross);
        const excess = value - Math.max(sourceHeight, trend ?? Infinity);
        if (excess <= threshold) continue;
        const edition5Raster = Number(edition5.dsm[i] !== edition2.dsm[i] || edition5.open[i] !== edition2.open[i]);
        const edition6Raster = Number(refined.dsm[i] !== edition5.dsm[i] || refined.open[i] !== edition5.open[i]);
        const edition6Preserved = Number(edition6Raster &&
          (refined.dsm[i] === edition5.dsm[i] || after === before) &&
          (refined.open[i] === edition5.open[i] || (final?.open[i] ?? openAfter) === refined.open[i]));
        result[phase].set(keyOf(x, y), { x, y, id: sight.piece.id, excess, source: sourceHeight, trend, before, after,
          eastUpslope: -sight.piece.uy, northUpslope: sight.piece.ux, edition5Raster, edition6Raster, edition6Preserved });
      }
    });
    if (repaired) {
      result.changedCells++;
      result.changedSamples += repaired.changed;
    }
  }
  const largest = { before: [], after: [] };
  for (const [id, stats] of Object.entries(zones)) {
    for (const phase of ['before', 'after']) {
      const found = components(stats[phase], Number(id));
      stats[phase] = { humps: found.length, samples: found.reduce((sum, component) => sum + component.samples, 0) };
      largest[phase].push(...found.sort(bySize).slice(0, 25));
    }
  }
  largest.before.sort(bySize).splice(25);
  largest.after.sort(bySize).splice(25);
  return { threshold, step: STEP, candidate: after ?? 'in-memory edition 7 repair', zones, largest,
    coast: coastalControls(baseline, candidate, plan.edition5, patchedSamples),
    sidecarHashes: { edition5: sidecarHashes(previous), before: sidecarHashes(before),
      after: after ? sidecarHashes(after) : undefined }, elapsedMs: Math.round(performance.now() - start) };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { values } = parseArgs({ options: {
      first: { type: 'string', default: 'data/terrain' },
      'relief-base': { type: 'string', default: 'data/terrain-v2' },
      previous: { type: 'string', default: 'data/terrain-v5' },
      before: { type: 'string', default: 'data/terrain-v6' },
      after: { type: 'string' },
      features: { type: 'string', default: 'data/features-v2' },
      pbf: { type: 'string', default: 'data/raw/portugal-latest.osm.pbf' },
      lines: { type: 'string' },
      threads: { type: 'string', default: '4' },
      out: { type: 'string' },
    } });
    const threads = Number(values.threads);
    if (!Number.isSafeInteger(threads) || threads < 1 || threads > 8) throw new Error('--threads must be 1–8');
    const report = await auditReliefHumps({ ...values, reliefBase: values['relief-base'], threads, log: console.error });
    const json = JSON.stringify(report, null, 2) + '\n';
    if (values.out) writeFileSync(values.out, json, { flag: 'wx' });
    else process.stdout.write(json);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
