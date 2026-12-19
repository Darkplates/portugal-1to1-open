import { piece } from './batches.js';
import { dimDisplay } from './trading.js';

const brass = 0xc49b56, iron = 0x253635, stone = 0x948e83, cream = 0xf3e7cd;
const rad = Math.PI / 2;

function display(shop, x, h, w, side, color, box) {
  if (shop === 'apothecary' || shop === 'haberdashery') {
    const jars = shop === 'apothecary';
    for (const row of [0,1]) {
      const y = h*(.28+row*.21);
      box(x,y,.04,w*.27,.039,.05,0x563925);
      for (const i of [-1,0,1]) {
        const px = x+i*w*.081, height = jars ? .174+.055*(i===0) : .123;
        const tint = jars ? (i ? 0x975122 : 0x326954) :
          [0x93424a,0xd8bc76,0x3c7883,0x64446a][1+i*side+row];
        box(px,y+.02+height/2,.046,w*.053,height,.054,tint);
        box(px,y+.033+height,.046,w*(jars ? .04 : .067),.026,.061,jars ? brass : cream);
        if (jars) box(px,y+.102,.075,w*.04,.07,.009,cream);
      }
    }
  } else if (shop === 'barber') {
    box(x, h*.55, .024, w*.21, h*.37, .018, iron);
    box(x, h*.55, .038, w*.18, h*.34, .018, 0x769297);
    box(x, h*.36, .053, w*.23, .052, .075, 0x815b40);
  } else if (shop === 'butcher') {
    box(x, .68, .035, w*.265, .58, .049, 0xd4d8d1);
    box(x, .99, .052, w*.27, .07, .065, 0x983436);
    for (const i of [-1,0,1])
      box(x+i*w*.083, 1.08, .04, w*.07, .11, .047, i ? 0x8e4242 : 0xbc7565);
    box(x, 1.28, .05, w*.27, .038, .034, stone);
  } else if (['cafe','tasca','restaurant'].includes(shop)) {
    // Keep the eye-level band free for the tables and the back counter.
    box(x,.52,.034,w*.26,.25,.032,0x453531);
    box(x,.65,.052,w*.27,.036,.067,brass);
    for (const s of [-1,1]) box(x+s*w*.078,.716,.036,.071,.096,.039,cream);
  } else if (shop === 'pastry') {
    const y = Math.min(1.02, h*.44);
    box(x, (y+.37)/2, .034, w*.26, y-.37, .032, 0x453531);
    box(x, y, .052, w*.27, .05, .067, 0xb9a687);
    for (const s of [-1, 1]) {
      box(x+s*w*.117, y+.17, .044, .017, .34, .018, brass);
      box(x+s*w*.055, y+.081, .035, w*.075, .11, .029, 0xb97e48);
      box(x+s*w*.055, y+.148, .035, w*.078, .025, .032, cream);
    }
    box(x, y+.34, .042, w*.25, .026, .035, iron);
  } else if (shop === 'shop') {
    const rail = h*.51;
    box(x, rail, .035, w*.26, .032, .027, brass);
    for (const i of [-1, 1]) {
      const px = x+i*w*.076, length = h*(.16+i*.023);
      const cloth = [0x8e5146, 0xc2b499, 0x415a72][1+i*side];
      box(px, rail-.045, .032, .014, .09, .018, iron);
      box(px, rail-.09-length/2, .035, w*.054, length, .027, cloth);
      box(px, rail-.14, .035, w*.073, .103, .026, cloth);
    }
  } else if (shop === 'books') {
    for (let i=0;i<3;i++) box(x,.42+.051*i,.04,w*(.115-i*.011),.05,.049,
      [0x734937,0xb69353,0x31564f][i]);
  } else {
    for (const y of shop === 'grocery' ? [.27, .43] : [.32, .51]) {
      box(x, h*y, .032, w*.27, .034, .032, iron);
      box(x+side*w*.045, h*y+.096, .026, w*.105, .16, .022, color);
      if (shop === 'grocery') {
        box(x-side*w*.062, h*y+.133, .03, w*.068, .23, .024, y < .4 ? 0xb4864c : 0x914737);
      }
    }
  }
}

