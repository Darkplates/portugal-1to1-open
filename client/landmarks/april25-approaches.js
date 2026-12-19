// Concrete approach structures in bridge-local metres, relative to sea level.
const sides = [-1, 1];
const band = 'band', stain = 'stain';

function box(g, finish, ...dims) {
  if (finish === band || finish === stain)
    g.box('concrete', ...dims, 0, finish === band ? .49 : .63);
  else g.box(finish, ...dims);
}

// Keep the outside footing and the rail crosshead datum. The transverse
// setbacks are wide enough to retain a terrace from an oblique river view.
const anchorages = [
  [-1, [[40, 50.2, 35, 28.6], [50.2, 55.8, 32, 25.8], [55.8, 60.2, 30, 23.3],
    [60.2, 65.1, 27, 21.3], [65.1, 69.95, 25, 18.6]]],
  [1, [[38, 48.5, 39, 29], [48.5, 54.2, 36.8, 26.1], [54.2, 60, 34.6, 23.3],
    [60, 64.5, 31, 20.5], [64.5, 66.2, 26, 17.8], [66.2, 69.71, 19, 15.4]]],
];

function wallFace(g, x, z, width, depth, end, side) {
  const normal = (end ? width : depth) / 2;
  const span = (end ? depth : width) - (end ? 1.26 : 0);
  return {
    span,
    box(material, u, y, inset, w, h, d) {
      const v = side * (normal - inset - d / 2);
      if (end) box(g, material, x + v, y, z + u, d, h, w);
      else box(g, material, x + u, y, z + v, w, h, d);
    },
  };
}

function serviceFace(face, y, top, access) {
  const cut = access ? 2.45 : 1.2;
  const middle = y + (access ? 3.5 : 1.35);
  const openings = access ? [[-1.42, 1.9], [2.28, 1.1]] : [[0, 1.25]];
  const concrete = (u, level, w, h) => face.box('concrete', u, level, .21, w, h, .42);
  concrete(0, y, face.span, middle - y);
  concrete(0, middle + cut, face.span, top - middle - cut);
  let left = -face.span / 2;
  for (const [u, w] of openings) {
    const right = u - w / 2;
    concrete((left + right) / 2, middle, right - left, cut);
    left = u + w / 2;
    // Closed steel door and recessed ventilation grilles on a backing wall.
    if (w < 1.5) {
      const sill = access ? .85 : .12;
      concrete(u, middle, w, sill);
      concrete(u, middle + sill + .86, w, cut - sill - .86);
      face.box('iron', u, middle + sill, .52, w, .86, .13);
      face.box(band, u, middle + sill + .27, .29, w, .12, .26);
      face.box(band, u, middle + sill + .55, .29, w, .12, .26);
    } else {
      face.box('iron', u, middle, .52, w, cut, .13);
      face.box(band, u - .43, middle + .98, .44, .45, .11, .13);
      face.box(band, u + w / 2 - .09, middle, .41, .18, cut, .18);
    }
  }
  concrete((left + face.span / 2) / 2, middle, face.span / 2 - left, cut);
}

// Every band has a solid ledge. Just below it, varied streak lengths and widths
// suggest water tracks following the shutter joints and vertical ribs.
function wallWeathering(face, y, top, detail) {
  const height = top - y;
  if (height < 2) return;
  const bays = Math.max(2, Math.round(face.span / (detail === 0 ? 10 : 14)));
  const pitch = face.span / bays;
  for (let i = 1; i < bays; i++) {
    const u = -face.span / 2 + pitch * i;
    if (detail === 2) continue;
    const length = height * (.20 + ((bays + i * 7) % 5) * .087);
    const streak = u + pitch * .21;
    face.box(stain, streak, top - length - .41, -.008, .16 + .045 * (i % 3), length, .027);
  }
  if (detail < 2 && height > 4)
    face.box(band, 0, y + height * .48, -.009, face.span - .12, .072, .023);
}

