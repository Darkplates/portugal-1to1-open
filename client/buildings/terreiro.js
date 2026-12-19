import { ARCH, AREA, BF } from '../../shared/enums.js';
import { galleryBack } from './alentejo.js';
import { minhoEdges } from './minho.js';
import { cleanRing } from './polygon.js';

const SQUARE_ID = 677181958;
const BAY_PITCH = 4.55;
const PIER_WIDTH = 1.35;
const FRONT_TOLERANCE = .55;
const ENTRANCE_SPAN = 3.55;
const NOT_A_WING = BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const dot = (x, y, ux, uy) => x * ux + y * uy;

function inBox(ring, { minX, minY, maxX, maxY }) {
  for (let i = 0; i < ring.length; i += 2) {
    if (ring[i] >= minX && ring[i] <= maxX && ring[i + 1] >= minY && ring[i + 1] <= maxY) return true;
  }
  return false;
}

function bounds(ring, margin = 0) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  return { minX: minX - margin, minY: minY - margin, maxX: maxX + margin, maxY: maxY + margin };
}

function wing(edge) {
  if (edge.ux > .88) return 'north';
  if (edge.uy > .88) return 'west';
  if (edge.uy < -.88) return 'east';
}

function onSquare(edge, boundary) {
  const { a: [x, y], ux: ex, uy: ey, len } = edge;
  let length = 0;
  for (const { a, b, ux, uy } of boundary) {
    // Both outlines are CCW, so a shared facade faces the ring in reverse.
    if (dot(ex, ey, ux, uy) > -.98) continue;
    const ax = a[0] - x, ay = a[1] - y, bx = b[0] - x, by = b[1] - y;
    if (Math.abs(dot(ax, ay, -ey, ex)) > FRONT_TOLERANCE ||
        Math.abs(dot(bx, by, -ey, ex)) > FRONT_TOLERANCE) continue;
    length += Math.max(0, Math.min(len, dot(ax, ay, ex, ey)) - Math.max(0, dot(bx, by, ex, ey)));
    if (length >= len * .77) return true;
  }
  return false;
}

function frontages(ring, boundary) {
  const edges = minhoEdges(ring);
  const fronts = [];
  const used = new Set();
  for (const seed of edges.slice().sort((a, b) => b.len - a.len)) {
    if (seed.len < ENTRANCE_SPAN || !wing(seed) || !onSquare(seed, boundary)) continue;
    const start = ring.indexOf(seed.a);
    if (used.has(start)) continue;
    const { ux, uy, a } = seed;
    const along = p => dot(p[0] - a[0], p[1] - a[1], ux, uy);
    const offset = p => Math.abs(dot(p[0] - a[0], p[1] - a[1], -uy, ux));
    const n = ring.length;
    let first = start, last = (start + 1) % n;
    // Keep the original upper wall. At ground level one run replaces the
    // surveyed centimetre-scale jogs around the outside of individual piers.
    for (const direction of [-1, 1]) {
      let end = direction < 0 ? first : last;
      for (let spare = 2; spare < n; spare++) {
        const next = (end + direction + n) % n;
        const step = direction * (along(ring[next]) - along(ring[end]));
        if (next === first || next === last || used.has(direction < 0 ? next : end) ||
            step < -.12 || offset(ring[next]) > FRONT_TOLERANCE) break;
        if (step > .85 && !onSquare(edges[direction < 0 ? next : end], boundary)) break;
        end = next;
      }
      if (direction < 0) first = end;
      else last = end;
    }
    const [edge] = minhoEdges([ring[first], ring[last]]);
    if (!onSquare(edge, boundary)) continue;
    for (let i = first; i !== last; i = (i + 1) % n) used.add(i);
    fronts.push({ ...edge, first, last, wing: wing(seed) });
  }
  return fronts;
}

