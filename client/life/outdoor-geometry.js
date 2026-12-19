// All models use metres. -Z is forward and Y=0 is the support plane.
const HOOF = 0x29251f, WHITE = 0xe7e1d3, BLACK = 0x282525;
export const ANIMAL_MODELS = ['Holstein', 'sheep', 'black pig', 'bull', 'Lusitano', 'Barrosa'];
export const BEACH_MODELS = ['parasol', 'striped tent', 'beach flag', 'sunbed', 'towel', 'swimmer', 'canopy'];

// A closed loft with tapered ends. Colours can vary by triangle around each ring.
function loft(f, sections, sides, paint, pivot, joint = 0) {
  const rings = sections.map(([z, y, w, h]) => Array.from({ length: sides }, (_, i) => {
    const theta = (i + .5) * 2 * Math.PI / sides;
    return [w * Math.cos(theta), y + h * Math.sin(theta), z];
  }));
  const face = (points, j, i) => f.face(points, typeof paint === 'function' ? paint(j, i) : paint, 0, 0, pivot, joint);
  face(rings[0].slice().reverse(), 0, 0);
  face(rings.at(-1), rings.length - 1, 0);
  for (let j = 1; j < rings.length; j++) for (let i = 0; i < sides; i++) {
    const k = (i + 1) % sides, a = rings[j - 1], b = rings[j];
    face([a[i], a[k], b[k], b[i]], j, i);
  }
}

function stem(f, from, to, start, end, sides, color, pivot, joint = 0) {
  const [x, y, z] = from, [xx, yy, zz] = to;
  const length = Math.hypot(yy - y, zz - z) || 1;
  const dy = (yy - y) / length, dz = (zz - z) / length;
  const ring = ([x, y, z], r) => Array.from({ length: sides }, (_, i) => {
    const t = (i + .5) * Math.PI * 2 / sides;
    return [x + Math.cos(t) * r, y + Math.sin(t) * dz * r, z - Math.sin(t) * dy * r];
  });
  const a = ring(from, start), b = ring(to, end);
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    f.face([a[i], a[next], b[next], b[i]], color, 0, 0, pivot, joint);
  }
  f.face(b, color, 0, 0, pivot, joint);
}

const breeds = [
  // body centre, end centres, half-length/width/depth, shoulder joint, muzzle, palette
  { y: 1.10, length: 1.02, w: .34, depth: .39, pivot: [0, 1.34, -.66],
    muzzle: [-1.57, 1.07, .16, .15], coat: WHITE, head: BLACK, nose: 0x9a7771 },
  { y: .60, length: .58, w: .24, depth: .28, pivot: [0, .74, -.33],
    muzzle: [-.85, .56, .10, .088], coat: 0xcac0a6, head: 0x6f6556, nose: HOOF },
  { y: .47, length: .61, w: .24, depth: .26, pivot: [0, .51, -.34],
    muzzle: [-.95, .34, .095, .09], coat: 0x3c302c, head: 0x483633, nose: 0x795b54 },
  { y: 1.13, length: 1.02, w: .41, depth: .43, pivot: [0, 1.36, -.66],
    muzzle: [-1.55, 1.10, .19, .16], coat: 0x302722, head: BLACK, nose: 0x24211f },
  { y: 1.23, length: 1.05, w: .31, depth: .34, pivot: [0, 1.48, -.54],
    muzzle: [-1.52, 1.22, .116, .14], coat: 0xa39b88, head: 0xada595, nose: 0x635b51 },
];

breeds.push({ ...breeds[0], coat: 0xad592c, head: 0x71351b, nose: 0x31221b });

