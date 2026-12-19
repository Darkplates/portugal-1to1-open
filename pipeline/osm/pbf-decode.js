import { inflateSync } from 'node:zlib';
import { collectPacked, packedCount, PackedReader, ProtoReader } from './protobuf.js';
import { BASIN_TAG_KEYS, RELATION_TAG_KEYS, TAG_KEYS } from './tags.js';

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
export const MAX_BLOB_SIZE = 32 * 1024 * 1024;

export function decodeBlobHeader(bytes) {
  const reader = new ProtoReader(bytes);
  let type;
  let size;
  while (!reader.done) {
    const key = reader.key();
    switch (key >>> 3) {
      case 1: type = utf8.decode(reader.fieldBytes(key)); break;
      case 3: size = reader.fieldInt(key); break;
      default: reader.skip(key);
    }
  }
  if (!type || !(size > 0 && size <= MAX_BLOB_SIZE)) throw new Error('Invalid PBF blob header');
  return { type, size };
}

function decodeBlob(bytes) {
  const reader = new ProtoReader(bytes);
  let raw;
  let size;
  let zlib;
  let unsupported;
  while (!reader.done) {
    const key = reader.key();
    const field = key >>> 3;
    switch (field) {
      case 1: raw = reader.fieldBytes(key); break;
      case 2: size = reader.fieldInt(key); break;
      case 3: zlib = reader.fieldBytes(key); break;
      case 4: case 5: case 6: case 7:
        unsupported = field;
        reader.skip(key);
        break;
      default: reader.skip(key);
    }
  }
  if (unsupported !== undefined) throw new Error(`Unsupported PBF compression field ${unsupported}`);
  if (raw && !zlib && (size === undefined || size === raw.length)) return raw;
  if (!raw && zlib && size >= 0 && size <= MAX_BLOB_SIZE) {
    const inflated = inflateSync(zlib, { maxOutputLength: Math.max(1, size) });
    if (inflated.length === size) return inflated;
  }
  throw new Error('Invalid PBF blob or uncompressed size');
}

function readHeader(bytes) {
  const reader = new ProtoReader(bytes);
  const header = { requiredFeatures: [], optionalFeatures: [] };
  while (!reader.done) {
    const key = reader.key();
    switch (key >>> 3) {
      case 1: {
        const bounds = new ProtoReader(reader.fieldBytes(key));
        const fields = [null, 'left', 'right', 'top', 'bottom'];
        header.bbox = {};
        while (!bounds.done) {
          const field = bounds.key();
          const name = fields[field >>> 3];
          if (name) header.bbox[name] = bounds.fieldInt(field, 'sint') / 1e9;
          else bounds.skip(field);
        }
        break;
      }
      case 4: header.requiredFeatures.push(utf8.decode(reader.fieldBytes(key))); break;
      case 5: header.optionalFeatures.push(utf8.decode(reader.fieldBytes(key))); break;
      case 16: header.writingProgram = utf8.decode(reader.fieldBytes(key)); break;
      case 17: header.source = utf8.decode(reader.fieldBytes(key)); break;
      case 32: header.replicationTimestamp = reader.fieldInt(key, 'int'); break;
      case 33: header.replicationSequence = reader.fieldInt(key, 'int'); break;
      case 34: header.replicationBaseUrl = utf8.decode(reader.fieldBytes(key)); break;
      default: reader.skip(key);
    }
  }
  for (const feature of header.requiredFeatures) {
    if (feature !== 'OsmSchema-V0.6' && feature !== 'DenseNodes') {
      throw new Error(`Unsupported required PBF feature: ${feature}`);
    }
  }
  return header;
}

function stringTable(bytes) {
  const entries = [];
  const reader = new ProtoReader(bytes);
  while (!reader.done) {
    const key = reader.key();
    if ((key >>> 3) === 1) entries.push(reader.fieldBytes(key));
    else reader.skip(key);
  }
  if (entries.length === 0 || entries[0].length !== 0) throw new Error('Missing empty PBF string at index zero');
  return index => {
    const entry = entries[index];
    if (entry === undefined) throw new RangeError(`Invalid PBF string index ${index}`);
    if (typeof entry === 'string') return entry;
    return entries[index] = utf8.decode(entry);
  };
}

