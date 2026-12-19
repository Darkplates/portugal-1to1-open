import { project } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS, bridgeDeckHeight, bridgeForLine, bridgeStation } from './bridge-decks.js';
import { SURVEYED_DECK_CONTACTS, SURVEYED_DECK_JOINS } from './bridge-contact-surveys.js';

const profiles = new Map();
const transit = new Map();

function modelAxis(id) {
  const [lat, lon, rotation] = BRIDGE_PLACEMENTS[id];
  const [e, n] = project(0, lon, lat);
  const angle = rotation * Math.PI / 180;
  return Object.freeze({ e, n, de: Math.cos(angle), dn: -Math.sin(angle) });
}

function register(id, ways, joins, range, blend, services = [], railhead = 0, lateralLimit = 12) {
  const axis = modelAxis(id);
  const { height, profile } = bridgeForLine(0, ways[0]);
  const grade = Object.freeze({ axis, range: Object.freeze(range), blend, height, profile });
  for (const way of ways) {
    profiles.set(way, Object.freeze({ ...grade, bridge: bridgeForLine(0, way).bridge }));
  }
  for (const way of joins) profiles.set(way, grade);
  for (const service of services) transit.set(service, { grade, railhead, lateralLimit });
}

// Connected ways from the v10 cut endpoints. A transition way receives a
// grade only, with no replacement mask. Do not select by proximity. Tram and
// lower quay roads cross some of these same stations at a different level.
register('ponte-25-de-abril', [10073105, 22286596],
  [438739985, 683823411, 438739976, 22635104, 438739979, 516115155, 394724380, 438739986],
  [-1138.5, 1138.5], 440);
register('ponte-25-de-abril', [22281159, 26739898],
  [22282352, 26739991, 1161702515, 1527302478], [-1138.5, 1138.5], 440, ['Alfa-Sul'], .16, 64);
register('ponte-da-arrabida', [12300807, 447313532, 460986073, 460986074, 460839288, 460839289],
  [483715765, 447313062, 460839284, 37406652, 35539786,
    460839287, 460839286, 221369281, 221369285], [-249.275, 249.275], 64);
register('ponte-dom-luis-i', [31572985, 165660757, 98835981, 238911291],
  [1281794565, 1281794566, 332760505, 332760570, 98836031, 165660758, 332760589, 98835929],
  [-203.9, 207.5], 44, ['Porto-D']);
register('ponte-dom-luis-i', [165660759, 692250278, 692250279],
  [31572903, 98835848, 692250283, 692250281, 692250280, 692250282], [-58.9, 119.9], 18);
register('ponte-vasco-da-gama', [405372510, 405372511],
  [1330620356, 344085224, 344085225, 29104538, 4247904, 405372515, 1330620357, 1330620361,
    344129179, 8136817, 405372512, 405372514],
  [-413, 413], 600);
register('ponte-do-infante', [49982592,173072164,460607444,460607445],
  [95119706,14327274,173072135,173072170,1012451008,783303764,1012451010], [-202.355,202.355], 64);
register('ponte-sao-joao', [14262188,142939380], [95120116,210073268,142939391,142939382],
  [-574.82,574.82], 75, ['Alfa-Norte','CP-Porto-Aveiro'], .175, 42);
register('ponte-maria-pia', [97721378], [], [-183.495,183.495], 45);
register('ponte-do-freixo', [365315017,365315019,365315020,390157770,390157776,526113266,
  526113274,915252792,140054045,31983039,365315018], [497153702,29036547,839842700,390157767],
  [-352.5,352.5], 150);
register('ponte-internacional-do-guadiana', [105656717,270614178,270614182,514922414],
  [514922413,29107401,15235584,296587318,514922416,514922417,296587317,105656690],
  [-333,333], 120);
register('ponte-edgar-cardoso', [278457026], [278457025,144100228], [-202.5,202.5], 45);
register('ponte-edgar-cardoso', [278456056], [144100151,1092931514], [-202.5,202.5], 45);
register('ponte-salgueiro-maia', [132475576], [], [-285,285], 50);
register('ponte-salgueiro-maia', [77344939], [], [-285,285], 50);
register('ponte-da-leziria', [346357916,346357917], [824385418,346357915,138358014,346357918],
  [-440,424], 80);
register('ponte-marechal-carmona', [29103113], [870944935,23686957], [-609.262,609.262], 45);

function surveyedGrade(axis, range, knots, lift) {
  // The mapped centimetre samples and surveyed endpoints can straddle the
  // same station. Extend the outermost knot by the precision of the survey.
  const [first, last] = [knots[0][0], knots.at(-1)[0]];
  const extent = Object.freeze([first - .015, last + .015]);
  const blend = Math.max(range[0] - extent[0], extent[1] - range[1]);
  const profile = Object.freeze(knots.map(([station, height]) => Object.freeze([station, height - lift])));
  return Object.freeze({ axis, range: Object.freeze(range), blend, profile, extent });
}

function registerSurveyed({ id, ways, joins = [], span, knots, lift = .05 }) {
  const grade = surveyedGrade(modelAxis(id), span, knots, lift);
  for (const way of ways) {
    profiles.set(way, Object.freeze({ ...grade, bridge: bridgeForLine(0, way).bridge }));
  }
  for (const way of joins) profiles.set(way, grade);
}

