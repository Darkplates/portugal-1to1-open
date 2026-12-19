// Approved W355 round-one geometry for the offscreen comparison.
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

function ornate(m, f) {
  if (f) {
    m.solid(0, 0, [[0, 0], [0, .21], [.75, .093], [3.3, .068], [3.34, 0]], 4, [IRON]);
    lantern(m, true, 0, 3.32, 0);
    return;
  }
  m.solid(0, 0, [[0, 0], [0, .218], [.12, .218], [.18, .167], [.63, .127], [.7, .15],
    [.76, .15], [.86, .079], [2.94, .054], [3.04, .105], [3.11, .075], [3.27, .17], [3.34, .16], [3.34, 0]],
    6, [IRON, IRON, 0x40534b, IRON, IRON, BRASS, IRON, 0x304842, IRON, BRASS, IRON, IRON, IRON]);
  lantern(m, false, 0, 3.32, 0);
}

function bollard(m, f) {
  if (f) {
    m.solid(0, 0, [[0, 0], [0, .09], [.56, .065], [.64, .073], [.72, .083], [.78, 0]], 4, [IRON, IRON, WHITE, IRON, IRON]);
    return;
  }
  m.solid(0, 0, [[0, 0], [0, .099], [.085, .099], [.14, .073], [.56, .061], [.62, .061],
    [.65, .086], [.718, .086], [.765, .045], [.773, 0]], 7,
    [IRON, IRON, STEEL, 0x263937, WHITE, IRON, IRON, 0x476058, IRON]);
}

function viewpoint(m, f) {
  m.box(0, 0, 0.04, 3.9, 0.18, 0.45, STONE);
  for (const x of [-1.78, -0.61, 0.61, 1.78]) {
    m.box(x, 0.16, 0.04, 0.13, 0.95, 0.13, IRON);
    if (!f) m.cylinder(x, 1.06, 0.04, 0.1, 0.102, 0.052, 6, IRON);
  }
  m.box(0, 0.96, 0.04, 3.8, 0.101, 0.12, IRON);
  m.box(0, 0.45, 0.04, 3.62, 0.067, 0.062, IRON);
  if (!f) {
    for (let i = -4; i <= 4; i++) m.box(i * 0.36, 0.2, 0.04, 0.062, 0.81, 0.061, IRON);
  }
}

export const original = { 'lamp-ornate': ornate, 'lamp-porto': ornate, bollard, 'bollard-stone': bollard, viewpoint };
