import { assignHoles, extendBounds, intersectsBounds, nodeZone, normalizeRing, projectPath } from './geometry.js';
import { areaKey, buildingKey, polygonType } from './tags.js';

/** Join member paths by node id, retaining each closed cycle and reporting open chains. */
export function assembleRings(ways) {
  const rings = [];
  const edges = [];
  const endpoints = new Map();
  let invalid = 0;

  function addEndpoint(id, edge) {
    let entry = endpoints.get(id);
    if (!entry) endpoints.set(id, entry = { edges: [], cursor: 0 });
    entry.edges.push(edge);
  }

  const order = new Map();
  for (const { id, refs } of ways) {
    order.set(id, order.size);
    if (refs.length < 2) {
      invalid++;
      continue;
    }
    const first = refs[0], last = refs[refs.length - 1];
    if (first === last) {
      if (refs.length >= 4) rings.push({ refs, members: [id] });
      else invalid++;
      continue;
    }
    const edge = { id, refs, first, last, used: false };
    edges.push(edge);
    addEndpoint(first, edge);
    addEndpoint(last, edge);
  }

  for (const seed of edges) {
    if (seed.used) continue;
    const trail = [];
    const vertices = [seed.first];
    const visited = new Map([[seed.first, 0]]);
    let at = seed.first;
    for (;;) {
      const entry = endpoints.get(at);
      while (entry.cursor < entry.edges.length && entry.edges[entry.cursor].used) entry.cursor++;
      if (entry.cursor === entry.edges.length) break;
      const edge = entry.edges[entry.cursor++];
      const forward = edge.first === at;
      edge.used = true;
      trail.push({ edge, forward });
      at = forward ? edge.last : edge.first;
      const existing = visited.get(at);
      if (existing === undefined) {
        visited.set(at, vertices.length);
        vertices.push(at);
        continue;
      }

      const refs = [at];
      const members = [];
      for (let i = existing; i < trail.length; i++) {
        const { edge: part, forward: inOrder } = trail[i];
        members.push(part.id);
        if (inOrder) {
          for (let j = 1; j < part.refs.length; j++) refs.push(part.refs[j]);
        } else {
          for (let j = part.refs.length - 2; j >= 0; j--) refs.push(part.refs[j]);
        }
      }
      if (refs.length >= 4) rings.push({ refs, members });
      else invalid++;
      while (vertices.length > existing + 1) visited.delete(vertices.pop());
      trail.length = existing;
    }
    if (trail.length) invalid++;
  }
  function firstMember({ members }) {
    let first = Infinity;
    for (const id of members) first = Math.min(first, order.get(id));
    return first;
  }
  rings.sort((a, b) => firstMember(a) - firstMember(b));
  return { rings, invalid };
}

function outerIdentity(tags) {
  const type = polygonType(tags);
  return type === 'b' ? buildingKey(tags) ?? 'building' : type === 'a' ? areaKey(tags) : null;
}

function matchesArea(relation, member) {
  const key = outerIdentity(relation);
  if (!key || key !== outerIdentity(member)) return false;
  if (key !== 'building') return relation[key] === member[key];
  const a = relation.building || 'windmill';
  const b = member.building || 'windmill';
  return a === b || a === 'yes' || b === 'yes';
}

function relationTags(relation, closedOuters) {
  let tags = relation.tags;
  const taggedOuters = closedOuters.map(way => way.tags).filter(outerIdentity);
  if (taggedOuters.length) {
    const first = taggedOuters[0];
    const matching = taggedOuters.every(candidate => matchesArea(first, candidate));
    if (matching && (!outerIdentity(tags) || matchesArea(tags, first))) {
      const common = Object.fromEntries(Object.entries(first).filter(([key, value]) =>
        taggedOuters.every(candidate => candidate[key] === value)));
      tags = { ...common, ...tags };
    }
  }
  if (relation.type === 'building' && !buildingKey(tags) && tags.building !== 'no') {
    tags = { ...tags, building: 'yes' };
  }
  return tags;
}

function polygonRole(type, role) {
  if (role === 'inner') return 'inner';
  if (role === 'outer' || role === '' || (type === 'building' && role === 'outline')) return 'outer';
  return null;
}

export function isPolygonRelation(relation) {
  return relation.type === 'multipolygon' || relation.type === 'building';
}

export function assembleRelation(relation, ways, nodes, filter = null) {
  const outer = [], inner = [];
  const seen = new Set();
  let missing = 0, invalid = 0;
  for (const { kind, id, role } of relation.members) {
    if (kind !== 1) continue;
    const ringRole = polygonRole(relation.type, role);
    if (!ringRole) continue;
    const key = `${ringRole}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const way = ways.get(id);
    if (way?.resolved) (ringRole === 'outer' ? outer : inner).push(way);
    else missing++;
  }
  const closedOuters = outer.filter(way => way.refs.length > 1 && way.refs[0] === way.refs[way.refs.length - 1]);
  const tags = relationTags(relation, closedOuters);
  const type = polygonType(tags) ?? (relation.type === 'multipolygon' &&
    tags.highway === 'pedestrian' && tags.area !== 'no' ? 'a' : null);
  if (!type) return { tags, type, groups: [], invalid, missing, suppressed: [] };
  if (filter && outer.length) {
    const coarse = [Infinity, Infinity, -Infinity, -Infinity];
    for (const way of outer) extendBounds(coarse, way.resolved.bounds);
    if (!intersectsBounds(coarse, filter)) return null;
  }

  const outerPaths = assembleRings(outer);
  const innerPaths = assembleRings(inner);
  invalid += outerPaths.invalid + innerPaths.invalid;
  const outers = [], inners = [];
  let zone;
  for (const { refs, members } of outerPaths.rings) {
    const resolved = nodes.resolve(refs);
    const candidateZone = zone ?? nodeZone(nodes, resolved.indices[0]);
    const ring = normalizeRing(projectPath(nodes, resolved.indices, candidateZone));
    if (ring) {
      zone = candidateZone;
      outers.push({ ring, members, bounds: resolved.bounds });
    } else {
      invalid++;
    }
  }
  if (!outers.length) {
    return { tags, type, groups: [], invalid: invalid + innerPaths.rings.length, missing, suppressed: [] };
  }
  for (const { refs, members } of innerPaths.rings) {
    const { indices } = nodes.resolve(refs);
    const ring = normalizeRing(projectPath(nodes, indices, zone), true);
    if (ring) inners.push({ ring, members });
    else invalid++;
  }
  const grouped = assignHoles(outers, inners);
  const bounds = outers[0].bounds.slice();
  for (const { bounds: other } of outers) extendBounds(bounds, other);
  const standalone = new Set(grouped.groups.flatMap(group => group.members.length === 1 ? group.members : []));
  const suppressed = closedOuters.filter(way => standalone.has(way.id) && matchesArea(tags, way.tags)).map(way => way.id);
  return { tags, type, groups: grouped.groups, bounds, zone, invalid: invalid + grouped.invalid, missing, suppressed };
}
