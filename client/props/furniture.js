import { COASTAL_MODELS } from './coastal-furniture.js';
import { RAIL_MODELS } from './rail-furniture.js';
import { mast, clock, spout } from './street-lighting.js';
import { EQUIPMENT } from './equipment.js';
import { WAYS, pedestrianHead } from './wayfinding.js';
import { SERVICES } from './street-services.js';
import { granite, meter, noEntry, rack, recycling, streetPlate } from './street-models.js';
import { NAMEPLATES } from './nameplates.js';
import { gardenBench, lisbonPost, grate, planter, drinkingFountain } from './garden-furniture.js';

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
  // Pair of cast trefoils and a gilded socket below the lantern.
  for(const x of [-.22,.22])m.solid(x,0,[[3.12,.033],[3.17,.071],[3.26,0]],4,[cast,BRASS]);
  m.cylinder(0,.224,0,.078,.164,.151,6,BRASS);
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

function modernLamp(m, f, detail = 0) {
  const zinc=0xb3bdc1;
  if (f) {
    m.beam([0, 0, 0], [0, 5.3, 0], .115, .06, 4, zinc);
    m.beam([0, 5.24, 0], [0, 5.69, -.61], .07, .044, 3, zinc);
    m.solid(0, -.8, [[5.59, 0], [5.62, .21, .38], [5.73, .19, .36], [5.77, 0]], 4, [LANTERN, ENAMEL, zinc], 0, LANTERN);
    return;
  }
  // The foot is buried. Keep the taper and the visible rim of the head
  // without a separate service hatch, collar or recessed lip.
  m.solid(0, 0, [[0, .14], [.42, .133], [.52, .092], [5.3, .054], [5.34, 0]],
    6, [0x879497, zinc, zinc, IRON]);
  m.beam([0, 5.25, 0], [0, 5.71, -.68], .068, .043, 5, zinc);
  m.solid(0, -.8, [[5.59, 0], [5.59, .138, .298], [5.63, .204, .38],
    [5.712, .204, .38], [5.77, 0]], 6, [LANTERN, LANTERN, ENAMEL, zinc], 0, LANTERN);
  if (detail) {
    m.box(0, .655, -.091, .083, .236, .023, IRON);
    m.solid(0, -.8, [[5.625, .207, .385], [5.650, .207, .385], [5.663, .199, .373]],
      detail === 2 ? 10 : 8, [IRON, zinc]);
  }
}

function wallLamp(m, f) {
  m.box(0, 2.43, 0, .185, .67, .11, IRON);
  m.beam([0, 2.95, 0], [0, 2.95, -.57], .048, .037, 4, IRON, true);
  if (!f) m.beam([0, 2.5, 0], [0, 2.95, -.48], .037, .031, 5, IRON);
  if (!f) m.cylinder(0, 2.83, -.48, .13, .04, .09, 6, BRASS);
  if(!f) {
    for(const y of [2.46,3.012])m.box(0,y,-.021,.239,.062,.124,BRASS);
    const arc=[[2.897,-.12],[2.841,-.215],[2.757,-.222],[2.689,-.147],[2.728,-.086],[2.775,-.113]];
    for(let i=1;i<arc.length;i++)m.beam([0,...arc[i-1]],[0,...arc[i]],.024,.024,4,IRON);
    m.beam([0,2.95,-.12],[0,2.884,-.12],.033,.024,4,IRON);
  }
  lantern(m, f, 0, 2.95, -.48);
}

