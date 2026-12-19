import { beam, person } from './civic-geometry.js';

const skin = 0xc99772, ivory = 0xe9e1d6, dark = 0x333333, oak = 0x886141;
const cork = 0xa96040, metal = 0x4c575c;
const posture = {
  shepherd: { shoulder: 1.36, lean: -.05, hands: [[-.245, 1.01, -.09], [.30, 1.07, -.15]] },
  farmer: { shoulder: 1.35, lean: -.07, hands: [[-.25, .92, -.23], [.28, 1.10, -.16]] },
  'cork-cutter': { shoulder: 1.35, lean: -.12, hands: [[-.28, 1.39, -.36], [.25, 1.62, -.26]] },
  'cork-hauler': { shoulder: 1.33, lean: -.13, hands: [[-.23, 1.04, -.41], [.24, .93, -.34]] },
  picker: { shoulder: 1.18, lean: -.30, hands: [[-.24, .91, -.48], [.24, .81, -.48]] },
  'water-woman': { shoulder: 1.27, lean: -.15, hands: [[-.23, 1.02, -.38], [.23, .95, -.40]] },
};

function basket(f, x, y, z, width) {
  beam(f, [x, y, z], [x, y + .20, z], width * .81, width, 0x987348, 6, 0, .74);
  beam(f, [x, y + .20, z], [x, y + .22, z], width, width, 0xc2a57a, 6, 0, .76);
}

function worker(f, role, far) {
  const { shoulder, lean, hands } = posture[role];
  const woman = role === 'water-woman', hat = role === 'shepherd' || role === 'cork-hauler' || role === 'farmer';
  const sides = far ? 4 : 6, hip = .88;
  for (const [i, side] of [-1, 1].entries()) {
    const ankle = [side * .103, .077, side * .058], knee = [side * .104, .475, -.066];
    beam(f, [side * .104, hip, 0], knee, .091, .070, 0x434752, sides);
    beam(f, knee, ankle, .069, .051, 0x434752, sides);
    f.box(ankle[0], .044, ankle[2] - .052, .114, .087, .228, dark);
    const elbow = [side * .278, (hands[i][1] + shoulder) * .5 - .08, lean - .07];
    beam(f, [side * .186, shoulder, lean], elbow, .082, .059, 0xffffff, sides, 1);
    beam(f, elbow, hands[i], .058, .042, 0xffffff, sides, 1);
    f.box(...hands[i], .073, .081, .070, skin);
  }
  beam(f, [0, hip, 0], [0, shoulder, lean], .165, .202, 0xffffff, sides, 1, .77);
  if (woman) beam(f, [0, .45, -.014], [0, hip + .04, 0], .235, .167, 0x555266, sides, 0, .88);
  beam(f, [0, shoulder + .04, lean - .05], [0, shoulder + .236, lean - .07], .086, .103, skin, sides);
  beam(f, [0, shoulder + .182, lean - .056], [0, shoulder + .28, lean - .025], .113, .089, woman ? ivory : 0x6a5546, sides);
  if (hat) {
    beam(f, [0, shoulder + .206, lean - .044], [0, shoulder + .228, lean - .044], .187, .181, 0x635346, sides);
    beam(f, [0, shoulder + .22, lean - .044], [0, shoulder + .301, lean - .044], .111, .095, 0x746352, sides);
  }
  if (role === 'shepherd' || role === 'farmer') {
    beam(f, [.30, .024, -.15], [.30, 1.36, -.15], .021, .023, oak, 4);
    if (!far) beam(f, [.30, 1.34, -.15], [.24, 1.42, -.14], .022, .018, oak, 4);
  } else if (role === 'cork-cutter') {
    beam(f, [.26, 1.42, -.27], [.045, 1.66, -.70], .024, .023, oak, 4);
    f.box(.034, 1.663, -.74, .11, .13, .11, metal);
  } else if (role === 'cork-hauler') {
    beam(f, [0, .83, -.41], [0, 1.23, -.45], .247, .192, cork, 5, 0, .26);
    if (!far) for (const x of [-.15, .11]) f.box(x, 1.044, -.52, .022, .27, .019, 0x643e34);
  } else if (role === 'picker') {
    basket(f, -.48, .01, -.30, .24);
    f.box(-.48, .222, -.30, .245, .035, .189, 0x5f385e);
    if (!far) basket(f, .31, .06, -.46, .10);
  } else if (woman) {
    beam(f, [.20, .79, -.43], [.20, .95, -.43], .092, .074, 0xb67150, 7);
    beam(f, [.20, .94, -.43], [.20, 1.055, -.43], .05, .047, 0xd49d77, 7);
    if (!far) beam(f, [.27, .86, -.43], [.28, 1.01, -.43], .022, .027, 0xb67150, 5);
  }
}