export function terreiroSite(tile, neighbours = []) {
  if (tile.zone !== 0 || tile.level !== 0) return;
  const sources = [tile, ...neighbours.filter(other => other !== tile && other.zone === 0 && other.level === 0 &&
    (other.x !== tile.x || other.y !== tile.y) && Math.abs(other.x - tile.x) <= 1 && Math.abs(other.y - tile.y) <= 1)];
  // The clipped outline can have a straight artificial tile edge. At the
  // boundary only match a facade if it follows an original (non-clip) edge.
  const outline = [];
  const boundary = [];
  for (const source of sources) {
    const area = source.areas?.find(area => area.id === SQUARE_ID && area.cls === AREA.PLAZA);
    const ring = cleanRing(area?.rings?.[0]);
    if (!ring) continue;
    const dx = source.originX - tile.originX, dy = source.originY - tile.originY;
    outline.push(...ring.map(([x, y]) => [x + dx, y + dy]));
    for (const edge of minhoEdges(ring)) {
      if ([0, 1].some(axis => edge.a[axis] === edge.b[axis] &&
          (edge.a[axis] === 0 || edge.a[axis] === source.size))) continue;
      boundary.push({ ...edge, a: [edge.a[0] + dx, edge.a[1] + dy], b: [edge.b[0] + dx, edge.b[1] + dy] });
    }
  }
  if (!outline.length) return;
  const box = bounds(outline, 7);
  const pillars = [];
  for (const source of sources) {
    const dx = source.originX - tile.originX, dy = source.originY - tile.originY;
    for (const b of source.buildings) {
      if (b.archetype !== ARCH.GARAGE_SHED || b.levels !== 1 || b.name || b.height > 4) continue;
      if (source === tile && !inBox(b.ring, box)) continue;
      const points = cleanRing(b.ring)?.map(([x, y]) => [x + dx, y + dy]);
      if (!points) continue;
      const { minX, minY, maxX, maxY } = bounds(points);
      if (maxX - minX < 5.5 && maxY - minY < 5.5 &&
          maxX >= box.minX && minX <= box.maxX && maxY >= box.minY && minY <= box.maxY) pillars.push(points);
    }
  }
  const matches = new WeakMap();
  const near = building => !building.landmark && !building.userData?.synthetic && !(building.flags & NOT_A_WING) &&
    building.levels >= 2 && building.height >= 9 && building.height < 24 && inBox(building.ring, box);
  const galleries = [];
  for (const building of tile.buildings) {
    if (!near(building)) continue;
    const ring = cleanRing(building.ring);
    if (!ring) continue;
    const fronts = frontages(ring, boundary);
    if (fronts.length) galleries.push({ building, ring, fronts });
  }
  function side(front, ring, start) {
    const index = start ? front.first : front.last;
    const point = ring[index];
    const next = ring[(index + (start ? ring.length - 1 : 1)) % ring.length];
    return { point, dx: next[0] - point[0], dy: next[1] - point[1] };
  }
  for (const { building, ring, fronts } of galleries) {
    for (const front of fronts) {
      for (const start of [true, false]) {
        const { point, dx, dy } = side(front, ring, start);
        const inward = dot(dx, dy, -front.uy, front.ux);
        if (inward < 5.2 || inward < Math.hypot(dx, dy) * .98) continue;
        const joins = galleries.some(peer => peer.building !== building && peer.fronts.some(other => {
          if (other.wing !== front.wing || dot(front.ux, front.uy, other.ux, other.uy) < .99) return false;
          const end = side(other, peer.ring, !start);
          return Math.hypot(point[0] - end.point[0], point[1] - end.point[1]) < .02 &&
            Math.hypot(dx - end.dx, dy - end.dy) < .03;
        }));
        if (joins) front[start ? 'startJoin' : 'endJoin'] = [point[0] + dx * 5 / inward, point[1] + dy * 5 / inward];
      }
    }
    matches.set(building.ring, fronts);
  }
  return {
    fronts: building => matches.get(building.ring),
    pillars,
    frontageMetres: galleries.reduce((sum, { fronts }) => sum + fronts.reduce((length, front) => length + front.len, 0), 0),
  };
}

