import { ROAD, RF, SURF, ZONE } from '../../shared/enums.js';
import { offsetPolyline } from './lines.js';

// Mesh style bytes for gnd.sett. Leave the regular granite and basalt styles
// in styles.js available to all existing paving.
export const HISTORIC_SETT = Object.freeze({
  SCHIST: 9, GRANITE: 10, LIMESTONE: 11, SCHIST_GUTTER: 12, LIMESTONE_GUTTER: 13,
});
const { SCHIST, GRANITE, LIMESTONE, SCHIST_GUTTER, LIMESTONE_GUTTER } = HISTORIC_SETT;
const COLOUR = { [SCHIST]: '#786e67', [GRANITE]: '#908980', [LIMESTONE]: '#b1a68d' };
const EPSILON = 1e-8;

function wall(name, style, vertices, gutters) {
  const east = vertices.filter((_, i) => i % 2 === 0);
  const north = vertices.filter((_, i) => i % 2 === 1);
  return {
    name, style, vertices, gutters, colour: COLOUR[style],
    west: Math.min(...east), south: Math.min(...north), east: Math.max(...east), north: Math.max(...north),
  };
}

function core(name, style, x, y, radius) {
  return { name, style, x, y, radius, colour: COLOUR[style],
    west: x - radius, south: y - radius, east: x + radius, north: y + radius };
}

// PT-TM06 footprints from features-v4. Join short gaps at gates and across
// missing curtains. These boundaries classify streets; they do not model walls.
const VILLAGES = [
  // 135069846 and the eastern bastions of Monsaraz. Include the local lanes
  // in the outer defences. The mapped secondary access remains asphalt.
  wall('Monsaraz', SCHIST, [
    65728, -135580, 65669, -135604, 65646, -135654, 65634, -135656,
    65637, -135660, 65592, -135762, 65570, -135842, 65603, -135871,
    65678, -135807, 65706, -135779, 65766, -135835, 65814, -135814,
    65805, -135739, 65831, -135646, 65794, -135627, 65794, -135579, 65773, -135571,
  ], new Map([[113524079, SCHIST_GUTTER]])),
  // 35801341 and 494050253/494050258, Marvão's inhabited town circuit.
  wall('Marvão', GRANITE, [
    64979, -30025, 64997, -29977, 65029, -29989, 65099, -29989, 65123, -29979,
    65152, -30018, 65213, -30081, 65249, -30121, 65291, -30162, 65326, -30180,
    65309, -30218, 65312, -30320, 65324, -30336, 65307, -30383, 65282, -30357,
    65246, -30355, 65212, -30310, 65199, -30293, 65180, -30281, 65148, -30275,
    65131, -30247, 65098, -30213, 65096, -30202, 65065, -30158, 65044, -30139, 65031, -30107,
  ]),
  // Óbidos, inner face of the municipal circuit (475653576).
  wall('Óbidos', LIMESTONE, [
    -88214, -33351, -88209, -33365, -88158, -33399, -88148, -33411, -88142, -33409,
    -88118, -33432, -88163, -33506, -88169, -33521, -88177, -33519, -88178, -33563,
    -88190, -33597, -88197, -33657, -88237, -33673, -88309, -33773, -88324, -33772,
    -88325, -33780, -88338, -33779, -88370, -33819, -88404, -33875, -88409, -33872,
    -88410, -33862, -88398, -33831, -88387, -33796, -88391, -33795, -88367, -33708,
    -88351, -33636, -88355, -33635, -88340, -33539, -88334, -33509, -88322, -33474,
    -88314, -33384, -88313, -33334, -88307, -33291, -88309, -33267, -88315, -33242,
    -88293, -33236, -88281, -33221, -88260, -33237, -88256, -33245, -88246, -33243,
    -88246, -33286, -88242, -33313, -88231, -33318,
  ], new Map([[252863981, LIMESTONE_GUTTER], [147555753, LIMESTONE_GUTTER], [147555754, LIMESTONE_GUTTER]])),
  // Castelo Rodrigo, the six surviving town curtains (1355092547 et al.).
  wall('Castelo Rodrigo', GRANITE, [
    98400, 134848, 98441, 134823, 98515, 134787, 98554, 134777, 98603, 134781,
    98611, 134795, 98635, 134830, 98638, 134836, 98612, 134875, 98562, 134917,
    98554, 134928, 98538, 134929, 98419, 134919, 98415, 134909, 98389, 134863,
  ]),
  // Sortelha, 628261555 and 163145487, with the southeast rock closing the circuit.
  wall('Sortelha', GRANITE, [
    77864, 73775, 77851, 73771, 77858, 73769, 77858, 73745, 77863, 73731,
    77872, 73717, 77895, 73700, 77921, 73708, 77969, 73709, 78031, 73743,
    78040, 73777, 78052, 73797, 78042, 73823, 78035, 73837, 78010, 73845,
    77981, 73850, 77942, 73845, 77921, 73835, 77896, 73812, 77881, 73794,
  ]),
  core('Monsanto', GRANITE, 86875, 41656, 160),
  core('Castelo Novo', GRANITE, 54354, 45655, 140),
  // 219914360, 219914363, 219921478, Idanha-a-Velha.
  wall('Idanha-a-Velha', GRANITE, [
    84571, 36916, 84569, 36944, 84545, 36969, 84524, 36983, 84494, 36997,
    84461, 37008, 84427, 37009, 84388, 37005, 84373, 36964, 84364, 36917,
    84402, 36845, 84439, 36805, 84461, 36761, 84481, 36745, 84496, 36739,
    84521, 36742, 84538, 36754, 84549, 36775, 84562, 36822, 84565, 36858, 84566, 36908,
  ]),
  core('Linhares da Beira', GRANITE, 56857, 97028, 182),
  core('Piódão', SCHIST, 26242, 62368, 105),
  // Almeida, main bastion line (491943200, 491966855–491966864, 491969060).
  wall('Almeida', GRANITE, [
    103457, 118162, 103480, 118010, 103440, 117999, 103419, 117883, 103511, 117893,
    103524, 117914, 103610, 117892, 103606, 117860, 103680, 117810, 103742, 117888,
    103728, 117925, 103768, 117953, 103820, 117990, 103854, 117964, 103940, 117989,
    103903, 118083, 103866, 118083, 103868, 118225, 103904, 118220, 103948, 118313,
    103851, 118329, 103831, 118300, 103717, 118369, 103736, 118398, 103672, 118467,
    103611, 118381, 103633, 118350, 103498, 118253, 103477, 118284, 103360, 118255, 103411, 118154,
  ]),
  core('Castelo de Vide (Judiaria)', GRANITE, 58250, -27614, 90),
];