function bench(m, f, detail = 0) {
  for (const x of [-.69, .69]) {
    m.box(x, 0, .018, .15, .41, .422, DARK_STONE);
    m.beam([x, .32, .115], [x, .915, .268], .047, .037, 4, IRON, true);
    if (!f) {
      m.box(x, .4, -.17, .045, .237, .05, IRON);
      m.box(x, .617, .011, .058, .048, .436, IRON);
    }
  }
  if (f) {
    m.box(0, .401, 0, 1.82, .061, .46, WOOD);
    m.box(0, .619, .228, 1.82, .28, .066, WOOD);
    return;
  }
  for (let i = 0; i < 4; i++) m.box(0, .4, -.177 + i * .118, 1.82, .062, .105, i % 2 ? 0x97502b : 0xba7541);
  for (let i = 0; i < 3; i++) m.box(0, .58 + i * .117, .158 + i * .03, 1.82, .101, .054, i===1 ? 0x97502b : 0xba7541);
  if (detail) for (const x of [-.69, .69]) {
    m.beam([x, .418, -.14], [x, .625, -.18], .026, .026, 4, IRON);
    m.beam([x, .625, -.18], [x, .625, .152], .033, .027, 5, IRON, true);
    if (detail === 2) for (let i = 0; i < 4; i++) {
      m.solid(x, -.177 + i * .118, [[.461, .015], [.465, .014], [.465, 0]], 5, [STEEL]);
    }
  }
}

function timetable(m, x, y, z) {
  m.box(x, y, z, .42, .64, .064, WHITE);
  m.box(x, y + .51, z-.033, .39, .105, .02, ENAMEL);
  m.box(x-.132, y + .063, z-.034, .024, .414, .021, RED);
  for (let i = 0; i < 4; i++) m.box(x + .024, y + .092 + i * .11, z-.032, .215, .024, .017, TILE_BLUE);
}

function busShelter(m, f, city = 'lisbon', detail = 0) {
  const porto = city === 'porto', regional = city === 'regional';
  const trim = porto ? 0x0086cc : regional ? 0x307357 : 0xffc900;
  const frame = porto ? 0x132d59 : regional ? 0x254638 : ENAMEL;
  m.box(0, -.048, .05, 3.55, .158, 1.42, DARK_STONE);
  for (const x of [-1.57, 1.57]) {
    m.box(x, .1, .6, .108, 2.34, .108, frame);
    m.box(x, .1, -.48, .086, 2.34, .086, frame);
  }
  m.box(0, .27, .60, 3.12, .72, .061, regional ? WOOD : frame);
  m.box(0, .98, .6, 3.11, .075, .077, trim);
  m.box(0, 2.38, 0, 3.52, .153, 1.47, frame);
  m.box(0, 2.52, 0, 3.58, .075, 1.5, trim);
  for (const x of [-.74, .74]) m.box(x, .103, .38, .1, .456, .29, IRON);
  m.box(0, .533, .32, 1.95, .079, .404, WOOD);
  m.box(1.211, 1.03, .60, .628, 1.372, .064, TILE_BLUE);
  if (f) return;
  timetable(m, 1.21, 1.269, .555);
  m.box(-1.57, .32, .06, .058, 1.92, 1.07, regional ? WOOD : GLASS);
  m.box(-1.57, 1.33, .06, .079, .096, 1.045, trim);
  m.box(-.521, 1.012, .6, .068, 1.39, .082, frame);
  m.box(.897, 1.014, .6, .068, 1.39, .082, frame);
  m.box(0, .792, .545, 1.95, .128, .065, WOOD);
  m.box(-1.02, 2.26, -.702, .944, .25, .101, WHITE);
  for (const x of [-1.324, -1.082, -.84]) m.box(x, 2.313, -.757, .168, .132, .026, frame);
  if (porto) {
    m.box(.935,2.24,-.719,1.27,.265,.123,frame);
    m.box(.935,2.322,-.792,1.098,.091,.032,WHITE);
  } else if (regional) {
    for (const x of [-1.57,1.57]) m.beam([x,1.92,.6],[x,2.413,-.19],.06,.06,4,WOOD);
  } else {
    m.box(.7,2.35,-.73,1.853,.163,.08,trim);
    m.box(.7,2.4,-.78,1.5,.047,.03,IRON);
  }
  if (detail) {
    m.box(0, 2.344, .59, 2.87, .036, .081, frame);
    m.box(0, 1.081, .596, 2.87, .026, .088, frame);
    if (!regional) {
      // Narrow seals and highlights sit against the existing tinted glass.
      m.solid(-1.57, .06, [[2.207, .036, .535], [2.223, .037, .536]], 4, [frame], Math.PI / 4);
      for (const sign of [-1, 1]) {
        m.box(-1.57 + sign * .031, 1.82, .058, .009, .023, .84, 0xb9cdd0);
        if (detail === 2) m.box(-1.57 + sign * .031, 1.67, -.007, .009, .013, .65, 0x91aaae);
      }
    }
  }
}

