import { LC, ZONE } from '../../shared/enums.js';
import { coastBox, coastForTile } from '../ground/coast-source.js';
import { COAST_LAND, COAST_SEA } from '../ground/coastline.js';
import { CLIFF_ROCK } from './cliff-lithology.js';
import { MARINE_FLOOR_Z } from '../ocean/marine-floor.js';
import { intersectsSagresRock, sagresRockAt } from './sagres-shore.js';

const REACH = 145;
const BIN = 32;
const SHORE_BAND = 20;
const TOE = -1.35;
const ROCK_RIM_HOLD = 14;
const ROCK_RIM_BLEND = 16;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const rocks = new Set([CLIFF_ROCK.LIMESTONE, CLIFF_ROCK.GRANITE, CLIFF_ROCK.SCHIST]);
const protectedCover = new Set([LC.SAND, LC.WATER, LC.WETLAND, LC.BUILTUP, LC.RESIDENTIAL, LC.ROAD_SURFACE,
  LC.PLAZA, LC.INDUSTRIAL, LC.RAILWAY, LC.AIRPORT, LC.FARMLAND, LC.VINEYARD, LC.ORCHARD, LC.OLIVE_GROVE]);

function eligibleProfiles(tile, shards) {
  if (tile.zone !== ZONE.MAINLAND || tile.level !== 0 || !shards?.length) return [];
  const { minX, minY, maxX, maxY } = coastBox(tile.originX, tile.originY, tile.size, REACH + SHORE_BAND);
  const sagres = intersectsSagresRock(tile);
  return shards.flatMap(shard => shard.profiles.filter(({ x, y, a, toeA, span, rock, shelf }) =>
    (shelf || sagres && sagresRockAt(x, y)) && rocks.has(rock) && a - toeA >= 9 && a >= 16 &&
    x + span >= minX && x - span <= maxX && y + span >= minY && y - span <= maxY));
}

export function hasHeadlandProfiles(tile, shards) {
  return eligibleProfiles(tile, shards).length > 0;
}

function guideAt(profiles, x, y, ux, uy) {
  let total = 0, width = 0, crest = 0, rock;
  let direct, directDistance = 11;
  const rocky = sagresRockAt(x, y);
  const scores = [];
  for (const profile of profiles) {
    const alignment = ux * profile.ux + uy * profile.uy;
    if (alignment <= 0.18) continue;
    const dx = profile.x - x, dy = profile.y - y;
    const offset = clamp(-(dx * ux + dy * uy) / alignment, 0, profile.span);
    const ex = dx + offset * profile.ux, ny = dy + offset * profile.uy;
    const inland = ny * ux - ex * uy, lateral = Math.abs(ex * ux + ny * uy);
    if (!profile.shelf) {
      const distance = Math.hypot(inland, lateral);
      if (rocky && distance < directDistance) {
        direct = profile;
        directDistance = distance;
      }
      continue;
    }
    if (inland <= 10 || inland >= REACH || lateral >= 36) continue;
    // Favour profiles directly upslope. Averaging over the adjoining survey
    // segments removes the steps between their individually measured levels.
    const weight = smooth((inland - 10) / 12) * (1 - smooth((inland - 130) / 15)) *
      (1 - smooth(lateral / 36)) * alignment * profile.span / (22 + inland);
    width += inland * weight;
    crest += mix(profile.a, profile.b, offset / profile.span) * weight;
    scores[profile.rock] = (scores[profile.rock] ?? 0) + weight;
    if (rock === undefined || scores[profile.rock] > scores[rock]) rock = profile.rock;
    total += weight;
  }
  if (!(total > 0.012)) return direct && { width: 14, crest: direct.a, rock: direct.rock,
    strength: 1 - smooth((directDistance - 4) / 7), rocky };
  return { width: width / total, crest: crest / total, rock, strength: smooth((total - 0.012) / 0.14), rocky };
}

function squareDistance({ a, ux, uy, span }, x, y) {
  const dx = x - a.x, dy = y - a.y;
  const s = clamp(dx * ux + dy * uy, 0, span);
  return (dx - s * ux) ** 2 + (dy - s * uy) ** 2;
}

