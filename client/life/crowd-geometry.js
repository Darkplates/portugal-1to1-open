import { ANKLE, HIP } from './crowd-gait.js';

// Geometry uses metres, with Y up and faces looking towards -Z.
export const KNEE = (HIP + ANKLE) / 2;
export const SHOE_SIDE = .092;
export const SOLE_OFFSET = -.046;
// The instance origin remains 22 mm above the floor for existing callers.
export const SOLE_HEIGHT = -.022;

const BODY = 0, LEG = 1, SHOE = 2, ARM = 3;
const SKIN = -1, HAND = -2, TOP = 1, TROUSERS = 2, HAIR = 3, SLEEVE = 4, SKIRT = 5, CROWN = 7;
const BOOT = 14, TRIM = 15, COAT = 16, CUFF = 17, BROW = 18;
const CANOPY = 11, HOOD = 12, SHAFT = 13;
export const UMBRELLA_GRIP = [.25, 1.255, -.46];
export const UMBRELLA_TOP = [.065, 2.135, -.19];

function writer(THREE) {
  const positions = [], colors = [], parts = [], indices = [];
  const palette = new Map(), zero = [0, 0];
  const rgbFor = color => {
    if (!palette.has(color)) palette.set(color, new THREE.Color(color).toArray());
    return palette.get(color);
  };

  function surface(rows, sides, tint, { color = 0xffffff, joint = BODY, pivot = zero,
    heightByAngle, radiusByAngle, bottom = true, top = true, opening = 0, sidePhase = 0 } = {}) {
    const rgb = rgbFor(color);
    const vertex = (x, y, z, zone) => {
      positions.push(x, y, z);
      colors.push(...rgb);
      parts.push(zone, joint, ...pivot);
    };
    const base = positions.length / 3;
    for (const [y, x, z, width, depth, zone = tint] of rows) {
      for (let side = 0; side < sides; side++) {
        const angle = opening ? opening + side / (sides - 1) * (2 * Math.PI - 2 * opening) :
          (side + (sides === 4 ? .5 : 0) + sidePhase) / sides * 2 * Math.PI;
        const scale = (sides === 4 ? 1.20 : 1) * (radiusByAngle?.(y, angle) ?? 1);
        const sin = Math.sin(angle) * scale, cos = Math.cos(angle) * scale;
        vertex(x + width * sin, y + (heightByAngle?.(y, cos, angle) ?? 0), z - depth * cos, zone);
      }
    }
    for (let row = 1; row < rows.length; row++) {
      for (let side = 0; side < sides - Number(opening > 0); side++) {
        const a = base + (row - 1) * sides + side;
        const b = base + (row - 1) * sides + (side + 1) % sides;
        indices.push(a, b + sides, b, a, a + sides, b + sides);
      }
    }
    // The top and bottom polygons are convex. Reuse their rim vertices.
    const end = base + (rows.length - 1) * sides;
    for (let side = 2; side < sides; side++) {
      if (bottom) indices.push(base, base + side - 1, base + side);
      if (top) indices.push(end, end + side, end + side - 1);
    }
  }

  function oval(x, y, z, width, height, depth, sides, tint, options) {
    surface([
      [y - height, x, z, width * .36, depth * .36],
      [y, x, z, width, depth],
      [y + height, x, z, width * .36, depth * .36],
    ], sides, tint, options);
  }

  function glint(x, y, z) {
    const base = positions.length / 3;
    for (const [dx, dy] of [[-.0014, 0], [0, .0014], [.0014, 0], [0, -.0014]]) {
      positions.push(x + dx, y + dy, z);
      colors.push(...rgbFor(0xf7f0e2));
      parts.push(BODY, BODY, 0, 0);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  function rainGear(near, far) {
    const sides = near ? 8 : far ? 5 : 6;
    const [x, y, z] = UMBRELLA_TOP;
    const [gx, gy, gz] = UMBRELLA_GRIP;
    const rim = (angle, radius, drop) => [x + Math.sin(angle) * radius, y - drop, z - Math.cos(angle) * radius];
    for (let panel = 0; panel < sides; panel++) {
      const a = panel / sides * 2 * Math.PI, b = (panel + 1) / sides * 2 * Math.PI;
      const outerA = rim(a, .56, .19), outerB = rim(b, .56, .19);
      const middleA = rim(a, .33, .057), middleB = rim(b, .33, .057);
      const vertices = far ? [UMBRELLA_TOP, outerA, outerB] : [UMBRELLA_TOP, middleA, middleB, outerA, outerB];
      // Separate top and underside so the thin fabric lights correctly from either side.
      for (const underside of [false, true]) {
        const base = positions.length / 3;
        const stripe = panel % 2 === 0 ? 1 : .53;
        for (const vertex of vertices) {
          positions.push(...vertex);
          colors.push(stripe, stripe, stripe);
          parts.push(CANOPY, BODY, 0, 0);
        }
        const triangle = (a, b, c) => indices.push(base + a, base + (underside ? c : b), base + (underside ? b : c));
        triangle(0, 2, 1);
        if (!far) { triangle(1, 2, 3); triangle(2, 4, 3); }
      }
    }
    if (!far) {
      surface([[gy - .035, gx, gz, .011, .011], [y, x, z, .008, .008]], 4, SHAFT,
        { color: 0x51555d, bottom: false, top: false });
    }
    surface([[1.50, 0, .016, .088, .081], [1.65, 0, .004, .119, .116],
      [1.766, 0, .001, .109, .112], [1.826, 0, 0, .041, .052]], sides, HOOD,
    { opening: .69, heightByAngle: (y, front) => y < 1.6 ? .055 * front : 0, bottom: false, top: false });
  }

  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(indices);
    for (const [name, values, stride] of [
      ['position', positions, 3], ['color', colors, 3], ['lifePartData', parts, 4],
    ]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, stride));
    geometry.computeVertexNormals();
    return geometry;
  }

  return { surface, oval, glint, finish, rainGear, indexCount: () => indices.length };
}

