import { parentPort } from 'node:worker_threads';
import { decodePbfBlob } from './pbf-decode.js';

parentPort.on('message', ({ type, bytes, pass }) => {
  try {
    const value = decodePbfBlob(type, bytes, pass);
    const transfers = [];
    for (const { ids, lats, lons } of value.nodes ?? []) transfers.push(ids.buffer, lats.buffer, lons.buffer);
    parentPort.postMessage({ value }, transfers);
  } catch (error) {
    parentPort.postMessage({ error });
  }
});
