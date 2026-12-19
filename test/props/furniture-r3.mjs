// Frozen R3 geometry for the offscreen comparison.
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

function timetable(m, x, y, z) {
  m.box(x, y, z, .42, .64, .064, WHITE);
  m.box(x, y + .51, z-.033, .39, .105, .02, ENAMEL);
  m.box(x-.132, y + .063, z-.034, .024, .414, .021, RED);
  for (let i = 0; i < 4; i++) m.box(x + .024, y + .092 + i * .11, z-.032, .215, .024, .017, TILE_BLUE);
}

function busShelter(m, f) {
  m.box(0, 0, .05, 3.55, .11, 1.42, DARK_STONE);
  for (const x of [-1.57, 1.57]) {
    m.box(x, .1, .6, .108, 2.34, .108, ENAMEL);
    m.box(x, .1, -.48, .086, 2.34, .086, ENAMEL);
  }
  // Opaque enamel lower panels, open sight lines above the seat.
  m.box(0, .27, .60, 3.12, .72, .061, 0x49767d);
  m.box(0, .98, .6, 3.11, .075, .077, OCHRE);
  m.box(0, 2.38, 0, 3.52, .153, 1.47, ENAMEL);
  m.box(0, 2.52, 0, 3.58, .075, 1.5, OCHRE);
  for (const x of [-.74, .74]) m.box(x, .103, .38, .1, .456, .29, IRON);
  m.box(0, .533, .32, 1.95, .079, .404, WOOD);
  m.box(1.211, 1.03, .60, .628, 1.372, .064, TILE_BLUE);
  if (f) return;
  timetable(m, 1.21, 1.269, .555);
  m.box(-1.57, .32, .06, .058, 1.92, 1.07, GLASS);
  m.box(-1.57, 1.33, .06, .079, .096, 1.045, OCHRE);
  m.box(-.521, 1.012, .6, .068, 1.39, .082, ENAMEL);
  m.box(.897, 1.014, .6, .068, 1.39, .082, ENAMEL);
  m.box(0, .792, .545, 1.95, .128, .065, WOOD);
  m.box(-1.02, 2.26, -.702, .944, .25, .101, WHITE);
  for (const x of [-1.324, -1.082, -.84]) m.box(x, 2.313, -.757, .168, .132, .026, TILE_BLUE);
}

function postBox(m, f) {
  m.solid(0, 0, [[0, 0], [0, .31], [.128, .31], [.18, .278], [1.274, .278], [1.312, .324],
    [1.38, .324], [1.486, .154], [1.49, 0]], f ? 6 : 12,
    [IRON, IRON, 0x791b20, 0xce2126, IRON, RED, 0xce2126, RED], Math.PI/2);
  m.box(0, 1.087, -.269, .325, .085, .081, IRON);
  m.box(0, .71, -.267, .237, .241, .058, WHITE);
  if (!f) {
    m.box(0, 1.158, -.287, .361, .042, .148, 0x8e191e);
    m.box(0, .876, -.297, .214, .054, .018, RED);
    m.box(0, .789, -.296, .151, .025, .02, IRON);
    m.box(0, .538, -.275, .061, .101, .042, BRASS);
  }
}

// The same catalogue drives address matching, model registration and captions.
// A building-mounted plate starts at y=0. Its backing crosses the wall by 2 cm.
export const FACADES = new Map([
  ['Rua da Palma', 'palma'], ['Rua Augusta', 'augusta'], ['Rua da Prata', 'prata'],
  ['Rua do Ouro', 'ouro'], ['Rua do Almada', 'almada'], ['Rua da Picaria', 'picaria'],
  ['Rua do Bonjardim', 'bonjardim'], ['Rua da Moeda', 'moeda'], ['Rua das Padeiras', 'padeiras'],
  ['Rua Ferreira Borges', 'ferreira-borges'], ['Rua do Corpo de Deus', 'corpo-de-deus'],
]);
export const FREESTANDING = new Map([
  ['Rua Alfredo Keil', 'keil'], ['Rua 31 de Janeiro', 'janeiro'], ['Avenida Central', 'central'],
  ['Rua do Carmo', 'carmo'], ['Rua da Escola', 'escola'], ['Rua do Forte', 'forte'],
  ['Rua da Boavista', 'boavista'], ['Rua do Mercado', 'mercado'],
]);

// Five-bit rows. Run-length rectangles can share rows, avoiding decal
// filtering, overlapping glyphs and per-tile canvas uploads.
const font = {
  A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30], C:[15,16,16,16,16,16,15],
  D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31], F:[31,16,16,30,16,16,16],
  G:[15,16,16,23,17,17,15], I:[14,4,4,4,4,4,14], J:[7,2,2,2,2,18,12],
  K:[17,18,20,24,20,18,17], L:[16,16,16,16,16,16,31], M:[17,27,21,21,17,17,17],
  N:[17,25,25,21,19,19,17], O:[14,17,17,17,17,17,14], P:[30,17,17,30,16,16,16],
  R:[30,17,17,30,20,18,17], S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4],
  U:[17,17,17,17,17,17,14], V:[17,17,17,17,10,10,4], 1:[4,12,4,4,4,4,14],
  3:[30,1,1,14,1,1,30], ' ':[0,0,0,0,0,0,0],
};

