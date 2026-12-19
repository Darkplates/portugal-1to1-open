// Shared pieces of the map-data tools: a small streaming ustar writer and
// reader, the splitter that cuts the stream into fixed-size parts, and the
// entry-name checks. No dependencies. Used by pack-map-data.mjs (packing) and
// get-map-data.mjs (fetching and unpacking); nothing here touches the network.
import { createHash } from 'node:crypto';
import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';

export const BLOCK = 512;
export const MAX_PART_BYTES = 2 ** 31 - 1; // GitHub Release assets must stay under 2 GiB
export const DEFAULT_PART_BYTES = 1_900_000_000;
const MAX_ENTRY_BYTES = 8 ** 11 - 1; // largest size a ustar header can hold
const FLUSH_BYTES = 1024 * 1024;
const READ_BYTES = 1024 * 1024;

export const partName = (name, index) => `${name}.tar.part${String(index).padStart(2, '0')}`;
export const padLength = (size) => (BLOCK - (size % BLOCK)) % BLOCK;

// ---- Entry names -----------------------------------------------------------

// Returns null when `name` is a safe entry name inside `<folder>/`, else the reason.
export function checkEntryName(name, folder) {
  if (typeof name !== 'string' || name.length === 0) return 'empty name';
  if (name.includes('\0')) return 'NUL in name';
  if (name.includes('\\')) return 'backslash in name';
  if (name.startsWith('/')) return 'absolute path';
  if (/^[A-Za-z]:/.test(name)) return 'drive letter';
  if (!name.startsWith(`${folder}/`)) return `outside ${folder}/`;
  const segments = name.split('/');
  for (const segment of segments) {
    if (segment === '') return 'empty path segment';
    if (segment === '.' || segment === '..') return `"${segment}" path segment`;
    if (/[\x00-\x1f<>:"|?*]/.test(segment)) return 'character not allowed in a file name';
    if (/[. ]$/.test(segment)) return 'segment ends with a dot or space';
  }
  return segments.length > 1 ? null : 'no file name';
}

// ---- ustar headers ---------------------------------------------------------

function putOctal(buf, offset, length, value) {
  const digits = value.toString(8).padStart(length - 1, '0');
  if (digits.length > length - 1) throw new Error(`value ${value} does not fit a ${length}-byte tar field`);
  buf.write(digits, offset, 'latin1');
  buf[offset + length - 1] = 0;
}

function splitName(name) {
  const bytes = Buffer.from(name, 'utf8');
  if (bytes.length <= 100) return { name: bytes, prefix: Buffer.alloc(0) };
  for (let i = bytes.lastIndexOf(0x2f); i > 0; i = bytes.lastIndexOf(0x2f, i - 1)) {
    if (i <= 155 && bytes.length - i - 1 <= 100 && bytes.length - i - 1 > 0) {
      return { name: bytes.subarray(i + 1), prefix: bytes.subarray(0, i) };
    }
  }
  throw new Error(`entry name too long for a ustar header: ${name}`);
}

// One 512-byte ustar header. mtime 0, mode 644, empty owner fields.
export function buildHeader(name, size, { type = '0', linkname = '' } = {}) {
  if (size > MAX_ENTRY_BYTES) throw new Error(`file too large for a ustar header: ${name}`);
  const header = Buffer.alloc(BLOCK);
  const { name: short, prefix } = splitName(name);
  short.copy(header, 0);
  putOctal(header, 100, 8, 0o644);
  putOctal(header, 108, 8, 0);
  putOctal(header, 116, 8, 0);
  putOctal(header, 124, 12, size);
  putOctal(header, 136, 12, 0);
  header.fill(0x20, 148, 156);
  header.write(type, 156, 'latin1');
  header.write(linkname, 157, 'utf8');
  header.write('ustar\0', 257, 'latin1');
  header.write('00', 263, 'latin1');
  prefix.copy(header, 345);
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(sum.toString(8).padStart(6, '0'), 148, 'latin1');
  header[154] = 0;
  header[155] = 0x20;
  return header;
}

const cString = (buf, start, end) => {
  const stop = buf.indexOf(0, start);
  return buf.toString('utf8', start, stop === -1 || stop > end ? end : stop);
};

function parseOctal(buf, start, end, what) {
  if (buf[start] & 0x80) throw new Error(`unsupported tar number encoding in ${what}`);
  const text = buf.toString('latin1', start, end).replace(/[\0 ]+$/g, '').replace(/^ +/, '');
  if (!/^[0-7]+$/.test(text)) throw new Error(`bad tar ${what} field`);
  return parseInt(text, 8);
}

// Parses and validates one header block. Returns { name, size, type, linkname }.
export function parseHeader(block) {
  let stored = 0;
  try { stored = parseOctal(block, 148, 156, 'checksum'); } catch { throw new Error('bad tar header checksum'); }
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 0x20 : block[i];
  if (sum !== stored) throw new Error('bad tar header checksum');
  if (block.toString('latin1', 257, 262) !== 'ustar') throw new Error('not a ustar archive');
  const type = block[156] === 0 ? '0' : String.fromCharCode(block[156]);
  const prefix = cString(block, 345, 500);
  const base = cString(block, 0, 100);
  return {
    name: prefix ? `${prefix}/${base}` : base,
    size: parseOctal(block, 124, 136, 'size'),
    type,
    linkname: cString(block, 157, 257),
  };
}

// ---- Streaming reader ------------------------------------------------------

// Feed archive bytes with push(); `handler` receives begin(entry), data(buf), end(entry).
// Only regular files are accepted; any other entry type stops with an error.
export class TarExtractor {
  constructor(handler) {
    this.handler = handler;
    this.state = 'header';
    this.header = Buffer.alloc(BLOCK);
    this.filled = 0;
    this.zeroBlocks = 0;
    this.remaining = 0;
    this.padding = 0;
    this.entry = null;
    this.done = false;
    this.files = 0;
  }

  async push(chunk) {
    let pos = 0;
    while (pos < chunk.length && !this.done) {
      if (this.state === 'header') {
        const take = Math.min(BLOCK - this.filled, chunk.length - pos);
        chunk.copy(this.header, this.filled, pos, pos + take);
        this.filled += take;
        pos += take;
        if (this.filled === BLOCK) {
          this.filled = 0;
          await this.#onHeader();
        }
      } else if (this.state === 'data') {
        const take = Math.min(this.remaining, chunk.length - pos);
        await this.handler.data(chunk.subarray(pos, pos + take));
        this.remaining -= take;
        pos += take;
        if (this.remaining === 0) await this.#finishEntry();
      } else {
        const take = Math.min(this.padding, chunk.length - pos);
        this.padding -= take;
        pos += take;
        if (this.padding === 0) this.state = 'header';
      }
    }
  }

  finish() {
    if (!this.done) throw new Error('the archive ends early (missing or truncated part?)');
  }

  async #onHeader() {
    if (this.header.every(byte => byte === 0)) {
      if (++this.zeroBlocks === 2) this.done = true;
      return;
    }
    if (this.zeroBlocks) throw new Error('corrupt archive: data after an end block');
    const entry = parseHeader(this.header);
    if (['x', 'g', 'L', 'K'].includes(entry.type)) throw new Error(`unsupported tar extension header for "${entry.name}"`);
    if (entry.type !== '0') throw new Error(`unsupported entry type "${entry.type}" for "${entry.name}" (only regular files are allowed)`);
    this.entry = entry;
    this.files++;
    await this.handler.begin(entry);
    this.remaining = entry.size;
    this.padding = padLength(entry.size);
    if (entry.size === 0) await this.#finishEntry();
    else this.state = 'data';
  }

  async #finishEntry() {
    await this.handler.end(this.entry);
    this.entry = null;
    this.state = this.padding > 0 ? 'pad' : 'header';
  }
}