// Separate LOD for relief that is only a few centimetres deep. The side
// mouldings sit outside the shutter guides and below the fascia lettering.
export function historicParts({ anchor, frame, width: w, fasciaY: h, color, granite, tiled }) {
  const parts = [];
  const box = (x,y,z,b,l,d,c,roll=0) =>
    parts.push([...piece(anchor,'box',x,y,z,b,l,d,c),roll]);
  const rock = granite ? 0xaaa090 : 0xe2d1af;
  const metal = frame === 'iron';
  const accent = metal ? 0x64807b : 0xab7844;
  const jamb = Math.min(.18, Math.max(.115, .47/w));
  const bay = (.44-jamb)*w;
  box(0,h+.191,.13,w,.058,.094,color);
  box(0,h-.245,.123,w,.044,.095,color);
  for (const s of [-1,1]) {
    const x = s*w*.476, span = .043*w;
    box(x,.21,.122,span,.42,.093,rock);
    box(x,(h+.02)/2,.115,span*.72,h-.76,.057,color);
    box(x,h-.344,.126,span,.125,.095,color);
    box(x,h-.267,.142,span*1.11,.04,.097,accent);
    if (metal) {
      // Cast column collars and paired angled spandrel braces.
      for (const y of [.46,h-.445]) box(x,y,.139,span*.95,.056,.06,accent);
      box(s*(.44*w-.133),h-.407,.098,.039,.384,.04,accent,s*.785);
    } else {
      // Raised beads flank an inset stile with a diamond-cut capital.
      for (const dx of [-1,1]) box(x+dx*span*.26,(h+.02)/2,.147,.015,h-.83,.017,accent);
      box(x,h-.344,.18,.072,.072,.019,brass,.785);
    }
    const mid = s*(.44+jamb)*w/2;
    if (tiled) {
      for (const i of [-1,0,1])
        box(mid+i*bay*.27,.185,.115,.118,.118,.009,0x295a84,.785);
    } else {
      box(mid,.18,.114,bay*.83,.237,.016,accent);
      box(mid,.18,.124,bay*.79,.199,.012,color);
    }
  }
  return parts;
}

export function closedParts(item) {
  const {anchor,width,fasciaY}=item;
  if (item.service) {
    const jamb=Math.min(.18,Math.max(.115,.47/width));
    return [-1,1].map(side=>piece(anchor,'lamp',side*width*(jamb+.44)/2,fasciaY*.49,.008,
      (.44-jamb)*width-.045,fasciaY*.68,.01,0x263336));
  }
  const dim=dimDisplay(item);
  const parts=shutterParts(item,dim);
  if (!dim) parts.push(piece(anchor,'lamp',0,fasciaY-.325,.151,width*.24,.039,.014,0x352f28));
  return parts;
}

export function shutterParts({ anchor, width, fasciaY }, dim = false) {
  const panel = [], height = fasciaY-.26;
  const slat = (x, y, z, w, h, d, rgb) => panel.push(piece(anchor, 'box', x, y, z, w, h, d, rgb));
  if (dim) {
    // Two recessed, low-output display apertures behind continuous slats.
    // The centre door and the bottom courses remain opaque.
    const bottom = height*.43, top = height*.74;
    slat(0,bottom/2,.137,width*.91,bottom,.023,0x687278);
    slat(0,(height+top)/2,.137,width*.91,height-top,.023,0x687278);
    slat(0,(top+bottom)/2,.137,width*.33,top-bottom,.023,0x687278);
    for (const s of [-1,1]) {
      slat(s*width*.435,(top+bottom)/2,.137,width*.04,top-bottom,.023,0x687278);
      panel.push(piece(anchor,'lamp',s*width*.29,(top+bottom)/2,.124,width*.25,top-bottom,.008,0x563e28));
      slat(s*width*.29,(top+bottom)/2,.142,.023,top-bottom,.013,iron);
    }
  } else slat(0, height/2, .137, width*.91, height, .023, 0x687278);
  for (const side of [-1,1]) slat(side*width*.455, height/2, .15, .043, height, .065, iron);
  for (let y = .14; y < height; y += .135) slat(0, y, .151, width*.89, .017, .015, 0x3c474d);
  slat(0, .051, .154, width*.90, .10, .032, 0x41494b);
  return panel;
}