const row = (y, width, depth, z = 0, tint) => [y, 0, z, width, depth, tint];

function looseHair(w, near, style) {
  const bob = style === 4;
  const hem = bob ? 1.52 : 1.462;
  const nape = bob ? 1.582 : 1.542;
  w.surface([
    row(hem, bob ? .077 : .079, bob ? .072 : .071, bob ? .032 : .035),
    row(nape, bob ? .099 : .087, bob ? .090 : .084, .024),
    row(1.683, .097, .094, .005),
    ...(near ? [row(1.727, .069, .074, .008)] : []),
    row(1.754, .030, .041, .013),
  ], near ? 10 : 8, HAIR, {
    pivot: [style, 0], bottom: false,
    heightByAngle(y, front, angle) {
      if (y === hem) {
        const back = (1 - front) * .5;
        const layers = .017 * Math.cos(3 * angle + .43) + .009 * Math.sin(2 * angle);
        return (1.667 - hem) * Math.max(0, front) ** 2 + back * layers;
      }
      if (y < 1.66) return (1.676 - y) * Math.max(0, front) ** 2;
      return 0;
    },
    radiusByAngle: (y, angle) => y <= nape ? 1 + .055 * Math.cos(3 * angle + .43) : 1,
  });
  if (!bob) {
    for (const [x, y, z] of [[-.065, 1.435, .083], [.071, 1.450, .071]]) {
      w.surface([[y, x * .87, z, .008, .010], [y + .052, x, z, .020, .019],
        [y + .115, x * .88, z - .008, .022, .021]], 5, HAIR,
        { pivot: [style, 0], bottom: true, top: false, color: 0xe9e0d9 });
    }
  }
}

