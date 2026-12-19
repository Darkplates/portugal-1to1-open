import { coastBox } from '../ground/coast-source.js';
import { prepare } from '../../shared/regional-data.js';
import { cliffTransfers, prepareCliffMount } from './cliff-job.js';
import { hasHeadlandProfiles } from './headlands.js';

// Keep CPU builds in order across async regional reads. The sender transfers
// copies of the live attributes, so Ocean and the render cache keep ownership.
let queue = Promise.resolve();
globalThis.addEventListener('message', ({ data: { id, input, shards } }) => {
  queue = queue.then(async () => {
    try {
      const { tile } = input;
      if (hasHeadlandProfiles(tile, shards) && !tile.coastlines?.length) {
        const { zone, originX, originY, size } = tile;
        await prepare('coast', zone, coastBox(originX, originY, size));
      }
      const result = prepareCliffMount(input, shards);
      globalThis.postMessage({ id, result }, cliffTransfers(result));
    } catch (error) {
      globalThis.postMessage({ id, error: error.message });
    }
  });
});
