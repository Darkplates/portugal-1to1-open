import { wall } from './fortifications.js';

export const PENELA_CASTELEJO_WAY = 1282056201;

// Absolute v10 elevations at the four bottom corners of each consecutive
// 4.2 m wide bastion section, in the order used by quadrilateralWall.
// The seaward face follows the drop below the centreline without moving
// the crest or changing the wall footprint.
const penicheBastionFeet = [
  [14.91,14.88,13.79,14.61],[14.24,15.21,13.88,14.16],[13.77,13.77,13.92,14.75],[13.77,7.86,13.63,13.77],
  [13.67,13.34,13.59,13.8],[13.61,12.47,12.47,13.34],[11.65,11.45,12.82,12.47],[13.57,13.56,12.84,12.75],
  [12.6,10.44,12.75,12.73],[7.04,6.1,12.74,12.77],[7.02,7.83,12.77,12.87],[9.49,10.6,12.84,12.95],
  [12.68,12.65,12.96,13.09],[12.67,12.71,13.32,13.44],[12.59,12.47,13.33,13.44],[12.26,12.18,13.46,13.51],
  [12.19,12.33,13.51,13.49],[12.49,12.62,13.5,13.49],[12.29,12.39,13.41,13.41],[12.39,14.41,14.83,13.41],
  [14.51,14.82,14.42,14.72],[14.87,13.27,13.66,14.3],[13.52,13.9,14.07,13.43],[13.93,13.91,14.03,14.05],
  [13.9,13.89,14.04,14.05],[13.88,13.87,14.05,14.05],[13.88,13.88,14.05,14.05],[13.89,13.9,14.05,14.04],
  [13.92,13.93,14.04,14.03],[13.98,14,14.01,13.98],[14.05,14.06,13.98,13.96],[14.08,14.09,13.97,13.96],
  [14.11,14.12,13.96,13.95],[14.12,14.11,13.95,13.95],[14.07,13.92,13.76,14],[14.09,14.11,13.64,13.63],
  [14.12,14.1,13.63,13.63],[14.03,13.99,13.64,13.67],[13.88,13.83,13.68,13.73],[13.71,13.65,13.73,13.79],
  [13.58,13.52,13.75,13.81],[13.42,13.41,13.85,13.88],[13.39,13.39,13.87,13.88],[13.4,13.42,13.88,13.86],
  [13.43,13.45,13.89,13.85],[13.49,12.78,12.86,13.82],[12.81,12.74,12.8,12.83],[12.74,12.77,12.82,12.79],
];

const penicheLowerCorners = {
  411115826: { 0:[null,null,null,10.87],1:[null,null,null,9],8:[null,null,1.21,null],
    9:[null,null,2.06,2.28],10:[null,null,1.51,.21],11:[null,null,-2,null],
    12:[null,null,1.55,null],13:[null,null,null,.68] },
  411115811: { 4:[null,null,null,7.98],5:[null,null,11.17,null] },
};

export function penicheSideFeet(ref, path, datum) {
  if (ref === 411115852) return penicheBastionFeet.map(row => row.map(height => height - datum));
  const corners = penicheLowerCorners[ref];
  if (!corners) return undefined;
  return path.slice(1).map(([, end], i) => {
    const [, start] = path[i];
    return [start, end, end, start].map((height, j) => {
      const sample = corners[i]?.[j];
      return sample == null ? height : sample - datum;
    });
  });
}

// Keep the entrance level and roof datum. Only extend the foundations
// at the exposed downhill vertices of these original OSM footprints.
const downhillCorners = {
  321565901: { floor: 26.76, corners: [6, [26.67,26.12,24.77,25.38,23.95,24.85,23.84,23.68,23.04,23.88]] },
  1368344373: { floor: 1231.17, corners: [42, [1231.1,1229.41,1229.92,1227.12,1229.35,1230.16,1229.68,1230.9]] },
};

export function downhillFoundation(part) {
  const control = downhillCorners[part.id];
  if (!control) return undefined;
  const [start, heights] = control.corners;
  return part.rings.map(ring => Array.from({ length: ring.length + 1 }, (_, i) =>
    [i, heights[i % ring.length - start] ?? control.floor]));
}

// The surviving castelejo is the return against the eastern curtain. Its
// surveyed foundation and wall top stay at their previous heights.
export function penelaCastelejo(g, part) {
  const { path, h } = part;
  const width = 2.2;
  wall(g, path, h, { width, crenellated: false });

  const edges = path.slice(1).map(([x, , z], i) => {
    const dx = x - path[i][0], dz = z - path[i][2];
    const length = Math.hypot(dx, dz);
    return { length, normal: [dz / length, -dx / length] };
  });
  const joints = path.map((point, i) => {
    const a = edges[Math.max(0, i - 1)].normal;
    const b = edges[Math.min(i, edges.length - 1)].normal;
    const span = Math.hypot(a[0] + b[0], a[1] + b[1]);
    const [u, v] = span > 1e-6 ? [(a[0] + b[0]) / span, (a[1] + b[1]) / span] : b;
    return (depth, rise) => [point[0] + u * depth, point[1] + h + rise, point[2] + v * depth];
  });

  for (const [i, { length }] of edges.entries()) {
    const section = (t, depth, rise) => {
      const a = joints[i](depth, rise), b = joints[i + 1](depth, rise);
      return a.map((value, j) => value + (b[j] - value) * t);
    };
    const low = .12, high = .69, base = .25, crest = .75;
    function course(from, to, bottom, top, caps) {
      const points = [section(from, low, bottom), section(from, high, bottom),
        section(to, high, bottom), section(to, low, bottom),
        section(from, low, top), section(from, high, top),
        section(to, high, top), section(to, low, top)];
      const faces = [['stone', 0, 3, 7, 4], ['stone', 1, 2, 6, 5], ['stone', 4, 5, 6, 7]];
      if (caps || i === 0) faces.push(['stone', 0, 4, 5, 1]);
      if (caps || i === edges.length - 1) faces.push(['stone', 2, 6, 7, 3]);
      g.facets(points, faces);
    }

    // Sink the lowest course slightly into the existing walk.
    course(0, 1, -.02, base, false);
    if (length < 1.06) continue;
    const count = Math.max(1, Math.floor(length / 2.35));
    const root = Math.min(.49, length / count * .31) / length;
    for (let j = 0; j < count; j++) {
      const station = (j + .5) / count;
      course(station - root, station + root, base, crest, true);
    }
  }
}