function dog(f, far) {
  const coat = 0x59483c, bib = ivory;
  beam(f, [0, .435, .35], [0, .459, -.29], .119, .151, coat, far ? 4 : 6, 0, .79);
  beam(f, [0, .45, -.22], [0, .64, -.42], .116, .106, bib, 5);
  f.box(0, .637, -.43, .22, .185, .19, coat);
  f.box(0, .589, -.56, .139, .095, .159, bib);
  f.box(0, .601, -.638, .078, .058, .042, dark);
  for (const side of [-1, 1]) {
    f.box(side * .096, .701, -.426, .072, .109, .075, dark);
    for (const end of [-1, 1]) {
      const z = end * .256 + side * .10;
      f.box(.104 * side, .205, z, .068, .409, .081, end > 0 ? coat : bib);
    }
  }
  beam(f, [0, .49, .352], [.092, .664, .595], .044, .017, coat, 4);
}

function chicken(f, far) {
  beam(f, [0, .21, .18], [0, .23, -.097], .118, .145, 0xc8a275, far ? 4 : 6, 0, .87);
  beam(f, [0, .252, -.074], [0, .385, -.159], .095, .065, 0xa8744c, 5);
  f.box(0, .389, -.238, .059, .037, .081, 0xb99a56);
  f.box(0, .452, -.16, .034, .063, .071, 0xc64738);
  for (const s of [-1, 1]) f.box(s * .066, .068, .051, .025, .134, .035, 0xc1a35c);
  beam(f, [0, .274, .143], [0, .389, .293], .094, .046, 0x79614b, 4, 0, .7);
}

function tractor(f, far) {
  const paint = 0x587554, wagon = 0x88715a;
  // The drawbar joins the two frames. Each axle has its own ground-contact
  // pair, with the smaller front wheels under the nose.
  for (const sign of [-1, 1]) {
    for (const [y, z, x, w] of [[.42,-2.62,.795,.30],[.71,-.86,1.015,.39],[.45,2.38,.88,.25]]) {
      f.wheel(x * sign, y, z, w, y, far ? 6 : 10);
      if (!far) f.box((x + w * .5) * sign, y, z, .052, y * .92, y * .92, metal);
    }
    f.box(sign * .97, 1.37, -.85, .427, .079, 1.26, paint);
    f.box(sign * .906, .923, 2.19, .092, .55, 2.42, wagon);
    f.box(sign * .80, .48, .66, .162, .194, .51, metal);
  }
  f.box(0, .66, -1.73, 1.22, .31, 2.88, dark);
  f.box(0, .99, -2.13, .99, .53, 1.68, paint);
  f.box(0, .98, -2.987, .83, .405, .057, 0x393e3d);
  f.box(0, 1.57, -.94, 1.35, 1.09, 1.25, 0x6b93a0);
  f.box(0, 2.144, -.94, 1.52, .131, 1.44, paint);
  f.box(.42, 1.44, -2.21, .073, .78, .074, metal);
  f.box(0, .45, .685, .27, .131, 1.63, metal);
  f.box(0, .663, 2.20, 1.84, .19, 2.42, wagon);
  for (const z of [1.01, 3.40]) f.box(0, .92, z, 1.84, .56, .09, wagon);
  for (const [x, z] of [[-.43,1.36],[.43,1.39],[-.43,2.17],[.44,2.36],[.02,3.01]]) {
    f.box(x, 1.015, z, .58, .54, .58, 0x8e754e);
    if (!far) f.box(x, 1.285, z, .48, .048, .48, 0x553950);
  }
}

export function ruralGeometry(f, model) {
  const [role, lod] = model.slice(6).split('@'), far = lod === 'far';
  if (role === 'tractor') tractor(f, far);
  else if (role === 'dog') dog(f, far);
  else if (role === 'chicken') chicken(f, far);
  else if (role === 'bench-man') person(f, 'elder', 1, far);
  else worker(f, role, far);
  return f.geometry();
}
