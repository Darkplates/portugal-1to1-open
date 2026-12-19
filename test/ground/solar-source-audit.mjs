import { open } from 'node:fs/promises';
import { decodeBlobHeader, decodePbfBlob } from '../../pipeline/osm/pbf-decode.js';
import { assembleRelation, isPolygonRelation } from '../../pipeline/osm/multipolygon.js';
import { NodeIndex } from '../../pipeline/osm/nodes.js';
import { nodeZone, normalizeRing, projectPath, signedDoubleArea } from '../../pipeline/osm/geometry.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { isSolarArea } from '../../client/ground/solar-tags.js';

async function* readBlocks(path, pass) {
  const file = await open(path);
  let position = 0;
  async function take(size) {
    const bytes = Buffer.allocUnsafe(size);
    for (let offset = 0; offset < size;) {
      const { bytesRead } = await file.read(bytes, offset, size - offset, position);
      if (!bytesRead) throw new Error('Truncated OSM blob');
      position += bytesRead;
      offset += bytesRead;
    }
    return bytes;
  }
  try {
    const { size: length } = await file.stat();
    while (position < length) {
      const headerSize = (await take(4)).readUInt32BE();
      if (!headerSize || headerSize >= 65536) throw new Error('Invalid OSM blob header');
      const { type, size } = decodeBlobHeader(await take(headerSize));
      const bytes = await take(size);
      if (type === 'OSMData') yield decodePbfBlob(type, bytes, pass);
    }
  } finally {
    await file.close();
  }
}

/**
 * This standalone reader preserves solar source tags inside its own process.
 * The existing national feature extraction uses a different whitelist.
 */
export async function readSolarPolygons(path) {
  for (const key of ['plant:source', 'generator:source', 'generator:method', 'solar', 'floating']) TAG_KEYS.add(key);
  const relations = [], solarWays = new Map(), memberWays = new Map();
  for await (const { ways, relations: batch } of readBlocks(path, 'shapes')) {
    for (const way of ways) {
      if (way.refs.length >= 4 && way.refs[0] === way.refs.at(-1) && isSolarArea(way.tags)) solarWays.set(way.id, way);
    }
    for (const relation of batch) {
      if (!isPolygonRelation(relation) || !isSolarArea(relation.tags)) continue;
      relations.push(relation);
      for (const member of relation.members) if (member.kind === 1) memberWays.set(member.id, undefined);
    }
  }
  if (memberWays.size) {
    for await (const { ways } of readBlocks(path, 'ways')) {
      for (const way of ways) if (memberWays.has(way.id)) memberWays.set(way.id, way);
    }
  }
  const wanted = new Set();
  for (const way of [...solarWays.values(), ...memberWays.values()]) {
    if (way) for (const id of way.refs) wanted.add(id);
  }
  const nodes = new NodeIndex();
  for await (const { nodes: batches } of readBlocks(path, 'nodes')) {
    for (const { ids, lats, lons } of batches) {
      const found = { ids: [], lats: [], lons: [] };
      for (let i = 0; i < ids.length; i++) {
        if (!wanted.has(ids[i])) continue;
        found.ids.push(ids[i]);
        found.lats.push(lats[i]);
        found.lons.push(lons[i]);
      }
      if (found.ids.length) nodes.add(found);
    }
  }
  nodes.finish();
  const records = [];
  for (const [id, way] of memberWays) {
    if (way) way.resolved = nodes.resolve(way.refs);
    if (way?.resolved) memberWays.set(id, way);
  }
  const representedWays = new Set();
  for (const relation of relations) {
    // The existing polygon assembler requires an area-bearing tag to assemble
    // power-only multipolygons. This private copy keeps the original tags.
    const polygon = assembleRelation({ ...relation, tags: { ...relation.tags, area: 'yes' } }, memberWays, nodes);
    if (!polygon.groups.length) continue;
    const rings = polygon.groups.map(({ ring, holes }) => [ring, ...holes.map(hole => hole.ring)]);
    for (const { members } of polygon.groups) {
      if (members.length === 1) {
        const member = solarWays.get(members[0]);
        if (member && member.tags.power === relation.tags.power) representedWays.add(member.id);
      }
    }
    records.push({ id: -relation.id, zone: polygon.zone, tags: relation.tags, groups: rings });
  }
  for (const way of solarWays.values()) {
    if (representedWays.has(way.id)) continue;
    const resolved = nodes.resolve(way.refs);
    if (!resolved) continue;
    const zone = nodeZone(nodes, resolved.indices[0]);
    const ring = normalizeRing(projectPath(nodes, resolved.indices, zone));
    if (ring) records.push({ id: way.id, zone, tags: way.tags, groups: [[ring]] });
  }
  return records.sort((a, b) => a.zone - b.zone || a.id - b.id);
}

export function solarPolygonArea(rings) {
  return rings.reduce((total, ring) => total + signedDoubleArea(ring) / 20000, 0);
}