function shoreGuides(tile, coast, profiles) {
  const { originX, originY, size } = tile;
  const { index, ox, oy } = coast;
  const dx = originX - ox, dy = originY - oy;
  const bins = new Map(), points = new Map(), segments = [];
  const key = (x, y) => x * 65536 + y;
  const point = (x, y, ux, uy) => {
    const id = `${x}/${y}`;
    if (!points.has(id)) points.set(id, { x, y, ux: 0, uy: 0 });
    const p = points.get(id);
    p.ux += ux;
    p.uy += uy;
    return p;
  };
  for (const edge of index.edges(coastBox(ox, oy, size, REACH + SHORE_BAND))) {
    const x = edge.x + dx, y = edge.y + dy, ex = edge.bx + dx, ey = edge.by + dy;
    const span = Math.hypot(ex - x, ey - y);
    if (span < 0.01) continue;
    const ux = (ex - x) / span, uy = (ey - y) / span;
    const steps = Math.ceil(span / 12);
    let a = point(x, y, ux, uy);
    for (let i = 1; i <= steps; i++) {
      const b = i === steps ? point(ex, ey, ux, uy) : point(mix(x, ex, i / steps), mix(y, ey, i / steps), ux, uy);
      segments.push({ a, b, ux, uy, span: span / steps });
      a = b;
    }
  }
  for (const p of points.values()) {
    const length = Math.hypot(p.ux, p.uy);
    if (length > 0.001) p.guide = guideAt(profiles, p.x, p.y, p.ux / length, p.uy / length);
  }
  for (const segment of segments) {
    const { a, b } = segment;
    if (!a.guide && !b.guide) continue;
    const pad = Math.max(a.guide?.width ?? 0, b.guide?.width ?? 0) +
      (a.guide?.rocky || b.guide?.rocky ? ROCK_RIM_HOLD + ROCK_RIM_BLEND : SHORE_BAND);
    for (let j = Math.floor((Math.min(a.y, b.y) - pad) / BIN); j <= Math.floor((Math.max(a.y, b.y) + pad) / BIN); j++) {
      for (let i = Math.floor((Math.min(a.x, b.x) - pad) / BIN); i <= Math.floor((Math.max(a.x, b.x) + pad) / BIN); i++) {
        const id = key(i, j);
        if (!bins.has(id)) bins.set(id, { i, j, segments: [] });
        bins.get(id).segments.push(segment);
      }
    }
  }
  // A segment farther than the nearest centre distance plus the full
  // diagonal cannot win anywhere in this bin (triangle inequality).
  for (const [id, { i, j, segments }] of bins) {
    if (segments.length < 9) {
      bins.set(id, segments);
      continue;
    }
    const x = (i + 0.5) * BIN, y = (j + 0.5) * BIN;
    const distances = segments.map(segment => squareDistance(segment, x, y));
    const limit = (Math.sqrt(Math.min(...distances)) + BIN * Math.SQRT2 + 0.001) ** 2;
    bins.set(id, segments.filter((_, k) => distances[k] <= limit));
  }
  if (bins.size) return (x, y) => bins.get(key(Math.floor(x / BIN), Math.floor(y / BIN)));
}

/** Reconstruct the lower escarpment between directed OSM coast and surveyed crest. */
export function headlandSurface(tile, shards) {
  const profiles = eligibleProfiles(tile, shards);
  if (!profiles.length) return undefined;
  const coast = coastForTile(tile, { raw: true });
  if (!coast?.precise && !tile.coastlines?.length) return undefined;
  const { index, ox, oy } = coast;
  const { originX, originY, size } = tile;
  const { cls, n } = tile.landcover ?? {};
  const bucket = shoreGuides(tile, coast, profiles);
  if (!bucket) return undefined;

  function nearest(x, y, radius) {
    let chosen, along, cross, distance2 = radius ** 2;
    for (const edge of bucket(x, y) ?? []) {
      const { a, ux, uy, span } = edge;
      const dx = x - a.x, dy = y - a.y;
      const s = clamp(dx * ux + dy * uy, 0, span);
      const d2 = (dx - s * ux) ** 2 + (dy - s * uy) ** 2;
      if (d2 >= distance2) continue;
      distance2 = d2;
      along = s / span;
      cross = dy * ux - dx * uy;
      chosen = edge;
    }
    if (!chosen) return undefined;
    const first = chosen.a.guide ?? chosen.b.guide, last = chosen.b.guide ?? first;
    const strength = mix(chosen.a.guide?.strength ?? 0, chosen.b.guide?.strength ?? 0, along);
    if (strength <= 0.01) return undefined;
    const source = along <= 0.5 ? first : last;
    return { width: mix(first.width, last.width, along), crest: mix(first.crest, last.crest, along),
      rock: source.rock, rocky: source.rocky && sagresRockAt(x, y), strength, distance: Math.sqrt(distance2),
      cross, nx: -chosen.uy, nz: -chosen.ux };
  }

  const cell = x => clamp(Math.floor(x * n / size), 0, n - 1);
  const coverAt = (x, y) => cls?.[cell(y - originY) * n + cell(x - originX)];
  const side = (x, y) => index.side(x - originX + ox, y - originY + oy);
  function gridSides(count, step) {
    // Shift the raster's cell centres to the regular terrain vertices.
    return index.raster(coastBox(ox - step / 2, oy - step / 2, size + step), count);
  }
  function sample(x, y, knownSide) {
    const guide = nearest(x, y, knownSide === COAST_SEA ? SHORE_BAND : REACH + ROCK_RIM_HOLD + ROCK_RIM_BLEND);
    if (!guide) return undefined;
    const { distance, strength, width } = guide;
    const mappedSide = knownSide ?? side(x, y);
    if (mappedSide !== COAST_LAND && mappedSide !== COAST_SEA) return undefined;
    const land = mappedSide === COAST_LAND;
    const rim = guide.rocky ? ROCK_RIM_HOLD + ROCK_RIM_BLEND : 14;
    if (!land && distance >= SHORE_BAND || land && distance >= width + rim) return undefined;
    if (land && protectedAt(x, y, guide.rocky)) return undefined;
    guide.distance = Math.max(0.00001, distance) * (land ? 1 : -1);
    guide.weight = strength;
    return guide;
  }

  // The mapped deposit off Odeceixe extends beyond the cliff guides.
  // Lower only sea-side sand overlay vertices, preserving the surveyed
  // land and a fringe of mapped beach immediately beside the water.
  const odeceixe = coast.precise && tile.zone === ZONE.MAINLAND && originX < -58860 && originX + size > -59270 &&
    originY < -246725 && originY + size > -247425;
  function offshoreSandHeight(x, y, height) {
    if (height < TOE) return height;
    const cover = coverAt(x, y);
    const deposit = odeceixe && x > -59270 && x < -58860 && y > -247425 && y < -246725;
    if (cover !== LC.SEA && !(deposit && cover === LC.SAND)) return height;
    if (side(x, y) !== COAST_SEA) return height;
    if (deposit) {
      const box = coastBox(x - originX + ox, y - originY + oy, 0, 8);
      // The ocean is translucent. Merely moving the isolated deposit
      // to the cliff toe leaves a pale underwater polygon. The sync path
      // takes positions only, so bury its offshore interior below the
      // marine floor. The worker also omits those triangles entirely.
      if (!index.edges(box).size) return MARINE_FLOOR_Z - 1;
      return cover === LC.SEA ? TOE : height;
    }
    const guide = nearest(x, y, 105);
    if (!guide || guide.distance > 6 && guide.cross >= 0) return height;
    // Mapped sand can describe a submerged deposit. Fade under the water
    // immediately offshore without lowering any dry beach vertices.
    return mix(height, TOE, smooth(guide.distance / 1.5) * smooth(guide.strength / 0.4));
  }

  function protectedAt(x, y, rocky) {
    const cover = coverAt(x, y);
    return protectedCover.has(cover) && !(rocky && cover === LC.SAND);
  }

  return { sample, gridSides, offshoreSandHeight, protectedAt, odeceixe };
}