function anchorBlock(g, x, tiers, detail) {
  for (const [index, [y, top, width, depth]] of tiers.entries()) {
    const cap = index === 0 ? .63 : .42;
    box(g, band, x, top - cap, 0, width, cap, depth);
    const wallTop = top - cap;
    // A solid core takes loads to the pier heads. Cut the service apertures
    // through the outer layer of the lower tier for actual inset reveals.
    const openings = index === 0 && detail < 2;
    const recess = openings ? .63 : .43;
    g.box('concrete', x, y, 0, width - recess * 2, wallTop - y + .02, depth - recess * 2);
    for (const end of [false, true]) for (const side of sides) {
      const face = wallFace(g, x, 0, width, depth, end, side);
      // The landward return is embedded in the hillside at Almada.
      const seaward = end && x * side < 0;
      const service = openings && (seaward || !end && (detail === 0 || side < 0));
      if (service) serviceFace(face, y, wallTop, seaward || side < 0);
      else if (openings) face.box('concrete', 0, y, .21, face.span, wallTop - y, .42);
      // Lower side shutters have a matching rhythm on both banks.
      if (index < (detail < 2 ? 3 : 1) && (!end || seaward && detail === 0)) {
        const bays = [4, 3, 2][detail];
        for (let i = 1; i < bays; i++) {
          // Ribs sit on the wall and below the ledge, beside the door bay.
          if (service && Math.abs(face.span * (i / bays - .5)) < 3.2) continue;
          face.box('concrete', face.span * (i / bays - .5), y,
            .012, .83, wallTop - y, recess + .05);
        }
      }
      if (detail < 2 && index < (detail === 0 ? 3 : 2) && (!end || seaward && detail === 0 && index === 0)) {
        const panelInset = openings ? .42 : recess * 2;
        const weatherWidth = width - panelInset;
        const weatherDepth = depth - panelInset;
        const weatherFace = wallFace(g, x, 0, weatherWidth, weatherDepth, end, side);
        if (!service) wallWeathering(weatherFace, y, wallTop, detail);
        else wallWeathering(weatherFace, wallTop - 2.45, wallTop, detail);
      }
    }
  }
}

function viaductPier(g, x, z, foot, head, width, depth, detail) {
  // Keep the continuous shaft, broad footing and crosshead bearing points.
  g.box('concrete', x, foot, z, width - 1.02, head - foot, depth - 1.02);
  g.box('concrete', x, foot, z, width + 2, 3.8, depth + (width === 9 ? 1.8 : 1.3));
  box(g, band, x, head - 3.75, z, width + .5, 1.31, depth + 1.13);
  const headDepth = depth + (width === 9 ? 2.8 : 1.7);
  g.box('concrete', x, head - 2.44, z, width + 2.6, 1.78, headDepth);
  box(g, band, x, head - .66, z, width + 2.6, .66, headDepth);
  pierFaces(g, x, z, width, depth, 1.02, foot + 3.8, head - 3.75, detail);
}

function pierFaces(g, x, z, width, depth, inset, y, top, detail) {
  for (const end of [false, true]) for (const side of sides) {
    if (end) continue;
    const face = wallFace(g, x, z, width, depth, end, side);
    for (const u of detail === 0 && width > 10 ? [-face.span * .28, face.span * .28] : [0])
      face.box('concrete', u, y, .01, .82, top - y, inset / 2 + .12);
    if (!end && detail < 2)
      wallWeathering(wallFace(g, x, z, width - inset, depth - inset, end, side), y, top, detail);
  }
}

export function april25Approaches(g, cableEnd, detail) {
  for (const [bank, tiers] of anchorages) {
    const x = bank * cableEnd;
    anchorBlock(g, x, tiers, detail);
    for (const side of sides)
      viaductPier(g, x, side * 9.2, 0, tiers[0][0], 18, 7.8, detail);
    if (bank < 0) for (const z of [-4.2, 4.2]) {
      g.box('concrete', x, 69.95, z, 6, 1.79, 1.82);
      box(g, band, x, 71.74, z, 6, .66, 1.82);
    }
  }
  for (const side of sides) viaductPier(g, -1090, side * 8.6, 3, 40, 9, 5.2, detail);
  for (const x of [-1090, 1090]) {
    g.box('concrete', x, 40, 0, 10.9, 21.3, 24.9);
    g.box('concrete', x, 40, 0, 12, 1.2, 26);
    box(g, band, x, 59.72, 0, 12, 1.58, 26);
    pierFaces(g, x, 0, 12, 26, 1.1, 41.2, 59.72, detail);
    // At Almada the body is mostly embedded in the hillside. Finish the
    // exposed bearings even in the distant bridge that has no decorator.
    for (const z of [-4.2, 4.2]) {
      g.box('concrete', x, 61.2, z, 5.34, 10.32, 1.53);
      if (detail < 2) box(g, band, x, 68.39, z, 5.75, .62, 1.82);
      box(g, band, x, 71.52, z, 6, .88, 1.82);
    }
  }
}
