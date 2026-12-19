import { EventEmitter } from 'node:events';

const MAX_MESSAGE = 32 * 1024 ** 2;

// Chromium reads commands on fd 3 and writes NUL-terminated JSON to fd 4.
export function connectPipe(writable, readable) {
  const peer = new EventEmitter();
  let closed = false, chunks = [], length = 0;

  function close(error = new Error('CDP pipe closed')) {
    if (closed) return;
    closed = true;
    chunks = [];
    writable.destroy();
    readable.destroy();
    peer.emit('close', error);
  }

  peer.close = close;
  peer.send = message => {
    if (closed || writable.destroyed || writable.writableEnded) throw new Error('CDP pipe is closed');
    writable.write(message + '\0');
  };

  for (const stream of [readable, writable]) {
    stream.on('error', close);
    stream.once('close', () => close());
  }
  readable.once('end', () => close());
  readable.setEncoding('utf8');
  readable.on('data', chunk => {
    let start = 0;
    while (start < chunk.length && !closed) {
      const end = chunk.indexOf('\0', start);
      const part = chunk.slice(start, end === -1 ? chunk.length : end);
      length += part.length;
      if (length > MAX_MESSAGE) { close(new Error('Oversized CDP pipe message')); return; }
      chunks.push(part);
      if (end === -1) return;
      const message = chunks.join('');
      chunks = [];
      length = 0;
      peer.emit('message', message);
      start = end + 1;
    }
  });
  return peer;
}
