import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';

export const MAX_MESSAGE_BYTES = 1024 * 1024;
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const CLOSE_TIMEOUT = 1000;
const textDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

class ProtocolError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function acceptKey(key) {
  return createHash('sha1').update(key + GUID).digest('base64');
}

export function handshakeStatus(request) {
  const { connection, upgrade, origin, host } = request.headers;
  const key = request.headers['sec-websocket-key'];
  if (request.method !== 'GET' || request.httpVersionMajor !== 1 || request.httpVersionMinor !== 1 ||
      !connection?.toLowerCase().split(',').some((token) => token.trim() === 'upgrade') ||
      upgrade?.toLowerCase() !== 'websocket' || !host ||
      typeof key !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(key) ||
      Buffer.from(key, 'base64').toString('base64') !== key) return 400;
  if (request.headers['sec-websocket-version'] !== '13') return 426;
  if (origin !== undefined) {
    try {
      const originUrl = new URL(origin);
      if (!['http:', 'https:'].includes(originUrl.protocol) || originUrl.origin !== origin ||
          originUrl.host !== new URL(`${originUrl.protocol}//${host}`).host) return 403;
    } catch {
      return 403;
    }
  }
  return 101;
}

export function encodeFrame(opcode, payload = Buffer.alloc(0)) {
  const bytes = typeof payload === 'string' ? Buffer.from(payload) : payload;
  const length = bytes.length;
  const headerSize = length < 126 ? 2 : length <= 0xffff ? 4 : 10;
  const frame = Buffer.allocUnsafe(headerSize + length);
  frame[0] = 0x80 | opcode;
  frame[1] = length < 126 ? length : headerSize === 4 ? 126 : 127;
  if (headerSize === 4) frame.writeUInt16BE(length, 2);
  if (headerSize === 10) frame.writeBigUInt64BE(BigInt(length), 2);
  frame.set(bytes, headerSize);
  return frame;
}

function decodeText(payload) {
  try {
    return textDecoder.decode(payload);
  } catch {
    throw new ProtocolError(1007, 'Invalid UTF-8');
  }
}

function validateClose(payload) {
  if (!payload.length) return;
  const code = payload.length >= 2 ? payload.readUInt16BE() : 0;
  if (!((code >= 1000 && code <= 1003) || (code >= 1007 && code <= 1014) ||
      (code >= 3000 && code <= 4999))) throw new ProtocolError(1002, 'Invalid close code');
  decodeText(payload.subarray(2));
}

export class FrameDecoder {
  constructor(onFrame) {
    this.onFrame = onFrame;
    this.header = Buffer.allocUnsafe(14);
    this.headerLength = 0;
    this.headerSize = 2;
    this.payload = null;
    this.payloadLength = 0;
    this.fragments = null;
    this.fragmentLength = 0;
    this.closed = false;
  }

  push(chunk) {
    let offset = 0;
    while (offset < chunk.length && !this.closed) {
      if (!this.payload) {
        const count = Math.min(this.headerSize - this.headerLength, chunk.length - offset);
        chunk.copy(this.header, this.headerLength, offset, offset + count);
        this.headerLength += count;
        offset += count;
        if (this.headerLength < this.headerSize) continue;
        if (this.headerSize === 2) {
          this.readPrefix();
          continue;
        }
        this.readLength();
      }

      const count = Math.min(this.payload.length - this.payloadLength, chunk.length - offset);
      chunk.copy(this.payload, this.payloadLength, offset, offset + count);
      offset += count;
      this.payloadLength += count;
      if (this.payloadLength === this.payload.length) this.finishFrame();
    }
  }

  readPrefix() {
    const first = this.header[0];
    this.opcode = first & 0x0f;
    this.fin = (first & 0x80) !== 0;
    this.lengthCode = this.header[1] & 0x7f;
    const control = this.opcode >= 8;
    if ((first & 0x70) || !(this.header[1] & 0x80) ||
        ![0, 1, 2, 8, 9, 10].includes(this.opcode) ||
        (control && (!this.fin || this.lengthCode > 125)) ||
        (!control && (this.opcode === 0) !== (this.fragments !== null))) {
      throw new ProtocolError(1002, 'Invalid frame header');
    }
    if (this.opcode === 2) throw new ProtocolError(1003, 'Only text messages are supported');
    this.headerSize = (this.lengthCode < 126 ? 2 : this.lengthCode === 126 ? 4 : 10) + 4;
  }