function frontage({ shop, display: style, width: w, fasciaY: h, color, canopy, tiled, strips, village, frame, granite, town, reveal, rise = 0 }, box, lamp, pane, stock) {
  if (shop === 'atm') {
    for (const x of [-.39, .39]) box(x, 1.18, .135, .065, 1.25, .085, stone);
    box(0, 1.79, .16, .85, .085, .19, iron);
    box(0, .94, .17, .58, .048, .17, stone);
    box(.29, 1.31, .13, .115, .05, .06, iron);
    lamp(0, 1.30, .147, .37, .24, .01, 0x67a2af);
    return;
  }
  // The text plane is 136 mm out from the anchor. Keep the cornice
  // outside its vertical range and the display behind the joinery.
  box(0, h + .24, .07, w, .054, .21, brass);
  box(0, h - .22, .08, w, .035, .17, brass);
  const transom = Math.min(2.24, h-.35);
  const jamb = Math.min(.18, Math.max(.115, .47/w));
  const bay = (.44-jamb)*w;
  const surround = reveal ? 0xaba498 : tiled ? 0xd7e3df : granite ? 0x958d82 : frame ? 0xd6c6ab : 0xbeb8aa;
  box(0, h+.16, -.01, w, .19, .13, surround);
  for (const side of [-1, 1]) {
    const x = side * w * (jamb+.44)/2;
    const edgeX = side*w*.47;
    if (reveal) {
      // Stone returns project 12 cm beyond the glazing, with a darker
      // foot and an inset painted door between the two deep cheeks.
      box(edgeX,(h-.23)/2,.041,w*.06,h-.23,.184,surround);
      box(edgeX,.16,.052,w*.06,.32,.196,0x78746b);
    } else box(edgeX, h/2, .012, frame ? w*.059 : .12, h, .16, surround);
    if (tiled && !reveal) {
      for (let y = .18; y < h-.24; y += .32)
        box(edgeX, y, .098, .075, .075, .018, 0x335d88, 0, Math.PI/4);
    }
    // Deep jamb cheeks terminate behind the side frames at the inset door.
    box(side*jamb*w, (h-.24)/2, reveal ? .041 : .009, .067, h-.24, reveal ? .17 : .132, color);
    pane(1, x, h * .49, .008, bay-.045, h * .68, .01, shop === 'pharmacy' ? 0x80a59c : 0xb18a61);
    box(x, .18, .05, bay, .36, .12, frame ? (tiled ? surround : color) : stone);
    box(x, .37, .075, bay, .047, .13, cream);
    display(style ?? shop, x, h, bay/.30, side, color, stock);
    if (town && (shop === 'butcher' || shop === 'grocery') && side < 0) {
      // Slatted produce box inside the left window, behind a closed grille.
      const span = bay*.70;
      stock(x,.49,.071,span,.17,.047,0x71442b);
      for (const y of [.44,.525]) stock(x,y,.10,span,.057,.024,0xc4925e);
      for (const s of [-1,1]) stock(x+s*(span/2-.025),.49,.114,.05,.19,.018,0xa47442);
      for (const i of [-2,-1,0,1,2])
        stock(x+i*span*.17,.589+(i%2)*.012,.079,Math.min(span*.134,.09),.079,.066,
          i%2 ? 0xa9442e : 0x73954b,0,i*.26);
    }
    box(side*w*.44, (h-.24)/2, .055, .05, h-.24, .1, color);
  }
  pane(2, 0, (h-.24)/2, -.018, w*jamb*2, h-.24, .01, 0x334749);
  if (strips) {
    // Narrow alternating PVC ribbons with a parting at the centre.
    const step = (w*jamb-.04)/6;
    box(0, transom-.055, .025, 12*step, .053, .059, 0xc3bca2);
    for (let i=0; i<12; i++) {
      const side = i < 6 ? -1 : 1;
      const drop = transom-.18-.026*(i%3);
      const x = (i-5.5)*step + side*.012;
      box(x, transom-.076-drop/2, .029+.009*(i%2), step*.77, drop, .009,
        i%2 ? 0xc8bc98 : 0x406d63, 0, side*.011);
    }
  }
  box(0, transom, .055, w*.9, .06, .105, color);
  if (reveal) {
    const top = Math.max(.075,rise+.048);
    box(0,h-.269,.041,w*.88,.078,.184,surround);
    box(0,(rise+top)/2-.006,.105,2*jamb*w+.087,top-rise+.012,.306,stone);
    box(0,top-.009,.207,2*jamb*w+.098,.022,.121,surround);
  } else box(0, .026, .035, 2*jamb*w, .052, .18, stone);
  box(w*jamb-.095, transom*.49, .025, .027, .29, .078, brass);
  if (shop === 'barber') {
    // Traditional striped marker and mirror, no brand artwork.
    const x = -.445*w;
    box(x, 1.53, .156, .13, .78, .135, cream);
    for (let i = 0; i < 6; i++)
      box(x, 1.24+i*.116, .227, .143, .058, .015, i%2 ? 0x284568 : 0xa43f38, 0, .43);
    for (const y of [1.12,1.94]) box(x, y, .152, .16, .057, .164, brass);
  }
  if (shop === 'post') {
    const x = -.31*w;
    box(x, .37, .265, .13, .74, .14, iron);
    box(x, .044, .265, .36, .088, .31, stone);
    box(x, 1, .265, .40, .59, .29, 0xc82b26);
    box(x, 1.31, .265, .44, .06, .33, 0xa22720);
    box(x, 1.16, .416, .28, .046, .02, iron);
    box(x, .96, .416, .17, .13, .02, cream);
  }
  if (h < 2.32 || canopy?.extended || (village && shop !== 'pharmacy')) return;
  const x = Math.min(.86, .36*w);
  box(x, h+.54, .38, .045, .045, .92, iron);
  if (shop === 'pharmacy') {
    // Keep the original front-facing green light and repeat on both blade faces.
    for (const [d, height] of [[.45, .13], [.13, .45]]) {
      box(x, h+.31, .55, .082, height+.035, d+.035, iron);
      lamp(x, h+.31, .55, .095, height, d, 0x33e875);
    }
  } else {
    box(x, h+.295, .55, .075, .46, .49, color);
    for (const y of [.1, .49]) box(x, h+y, .55, .083, .025, .47, brass);
    box(x, h+.295, .55, .085, .16, .16, cream, 0, 0, .785);
  }
}

