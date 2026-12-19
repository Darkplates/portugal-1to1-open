// Map alignments from v10 / OSM contributors (ODbL). These elevations
// are pavement bases, 5 cm below the rendered running surface.
export const SAO_GONCALO_DECK = 72.22;
const deck = SAO_GONCALO_DECK - 0.05;
const eastJunction = 72.62;

const alameda = [
  [4587.62, 177755.21], [4587.33, 177755.46], [4587.08, 177755.75], [4586.87, 177756.11],
  [4586.76, 177756.52], [4586.75, 177756.96], [4586.80, 177757.46], [4586.90, 177758.01],
  [4588.11, 177764.22], [4589.33, 177770.43], [4590.54, 177776.65], [4591.75, 177782.86],
  [4595.81, 177787.63], [4599.88, 177792.41], [4603.94, 177797.18], [4608.00, 177801.95],
  [4612.12, 177806.80], [4616.25, 177811.64],
];

function linear(points, first, last) {
  const stations = [0];
  for (let i = 1; i < points.length; i++) {
    stations.push(stations[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  return points.map(([e, n], i) => [e, n, first + (last - first) * stations[i] / stations.at(-1)]);
}

const west = linear(alameda, deck, 76.79);
export const saoGoncaloApproaches = [
  [1241658640, west.slice(0, 12)],
  [169615335, west.slice(11)],
  [1276613691, linear([
    [4587.62, 177755.21], [4587.10, 177755.37], [4586.59, 177755.40], [4586.06, 177755.35],
    [4585.51, 177755.27], [4584.99, 177755.17], [4584.37, 177755.03], [4583.75, 177754.84],
    [4582.41, 177754.39], [4581.30, 177753.99], [4580.13, 177753.52], [4578.87, 177752.93],
    [4577.76, 177752.35], [4576.74, 177751.76], [4570.50, 177748.06], [4564.25, 177744.35],
    [4558.01, 177740.65], [4551.76, 177736.95], [4545.52, 177733.25], [4539.27, 177729.54],
    [4533.03, 177725.84],
  ], deck, 78.67)],
  [150016239, linear([[4643.26, 177714.76], [4644.85, 177713.64], [4646.53, 177712.49]], deck, eastJunction)],
  [119037765, linear([
    [4646.53, 177712.49], [4648.35, 177711.51], [4650.01, 177710.79], [4651.92, 177710.21],
    [4654.04, 177709.85], [4656.52, 177709.61], [4659.16, 177709.52], [4661.38, 177709.50],
    [4663.52, 177709.64],
  ], eastJunction, 75.13)],
  [150015947, linear([
    [4646.53, 177712.49], [4642.91, 177706.85], [4639.30, 177701.20], [4635.68, 177695.56],
    [4631.07, 177690.53], [4626.45, 177685.50], [4621.84, 177680.48], [4617.23, 177675.45],
    [4612.61, 177670.42], [4608.00, 177665.39], [4606.72, 177664.00],
  ], eastJunction, 80.16)],
  [252720462, linear([[4646.53, 177712.49], [4648.14, 177710.05], [4649.00, 177708.27], [4649.61, 177706.49]],
    eastJunction, 72.57)],
];

export const saoGoncaloWays = new Set(saoGoncaloApproaches.map(([id]) => id));

// The two mapped west exits share a stone landing. Its outline follows
// the deck end and the outsides of the first metres of both exits.
const westApron = [
  [4589.05, 177757.20, 72.34], [4588.86, 177758.76, 72.41], [4585.20, 177759.05, 72.46],
  [4584.01, 177756.42, 72.52], [4583.68, 177753.24, 72.53],
  [4586.0, 177752.94, SAO_GONCALO_DECK], [4588.75, 177754.43, SAO_GONCALO_DECK],
];

export function saoGoncaloLanding(tile, batch, sample) {
  const { originX: ox, originY: oy, size } = tile;
  if (tile.zone !== 0 || ox > 4583.68 || ox + size < 4589.05 ||
      oy > 177752.94 || oy + size < 177759.05) return;
  const surface = batch.get('gnd.sett'), wall = batch.get('gnd.kerb');
  const centre = surface.vertex(4587.42 - ox, 177756.05 - oy, 72.28);
  const rim = westApron.map(([e, n, h]) => [e - ox, n - oy, h]);
  const top = rim.map(([x, y, h]) => surface.vertex(x, y, h));
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length, a = rim[i], b = rim[j];
    surface.triangle(centre, top[i], top[j]);
    wall.styledQuad(a, [a[0], a[1], Math.min(a[2], sample(a[0], a[1]))],
      [b[0], b[1], Math.min(b[2], sample(b[0], b[1]))], b, 7, true);
  }
}
