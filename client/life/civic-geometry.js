// Local metres, Y up. People face -Z. All shapes use the shared Life
// material and instanced clothing tint. Far batches replace small parts
// with closed silhouettes that remain readable from the side.
const ink = 0x303443, skin = 0xcf9d7c, grey = 0xc9cbc5, cream = 0xfff0d7;
const paper = 0xf0edde, wood = 0x947054, metal = 0x565e61, white = 0xfffafa;

export function beam(f, a, b, start, end, color, sides = 6, tint = 0, depth = 1) {
  const [x, y, z] = b.map((v, i) => v - a[i]);
  const len = Math.hypot(x, y, z), side = Math.hypot(y, z);
  const u = side ? [side / len, -x * y / (side * len), -x * z / (side * len)] : [0, 1, 0];
  const v = side ? [0, z / side, -y / side] : [0, 0, Math.sign(x)];
  const ring = (p, r) => Array.from({ length: sides }, (_, i) => {
    const theta = (i + .5) * 2 * Math.PI / sides;
    return p.map((c, j) => c + r * (Math.cos(theta) * u[j] + Math.sin(theta) * v[j] * depth));
  });
  const first = ring(a, start), last = ring(b, end);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    f.face([first[i], first[j], last[j], last[i]], color, tint);
  }
  f.face([...first].reverse(), color, tint);
  f.face(last, color, tint);
}

function cup(f, x, y, z) {
  beam(f, [x, y, z], [x, y + .075, z], .028, .042, white, 8);
  beam(f, [x, y + .0755, z], [x, y + .076, z], .031, .031, 0x754424, 8);
  for (const [a, b] of [[.027, .059], [.06, .012]]) f.box(x + .044, y + a, z, .022, b * .27, .019, white);
  f.box(x + .057, y + .043, z, .009, .032, .019, white);
}

function newspaper(f, z) {
  const low = .78, high = 1.029;
  for (const s of [-1, 1]) {
    const edge = s * .204, fold = z - .047;
    const page = [[0, low, fold], [edge, low, z], [edge, high, z + .074], [0, high, fold + .074]];
    f.face(page, paper);
    f.face([...page].reverse(), paper);
    for (let i = 0; i < 5; i++) {
      const y = high - .035 * (i + 1), inset = .02 + (i % 3) * .014;
      const p = (t, h, back) => [s * t, h, fold + .047 * t / .204 + .074 * (h - low) / (high - low) + back];
      for (const back of [-.002, .002]) {
        const line = [p(.025, y, back), p(.204 - inset, y, back), p(.204 - inset, y + .007, back), p(.025, y + .007, back)];
        f.face(back < 0 ? line : line.reverse(), i ? 0x8c9393 : 0x5c6669);
      }
    }
  }
}