function setTag(target, key, value, string, relation, shape = false) {
  const name = string(key);
  if (TAG_KEYS.has(name) || (relation && RELATION_TAG_KEYS.has(name)) || (shape && BASIN_TAG_KEYS.has(name))) {
    target[name] = string(value);
  } else string(value);
}

function readTags(keys, values, string, relation = false, shape = false) {
  const k = new PackedReader(keys);
  const v = new PackedReader(values);
  const tags = {};
  while (!k.done && !v.done) setTag(tags, k.next(), v.next(), string, relation, shape);
  if (!k.done || !v.done) throw new Error('Mismatched PBF tag keys and values');
  return tags;
}

function isPoint(tags) {
  for (const key in tags) if (key !== 'ele') return true;
  return false;
}

function coordinate(raw, scale, offset, limit) {
  const value = Math.round((offset + scale * raw) / 100);
  if (!Number.isSafeInteger(value) || Math.abs(value) > limit) throw new RangeError('Invalid PBF node coordinate');
  return value;
}

function addDelta(previous, delta) {
  const value = previous + delta;
  if (!Number.isSafeInteger(value)) throw new RangeError('PBF delta exceeds JavaScript safe integer range');
  return value;
}

function decodeDense(bytes, block) {
  const reader = new ProtoReader(bytes);
  const ids = [], lats = [], lons = [], tags = [];
  while (!reader.done) {
    const key = reader.key();
    switch (key >>> 3) {
      case 1: collectPacked(reader, key, ids); break;
      case 8: collectPacked(reader, key, lats); break;
      case 9: collectPacked(reader, key, lons); break;
      case 10: collectPacked(reader, key, tags); break;
      default: reader.skip(key); // DenseInfo contains metadata only.
    }
  }
  const count = packedCount(ids);
  const nodes = { ids: new Float64Array(count), lats: new Int32Array(count), lons: new Int32Array(count), tagged: [] };
  const idReader = new PackedReader(ids);
  const latReader = new PackedReader(lats);
  const lonReader = new PackedReader(lons);
  const tagReader = new PackedReader(tags);
  const hasTags = !tagReader.done;
  let id = 0, lat = 0, lon = 0;
  for (let i = 0; i < count; i++) {
    id = addDelta(id, idReader.next('sint'));
    lat = addDelta(lat, latReader.next('sint'));
    lon = addDelta(lon, lonReader.next('sint'));
    nodes.ids[i] = id;
    nodes.lats[i] = coordinate(lat, block.scale, block.latOffset, 900000000);
    nodes.lons[i] = coordinate(lon, block.scale, block.lonOffset, 1800000000);
    if (hasTags) {
      let key = tagReader.next();
      if (key === 0) continue;
      const selected = {};
      do {
        setTag(selected, key, tagReader.next(), block.string, false);
        key = tagReader.next();
      } while (key !== 0);
      if (isPoint(selected)) nodes.tagged.push({ index: i, tags: selected });
    }
  }
  if (!latReader.done || !lonReader.done || !tagReader.done) throw new Error('Mismatched PBF dense node fields');
  return nodes;
}

function decodeNode(bytes, block) {
  const reader = new ProtoReader(bytes);
  const keys = [], values = [];
  let id, lat, lon;
  while (!reader.done) {
    const key = reader.key();
    switch (key >>> 3) {
      case 1: id = reader.fieldInt(key, 'sint'); break;
      case 2: collectPacked(reader, key, keys); break;
      case 3: collectPacked(reader, key, values); break;
      case 8: lat = reader.fieldInt(key, 'sint'); break;
      case 9: lon = reader.fieldInt(key, 'sint'); break;
      default: reader.skip(key);
    }
  }
  if (id === undefined) throw new Error('PBF node has no id');
  return {
    id, tags: readTags(keys, values, block.string),
    lat: coordinate(lat, block.scale, block.latOffset, 900000000),
    lon: coordinate(lon, block.scale, block.lonOffset, 1800000000),
  };
}