function canopy({ width, top, frontEdge: z }, box, rgb) {
  box(0, top-.028, -.124, width, .074, .126, iron);
  for (const side of [-1, 1]) {
    box(side*width*.43, top-.35, (z-.17)/2, .032, .034, Math.hypot(z+.17,.24), iron, 0, 0, -Math.atan2(.24,z+.17));
    box(side*width*.43, top-.225, z, .06, .07, .065, brass);
  }
  // Overlapping tilted hems give each existing fabric stripe a curved drop.
  for (let i = 0; i < 7; i++) {
    for (const side of [-1, 1]) {
      box((i-3+side*.238)*width/7, top-.306, z, width/14, .056, .025, rgb(i*2), 0, side*.24);
    }
  }
}

function terrace({ people, screen, parasol }, box, round, hide) {
  hide(0);
  round(0, .72, 0, .74, .05, .74, cream);
  round(0, .689, 0, .75, .022, .75, iron);
  for (const side of [-1, 1]) {
    box(0, .668, side*.29, .62, .05, .038, iron);
    box(side*.29, .668, 0, .038, .05, .62, iron);
  }
  for (const person of people) {
    const chair = { ...person, h: person.z };
    for (const x of [-.173, .173]) {
      for (const side of [-1, 1]) {
        box(x, .25, 0, .025, .48, .024, iron, 0, 0, side*.76, chair);
      }
    }
    box(0, .25, 0, .394, .032, .032, brass, 0, 0, 0, chair);
  }
  if (parasol) {
    round(0, 2.52, 0, .09, .065, .09, brass);
    for (let i = 0; i < 8; i++) {
      const a = (i+.5)*Math.PI/4;
      box(.82*Math.sin(a), 2.215, .82*Math.cos(a), .68, .092, .021, cream, a);
    }
  }
  if (!screen) return;
  box(0, .21, .86, 1.5, .45, .235, 0x835444);
  box(0, .445, .86, 1.56, .06, .255, stone);
  for (const x of [-.72, .72]) box(x, .87, .94, .036, 1.15, .04, iron);
  for (const h of [.72, 1.42]) box(0, h, .94, 1.48, .038, .04, iron);
  for (const h of [.88, 1, 1.12, 1.24]) box(0, h, .94, 1.43, .079, .02, cream);
  for (const x of [-.55, -.28, 0, .28, .55]) round(x, .55, .81, .23, .24, .23, 0x506741);
}