function colonnade(m, far) {
  const cast = 0x133c36;
  m.solid(0,0,[[-.04,0],[-.04,.257],[.206,.257],[.284,.182],[.925,.143],
    [1,.178],[1.112,.092],[2.784,.065],[2.907,.125],[2.95,0]],far?4:7,
    [IRON,IRON,BRASS,cast,cast,BRASS,cast,BRASS,IRON]);
  m.cylinder(0,2.885,0,.445,.069,.069,5,cast);
  lantern(m,far,0,3.297,0);
  for (const s of [-1,1]) {
    const x = s*.587;
    m.beam([0,2.887,0],[x,3.184,0],.057,.042,4,cast);
    m.cylinder(x,3.152,0,.175,.057,.085,4,cast);
    if (!far) m.beam([0,3.192,0],[x,3.18,0],.03,.024,4,BRASS);
    m.solid(x,0,[[3.29,0],[3.29,.127],[3.621,.218],[3.758,0]],4,[cast,LANTERN,cast],Math.PI/4,LANTERN);
  }
}

function tramStop(m, f) {
  m.cylinder(0, 0, 0, 2.71, .067, .048, f ? 4 : 7, ENAMEL);
  m.box(0, 2.08, 0, .524, .644, .116, OCHRE);
  m.box(0, 2.205, -.056, .374, .337, .048, IRON);
  m.box(0, 2.313, -.08, .307, .163, .026, WHITE);
  if (!f) {
    timetable(m, 0, 1.144, -.071);
    for (const x of [-.111, .111]) m.box(x, 2.236, -.083, .059, .044, .024, OCHRE);
    m.box(0, 2.298, -.092, .027, .194, .019, IRON);
    m.box(0, 2.577, -.063, .31, .05, .024, IRON);
  }
}

function fountain(m, f) {
  const s = f ? 6 : 12;
  m.solid(0, 0, [[-.08, 0], [-.08, 1.96], [0.15, 1.96], [0.2, 1.82], [0.49, 1.79],
    [0.59, 1.91], [0.67, 1.92], [0.67, 1.65], [0.47, 1.58], [0.47, 0]], s,
  [STONE, DARK_STONE, STONE, STONE, DARK_STONE, STONE, STONE, DARK_STONE, 0x278ba0]);
  m.cylinder(0, 0.44, 0, 0.86, 0.29, 0.16, s, STONE);
  m.solid(0, 0, [[1.14, 0], [1.19, 0.36], [1.32, 0.62], [1.41, 0.62], [1.41, 0]], s,
    [DARK_STONE, STONE, DARK_STONE, 0x278ba0]);
  m.solid(0,0,[[1.39,.141],[1.545,.083],[1.621,.159],[1.762,0]],f?4:7,[STONE,BRASS,STONE]);
  if(!f)for(let i=0;i<4;i++) {
    const a=i*Math.PI/2, at=(r,y)=>[Math.cos(a)*r,y,Math.sin(a)*r];
    m.beam(at(.55,1.389),at(.695,1.326),.034,.029,4,0x9fe5ec);
    m.beam(at(.695,1.326),at(.85,.467),.029,.021,4,0x72c6da);
  }
}