function decodeWayOrRelation(bytes, string, relation) {
  const reader = new ProtoReader(bytes);
  const keys = [], values = [], refs = [], roles = [], types = [];
  let id;
  while (!reader.done) {
    const key = reader.key();
    switch (key >>> 3) {
      case 1: id = reader.fieldInt(key, 'int'); break;
      case 2: collectPacked(reader, key, keys); break;
      case 3: collectPacked(reader, key, values); break;
      case 8: collectPacked(reader, key, relation ? roles : refs); break;
      case 9: if (relation) collectPacked(reader, key, refs); else reader.skip(key); break;
      case 10: if (relation) collectPacked(reader, key, types); else reader.skip(key); break;
      default: reader.skip(key);
    }
  }
  if (id === undefined) throw new Error('PBF way or relation has no id');
  const tags = readTags(keys, values, string, relation, true);
  const refsReader = new PackedReader(refs);
  let ref = 0;
  if (!relation) {
    const wayRefs = new Float64Array(packedCount(refs));
    for (let i = 0; i < wayRefs.length; i++) {
      ref = addDelta(ref, refsReader.next('sint'));
      wayRefs[i] = ref;
    }
    return { id, tags, refs: wayRefs };
  }
  const { type = '', ...selected } = tags;
  const roleReader = new PackedReader(roles);
  const typeReader = new PackedReader(types);
  const members = [];
  while (!refsReader.done) {
    ref = addDelta(ref, refsReader.next('sint'));
    const kind = typeReader.next();
    if (kind > 2) throw new Error(`Invalid PBF member type ${kind}`);
    members.push({ id: ref, kind, role: string(roleReader.next()) });
  }
  if (!roleReader.done || !typeReader.done) throw new Error('Mismatched PBF relation member fields');
  return { id, type, tags: selected, members };
}

function decodePrimitiveBlock(bytes, pass) {
  const block = { scale: 100, latOffset: 0, lonOffset: 0 };
  const groups = [];
  const reader = new ProtoReader(bytes);
  while (!reader.done) {
    const key = reader.key();
    switch (key >>> 3) {
      case 1: block.string = stringTable(reader.fieldBytes(key)); break;
      case 2: groups.push(reader.fieldBytes(key)); break;
      case 17: block.scale = reader.fieldInt(key); break;
      case 19: block.latOffset = reader.fieldInt(key, 'int'); break;
      case 20: block.lonOffset = reader.fieldInt(key, 'int'); break;
      default: reader.skip(key);
    }
  }
  if (!block.string || block.scale <= 0 || block.scale > 0x7fffffff) throw new Error('Invalid PBF primitive block');
  const result = { nodes: [], ways: [], relations: [] };
  for (const group of groups) {
    const fields = new ProtoReader(group);
    const plain = [];
    while (!fields.done) {
      const key = fields.key();
      const field = key >>> 3;
      if (field === 1 && (pass === 'all' || pass === 'nodes')) {
        plain.push(decodeNode(fields.fieldBytes(key), block));
      } else if (field === 2 && (pass === 'all' || pass === 'nodes')) {
        result.nodes.push(decodeDense(fields.fieldBytes(key), block));
      } else if (field === 3 && (pass === 'all' || pass === 'ways' || pass === 'shapes')) {
        result.ways.push(decodeWayOrRelation(fields.fieldBytes(key), block.string, false));
      } else if (field === 4 && pass !== 'ways') {
        result.relations.push(decodeWayOrRelation(fields.fieldBytes(key), block.string, true));
      } else {
        fields.skip(key);
      }
    }
    if (plain.length) {
      const tagged = [];
      for (let i = 0; i < plain.length; i++) {
        if (isPoint(plain[i].tags)) tagged.push({ index: i, tags: plain[i].tags });
      }
      result.nodes.push({
        ids: Float64Array.from(plain, node => node.id),
        lats: Int32Array.from(plain, node => node.lat),
        lons: Int32Array.from(plain, node => node.lon),
        tagged,
      });
    }
  }
  return result;
}

export function decodePbfBlob(type, bytes, pass) {
  const data = decodeBlob(bytes);
  return type === 'OSMHeader' ? { header: readHeader(data) } : decodePrimitiveBlock(data, pass);
}
