import { urbanCentresForTile } from '../../client/buildings/urban-infill.js';
import { urbanNeighbourhood } from '../../client/engine/urban-neighbours.js';
import { tileKey } from '../../client/engine/lod.js';

export const controls = [
  ['Santarém', -94, -94],
  ['Torres Novas', -69, -41],
  ['Cartaxo', -111, -110],
];

export function centreControl(x, y) {
  const address = { zone: 0, level: 0, x, y };
  const centre = urbanCentresForTile(address)[0];
  const neighbourhood = urbanNeighbourhood(address);
  const owners = neighbourhood.requests.filter(entry => urbanCentresForTile(entry)?.includes(centre));
  const first = tileKey(0, 0, x, y);
  owners.sort((a, b) => Number(b.key === first) - Number(a.key === first));
  return { neighbourhood, owners };
}

export function scopedWorker(listenForTiles, load) {
  let handler, finish, id = 0;
  listenForTiles({
    addEventListener(_type, receive) { handler = receive; },
    postMessage(data, buffers) { finish(structuredClone(data, { transfer: buffers })); },
  }, load);
  return {
    retain(keys) { handler({ data: { type: 'urban-scope', keys } }); },
    run(request) {
      return new Promise(resolve => {
        finish = resolve;
        handler({ data: { type: 'load', id: ++id, request } });
      });
    },
  };
}
