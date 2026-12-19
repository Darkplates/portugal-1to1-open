const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export class ProtoReader {
  constructor(bytes) {
    this.bytes = bytes;
    this.pos = 0;
  }

  get done() {
    return this.pos === this.bytes.length;
  }

  // Most OSM fields fit in one or two bytes. Keep exact arithmetic for large values.
  varint(kind = 'uint') {
    const start = this.pos;
    let value = 0;
    let factor = 1;
    for (let i = 0; i < 10 && this.pos < this.bytes.length; i++) {
      const byte = this.bytes[this.pos++];
      if (i === 9 && byte > 1) throw new RangeError('Varint exceeds 64 bits');
      value += (byte & 127) * factor;
      if (byte < 128) {
        if (Number.isSafeInteger(value)) {
          return kind === 'sint' ? (value % 2 ? -(value + 1) / 2 : value / 2) : value;
        }
        let exact = 0n;
        for (let j = this.pos - 1; j >= start; j--) {
          exact = (exact << 7n) | BigInt(this.bytes[j] & 127);
        }
        if (kind === 'int') exact = BigInt.asIntN(64, exact);
        if (kind === 'sint') exact = (exact >> 1n) ^ -(exact & 1n);
        if (exact < -MAX_SAFE_BIGINT || exact > MAX_SAFE_BIGINT) {
          throw new RangeError('Protobuf integer exceeds JavaScript safe integer range');
        }
        return Number(exact);
      }
      factor *= 128;
    }
    throw new RangeError('Truncated protobuf varint');
  }

  key() {
    const key = this.varint();
    if (key < 8 || key > 0xffffffff) throw new RangeError('Invalid protobuf field number');
    return key;
  }

  take(length) {
    const start = this.pos;
    if (length > this.bytes.length - start) throw new RangeError('Truncated protobuf field');
    this.pos += length;
    return this.bytes.subarray(start, this.pos);
  }

  fieldBytes(key) {
    if ((key & 7) !== 2) throw new Error('Expected a length-delimited protobuf field');
    return this.take(this.varint());
  }

  fieldInt(key, kind) {
    if ((key & 7) !== 0) throw new Error('Expected a protobuf varint field');
    return this.varint(kind);
  }

  skip(key) {
    switch (key & 7) {
      case 0: {
        for (let i = 0; i < 10 && this.pos < this.bytes.length; i++) {
          const byte = this.bytes[this.pos++];
          if (i === 9 && byte > 1) throw new RangeError('Varint exceeds 64 bits');
          if (byte < 128) return;
        }
        throw new RangeError('Truncated protobuf varint');
      }
      case 1: this.take(8); break;
      case 2: this.take(this.varint()); break;
      case 5: this.take(4); break;
      default: throw new Error(`Unsupported protobuf wire type ${key & 7}`);
    }
  }
}

// Repeated numeric fields may be packed, split across fields, or sent one at a time.
export function collectPacked(reader, key, chunks) {
  if ((key & 7) === 0) {
    const start = reader.pos;
    reader.skip(key);
    chunks.push(reader.bytes.subarray(start, reader.pos));
  } else {
    const bytes = reader.fieldBytes(key);
    if (bytes.length > 0) chunks.push(bytes);
  }
}

export function packedCount(chunks) {
  let count = 0;
  for (const bytes of chunks) {
    for (let i = 0; i < bytes.length; i++) count += 1 - (bytes[i] >> 7);
    if (bytes[bytes.length - 1] >= 128) throw new RangeError('Truncated packed protobuf field');
  }
  return count;
}

export class PackedReader {
  constructor(chunks) {
    this.chunks = chunks;
    this.index = 0;
    this.reader = new ProtoReader(chunks[0] ?? new Uint8Array(0));
  }

  get done() {
    return this.reader.done && this.index + 1 >= this.chunks.length;
  }

  next(kind) {
    if (this.reader.done && this.index + 1 < this.chunks.length) {
      this.reader = new ProtoReader(this.chunks[++this.index]);
    }
    return this.reader.varint(kind);
  }
}
