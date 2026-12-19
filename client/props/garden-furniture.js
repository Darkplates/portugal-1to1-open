// Opaque garden and pavement furniture. Local -Z is the front.
const green = 0x14523e, edge = 0x287359, iron = 0x253433, brass = 0xd7ae5e;
const cream = 0xe7d9b8, granite = 0x938e82;

export function gardenBench(m, far) {
  for (const x of [-.69, .69]) {
    for (const side of [-1, 1]) {
      // Both ends terminate inside the shoe or the seat frame.
      m.beam([x, -.025, side * .222], [x, .414, side * .136], .046, .034, 4, green);
      if (!far) m.box(x, -.034, side * .222, .115, .072, .129, iron);
    }
    m.box(x, .361, 0, .084, .068, .488, green);
    m.beam([x, .33, .124], [x, .922, .278], .047, .035, 4, green, true);
    if (!far) {
      m.beam([x, .39, -.13], [x, .614, -.213], .028, .036, 5, green);
      m.box(x, .592, -.008, .076, .058, .467, edge);
      m.beam([x, .146, -.192], [x, .359, .17], .024, .023, 4, green);
    }
  }
  if (far) {
    m.box(0, .409, 0, 1.83, .06, .48, 0x9d542d);
    m.box(0, .598, .212, 1.83, .292, .07, 0xb16937);
    return;
  }
  for (let i = 0; i < 5; i++) m.box(0, .411, -.196 + i * .098, 1.84, .054, .086, i % 2 ? 0x9f542a : 0xb96c39);
  for (let i = 0; i < 3; i++) m.box(0, .581 + i * .116, .16 + i * .03, 1.84, .102, .058,
    i === 1 ? 0x98502a : 0xb96c39);
}

export function drinkingFountain(m, far) {
  const sides = far ? 5 : 8;
  m.solid(0, .025, [[-.08, 0], [-.08, .191], [.084, .191], [.134, .127], [.824, .127],
    [.896, .128], [.896, 0]], sides, [iron, iron, edge, green, edge, iron]);
  m.solid(0, -.089, [[.818, 0], [.827, .12], [.955, .247], [.995, .247],
    [.995, .202], [.917, .082], [.917, 0]], sides, [iron, 0x9daead, cream, 0xc3cecf, 0x798c8c, iron]);
  m.cylinder(0, .868, .11, .327, .046, .046, sides, iron);
  m.beam([0, 1.15, .11], [0, 1.15, -.103], .044, .034, sides, 0xb8c9cd, true);
  if (!far) {
    m.beam([0,1.093,-.094],[0,.931,-.119],.012,.01,4,0x76daef);
    m.cylinder(0,.195,.025,.071,.139,.139,8,brass);
    m.cylinder(0, 1.09, -.094, .068, .025, .04, 6, brass);
    m.beam([0, .686, -.087], [0, .686, -.144], .052, .044, 8, brass, true);
    m.box(0, .395, -.099, .127, .138, .024, 0x1f6091);
    m.box(0, .444, -.112, .082, .023, .017, cream);
  }
}

export function lisbonPost(m, far) {
  m.solid(0, 0, [[-.036, 0], [-.036, .107], [.092, .107], [.149, .081], [.588, .072],
    [.638, .099], [.706, .099], [.779, .07], [.808, 0]], far ? 4 : 8,
    [iron, iron, green, 0x193d36, green, brass, iron, green]);
  if (far) return;
  // The municipal device in relief: a ship and a raven on each end.
  for (const side of [-1, 1]) {
    m.box(0, .334, side * .07, .15, .183, .033, 0x101f1b);
    const z = side * .087;
    m.box(0, .377, z, .094, .027, .012, brass);
    m.box(0, .402, z, .134, .014, .014, brass);
    m.box(0, .414, z, .011, .082, .011, brass);
    for (const x of [-.052, .052]) {
      m.box(x, .415, z, .021, .034, .01, brass);
      m.box(x * .86, .442, z, .026, .012, .012, brass);
    }
  }
}

// Revolved annuli leave the original tree and its crown untouched.
export function grate(m, far) {
  if (far) {
    m.solid(0, 0, [[-.055, .633], [.04, .633], [.04, .28]], 6, [iron, 0x343b37]);
    return;
  }
  m.solid(0, 0, [[-.055, .633], [.047, .633], [.031, .565],
    [.031, .322], [.048, .281], [-.04, .281]], 10,
    [iron, 0x636860, 0x232925, 0x555f55, iron]);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, x = Math.cos(a), z = Math.sin(a);
    m.beam([x * .301, .038, z * .301], [x * .584, .038, z * .584], .017, .024, 4, 0x777e70);
  }
}

export function planter(m, far, detail = 0) {
  if (far) {
    m.solid(0, 0, [[-.083, .645], [.401, .645], [.484, .69], [.363, .265]], 6,
      [0xb96840, cream, 0x51392a]);
    return;
  }
  m.solid(0, 0, [[-.083, .686], [.074, .686], [.098, .636], [.218, .636],
    [.294, .636], [.384, .636],
    [.408, .698], [.487, .698], [.487, .557], [.363, .557], [.363, .265], [.317, .265]],
    8, [granite, iron, 0xb96840, 0x245d70, 0xb96840, 0x7d4227, cream, 0xf0e3c4, granite, 0x51392a, 0x382a1e]);
  if (!detail) return;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, b = a + Math.PI / 4;
    const at = (turn, radius, y) => [Math.cos(turn) * radius, y, Math.sin(turn) * radius];
    const join = .009 + .004 * (i % 3);
    // Individual stone coping pieces sit above the continuous mortar bed.
    m.quad(at(a + join, .688, .489), at(b - join, .688, .489),
      at(b - join, .561, .508), at(a + join, .561, .508), i % 2 ? 0xb6ab95 : 0xe7d9b8);
    m.quad(at(a + join, .688, .489), at(a + join, .689, .461),
      at(b - join, .689, .461), at(b - join, .688, .489), 0x988976);
    if (detail === 2) m.quad(at(a + join, .561, .508), at(b - join, .561, .508),
      at(b - join, .555, .478), at(a + join, .555, .478), 0xa39b8b);
  }
}
