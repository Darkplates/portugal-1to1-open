import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { urbanNeighbourhoodRequests } from '../../client/engine/urban-neighbours.js';
import { decodeTile } from '../../shared/tilecodec.js';

export const YARD_FIXTURES = Object.freeze({
  'Glória do Ribatejo': [-86, -136],
  'Ervedosa do Douro': [108, 325],
  'Santarém': [-94, -94],
});

export function yardFixture(name, edition = 8) {
  const [x, y] = YARD_FIXTURES[name];
  return yardTileFixture(x, y, edition);
}

export function yardTileFixture(x, y, edition = 8) {
  const dir = new URL(`../../data/tiles-v${edition}/0/0/`, import.meta.url);
  const read = ({ x, y }) => {
    try { return decodeTile(gunzipSync(readFileSync(new URL(`${x}/${y}.bin.gz`, dir)))); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }
  };
  const tile = read({ x, y });
  if (!tile) return;
  const neighbours = (urbanNeighbourhoodRequests(tile) ?? []).filter(a => a.x !== x || a.y !== y).map(read).filter(Boolean);
  const infillPlan = planBuildingInfill(tile, { neighbours });
  return { tile, opts: { level: 0, detail: 1, quality: 'high', neighbours, infillPlan } };
}
