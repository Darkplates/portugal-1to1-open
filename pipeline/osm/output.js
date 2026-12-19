import { appendFileSync, createReadStream, createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { l2CellOf } from '../../shared/geo.js';

const CHUNK_BYTES = 128 * 1024;
const BUFFER_BYTES = 24 * 1024 * 1024;

async function compressFile(path) {
  const target = `${path}.gz`;
  await pipeline(createReadStream(path), createGzip(), createWriteStream(target, { flags: 'wx' }));
  const { size } = await stat(target);
  await unlink(path);
  return size;
}

export class FeatureOutput {
  #buffers = new Map();
  #files = new Set();
  #zones = new Set();
  #buffered = 0;
  #bucketRecords = 0;
  #places = 0;
  #routes = 0;

  constructor(dir) {
    this.dir = dir;
    this.placesPath = join(dir, 'places.ndjson');
    this.routesPath = join(dir, 'routes.ndjson');
    writeFileSync(this.placesPath, '', { flag: 'wx' });
    writeFileSync(this.routesPath, '', { flag: 'wx' });
  }

  #flush(path, buffer) {
    appendFileSync(path, buffer.lines.join(''), 'utf8');
    this.#buffered -= buffer.bytes;
    this.#buffers.delete(path);
  }

  #append(path, line, bytes) {
    let buffer = this.#buffers.get(path);
    if (!buffer) this.#buffers.set(path, buffer = { lines: [], bytes: 0 });
    buffer.lines.push(line);
    buffer.bytes += bytes;
    this.#buffered += bytes;
    if (buffer.bytes >= CHUNK_BYTES) this.#flush(path, buffer);
    while (this.#buffered > BUFFER_BYTES) {
      const [oldest, data] = this.#buffers.entries().next().value;
      this.#flush(oldest, data);
    }
  }

  feature(zone, record, bounds) {
    const [minX, minY] = l2CellOf(bounds[0] / 100, bounds[1] / 100);
    const [maxX, maxY] = l2CellOf(bounds[2] / 100, bounds[3] / 100);
    const dir = join(this.dir, String(zone));
    if (!this.#zones.has(zone)) {
      mkdirSync(dir);
      this.#zones.add(zone);
    }
    const line = `${JSON.stringify(record)}\n`;
    const bytes = Buffer.byteLength(line);
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        const path = join(dir, `${bx}_${by}.ndjson`);
        this.#files.add(path);
        this.#append(path, line, bytes);
        this.#bucketRecords++;
      }
    }
  }

  place(place) {
    const line = `${JSON.stringify(place)}\n`;
    this.#append(this.placesPath, line, Buffer.byteLength(line));
    this.#places++;
  }

  route(route) {
    const line = `${JSON.stringify(route)}\n`;
    this.#append(this.routesPath, line, Buffer.byteLength(line));
    this.#routes++;
  }

  async finish(threads) {
    for (const [path, buffer] of this.#buffers) this.#flush(path, buffer);
    const files = this.#files.values();
    let compressedBytes = 0;
    let failure;
    async function compress() {
      for (const path of files) {
        if (failure) break;
        try {
          const bytes = await compressFile(path);
          compressedBytes += bytes;
        } catch (error) {
          failure ??= error;
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(threads, 4, this.#files.size) }, compress));
    if (failure) throw failure;
    const routeBytes = await compressFile(this.routesPath);
    return { buckets: this.#files.size, bucketRecords: this.#bucketRecords, places: this.#places,
      compressedBytes, routes: this.#routes, routeBytes };
  }
}
