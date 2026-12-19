import { plateInk } from './nameplates.js';
// Opaque, metre-scale geometry. Front is local -Z.
const iron = 0x223337, zinc = 0x879597, cream = 0xfff9e9, blue = 0x004a9e;

export function noEntry(m, far) {
  const sides = far ? 10 : 24;
  m.cylinder(0, -.048, 0, 2.549, .041, .041, far ? 4 : 7, zinc);
  m.beam([0, 2.43, -.025], [0, 2.43, -.078], .307, .307, sides, zinc, true);
  m.beam([0, 2.43, -.067], [0, 2.43, -.087], .292, .292, sides, 0xc9222c, true);
  m.box(0, 2.374, -.087, .435, .112, .018, 0xffffff);
  if (!far) for (const y of [2.28, 2.52]) m.box(0, y, -.007, .163, .048, .11, iron);
}

export function meter(m, far) {
  m.box(0, -.07, 0, .39, .2, .32, iron);
  m.box(0, .11, 0, .31, 1.28, .25, 0x35565c);
  m.box(0, 1.02, -.025, .374, .54, .32, iron);
  m.box(0, 1.545, -.042, .42, .067, .41, zinc);
  // H1a parking sign, white P on a blue square with a white inset border.
  m.cylinder(0, 1.57, .028, .65, .041, .041, far ? 4 : 7, zinc);
  m.box(0, 2.035, 0, .56, .56, .078, cream);
  m.box(0, 2.052, -.04, .526, .526, .02, blue);
  m.box(-.093, 2.129, -.052, .075, .372, .019, cream);
  m.box(.024, 2.43, -.051, .18, .071, .018, cream);
  m.box(.024, 2.282, -.051, .18, .067, .018, cream);
  m.box(.101, 2.315, -.05, .067, .154, .018, cream);
  if (far) return;
  m.box(0, 1.35, -.185, .253, .118, .022, 0x84bfb6);
  m.box(0, 1.113, -.187, .204, .041, .036, zinc);
  m.box(0, 1.12, -.205, .161, .017, .014, 0x13181f);
  for (const x of [-.088, 0, .088]) {
    m.beam([x, 1.26, -.177], [x, 1.26, -.203], .03, .028, 6, x > 0 ? 0x65b941 : 0xf3b732, true);
  }
  m.box(0, .74, -.12, .29, .094, .033, blue);
}

export function rack(m, far) {
  // Galvanised inverted U hoops with bent shoulders and anchor shoes.
  for (const x of [-.8, 0, .8]) {
    for (const side of [-1, 1]) {
      const z = side * .39;
      if (!far) m.cylinder(x, -.042, z, .093, .074, .063, 6, iron);
      m.beam([x, -.065, z], [x, .708, z], .033, .033, far ? 4 : 7, zinc);
      m.beam([x, .682, z], [x, .806, side * .283], .034, .034, far ? 4 : 7, zinc);
    }
    m.beam([x, .79, -.316], [x, .79, .316], .034, .034, far ? 4 : 7, zinc);
    if (!far) m.box(x, .575, 0, .056, .092, .774, blue);
  }
}

export function recycling(m, far) {
  for (const [x, color] of [[-1.23, 0x168052], [0, 0xf8bd13], [1.23, 0x1363ba]]) {
    m.solid(x, 0, [[-.09, 0], [-.09, .54], [.13, .585], [1.01, .585],
      [1.31, .49], [1.475, .26], [1.475, 0]], far ? 5 : 8,
      [iron, iron, color, color, color, zinc], Math.PI / (far ? 5 : 8));
    if (far) continue;
    m.cylinder(x, 1.466, 0, .091, .087, .054, 6, iron);
    if (x < 0) {
      m.beam([x, 1.125, -.41], [x, 1.125, -.538], .17, .14, 8, iron, true);
    } else {
      m.box(x, 1.025, -.485, .502, .165, .132, iron);
    }
    m.box(x, .595, -.534, .34, .207, .036, cream);
    m.box(x, .651, -.552, .236, .09, .016, color);
  }
}

export function granite(m, far) {
  m.solid(0, 0, [[-.035, 0], [-.035, .159], [.082, .159], [.114, .14],
    [.489, .132], [.518, .14], [.573, .14], [.649, .075], [.652, 0]],
    far ? 5 : 10, [iron, 0x74716a, 0xbab5a8, 0xa39e92, iron, 0xe6d7b6, 0x948f83, 0xcac4b2]);
}

const glyphs = {
  A: '25755', D: '65556', E: '74647', F: '74644', I: '72227', L: '44447',
  O: '75557', P: '65644', R: '65655', S: '74217', U: '55557', V: '55552',
  X: '55255', '.': '00002', ' ': '00000',
};

export function streetPlate(text, dark) {
  const bg = dark ? 0x134177 : cream, ink = dark ? cream : 0x163976;
  return (m, far) => {
    const width = .80;
    m.cylinder(0, -.06, 0, 1.58, .039, .031, far ? 4 : 7, iron);
    m.box(0, 1.50, 0, width + .04, .30, .052, ink);
    m.box(0, 1.518, 0, width, .264, .068, bg);
    if (far) return;
    const step = (width - .06) / (text.length * 4 - 1);
    for (let row = 0; row < 5; row++) {
      const y = 1.689 - row * .026;
      for (let i = 0; i < text.length; i++) {
        const mask = Number(glyphs[text[i]][row]);
        for (let bit = 0; bit < 3; bit++) {
          if (!(mask & (4 >> bit))) continue;
          const x = -.37 + (4 * i + bit) * step;
          while (bit < 2 && mask & (2 >> bit)) bit++;
          const right = -.37 + (4 * i + bit + 1) * step;
          plateInk(m, x, right, y, y + .026, .04, ink, true);
        }
      }
    }
  };
}