export function historicStreetArea({ zone, level = 0, originX, originY, size = 512 }) {
  if (zone !== ZONE.MAINLAND || level !== 0) return;
  return VILLAGES.find(area => area.west <= originX + size && area.east >= originX &&
    area.south <= originY + size && area.north >= originY);
}

function inside(area, x, y) {
  const { vertices } = area;
  if (!vertices) return (x - area.x) ** 2 + (y - area.y) ** 2 <= area.radius ** 2;
  let within = false;
  for (let i = 0, j = vertices.length - 2; i < vertices.length; j = i, i += 2) {
    const ax = vertices[j], ay = vertices[j + 1], bx = vertices[i], by = vertices[i + 1];
    if ((ay > y) !== (by > y) && x < ax + (y - ay) * (bx - ax) / (by - ay)) within = !within;
  }
  return within;
}

function addGateCuts(cuts, area, ax, ay, dx, dy) {
  const { vertices } = area;
  function add(t) {
    if (t > EPSILON && t < 1 - EPSILON) cuts.push(t);
  }
  if (!vertices) {
    const x = ax - area.x, y = ay - area.y;
    const a = dx * dx + dy * dy, b = x * dx + y * dy;
    const discriminant = b * b - a * (x * x + y * y - area.radius ** 2);
    if (discriminant > 0) {
      const root = Math.sqrt(discriminant);
      add((-b - root) / a);
      add((-b + root) / a);
    }
    return;
  }
  for (let i = 0, j = vertices.length - 2; i < vertices.length; j = i, i += 2) {
    const x = vertices[j] - ax, y = vertices[j + 1] - ay;
    const ex = vertices[i] - vertices[j], ey = vertices[i + 1] - vertices[j + 1];
    const det = dx * ey - dy * ex;
    if (Math.abs(det) <= EPSILON) continue;
    const u = (x * dy - y * dx) / det;
    if (u >= 0 && u <= 1) add((x * ey - y * ex) / det);
  }
}

