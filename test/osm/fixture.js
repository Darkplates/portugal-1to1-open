import { deflateSync } from 'node:zlib';

export function varint(value) {
  let rest = BigInt.asUintN(64, BigInt(value));
  const bytes = [];
  do {
    const byte = Number(rest & 127n);
    rest >>= 7n;
    bytes.push(byte | (rest ? 128 : 0));
  } while (rest);
  return Buffer.from(bytes);
}

const zigzag = value => value < 0 ? -BigInt(value) * 2n - 1n : BigInt(value) * 2n;
const join = (...parts) => Buffer.concat(parts.flat());
const number = (field, value) => join(varint(field * 8), varint(value));
const sint = (field, value) => number(field, zigzag(value));
const bytes = (field, data) => {
  const payload = Buffer.from(data);
  return join(varint(field * 8 + 2), varint(payload.length), payload);
};
const packed = (field, values, encode = v => v) => bytes(field, join(values.map(value => varint(encode(value)))));
const deltas = values => values.map((value, i) => value - (values[i - 1] ?? 0));

function frame(type, payload, compressed) {
  const blob = compressed ? join(number(2, payload.length), bytes(3, deflateSync(payload))) : bytes(1, payload);
  const header = join(bytes(1, type), number(3, blob.length));
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(header.length);
  return join(prefix, header, blob);
}

function primitive({ nodes = [], plain = [], ways = [], relations = [], granularity = 100, latOffset = 0, lonOffset = 0 }) {
  const strings = new Map([['', 0]]);
  function index(text) {
    if (!strings.has(text)) strings.set(text, strings.size);
    return strings.get(text);
  }
  const rawLat = node => Math.round((node.lat * 1e9 - latOffset) / granularity);
  const rawLon = node => Math.round((node.lon * 1e9 - lonOffset) / granularity);
  function tags(entity) {
    const entries = Object.entries(entity.tags ?? {});
    return join(packed(2, entries.map(([key]) => index(key))), packed(3, entries.map(([, value]) => index(value))));
  }
  const fields = [];
  if (nodes.length) {
    const ids = deltas(nodes.map(node => node.id));
    const tagPairs = nodes.flatMap(node => [...Object.entries(node.tags ?? {}).flatMap(pair => pair.map(index)), 0]);
    fields.push(bytes(2, join(
      // Include a split packed/unpacked id field and an ignored DenseInfo payload.
      sint(1, ids[0]), packed(1, ids.slice(1), zigzag), bytes(5, number(1, 42)),
      packed(8, deltas(nodes.map(rawLat)), zigzag), packed(9, deltas(nodes.map(rawLon)), zigzag), packed(10, tagPairs),
    )));
  }
  for (const node of plain) {
    fields.push(bytes(1, join(sint(1, node.id), tags(node), sint(8, rawLat(node)), sint(9, rawLon(node)))));
  }
  for (const way of ways) {
    fields.push(bytes(3, join(number(1, way.id), tags(way), packed(8, deltas(way.refs), zigzag))));
  }
  for (const relation of relations) {
    fields.push(bytes(4, join(number(1, relation.id), tags(relation),
      packed(8, relation.members.map(member => index(member.role ?? ''))),
      packed(9, deltas(relation.members.map(member => member.id)), zigzag),
      packed(10, relation.members.map(member => member.kind ?? 1)),
    )));
  }
  const table = join([...strings.keys()].map(text => bytes(1, text)));
  return join(bytes(2, join(fields)), number(17, granularity), number(19, latOffset), number(20, lonOffset), bytes(1, table));
}

export function fixture(blocks, required = 'DenseNodes') {
  const bounds = join(sint(1, -32000000000), sint(2, -6000000000), sint(3, 43000000000), sint(4, 31000000000));
  const header = join(bytes(1, bounds), bytes(4, 'OsmSchema-V0.6'), bytes(4, required), bytes(16, 'W01 fixture'));
  return join(frame('OSMHeader', header, false), blocks.map((block, i) => frame('OSMData', primitive(block), i % 2 === 0)));
}