export function headlandCliff(guide, lowerProfile) {
  const naturalEdge = lowerProfile && !lowerProfile.shelf && lowerProfile.distance > -4 && lowerProfile.distance < 4 ?
    lowerProfile.crest : 0;
  const crest = Math.max(naturalEdge, clamp(guide.crest * 0.19, 4, 22));
  const { distance, nx, nz, rock, weight, rocky } = guide;
  return { distance, nx, nz, rock, weight, rocky, id: 'coastal', crest,
    toe: rocky ? -2.8 : TOE, shelf: false, headland: true };
}

export function headlandHeight(raw, guide, cliff) {
  if (!guide || guide.distance < 0) return raw;
  const t = clamp(guide.distance / guide.width, 0, 1);
  const toeCrest = cliff?.crest ?? clamp(guide.crest * 0.19, 4, 22);
  const rise = t ** 1.22;
  const shoulder = mix(toeCrest, guide.crest, guide.rocky ? mix(rise, 1, smooth((t - 0.72) / 0.28)) : rise);
  // The mapped crest can lie on the low side of the inland DEM ramp.
  // Carry the rocky shoulder across that gap before handing back to the plateau.
  const fade = guide.rocky ? (guide.distance - guide.width - ROCK_RIM_HOLD) / ROCK_RIM_BLEND : (t - 0.69) / 0.31;
  const weight = smooth(guide.strength / 0.55) * (1 - smooth(fade));
  return mix(raw, Math.max(raw, shoulder), weight);
}

// Preserve indices on the beach side. Only remove faces with all three
// vertices deliberately buried by the Odeceixe correction.
export function exposedSandIndices(positions, indices, headland) {
  if (!headland?.odeceixe || !indices || !positions) return;
  let kept, count = 0;
  for (let i=0; i<indices.length; i+=3) {
    if (positions[3*indices[i]+1] < MARINE_FLOOR_Z &&
        positions[3*indices[i+1]+1] < MARINE_FLOOR_Z &&
        positions[3*indices[i+2]+1] < MARINE_FLOOR_Z) {
      if (!kept) {
        kept = indices.slice();
        count = i;
      }
    } else if (kept) {
      kept[count++] = indices[i];
      kept[count++] = indices[i+1];
      kept[count++] = indices[i+2];
    }
  }
  return kept?.subarray(0,count);
}

export function submergeHeadlandSand(positions, tile, headland) {
  if (!headland) return undefined;
  let lowered;
  for (let i = 0; i < positions.length; i += 3) {
    const height = positions[i + 1];
    const depth = headland.offshoreSandHeight(tile.originX + positions[i], tile.originY - positions[i + 2], height);
    if (depth === height) continue;
    lowered ??= positions.slice();
    lowered[i + 1] = depth;
  }
  return lowered;
}