// Octagonal painted iron pavilion. The local -Z bay faces the customer.
function lisbonKiosk(m,far) {
  const green=0x104a39, trim=0xf5dfaa, dark=0x112f2d, copper=0x408170;
  const phase=Math.PI/8;
  if (far) {
    m.solid(0,0,[[-.105,0],[-.105,1.31],[1.09,1.31],[1.09,1.16],
      [2.28,1.16],[2.28,1.55],[2.54,1.55],[3.1,.48],[3.46,.48],[3.835,0]],8,
      [DARK_STONE,green,trim,dark,green,trim,green,copper,BRASS],phase);
    m.box(0,1.025,-1.207,1.281,.104,.489,WOOD);
    return;
  }
  m.solid(0,0,[[-.105,0],[-.105,1.415],[.114,1.415],[.19,1.285],
    [.977,1.285],[1.035,1.34],[1.097,1.26],[1.102,0]],8,
    [DARK_STONE,DARK_STONE,green,green,BRASS,trim,WOOD],phase);
  m.solid(0,0,[[2.245,0],[2.245,1.338],[2.414,1.338],[2.47,1.57],
    [2.562,1.57],[2.749,1.064],[3.092,.524],[3.19,.478],[3.19,0]],8,
    [dark,trim,green,BRASS,copper,green,copper,dark],phase);
  m.solid(0,0,[[3.16,0],[3.16,.41],[3.37,.41],[3.432,.506],[3.702,.089],[3.835,0]],8,
    [green,trim,BRASS,green,BRASS],phase);
  for(let i=0;i<8;i++) {
    const a=phase+i*Math.PI/4,b=a+Math.PI/4;
    const x=1.237*Math.cos(a),z=1.237*Math.sin(a);
    m.box(x,1.065,z,.092,1.211,.092,green);
    if((i>=2 && i<=4) || i===7 || i===0) {
      const u=1.237*Math.cos(b),v=1.237*Math.sin(b);
      m.quad([x,1.09,z],[x,2.27,z],[u,2.27,v],[u,1.09,v],dark);
    }
    // Narrow brass inlay on the lower face of each iron post.
    const tip=(d,y)=>[1.299*Math.cos(a+d),y,1.299*Math.sin(a+d)];
    m.quad(tip(-.017,2.11),tip(-.017,2.24),tip(.017,2.24),tip(.017,2.11),BRASS);
    const rib=(d,r,y)=>[r*Math.cos(a+d),y,r*Math.sin(a+d)];
    m.quad(rib(-.012,1.57,2.566),rib(-.012,.522,3.102),
      rib(.012,.522,3.102),rib(.012,1.57,2.566),trim);
  }
  m.box(0,1.025,-1.207,1.281,.104,.489,WOOD);
  m.box(0,1.115,.23,1.24,.583,.142,dark);
  for(const y of [.23,.855])m.box(0,y,-1.198,.871,.046,.024,trim);
  m.box(0,.378,-1.198,.578,.354,.024,trim);
  m.box(0,.416,-1.214,.499,.275,.024,green);
}

function kiosk(m, f) {
  const sides = 6;
  const phase = Math.PI / sides;
  m.solid(0, 0, [[0, 0], [0, 1.43], [0.16, 1.43], [0.24, 1.26], [1.06, 1.26],
    [2.28, 1.26], [2.56, 1.26], [2.56, 0]], sides,
  [STONE, DARK_STONE, STONE, 0x496a59, GLASS, 0x496a59, IRON], phase);
  m.solid(0, 0, [[2.52, 0], [2.52, 1.56], [2.64, 1.56], [2.8, 1.38], [3.25, 0.48],
    [3.43, 0.11], [3.53, 0]], sides, [IRON, 0x456754, 0x597c68, 0x496c5b, 0x597c68, IRON], phase);
  if (!f) {
    for (let i = 0; i < sides; i++) {
      const t = phase + i * Math.PI / 3;
      m.cylinder(Math.cos(t) * 1.26, 0.19, Math.sin(t) * 1.26, 2.39, 0.042, 0.047, 5, IRON);
    }
    m.box(0, 1.05, -1.11, 1.28, 0.105, 0.34, WOOD);
    m.box(0, 2.34, -1.116, 1.15, 0.13, 0.042, WHITE);
  }
}