function inscription(m, name, y, z, ink, base) {
  const scale = 1.38 / (name.length * 6 - 1);
  let previous = new Map();
  const panels = [];
  for (let row = 0; row < 7; row++) {
    const next = new Map();
    const line = Array.from(name, ch => font[ch][row].toString(2).padStart(5, '0')).join('0');
    let panelsEnd = 0;
    for (const [run] of line.matchAll(/0+|1+/g)) {
      // Runs are emitted in order so their edges meet exactly.
      const start = panelsEnd;
      const end = start + run.length;
      const key = start + '/' + end + '/' + run[0];
      const rect = previous.get(key) ?? {start, end, row, color:run[0] === '1' ? ink : base};
      if (!previous.has(key)) panels.push(rect);
      rect.bottom = row + 1;
      next.set(key, rect);
      panelsEnd = end;
    }
    previous = next;
  }
  for (const rect of panels) {
    const x = -.69 + rect.start * scale, right = -.69 + rect.end * scale;
    const top = y + .105 - .03 * rect.row, bottom = y + .105 - .03 * rect.bottom;
    m.quad([x,bottom,z], [x,top,z], [right,top,z], [right,bottom,z], rect.color);
  }
}

function plate(name, material) {
  return (m, far) => {
    const post = material === 'post', stone = material === 'stone';
    const ink = post ? 0xf6f5e8 : stone ? 0x323331 : 0x12428a;
    const base = post ? 0x124881 : stone ? 0xcac1aa : 0xfffdf3;
    const y = post ? 2.396 : .22;
    if (post) m.cylinder(0, -.052, .017, 2.605, .046, .037, far ? 4 : 7, 0x39443f);
    m.box(0, y - .22, -.018, 1.62, .44, .076, stone ? 0x887f70 : ink);
    m.box(0, y - .193, -.058, 1.564, .386, .032, base);
    if (far) return;
    if (!post) {
      for (const x of [-.744, .744]) {
        m.box(x, y - .038, -.075, .068, .076, .012, ink);
        if (!stone) m.box(x, y - .017, -.081, .031, .034, .01, base);
      }
      for (const dy of [-.158, .144]) m.box(0, y + dy, -.075, 1.49, .014, .012, ink);
    }
    // Raised central tablet. Only the four side walls meet the lettered face.
    const corners = [[-.69,-.105],[-.69,.105],[.69,.105],[.69,-.105]];
    for (let i=0; i<4; i++) {
      const [x,a] = corners[i], [u,b] = corners[(i+1)%4];
      m.quad([x,y+a,-.09],[x,y+a,-.071],[u,y+b,-.071],[u,y+b,-.09],base);
    }
    inscription(m, name.toUpperCase(), y, -.09, ink, base);
  };
}

export const NAMEPLATES = {};
for (const [name,id] of FACADES) {
  const finish = ['palma','augusta','prata','ouro'].includes(id) ? 'tile' : 'stone';
  NAMEPLATES['wall-' + id] = plate(name, finish);
}
for (const [name,id] of FREESTANDING) NAMEPLATES['plate-' + id] = plate(name, 'post');

const iron = 0x223337, zinc = 0x879597, cream = 0xfff9e9, blue = 0x004a9e;
const glyphs = {
  A: '25755', D: '65556', E: '74647', F: '74644', I: '72227', L: '44447',
  O: '75557', P: '65644', R: '65655', S: '74217', U: '55557', V: '55552',
  X: '55255', '.': '00002', ' ': '00000',
};

export function streetPlate(text, dark) {
  const bg = dark ? 0x134177 : cream, ink = dark ? cream : 0x163976;
  return (m, far) => {
    const width = 1.54;
    m.cylinder(0, -.06, 0, 2.57, .047, .039, far ? 4 : 7, iron);
    m.box(0, 2.182, -.043, width + .05, .364, .075, ink);
    if (far) {
      m.box(0, 2.205, -.085, width, .318, .021, bg);
      return;
    }
    const step = (width - .1) / (text.length * 4 - 1);
    const line = (x, y, end, top, color) => {
      const z = -.093;
      m.quad([x,y,z], [x,top,z], [end,top,z], [end,y,z], color);
    };
    // Close the four edges against the steel backing. No overlapping
    // surface under the lettering or alpha-tested decals.
    const left = -width / 2;
    const edge = [[left, 2.207], [left, 2.525], [-left, 2.525], [-left, 2.207]];
    for (let i = 0; i < edge.length; i++) {
      const a = edge[i], b = edge[(i + 1) % edge.length];
      m.quad([...a,-.093], [...a,-.079], [...b,-.079], [...b,-.093], bg);
    }
    line(left, 2.207, -left, 2.274, bg);
    line(left, 2.454, -left, 2.525, bg);
    for (let row = 0; row < 5; row++) {
      const y = 2.418 - row * .036;
      let start = left;
      for (let i = 0; i < text.length; i++) {
        const mask = Number(glyphs[text[i]][row]);
        for (let bit = 0; bit < 3; bit++) {
          if (!(mask & (4 >> bit))) continue;
          const x = left + .05 + (4 * i + bit) * step;
          if (x > start + 1e-6) line(start, y, x, y + .036, bg);
          while (bit < 2 && mask & (2 >> bit)) bit++;
          start = left + .05 + (4 * i + bit + 1) * step;
          line(x, y, start, y + .036, ink);
        }
      }
      line(start, y, -left, y + .036, bg);
    }
  };
}

export const previous = {...NAMEPLATES, 'post-box':postBox, 'bus-shelter':busShelter,
  'plate-aliados':streetPlate('AV. DOS ALIADOS',true), 'plate-pio':streetPlate('RUA PIO XII',false),
  'plate-ferreiros':streetPlate('RUA DOS FERREIROS',false)};
