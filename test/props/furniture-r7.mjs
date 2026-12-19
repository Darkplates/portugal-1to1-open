// Frozen Round 7 reference meshes for pixel comparisons.
const IRON = 0x303832;
const STEEL = 0x798486;
const STONE = 0xc6baa1;
const DARK_STONE = 0x9b947f;
const WHITE = 0xe7e2d4;
const GLASS = 0x83a6a6;
const LANTERN = 0xffd996;
const RED = 0xb63232;
const TILE_BLUE = 0x375d84;
const WOOD = 0x907354;

const BRASS = 0xc49550;
const ENAMEL = 0x174252;
const OCHRE = 0xf4b629;

function lantern(m, f, x, y, z) {
  if (f) {
    m.solid(x, z, [[y, 0], [y, .164], [y + .39, .265], [y + .59, 0]], 4, [IRON, LANTERN, IRON], Math.PI / 4, LANTERN);
    return;
  }
  // Square glazed lantern with a flared skirt and a folded zinc cap.
  m.solid(x, z, [[y, 0], [y, .17], [y + .055, .17], [y + .37, .255],
    [y + .37, .29], [y + .415, .29], [y + .54, .08], [y + .56, 0]],
    4, [IRON, BRASS, LANTERN, IRON, IRON, 0x39534c, IRON], Math.PI / 4, LANTERN);
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    m.beam([x + i * .117, y + .038, z + j * .117], [x + i * .18, y + .39, z + j * .18], .022, .024, 4, IRON);
  }
  m.solid(x, z, [[y + .52, .045], [y + .59, .056], [y + .68, 0]], 6, [BRASS, IRON]);
}

function ornate(m, f, porto = false) {
  const cast = porto ? 0x222e39 : 0x154638;
  if (f) {
    m.solid(0, 0, [[0, 0], [0, .247], [.8, .105], [3.32, .073]], 4, [IRON, cast, cast]);
    m.solid(0, 0, [[3.31, 0], [3.31, .19], [3.71, .31], [3.99, 0]],
      porto ? 6 : 4, [cast, LANTERN, cast], Math.PI / 4, LANTERN);
    return;
  }
  m.solid(0, 0, [[0, 0], [0, .234], [.135, .234], [.22, .155], [.71, .125],
    [.773, .167], [.842, .086], [2.82, .061], [2.92, .124], [3.004, .076], [3.338, .138]],
    6, [IRON, cast, porto ? STEEL : BRASS, cast, cast, BRASS, cast, cast, BRASS, cast]);
  // Splayed ironwork supporting the lantern skirt. Glass centre matches
  // the existing 3.50 m photometry in both historic districts.
  for (const side of [-1, 1]) {
    const tip = [side * .245, 3.16, 0];
    m.beam([0, 2.88, 0], tip, .038, .034, 4, cast);
    m.beam(tip, [side * .117, 3.36, 0], .034, .032, 4, cast);
  }
  const sides = porto ? 6 : 4;
  const phase = Math.PI / sides;
  m.solid(0, 0, [[3.292, 0], [3.292, .19], [3.34, .19], [3.67, .276],
    [3.686, .325], [3.74, .325], [3.923, .082], [3.95, 0]],
    sides, [cast, BRASS, LANTERN, IRON, cast, cast, IRON], phase, LANTERN);
  for (let i = 0; i < sides; i++) {
    const x = Math.cos(phase * (2 * i + 1)), z = Math.sin(phase * (2 * i + 1));
    m.beam([x * .188, 3.324, z * .188], [x * .28, 3.699, z * .28], .023, .028, 4, cast);
  }
  m.solid(0, 0, [[3.91, .047], [3.986, .062], [4.1, 0]], 5, [BRASS, cast]);
}