function statue(m, f) {
  const bronze = 0x506557;
  m.box(0, 0, 0, 1.47, 0.18, 1.34, DARK_STONE);
  m.box(0, 0.18, 0, 1.15, 0.72, 1.01, STONE);
  m.box(0, 0.90, 0, 1.28, 0.15, 1.12, STONE);
  m.box(0, 0.38, -0.52, 0.69, 0.30, 0.028, bronze);
  m.beam([-0.16, 1.02, 0.04], [-0.09, 1.87, 0.03], 0.12, 0.16, f ? 4 : 7, bronze);
  m.beam([0.19, 1.06, -0.08], [0.08, 1.85, 0.06], 0.12, 0.14, f ? 4 : 7, bronze);
  m.solid(0, 0.04, [[1.72, 0.18], [1.94, 0.24, 0.15], [2.42, 0.31, 0.19],
    [2.58, 0.16], [2.66, 0.11]], f ? 4 : 7, [bronze]);
  m.crown(0.03, 2.79, 0.025, 0.15, 0.36, 0.16, f ? 4 : 6, [bronze]);
  m.beam([0.25, 2.38, 0.04], [0.43, 1.94, -0.07], 0.105, 0.075, 4, bronze);
  if (!f) {
    m.beam([-0.24, 2.38, 0.05], [-0.44, 2.15, -0.12], 0.11, 0.085, 5, bronze);
    m.beam([-0.44, 2.15, -0.12], [-0.44, 2.29, -0.36], 0.085, 0.065, 5, bronze);
    m.box(-0.42, 2.18, -0.39, 0.24, 0.13, 0.17, bronze);
  }
}

function trafficSignals(m, f) {
  if (f) {
    m.cylinder(0, 0, 0, 3.36, .083, .07, 4, STEEL);
    m.box(0, 2.14, -.16, .43, 1.19, .28, IRON);
    m.box(0, 2.97, -.3, .207, .207, .041, RED);
    return;
  }
  m.cylinder(0, 0, 0, 3.36, .083, .07, 6, STEEL);
  m.box(0, 2.127, -.093, .48, 1.22, .095, WHITE);
  m.box(0, 2.164, -.192, .411, 1.145, .225, 0x182122);
  const lens = [0x23423b, 0x5e4124, 0xec3125];
  for (let i = 0; i < 3; i++) {
    const y = 2.384 + i * .35;
    m.beam([0, y, -.294], [0, y, -.329], .118, .103, 10, lens[i], true);
    m.box(0, y + .105, -.392, .271, .032, .206, IRON);
    for (const x of [-.126, .126]) m.box(x, y-.025, -.363, .022, .139, .149, IRON);
  }
}

function bollard(m, f, detail = 0) {
  if (f) {
    m.solid(0, 0, [[0, 0], [0, .09], [.56, .065], [.64, .073], [.72, .083], [.78, 0]], 4, [IRON, IRON, WHITE, IRON, IRON]);
    return;
  }
  m.solid(0, 0, [[0, 0], [0, .099], [.085, .099], [.14, .073], [.56, .061], [.62, .061],
    [.65, .086], [.718, .086], [.765, .045], [.773, 0]], 7,
    [IRON, IRON, STEEL, 0x263937, WHITE, IRON, IRON, 0x476058, IRON]);
  if (detail) m.solid(0, 0, [[.758, .051], [.767, .051], [.776, .039], [.779, 0]],
    detail === 2 ? 10 : 8, [IRON, STEEL, 0x526962]);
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
    // White CTT monogram above the collection card.
    for (const y of [.975,1.043]) m.box(.089,y,-.283,.078,.018,.021,WHITE);
    m.box(.128,.975,-.283,.018,.086,.021,WHITE);
    for (const x of [0,-.093]) {
      m.box(x,1.042,-.283,.081,.019,.021,WHITE);
      m.box(x,.973,-.283,.02,.073,.021,WHITE);
    }
    m.box(0, .538, -.275, .061, .101, .042, BRASS);
  }
}

function wasteBasket(m, f, detail = 0) {
  if (f) {
    m.cylinder(0, 0, 0, .3, .068, .068, 4, IRON);
    m.solid(0, 0, [[.237, 0], [.237, .175], [.75, .22], [.845, .23], [.845, 0]], 5, [IRON, 0x276353, BRASS, IRON]);
    return;
  }
  m.cylinder(0, 0, .207, 1.016, .063, .048, 6, IRON);
  m.solid(0, 0, [[.237, 0], [.237, .164], [.298, .19], [.692, .215], [.749, .221],
    [.806, .236], [.848, .236], [.848, .188], [.644, .164], [.644, 0]], 10,
    [IRON, IRON, 0x276353, BRASS, IRON, IRON, STEEL, 0x192524, 0x101919]);
  m.box(0, .979, .034, .41, .054, .438, ENAMEL);
  for (const x of [-.082, 0, .082]) m.box(x, .349, -.187, .026, .267, .044, 0x173631);
  if (detail) {
    m.beam([-.15, .813, -.165], [-.15, .966, -.12], .028, .027, 4, IRON);
    m.beam([.15, .813, -.165], [.15, .966, -.12], .028, .027, 4, IRON);
    m.box(0, .542, -.209, .123, .111, .012, 0xd4c399);
    if (detail === 2) m.box(0, .582, -.217, .092, .021, .015, 0x59614c);
  }
}

