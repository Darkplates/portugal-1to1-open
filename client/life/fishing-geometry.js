import { hash32 } from '../../shared/hash.js';
import { BOAT_DIMENSIONS, BOAT_TYPE } from './fishing-grounds.js';

export const BOAT_MODELS = Object.freeze(['xavega', 'seiner', 'bote']);
const WHITE = 0xfff0d7, DARK = 0x26373e, PAINT = 0xffffff, YELLOW = 0xe9a322;
const TIMBER = 0x906a46, UNDERWATER = 0x783c31, RUBBER = 0x292d2a;

// Stations place the bottom and gunwale separately. Negative Z is forward.
// [bottom station, sheer station, half-beam fraction, sheer height, bottom height]
const XAVEGA = [
  [-.378, -.484, 0, 2.68, .28],
  [-.346, -.453, .26, 2.15, -.05],
  [-.290, -.358, .62, 1.38, -.31],
  [-.182, -.216, .89, .84, -.44],
  [-.065, -.071, .99, .66, -.46],
  [ .104,  .104, 1, .63, -.46],
  [ .255,  .260, .96, .72, -.46],
  [ .389,  .401, .84, .89, -.36],
  [ .475,  .500, .71, 1.10, -.23],
];
const SEINER = [
  [-.50,.035,1.78,-.32], [-.45,.42,1.60,-.79], [-.35,.76,1.44,-1.08],
  [-.18,.96,1.13,-1.15], [.06,1,1.04,-1.14], [.30,.96,1.02,-1.00],
  [.44,.86,.98,-.84], [.50,.65,1.02,-.48],
];
const BOTE = [
  [-.43, -.50, 0, 1.03, .24],
  [-.36, -.39, .60, .68, -.19],
  [-.22, -.23, .90, .49, -.33],
  [ .06,  .06, 1, .43, -.34],
  [ .29,  .29, .93, .41, -.32],
  [ .48,  .50, .69, .45, -.22],
];
const paint = [PAINT, 1];
const lerp = (a, b, t) => a + (b - a) * t;
const mirror = ([x, y, z]) => [-x, y, z];

const XAVEGA_RAIL = 0xffcb38, XAVEGA_RED = 0xdb3329, IVORY = 0xfff5dc, INK = 0x202c2e;
const XAVEGA_BANDS = [[0,.56], [.08,.72], [.45,.88], [.54,.91], [.87,.98], [1,1]];
const BOTE_BANDS = [[0,.55], [.14,.69], [.56,.89], [.67,.93], [.87,.97], [1,1]];
const XAVEGA_PAINT = [[0x823328], paint, [IVORY], [XAVEGA_RED], [XAVEGA_RAIL]];
const BOTE_PAINT = [[0x733727], paint, [IVORY], paint, [0xffbe28]];
const XAVEGA_PALETTE = [0x12c4a0, 0x176de1, 0xffce22, 0x21b452, 0xff4821, 0x08adc8, 0xfff2c9];
const BOTE_PALETTE = [0x23c6a9, 0x368be2, 0xffb923, 0xf75433, 0x33bf61, 0x18b9dd, 0xffde87];
const SEINER_PALETTE = [0x205d92, 0x236e6b, 0x2d4d7b, 0x317554];

function pairedFace(f, points, color, tint) {
  f.face(points, color, tint);
  f.face(points.map(mirror).reverse(), color, tint);
}

function openSection([foot, rail, width, sheer, bottom], dim, bands) {
  const beam = width * dim.beam * .5;
  const outer = bands.map(([rise, flare]) =>
    [beam * flare, lerp(bottom, sheer, rise), lerp(foot, rail, rise ** 1.25) * dim.length]);
  const [, y, z] = outer.at(-1);
  const floor = [beam * .67, bottom + .12, lerp(foot, rail, .18) * dim.length];
  return { outer, floor, inner: [beam * .93, y - .045, z], beam };
}

// Inlaid almond and pupil in the red strake. Each patch consumes the
// preceding border so there are no doubled surfaces or detached paint.
function paintedEyes(f, a, b) {
  let rim = [a.outer[3],a.outer[4],b.outer[4],b.outer[3]];
  const centre = [0,1,2].map(k=>rim.reduce((sum,p)=>sum+p[k],0)*.25);
  for (const [ratio,color] of [[.91,XAVEGA_RED],[.52,IVORY]]) {
    const inner=rim.map((p,i)=>p.map((x,k)=>{
      const next = rim[(i+1)%4][k];
      return centre[k]+ratio*((x+next)*.5-centre[k]);
    }));
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      pairedFace(f,[rim[i],rim[j],inner[j],inner[i]],color);
    }
    rim=inner;
  }
  pairedFace(f,rim,INK);
}

