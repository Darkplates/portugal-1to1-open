import { ROOF, STYLE } from '../../shared/enums.js';
import { arcadePaths, facesPlaza, galleryBack, galleryGrade, giraldoGallery, giraldoSites, townArcade, townPlazas } from './alentejo.js';
import { minhoEdges, sobradoFrontage, sobradoSites } from './minho.js';
import { containsPoint, intersectsSegments } from './polygon.js';
import { PORTO_WALL, portoStreetContext } from './porto.js';
import { terreiroFrontages, terreiroSite } from './terreiro.js';

export function arcadeContext(tile, neighbours) {
  let street, plazas, giraldo, sobrado, paths, terreiro;
  return {
    street: () => street ??= portoStreetContext(tile, neighbours),
    plazas: () => plazas ??= townPlazas(tile, neighbours),
    giraldo: () => giraldo ??= giraldoSites(tile, neighbours),
    sobrado: () => sobrado ??= sobradoSites(tile, neighbours),
    paths: () => paths === undefined ? (paths = arcadePaths(tile, neighbours)) : paths,
    terreiro: () => terreiro === undefined ? (terreiro = terreiroSite(tile, neighbours) ?? null) : terreiro,
  };
}

function arcadeFront(front, kind, ring, source = front) {
  const { len, ceiling, depth } = front;
  const bays = front.bays ?? Math.max(1, Math.round(len / 3.35));
  const span = front.span ?? len / bays;
  const pier = front.pier ?? Math.min(.60, span * .22);
  const half = (span - pier) * .5;
  const rise = front.rise ?? Math.min(.66, half * .55);
  const spring = front.spring ?? ceiling - .31 - rise;
  const reveal = front.reveal ?? Math.min(.32, depth);
  const piers = Array.from({ length: bays + 1 }, (_, i) =>
    [Math.max(0, i * span - pier * .5), Math.min(len, i * span + pier * .5)]);
  return { ...front, kind, edgeIndex: ring.indexOf(source.a), bays, span, pier, rise, spring, reveal, piers };
}

function overlapCut(p, q) {
  return containsPoint(p, ...q[2]) || containsPoint(q, ...p[2]) ||
    p.some((a, i) => q.some((b, j) => intersectsSegments(a, p[(i + 1) % 4], b, q[(j + 1) % 4])));
}

function genericArcades(ring, holes, edges, candidates, kind, ground, ceiling, gradeAt, covered) {
  const selected = [], cuts = [];
  for (const { edge, from, len } of candidates) {
    if (selected.some(front => ring[front.edgeIndex] === edge.a)) continue;
    const { ux, uy } = edge;
    const point = u => [edge.a[0] + ux * u, edge.a[1] + uy * u];
    const a = from === 0 ? edge.a : point(from);
    const b = edge.len - from - len < 1e-6 ? edge.b : point(from + len);
    const front = { a, b, ux, uy, len, ceiling };
    if (!covered(front)) continue;
    const bays = Math.max(1, Math.round(len / 3.35));
    for (const depth of [1.65, 1.3, 1.05]) {
      const back = galleryBack(front, edges.filter(other => other !== edge), ring, holes, depth);
      if (!back) continue;
      const cut = [a, b, back[1], back[0]];
      if (cuts.some(other => overlapCut(cut, other))) continue;
      const span = len / bays, pier = Math.min(.60, span * .22);
      const grade = galleryGrade(front, depth, bays, ground, gradeAt);
      const rise = Math.min(.66, (span - pier) * .275, ceiling - grade - 2.38);
      if (rise < .35) continue;
      selected.push(arcadeFront({ ...front, back, depth, bays, span, pier, rise }, kind, ring, edge));
      cuts.push(cut);
      break;
    }
  }
  return selected;
}

export function planArcadeFrontages(building, geometry, { context, fronts, edges, gradeAt, terreiro, terreiroFronts }) {
  const { ring, holes, ground, eave, finish, min, roofOnly, roofShape, minho } = geometry;
  if (!roofOnly && min === 0 && finish.key === 'bld.facade' && terreiroFronts) {
    const planned = terreiroFrontages(terreiroFronts, terreiro.pillars, geometry, gradeAt);
    if (planned.length) return planned;
  }
  if (roofOnly || min > 0 || !finish.key || finish.key === 'bld.facade.far' ||
      !(finish.ground >= 2.45) || building.levels < 2) return [];
  const ceiling = ground + finish.ground;
  if (finish.town) {
    const covered = context.paths()?.covers;
    if (!covered) return [];
    const square = finish.style === STYLE.EVORA_HISTORIC ? context.giraldo() : undefined;
    const gallery = square && giraldoGallery(ring, holes, square, context.street, building, ground, finish.ground, eave, gradeAt);
    if (gallery) return [arcadeFront(gallery, 'giraldo', ring)];
    if (eave < ceiling + 1.55) return [];
    const townEdges = minhoEdges(ring);
    const plaza = context.plazas();
    const candidates = townEdges.filter(edge => !(square && facesPlaza(edge, square.plaza)) &&
      covered(edge) && townArcade(edge, plaza, context.street, ground, building));
    return genericArcades(ring, holes, townEdges, candidates.map(edge => ({ edge, from: 0, len: edge.len })),
      'alentejo', ground, ceiling, gradeAt, covered);
  }
  if (minho?.centre.name === 'Guimarães' && roofShape !== ROOF.NONE && !holes.length &&
      eave > ceiling + 1.65) {
    const front = sobradoFrontage(edges ?? minhoEdges(ring), context.sobrado(), context.street(), building, ground, finish.ground);
    if (!front) return [];
    return [arcadeFront({ ...front, reveal: .22 }, 'sobrado', ring)];
  }
  if (finish.porto && fronts && eave >= ceiling + 1.55) {
    const covered = context.paths()?.covers;
    if (!covered) return [];
    const candidates = fronts.flatMap(({ spans }) => spans.filter(span => span.bits & PORTO_WALL.arcade));
    candidates.sort((a, b) => b.score - a.score);
    return genericArcades(ring, holes, fronts, candidates, 'porto', ground, ceiling, gradeAt, covered);
  }
  return [];
}

export function recessedRing(ring, fronts) {
  const byEdge = new Map(fronts.map(front => [front.edgeIndex, front]));
  if (fronts[0]?.kind === 'terreiro') {
    const ground = [];
    const start = fronts[0].first, n = ring.length;
    for (let i = start, left = n; left > 0;) {
      const front = byEdge.get(i);
      if (!front) {
        ground.push(ring[i]);
        i = (i + 1) % n; left--;
        continue;
      }
      if (!front.openStart) ground.push(front.a);
      ground.push(...front.back);
      left -= (front.last - i + n) % n;
      i = front.last;
      if (front.openEnd) { i = (i + 1) % n; left--; }
    }
    return ground;
  }
  const ground = [];
  for (const [i, point] of ring.entries()) {
    ground.push(point);
    const front = byEdge.get(i);
    if (!front) continue;
    if (front.a !== point) ground.push(front.a);
    ground.push(...front.back);
    if (front.b !== ring[(i + 1) % ring.length]) ground.push(front.b);
  }
  return ground;
}