function pharmacy(m, f) {
  m.box(0, 2.55, 0, 0.19, 0.43, 0.13, IRON);
  m.box(0, 2.72, -0.31, 0.09, 0.10, 0.65, IRON);
  m.box(0, 2.41, -0.66, 0.11, 0.7, 0.24, 0x23784e);
  m.box(0, 2.64, -0.66, 0.106, 0.24, 0.69, 0x23784e);
  if (!f) {
    for (const x of [-0.059, 0.059]) {
      m.box(x, 2.46, -0.66, 0.012, 0.60, 0.16, 0x68cf79);
      m.box(x, 2.68, -0.66, 0.012, 0.16, 0.59, 0x68cf79);
    }
  }
}

function fuel(m, f) {
  m.box(0, 0, 0, 6.8, 0.13, 3.9, DARK_STONE);
  for (const x of [-2.30, 0, 2.30]) {
    m.box(x, 0.1, 0, 0.23, 4.12, 0.26, WHITE);
    m.box(x + 0.43, 0.14, 0.15, 0.66, 1.42, 0.45, WHITE);
    if (!f) m.box(x + 0.43, 1.008, -0.09, 0.46, 0.38, 0.061, IRON);
  }
  m.box(0, 3.92, 0, 6.58, 0.28, 3.6, WHITE);
  m.box(0, 4.17, 0, 6.68, 0.17, 3.69, RED);
}

function lighthouse(m, f) {
  const s = f ? 6 : 10;
  m.solid(0, 0, [[0, 0], [0, 2.0], [0.48, 2], [0.55, 1.62], [3.5, 1.46],
    [5.45, 1.31], [8.9, 1.18], [9.02, 1.62], [9.28, 1.62], [9.38, 1.13],
    [9.55, 1.02], [10.93, 1.02], [11.03, 1.23], [11.75, 0.22], [11.88, 0]], s,
  [DARK_STONE, STONE, WHITE, WHITE, RED, WHITE, DARK_STONE, WHITE, WHITE, WHITE, GLASS, IRON, RED, RED]);
  m.box(0, 0.13, -1.72, 0.81, 1.87, 0.31, IRON);
  if (!f) {
    for (let i = 0; i < s; i++) {
      const t = i * Math.PI * 2 / s;
      const x = Math.cos(t);
      const z = Math.sin(t);
      m.beam([x * 1.52, 9.18, z * 1.52], [x * 1.52, 9.86, z * 1.52], 0.041, 0.041, 4, IRON);
      m.beam([x * 1.02, 9.50, z * 1.02], [x * 1.02, 10.99, z * 1.02], 0.041, 0.041, 4, IRON);
    }
    m.solid(0, 0, [[9.81, 1.51], [9.86, 1.51]], s, [IRON]);
  }
}

function windmill(m, f) {
  const s = f ? 6 : 11;
  m.solid(0, 0, [[0, 0], [0, 2.28], [0.27, 2.28], [0.39, 2.1], [4.1, 1.67],
    [4.23, 1.75], [4.39, 1.83], [5.79, 0.13], [5.92, 0]], s,
  [DARK_STONE, STONE, WHITE, WHITE, WHITE, STONE, 0x735747, 0x5c483e]);
  m.box(0, 0.10, -2.05, 0.71, 1.69, 0.31, TILE_BLUE);
  const hub = [0, 3.87, -2.55];
  m.beam([0, 3.87, -1.65], hub, 0.18, 0.18, f ? 4 : 7, WOOD, true);
  for (let arm = 0; arm < 4; arm++) {
    const angle = Math.PI * (arm / 2 + 0.18);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const head = [dx * 3.78, hub[1] + dy * 3.78, hub[2]];
    const corner = [dx * 2.63 + dy * 1.27, hub[1] + dy * 2.63 - dx * 1.27, hub[2]];
    const root = [dx * 0.72, hub[1] + dy * 0.72, hub[2]];
    m.beam(hub, head, 0.063, 0.033, 4, WOOD);
    m.tri(root, head, corner, WHITE);
    m.tri(root, corner, head, WHITE);
    if (!f) m.beam(head, corner, 0.034, 0.034, 4, WOOD);
  }
}

