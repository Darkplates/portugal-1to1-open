import { bridgeStation } from '../landmarks/bridge-decks.js';
import { bridgeLineParts, bridgeTrafficProfile } from '../landmarks/bridge-line-profile.js';
import { bridgeGradeRepair, hasBridgeGradeRepair } from './bridge-grade-repair.js';
import { gradeLandmarkApproach, landmarkApproaches, withinLandmarkApproach } from './bridge-approach-grades.js';
import { isLuizGaiaBranch, luizGaiaGrade } from './luiz-junctions.js';

const tiles = new WeakMap();

function station(tile, axis, x, y) {
  return bridgeStation(axis, (tile.originX ?? tile.x * tile.size) + x,
    (tile.originY ?? tile.y * tile.size) + y);
}

// Survey knots can land within a millimetre of a baked centimetre sample.
// That artificial short span would collapse the inside edge of a full-width
// ribbon at even a shallow change of direction. Keep both seam endpoints
// and the exact surveyed knots in the line used to build the mesh.
function meshRoad(tile, road, profile) {
  if (!profile?.profile || road.z.length < 3) return road;
  const { pts, z } = road;
  const last = z.length - 1;
  const surveyed = i => {
    const s = station(tile, profile.axis, pts[2 * i], pts[2 * i + 1]);
    return profile.profile.some(([knot]) => Math.abs(s - knot) < 1e-7);
  };
  let meshPts, meshZ, previous = 0;
  for (let i = 1; i <= last; i++) {
    const x = pts[2 * i], y = pts[2 * i + 1];
    const dx = x - pts[2 * previous], dy = y - pts[2 * previous + 1];
    if (dx * dx + dy * dy < 0.01 ** 2) {
      const keep = i === last || surveyed(i);
      const keepPrevious = previous === 0 || surveyed(previous);
      if (!keep || !keepPrevious) {
        meshPts ??= Array.from(pts.slice(0, 2 * i));
        meshZ ??= Array.from(z.slice(0, i));
        if (keep) {
          meshPts[meshPts.length - 2] = x;
          meshPts[meshPts.length - 1] = y;
          meshZ[meshZ.length - 1] = z[i];
          previous = i;
        }
        continue;
      }
    }
    if (meshPts) {
      meshPts.push(x, y);
      meshZ.push(z[i]);
    }
    previous = i;
  }
  return meshPts ? { ...road, pts: meshPts, z: meshZ } : road;
}

// The shared adapter inserts the exact grade boundaries. The road builder
// also needs to distinguish an authored ramp from the unchanged extension of
// the same tile fragment, which can still use its usual pavement support.
function splitRampParts(tile, source, profile, parts, approach = false) {
  const output = [];
  for (const part of parts) {
    const { owner, road } = part;
    if (owner) {
      output.push({ owner, road: meshRoad(tile, road, profile), graded: true });
      continue;
    }
    const { pts, z } = road;
    if (road === source || z.length < 2) {
      output.push(part);
      continue;
    }
    function graded(i) {
      const x = (pts[2 * i] + pts[2 * i + 2]) * 0.5;
      const y = (pts[2 * i + 1] + pts[2 * i + 3]) * 0.5;
      if (approach && withinLandmarkApproach(tile, source.id, x, y)) return true;
      if (!profile) return false;
      const { axis, range, blend } = profile;
      const s = station(tile, axis, x, y);
      return s > range[0] - blend && s < range[1] + blend;
    }
    let from = 0, active = graded(0);
    for (let i = 1; i < z.length; i++) {
      const final = i === z.length - 1;
      const next = !final && graded(i);
      if (!final && next === active) continue;
      const line = from === 0 && final ? road : {
        ...road, pts: pts.slice(from * 2, i * 2 + 2), z: z.slice(from, i + 1),
      };
      output.push({ owner, road: active ? meshRoad(tile, line, profile) : line, graded: active });
      from = i;
      active = next;
    }
  }
  return output;
}

function joinParts(source, parts) {
  if (parts.length === 1) return parts[0].road;
  const pts = [], z = [];
  for (const { road } of parts) {
    const start = z.length ? 1 : 0;
    for (let i = start; i < road.z.length; i++) {
      pts.push(road.pts[2 * i], road.pts[2 * i + 1]);
      z.push(road.z[i]);
    }
  }
  return { ...source, pts, z };
}

/** Return the authored parts and a continuous sampling line for one matched
 * source way. The decoded tile, flags, layer and way ID remain unchanged. */
export function profiledBridgeRoad(tile, source) {
  const profile = bridgeTrafficProfile(tile.zone, source.id);
  const approach = tile.zone === 0 && landmarkApproaches.has(source.id);
  if ((!profile && !approach && !isLuizGaiaBranch(tile, source) && !hasBridgeGradeRepair(tile.zone, source.id)) || !source.z?.length ||
      source.pts?.length !== source.z.length * 2) return;
  let roads = tiles.get(tile);
  if (!roads) tiles.set(tile, roads = new WeakMap());
  if (!roads.has(source)) {
    const grade = profile ?? luizGaiaGrade(tile, source);
    if (grade) {
      const sourceSections = bridgeLineParts(tile, source, grade);
      const sections = approach ? sourceSections.map(part => part.owner ? part :
        { ...part, road: gradeLandmarkApproach(tile, part.road) }) : sourceSections;
      const parts = splitRampParts(tile, source, grade, sections, approach);
      const road = parts.some(part => part.graded) ? joinParts(source, sections) : source;
      roads.set(source, { parts, road, ownershipParts: sections });
    } else {
      const road = approach ? gradeLandmarkApproach(tile, source) : source;
      const repair = road === source ? bridgeGradeRepair(tile, source)
        : { road, parts: splitRampParts(tile, source, undefined, [{ road }], true) };
      roads.set(source, repair && { ...repair, ownershipParts: [{ road: repair.road }] });
    }
  }
  return roads.get(source);
}