// ---- Writing: walk, tar, split ---------------------------------------------

// Depth-first walk, one folder at a time, names sorted in each folder.
// Names starting with "." are left out. Yields { rel, abs } for regular files only.
export async function* walkFiles(root, relPrefix) {
  const dirents = await readdir(root, { withFileTypes: true });
  dirents.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const dirent of dirents) {
    if (dirent.name.startsWith('.')) continue;
    const rel = `${relPrefix}/${dirent.name}`;
    const abs = join(root, dirent.name);
    if (dirent.isDirectory()) yield* walkFiles(abs, rel);
    else if (dirent.isFile()) yield { rel, abs };
    else throw new Error(`unsupported entry (not a regular file or folder): ${abs}`);
  }
}

// Cuts a byte stream into parts of exactly `partBytes` (the last one shorter),
// hashing each while writing. Cuts may fall anywhere.
export class PartSplitter {
  constructor({ dir, name, partBytes, onPart }) {
    this.dir = dir;
    this.name = name;
    this.partBytes = partBytes;
    this.parts = [];
    this.pending = [];
    this.pendingBytes = 0;
    this.total = 0;
    this.handle = null;
    this.hash = null;
    this.used = 0;
    this.onPart = onPart;
  }

  async write(buf) {
    this.pending.push(buf);
    this.pendingBytes += buf.length;
    if (this.pendingBytes >= FLUSH_BYTES) await this.#flush();
  }

