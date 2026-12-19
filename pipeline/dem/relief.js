import { project } from '../../shared/geo.js';
import { CELL_SIZE, N, STEP } from './terrain-store.js';
import { BIN, SpatialBins, clamp, geometryBounds, insideRings, smooth } from './spatial.js';

const FACE = 5;
const SHOULDER = 48;
const TOE = 32;
const MARINE_REACH = 384;

function beachIndex(features) {
  const index = new SpatialBins();
  for (const { zone, kind, rings } of features) {
    if (kind !== 'beach' || !rings?.length) continue;
    const bounds = geometryBounds(rings);
    if (bounds) index.add(zone, rings, ...bounds);
  }
  return index;
}

function inBeach(beaches, zone, x, y) {
  return beaches.near(zone, x, y).some(rings => insideRings(rings, x, y));
}

function linePieces(points, closed) {
  const edges = [];
  let length = 0;
  const repeatsFirst = points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1];
  for (let i = 1; i < points.length + (closed && !repeatsFirst ? 1 : 0); i++) {
    const [x, y] = points[i - 1];
    const [endX, endY] = points[i % points.length];
    const dx = endX - x, dy = endY - y;
    const span = Math.hypot(dx, dy);
    if (!Number.isFinite(span) || span < 0.01) continue;
    edges.push({ x, y, ux: dx / span, uy: dy / span, span, start: length });
    length += span;
  }
  return { edges, length, closed: points.length > 2 && (closed || repeatsFirst) };
}

function crestProfile(store, zone, x, y, nx, ny, coastal, elevation, drop) {
  const xy = distance => [x + distance * nx, y + distance * ny];
  const water = distance => store.sampleWater(zone, ...xy(distance));
  const height = distance => store.sample(zone, ...xy(distance));
  const topSamples = (coastal ? [16, 24, 32, 48] : [16, 32, 48, 64, 80])
    .filter(distance => water(distance) === 0)
    .map(height)
    .sort((a, b) => b - a);
  if (topSamples.length < 2) return null;
  const estimatedTop = topSamples[1];
  const lowSamples = coastal ? [] : [-TOE, -24, -40].filter(distance => water(distance) === 0).map(height);
  const estimatedLow = lowSamples.length ? Math.max(...lowSamples) : 0;
  if (coastal) {
    if (water(-24) !== 1 || water(-40) !== 1 || water(16) !== 0 ||
        height(16) < Math.max(8, estimatedTop * 0.38) || estimatedTop < 18) return null;
  } else if (estimatedTop - estimatedLow < 8 || height(16) - height(-16) < 5) {
    return null;
  }
  const mappedTop = Number.isFinite(elevation) && Math.abs(elevation - estimatedTop) <= 35 &&
    elevation > estimatedLow + 5 ? elevation : undefined;
  const top = mappedTop ?? estimatedTop;
  const mappedToe = water(-TOE) === 1 ? Math.max(0, top - drop) : top - drop;
  const low = drop > 0 && Math.abs(mappedToe - estimatedLow) <= 24 ? mappedToe : estimatedLow;
  return { top, low, maxLift: Math.min(110, (top - low) * 0.65), mappedTop };
}

function ridgeProfile(store, zone, x, y, nx, ny) {
  if (store.sampleWater(zone, x, y) !== 0) return null;
  const sample = d => store.sample(zone, x + d * nx, y + d * ny);
  const center = sample(0);
  const left = sample(16) - sample(48);
  const right = sample(-16) - sample(-48);
  if (Math.min(left, right) < 2 || center + 2 < Math.max(sample(16), sample(-16))) return null;
  return { lift: Math.min(14, (left + right) * 0.14) };
}

function nearest(piece, x, y) {
  const dx = x - piece.x, dy = y - piece.y;
  const along = dx * piece.ux + dy * piece.uy;
  const cross = dy * piece.ux - dx * piece.uy;
  const gap = along - clamp(along, 0, piece.span);
  return { along, cross, distance: gap === 0 ? Math.abs(cross) : Math.hypot(cross, gap) };
}