function hair(w, near) {
  const styles = near ? [0, 1, 2, 3, 4, 5, 6, 7] : [8, 4, 5, 6, 7];
  for (const style of styles) {
    const loose = style === 4 || style === 7;
    const curls = style === 3, shaved = style === 0;
    const root = 1.61;
    const edge = (y, front) => y === root
      ? (1.668 - root) * Math.max(0, front) ** 1.6 - .027 * Math.max(0, -front)
      : 0;
    const options = { pivot: [style, 0], bottom: false, heightByAngle: edge,
      radiusByAngle: (y, angle) => curls && y > root ? 1.07 + .075 * Math.sin(angle * 5 + y * 30) : 1 };
    const swept = near && style === 1;
    const upper = [row(1.678, shaved ? .088 : .098, shaved ? .087 : .095, .004),
      row(1.723, shaved ? .060 : .076, shaved ? .063 : swept ? .092 : .076, swept ? -.008 : .008),
      row(shaved ? 1.745 : curls ? 1.762 : swept ? 1.775 : 1.755, .030, .042, .013)];
    if (loose) looseHair(w, near, style);
    else w.surface([row(root, .092, .093, .003),
      ...(near ? upper : [upper[0], row(1.752, .038, .046, .01)])], near ? (shaved ? 12 : 10) : 7, HAIR, options);
    if (near && (style === 2 || loose)) {
      // An asymmetric lock meets the side part rather than continuing the cap rim.
      w.oval(style === 7 ? -.052 : .041, 1.687, -.073, .045, .023, .027, 8, HAIR,
        { pivot: [style, 0], color: 0xe9e0d9 });
    }
    if (style === 5 || style === 6) {
      w.surface(style === 5
        ? [[1.483, .032, .137, .014, .016], [1.553, .014, .139, .029, .026],
          [1.635, 0, .130, .035, .031], [1.690, 0, .096, .026, .022]]
        : [row(1.677, .030, .026, .109), row(1.721, .052, .043, .115), row(1.760, .027, .027, .107)],
      near ? 8 : 6, HAIR, { pivot: [style, 0] });
    }
    if (curls) for (const [x, y, z] of [[-.058, 1.705, -.064], [.019, 1.726, -.064], [.059, 1.696, -.063]]) {
      w.oval(x, y, z, .029, .027, .028, 6, HAIR, { pivot: [style, 0], color: 0xe9e0d9 });
    }
  }
}

function face(w, near) {
  const jaw = row(1.498, .039, .048, -.016);
  const cheek = row(1.592, .086, .083, -.003);
  const temple = row(1.648, .090, .084);
  const crown = row(1.743, .026, .030, .009);
  w.surface(near ? [jaw, row(1.524, .056, .064, -.012), row(1.555, .075, .075, -.006), cheek, temple,
    row(1.689, .081, .079, .005), row(1.722, .057, .059, .008), crown]
    : [jaw, cheek, temple, crown], near ? 16 : 8, SKIN);
  for (const side of [-1, 1]) {
    const eye = side * .037;
    if (near) {
      w.oval(eye, 1.609, -.075, .021, .009, .011, 6, SKIN, { color: 0xb18a80 });
      w.oval(eye, 1.610, -.082, .016, .005, .006, 6, BODY, { color: 0xe0d4c8 });
      w.oval(eye, 1.610, -.087, .006, .005, .0028, 6, BODY, { color: 0x695345 });
      w.oval(eye, 1.610, -.089, .0035, .004, .0019, 5, BODY, { color: 0x241d1c });
      w.glint(eye - .0015, 1.612, -.091);
      w.oval(side * .087, 1.588, .001, .011, .023, .017, 8, SKIN, { color: 0xe6b3a5 });
    } else {
      w.oval(eye, 1.609, -.079, .012, .006, .009, 4, BODY, { color: 0x41332d });
    }
    w.oval(eye + side * .003, 1.630, -.077, .023, .0045, .009, near ? 6 : 4, BROW);
  }
  if (near) {
    w.oval(0, 1.588, -.083, .012, .029, .019, 8, SKIN);
    w.oval(0, 1.575, -.095, .016, .010, .013, 8, SKIN, { color: 0xf6e4da });
    w.oval(0, 1.548, -.075, .024, .0045, .010, 8, SKIN, { color: 0xaa776c });
    w.oval(0, 1.542, -.075, .021, .005, .009, 8, SKIN, { color: 0xcf9a91 });
  }
  hair(w, near);
}

