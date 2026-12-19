// Frozen plate meshes for the R6 pixel comparison.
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
  '\u00c2':[4,10,14,17,31,17,17], '/':[1,1,2,4,8,16,16],
  A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30], C:[15,16,16,16,16,16,15],
  D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31], F:[31,16,16,30,16,16,16],
  H:[17,17,17,31,17,17,17], G:[15,16,16,23,17,17,15], I:[14,4,4,4,4,4,14], J:[7,2,2,2,2,18,12],
  K:[17,18,20,24,20,18,17], L:[16,16,16,16,16,16,31], M:[17,27,21,21,17,17,17],
  N:[17,25,25,21,19,19,17], O:[14,17,17,17,17,17,14], P:[30,17,17,30,16,16,16],
  R:[30,17,17,30,20,18,17], S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4],
  U:[17,17,17,17,17,17,14], V:[17,17,17,17,10,10,4], 1:[4,12,4,4,4,4,14],
  3:[30,1,1,14,1,1,30], ' ':[0,0,0,0,0,0,0],
};

// A viewer at -Z sees local -X to their right. Reverse X and winding
// together. The outward +Z face reads in increasing local X.
export function plateInk(m, left, right, bottom, top, depth, ink, double) {
  m.quad([-left,bottom,-depth], [-right,bottom,-depth], [-right,top,-depth], [-left,top,-depth], ink);
  if (double) m.quad([left,bottom,depth], [right,bottom,depth], [right,top,depth], [left,top,depth], ink);
}

export function inscription(m, name, y, ink, post, width=1.38, height=.21, centre=0, depth=post ? .056 : .081) {
  const scale = width / (name.length * 6 - 1);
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
      if (run[0] === '0') { panelsEnd = end; continue; }
      const key = start + '/' + end;
      const rect = previous.get(key) ?? {start, end, row};
      if (!previous.has(key)) panels.push(rect);
      rect.bottom = row + 1;
      next.set(key, rect);
      panelsEnd = end;
    }
    previous = next;
  }
  for (const rect of panels) {
    const x = centre - width/2 + rect.start * scale, right = centre - width/2 + rect.end * scale;
    const top = y + height/2 - height/7 * rect.row, bottom = y + height/2 - height/7 * rect.bottom;
    plateInk(m, x, right, bottom, top, depth, ink, post);
  }
}

function plate(name, material) {
  return (m, far) => {
    const post = material === 'post', stone = material === 'stone';
    const ink = post ? 0xf6f5e8 : stone ? 0x323331 : 0x12428a;
    const base = post ? 0x124881 : stone ? 0xcac1aa : 0xfffdf3;
    const y = post ? 2.396 : .22;
    if (post) m.cylinder(0, -.052, 0, 2.25, .046, .037, far ? 4 : 7, 0x39443f);
    m.box(0, y - .22, post ? 0 : -.018, 1.62, .44, .076, stone ? 0x887f70 : ink);
    m.box(0, y - .193, post ? 0 : -.058, 1.564, .386, post ? .10 : .032, base);
    if (far) return;
    if (!post) {
      for (const x of [-.744, .744]) {
        m.box(x, y - .038, -.075, .068, .076, .012, ink);
        if (!stone) m.box(x, y - .017, -.081, .031, .034, .01, base);
      }
      for (const dy of [-.158, .144]) m.box(0, y + dy, -.075, 1.49, .014, .012, ink);
    }
    inscription(m, name.toUpperCase(), y, ink, post);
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
    m.cylinder(0, -.06, 0, 2.26, .047, .039, far ? 4 : 7, iron);
    m.box(0, 2.182, 0, width + .05, .364, .075, ink);
    m.box(0, 2.207, 0, width, .318, .096, bg);
    if (far) return;
    const step = (width - .1) / (text.length * 4 - 1);
    for (let row = 0; row < 5; row++) {
      const y = 2.418 - row * .036;
      for (let i = 0; i < text.length; i++) {
        const mask = Number(glyphs[text[i]][row]);
        for (let bit = 0; bit < 3; bit++) {
          if (!(mask & (4 >> bit))) continue;
          const x = -.72 + (4 * i + bit) * step;
          while (bit < 2 && mask & (2 >> bit)) bit++;
          const right = -.72 + (4 * i + bit + 1) * step;
          plateInk(m, x, right, y, y + .036, .054, ink, true);
        }
      }
    }
  };
}

export const r5 = {...NAMEPLATES,
  'plate-aliados':streetPlate('AV. DOS ALIADOS',true), 'plate-pio':streetPlate('RUA PIO XII',false),
  'plate-ferreiros':streetPlate('RUA DOS FERREIROS',false)};
