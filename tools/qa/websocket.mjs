import { createHash, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createConnection } from 'node:net';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 32 * 1024 ** 2;
const utf8 = new TextDecoder('utf-8', { fatal: true });

export function encodeFrame(opcode, payload, { mask = randomBytes(4), fin = true } = {}) {
  const bytes = Buffer.from(payload);
  const length = bytes.length;
  const header = length < 126 ? 2 : length <= 65535 ? 4 : 10;
  const offset = header + (mask ? 4 : 0);
  const frame = Buffer.allocUnsafe(offset + length);
  frame[0] = opcode | (fin ? 128 : 0);
  frame[1] = (header === 2 ? length : header === 4 ? 126 : 127) | (mask ? 128 : 0);
  if (header === 4) frame.writeUInt16BE(length, 2);
  if (header === 10) frame.writeBigUInt64BE(BigInt(length), 2);
  if (mask) mask.copy(frame, header);
  bytes.copy(frame, offset);
  if (mask) for (let i = 0; i < length; i++) frame[offset + i] ^= mask[i & 3];
  return frame;
}

export class FrameReader {
  #header = Buffer.alloc(14);
  #headerBytes = 0;
  #headerSize = 2;
  #payload;
  #received = 0;
  #fragments = [];
  #total = 0;
  #closed = false;

  constructor(onFrame, { masked = false, maxMessage = MAX_MESSAGE } = {}) {
    this.onFrame = onFrame;
    this.masked = masked;
    this.maxMessage = maxMessage;
  }

  push(chunk) {
    for (let offset = 0; offset < chunk.length && !this.#closed;) {
      if (!this.#payload) {
        const copied = chunk.copy(this.#header, this.#headerBytes, offset,
          offset + this.#headerSize - this.#headerBytes);
        this.#headerBytes += copied;
        offset += copied;
        if (this.#headerBytes !== this.#headerSize) continue;
        const marker = this.#header[1] & 127;
        if (this.#headerSize === 2) {
          this.#headerSize += (marker < 126 ? 0 : marker === 126 ? 2 : 8) + (this.masked ? 4 : 0);
          if (this.#headerBytes !== this.#headerSize) continue;
        }
        this.#start(marker);
      }
      const copied = chunk.copy(this.#payload, this.#received, offset,
        offset + this.#payload.length - this.#received);
      this.#received += copied;
      offset += copied;
      if (this.#received === this.#payload.length) this.#finish();
    }
  }

  #start(marker) {
    const [first, second] = this.#header;
    const opcode = first & 15, fin = Boolean(first & 128), control = opcode >= 8;
    if ((first & 112) || Boolean(second & 128) !== this.masked ||
        ![0, 1, 8, 9, 10].includes(opcode) ||
        (control && (!fin || marker > 125)) ||
        (!control && (opcode === 0) !== Boolean(this.#fragments.length))) {
      throw new Error('Invalid WebSocket frame header');
    }
    const length = marker < 126 ? BigInt(marker) : marker === 126
      ? BigInt(this.#header.readUInt16BE(2)) : this.#header.readBigUInt64BE(2);
    if ((marker === 126 && length < 126n) || (marker === 127 && length <= 65535n) ||
        length > BigInt(this.maxMessage - (control ? 0 : this.#total))) {
      throw new Error('Invalid WebSocket payload length');
    }
    this.#payload = Buffer.allocUnsafe(Number(length));
  }

  #finish() {
    const opcode = this.#header[0] & 15, fin = Boolean(this.#header[0] & 128);
    const payload = this.#payload;
    if (this.masked) {
      const mask = this.#headerSize - 4;
      for (let i = 0; i < payload.length; i++) payload[i] ^= this.#header[mask + (i & 3)];
    }
    this.#headerSize = 2;
    this.#headerBytes = this.#received = 0;
    this.#payload = undefined;
    if (opcode >= 8) {
      if (opcode === 8) {
        if (payload.length === 1) throw new Error('Invalid WebSocket close payload');
        this.#closed = true;
      }
      this.onFrame(opcode, payload);
      return;
    }
    this.#fragments.push(payload);
    this.#total += payload.length;
    if (fin) {
      const message = this.#fragments.length === 1 ? payload : Buffer.concat(this.#fragments, this.#total);
      this.#fragments = [];
      this.#total = 0;
      this.onFrame(1, utf8.decode(message));
    }
  }
}

export function connectWebSocket(address, timeout = 5000, { signal } = {}) {
  const url = new URL(address);
  if (url.protocol !== 'ws:' || url.hostname !== '127.0.0.1' || url.username || url.password) {
    throw new Error('CDP must use a loopback WebSocket');
  }
  const key = randomBytes(16).toString('base64');
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  return new Promise((resolve, reject) => {
    const peer = new EventEmitter();
    const socket = createConnection({ host: url.hostname, port: Number(url.port) || 80, signal });
    const timer = setTimeout(() => socket.destroy(new Error('WebSocket handshake timed out')), timeout);
    let handshake = Buffer.alloc(0), open = false, failure;
    socket.setNoDelay(true);
    peer.send = message => {
      if (!open || socket.destroyed || socket.writableEnded) throw new Error('CDP socket is closed');
      socket.write(encodeFrame(1, message));
    };
    peer.close = () => socket.destroy();
    const reader = new FrameReader((opcode, payload) => {
      if (opcode === 1) peer.emit('message', payload);
      if (opcode === 9) socket.write(encodeFrame(10, payload));
      if (opcode === 8) socket.end(encodeFrame(8, payload));
    });
    socket.once('connect', () => socket.write([
      `GET ${url.pathname}${url.search} HTTP/1.1`, `Host: ${url.host}`,
      'Connection: Upgrade', 'Upgrade: websocket', 'Sec-WebSocket-Version: 13',
      `Sec-WebSocket-Key: ${key}`, '', '',
    ].join('\r\n')));
    socket.on('data', chunk => {
      try {
        if (open) { reader.push(chunk); return; }
        handshake = Buffer.concat([handshake, chunk]);
        const end = handshake.indexOf('\r\n\r\n');
        if (end > 8192 || (end < 0 && handshake.length > 8192)) throw new Error('Oversized WebSocket handshake');
        if (end < 0) return;
        const [status, ...lines] = handshake.toString('latin1', 0, end).split('\r\n');
        const headers = new Map(lines.map(line => {
          const colon = line.indexOf(':');
          return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()];
        }));
        if (!/^HTTP\/1\.1 101\b/.test(status) || headers.get('sec-websocket-accept') !== accept ||
            headers.get('upgrade')?.toLowerCase() !== 'websocket' ||
            !headers.get('connection')?.toLowerCase().split(/\s*,\s*/).includes('upgrade')) {
          throw new Error(`Invalid WebSocket upgrade (${status})`);
        }
        open = true;
        clearTimeout(timer);
        resolve(peer);
        const tail = handshake.subarray(end + 4);
        handshake = null;
        // The caller attaches CDP listeners when the promise resolves.
        queueMicrotask(() => {
          try { reader.push(tail); } catch (error) { socket.destroy(error); }
        });
      } catch (error) { socket.destroy(error); }
    });
    socket.on('error', error => { failure = error; });
    socket.once('close', () => {
      clearTimeout(timer);
      const error = failure ?? new Error('CDP socket closed');
      if (open) peer.emit('close', error);
      else reject(error);
    });
  });
}