  readLength() {
    let length = this.lengthCode;
    if (length === 126) {
      length = this.header.readUInt16BE(2);
      if (length < 126) throw new ProtocolError(1002, 'Non-minimal payload length');
    } else if (length === 127) {
      const extended = this.header.readBigUInt64BE(2);
      if (extended <= 65535n || extended >> 63n) {
        throw new ProtocolError(1002, 'Invalid 64-bit payload length');
      }
      if (extended > BigInt(MAX_MESSAGE_BYTES)) throw new ProtocolError(1009, 'Message too large');
      length = Number(extended);
    }
    if (this.opcode < 8 && length + this.fragmentLength > MAX_MESSAGE_BYTES) {
      throw new ProtocolError(1009, 'Message too large');
    }
    this.payload = Buffer.allocUnsafe(length);
  }

  finishFrame() {
    const { opcode, fin, payload } = this;
    const mask = this.headerSize - 4;
    for (let i = 0; i < payload.length; i++) payload[i] ^= this.header[mask + (i & 3)];
    this.headerLength = 0;
    this.headerSize = 2;
    this.payload = null;
    this.payloadLength = 0;

    if (opcode >= 8) {
      if (opcode === 8) {
        validateClose(payload);
        this.closed = true;
      }
      this.onFrame(opcode, payload);
      return;
    }
    if (opcode === 1 && fin) {
      this.onFrame(1, decodeText(payload));
      return;
    }
    const length = this.fragmentLength + payload.length;
    if (!this.fragments || this.fragments.length < length) {
      const capacity = Math.min(MAX_MESSAGE_BYTES, Math.max(length, (this.fragments?.length ?? 0) * 2, 256));
      const expanded = Buffer.allocUnsafe(capacity);
      this.fragments?.copy(expanded, 0, 0, this.fragmentLength);
      this.fragments = expanded;
    }
    payload.copy(this.fragments, this.fragmentLength);
    this.fragmentLength = length;
    if (fin) {
      const message = decodeText(this.fragments.subarray(0, length));
      this.fragments = null;
      this.fragmentLength = 0;
      this.onFrame(1, message);
    }
  }
}

export class WebSocketPeer extends EventEmitter {
  constructor(socket, key) {
    super();
    this.socket = socket;
    this.closing = false;
    this.timer = null;
    this.decoder = new FrameDecoder((opcode, payload) => this.receive(opcode, payload));
    socket.setNoDelay(true);
    socket.setTimeout(0);
    socket.on('error', () => socket.destroy());
    socket.once('close', () => {
      this.closing = true;
      clearTimeout(this.timer);
      this.emit('close');
    });
    socket.on('data', (data) => this.feed(data));
    socket.write('HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${acceptKey(key)}\r\n\r\n`);
  }

  feed(data) {
    try {
      this.decoder.push(data);
    } catch (error) {
      this.decoder.closed = true;
      if (!(error instanceof ProtocolError)) {
        this.socket.destroy();
        return;
      }
      this.close(error.code, error.message);
      this.socket.end();
    }
  }

  receive(opcode, payload) {
    if (opcode === 8) {
      if (!this.closing) {
        this.startClose();
        this.socket.write(encodeFrame(8, payload));
      }
      this.socket.end();
    } else if (opcode === 9 && !this.closing) {
      if (this.socket.writableLength > MAX_MESSAGE_BYTES) this.close(1013, 'Slow consumer');
      else this.socket.write(encodeFrame(10, payload));
    } else if (opcode === 1 && !this.closing) {
      this.emit('text', payload);
    }
  }

  send(text, { snapshot = false } = {}) {
    if (this.closing || this.socket.destroyed) return false;
    if (text.length > MAX_MESSAGE_BYTES / 3 && Buffer.byteLength(text) > MAX_MESSAGE_BYTES) {
      this.close(1013, 'Message capacity exceeded');
      return false;
    }
    const buffered = this.socket.writableLength;
    if (buffered > MAX_MESSAGE_BYTES) {
      this.close(1013, 'Slow consumer');
      return false;
    }
    if (snapshot && buffered > 256 * 1024) return false;
    this.socket.write(encodeFrame(1, text));
    return true;
  }

  startClose() {
    this.closing = true;
    this.timer = setTimeout(() => this.socket.destroy(), CLOSE_TIMEOUT);
    this.timer.unref();
  }

  close(code = 1000, reason = '') {
    if (this.closing || this.socket.destroyed) return;
    this.startClose();
    const payload = Buffer.allocUnsafe(2 + Buffer.byteLength(reason));
    payload.writeUInt16BE(code);
    payload.write(reason, 2);
    this.socket.write(encodeFrame(8, payload));
  }
}
