import { beam } from './civic-geometry.js';

const pale = 0xfff6df, oak = 0x997044, skin = 0xca9671, ink = 0x252c31, steel = 0x42494e;
const cap = 0x565668, canvas = 0xe9a34e;

function dress(f, far) {
  const hems = [0x303636, 0xab3b3e, 0xefe9d1, 0x436972, 0xb44d4e, 0xf1eddb, 0x363943];
  const sides = far ? 5 : 10;
  for (let i = 0; i < hems.length; i++) {
    const y = .37 + i * .041, r = .271 - i * .006;
    beam(f, [0, y, 0], [0, y + .048, 0], r + .02, r, hems[i], sides, 0, .87);
  }
  beam(f, [0,.654,0], [0,.94,0], .242,.157,0x854453,sides,1,.88);
  beam(f, [0,.911,0], [0,1.314,-.045], .158,.184,0xffffff,sides,1,.74);
  beam(f, [0,1.35,-.054], [0,1.58,-.06],.08,.105,skin,sides);
  beam(f, [0,1.49,.008], [0,1.643,-.035],.132,.105,pale,sides);
  f.box(0,1.45,.099,.113,.17,.052,pale);
  for (const sign of [-1,1]) {
    f.box(.105 * sign,.207,0,.104,.414,.09,0x333139);
    f.box(.105 * sign,.045,-.055,.111,.087,.197,ink);
    beam(f, [.164*sign,1.267,-.051], [.258*sign,1.058,-.18],.091,.055,0xffffff,sides,1);
    beam(f, [.258*sign,1.058,-.18], [.18*sign,1.03,-.39],.057,.042,skin,sides);
  }
  f.box(0,1.015,-.415,.44,.061,.266,oak);
  for (const x of [-.135,0,.135]) f.box(x,1.055,-.42,.09,.04,.176,0x718694);
}

function rack(f, far) {
  for (const sign of [-1, 1]) for (const end of [-1, 1]) {
    const x = 1.94 * sign, z = .79 * end;
    f.box(x, .44, z, .093, .88, .093, oak);
    if (!far) beam(f, [x, .11, -.67 * end], [x, .83, z], .065, .065, 0x7d613d, 4);
  }
  for (const z of [-.89,.89]) f.box(0,.861,z,4.24,.088,.089,oak);
  for (const x of [-2.08,0,2.08]) f.box(x,.809,0,.07,.111,1.86,oak);
  f.box(0,.843,0,4.14,.033,1.742,0x9c947b);
  for (let row = 0; row < (far ? 4 : 7); row++) for (let i = 0; i < (far ? 6 : 12); i++) {
    const x = -1.93 + i * (far ? .66 : .328) + (row % 2) * .098;
    const z = -.71 + row * (far ? .43 : .227);
    const colour = (row + i) % 3 === 0 ? 0xb3bbb7 : 0x697e83;
    const tail=[x,.868,z-.096], head=[x+.024,.868,z+.097], top=[x+.018,.912,z+.034];
    const left=[x-.042,.868,z+.018], right=[x+.071,.868,z+.022];
    f.face([tail,top,right],colour); f.face([tail,left,top],colour);
    f.face([head,right,top],colour); f.face([head,top,left],colour);
    if (!far) f.face([tail,[x-.052,.869,z-.143],[x+.045,.869,z-.144]],0x536d78);
  }
}

function figure(f, role, far) {
  const sides = far ? 4 : 7, lean = role === 'hauler' ? -.175 : -.039;
  const hat = role === 'hauler', board = role === 'board';
  const coat = board ? ink : 0xffffff;
  for (const i of [-1, 1]) {
    const x = i * .105, end = [x, .067, .163 * i];
    beam(f, [x,.887,0], [x,.469,-.112*i], .098,.067,role === 'ice-person' ? 0x746666 : ink,sides);
    beam(f, [x,.469,-.112*i], end, .074,.046,ink,sides);
    f.box(x,.045,end[2]-.052,.116,.089,.215,0x332c28);
    const hand = [i*.28, hat ? 1.018 : 1.05, hat ? -.529 : board ? -.206 : -.234];
    beam(f, [i*.183,1.352,lean], [i*.233,1.143,lean-.076], .085,.065,coat,sides,1);
    beam(f, [i*.233,1.143,lean-.076], hand, .068,.043,coat,sides,1);
    f.box(...hand,.077,.081,.099,skin);
  }
  beam(f, [0,.86,0], [0,1.372,lean], .173,.204,coat,sides,1,.76);
  beam(f, [0,1.43,lean-.031], [0,1.616,lean-.05], .069,.104,skin,sides);
  beam(f, [0,1.583,lean-.022], [0,1.69,lean-.02], hat?.15:.108,.090,hat?cap:0x574432,sides);
  if (board) {
    beam(f, [.35,.988,-.94], [.37,.84,-.40], .045,.241,canvas,sides,0,.16);
    beam(f, [.37,.84,-.40], [.39,.67,.40], .241,.209,pale,sides,0,.16);
    beam(f, [.39,.67,.40], [.39,.64,.71], .209,.034,canvas,sides,0,.15);
    f.box(.437,.731,.28,.082,.084,.093,steel);
  } else if (role === 'ice-person') {
    beam(f, [.275,1.09,-.24], [.275,1.224,-.24], .014,.047,0xc3905e,5);
    f.box(.275,1.246,-.24,.09,.073,.082,pale);
  }
}

