import { hash32 } from '../../shared/hash.js';

export const MARINA_BOAT_STRIDE = 8;
export const MARINA_BOAT_DIMENSIONS = [
  { model: 'marinaYacht', length: 11, beam: 3.15, min: 8, max: 14, top: 13.9 },
  { model: 'marinaCruiser', length: 11, beam: 3.25, min: 8, max: 15, top: 3 },
  { model: 'marinaTender', length: 4.7, beam: 2, min: 3.6, max: 5.8, top: 1.15 },
];

const WHITE = 0xffffff, WATERLINE = 0x304353, DECK = 0xf2f7fa;
const GLASS = 0x385460, BLUE = 0x384e78, GREY = 0x697282, METAL = 0xbdc7ce, RUBBER = 0x525d61;
// Four coloured hulls and one varnished classic per twenty paint slots.
const PALETTE = [...Array(5).fill([0xf9fcff,0xffffff,0xeff5f8]).flat(),
  0x143457,0x1e4163,0x195344,0xac3732,0x94502c];

export function marinaBoatColor(seed) {
  return PALETTE[hash32(seed, 51) % PALETTE.length];
}

function hull(form, dim, type, far) {
  const { length, beam } = dim;
  const tender = type === 2;
  const profile = far ? [[-.5,.025,.79], [-.28,.78,.62], [.08,1,.56], [.5,.74,.58]] :
    [[-.5,.025,.79], [-.285,.766,.65], [.04,1,.56], [.34,.95,.56], [.5,.74,.58]];
  const height = tender ? .70 : type === 0 ? 1.22 : 1.52;
  const rows = profile.map(([z, width, top]) => [z * length, width * beam * .67,
    width * beam, -.37, top * height]);
  if (far) return form.shell(rows, 0xffffff, 1);
  // Adjacent strakes replace the hidden second hull. No overlapping
  // cap faces. The flared lip keeps a readable rubbing strip at berth.
  const paints = [WHITE,tender ? RUBBER : BLUE,DECK,tender ? RUBBER : BLUE,WHITE,WATERLINE];
  let previous;
  for (const [z, keel, beam, base, top] of rows) {
    const ring = [[-keel/2,base,z],[-beam*.49,top*.71,z],
      [-beam*.5,top,z],[beam*.5,top,z],[beam*.49,top*.71,z],[keel/2,base,z]];
    if (!previous) form.face(ring,WATERLINE);
    else for (let i=0;i<6;i++) {
      const j=(i+1)%6;
      const paint = paints[i];
      form.face([previous[i],ring[i],ring[j],previous[j]],paint,paint===WHITE ? 1 : 0);
    }
    previous=ring;
  }
  form.face(previous.reverse(),WATERLINE);
}

/** Freeboard is above y=0. The mast and hull roll together as one instance. */
export function marinaBoatGeometry(form, type, far) {
  const dim = MARINA_BOAT_DIMENSIONS[type], { top } = dim;
  hull(form, dim, type, far);
  if (type === 0) {
    form.box(0, (top + .78) / 2, -.56, far ? .16 : .105, top - .78, far ? .16 : .105, METAL);
    if (!far) {
      form.shell([[-2.8,.65,.46,.69,1.10], [-1.34,1.93,1.6,.64,1.28],
        [1.50,1.88,1.52,.62,1.22]], DECK);
      // Continuous smoked cabin band, moulded cockpit and furled mainsail.
      form.shell([[-2.2,1.25,1.06,.87,1.06],[-1.32,1.93,1.81,.94,1.17],
        [1.46,1.92,1.71,.89,1.12]],GLASS);
      form.box(0, .782, 3.28, 1.91, .21, 3.71, 0xe0eaef);
      for (const s of [-1,1]) form.box(s*.91,1.021,3.1,.37,.31,2.87,WHITE);
      form.box(0, 3.17, .99, .27, .33, 3.20, BLUE);
      form.box(0, 7.72, -.56, 1.64, .094, .117, METAL);
      form.box(0, 1.17, 2.05, 1.62, .68, 1.12, BLUE);
      form.box(0, 1.519, 2.05, 1.69, .106, 1.19, WHITE);
    }
  } else if (type === 1) {
    form.shell([[-2.4,1.13,.91,.85,1.22], [-.82,2.38,1.92,.76,2.12],
      [2.41,2.25,1.97,.78,2.05]], WHITE);
    if (!far) {
      form.shell([[-1.85,1.42,.84,1.20,1.32], [-.65,2.22,1.91,1.43,2.12],
        [1.93,2.16,1.86,1.38,2.07]], GLASS);
      form.box(0, 2.17, .67, 2.15, .12, 2.72, WHITE);
      form.box(0, 1.214, 3.44, 1.74, .34, 1.46, GREY);
      form.box(0, .948, 4.71, 2.18, .16, 1.12, DECK);
      form.box(0, 2.54, 1.22, .11, .68, .14, METAL);
      form.box(0, 2.898, 1.22, .87, .146, .17, WHITE);
      form.box(0, 1.692, .72, 2.387, .66, 2.65, GLASS);
      form.box(0, 1.683, -1.329, 1.874, .568, .574, GLASS);
      for (const s of [-1,1]) form.box(s*1.107,1.27,3.44,.471,.56,2.18,WHITE);
    }
  } else {
    if (!far) {
      for (const side of [-1, 1]) {
        form.box(side * .77, .41, .47, .28, .23, 3.02, RUBBER);
      }
      form.box(0, .74, -.14, .57, .50, .64, WHITE);
      form.box(0, .59, .87, .92, .17, .43, BLUE);
      form.box(0, .49, 2.08, .37, .52, .45, GLASS);
      form.box(0, .871, 2.16, .52, .354, .373, 0x1e2b38);
      form.box(0, 1.04, -.276, .55, .192, .198, GLASS);
      form.box(0, .552, -1.02, .94, .266, .567, 0xcc7537);
      for (const s of [-1,1]) form.box(s*.8,.555,.47,.252,.124,2.98,0xf2a527);
    }
  }
  return form.geometry();
}
