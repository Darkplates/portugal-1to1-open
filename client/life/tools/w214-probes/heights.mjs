import { insidePolygon } from '../../../decor/sites.js';
import { DECK_AREA_LIFT } from '../../../ground/decks.js';
import { terrainSampler } from '../../../ground/terrain.js';
import { sampleLane, samplePath } from '../../graph.js';
import { replayCrowdWeather } from '../../measure-crowd-weather.mjs';
import { plazaCrowdViews, plazaReplayInput } from '../../measure-plaza-crowds.mjs';

export const plazaHeightSites = [
  { camera: 'comercio-arch', ids: [677181958], tiles: ['-171/-208'] },
  { camera: 'aliados-arch', ids: [-3012011, -14169425, 226668149], tiles: ['-79/320', '-79/321'] },
  { camera: 'rossio-crowd-close', ids: [1317749306], tiles: ['-172/-207', '-171/-207', '-172/-206', '-171/-206'] },
  { camera: 'liberdade', ids: [-14169426, 395126874, 215138083], tiles: ['-79/320'] },
  { camera: 'giraldo', ids: [221910079], tiles: ['38/-238'] },
  { camera: 'viana-republica', ids: [1097840527], tiles: ['-114/439'] },
];

export async function auditPlazaHeights({ camera, ids }) {
  const view = { ...plazaCrowdViews.find(view => view.name === camera), weather: 'clear_nortada' };
  const input = await plazaReplayInput(view, undefined, { radius: 300 });
  const report = { vertices: 0, samples: 0, vertex: { dz: 0 }, profile: { dz: 0 }, live: { dz: 0 }, pieces: [] };
  const payloads = new Map(input.tiles.map(payload => [payload.key, payload]));
  const run = await replayCrowdWeather(view, input, { settleSeconds: 0, inspect(life) {
    for (const [key, tile] of life.simulation.graph.tiles) {
      const { zone, originX, originY } = tile;
      const ground = terrainSampler(payloads.get(key));
      function record(kind, lane, e, n, h, expected) {
        const dz = h - expected;
        if (!Number.isFinite(dz) || Math.abs(dz) > Math.abs(report[kind].dz)) {
          report[kind] = { dz, h, expected, e, n, path: lane.path.id, source: lane.path.source };
        }
      }
      for (const square of tile.squares) {
        if (!ids.includes(square.capacityId ?? square.osmId)) continue;
        report.pieces.push(`${square.osmId}@${key}`);
        function expectedHeight(e, n, height) {
          const { deck } = square;
          return deck && insidePolygon(deck.rings, e - originX, n - originY)
            ? Math.max(height, deck.floor) + DECK_AREA_LIFT : height;
        }
        for (const lane of square.lanes) {
          if (lane.dir !== 1) continue;
          const { path } = lane;
          for (let i = 0; i < path.points.length; i += 3) {
            const [e, n, h] = path.points.subarray(i, i + 3);
            report.vertices++;
            record('vertex', lane, e, n, h, expectedHeight(e, n, ground(e - originX, n - originY)));
          }
          const steps = Math.ceil(path.length / .25), at = {};
          for (let i = 0; i <= steps; i++) {
            const distance = path.length * i / steps;
            samplePath(path, distance, at);
            record('profile', lane, at.e, at.n, at.h, expectedHeight(at.e, at.n, ground(at.e - originX, at.n - originY)));
            for (const lateral of [-.65, 0, .65]) {
              sampleLane(lane, distance, at, lateral);
              const expected = input.collision.ground(zone, at.e, at.n)?.h ?? ground(at.e - originX, at.n - originY);
              report.samples++;
              record('live', lane, at.e, at.n, at.h, expectedHeight(at.e, at.n, expected));
            }
          }
        }
      }
    }
  } });
  run.dispose();
  return report;
}

if (import.meta.main) {
  for (const site of plazaHeightSites) console.log(JSON.stringify({ camera: site.camera, ...await auditPlazaHeights(site) }));
}