function stemPost(f, dim) {
  const side = [
    [.072, 1.74, -.416 * dim.length], [.064, 2.68, -.484 * dim.length],
    [.024, 3.19, -.498 * dim.length], [.044, 2.86, -.478 * dim.length],
    [.076, 1.84, -.405 * dim.length],
  ];
  pairedFace(f, side, XAVEGA_RAIL);
  for (let i = 0; i < side.length; i++) {
    const a = side[i], b = side[(i + 1) % side.length];
    f.face([b, a, mirror(a), mirror(b)], i === 1 ? IVORY : XAVEGA_RAIL);
  }
}

function openHull(f, type, far) {
  const xavega = type === BOAT_TYPE.XAVEGA, dim = BOAT_DIMENSIONS[type];
  const bands = xavega ? XAVEGA_BANDS : BOTE_BANDS;
  const colors = xavega ? XAVEGA_PAINT : BOTE_PAINT;
  const profile = xavega ? XAVEGA : BOTE;
  const farStations = xavega ? [0, 1, 2, 5, 8] : [0, 2, 3, 5];
  const rows = (far ? farStations.map(i => profile[i]) : profile).map(row => openSection(row, dim, bands));
  const rail = xavega ? XAVEGA_RAIL : IVORY;
  const lining = xavega ? 0x087f85 : 0x238983, floor = xavega ? 0xddaa5b : 0xc98b4a;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    for (let j = 0; j < colors.length; j++) {
      if (xavega && i===2 && j===3) {
        paintedEyes(f,a,b);
        continue;
      }
      pairedFace(f, [a.outer[j], a.outer[j + 1], b.outer[j + 1], b.outer[j]], ...colors[j]);
    }
    const bottomA = a.outer[0], bottomB = b.outer[0];
    f.face(i === 1 ? [bottomA, bottomB, mirror(bottomB)] :
      [mirror(bottomA), bottomA, bottomB, mirror(bottomB)], colors[0][0]);
    pairedFace(f, [a.outer.at(-1), a.inner, b.inner, b.outer.at(-1)], rail);
    pairedFace(f, [a.inner, a.floor, b.floor, b.inner], lining);
    f.face(i === 1 ? [a.floor, mirror(b.floor), b.floor] :
      [mirror(a.floor), mirror(b.floor), b.floor, a.floor], floor);
  }
  const aft = rows.at(-1);
  for (let i = 0; i < colors.length; i++) {
    const a = aft.outer[i], b = aft.outer[i + 1];
    f.face([a, b, mirror(b), mirror(a)], ...colors[i]);
  }
  f.face([aft.inner, aft.floor, mirror(aft.floor), mirror(aft.inner)], lining);
  for (const index of far ? [xavega ? 3 : 2] : xavega ? [3, 5, 6] : [2, 4]) {
    const { inner: [, y, z], beam } = rows[index];
    const width = beam * (xavega ? .945 : .77), halfDepth = xavega ? .24 : .115;
    if (far) f.face([[-width,y,z-halfDepth], [-width,y,z+halfDepth],
      [width,y,z+halfDepth], [width,y,z-halfDepth]], TIMBER);
    else f.box(0, y - .10, z, width * 2, .075, halfDepth * 2, xavega ? 0xa6221d : TIMBER);
  }
  if (xavega) {
    stemPost(f, dim);
    // Raised foredeck and contrasting thwart at the foot of the stem.
    if (!far) {
      f.box(0,1.014,-3.39,1.98,.139,.55,0x005652);
      f.box(0,1.102,-3.39,1.31,.062,.28,XAVEGA_RAIL);
    }
  }
}

function seinerSection([station, width, sheer, keel], dim) {
  const z = station * dim.length, x = width * dim.beam * .5;
  const band = sheer - Math.min(.25, (sheer - keel) * .27);
  const chine = lerp(keel, band, .35);
  return [[-x * .45,keel,z], [-x * .81,chine,z], [-x * .94,band,z], [-x,sheer,z],
    [x,sheer,z], [x * .94,band,z], [x * .81,chine,z], [x * .45,keel,z]];
}

function seinerHull(f, far) {
  const rows = SEINER.filter((_, i) => !far || i === SEINER.length - 1 || i % 2 === 0)
    .map(row => seinerSection(row, BOAT_DIMENSIONS[BOAT_TYPE.SEINER]));
  const bottom = [UNDERWATER], colors = [bottom, paint, [WHITE], [0x8c8270], [WHITE], paint, bottom, bottom];
  f.face(rows[0], ...paint);
  f.face(rows.at(-1).slice().reverse(), ...paint);
  for (let k = 1; k < rows.length; k++) {
    const a = rows[k - 1], b = rows[k];
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      f.face([a[i], b[i], b[j], a[j]], ...colors[i]);
    }
  }
}