export function animalGeometry(f, kind, far, card) {
  if (card) return animalCard(f,breeds[kind],kind);
  const { y, length, w, depth, pivot, muzzle: [z, my, mw, mh], coat, head, nose } = breeds[kind];
  const [,, shoulder] = pivot;
  const nod = kind === 2 ? .39 : 1;
  const spotted = (ring, side) => kind === 0 && ((ring === 1 && [0, 1, 6].includes(side)) ||
    (ring === 2 && [0, 1, 3, 4, 6].includes(side)) || (ring === 3 && [2, 3, 4, 5].includes(side))) ? BLACK : coat;
  if (far) {
    loft(f, [[-length, y, w * .78, depth * .77], [0, y, w, depth],
      [length, y, w * .72, depth * .76]], 4, spotted);
    loft(f, [[z, my, mw, mh], [shoulder, pivot[1], w * .64, depth * .62]], 4, head, pivot, nod);
    for (const x of [-w * .68, w * .68]) for (const lz of [-length * .7, length * .71]) {
      stem(f, [x, 0, lz], [x, y, lz], w * .14, w * .20, 3, kind === 0 ? WHITE : coat);
    }
    return f.geometry();
  }
  loft(f, [[-length, y + depth * .11, w * .61, depth * .71],
    [-length * .57, y + depth * .04, w * .93, depth],
    [length * .41, y, w, depth * .96], [length, y + depth * .17, w * .65, depth * .65]], 8, spotted);
  const neckTop = kind === 4 ? .35 : kind === 3 ? .15 : .04;
  loft(f, [[z + .19, my + .12 + neckTop, mw * .90, mh * 1.04],
    [z * .38 + shoulder * .62, pivot[1] + neckTop * .46, w * .62, depth * .52],
    [shoulder + .14, y + depth * .29, w * .77, depth * .72]], 6,
  kind === 4 ? (ring, side) => side === 1 || side === 2 ? HOOF : head : head, pivot, nod);
  loft(f, [[z, my, mw * .66, mh * .67], [z + .18, my + .07 + neckTop * .6, mw, mh],
    [z + .38, my + .12 + neckTop, mw * .92, mh * .99]], 6, (ring) => ring < 2 ? nose : head, pivot, nod);
  for (const side of [-1, 1]) {
    const earHeight = kind === 4 ? .22 : kind === 2 ? .14 : .035;
    stem(f, [side * (mw + (kind === 4 ? .03 : .155)), my + neckTop + .21 + earHeight, z + .37],
      [side * mw * .64, my + neckTop + .20, z + .32], .009, .049, 4, head, pivot, nod);
    const eye = [side * mw * .94, my + neckTop * .66 + .11, z + .21];
    const eyeFace = [eye, [eye[0], eye[1] + .029, eye[2] + .018], [eye[0], eye[1] - .007, eye[2] + .034]];
    f.face(side === 1 ? eyeFace : eyeFace.reverse(), BLACK, 0, 0, pivot, nod);
    if (kind === 5) {
      // Swept ivory horns with darker tips, attached to the head joint.
      const bend=[side*.48,my+.42,z+.25];
      stem(f,bend,[side*.10,my+.205,z+.32],.042,.078,5,0xe9d3a1,pivot,1);
      stem(f,[side*.53,my+.69,z+.18],bend,.009,.045,4,0x684733,pivot,1);
    }
    if (kind === 3) stem(f, [side * (mw + .31), my + .51, z + .31],
      [side * mw * .62, my + .27, z + .36], .012, .064, 5, 0xcac2a8, pivot, 1);
    for (const lz of [-length * .66, length * .71]) {
      const x = side * w * .69, bent = lz > 0 ? .09 : -.02;
      const footZ = lz - bent * .42;
      stem(f, [x, y * .43, lz + bent], [x, y, lz], w * .19, w * .36, 5, coat);
      stem(f, [x, .045, footZ], [x, y * .43, lz + bent], w * .15, w * .21, 5, kind === 0 ? WHITE : head);
      stem(f, [x, 0, footZ - .025], [x, .085, footZ], w * .21, w * .19, 5, HOOF);
    }
  }
  stem(f, [0, kind === 4 ? .53 : y - .20, length + (kind === 2 ? .21 : .17)],
    [0, y + depth * .40, length * .90], kind === 4 ? .055 : .025, kind === 4 ? .104 : .05, 5, head);
  if (kind === 0) loft(f, [[.38, .79, .13, .09], [.71, .76, .12, .09]], 6, 0xb48c84);
  return f.geometry();
}

