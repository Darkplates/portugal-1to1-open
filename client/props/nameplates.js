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
  '\u00cd':[2,4,14,4,4,4,14],
  '\u00c1':[2,4,14,17,31,17,17],
  '\u00c2':[4,10,14,17,31,17,17], '/':[1,1,2,4,8,16,16],
  A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30], C:[15,16,16,16,16,16,15],
  D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31], F:[31,16,16,30,16,16,16],
  H:[17,17,17,31,17,17,17], G:[15,16,16,23,17,17,15], I:[14,4,4,4,4,4,14], J:[7,2,2,2,2,18,12],
  K:[17,18,20,24,20,18,17], L:[16,16,16,16,16,16,31], M:[17,27,21,21,17,17,17],
  N:[17,25,25,21,19,19,17], O:[14,17,17,17,17,17,14], P:[30,17,17,30,16,16,16],
  R:[30,17,17,30,20,18,17], S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4],
  X:[17,17,10,4,10,17,17], U:[17,17,17,17,17,17,14], V:[17,17,17,17,10,10,4], 1:[4,12,4,4,4,4,14],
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
    const y = post ? 1.65 : .15;
    if (post) m.cylinder(0, -.052, 0, 1.58, .039, .031, far ? 4 : 7, 0x39443f);
    m.box(0, y - .15, post ? 0 : -.006, .88, .30, .052, stone ? 0x887f70 : ink);
    m.box(0, y - .134, post ? 0 : -.036, .846, .268, post ? .068 : .018, base);
    if (far) return;
    if (!post) {
      for (const x of [-.395, .395]) {
        m.box(x,y-.024,-.046,.034,.048,.009,ink);
        if (!stone) m.box(x,y-.011,-.051,.016,.022,.008,base);
      }
      for (const dy of [-.113, .102]) m.box(0,y+dy,-.046,.80,.011,.009,ink);
    }
    inscription(m,name.toUpperCase(),y,ink,post,.73,.122,0,post ? .040 : .051);
  };
}

// Names with a post fallback can also be attached to a verified address.
export const POST_NAMES = new Map([...FREESTANDING, ['Avenida dos Aliados','aliados'],
  ['Rua Pio XII','pio'], ['Rua dos Ferreiros','ferreiros']]);
export const NAMEPLATES = {};
for (const [name,id] of POST_NAMES) {
  NAMEPLATES['wall-'+id] = plate(name, id === 'aliados' ? 'stone' : 'tile');
}
for (const [name,id] of FACADES) {
  const finish = ['palma','augusta','prata','ouro'].includes(id) ? 'tile' : 'stone';
  NAMEPLATES['wall-' + id] = plate(name, finish);
}
for (const [name,id] of FREESTANDING) NAMEPLATES['plate-' + id] = plate(name, 'post');