// Open triangular spars end inside the supports. Six triangles per spar.
function spar(f,y,z,h,end,r,colour) {
  const length=Math.hypot(h-y,end-z);
  const dy=(end-z)*r/length, dz=-(h-y)*r/length;
  const ring=(a,b)=>[[-r,a-dy,b-dz],[r,a-dy,b-dz],[0,a+dy,b+dz]];
  const u=ring(y,z), v=ring(h,end);
  for(let i=0;i<3;i++) {
    const j=(i+1)%3;
    f.face([u[i],u[j],v[j],v[i]],colour);
  }
}

function seinerDeck(f, far) {
  // Angled bridge front, blue glazing, net drum and a working mast/boom.
  f.shell([[-6.0,2.4,2.35,1.14,2.62],[-5.65,3.8,3.55,1.14,3.65],
    [-2.7,3.9,3.65,1.13,3.67],[-1.95,3.15,3.02,1.12,3.27]], WHITE);
  f.box(0, 2.86, -5.72, 2.55, .50, .30, DARK);
  f.box(0, 3.65, -4.11, 4.12, .25, 3.42, ...paint);
  f.box(0, 2.32, -4.10, 3.9, .23, 3.03, ...paint);
  f.box(0, 4.93, -3.2, .19, 2.60, .19, WHITE);
  f.box(0, 5.94, -3.2, 1.68, .10, .12, WHITE);
  f.box(0, far ? 2.19 : 3.38, 5.3, .18, far ? 2.36 : 4.7, .19, WHITE);
  f.wheel(0, 1.57, 4.05, 2.45, .55, far ? 5 : 8);
  // Flush glazing uses one panel per side instead of a closed slab.
  for (const [x, bottom, top, front, rear] of [[1.88,2.71,3.25,-5.31,-3.01], [1.85,2.62,3.10,-2.97,-2.63]]) {
    pairedFace(f, [[x,bottom,front], [x,top,front], [x,top,rear], [x,bottom,rear]], DARK);
  }
  for (const sign of [-1, 1]) {
    if (far) continue;
    f.box(sign * 1.90, 2.98, -4.14, .06, .60, .075, WHITE);
    f.box(sign * 2.46, 1.01, .28, .13, .52, .26, RUBBER);
    f.box(sign * 2.45, 1.01, 3.20, .13, .52, .26, RUBBER);
    f.box(sign * 1.69, 1.25, 6.32, .55, .22, 1.16, YELLOW);
  }
  if (!far) {
    // Hoisting boom, topping lift, pendant and stay over the net drum.
    spar(f,2.58,5.30,4.95,.31,.14,YELLOW);
    spar(f,5.61,5.30,4.95,.31,.048,DARK);
    spar(f,4.95,.31,1.08,.31,.045,DARK);
    spar(f,5.61,5.30,5.94,-3.2,.045,DARK);
    spar(f,5.94,-3.2,1.45,-8.84,.045,WHITE);
    f.box(0, 1.43, 6.46, 2.37, .88, 2.10, 0x16685d);
  }
}

export function fishingBoatGeometry(form, type, far) {
  if (type === BOAT_TYPE.SEINER) {
    seinerHull(form, far);
    seinerDeck(form, far);
  } else openHull(form, type, far);
  if (type === BOAT_TYPE.BOTE) {
    form.box(0, .48, 2.57, .41, .35, .22, DARK);
    if (!far) {
      form.box(0, .21, 2.66, .16, .44, .14, DARK);
      for(const side of [-1,1]) {
        form.box(side*.54,.47,.13,.057,.063,2.92,TIMBER);
        form.box(side*.54,.47,1.44,.155,.069,.48,YELLOW);
      }
      form.box(0,.15,.4,.7,.27,.54,0x19588b);
      form.box(0,.294,.4,.73,.05,.57,IVORY);
    }
  }
  return form.geometry();
}

// Regional paint families are art direction, not vessel identities.
const palettes = {
  north:[0x1558b6,0xc9342a,0x158570,0x24639a,0xf5b12d],
  central:[0x0282c0,0xe74126,0x009579,0x284892,0xffac20],
  setubal:[0x19699a,0x137f79,0xbc3133,0x17518c,0x26a68a],
  algarve:[0xf6a623,0x0aa7ad,0x1668ba,0xe84c2b,0x008874],
  madeira:[0xffd132,0xe63234,0x145cb0,0xe7791d,0x12738a],
  azores:[0x21489a,0xef3127,0x078778,0xf5ca31,0x2578cf],
};
export function fishingBoatColor(type, seed, region) {
  if (region && type!==BOAT_TYPE.XAVEGA) {
    const palette=palettes[region];
    if(palette)return palette[hash32(seed,8)%palette.length];
  }
  if (type === BOAT_TYPE.SEINER) return SEINER_PALETTE[seed % SEINER_PALETTE.length];
  const colors = type === BOAT_TYPE.XAVEGA ? XAVEGA_PALETTE : BOTE_PALETTE;
  return colors[hash32(seed, 8) % colors.length];
}
