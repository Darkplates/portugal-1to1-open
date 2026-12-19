import { COAST_LAND, COAST_SEA } from '../../client/ground/coastline.js';
import { BIN, SpatialBins, clamp, geometryBounds, insideRings, smooth } from './spatial.js';
import { indexSegment, segments, WET_MARGIN } from './waterfront-profiles.js';

const LAND_REACH = 24;
const CLIFF_SEA_REACH = 64;
const BANK_DEPTH = 2;

function distanceSq(piece, x, y) {
  const dx = x - piece.x, dy = y - piece.y;
  const along = clamp(dx * piece.ux + dy * piece.uy, 0, piece.span);
  return (dx - along * piece.ux) ** 2 + (dy - along * piece.uy) ** 2;
}

function beachIndex(features) {
  const beaches = new SpatialBins();
  for (const { zone, kind, rings } of features) {
    if (kind !== 'beach' && kind !== 'sand') continue;
    const bounds = geometryBounds(rings);
    if (bounds) beaches.add(zone, rings, ...bounds);
  }
  return beaches;
}

function onBeach(beaches, zone, x, y) {
  return beaches.near(zone, x, y).some(rings => insideRings(rings, x, y));
}

/** Use the directed coastline as the foot and nearby dry terrain as evidence for the face. */
export function planCliffFeet(store, features, coastlines, include = () => true) {
  const beach = beachIndex(features), cliff = new SpatialBins(), feet = [], beachEdges = [];
  for (const { zone, kind, pts } of features) {
    if (kind !== 'cliff') continue;
    for (const piece of segments(pts)) indexSegment(cliff, zone, piece, 56);
  }
  for (const { zone, kind, pts } of features) {
    if (kind !== 'coastline' || !coastlines[zone]) continue;
    const coast = coastlines[zone];
    for (const piece of segments(pts, false, 16)) {
      const { x, y, ux, uy, span } = piece;
      const mx = x + ux * span / 2, my = y + uy * span / 2;
      if (!include(zone, mx, my)) continue;
      const xy = d => [mx - uy * d, my + ux * d];
      if (coast.side(...xy(-1)) !== COAST_SEA || coast.side(...xy(1)) !== COAST_LAND) continue;
      if ([0, 4, 8, 16].some(d => onBeach(beach, zone, ...xy(d)))) {
        beachEdges.push({ ...piece, zone });
        continue;
      }

      const samples = [];
      let innerRise = 0;
      for (const d of [4, 8, 16, 24, 32, 48, 64]) {
        const [e, n] = xy(d);
        if (coast.side(e, n) !== COAST_LAND || onBeach(beach, zone, e, n)) break;
        const height = store.sample(zone, e, n, 'open');
        // The ocean mask is sometimes mapped over the edge of a headland. A
        // corroborated raised land sample can still support the reconstruction.
        if (height >= 8) samples.push({ height, d });
        if (d <= 24) innerRise = Math.max(innerRise, height);
      }
      const ranked = samples.toSorted((a, b) => b.height - a.height);
      const supported = ranked.filter(sample => sample.d <= 32 && sample.height >= 12)[1] ?? ranked[1];
      if (!(supported?.height >= 12)) continue;
      const mappedCliff = cliff.near(zone, mx, my).some(line => distanceSq(line, mx, my) <= 56 ** 2);
      const foot = store.sample(zone, ...xy(4), 'open');
      if (!mappedCliff && !(innerRise >= 10 && (innerRise - foot >= 8 || foot >= 12))) continue;
      const reach = samples.find(sample => sample.height >= supported.height - 1).d;
      // Join the reconstructed face to a measured shoulder before tapering.
      // Fading the nearshore lift too early makes a trough behind the crest.
      feet.push({ ...piece, zone, crest: Math.round(supported.height * 100) / 100, reach });
    }
  }
  return { feet, beachEdges };
}