export function person(f, role, phase, far) {
  const elder = ['elder', 'news', 'cards'].includes(role);
  const passenger = role === 'passenger' || role === 'passenger-seated';
  const seated = elder || role === 'diner' || role === 'passenger-seated';
  const shopper = role === 'shopper' || role === 'market-shopper';
  const dock = role === 'dockhand', waiting = role === 'wait';
  const mobile = shopper || role === 'dog' || role === 'waiter';
  const hip = seated ? passenger ? passengerHip : .503 : shopper ? .87 : .92;
  const shoulder = hip + (shopper ? .45 : .48), lean = elder ? (phase ? -.14 : -.074) : -.034;
  const top = role === 'waiter' ? white : 0xffffff, accent = shopper ? 0x58453a : ink;
  const hair = elder || role === 'shopper' ? grey : phase % 2 ? 0x5b4639 : 0x433334;
  if (far) {
    f.box(0, (shoulder + hip) * .5, lean, .365, shoulder - hip + .16, .26, top, 1);
    f.box(0, shoulder + .218, lean - .025, .201, .241, .191, skin);
    f.box(0, shoulder + .317, lean - .013, .21, .049, .195, hair);
    for (const side of [-1, 1]) {
      f.box(side * .102, hip * .48, seated ? -.285 : 0, .13, hip * .96, .148, accent);
      if (seated) f.box(side * .102, hip - .012, -.16, .145, .145, .39, accent);
    }
    if (shopper || waiting) f.box(.28, .54, -.044, .26, .29, .168, waiting ? 0x464951 : 0xc3a980);
    if (passenger && phase === 1) f.box(0, shoulder - .16, .155, .27, .33, .17, 0x303d48);
    if (passenger && phase === 2) f.box(.27, hip + (seated ? -.11 : -.34), -.06, .16, .332, .16, 0xc3b192);
    if (passenger && phase === 3) f.box(.21, shoulder - .18, -.23, .07, .083, .032, 0x353942);
    if (passenger && phase === 4) f.box(.27, hip + (seated ? -.08 : -.3), -.052, .26, .24, .12, 0x51483e);
    return;
  }

  beam(f, [0, hip - .069, 0], [0, hip + .092, 0], .177, .159, accent, 7, 0, .8);
  beam(f, [0, hip + .056, 0], [0, shoulder, lean], .165, .215, top, 8, 1, .74);
  beam(f, [0, shoulder - .027, lean], [0, shoulder + .089, lean - .011], .207, .093, top, 8, 1, .72);
  const head = shoulder + .123, z = lean - .045;
  beam(f, [0, head - .066, z + .022], [0, head + .058, z], .067, .091, skin);
  beam(f, [0, head, z], [0, head + .152, z], .078, .117, skin, 7);
  beam(f, [0, head + .126, z + .016], [0, head + .221, z + .021], .12, .079, hair, 8);
  f.box(0, head + .095, z - .112, .039, .048, .038, skin);
  if (dock) {
    beam(f, [0, head + .166, z], [0, head + .24, z + .016], .139, .095, 0x394751, 8);
    f.box(0, head + .17, z - .152, .214, .021, .148, 0x394751);
  }
  if (elder) {
    f.box(0, head + .119, z - .095, .081, .016, .026, ink);
    if (role === 'elder') {
      beam(f, [0, head + .159, z], [0, head + .234, z + .017], .141, .1, 0x665342, 8);
      f.box(0, head + .165, z - .113, .233, .023, .15, 0x665342);
    }
  }
  if (role === 'shopper') {
    beam(f, [0, head + .127, z + .09], [0, head + .253, z + .11], .078, .038, hair);
    beam(f, [0, hip - .226, -.014], [0, hip + .032, 0], .235, .168, top, 7, 1, .78);
  }
  if (role === 'waiter' || role === 'vendor') {
    f.box(0, hip - .046, -.12, .343, .349, .032, role === 'waiter' ? 0x464344 : 0xddd4bd);
    f.box(0, hip + .097, -.127, .368, .032, .04, 0x463d3a);
  }
  const swing = mobile ? [.92, .16, -.92, -.16][phase % 4] : .12;
  for (const s of [-1, 1]) {
    const x = s * .097, stride = swing * s;
    const knee = seated ? [x, .462, -.344] : [x, hip * .56, -.115 * stride];
    const ankle = seated ? [x, .082, -.361]
      : [x, .073 + .048 * Math.max(0, stride), -.224 * stride];
    beam(f, [x, hip, 0], knee, .101, .081, accent);
    beam(f, knee, ankle, .083, .049, accent);
    f.box(x, ankle[1] - .039, ankle[2] - .045, .121, .068, .224, 0x342c28);
    const hold = role === 'news' || role === 'cards';
    const shoulderPoint = [s * .181, shoulder - .057, lean];
    const elbow = [s * .254, shoulder - (seated ? .238 : .288), seated ? -.093 : -.02 - stride * .09];
    const hand = [
      s * (hold ? .188 : .263),
      hold ? hip + .273 : seated ? .725 + (role === 'elder' && phase && s > 0 ? .233 : 0) : hip - .154,
      hold ? -.366 : seated ? -.311 : -.027 - stride * .163,
    ];
    if (role === 'waiter' && s < 0) Object.assign(hand, { 1: 1.142, 2: -.321 });
    if (role === 'dog' && s > 0) Object.assign(hand, { 1: .873, 2: -.087 });
    if (role === 'gather' && phase && s > 0) Object.assign(hand, { 0: .356, 1: 1.143, 2: -.224 });
    if (dock && s < 0) Object.assign(hand, { 1: .84, 2: -.187 });
    if (passenger && s > 0) {
      if (phase === 3) Object.assign(hand, { 0: .144, 1: shoulder - .17, 2: -.303 });
      if (phase === 0 && !seated) Object.assign(hand, { 0: .087, 1: hip + .052, 2: -.192 });
    }
    beam(f, shoulderPoint, elbow, .081, .061, top, 6, 1);
    beam(f, elbow, hand, .061, .041, top, 5, 1);
    f.box(...hand, .078, .08, .069, skin);
    if (shopper && s > 0) {
      const [x, y, z] = hand;
      const bag = role === 'shopper' ? 0xb5ab8d : 0x9dae74;
      f.box(x + .017, y - .154, z, .206, .224, .123, bag);
      for (const q of [-1, 1]) f.box(x + .017 + q * .072, y - .05, z, .015, .099, .021, 0x745e43);
      f.box(x + .017, y - .063, z - .011, .16, .042, .104, 0x657a37);
    }
    if (waiting && s > 0) {
      const [x, y, z] = hand;
      f.box(x + .018, y - .176, z, .247, .284, .132, 0x464951);
      f.box(x + .022, y - .092, z - .072, .219, .112, .014, 0x69696b);
      f.box(x + .026, y - .022, z, .12, .033, .027, ink);
    }
    if (passenger && s > 0) {
      const [x, y, z] = hand;
      if (phase === 2) {
        f.box(x + .024, y - .186, z, .161, .255, .16, 0xc3b192);
        for (const q of [-1, 1]) f.box(x + .024 + q * .051, y - .061, z, .015, .123, .022, 0x967753);
      }
      if (phase === 3) f.box(x + .035, y + .045, z - .008, .067, .108, .027, 0x353942);
      if (phase === 4) {
        f.box(x + .018, y - .155, z, .262, .212, .119, 0x51483e);
        f.box(x + .022, y - .045, z, .113, .034, .026, ink);
        f.box(x + .021, y - .106, z - .062, .046, .022, .007, metal);
      }
    }
  }
  if (passenger && phase === 1) {
    f.box(0, shoulder - .179, .145, .293, .354, .187, 0x303d48);
    f.box(0, shoulder - .235, .25, .207, .141, .051, 0x57616a);
    for (const s of [-1, 1]) f.box(s * .111, shoulder - .095, -.123, .032, .251, .028, 0x303d48);
  }
  if (role === 'news') newspaper(f, -.372);
  if (role === 'cards') f.box(-.16, .782, -.378, .101, .011, .067, paper);
  if (role === 'waiter') {
    beam(f, [-.263, 1.178, -.321], [-.263, 1.195, -.321], .157, .157, metal, 9);
    cup(f, -.285, 1.198, -.325);
  }
}