function doubleFace(f, pts, paint, tint = 0) {
  f.face(pts, paint, tint);
  f.face(pts.slice().reverse(), paint, tint);
}

function bather(f, far, reading = false) {
  f.box(.29, .016, .38, .69, .03, 1.82, 0xf1dfd0, 1);
  const skin = 0xbf845f;
  if (far) {
    f.box(.30, .11, .38, .38, .14, 1.46, skin);
    f.box(.30, .19, -.36, .21, .19, .24, skin);
    return;
  }
  const x = .30;
  if (reading) {
    // The alternate reader uses the same towel footprint and triangle allowance.
    const limb=(a,b,r,t,color)=>stem(f,a,b,r,t,4,color);
    limb([x,.129,.15],[x,.586,.038],.159,.205,0x328693);
    limb([x,.568,.073],[x,.801,.128],.102,.139,skin);
    limb([x,.768,.119],[x,.876,.082],.149,.104,0x633922);
    for(const s of [-1,1]){
      const u=x+.09*s,v=x+.174*s;
      limb([u,.116,.169],[u,.329,.59],.093,.079,0x24476d);
      limb([u,.084,.994],[u,.329,.59],.052,.071,skin);
      limb([v,.371,.097],[v,.573,.045],.049,.066,skin);
      limb([v,.371,.097],[v,.528,.343],.051,.039,skin);
    }
    f.box(x,.548,.359,.326,.032,.205,0xfff0cf);
    f.box(x,.813,.235,.293,.024,.135,0xdf7729);
    return;
  }
  // Reclining torso, knees and bare arms, in swimwear on the towel.
  const bar = (from, to, a, b, color) => stem(f, from, to, a, b, 5, color);
  bar([x, .16, -.25], [x, .15, .24], .165, .143, skin);
  bar([x, .12, .41], [x, .15, .20], .135, .151, 0x3d6471);
  bar([x, .17, -.42], [x, .19, -.22], .09, .11, skin);
  bar([x, .185, -.49], [x, .195, -.38], .077, .103, 0x514132);
  for (const side of [-1, 1]) {
    const a = x + side * .084, b = x + side * .20;
    bar([a, .09, 1.06], [a, .165, .72], .04, .061, skin);
    bar([a, .165, .72], [a, .14, .36], .063, .085, skin);
    bar([b + side * .062, .08, .27], [b + side * .05, .115, .01], .032, .046, skin);
    bar([b + side * .05, .115, .01], [b * .87 + x * .13, .16, -.17], .045, .052, skin);
  }
}

