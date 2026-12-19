// Pure view maths for the fast-travel map: zoom limits and anchoring, region framing, the eased view transition,
// the scale bar, distances and labels. A view is { zone, e, n, scale } with scale in metres per CSS pixel.
import { project } from '../../shared/geo.js';

export const MIN_SCALE = 3;
// Far enough out to show the whole mainland (about 580 km north to south) in a short window, such as the map
// above its bottom sheet on a small screen. map-data.js keeps the tile requests bounded at this zoom.
export const MAX_SCALE = 2400;
/** Scale factor of one zoom-in step (buttons, keys, double click); zooming out divides by it. */
export const ZOOM_STEP = 0.5;
/** Scale factor of one wheel notch towards the screen. */
export const WHEEL_STEP = 0.8;
/** Mini-map zoom levels, metres per pixel; the second one is the default. */
export const MINI_SCALES = Object.freeze([4, 12, 40, 140]);
export const MINI_DEFAULT = 1;

// Geographic frames of the five map zones (degrees). Used to fit a whole island group or the mainland in the window.
export const REGIONS = Object.freeze([
  { id: 'mainland', zone: 0, label: 'Mainland', south: 36.95, north: 42.16, west: -9.53, east: -6.18 },
  { id: 'madeira', zone: 1, label: 'Madeira', south: 32.38, north: 33.13, west: -17.28, east: -16.27 },
  { id: 'azores-w', zone: 2, label: 'Western Azores', south: 39.35, north: 39.74, west: -31.29, east: -31.07 },
  { id: 'azores-c', zone: 3, label: 'Central Azores', south: 38.35, north: 39.11, west: -28.86, east: -26.97 },
  { id: 'azores-e', zone: 4, label: 'Eastern Azores', south: 36.92, north: 37.92, west: -25.88, east: -25.0 },
].map(Object.freeze));

export const clampScale = scale => Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number.isFinite(scale) ? scale : MIN_SCALE));

/** The region whose zone is `zone`. */
export const regionForZone = zone => REGIONS.find(region => region.zone === zone);

/** A region's frame in its zone's projected metres. */
export function regionBounds(region) {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const lat of [region.south, (region.south + region.north) / 2, region.north]) {
    for (const lon of [region.west, (region.west + region.east) / 2, region.east]) {
      const [e, n] = project(region.zone, lon, lat);
      west = Math.min(west, e); east = Math.max(east, e);
      south = Math.min(south, n); north = Math.max(north, n);
    }
  }
  return { west, east, south, north };
}

/** The view that shows `bounds` (projected metres) in a width × height window with a margin on every side. */
export function fitView(zone, bounds, width, height, margin = 0.06) {
  const usableW = Math.max(1, width * (1 - 2 * margin)), usableH = Math.max(1, height * (1 - 2 * margin));
  const scale = clampScale(Math.max((bounds.east - bounds.west) / usableW, (bounds.north - bounds.south) / usableH));
  return { zone, e: (bounds.west + bounds.east) / 2, n: (bounds.south + bounds.north) / 2, scale };
}

/** Zoom by `factor` (new scale = scale × factor) keeping the map point under (x, y) fixed on screen. */
export function zoomAbout(view, factor, x, y, width, height) {
  const scale = clampScale(view.scale * factor);
  const dx = x - width / 2, dy = y - height / 2;
  return { ...view, e: view.e + dx * (view.scale - scale), n: view.n - dy * (view.scale - scale), scale };
}

export const easeInOutCubic = t => t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

// Smooth pan-and-zoom path (van Wijk and Nuij, "Smooth and efficient zooming and panning", 2003): a long move zooms
// out on the way and back in at the end, so the destination never slides past at full magnification.
function zoomPath([ux0, uy0, w0], [ux1, uy1, w1]) {
  const rho = Math.SQRT2, dx = ux1 - ux0, dy = uy1 - uy0, d2 = dx * dx + dy * dy;
  if (d2 < 1e-6) {
    const S = Math.log(w1 / w0) / rho;
    return { length: Math.abs(S), at: t => [ux0 + t * dx, uy0 + t * dy, w0 * Math.exp(rho * t * S)] };
  }
  const d1 = Math.sqrt(d2);
  const b0 = (w1 * w1 - w0 * w0 + 4 * d2) / (2 * w0 * 2 * d1);
  const b1 = (w1 * w1 - w0 * w0 - 4 * d2) / (2 * w1 * 2 * d1);
  const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
  const S = (r1 - r0) / rho, cosh0 = Math.cosh(r0), sinh0 = Math.sinh(r0);
  return {
    length: Math.abs(S),
    at(t) {
      if (t >= 1) return [ux1, uy1, w1];
      const s = t * S, u = w0 / (2 * d1) * (cosh0 * Math.tanh(rho * s + r0) - sinh0);
      return [ux0 + u * dx, uy0 + u * dy, w0 * cosh0 / Math.cosh(rho * s + r0)];
    },
  };
}

/**
 * An eased transition between two views of the same zone for a window `width` pixels wide.
 * Returns { duration (ms), at(t) } where t runs from 0 to 1 over the duration; reduced motion makes it instant.
 */
export function viewTransition(from, to, width, { reduced = false, minMs = 320, maxMs = 1600 } = {}) {
  const target = { ...to, scale: clampScale(to.scale) };
  if (reduced || from.zone !== to.zone) return { duration: 0, at: () => target };
  const path = zoomPath([from.e, from.n, from.scale * width], [target.e, target.n, target.scale * width]);
  const duration = path.length < 1e-3 ? 0 : Math.min(maxMs, Math.max(minMs, path.length * 520));
  return {
    duration,
    at(t) {
      if (!(t < 1)) return target;
      const [e, n, w] = path.at(easeInOutCubic(Math.max(0, t)));
      return { zone: to.zone, e, n, scale: w / width };
    },
  };
}

/** The longest round scale bar (1, 2 or 5 × 10^k metres) that fits in `maxPx` pixels. */
export function scaleBar(scale, maxPx = 110) {
  const limit = scale * maxPx;
  let meters = 1;
  for (let power = 10 ** Math.floor(Math.log10(limit)); ; power /= 10) {
    const step = [5, 2, 1].map(m => m * power).find(m => m <= limit);
    if (step) { meters = step; break; }
  }
  return { meters, px: meters / scale, label: meters >= 1000 ? `${meters / 1000} km` : `${meters} m` };
}

/** Great-circle distance in metres. */
export function haversine(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180, dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return '';
  if (meters < 1000) return `${Math.max(0, Math.round(meters / 10) * 10)} m`;
  if (meters < 10_000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters / 1000).toLocaleString('en-GB')} km`;
}

export function formatCoordinates(lat, lon) {
  const part = (value, positive, negative) => `${Math.abs(value).toFixed(5)}° ${value < 0 ? negative : positive}`;
  return `${part(lat, 'N', 'S')} · ${part(lon, 'E', 'W')}`;
}

/** The closest label of `zone` within `radius` metres of (e, n), as { name, distance }, or null. */
export function nearestLabel(labels, { zone, e, n }, radius) {
  let best = null;
  for (const label of labels) {
    if (label?.zone !== zone || typeof label.name !== 'string' || !label.name) continue;
    const distance = Math.hypot(label.e - e, label.n - n);
    if (distance <= radius && (!best || distance < best.distance)) best = { name: label.name, distance };
  }
  return best;
}

/** The card title for a chosen spot: the nearest name when it is close, 'Near …' a little farther, else unnamed. */
export function spotTitle(near, close = 750) {
  if (!near) return 'Unnamed spot';
  return near.distance <= close ? near.name : `Near ${near.name}`;
}
