import { makeMockTile } from './mock.js';
import { timeStage } from '../workers/timing.js';

export async function loadTile(request, signal, timings) {
  const { mock, zone, level, x, y } = request;
  if (mock) return makeMockTile(zone, level, x, y);
  const started = timings && performance.now();
  const response = await fetch(`/tiles/${zone}/${level}/${x}/${y}.bin`, { signal });
  const recordRead = () => {
    if (!timings) return;
    timings.fetch = performance.now() - started;
    const server = response.headers.get('server-timing');
    for (const match of server?.matchAll(/([\w-]+);dur=([\d.]+)/g) ?? []) {
      timings[`server.${match[1]}`] = Number(match[2]);
    }
  };
  if (response.status === 404) {
    recordRead();
    return null;
  }
  if (!response.ok) throw new Error(`Tile request failed with HTTP ${response.status}`);
  const [bytes, { decodeTile }] = await Promise.all([response.arrayBuffer(), import('../../shared/tilecodec.js')]);
  recordRead();
  signal?.throwIfAborted();
  return timeStage(timings, 'decode', () => decodeTile(bytes));
}
