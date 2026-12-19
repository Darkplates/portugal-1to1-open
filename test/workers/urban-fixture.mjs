import { LC, ROAD, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { tileKey } from '../../client/engine/lod.js';
import { listenForTiles } from '../../client/workers/tile-worker.js';

const road = (id, ...coords) => ({ id, cls: ROAD.RESIDENTIAL, pts: Float32Array.from(coords),
  z: new Float32Array(coords.length / 2), surface: SURF.SETT, width: 4, layer: 0, flags: 0 });

export function urbanFixture() {
  const tiles = new Map();
  for (const [y, south] of [[-94, 239], [-93, 10]]) {
    const north = south + 60;
    for (const x of [-94, -93]) {
      const west = x === -94;
      const tile = emptyTile(0, 0, x, y);
      tile.key = tileKey(0, 0, x, y);
      tile.landcover.cls.fill(LC.RESIDENTIAL);
      const [a, b, wall] = west ? [459, 512, 459] : [0, 42, 42];
      const id = (y + 94) * 4 + 1;
      tile.roads.push(road(id, a, south, b, south), road(id + 1, a, north, b, north),
        road(id + (west ? 2 : 3), wall, south, wall, north));
      tiles.set(tile.key, tile);
    }
  }
  return tiles;
}

export function workerHarness(load) {
  let handler, id = 0;
  const pending = new Map();
  listenForTiles({
    addEventListener(_type, receive) { handler = receive; },
    postMessage(data, buffers) {
      pending.get(data.id)(structuredClone(data, { transfer: buffers }));
      pending.delete(data.id);
    },
  }, load);
  return {
    start(tile) {
      const job = ++id;
      const done = new Promise(resolve => {
        pending.set(job, resolve);
        const { key, zone, level, x, y } = tile;
        handler({ data: { id: job, type: 'load',
          request: { key, zone, level, x, y, baseOnly: true, pluginIds: [], quality: 'high' } } });
      });
      return { done, cancel: () => handler({ data: { type: 'cancel', id: job } }) };
    },
  };
}