for (const deck of SURVEYED_DECK_CONTACTS) registerSurveyed(deck);

const tavira = bridgeForLine(0, 171894084).profile;
registerSurveyed({
  id: 'ponte-antiga-de-tavira', ways: [171894073, 171894084], joins: [171894077],
  span: [-50.23, 42.71],
  knots: [[-57.768, 4.03], ...tavira, [51.408, 4.05]],
});

for (const [id, way, [x, z, h], [endX, endZ, endH]] of SURVEYED_DECK_JOINS) {
  const { e, n, de, dn } = modelAxis(id);
  const dx = endX - x, dz = endZ - z, length = Math.hypot(dx, dz);
  const axis = Object.freeze({ e: e + de * x + dn * z, n: n + dn * x - de * z,
    de: (de * dx + dn * dz) / length, dn: (dn * dx - de * dz) / length });
  profiles.set(way, surveyedGrade(axis, [0, length], [[0, h], [length, endH]], .05));
}

/** Grade data for national bridge integration. An absent profile leaves the way alone. */
export function bridgeTrafficProfile(zone, wayId) {
  return zone === 0 ? profiles.get(wayId) : undefined;
}

function heightAtStation(profile, station, baked) {
  if (profile.extent) return station >= profile.extent[0] && station <= profile.extent[1]
    ? bridgeDeckHeight(profile.profile, station) : baked;
  const [lo, hi] = profile.range;
  const distance = Math.max(lo - station, station - hi, 0);
  const height = profile.height ?? bridgeDeckHeight(profile.profile, station);
  if (distance === 0) return height;
  return baked + (height - baked) * Math.max(0, 1 - distance / profile.blend);
}

/** Model datum for one point of an identified scheduled rail service. */
export function bridgeTransitDatum(zone, routeId, e, n, baked, railhead = false) {
  const service = zone === 0 && transit.get(routeId);
  if (!service || ![e, n, baked].every(Number.isFinite)) return baked;
  const { grade, railhead: contact, lateralLimit } = service;
  const { axis, range, blend } = grade;
  const station = bridgeStation(axis, e, n);
  const across = (e - axis.e) * axis.dn - (n - axis.n) * axis.de;
  if (Math.abs(across) > lateralLimit || station <= range[0] - blend || station >= range[1] + blend) return baked;
  const distance = Math.max(range[0] - station, station - range[1], 0);
  const lift = railhead ? contact * (1 - distance / blend) : 0;
  return heightAtStation(grade, station, baked) + lift;
}

/**
 * Grade a projected tile way and cut it where the grade or ownership changes.
 * The section table supplies the same datum to pavement and traffic consumers.
 */
export function bridgeLineParts(tile, road, profile = bridgeTrafficProfile(tile.zone, road.id)) {
  if (!profile || !road.z?.length || road.pts?.length !== road.z.length * 2) return [{ road }];
  const { axis, range, height, blend, bridge } = profile;
  if (!range) {
    const z = height === undefined ? road.z : new Float32Array(road.z.length).fill(height);
    return [{ road: z === road.z ? road : { ...road, z }, owner: bridge }];
  }
  const originX = tile.originX ?? tile.x * tile.size;
  const originY = tile.originY ?? tile.y * tile.size;
  if (![originX, originY].every(Number.isFinite)) return [{ road }];
  const [lo, hi] = range;
  const knots = height === undefined ? profile.profile.map(([station]) => station)
    .filter(x => profile.extent || x > lo && x < hi) : [];
  const boundaries = [...new Set([...(profile.extent ?? [lo - blend, hi + blend]), lo, hi, ...knots])];
  const stationAt = (x, y) => bridgeStation(axis, originX + x, originY + y);
  const parts = [];
  let a = [road.pts[0], road.pts[1], road.z[0]], sa = stationAt(...a);
  for (let i = 1; i < road.z.length; i++) {
    const b = [road.pts[2 * i], road.pts[2 * i + 1], road.z[i]], sb = stationAt(...b);
    if (![sa, sb, a[2], b[2]].every(Number.isFinite)) return [{ road }];
    const at = t => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      heightAtStation(profile, sa + (sb - sa) * t, a[2] + (b[2] - a[2]) * t),
    ];
    const cuts = boundaries.map(s => (s - sa) / (sb - sa))
      .filter(t => t > 0 && t < 1).sort((x, y) => x - y);
    let start = 0;
    for (const end of [...cuts, 1]) {
      const midpoint = sa + (sb - sa) * ((end + start) * .5);
      const owner = midpoint >= lo && midpoint <= hi ? bridge : undefined;
      const previous = parts.at(-1), [x, y, z] = at(end);
      if (previous && previous.owner === owner) {
        previous.pts.push(x, y);
        previous.z.push(z);
      } else {
        const [u, v, h] = at(start);
        parts.push({ owner, pts: [u, v, x, y], z: [h, z] });
      }
      start = end;
    }
    a = b;
    sa = sb;
  }
  return parts.length ? parts.map(({ owner, pts, z }) => ({ owner, road: { ...road, pts, z } })) : [{ road }];
}
