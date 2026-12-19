import { createReadStream } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { decodeBlobHeader } from './pbf-decode.js';

export const DEFAULT_THREADS = Math.max(1, Math.min(8, availableParallelism() - 1));

async function* frames(path) {
  const stream = createReadStream(path, { highWaterMark: 1024 * 1024 });
  const chunks = stream[Symbol.asyncIterator]();
  let chunk = Buffer.alloc(0);
  let cursor = 0;
  let offset = 0;
  let headerSeen = false;

  async function take(size, { eof = false, transferable = false } = {}) {
    if (chunk.length === cursor) {
      const next = await chunks.next();
      if (next.done && eof) return null;
      if (next.done) throw new Error(`Truncated PBF at byte ${offset}`);
      chunk = next.value;
      cursor = 0;
    }
    if (!transferable && chunk.length - cursor >= size) {
      const data = chunk.subarray(cursor, cursor + size);
      cursor += size;
      offset += size;
      return data;
    }
    const data = Buffer.allocUnsafeSlow(size);
    let written = 0;
    while (written < size) {
      if (chunk.length === cursor) {
        const next = await chunks.next();
        if (next.done) throw new Error(`Truncated PBF at byte ${offset + written}`);
        chunk = next.value;
        cursor = 0;
      }
      const length = Math.min(chunk.length - cursor, size - written);
      chunk.copy(data, written, cursor, cursor + length);
      written += length;
      cursor += length;
    }
    offset += size;
    return data;
  }

  try {
    for (;;) {
      const start = offset;
      const prefix = await take(4, { eof: true });
      if (!prefix) break;
      const headerSize = prefix.readUInt32BE();
      if (headerSize === 0 || headerSize >= 64 * 1024) throw new Error(`Invalid PBF header size at byte ${start}`);
      const { type, size } = decodeBlobHeader(await take(headerSize));
      if (!headerSeen && type !== 'OSMHeader') throw new Error('PBF does not start with OSMHeader');
      const bytes = await take(size, { transferable: true });
      if (type === 'OSMHeader') {
        if (headerSeen) throw new Error(`Duplicate OSMHeader at byte ${start}`);
        headerSeen = true;
      } else if (type !== 'OSMData') {
        continue;
      }
      yield { type, bytes, offset: start };
    }
    if (!headerSeen) throw new Error('PBF is missing OSMHeader');
  } finally {
    stream.destroy();
  }
}

function makeSlot() {
  const worker = new Worker(new URL('./pbf-worker.js', import.meta.url));
  let resolve;
  let failure;
  function settle(result) {
    resolve?.(result);
    resolve = undefined;
  }
  worker.on('message', settle);
  worker.on('error', error => {
    failure = error;
    settle({ error });
  });
  worker.on('exit', code => {
    failure ??= new Error(`PBF worker exited with code ${code}`);
    settle({ error: failure });
  });
  return {
    decode(frame, pass) {
      if (failure) return Promise.resolve({ error: failure });
      return new Promise(finish => {
        resolve = finish;
        try {
          worker.postMessage({ ...frame, pass }, [frame.bytes.buffer]);
        } catch (error) {
          settle({ error });
        }
      });
    },
    close: () => worker.terminate(),
  };
}

/** Stream decoded blocks in file order with at most one outstanding block per worker. */
export async function* readPbf(path, { threads = DEFAULT_THREADS, pass = 'all' } = {}) {
  if (!Number.isSafeInteger(threads) || threads < 1) throw new RangeError('Expected a positive worker count');
  if (!['all', 'nodes', 'ways', 'relations', 'shapes'].includes(pass)) throw new Error(`Unknown PBF pass: ${pass}`);
  const slots = [];
  const idle = [];
  const pending = [];
  async function take() {
    const { slot, result, offset } = pending.shift();
    const { value, error } = await result;
    if (error) throw new Error(`PBF block at byte ${offset}: ${error.message}`, { cause: error });
    idle.push(slot);
    return value;
  }
  try {
    for (let i = 0; i < threads; i++) {
      const slot = makeSlot();
      slots.push(slot);
      idle.push(slot);
    }
    for await (const frame of frames(path)) {
      if (!idle.length) yield await take();
      const slot = idle.pop();
      pending.push({ slot, result: slot.decode(frame, pass), offset: frame.offset });
      // Check required features before consuming data blocks.
      if (frame.type === 'OSMHeader') yield await take();
    }
    while (pending.length) yield await take();
  } finally {
    await Promise.all(slots.map(slot => slot.close()));
  }
}