function daypack(w) {
  const fabric = { color: 0x364859 };
  w.surface([row(1.01, .109, .058, .139), row(1.06, .147, .093, .15),
    row(1.32, .139, .082, .144), row(1.405, .089, .059, .116)], 6, 19, fabric);
  w.surface([row(1.08, .094, .046, .194), row(1.19, .105, .042, .191)], 5, 19,
    { color: 0x273440, bottom: false, top: false });
  for (const s of [-1, 1]) {
    w.surface([[1.22, s*.133, -.048, .018, .011], [1.357, s*.117, -.084, .021, .012],
      [1.458, s*.113, -.035, .019, .025], [1.448, s*.112, .076, .019, .044],
      [1.34, s*.097, .132, .019, .026]], 4, 19,
    { ...fabric, top: false, bottom: false });
  }
}

export function crowdGeometry(THREE, lod, includeWeather = false, { matchNear = false, bags = false } = {}) {
  const near = lod === 'walkerNear', far = lod === 'walkerFar';
  const w = writer(THREE);
  if (includeWeather) w.rainGear(near || matchNear, far);
  const rainIndexCount = w.indexCount();
  const bodySides = near ? 10 : far ? 4 : 6;
  const limbSides = near ? 8 : 4;
  const lowerSides = matchNear ? 6 : limbSides;
  const bodyProfile = matchNear ? { sidePhase: .5 } : undefined;

  const waist = row(1.09, .157, .094), chest = row(1.30, .179, .112, -.008);
  w.surface([
    row(.91, .154, .102, .006),
    ...(near ? [row(.938, .170, .112, .006)] : []),
    waist, ...(far ? [] : [row(1.235, .166, .103), chest]),
    row(far ? 1.42 : 1.408, far ? .194 : .188, .097),
    ...(near ? [row(1.43, .165, .090), row(1.458, .096, .074)] : []),
    row(near ? 1.47 : 1.49, near ? .071 : .113, .068, 0, far ? TOP : TRIM),
  ], bodySides, TOP, bodyProfile);
  if (far) {
    w.surface([row(1.45, .061, .055), row(1.535, .063, .070, -.022), row(1.612, .097, .099, -.012),
      row(1.724, .103, .106, -.005, CROWN), row(1.804, .039, .042, -.003, CROWN)], 6, SKIN, { bottom: false });
  } else {
    w.surface([row(1.44, .064, .059), row(1.525, .052, .050, -.008)], limbSides, SKIN,
      { bottom: false, top: false });
    face(w, near);
    if (near) {
      w.surface([row(.822, .139, .082, .014), row(.887, .169, .111, .012),
        row(.947, .154, .097)], 8, TROUSERS, { top: false, bottom: false, color: 0x444854 });
      if (bags) daypack(w);
    }
    w.surface([row(.755, .174, .153, .008), row(.924, .176, .125, .008),
      row(1.085, .164, .100)], bodySides, COAT, { ...bodyProfile, top: false });
  }

  w.surface([row(.655, .207, .173), row(.900, .175, .118), row(1.085, .160, .095)], bodySides, SKIRT,
    { ...bodyProfile, top: false });
  for (const side of [-1, 1]) {
    const hip = side * SHOE_SIDE, shoulder = side * .182;
    const armRow = (y, x, z, width, depth, tint) => [y, side * x, z, width, depth, tint];
    w.surface([
      [ANKLE, hip, 0, .046, .047], [KNEE, hip, 0, .062, .065],
      [.978, hip * (far ? 1 : .84), .003, far ? .089 : .078, far ? .096 : .068],
    ], lowerSides, TROUSERS, { ...bodyProfile, color: 0x444854, joint: LEG * side, bottom: false, top: false });
    const sole = [SOLE_HEIGHT, hip, SOLE_OFFSET, .059, .130], instep = [.113, hip, -.013, .048, .070];
    w.surface([
      sole, ...(near ? [[.002, hip, -.050, .061, .138]] : []),
      ...(far ? [] : [[.045, hip, -.048, .060, .131]]), instep,
    ], lowerSides, BOOT, { ...bodyProfile, color: 0x343233, joint: SHOE * side });
    const arm = { joint: ARM * side, pivot: [shoulder, 1.398], top: false };
    const shoulderRow = far ? armRow(1.443, .174, 0, .054, .061) : armRow(1.415, .174, 0, .041, .048);
    if (far) {
      w.surface([armRow(.908, .251, -.017, .026, .025, HAND), armRow(1.06, .245, -.009, .037, .038),
        shoulderRow], limbSides, SLEEVE, arm);
    } else {
      w.surface([
        armRow(1.00, .215, .004, .030, .026),
        ...(near ? [armRow(1.125, .211, .009, .040, .038)] : []),
        armRow(1.17, .210, .015, .042, .041),
        ...(near ? [armRow(1.225, .206, .012, .043, .042)] : []),
        armRow(1.27, .203, .010, .044, .045),
        ...(near ? [armRow(1.30, .204, .006, .045, .048), armRow(1.371, .192, .001, .046, .053)] : []),
        shoulderRow,
        ...(near ? [armRow(1.447, .124, .002, .029, .040)] : []),
      ], limbSides, SLEEVE, { ...arm, top: near });
      w.surface([
        armRow(near ? .881 : .915, .215, -.004, .019, .015),
        armRow(near ? .94 : .950, .220, .001, near ? .031 : .028, near ? .037 : .023),
        armRow(1.009, .215, .004, .028, .025),
      ], limbSides, HAND, arm);
      if (near) {
        w.oval(side * .195, .948, -.026, .012, .026, .014, 5, HAND, { ...arm, top: true });
        w.surface([armRow(1.270, .203, .010, .046, .047),
          armRow(1.281, .204, .009, .048, .050),
          armRow(1.298, .204, .006, .047, .050)], 8, CUFF, { ...arm, bottom: false });
      }
    }
  }
  const geometry = w.finish();
  geometry.rainIndexCount = rainIndexCount;
  return geometry;
}