function tower(f, far) {
  const red = 0xaf443a;
  for (const x of [-.99,.99]) for (const z of [-.89,.89]) f.box(x,1.25,z,.13,2.5,.13,oak);
  f.box(0,1.69,0,2.24,.142,2.07,oak);
  f.box(0,2.145,.83,2.12,.86,.084,pale);
  f.box(0,2.665,0,2.53,.145,2.36,red);
  f.box(0,2.37,-.91,2.08,.14,.08,pale);
  for (const x of [-.99,.99]) {
    f.box(x,2.044,0,.087,.64,1.91,pale);
    beam(f, [.38*x,.04,1.89], [.38*x,1.69,1], .068,.068,oak,4);
  }
  for (let i = 0; i < (far ? 4 : 7); i++) {
    const t = i / (far ? 4 : 7);
    f.box(0,.13+t*1.52,1.83-t*.8,.897,.07,.159,oak);
  }
  f.box(0,2.04,-.985,.118,.465,.05,red);
  f.box(0,2.04,-.986,.535,.113,.05,red);
  flag(f, 1.16, 1.1);
}

function flag(f, x = 0, lift = 0) {
  f.box(x,1.29 + lift*.5,0,.046,2.58 + lift,.046,steel);
  f.box(x + .37,2.28+lift,.008,.73,.46,.038,0xe5b932,1);
}

function kiosk(f, far) {
  f.box(0,.62,.18,2.11,1.23,1.12,0x277875);
  f.box(0,1.24,-.143,2.27,.086,1.34,pale);
  for (const x of [-1,1]) f.box(x,1.72,.59,.071,.96,.071,steel);
  for (const x of [-1,1]) f.box(x,1.72,-.63,.071,.96,.071,steel);
  for (let i = 0; i < (far ? 3 : 7); i++) {
    const width = 2.45 / (far ? 3 : 7), x = -1.225 + (i+.5)*width;
    f.box(x,2.30,-.032,width,.151,1.74,i%2?pale:0xde8268);
  }
  f.box(.04,1.37,-.53,1.58,.17,.44,0x73a8ab);
  if (!far) for (const [i, colour] of [0xe3aa6b,0xcd6a84,0xebd2a7,0xa9c385].entries())
    f.box(-.5+i*.35,1.467,-.52,.255,.063,.237,colour);
}

function tractor(f, far) {
  const red = 0xa94435;
  f.box(0,.71,-.19,1.26,.317,2.98,steel);
  f.box(0,1.021,-.89,1.107,.488,1.48,red);
  f.box(0,1.047,-1.64,.86,.361,.081,ink);
  f.box(0,1.589,.28,1.18,1.03,1.19,0x7bafbc);
  f.box(0,2.127,.28,1.37,.112,1.43,red);
  f.box(0,.81,.95,1.36,.27,.249,red);
  f.box(.46,1.49,-1.16,.077,.64,.077,steel);
  for (const side of [-1,1]) for (const [z,r] of [[-1.11,.38],[.97,.63]]) {
    const x = (z > 0 ? .813 : .656) * side;
    beam(f, [x-.151,r,z],[x+.151,r,z],r,r,ink,far?6:11);
    beam(f, [x+side*.151,r,z],[x+side*.167,r,z],r*.53,r*.53,0xb9957b,far?5:9);
  }
  f.box(0,.54,1.47,.31,.16,.51,steel);
}

function net(f, far) {
  const green = 0x3e6e62;
  for (let i = 0; i < (far ? 4 : 9); i++) {
    const v = (i / (far ? 3 : 8) - .5) * 2.1;
    beam(f, [v*.37,.028,-2.16], [v,.038,2.03], .017,.016,green,3);
  }
  for (let i = 0; i < (far ? 5 : 13); i++) {
    const t = i / (far ? 4 : 12), w = .39 + .66*t, z = -2.02 + t*4.08;
    f.box(0,.038,z,2*w,.02,.034,green);
    if (!far && i%2===0) for (const s of [-1,1]) f.box(s*w,.062,z,.095,.082,.082,0xd38741);
  }
}

export function coastGeometry(f, model) {
  const [role, lod] = model.slice(6).split('@'), far = lod === 'far';
  if (role === 'rack') rack(f, far);
  else if (role === 'skirts') dress(f, far);
  else if (role === 'tower') tower(f, far);
  else if (role === 'flag') flag(f);
  else if (role === 'ice-kiosk') kiosk(f, far);
  else if (role === 'tractor') tractor(f, far);
  else if (role === 'net') net(f, far);
  else if (role === 'tow-rope') f.box(0,0,0,.044,.044,1,0xb18a54);
  else if (role === 'ride') {
    figure(f, 'walk', true);
    for (const z of [-.597,.597]) beam(f, [-.029,.30,z], [.029,.30,z], .297,.297,ink,6);
    beam(f, [0,.27,-.63], [0,.61,.09], .025,.026,steel,4);
    beam(f, [0,.61,.09], [0,.277,.6], .024,.027,steel,4);
  } else figure(f, role, far);
  return f.geometry();
}