function modernLamp(m, f) {
  if (f) {
    m.beam([0, 0, 0], [0, 5.3, 0], .115, .06, 4, STEEL);
    m.beam([0, 5.24, 0], [0, 5.69, -.61], .07, .044, 3, STEEL);
    m.solid(0, -.8, [[5.59, 0], [5.62, .21, .38], [5.73, .19, .36], [5.77, 0]], 4, [LANTERN, ENAMEL, STEEL], 0, LANTERN);
    return;
  }
  m.solid(0, 0, [[0, 0], [0, .14], [.42, .133], [.52, .092], [5.3, .054], [5.34, 0]],
    6, [IRON, ENAMEL, STEEL, STEEL, IRON]);
  m.beam([0, 5.25, 0], [0, 5.71, -.68], .068, .043, 5, STEEL);
  // Shallow elliptical LED housing and recessed luminous diffuser.
  m.solid(0, -.8, [[5.59, 0], [5.59, .138, .298], [5.63, .165, .33], [5.63, .204, .38],
    [5.712, .204, .38], [5.77, .122, .29], [5.77, 0]], 6,
    [LANTERN, LANTERN, IRON, ENAMEL, STEEL, STEEL], 0, LANTERN);
}

function wallLamp(m, f) {
  m.box(0, 2.43, 0, .185, .67, .11, IRON);
  m.beam([0, 2.95, 0], [0, 2.95, -.57], .048, .037, 4, IRON, true);
  if (!f) m.beam([0, 2.5, 0], [0, 2.95, -.48], .037, .031, 5, IRON);
  if (!f) m.cylinder(0, 2.83, -.48, .13, .04, .09, 6, BRASS);
  lantern(m, f, 0, 2.95, -.48);
}

function fountain(m, f) {
  const s = f ? 6 : 12;
  m.solid(0, 0, [[-.08, 0], [-.08, 1.96], [0.15, 1.96], [0.2, 1.82], [0.49, 1.79],
    [0.59, 1.91], [0.67, 1.92], [0.67, 1.65], [0.47, 1.58], [0.47, 0]], s,
  [STONE, DARK_STONE, STONE, STONE, DARK_STONE, STONE, STONE, DARK_STONE, 0x537d82]);
  m.cylinder(0, 0.44, 0, 0.86, 0.29, 0.16, s, STONE);
  m.solid(0, 0, [[1.14, 0], [1.19, 0.36], [1.32, 0.62], [1.41, 0.62], [1.41, 0]], s,
    [DARK_STONE, STONE, DARK_STONE, 0x537d82]);
  if (!f) m.cylinder(0, 1.38, 0, 0.23, 0.14, 0.055, 7, STONE);
}


const green = 0x14523e, edge = 0x287359, iron = 0x253433, brass = 0xd7ae5e;
const cream = 0xe7d9b8, granite = 0x938e82;
export function drinkingFountain(m, far) {
  const sides = far ? 5 : 8;
  m.solid(0, .025, [[-.08, 0], [-.08, .191], [.084, .191], [.134, .127], [.824, .127],
    [.896, .128], [.896, 0]], sides, [iron, iron, edge, green, edge, iron]);
  m.solid(0, -.089, [[.818, 0], [.827, .12], [.955, .247], [.995, .247],
    [.995, .202], [.917, .082], [.917, 0]], sides, [iron, 0x9daead, cream, 0xc3cecf, 0x798c8c, iron]);
  m.cylinder(0, .868, .11, .327, .046, .046, sides, iron);
  m.beam([0, 1.15, .11], [0, 1.15, -.103], .044, .034, sides, 0xb8c9cd, true);
  if (!far) {
    m.cylinder(0, 1.09, -.094, .068, .025, .04, 6, brass);
    m.beam([0, .686, -.087], [0, .686, -.144], .052, .044, 8, brass, true);
    m.box(0, .395, -.099, .127, .138, .024, 0x1f6091);
    m.box(0, .444, -.112, .082, .023, .017, cream);
  }
}


export const r7={'lamp-wall':wallLamp,'lamp-modern':modernLamp,'lamp-ornate':ornate,'lamp-porto':(m,f)=>ornate(m,f,true),fountain,'drinking-fountain':drinkingFountain};