// Return replacement fragments only when the road meets the historic core.
// Each side of a gate shares the same interpolated position and elevation.
export function historicStreetParts(tile, area, road) {
  if (!area || road.cls < ROAD.UNCLASSIFIED || road.cls > ROAD.PEDESTRIAN || road.layer ||
      road.flags & (RF.BRIDGE | RF.TUNNEL | RF.TRAM_TRACKS) || road.waterfrontRaised) return;
  const { pts, z } = road;
  if (!pts || pts.length < 4 || pts.length !== z?.length * 2) return;
  const { originX, originY } = tile;
  const runs = [], cuts = [];
  let run, paved = false, distance = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const x = pts[i - 2], y = pts[i - 1], dx = pts[i] - x, dy = pts[i + 1] - y;
    if (!Number.isFinite(x + y + dx + dy)) return;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length < 0.0001) continue;
    const ax = x + originX, ay = y + originY;
    const ah = z[i / 2 - 1], dh = z[i / 2] - ah;
    cuts.length = 0;
    const overlaps = Math.min(ax, ax + dx) <= area.east && Math.max(ax, ax + dx) >= area.west &&
      Math.min(ay, ay + dy) <= area.north && Math.max(ay, ay + dy) >= area.south;
    if (overlaps) addGateCuts(cuts, area, ax, ay, dx, dy);
    if (cuts.length > 1) cuts.sort((a, b) => a - b);
    cuts.push(1);
    let start = 0;
    for (const end of cuts) {
      if (end - start <= EPSILON) continue;
      const middle = (start + end) / 2;
      const stone = overlaps && inside(area, ax + dx * middle, ay + dy * middle);
      if (!run || run.stone !== stone) {
        run = { stone, pts: [x + dx * start, y + dy * start], z: [ah + dh * start], start: distance + length * start };
        runs.push(run);
      }
      run.pts.push(x + dx * end, y + dy * end);
      run.z.push(ah + dh * end);
      run.end = distance + length * end;
      paved ||= stone;
      start = end;
    }
    distance += length;
  }
  if (!paved) return;
  const historicSett = area.gutters?.get(road.id) ?? area.style;
  return runs.map(run => {
    const geometry = runs.length === 1 ? road :
      { ...road, pts: run.pts, z: run.z, historicRange: [run.start, run.end] };
    return run.stone ? { ...geometry, surface: SURF.SETT, historicSett, historicColour: area.colour } : geometry;
  });
}

// Keep the full way's bevels and mitres. Recomputing each fragment's
// offsets independently can narrow a sharp bend just before the cut.
export function offsetHistoricStreet(part, source, maxOffset, workspace) {
  const path = offsetPolyline(part.pts, part.z, maxOffset, workspace);
  if (!part.historicRange || !path.length) return path;
  const [start, end] = part.historicRange;
  const full = offsetPolyline(source.pts, source.z, maxOffset).sections;
  const sections = [];
  function append(section) {
    sections.push({ ...section, distance: section.distance - start });
  }
  function cut(a, b, distance) {
    const t = (distance - a.distance) / (b.distance - a.distance);
    return {
      x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), h: a.h + t * (b.h - a.h), distance,
      lx: a.lx + t * (b.lx - a.lx), ly: a.ly + t * (b.ly - a.ly),
      rx: a.rx + t * (b.rx - a.rx), ry: a.ry + t * (b.ry - a.ry),
    };
  }
  for (let i = 0; i < full.length; i++) {
    const b = full[i], a = full[i - 1];
    if (a && a.distance < start && b.distance > start) append(cut(a, b, start));
    if (a && a.distance < end && b.distance > end) append(cut(a, b, end));
    if (b.distance > end) break;
    if (b.distance >= start) append(b);
    if (b.distance === end) break;
  }
  if (sections.length >= 2) path.sections = sections;
  return path;
}