function indexPiece(index, zone, piece, margin) {
  const endX = piece.x + piece.ux * piece.span;
  const endY = piece.y + piece.uy * piece.span;
  index.add(zone, piece, Math.min(piece.x, endX) - margin, Math.min(piece.y, endY) - margin,
    Math.max(piece.x, endX) + margin, Math.max(piece.y, endY) + margin);
}

function indexMarineCoast(features) {
  const index = new SpatialBins();
  for (const { zone, kind, pts, closed } of features) {
    if (kind !== 'coastline' || !(pts?.length >= 2)) continue;
    for (const edge of linePieces(pts, closed).edges) indexPiece(index, zone, edge, 0);
  }
  return index;
}

// At high sea cliffs the mapped crest can be hundreds of metres behind its
// foot, beyond the offshore mask probes used by the original relief pass.
function facesSea(store, coast, zone, x, y, ux, uy) {
  if (store.sampleWater(zone, x + 24 * uy, y - 24 * ux) === 1 &&
      store.sampleWater(zone, x + 40 * uy, y - 40 * ux) === 1) return true;
  const endX = x + MARINE_REACH * uy, endY = y - MARINE_REACH * ux;
  const maxI = Math.floor(Math.max(x, endX) / BIN), maxJ = Math.floor(Math.max(y, endY) / BIN);
  for (let j = Math.floor(Math.min(y, endY) / BIN); j <= maxJ; j++) {
    for (let i = Math.floor(Math.min(x, endX) / BIN); i <= maxI; i++) {
      for (const edge of coast.at(zone, i, j)) {
        const alignment = ux * edge.ux + uy * edge.uy;
        if (alignment <= 0.2) continue;
        const dx = edge.x - x, dy = edge.y - y;
        const along = -(dx * ux + dy * uy) / alignment;
        if (along < 0 || along > edge.span) continue;
        const distance = (dx + along * edge.ux) * uy - (dy + along * edge.uy) * ux;
        if (distance >= -FACE && distance <= MARINE_REACH) return true;
      }
    }
  }
  return false;
}