  async #flush() {
    if (!this.pendingBytes) return;
    let buf = this.pending.length === 1 ? this.pending[0] : Buffer.concat(this.pending);
    this.pending = [];
    this.pendingBytes = 0;
    while (buf.length) {
      if (!this.handle) {
        const file = partName(this.name, this.parts.length + 1);
        this.handle = await open(join(this.dir, file), 'wx');
        this.hash = createHash('sha256');
        this.used = 0;
        this.current = file;
      }
      const take = Math.min(this.partBytes - this.used, buf.length);
      const piece = buf.subarray(0, take);
      await this.handle.write(piece);
      this.hash.update(piece);
      this.used += take;
      this.total += take;
      buf = buf.subarray(take);
      if (this.used === this.partBytes) await this.#closePart();
    }
  }

  async #closePart() {
    await this.handle.close();
    this.parts.push({ name: this.current, bytes: this.used, sha256: this.hash.digest('hex') });
    this.handle = null;
    this.onPart?.(this.parts.at(-1));
  }

  async finish() {
    await this.#flush();
    if (this.handle) await this.#closePart();
    return { parts: this.parts, tarBytes: this.total };
  }
}

// Writes `files` (async or sync iterable of { rel, abs }) as one ustar stream into `sink.write`.
// Returns { files, bytes } (bytes = sum of file sizes). `onFile` is called after each file.
export async function writeTar(files, sink, onFile) {
  let count = 0, bytes = 0;
  const chunk = Buffer.allocUnsafe(READ_BYTES);
  for await (const { rel, abs } of files) {
    const problem = checkEntryName(rel, rel.split('/')[0]);
    if (problem) throw new Error(`cannot pack "${rel}": ${problem}`);
    const handle = await open(abs, 'r');
    try {
      const { size } = await handle.stat();
      await sink.write(buildHeader(rel, size));
      let left = size;
      while (left > 0) {
        const { bytesRead } = await handle.read(chunk, 0, Math.min(left, READ_BYTES), null);
        if (bytesRead === 0) throw new Error(`file changed while packing: ${abs}`);
        await sink.write(Buffer.from(chunk.subarray(0, bytesRead)));
        left -= bytesRead;
      }
      const pad = padLength(size);
      if (pad) await sink.write(Buffer.alloc(pad));
      count++;
      bytes += size;
    } finally {
      await handle.close();
    }
    onFile?.(count, bytes);
  }
  await sink.write(Buffer.alloc(BLOCK * 2));
  return { files: count, bytes };
}

// ---- Progress --------------------------------------------------------------

// Returns a function that prints `message()` at most every `intervalMs`.
export function throttled(print, intervalMs = 5000) {
  let last = Date.now();
  return (message) => {
    const now = Date.now();
    if (now - last >= intervalMs) {
      last = now;
      print(typeof message === 'function' ? message() : message);
    }
  };
}

export const formatBytes = (n) => (n >= 2 ** 30 ? `${(n / 2 ** 30).toFixed(2)} GiB` : n >= 2 ** 20 ? `${(n / 2 ** 20).toFixed(1)} MiB` : `${n} B`);
