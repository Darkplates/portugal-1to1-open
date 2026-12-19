import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectReliefLines } from './relief-lines.mjs';
import { CALDERAS, SUMMITS } from './relief-sites.js';
import { planRelief, reliefAt, visitReliefSamples } from './relief.js';
import { BIN } from './spatial.js';
import { CELL_SIZE, STEP, openTerrainStore } from './terrain-store.js';

/** Use the original W43 inputs so later OSM extraction differences cannot move a cliff. */
export async function planInlandRepair({ first, reliefBase, previous, before, lines, features, pbf, threads, log }) {
  const source = openTerrainStore(first);
  const relief = lines ? JSON.parse(readFileSync(lines, 'utf8')) :
    await collectReliefLines({ features, pbf, threads, log });
  if (!Array.isArray(relief.features) || !relief.features.some(feature => feature.kind === 'cliff')) {
    throw new Error('Supply the original edition 2 relief lines or the feature buckets and local PBF used to produce them');
  }
  const sites = { calderas: CALDERAS, summits: SUMMITS };
  const published = planRelief(source, relief.features, { ...sites, mode: 'published' });
  const receipt = join(reliefBase, 'refinement.json');
  if (existsSync(receipt)) {
    const recorded = JSON.parse(readFileSync(receipt, 'utf8'));
    if (recorded.version !== 2 || Object.entries(recorded.acceptedProfiles ?? {}).some(([kind, count]) =>
      published.counts[kind] !== count)) throw new Error('Edition 2 profile counts do not match its refinement receipt');
  }
  const repaired = planRelief(source, relief.features, { ...sites, mode: 'repair' });
  const plateauPath = join(before, 'coastal-plateaus.json');
  const plateaus = existsSync(plateauPath) ? JSON.parse(readFileSync(plateauPath, 'utf8')).plateaus : [];
  return { source, published, repaired, edition2: openTerrainStore(reliefBase),
    edition5: openTerrainStore(previous), plateaus };
}

/** Cells intersecting occupied inland bins, including either owner of a shared edge. */
export function inlandRepairCells({ published }) {
  const cells = new Map();
  for (const [key, pieces] of published.index.bins) {
    if (!pieces.some(piece => piece.inland)) continue;
    const [zone, i, j] = key.split('/').map(Number);
    const bx = Math.floor(i * BIN / CELL_SIZE), by = Math.floor(j * BIN / CELL_SIZE);
    const west = i * BIN === bx * CELL_SIZE ? bx - 1 : bx;
    const south = j * BIN === by * CELL_SIZE ? by - 1 : by;
    for (let y = south; y <= by; y++) {
      for (let x = west; x <= bx; x++) cells.set(`${zone}/${x}/${y}`, { zone, bx: x, by: y });
    }
  }
  return cells;
}

/** Replace the W43 inland contribution and retain the subsequent raster and vector work. */
export function repairInlandCell(plan, store, zone, bx, by, before, observe) {
  const raw = plan.source.getCell(zone, bx, by);
  const old = plan.edition2.getCell(zone, bx, by);
  const previous = plan.edition5.getCell(zone, bx, by);
  if (!raw || !old || !previous) throw new Error(`Missing an ancestor terrain cell at ${zone}/${bx}/${by}`);
  let cell = null;
  visitReliefSamples(plan.published, zone, bx, by, raw, (i, x, y, pieces) => {
    const dsm = raw.dsm[i], open = raw.open[i];
    const [oldDsmDelta, oldOpenDelta, oldFace] = reliefAt(plan.published, pieces, x, y, dsm, open);
    const [dsmDelta, openDelta, face] = reliefAt(plan.repaired, plan.repaired.index.near(zone, x, y), x, y, dsm, open);
    if (!oldFace?.piece.inland && !face?.piece.inland) return;
    const oldDsm = Math.fround(dsm + oldDsmDelta), oldOpen = Math.fround(open + oldOpenDelta);
    const fixedDsm = Math.fround(dsm + dsmDelta), fixedOpen = Math.fround(open + openDelta);
    let dsmAfter = before.dsm[i], openAfter = before.open[i];
    // Keep the entire approved plateau and its bicubic sampling halo.
    const plateau = plan.plateaus?.some(p => p.zone === zone && Math.hypot(x - p.x, y - p.y) <= p.radius + 2 * STEP);
    if (!plateau && (fixedDsm !== oldDsm || fixedOpen !== oldOpen)) {
      if (oldDsm !== old.dsm[i] || oldOpen !== old.open[i]) {
        throw new Error(`Edition 2 relief does not match at ${zone}/${x}/${y}. Use its original line inputs.`);
      }
      if (raw.water[i] !== before.water[i] || raw.water[i] !== previous.water[i] || raw.water[i] !== old.water[i]) {
        throw new Error(`Terrain water masks differ at ${zone}/${x}/${y}`);
      }
      // The v4/v5 raster waterfront is affine in the incoming relief height.
      // Carry its height and weight forward, plus any residual in the actual v5
      // raster. An explicit v6 edit takes precedence over the replacement.
      const waterfront = h => Math.fround(store.sampleWaterfront?.(zone, x, y, h) ?? h);
      if (before.dsm[i] === previous.dsm[i] && fixedDsm !== oldDsm) {
        dsmAfter = Math.fround(dsmAfter + (waterfront(fixedDsm) - waterfront(oldDsm)));
      }
      if (before.open[i] === previous.open[i] && fixedOpen !== oldOpen) {
        openAfter = Math.fround(openAfter + (waterfront(fixedOpen) - waterfront(oldOpen)));
      }
      if (dsmAfter !== before.dsm[i] || openAfter !== before.open[i]) {
        cell ??= { dsm: before.dsm.slice(), open: before.open.slice(), water: before.water, changed: 0 };
        cell.dsm[i] = dsmAfter;
        cell.open[i] = openAfter;
        cell.changed++;
      }
    }
    observe?.({ i, x, y, oldFace, face, dsmAfter, openAfter });
  }, true);
  return cell;
}
