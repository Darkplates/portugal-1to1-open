import { entries as w346 } from './w346-sites.js';
import { planPicoFields } from '../../props/island-fields.js';
import { paintAbandonedPlots, picoMeshes } from './pico-geometry.js';
import { BF } from '../../../shared/enums.js';
import { project, tileOf } from '../../../shared/geo.js';
import { entries as w289 } from './w289-registry.js';
import { hasSummitRockPaths } from './summit-terrain.js';

const machicoClaims = new Map([
  [491718842, 'capela-dos-milagres-machico'],
  [165213323, 'forte-de-nossa-senhora-do-amparo'],
]);
const saoMiguelClaims = new Map(w289.flatMap(entry => entry.osmIds.map(id => [id, entry.id])));
// Zone 4 only. Derive the two worker gates from the surveyed anchor tiles.
const saoMiguelTiles = new Set(w289.map(entry => tileOf(0, ...project(entry.zone, entry.lon, entry.lat)).join('/')));

const ownerTiles = new Set(w346.map(entry =>
  [entry.zone,...tileOf(0,...project(entry.zone,entry.lon,entry.lat))].join('/')));
const islandClaims = new Map(w346.map(entry => [entry.osmIds[0],entry.id]));

export function build(tile, opts = {}) {
  if (hasSummitRockPaths(tile)) return { data: { summitRockPaths: true } };
  if (tile.zone === 1 && tile.level === 0 && tile.x === 6 && tile.y === -29 && tile.buildings) {
    const claims = tile.buildings.filter(row => row.flags & BF.LANDMARK && machicoClaims.get(row.id) === row.landmark)
      .map(row => row.landmark);
    return { data: { claims } };
  }
  if (tile.zone && tile.level === 0 && tile.buildings) {
    const local = tile.zone === 4 && saoMiguelTiles.has(`${tile.x}/${tile.y}`);
    if (local || ownerTiles.has([tile.zone,tile.x,tile.y].join('/'))) {
      const claims = tile.buildings.filter(row => row.flags & BF.LANDMARK && row.landmark &&
        (islandClaims.get(row.id) === row.landmark || (local && saoMiguelClaims.get(row.id) === row.landmark)))
        .map(row => row.landmark);
      return { data: { claims } };
    }
  }
  const plan = planPicoFields(tile);
  if (!plan) return {};
  paintAbandonedPlots(plan, tile.size);
  return {
    meshes: picoMeshes(plan, opts.quality === 'low' ? 0 : 1),
    data: { pico: { side: plan.n, mask: plan.ground } },
  };
}