function viewpoint(m, f) {
  m.box(0, 0, 0.04, 3.9, 0.18, 0.45, STONE);
  for (const x of [-1.78, -0.61, 0.61, 1.78]) {
    m.box(x, 0.16, 0.04, 0.13, 0.95, 0.13, IRON);
    if (!f) m.cylinder(x, 1.06, 0.04, 0.1, 0.102, 0.052, 6, IRON);
  }
  m.box(0, 1.014, 0.04, 3.84, 0.078, 0.15, 0x254942);
  m.box(0, 0.284, 0.04, 3.62, 0.058, 0.074, IRON);
  if (!f) {
    for (const x of [-1.195, 0, 1.195]) {
      for (const offset of [-.36, -.18, 0, .18, .36]) {
        m.box(x + offset, .314, .066, .032, .723, .034, 0x36554e);
      }
      for (const side of [-1, 1]) {
        m.beam([x - .565, side > 0 ? .317 : 1.032, .04],
          [x + .565, side > 0 ? 1.032 : .317, .04], .031, .031, 4, IRON);
      }
      m.beam([x, .674, -.014], [x, .674, .094], .089, .089, 6, BRASS, true);
    }
  }
}

export const STREET_FURNITURE_DETAIL = {
  'bench': bench,
  'bollard': bollard,
  'waste-basket': wasteBasket,
  'tree-planter': planter,
  'lamp-modern': modernLamp,
  'bus-shelter': (m, f, detail) => busShelter(m, f, 'lisbon', detail),
  'bus-stcp': (m, f, detail) => busShelter(m, f, 'porto', detail),
  'bus-regional': (m, f, detail) => busShelter(m, f, 'regional', detail),
};

export const FURNITURE = {
  ...NAMEPLATES,
  ...SERVICES,
  'lamp-mast':mast, 'public-clock':clock, 'stone-spout':spout,
  ...COASTAL_MODELS,
  ...RAIL_MODELS,
  ...EQUIPMENT,
  ...WAYS,
  'crossing-signals': (m,f) => { trafficSignals(m,f); pedestrianHead(m,f); },
  'bus-stcp': (m,f) => busShelter(m,f,'porto'),
  'bus-regional': (m,f) => busShelter(m,f,'regional'),
  'lamp-colonnade': colonnade,
  'bench-garden': gardenBench,
  'lisbon-post': lisbonPost,
  'tree-grate': grate,
  'tree-planter': planter,
  'drinking-fountain': drinkingFountain,
  'no-entry': noEntry,
  'lamp-porto': (mesh, far) => ornate(mesh, far, true),
  'bollard-stone': granite,
  'parking-meter': meter,
  'bike-rack': rack,
  ecoponto: recycling,
  'plate-aliados': streetPlate('AV. DOS ALIADOS', true),
  'plate-pio': streetPlate('RUA PIO XII', false),
  'plate-ferreiros': streetPlate('RUA DOS FERREIROS', false),
  'lamp-ornate': ornate,
  'lamp-modern': modernLamp,
  'lamp-wall': wallLamp,
  bench,
  'bus-shelter': busShelter,
  'tram-stop': tramStop,
  fountain,
  kiosk,
  'lisbon-kiosk': lisbonKiosk,
  statue,
  'traffic-signals': trafficSignals,
  bollard,
  'post-box': postBox,
  'waste-basket': wasteBasket,
  'pharmacy-cross': pharmacy,
  fuel,
  lighthouse,
  windmill,
  viewpoint,
};