export function beachGeometry(f, kind, far, reading) {
  if (kind === 6) {
    // Four upper panels, a narrow support and a reclining silhouette.
    const rim = [[1.14, 1.56, 0], [0, 1.56, -1.14], [-1.14, 1.56, 0], [0, 1.56, 1.14]];
    for (let i = 0; i < 4; i++) f.face([[0, 2.03, 0], rim[i], rim[(i + 1) % 4]], 0xfffdf1, i === 1 ? .35 : 1);
    doubleFace(f, [[-.04, 0, 0], [.04, 0, 0], [0, 2, 0]], 0xd7c6a9);
    f.face([[.14, .14, -.45], [.14, .14, 1.16], [.52, .14, 1.16], [.52, .14, -.45]], 0xb77854);
  } else if (kind === 5) {
    // Water-relative shoulders and head. The submerged part is omitted.
    if (far) {
      loft(f, [[-.14, .19, .12, .17], [.14, .19, .12, .17]], 4, 0xb07552);
    } else {
      loft(f, [[-.13, .02, .13, .1], [0, .02, .25, .13], [.13, .02, .13, .1]], 6, 0xbd805c);
      stem(f, [0, .09, 0], [0, .32, 0], .103, .12, 7, 0xca906d);
      // One recovering arm and the opposite hand breaking the surface.
      stem(f,[.19,.084,0],[.32,.259,.15],.076,.058,5,0xbf845f);
      stem(f,[.32,.259,.15],[.28,.074,-.197],.06,.042,5,0xbf845f);
      stem(f,[-.17,.071,0],[-.194,.036,-.32],.065,.047,5,0xbf845f);
      for(const s of [-1,1]){
        f.face([[.25*s,.046,-.25],[.47*s,.058,.27],[.26*s,.048,.22]],0xfafbec);
        f.face([[.26*s,.048,.22],[.47*s,.058,.27],[.25*s,.046,-.25]],0xfafbec);
      }
      stem(f, [0, .29, 0], [0, .39, 0], .126, .073, 7, 0x4c3127);
    }
  } else if (kind === 4) {
    bather(f, far);
  } else if (kind === 0 || kind === 3) {
    const sides = far ? 6 : 8;
    const ring = Array.from({ length: sides }, (_, i) => {
      const angle = -i / sides * 2 * Math.PI;
      return [Math.cos(angle) * 1.04, 1.57, Math.sin(angle) * 1.04 - .25];
    });
    for (let i = 0; i < sides; i++) {
      const a = ring[i], b = ring[(i + 1) % sides];
      doubleFace(f, [[0, 2.03, -.25], a, b], 0xfffff1, i % 4 === 1 ? 0 : 1);
      if (!far) doubleFace(f, [a, [a[0], a[1] - .077, a[2]], [b[0], b[1] - .077, b[2]], b], 0xe9e0ca, 1);
    }
    stem(f, [0, 0, -.25], [0, 2.06, -.25], .024, .023, far ? 3 : 5, 0xe2d6c1);
    if (kind === 3) {
      f.box(.29, .265, .38, .76, .07, 1.92, WHITE);
      if (!far) for (const z of [-.35, 1.1]) f.box(.29, .12, z, .67, .24, .056, WHITE);
      const first = f.points.length;
      bather(f, far);
      for (let i = first + 1; i < f.points.length; i += 3) f.points[i] += .3;
    } else bather(f, far, reading);
  } else if (kind === 1) {
    // Narrow, strongly coloured canvas stripes over an off-white ground.
    const palette = [0xfff3db, 0xffffff], stripes = far ? 4 : 8;
    for (let i = 0; i < stripes; i++) {
      const a = (i / stripes - .5) * 1.8, b = ((i + 1) / stripes - .5) * 1.8;
      const paint = palette[i % 2], tint = i % 2 ? .86 : 0;
      doubleFace(f, [[a, 1.62, -1.03], [b, 1.62, -1.03], [b, 2.00, 0], [a, 2.00, 0]], paint, tint);
      doubleFace(f, [[a, 2.00, 0], [b, 2.00, 0], [b, 1.62, 1.03], [a, 1.62, 1.03]], paint, tint);
      doubleFace(f, [[a, .13, 1.03], [a, 1.62, 1.03], [b, 1.62, 1.03], [b, .13, 1.03]], paint, tint);
    }
    doubleFace(f, [[-.90,.13,1.03],[-.90,1.62,1.03],[-.90,2,0],[-.90,1.62,-1.03],[-.90,.13,-1.03]], 0xfff3db, .36);
    if (!far) for (const x of [-.88, .88]) for (const z of [-1.0, 1.0]) f.box(x, .82, z, .044, 1.64, .04, 0xf2eed9, .8);
  } else {
    stem(f, [0, 0, 0], [0, 3.9, 0], .044, .026, 5, 0xe3e1d3);
    for (let i = 0; i < 4; i++) {
      const a = i * .29, b = a + .29;
      const wave = x => Math.sin(x * 7) * .10;
      doubleFace(f, [[a, 3.80, wave(a)], [b, 3.80 - b * .08, wave(b)],
        [b, 3.12 + b * .05, wave(b)], [a, 3.12, wave(a)]], 0x278338);
    }
  }
  return f.geometry();
}