function dockKit(f, far) {
  const side = 0x2d687e, rim = 0x3b889b, net = 0x427b69;
  f.box(-.38, .116, -.06, .60, .226, .427, side);
  f.box(-.38, .322, -.07, .58, .192, .407, 0xb77b50);
  f.box(.24, .085, .20, .608, .164, .393, 0x735c47);
  f.box(.01, .058, -.327, .405, .112, .286, net);
  if (far) return;
  for (const [x, y, z, col] of [[-.38, .23, -.06, rim], [-.38, .421, -.07, 0xd0985c], [.24, .17, .20, 0x9a7850]]) {
    for (const s of [-1, 1]) {
      f.box(x, y, z + s * .194, .603, .031, .047, col);
      f.box(x + s * .29, y, z, .04, .031, .409, col);
    }
    for (const u of [-.196, 0, .196]) f.box(x + u, y - .069, z - .211, .13, .018, .008, 0x443d35);
  }
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) {
    const x = -.169 + .084 * i, z = -.47 + .018 * (i % 3);
    const y = .041 + .037 * Math.sin(i * .6) ** 2;
    const a = [x, y, z], b = [x + s * .052, y + .011, z + .291];
    beam(f, a, b, .014, .011, i % 2 ? net : 0x517b62, 3);
  }
  for (let i = 0; i < 5; i++) f.box(.225 + i * .093, .045, -.232 + .02 * (i % 2), .046, .075, .053, 0xb29b67);
}