function kiosk({ modern }, box, round, hide) {
  if (modern) {
    hide(2);
    box(0, 2.32, 0, 2.23, .14, 2.23, iron);
    box(0, 2.415, 0, 2.26, .05, 2.26, cream);
    for (const x of [-.84, .84]) box(x, 1.15, .99, .09, 2.3, .11, stone);
    return;
  }
  for (const [h, d, height] of [[.09,2.18,.18],[1.17,2.24,.1],[2.28,2.43,.14],
    [2.41,2.26,.15],[2.55,2,.15],[2.68,1.56,.12],[2.79,1.04,.105],[2.87,.52,.085],
    [3.02,.08,.28],[3.16,.155,.15]]) round(0, h, 0, d, height, d, h > 2.9 ? brass : iron);
  for (let i = 0; i < 8; i++) {
    const a = i*rad/2;
    const x = Math.sin(a), z = Math.cos(a);
    round(x, 1.68, z, .078, 1.08, .078, iron);
    round(x, 2.15, z, .128, .09, .128, brass);
  }
}

function doorway({ color }, box) {
  // Keep the hardware attached to an inset leaf even on irregular bays.
  box(0,1.04,0,.91,2.08,.044,color);
  for (const x of [-.49,.49]) box(x,1.06,.009,.08,2.12,.093,stone);
  box(0,2.12,.009,1.06,.083,.093,stone);
  box(0,.08,.026,.87,.13,.018,iron);
  box(0,.82,.039,.35,.105,.032,brass);
  box(0,.82,.058,.29,.035,.012,iron);
  box(.34,1.03,.057,.044,.14,.069,brass);
  box(0,1.49,.043,.083,.136,.037,brass);
  // Eight tangential segments form an open brass knocker ring.
  for (let i=0; i<8; i++) {
    const a = i*Math.PI/4;
    box(.058*Math.sin(a),1.41+.058*Math.cos(a),.077,.052,.016,.026,brass,0,-a);
  }
}

export function closeup(item, batches) {
  const parts = [], hidden = [];
  const add = model => (x, y, z, w, h, d, color, angle = 0, roll = 0, pitch = 0, anchor = item.anchor) =>
    parts.push([...piece(anchor, model, x, y, z, w, h, d, color, angle), roll, pitch]);
  const box = add('box'), round = add('cylinder');
  const hide = i => hidden.push(item.refs[i]);
  const panes = new Map(), lamp = add('lamp'), stock=new Set();
  if (item.kind === 'doorway') doorway(item,box);
  if (item.kind === 'front') frontage(item, box, lamp, (tag, ...args) => {
    panes.set(parts.length, tag);
    lamp(...args);
  }, (...args)=>{ stock.add(parts.length); box(...args); });
  if (item.kind === 'terrace') {
    terrace(item, box, round, hide);
    // The fitted table and both chairs stay out independently of the clock.
    // Only the lantern and the light below the parasol follow the host.
    if (item.pointId!=null) {
      round(0,.761,.21,.128,.03,.128,iron);
      box(0,.832,.21,.084,.116,.084,iron);
      lamp(0,.832,.21,.09,.116,.09,0xffcf84);
      round(0,.9,.21,.12,.021,.12,brass);
      if (item.parasol) lamp(0,2.218,0,.32,.048,.32,0xc09862);
    }
  }
  if (item.kind === 'kiosk') kiosk(item, box, round, hide);
  if (item.kind === 'awning') canopy(item, box, i => {
    const [b, slot] = item.refs[i], c = batches[b].colors, k = slot*3;
    return c[k]*65536 + c[k+1]*256 + c[k+2];
  });
  return { parts, hidden, panes, stock };
}
