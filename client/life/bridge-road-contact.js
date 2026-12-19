import { bridgeStation } from '../landmarks/bridge-decks.js';
import { bridgeTrafficProfile } from '../landmarks/bridge-line-profile.js';
import { laneSurface } from './lane-surface.js';
import { EDGE_STRIDE } from './lane-layout.js';

const joins = new Set([31572903, 98835848]);
const lowerDeck = bridgeTrafficProfile(0, 165660759);
const edgarRoad = 278457026;
const edgarDeck = bridgeTrafficProfile(0, edgarRoad);
const roads = new Set([...joins, edgarRoad]);
const fittedDecks = [lowerDeck, edgarDeck].filter(Boolean);
const roadMeshes = new Set(['gnd.asphalt', 'gnd.sett', 'gnd.calcada', 'gnd.concrete', 'gnd.kerb', 'gnd.pavement', 'gnd.dirt']);

export function bridgeRoadFloor(payload, data) {
  if (data.zone !== 0 || !fittedDecks.some(({ axis }) =>
    Math.abs(data.originX + data.size / 2 - axis.e) <= 550 &&
    Math.abs(data.originY + data.size / 2 - axis.n) <= 550)) return;
  const grades = new Map(), { edges, ids, coords, originX, originY } = data;
  for (let i = 0; i < ids.length; i++) {
    const source = ids[i];
    if (!roads.has(source)) continue;
    const segments = grades.get(source) ?? [];
    grades.set(source, segments);
    const edge = EDGE_STRIDE * i, start = 3 * edges[edge + 2], end = start + 3 * edges[edge + 3];
    for (let j = start; j + 3 < end; j += 3) {
      const e = originX + coords[j], n = originY + coords[j + 1], h = coords[j + 2];
      const de = coords[j + 3] - coords[j], dn = coords[j + 4] - coords[j + 1];
      if (de || dn) segments.push({ e, n, h, de, dn, dh: coords[j + 5] - h });
    }
  }
  if (!grades.size) return;
  const pavement = laneSurface(payload, undefined,
    mesh => roadMeshes.has(mesh.key) ? [0, mesh.indices.length] : undefined, 1.15);
  if (!pavement) return;
  return (source, e, n, fallback) => {
    let ref = fallback, nearest = Infinity;
    for (const p of grades.get(source) ?? []) {
      const t = Math.max(0, Math.min(1, ((e - p.e) * p.de + (n - p.n) * p.dn) / (p.de ** 2 + p.dn ** 2)));
      const distance = (e - p.e - t * p.de) ** 2 + (n - p.n - t * p.dn) ** 2;
      if (distance >= nearest) continue;
      ref = p.h + t * p.dh;
      nearest = distance;
    }
    return pavement(e, n, ref);
  };
}

export function lowerLuizRamp(source, at, length) {
  if (!joins.has(source)) return false;
  const { axis, range: [lo, hi], blend } = lowerDeck;
  const s = bridgeStation(axis, at.e, at.n);
  const axleReach = Math.max(4, length * .35);
  return s > lo - blend - axleReach && s < hi + blend + axleReach &&
    (s < lo + axleReach || s > hi - axleReach);
}

export function usesBridgeRoadFit(source, at, length) {
  if (source !== edgarRoad) return lowerLuizRamp(source, at, length);
  if (!edgarDeck) return false;
  const { axis, range: [lo, hi] } = edgarDeck;
  const s = bridgeStation(axis, at.e, at.n);
  return s >= lo && s <= hi;
}

const wheelsByGeometry = new WeakMap();

function wheelBottoms(geometry) {
  if (wheelsByGeometry.has(geometry)) return wheelsByGeometry.get(geometry);
  const wheels = Array(4);
  const p = geometry.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (Math.abs(x) < .1 || Math.abs(z) < .25) continue;
    const side = (x > 0 ? 1 : 0) + (z > 0 ? 2 : 0);
    if (!wheels[side] || y < wheels[side][1]) wheels[side] = [x, y, z];
  }
  const complete = Array.from(wheels).every(Boolean) ? wheels : undefined;
  wheelsByGeometry.set(geometry, complete);
  return complete;
}

export function fitBridgeRoadWheels(transform, geometry, at, floor) {
  const wheels = wheelBottoms(geometry);
  if (!wheels) return;
  const track = (wheels[1][0] - wheels[0][0] + wheels[3][0] - wheels[2][0]) * transform.scale.x / 2;
  const base = (wheels[2][2] - wheels[0][2] + wheels[3][2] - wheels[1][2]) * transform.scale.z / 2;
  const minimum = at.roadSource === edgarRoad ? 2 : 3;
  let best, error = Infinity, observed = 0;
  for (let i = 0; i < 4; i++) {
    const corrections = contactCorrections(transform, wheels, at, floor);
    const supported = corrections.filter(Number.isFinite);
    if (supported.length < minimum) break;
    const low = Math.min(...supported), high = Math.max(...supported);
    // A rigid body cannot follow the twist between the two axles. Centre the
    // body between the highest and lowest remaining contacts after each tilt.
    if (supported.length > observed || supported.length === observed && (high - low) / 2 < error) {
      observed = supported.length;
      error = (high - low) / 2;
      best = { h: transform.position.y + (high + low) / 2, pitch: transform.rotation.x, roll: transform.rotation.z };
    }
    if (error <= .04) break;
    const [a, b, c, d] = corrections;
    const fore = pairedSlope(c - a, d - b), cross = pairedSlope(b - a, d - c);
    transform.rotation.set(transform.rotation.x - Math.atan2(fore, base),
      transform.rotation.y, transform.rotation.z + Math.atan2(cross, track), 'YXZ');
    transform.updateMatrix();
  }
  if (!best) return;
  transform.position.y = best.h;
  transform.rotation.set(best.pitch, transform.rotation.y, best.roll, 'YXZ');
  transform.updateMatrix();
}

function pairedSlope(a, b) {
  if (!Number.isFinite(a)) return Number.isFinite(b) ? b : 0;
  if (!Number.isFinite(b)) return a;
  return (a + b) / 2;
}

function contactCorrections(transform, wheels, at, floor) {
  const m = transform.matrix.elements;
  const corrections = [];
  for (const [x, y, z] of wheels) {
    const e = at.e + m[0] * x + m[4] * y + m[8] * z;
    const n = at.n - m[2] * x - m[6] * y - m[10] * z;
    const h = transform.position.y + m[1] * x + m[5] * y + m[9] * z;
    const station = bridgeStation(lowerDeck.axis, e, n), [lo, hi] = lowerDeck.range;
    const modelDeck = joins.has(at.roadSource) && station >= lo && station <= hi;
    const road = modelDeck ? lowerDeck.height : floor(at.roadSource, e, n, h);
    corrections.push(road === undefined ? undefined : road - h);
  }
  return corrections;
}