function addLine(plan, { zone, id, kind, pts, closed, elevation, drop }, coast) {
  if (!pts || pts.length < 2) return;
  const { index, store, beaches, counts, mode, inlandPieces } = plan;
  const line = linePieces(pts, mode === 'published' ? undefined : closed);
  const { edges, length } = line;
  const coastal = kind === 'coastline';
  const ridge = kind === 'ridge' || kind === 'arete';
  for (const edge of edges) {
    const { x, y, ux, uy, span, start } = edge;
    const count = Math.ceil(span / STEP);
    for (let i = 0; i < count; i++) {
      const step = span / count;
      const px = x + ux * i * step, py = y + uy * i * step;
      const mx = px + ux * step / 2, my = py + uy * step / 2;
      if (coastal && (inBeach(beaches, zone, mx, my) || inBeach(beaches, zone, mx - 12 * uy, my + 12 * ux))) continue;
      const inland = kind === 'cliff' && !facesSea(store, coast, zone, mx, my, ux, uy);
      const useTags = mode === 'current' || mode === 'repair' && inland;
      const profile = ridge ? ridgeProfile(store, zone, mx, my, -uy, ux) :
        crestProfile(store, zone, mx, my, -uy, ux, coastal, useTags ? elevation : undefined,
          useTags ? drop : undefined);
      if (!profile) continue;
      const piece = { zone, id, x: px, y: py, ux, uy, span: step, length, closed: line.closed, kind,
        start: start + i * step, inland, ...profile };
      indexPiece(index, zone, piece, SHOULDER);
      if (inland) inlandPieces.push(piece);
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
  }
}

// For closely stacked traces, the upper trace owns the face where they overlap.
// Intersect the actual upper segment with the lower segment's normal so along-line
// neighbours or disjoint traces cannot suppress one another.
function suppressStackedCliffs(plan) {
  for (const piece of plan.inlandPieces) {
    const x = piece.x + piece.ux * piece.span / 2, y = piece.y + piece.uy * piece.span / 2;
    piece.stacked = plan.index.near(piece.zone, x, y).some(other => {
      if (!other.inland || other === piece ||
          (other.id === piece.id && Math.abs(other.start - piece.start) < SHOULDER)) return false;
      const alignment = piece.ux * other.ux + piece.uy * other.uy;
      if (alignment < 0.94) return false;
      const dx = other.x - x, dy = other.y - y;
      const along = -(dx * piece.ux + dy * piece.uy) / alignment;
      if (along < -1e-6 || along > other.span + 1e-6) return false;
      const spacing = (dy + other.uy * along) * piece.ux - (dx + other.ux * along) * piece.uy;
      return spacing >= 2 && spacing < SHOULDER;
    });
  }
}

/** Local dry-ground trend extrapolated back along the exact normal through a sample. */
export function inlandTrend(store, piece, x, y, cross, field = 'dsm') {
  const distance = Math.max(STEP, STEP - cross);
  const nx = -piece.uy, ny = piece.ux;
  const nearX = x + distance * nx, nearY = y + distance * ny;
  const farX = nearX + STEP * nx, farY = nearY + STEP * ny;
  if (store.sampleWater(piece.zone, nearX, nearY) !== 0 || store.sampleWater(piece.zone, farX, farY) !== 0) return undefined;
  const near = store.sample(piece.zone, nearX, nearY, field);
  const far = store.sample(piece.zone, farX, farY, field);
  return Number.isFinite(near) && Number.isFinite(far) ? near - Math.max(0, far - near) * distance / STEP : undefined;
}

function cliffDelta(piece, signedDistance, height) {
  const face = smooth(0.5 + signedDistance / (2 * FACE));
  const taper = signedDistance >= 0 ? smooth((SHOULDER - signedDistance) / (SHOULDER - STEP)) :
    smooth((TOE + signedDistance) / (TOE - STEP));
  const lift = Math.min(piece.maxLift, Math.max(0, piece.top - height));
  const cut = piece.kind === 'coastline' ? 0 : Math.min(piece.maxLift, Math.max(0, height - piece.low));
  return (face * lift - (1 - face) * cut) * taper;
}

function inlandCliffDelta(store, piece, x, y, cross, height, field, dsmTrend) {
  const face = smooth(0.5 + cross / (2 * FACE));
  const shoulder = smooth((SHOULDER - cross) / (SHOULDER - STEP));
  const trend = face > 0 && field === 'open' ? inlandTrend(store, piece, x, y, cross, field) : dsmTrend;
  const supported = Math.min(dsmTrend ?? -Infinity, trend ?? -Infinity) + 1;
  const ceiling = Math.max(piece.mappedTop ?? -Infinity, supported);
  const lift = Math.min(piece.maxLift, Math.max(0, Math.min(piece.top, ceiling) - height));
  // Compress the source transect towards its toe. A monotone source stays monotone
  // on this side of the face because the offset grows more slowly than cross.
  const offset = STEP * clamp((TOE + cross) / TOE, 0, 1);
  const toe = face < 1 && offset > 0 ? Math.max(piece.low,
    store.sample(piece.zone, x + offset * piece.uy, y - offset * piece.ux, field)) : height;
  const cut = Math.min(piece.maxLift, Math.max(0, height - toe));
  return face * lift * shoulder - (1 - face) * cut;
}

/** Search short radial transects for supported local crests of an existing caldera. */
export function traceCalderaRim(store, { zone, lon, lat, inner, outer }) {
  const [x, y] = project(zone, lon, lat);
  const count = Math.round(2 * Math.PI * ((inner + outer) / 2) / 36);
  const radii = [];
  for (let i = 0; i < count; i++) {
    const angle = 2 * Math.PI * i / count;
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const ground = r => store.sample(zone, x + r * ux, y + r * uy);
    let best = 0;
    let radius = null;
    for (let r = inner; r <= outer; r += STEP) {
      const crest = ground(r);
      const inward = crest - ground(r - 96);
      const outward = crest - ground(r + 96);
      if (inward < 18 || outward < 4 || crest + 1 < Math.max(ground(r - STEP), ground(r + STEP))) continue;
      const score = inward + outward * 0.5;
      if (score > best) {
        best = score;
        radius = r;
      }
    }
    radii.push(radius);
  }
  const points = radii.map((radius, i) => {
    const previous = radii[(i + count - 1) % count], next = radii[(i + 1) % count];
    if (radius === null || previous === null || next === null ||
        Math.abs(previous - radius) > 160 || Math.abs(next - radius) > 160) return null;
    const r = (previous + radius * 2 + next) / 4;
    const angle = 2 * Math.PI * i / count;
    return [x + r * Math.cos(angle), y + r * Math.sin(angle)];
  });
  const sections = [];
  let part = [];
  const gap = points.indexOf(null);
  for (let i = 1; i <= count + 1; i++) {
    const point = points[(gap + i) % count];
    if (point) part.push(point);
    if (point && i <= count) continue;
    if (part.length > 1) sections.push(part);
    part = [];
  }
  return sections;
}

function addSummit(index, store, { zone, lon, lat, height, radius, search }) {
  const [x, y] = project(zone, lon, lat);
  let best;
  let high = -Infinity;
  for (let sy = Math.ceil((y - search) / STEP) * STEP; sy <= y + search; sy += STEP) {
    for (let sx = Math.ceil((x - search) / STEP) * STEP; sx <= x + search; sx += STEP) {
      if (Math.hypot(x - sx, y - sy) > search || store.sampleWater(zone, sx, sy) !== 0) continue;
      const raw = store.sample(zone, sx, sy);
      if (raw > high) {
        high = raw;
        best = { x: sx, y: sy };
      }
    }
  }
  if (!best || !Number.isFinite(high) || Math.abs(height - high) > 100) return false;
  const dsmLift = Math.max(0, height - high);
  const openLift = clamp(height - store.sample(zone, best.x, best.y, 'open'), 0, 100);
  const { x: sx, y: sy } = best;
  index.add(zone, { kind: 'summit', ...best, radius, dsmLift, openLift, height },
    sx - radius, sy - radius, sx + radius, sy + radius);
  return true;
}

/** Precompute profiles against immutable v1 terrain, with metre-space bins shared by all cells. */
export function planRelief(store, features, { calderas = [], summits = [], mode = 'current' } = {}) {
  const index = new SpatialBins();
  const beaches = beachIndex(features);
  const counts = {};
  const rimSections = {};
  const plan = { index, beaches, counts, rimSections, store, mode, inlandPieces: [] };
  const coast = indexMarineCoast(features);
  for (const feature of features) {
    if (['cliff', 'coastline', 'ridge', 'arete'].includes(feature.kind)) addLine(plan, feature, coast);
  }
  if (mode !== 'published') suppressStackedCliffs(plan);
  for (const caldera of calderas) {
    const sections = traceCalderaRim(store, caldera);
    const before = counts.ridge ?? 0;
    for (const pts of sections) addLine(plan, { zone: caldera.zone, kind: 'ridge', pts });
    rimSections[caldera.name] = { sections: sections.length, profiles: (counts.ridge ?? 0) - before };
  }
  for (const summit of summits) {
    if (addSummit(index, store, summit)) counts.summit = (counts.summit ?? 0) + 1;
  }
  return plan;
}

export function reliefAt(plan, pieces, x, y, dsm, open) {
  let cliff, coast;
  let ridge = 0, summitDsm = 0, summitOpen = 0;
  for (const piece of pieces) {
    if (piece.stacked) continue;
    if (piece.kind === 'summit') {
      const weight = smooth(1 - Math.hypot(x - piece.x, y - piece.y) / piece.radius);
      summitDsm = Math.max(summitDsm, Math.min(piece.height - dsm, piece.dsmLift * weight));
      summitOpen = Math.max(summitOpen, Math.min(piece.height - open, piece.openLift * weight));
      continue;
    }
    const location = nearest(piece, x, y);
    if (location.distance >= SHOULDER) continue;
    const along = piece.start + location.along;
    const weight = piece.closed ? 1 : smooth(Math.min(along, piece.length - along) / 24);
    if (weight === 0) continue;
    if (piece.kind === 'ridge' || piece.kind === 'arete') {
      ridge = Math.max(ridge, piece.lift * weight * smooth(1 - location.distance / 32));
    } else {
      const current = piece.kind === 'cliff' ? cliff : coast;
      if (current && current.distance <= location.distance) continue;
      const result = { ...location, weight, piece };
      if (piece.kind === 'cliff') cliff = result;
      else coast = result;
    }
  }
  const face = cliff ?? coast;
  if (face) {
    // The correction decays around endpoints as well as across the face.
    const endWeight = smooth(1 - (face.distance - Math.abs(face.cross)) / STEP);
    const weight = face.weight * endWeight;
    const { piece, cross } = face;
    if (piece.inland && plan.mode !== 'published') {
      const trend = cross > -FACE ? inlandTrend(plan.store, piece, x, y, cross) : undefined;
      return [inlandCliffDelta(plan.store, piece, x, y, cross, dsm, 'dsm', trend) * weight + summitDsm,
        inlandCliffDelta(plan.store, piece, x, y, cross, open, 'open', trend) * weight + summitOpen, face];
    }
    return [cliffDelta(piece, cross, dsm) * weight + summitDsm, cliffDelta(piece, cross, open) * weight + summitOpen, face];
  }
  return [ridge + summitDsm, ridge + summitOpen];
}

/** Visit the dry, unprotected lattice samples in occupied relief bins. */
export function visitReliefSamples(plan, zone, bx, by, source, visit, inlandOnly = false) {
  const originX = bx * CELL_SIZE, originY = by * CELL_SIZE;
  for (let y0 = originY; y0 <= originY + CELL_SIZE; y0 += BIN) {
    for (let x0 = originX; x0 <= originX + CELL_SIZE; x0 += BIN) {
      const pieces = plan.index.at(zone, x0 / BIN, y0 / BIN);
      if (!pieces.length || (inlandOnly && !pieces.some(piece => piece.inland))) continue;
      const xEnd = Math.min(x0 + BIN - STEP, originX + CELL_SIZE);
      const yEnd = Math.min(y0 + BIN - STEP, originY + CELL_SIZE);
      for (let y = y0; y <= yEnd; y += STEP) {
        for (let x = x0; x <= xEnd; x += STEP) {
          const i = ((y - originY) / STEP) * N + (x - originX) / STEP;
          if (source.water[i] !== 0 || inBeach(plan.beaches, zone, x, y)) continue;
          visit(i, x, y, pieces);
        }
      }
    }
  }
}

/** Return a corrected copy of a PTR1 cell, or null when every sample remains unchanged. */
export function reconstructCell(plan, zone, bx, by, source) {
  let cell = null;
  visitReliefSamples(plan, zone, bx, by, source, (i, x, y, pieces) => {
    const dsm = source.dsm[i], open = source.open[i];
    const [dd, od] = reliefAt(plan, pieces, x, y, dsm, open);
    const nextDsm = Math.fround(dsm + dd);
    const nextOpen = Math.fround(open + od);
    if (nextDsm === dsm && nextOpen === open) return;
    cell ??= { dsm: source.dsm.slice(), open: source.open.slice(), water: source.water, changed: 0 };
    cell.dsm[i] = nextDsm;
    cell.open[i] = nextOpen;
    cell.changed++;
  });
  return cell;
}