// Opaque crossed silhouettes keep a body, a head and separated legs for
// grazing animals seen edge-on. The back faces reverse the winding.
function animalCard(f,{y,length:l,w,depth:d,muzzle:[z,my],coat,head},kind) {
  const panel=(a,b,c,e,color)=>doubleFace(f,[a,b,c,e],color);
  const mid=kind===0?BLACK:coat;
  for(const [x,b] of [[w,0],[0,l]]) {
    if (!x && kind===0) {
      for (const [a,c,color] of [[-b,-.58,mid],[-.58,.22,coat],[.22,b,mid]])
        panel([0,y-d,a],[0,y-d,c],[0,y+d,c],[0,y+d,a],color);
    } else panel([-x,y-d,-b],[x,y-d,b],[x,y+d,b],[-x,y+d,-b],coat);
    for(const s of [-1,1]) {
      const t=s*.74,u=s*.49;
      panel([x*t,0,b*t],[x*u,0,b*u],[x*u,y,b*u],[x*t,y,b*t],coat);
    }
  }
  panel([0,my-d*.44,z],[0,y,-l*.66],[0,y+d,-l*.66],[0,my+d*.6,z],head);
  return f.geometry();
}

export function birdGeometry(f,name,far) {
  const dove=name==='pigeon';
  const ash=0x697587, ink=0x223043, pearl=0xf9fcff;
  if(far && dove) {
    doubleFace(f,[[0,.03,-.12],[0,.3,-.17],[0,.17,.22]],ink);
    doubleFace(f,[[-.1,.05,0],[.1,.05,0],[0,.28,0]],ash);
  } else if(far) {
    doubleFace(f,[[-.81,.1,.1],[0,0,-.13],[.81,.1,.1],[0,0,.24]],pearl);
    doubleFace(f,[[-.8,.14,0],[.8,.14,0],[0,-.08,0]],ash);
  } else if(dove) {
    loft(f,[[-.13,.14,.05,.076],[-.014,.125,.095,.089],[.14,.136,.04,.05]],6,
      (j,i)=>i===1 || j===1?ink:ash);
    stem(f,[0,.15,-.079],[0,.255,-.125],.066,.045,6,0x235758);
    loft(f,[[-.191,.264,.021,.022],[-.143,.267,.056,.055],[-.096,.263,.035,.038]],6,ink);
    f.box(0,.256,-.201,.021,.018,.039,0xbfa283);
    f.box(0,.132,.169,.087,.021,.138,ink);
    for(const s of [-1,1]){
      f.box(s*.035,.039,0,.012,.08,.016,0xb85b53);
      f.box(s*.035,.01,-.011,.019,.016,.046,0xb85b53);
      for(const z of [.026,.069]) f.box(s*(.087-z*.28),.136,z,.014,.084,.013,ink);
    }
  } else {
    loft(f,[[-.353,.04,.054,.056],[-.08,0,.106,.102],[.32,.014,.042,.033]],5,pearl);
    f.box(0,.032,-.39,.033,.031,.104,0xe89c24);
    const bend=name==='gullUp'?.31:name==='gullDown'?-.24:.06;
    for(const s of [-1,1]){
      const root=[0,.043,-.19],elbow=[s*.39,.105+bend*.48,-.186],
        wrist=[s*.625,.056+bend,.005],tip=[s*.814,bend,.198],
        back=[s*.54,.047+bend,.11],arm=[s*.36,.085+bend*.48,.105];
      doubleFace(f,[root,elbow,arm,[0,.035,.16]],0xd7e2ee);
      doubleFace(f,[elbow,wrist,back,arm],0xb8c9da);
      doubleFace(f,[wrist,tip,back],ink);
      doubleFace(f,[[0,.013,.12],[s*.14,.041,.392],[0,.028,.423]],pearl);
    }
  }
  return f.geometry();
}