/** Index the v5 sidecar and the existing waterfront profiles, scoped per bake window. */
export function indexShoreCuts({ feet, beaches, beachEdges = [] }, profiles, mappedWater) {
  const index = new SpatialBins();
  const protectedBeaches = beachIndex(beaches);
  for (const [pieces, beach] of [[feet, false], [beachEdges, true]]) {
    for (const piece of pieces) {
      const { zone, x, y, ux, uy, span, crest, reach } = piece;
      if (!Number.isInteger(zone) || zone < 0 || zone > 4 || ![x, y, ux, uy, span].every(Number.isFinite) ||
          Math.abs(Math.hypot(ux, uy) - 1) > 1e-6 || span <= 0 || span > 16 ||
          !beach && (!Number.isFinite(crest) || crest < 12 || !Number.isFinite(reach) || reach < 4 || reach > 64)) {
        throw new Error('Invalid terrain cliff foot or beach edge');
      }
      indexSegment(index, zone, { ...piece, beach }, Math.max(CLIFF_SEA_REACH, (reach ?? 0) + 12));
    }
  }
  for (const piece of profiles) {
    if (piece.wetWidth === undefined) continue;
    // Include ramps in the nearest-profile search so they take precedence over a neighbouring quay.
    indexSegment(index, piece.zone, piece, WET_MARGIN);
  }

  return (zone, box, coast) => {
    const west = Math.floor(box.minX / BIN), east = Math.floor(box.maxX / BIN);
    const south = Math.floor(box.minY / BIN), north = Math.floor(box.maxY / BIN);
    const rows = new Array((north - south + 1) * (east - west + 1));
    const stride = east - west + 1;
    let active = false;
    for (let j = south; j <= north; j++) {
      for (let i = west; i <= east; i++) {
        const pieces = index.at(zone, i, j);
        if (pieces.length) {
          active = true;
          rows[(j - south) * stride + i - west] = pieces;
        }
      }
    }
    if (!active) return undefined;

    return (x, y, side) => {
      const i = Math.floor(x / BIN), j = Math.floor(y / BIN);
      if (i < west || i > east || j < south || j > north) return undefined;
      const pieces = rows[(j - south) * stride + i - west];
      if (!pieces) return undefined;
      let marine, quay, marineDistance = Infinity, quayDistance = Infinity;
      for (const piece of pieces) {
        const distance = distanceSq(piece, x, y);
        if (piece.beach !== undefined && distance < marineDistance &&
            distance <= Math.max(CLIFF_SEA_REACH, (piece.reach ?? 0) + 12) ** 2) {
          marine = piece;
          marineDistance = distance;
        } else if (piece.beach === undefined && distance < quayDistance && distance <= WET_MARGIN ** 2) {
          quay = piece;
          quayDistance = distance;
        }
      }
      if ((!marine && !quay) || marine?.beach || onBeach(protectedBeaches, zone, x, y)) return undefined;
      if (quay) {
        const inside = quay.waterId === undefined ? undefined : mappedWater?.(zone, quay.waterId, x, y);
        if (inside ?? ((side ??= coast?.side?.(x, y)) === COAST_SEA)) {
          if (quayDistance <= quay.wetWidth ** 2) {
            if (quay.edgeHeight !== undefined) return undefined;
            return { water: quay.waterId === undefined ? 1 : 3, ceiling: quay.level - BANK_DEPTH };
          }
        } else if (quay.edgeHeight === undefined && (inside === false || (side ??= coast?.side?.(x, y)) === COAST_LAND)) {
          if (quayDistance <= Math.min(quay.width, LAND_REACH) ** 2) return { water: 0 };
        }
      }
      if (!marine) return undefined;
      side ??= coast?.side?.(x, y);
      if (side === COAST_SEA && marineDistance <= CLIFF_SEA_REACH ** 2) return { water: 1, ceiling: -BANK_DEPTH };
      if (side === COAST_LAND && marineDistance < (marine.reach + 12) ** 2 &&
          (y - marine.y) * marine.ux - (x - marine.x) * marine.uy >= -0.01 &&
          // A neighbouring stack may be inside the radius but separated by water.
          coast?.side?.((x + marine.x + marine.ux * marine.span / 2) / 2,
            (y + marine.y + marine.uy * marine.span / 2) / 2) === COAST_LAND) {
        const weight = smooth((marine.reach + 12 - Math.sqrt(marineDistance)) / 12);
        return { water: 0, floor: marine.crest * weight };
      }
      return undefined;
    };
  };
}