export function crowdImpostorGeometry(THREE) {
  const w = writer(THREE);
  w.rainGear(false, true);
  const rainIndexCount = w.indexCount();
  w.surface([row(.91, .158, .099), row(1.43, .195, .108)], 3, TOP);
  w.surface([row(1.45, .058, .059), row(1.75, .098, .102, 0, CROWN)], 4, SKIN);
  w.surface([row(.66, .201, .166), row(1.08, .162, .101)], 3, SKIRT, { top: false });
  for (const side of [-1, 1]) {
    const hip = side * SHOE_SIDE, shoulder = side * .182;
    w.surface([[ANKLE, hip, 0, .046, .047], [.96, hip, 0, .084, .089]],
      3, TROUSERS, { joint: LEG * side, color: 0x444854, top: false, bottom: false });
    w.surface([[SOLE_HEIGHT, hip, SOLE_OFFSET, .059, .130], [.113, hip, -.013, .048, .070]],
      3, BOOT, { joint: SHOE * side, color: 0x343233 });
    w.surface([[.92, side * .237, -.016, .027, .032, HAND], [1.435, shoulder, 0, .054, .061]],
      3, SLEEVE, { joint: ARM * side, pivot: [shoulder, 1.398], top: false });
  }
  const geometry = w.finish();
  geometry.rainIndexCount = rainIndexCount;
  return geometry;
}
