import { SURF } from '../../shared/enums.js';

export const SAO_PEDRO_ACCESS = 667227505;
export const SAO_PEDRO_RESERVOIR = -9279401;
export const SAO_PEDRO_CREST = 144.5;

// OSM contributors, ODbL. Crest datum, width and intake access from the
// São Pedro dam environmental study and EDIA's completed dam inventory.
const crestRoad = [
  [33730.78, -175178.39, 144.26], [33728.16, -175176.06, SAO_PEDRO_CREST],
  [33490.80, -174967.42, SAO_PEDRO_CREST], [33466.89, -174946.65, SAO_PEDRO_CREST],
  [33394.12, -174883.47, SAO_PEDRO_CREST], [33373.52, -174868.89, SAO_PEDRO_CREST],
  [33359.93, -174862.07, SAO_PEDRO_CREST],
];
const spillway = [[33359.93, -174862.07, SAO_PEDRO_CREST], [33343.87, -174857.59, SAO_PEDRO_CREST]];
const westRoad = [spillway[1], [33331.03, -174855.60, SAO_PEDRO_CREST], [33312.38, -174856.36, SAO_PEDRO_CREST],
  [33126.58, -174867.01, 144.34]];
const access = [crestRoad[3], [33434.11, -175005.88, SAO_PEDRO_CREST]];

function grade(id, points, extra = {}) {
  return { id, zone: 0, points, approaches: [], ...extra,
    bounds: [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])),
      Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))] };
}

export const saoPedroRepairs = [
  grade(503888906, crestRoad, { crest: true }),
  grade(503890078, westRoad, { crest: true }),
  grade(503890084, spillway),
  grade(SAO_PEDRO_ACCESS, access, { width: 2.4, surface: SURF.CONCRETE }),
];

// Closed mapped footprint of embankment way 503888905.
const toe = [
  [33095.40, -174863.70], [33187.70, -174846.26], [33269.85, -174839.79], [33358.14, -174844.59],
  [33413.66, -174864.42], [33478.80, -174889.36], [33551.64, -174955.89], [33592.25, -174998.11],
  [33691.40, -175091.71], [33700.20, -175101.68], [33708.60, -175113.48], [33720, -175140.26],
  [33728.89, -175162.90], [33735.54, -175181], [33745.68, -175189.85], [33738.08, -175198.94],
  [33721.97, -175185.35], [33726.97, -175180.87], [33717.53, -175173.03], [33689.99, -175168.59],
  [33638.73, -175158.35], [33573.41, -175099.63], [33427.83, -174979.59], [33390.05, -174947.04],
  [33372.78, -174913.69], [33358.31, -174886.16], [33339.14, -174880.10], [33317.94, -174885.99],
  [33314.45, -174872.37], [33280.28, -174883.42], [33228.92, -174879.52], [33167.97, -174877.04],
  [33146.27, -174876.84], [33119.40, -174876.59], [33094.77, -174880.38],
];

function toeDistance(e, n, de, dn) {
  let best = Infinity;
  for (let i = 0, j = toe.length - 1; i < toe.length; j = i++) {
    const [x, y] = toe[j], px = toe[i][0] - x, py = toe[i][1] - y;
    const det = de * py - dn * px;
    if (Math.abs(det) < 1e-8) continue;
    const rx = x - e, ry = y - n;
    const distance = (rx * py - ry * px) / det, t = (rx * dn - ry * de) / det;
    if (distance > 3.5 && distance < best && t >= 0 && t <= 1) best = distance;
  }
  return Math.min(42, best);
}

export function saoPedroEmbankment(tile, batch, entry, sample) {
  const fill = batch.get('gnd.kerb');
  const width = Math.max(3.5, entry.half);
  for (const side of [-1, 1]) {
    let before;
    for (const row of entry.path.sections) {
      const normalX = side < 0 ? row.rx : row.lx, normalY = side < 0 ? row.ry : row.ly;
      const dx = side * normalX, dy = side * normalY;
      const distance = toeDistance(tile.originX + row.x, tile.originY + row.y, dx, dy);
      const outer = Math.max(width + 0.25, Math.min(distance, width + Math.max(0, row.h - sample(row.x, row.y)) * 2.4));
      const x = row.x + dx * outer, y = row.y + dy * outer;
      const top = [row.x + dx * width, row.y + dy * width, row.h + 0.035];
      const base = [x, y, Math.min(row.h, sample(x, y)) - 0.08];
      const edge = [row.x + dx * entry.half, row.y + dy * entry.half, row.h + 0.048];
      if (before) {
        const [left, shoulder, far] = before;
        if (side > 0) {
          fill.styledQuad(left, edge, top, shoulder, 13, true);
          fill.styledQuad(shoulder, top, base, far, 15, true);
        } else {
          fill.styledQuad(left, shoulder, top, edge, 13, true);
          fill.styledQuad(shoulder, far, base, top, 15, true);
        }
      }
      before = [edge, top, base];
    }
  }
}