function bayLayout(front, pillars) {
  const { a, ux, uy, len } = front;
  const mapped = [];
  let startPier = PIER_WIDTH * .5, endPier = len - PIER_WIDTH * .5;
  for (const points of pillars) {
    const x = points[0][0] - a[0], y = points[0][1] - a[1];
    const estimate = dot(x, y, ux, uy);
    if (estimate < -4 || estimate > len + 4 || Math.abs(dot(x, y, -uy, ux)) > 2.8) continue;
    let left = Infinity, right = -Infinity, nearest = Infinity, farthest = -Infinity;
    for (const p of points) {
      const x = p[0] - a[0], y = p[1] - a[1];
      const along = dot(x, y, ux, uy), inset = dot(x, y, -uy, ux);
      left = Math.min(left, along); right = Math.max(right, along);
      nearest = Math.min(nearest, inset); farthest = Math.max(farthest, inset);
    }
    const width = right - left;
    const center = (left + right) * .5;
    if (width > 1.58 && width <= 5 && nearest >= -.8 && nearest <= .65 && farthest <= 3) {
      // Wide terminal piers are mapped as footprints in their own right.
      // Use their actual extent before fitting the first and last open bays.
      if (left <= .6 && right > 0) startPier = Math.max(startPier, right + .04);
      if (right >= len - .6 && left < len) endPier = Math.min(endPier, left - .04);
    }
    if (width >= .85 && width <= 2.55 && center >= ENTRANCE_SPAN && center <= len - ENTRANCE_SPAN &&
        nearest >= -.55 && nearest <= .65 && farthest <= 2.55) {
      mapped.push({ center, width: Math.max(PIER_WIDTH, width + .06) });
    }
  }
  mapped.sort((a, b) => a.center - b.center);
  const first = startPier - PIER_WIDTH * .5, last = endPier + PIER_WIDTH * .5;
  if (last - first < ENTRANCE_SPAN) return;
  const posts = [{ center: first, width: PIER_WIDTH }];
  const endPost = { center: last, width: PIER_WIDTH };
  for (const post of [...mapped, endPost]) {
    if (post !== endPost && post.center > last - ENTRANCE_SPAN) continue;
    const previous = posts.at(-1), distance = post.center - previous.center;
    if (distance < ENTRANCE_SPAN && post !== endPost) continue;
    const bays = Math.max(1, Math.min(Math.floor(distance / (.75 * BAY_PITCH)), Math.round(distance / BAY_PITCH)));
    for (let i = 1; i < bays; i++) posts.push({ center: previous.center + distance * i / bays, width: PIER_WIDTH });
    posts.push(post);
  }
  const piers = posts.map(({ center, width }) => [Math.max(0, center - width * .5), Math.min(len, center + width * .5)]);
  piers[0][0] = 0;
  piers.at(-1)[1] = len;
  const openings = posts.slice(1).map(({ center }, i) => ({
    from: piers[i][1], to: piers[i + 1][0], start: posts[i].center, end: center,
  }));
  return { piers, openings };
}

export function terreiroFrontages(planned, pillars, { ring, holes, ground, eave, bottom }, gradeAt) {
  const edges = minhoEdges(ring);
  const fronts = [];
  let highestCrown = -Infinity;
  for (const front of planned) {
    const { first, last, a, ux, uy } = front;
    const otherEdges = edges.filter((_, i) => first < last ? i < first || i >= last : i < first && i >= last);
    for (const depth of [5, 4.5, 4]) {
      const back = galleryBack(front, otherEdges, ring, holes, depth);
      if (!back) continue;
      const layout = bayLayout(front, pillars);
      if (!layout) break;
      const { piers, openings } = layout;
      let baseZ = bottom;
      for (const opening of openings) {
        const u = (opening.from + opening.to) * .5;
        const grade = gradeAt?.(a[0] + ux * u + uy * .20, a[1] + uy * u - ux * .20);
        opening.grade = Number.isFinite(grade) ? grade : ground;
        baseZ = Math.min(baseZ, opening.grade - .55);
        highestCrown = Math.max(highestCrown, opening.grade + 6.15);
      }
      const openStart = depth === 5 && !!front.startJoin, openEnd = depth === 5 && !!front.endJoin;
      if (openStart) back[0] = front.startJoin;
      if (openEnd) back[1] = front.endJoin;
      fronts.push({ ...front, a: ring[first], b: ring[last], kind: 'terreiro', edgeIndex: first,
        back, depth, baseZ, reveal: 1.68, openStart, openEnd,
        bays: openings.length, span: front.len / openings.length, pier: PIER_WIDTH, piers, openings });
      break;
    }
  }
  // One upper collider per building, with arches following the pavement
  // below it. The intake stays below the existing eaves and roof geometry.
  const ceiling = Math.min(eave - 1.2, highestCrown + .43);
  return fronts.map(front => {
    for (const opening of front.openings) {
      const rise = (opening.to - opening.from) * .5;
      opening.spring = Math.min(opening.grade + 6.15, ceiling - .35) - rise;
    }
    return { ...front, ceiling };
  });
}