function quayRail(f, far) {
  const pipe = 0x575e5c;
  const posts = far ? [-1.4, 1.4] : [-1.4, 0, 1.4];
  for (const x of posts) f.box(x, .56, 0, .051, 1.12, .051, pipe);
  f.box(0, 1.095, 0, 2.93, .052, .052, 0x68706d);
  f.box(0, .47, 0, 2.84, .034, .032, pipe);
  if (!far) for (const x of posts) f.box(x, .023, 0, .135, .046, .134, 0x616969);
}

function dog(f, phase, far) {
  const x = .78, z = -.47, fur = 0x7d4e34, ears = 0x4d3025;
  if (far) {
    f.box(x, .337, z, .232, .237, .53, fur);
    f.box(x, .481, z - .251, .19, .221, .23, ears);
    for (const s of [-1, 1]) f.box(x, .166, z + s * .166, .135, .315, .093, fur);
    return;
  }
  beam(f, [x, .36, z + .191], [x, .363, z - .194], .119, .137, fur, 7);
  beam(f, [x, .358, z - .154], [x, .512, z - .282], .124, .086, 0xaf7950, 6);
  beam(f, [x, .49, z - .22], [x, .483, z - .445], .101, .059, fur, 6);
  f.box(x, .465, z - .452, .092, .065, .053, ears);
  for (const s of [-1, 1]) {
    beam(f, [x + s * .072, .573, z - .281], [x + s * .113, .455, z - .226], .057, .044, ears, 4);
    for (const t of [-1, 1]) {
      const zz = z + t * .152, stride = Math.cos(phase * Math.PI / 2) * s * t;
      beam(f, [x + s * .087, .333, zz], [x + s * .09, .051, zz + stride * .118], .053, .029, fur, 4);
      f.box(x + s * .09, .05, zz + stride * .118 - .021, .073, .058, .107, ears);
    }
  }
  beam(f, [x, .383, z + .242], [x + .046 * (phase - 1), .564, z + .437], .046, .016, ears, 5);
  beam(f, [x, .431, z - .214], [x, .452, z - .23], .108, .107, 0x963b33, 6);
  const middle = [.54, .58, -.35];
  beam(f, [.263, .873, -.087], middle, .011, .011, 0x33303c, 3);
  beam(f, middle, [x, .471, z - .202], .011, .011, 0x33303c, 3);
}

function table(f, far) {
  f.box(0, .741, 0, 1.16, .084, .78, wood);
  for (const s of [-1, 1]) {
    f.box(s * .43, .362, 0, .077, .722, .684, metal);
    f.box(0, .479, s * .813, 1.06, .061, .35, wood);
    for (const x of [-.406, .406]) f.box(x, .225, s * .813, .1, .45, .304, metal);
  }
  if (!far) for (let i = 0; i < 6; i++) {
    const x = (i % 3 - 1) * .107, z = (i < 3 ? -.112 : .109);
    f.box(x, .791, z, .068, .013, .092, i % 2 ? paper : 0xb24536);
  }
}

