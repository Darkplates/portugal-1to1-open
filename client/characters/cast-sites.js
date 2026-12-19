import { STYLE } from '../../shared/enums.js';
import { styleAt } from '../../shared/regions.js';

// Projected positions on or next to mapped public surfaces. The activity at a
// site is fictional. Strings identify the source feature for future surveys.
const locations = [
  ['rossio-shoeshine', 'shoeshine', 0, -87546.6, -105550.7, 0.9, 'node/4475929290'],
  ['rossio-chestnuts', 'chestnuts', 0, -87568.4, -105480.9, -0.5, 'way/1317749306'],
  ['camoes-chestnuts', 'chestnuts', 0, -87868.8, -105837.3, 0.3, 'way/97306179'],
  ['rossio-news', 'newspaper', 0, -87528.4, -105592.9, 0.45, 'node/2933960165'],
  ['ribeira-varina', 'varina', 0, -87990.0, -106270.6, -0.75, 'relation/9592062'],
  ['santa-luzia-guitar', 'guitar', 0, -86723.15, -105717.1, 0.9, 'node/5446794770'],
  ['santa-luzia-cafe', 'cafe', 0, -86714.25, -105708.8, 0.0, 'node/4712396344'],
  ['monsaraz-cards', 'cards', 0, 65634.6, -135820.4, 0.25, 'way/487830986'],
  ['coimbra-academic', 'academic', 0, -24937.0, 59931.0, 0.6, 'way/201710790'],
  ['porto-academic', 'academic', 0, -40515.8, 164314.0, -0.4, 'relation/3079407'],
  ['asprela-academic', 'academic', 0, -39069.8, 167835.4, 1.1, 'way/1316172705'],
  ['nazare-skirts', 'nazare', 0, -80760.1, -6965.3, 1.45, 'relation/6158049'],
  ['matosinhos-nets', 'nets', 0, -47248.0, 168522.4, 0.6, 'node/9832999111'],
  ['peniche-nets', 'nets', 0, -107329.0, -34143.0, 0.4, 'way/1236000514'],
  ['sesimbra-nets', 'nets', 0, -85579.0, -135974.7, -0.9, 'way/1056819887'],
  ['olhao-nets', 'nets', 0, 26029.2, -293532.0, 1.2, 'way/145758692'],
  ['lobos-nets', 'nets', 1, -16512.1, -22360.9, 1.15, 'way/87095513'],
];

export const CAST_SITES = Object.freeze(locations.map(([id, role, zone, e, n, yaw, feature]) =>
  Object.freeze({ id, role, zone, e, n, yaw, feature, priority: 0 })));

const interiorStyles = new Set([STYLE.TRAS_OS_MONTES, STYLE.BEIRA_SCHIST, STYLE.BEIRA_GRANITE, STYLE.ALENTEJO_WHITE]);
const contexts = CAST_SITES.filter(({ role }) => ['academic', 'nazare', 'nets'].includes(role));

export function placeContext(zone, e, n, places = []) {
  const style = styleAt(zone, e, n);
  const metro = (style >= STYLE.LISBOA_BAIXA_CHIADO && style <= STYLE.LISBOA_MODERN || style === STYLE.BELEM)
    ? 'lisbon' : style === STYLE.PORTO_HISTORIC || style === STYLE.PORTO_MODERN ? 'porto' : undefined;
  const near = (x, y, radius) => (e - x) ** 2 + (n - y) ** 2 <= radius ** 2;
  return {
    zone, metro,
    landmark: places.some(p => p.z === zone && isVisitorLandmark(p) && near(p.x, p.y, 160)),
    campus: contexts.some(p => p.zone === zone && p.role === 'academic' && near(p.e, p.n, 360)),
    beach: contexts.some(p => p.zone === zone && p.role === 'nazare' && near(p.e, p.n, 550)),
    harbour: contexts.some(p => p.zone === zone && p.role === 'nets' && near(p.e, p.n, 280)),
    interior: zone === 0 && interiorStyles.has(style) &&
      places.some(p => p.z === zone && (p.k === 'village' || p.k === 'hamlet') && near(p.x, p.y, 430)),
  };
}

export function isVisitorLandmark(place) {
  return place.k === 'landmark' && !/hotel|hostel|apart|pensão|alojamento/i.test(place.n);
}