function stall(f, stock, far) {
  const colors = [0x1d7b8b, 0xaa473e, 0xa28440], canopy = colors[stock];
  const stripe = far ? 3 : 9;
  for (let i = 0; i < stripe; i++) {
    const a = -1.5 + 3 * i / stripe, b = -1.5 + 3 * (i + 1) / stripe;
    const col = i % 2 ? cream : canopy;
    for (const s of [-1, 1]) {
      const face = [[a, 2.21, s * 1.1], [b, 2.21, s * 1.1], [b, 2.67, 0], [a, 2.67, 0]];
      f.face(s > 0 ? face : [...face].reverse(), col);
      f.face(s < 0 ? face : [...face].reverse(), col);
      const trim = [[a, 2.21, s * 1.1], [a, 2.027, s * 1.1], [b, 2.027, s * 1.1], [b, 2.21, s * 1.1]];
      f.face(s > 0 ? trim : [...trim].reverse(), col);
      f.face(s < 0 ? trim : [...trim].reverse(), col);
    }
  }
  for (const x of [-1.435, 1.435]) for (const z of [-1.005, 1.005])
    f.box(x, 1.074, z, .039, 2.16, .041, metal);
  f.box(0, .845, -.51, 2.69, .106, .809, wood);
  f.box(0, .485, -.671, 2.67, .676, .039, canopy);
  if (far) return;
  for (const x of [-1.025, -.345, .345, 1.025]) {
    if (stock === 0) {
      f.box(x, .958, -.502, .603, .122, .67, 0x7d5637);
      for (let i = 0; i < 6; i++) {
        const col = [0xe3aa44, 0xb73d31, 0x64863b, 0xa8673a][(Math.round(x * 3) + i + 8) % 4];
        f.box(x + (i % 3 - 1) * .143, 1.052 + .025 * (i % 2), -.697 + .316 * (i > 2), .106, .092, .129, col);
      }
    } else if (stock === 1) {
      for (let i = 0; i < 3; i++)
        f.box(x, .929 + i * .049, -.539 + i * .013, .487 - .026 * i, .044, .571 - .02 * i,
          [0xc75c62, 0xe7d9ae, 0x516f91][(i + (x > 0 ? 1 : 0)) % 3]);
      f.box(x, 1.603, .884, .442, .607, .043, x > 0 ? 0xbd905b : 0x6a8b8b);
    } else {
      beam(f, [x, .902, -.64], [x, 1.101, -.64], .111, .143, 0xb96c47, 7);
      beam(f, [x + .2, .902, -.353], [x + .2, 1.003, -.353], .088, .141, cream, 7);
      f.box(x - .19, .966, -.392, .156, .158, .183, 0x799094);
    }
  }
  if (stock === 1) f.box(0, 1.914, .884, 2.63, .029, .031, metal);
}

export function civicGeometry(f, model) {
  const [, roleWithPhase, lod] = /^civic-([^@]+)(?:@(.+))?$/.exec(model);
  const phase = Number(/\d$/.exec(roleWithPhase)?.[0] ?? 0);
  const role = roleWithPhase.replace(/\d$/, ''), far = lod === 'far';
  if (role === 'stall') stall(f, phase, far);
  else if (role === 'quay-kit') dockKit(f, far);
  else if (role === 'quay-rail') quayRail(f, far);
  else if (role === 'game-table') table(f, far);
  else if (role === 'coffee' || role === 'meal') {
    beam(f, [0, 0, 0], [0, .015, 0], role === 'coffee' ? .062 : .102, role === 'coffee' ? .066 : .121, white, 8);
    if (role === 'coffee') cup(f, 0, .015, 0);
    else {
      f.box(0, .028, 0, .115, .029, .092, 0xb37145);
      f.box(.055, .024, -.036, .081, .021, .088, 0x738a47);
      f.box(-.129, .012, .012, .014, .012, .162, metal);
      cup(f, .146, .004, -.084);
    }
  } else {
    person(f, role, phase, far);
    if (role === 'dog') dog(f, phase, far);
  }
  return f.geometry();
}
import { passengerHip } from './waiting-style.js';

