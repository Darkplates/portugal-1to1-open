import { CLIFF_ROCK, jointedCapeField, vicentinaFabric } from './cliff-lithology.js';

const { CALCARENITE, LIMESTONE, MARL, BASALT, SANDSTONE, SCHIST } = CLIFF_ROCK;
const clamp = value => Math.max(0, Math.min(1, value));
const wave = (value, centre, width) => Math.exp(-(((value - centre) / width) ** 2));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

// Shelf records use elevations sampled well away from an OSM breakline.
// Fit their cut to the local terrain facets before borrowing that relief.
export function fitSurveyShelf(profile, x, y, size, step, sample) {
  if (profile?.id !== 'coastal' || !profile.shelf || profile.headland || !profile.weight) return profile;
  const { nx, nz, cross } = profile;
  const reach = 2 * step;
  // Both tiles retain the same baked edge, even if a probe on the other
  // side of that edge would have selected a different shelf profile.
  const edge = Math.min(x, size - x, y, size - y);
  if (edge <= 0) {
    profile.weight = 0;
    return profile;
  }
  const e = x - nx * cross, n = y + nz * cross;
  const centre = sample(e, n);
  const upper = sample(e + nx * reach, n - nz * reach);
  const lower = sample(e - nx * reach, n + nz * reach);
  const grade = (upper - lower) / (2 * reach);
  profile.crest = Math.max(centre, Math.min(upper, profile.crest));
  profile.toe = Math.min(centre, Math.max(lower, profile.toe));
  // The continuous volcanic finish already shades a 45-degree DEM face.
  // Reserve its separate vertical cut for sharper natural breaks.
  const support = profile.rock === BASALT ? smooth((grade - 1) / 0.35) : smooth((grade - 0.65) / 0.50);
  profile.weight *= support * smooth(edge / reach);
  return profile;
}

/** Metres of erosion at the crest, sampled on the directed survey. */
export function crestWeathering(rock, e, n) {
  const broad = Math.sin(e * 0.31 + n * 0.24);
  const fine = Math.sin(e * 0.66 - n * 0.68);
  if (rock === BASALT) return 0.39 * broad + 0.16 * fine;
  const scale = rock === CALCARENITE ? 1 : 0.57;
  return scale * (0.73 * broad + 0.34 * fine);
}

// The southern plateau is a stack of massive beds. Spend pairs of existing
// intermediate vertices on opposite sides of contacts, not new triangles.
// Prefer major contacts on thin budgets. The water and crest anchors never move.
export function shelfFraction(row, bands, wet, dry, e, n) {
  const ordinary = (row / bands) ** 1.36;
  if (row === 0 || row === bands || dry < 9 || wet > .4) return ordinary;
  // Even the longest, most densely cut headlands can afford a shoulder.
  if (bands === 2) return .61;
  if (bands === 3) return row === 1 ? (1.45 - wet) / (dry - wet) : .68;
  if (row === 1) return (1.45 - wet) / (dry - wet);
  // A sparse column needs the resistant bed in the middle of the face.
  // Use two rows across the same slip plane where the budget permits.
  if (bands === 4 && row === 2) return .64;
  if (bands === 5 && (row === 2 || row === 3)) {
    const ledge = .47 * dry - .95 * fractureSlip(e,n);
    return (ledge + (row === 2 ? -.15 : 1.10) - wet) / (dry - wet);
  }
  if (row === 2) return (3.85 - wet) / (dry - wet);
  if (row === bands - 1) return (dry - .54 - wet) / (dry - wet);
  const pairs = Math.floor((bands - 4) / 2);
  const slot = Math.floor((row - 3) / 2);
  const spacing = (dry - 4.5) / (pairs + 1);
  if (spacing < 2.85) return (4 + (dry - 4.6) * (row - 2) / (bands - 3) - wet) / (dry - wet);
  if (slot === pairs) return (dry - 1.58 - wet) / (dry - wet);
  const dip = .012 * e + .009 * n;
  const centre = 4 + spacing * (slot + 1);
  const contact = 2.45 * Math.round((centre + dip) / 2.45) - dip;
  return (contact + (row % 2 ? -.19 : .21) - wet) / (dry - wet);
}

// Intersect two joint families rather than repeating one sinusoid along
// the edge. The oblique strikes break up both north- and west-facing coasts.
export function jointRelief(e, n, y, dry) {
  const a = .165 * e + .094 * n;
  const b = .112 * e - .209 * n;
  const strike = Math.sin(a + 1.26 * Math.sin(.36 * b) + .019 * y);
  const breakage = Math.cos(b + .82 * Math.sin(.54 * a));
  const fault = .59 * strike + .41 * breakage;
  const gully = smooth((fault + .06) / .86);
  const overhang = wave(dry - y, .65, .71);
  const notch = wave(y, 1.65, 1.65);
  return smooth(y / 1.35) * smooth((dry - y) / .5) *
    (2.24 * fault + .78 * gully - .75 * overhang + notch * (.78 + 3.2 * gully));
}

function fractureSlip(e,n) {
  return Math.sin(.118 * e - .211 * n + .62 * Math.sin(.37 * (.143 * e + .096 * n)));
}

// Two intersecting sets of near-vertical planes. Clamped ramps leave
// broad flat fronts separated by steep returns, with a second fracture
// offsetting only the upper resistant bed. Coordinates are in zone metres.
export function dolomitePlanes(e, n, y, dry) {
  const u = .143 * e + .096 * n;
  const v = .118 * e - .211 * n;
  const slip = fractureSlip(e,n);
  const shoulder = clamp((y - .47 * dry + .95 * slip) / .95);
  const strike = Math.sin(u + .85 * Math.sin(.39 * v) + .21 * shoulder);
  const pier = clamp((strike + .44) * 1.65);
  const split = clamp((slip - .20) * 1.93);
  const depth = 1.45 - 4.8 * pier + 2.16 * split - shoulder * (.6 + .9 * pier);
  return depth * smooth(y / 3.2) * smooth((dry - y) / 1.45);
}

// Keep deep notches from cutting through the far side of narrow spurs.
function limitPocket(depth) {
  return depth <= 3.5 ? depth : 3.5 + 2.25 * Math.tanh((depth - 3.5) / 2.25);
}

/** Relief of the resistant Vicentine slabs, in metres along the face normal. */
export function vicentinaRelief(e, n, wet, dry, fraction) {
  if (fraction<=0 || fraction>=1) return 0;
  const h=wet+(dry-wet)*fraction;
  const {bed,fracture,breaks,fan}=vicentinaFabric(e,n,h);
  const lip=bed-Math.floor(bed);
  // A steep shoulder above each contact, with small fractured recesses.
  const ledge=smooth((lip-.16)/.27)*(1-smooth((lip-.68)/.29));
  const split=Math.pow(.5+.5*Math.cos(fracture),6);
  const rift=smooth((Math.cos(breaks)-.38)/.62);
  const rib=.63*Math.sin(.28*fracture+fan);
  const bench=1.67+.55*Math.sin(fan)+.32*Math.sin(Math.floor(bed)*2.12+fan*.32);
  const notch=wave(h,wet+2.35,1.58)*(.54+1.08*split);
  const fit=smooth((h-wet)/1.07)*smooth((dry-h)/1.42)*clamp((dry-wet)/12);
  const depth=fit*(.32+1.49*split+1.58*rift-bench*ledge+rib+notch);
  // Keep the approved intertidal shelves seated through the basal relief.
  return Math.min(depth,2.52+1.3*smooth((h-.65)/2.3));
}

/** Measured from the foot plane. Fracture shoulders ease into the toe and crest. */
export function jointedCapeRelief(rock,e,n,wet,dry,fraction) {
  if(fraction<=0 || fraction>=1) return 0;
  const h=wet+(dry-wet)*fraction;
  const {local,offset,slab}=jointedCapeField(rock,e,n,h);
  const gap = 1-smooth(Math.min(local,1-local)/.14);
  const face = offset*(1-gap)+gap*(.55+.18*Math.sin(slab*1.72));
  const lip = .27*Math.sin(slab*2.39+h*.27);
  const support=smooth((h-Math.max(wet,.0))/2.7)*smooth((dry-h)/2.9);
  return support*(face+lip);
}

/** Signed landward offset, in metres. The toe and crest stay on the ground cut. */
export function cliffDepth(rock, e, n, wet, dry, fraction, shelf) {
  if (fraction <= 0 || fraction >= 1) return 0;
  const rise = dry - wet;
  const y = wet + rise * fraction;
  const toeDistance = y - wet;
  const scale = clamp(rise / 14) * (shelf ? 0.62 : 1);
  const envelope = Math.min(1, toeDistance / 1.1, (dry - y) / 2.8);
  const tide = wave(toeDistance, 2.8, 1.75);
  const joint = Math.sin(e * 0.59 + n * 0.41 + 0.5 * Math.sin(y * 0.14 + n * 0.21));
  if (rock === CALCARENITE) {
    const channel = Math.max(0, joint) ** 3;
    const lobes = Math.sin(e * 0.42 - n * 0.36 + 0.49 * Math.sin(y * 0.36));
    const pocket = wave(fraction, 0.28 + 0.06 * Math.sin(e * 0.37 + n * 0.11), 0.16);
    return scale * envelope * (tide * (1.1 + 1.0 * channel) +
      pocket * 1.65 * channel - 0.88 * lobes + 0.48 * channel);
  }
  if (rock === SCHIST) {
    // Fold axes in absolute metres, shared with the schist material.
    const along = e * .036 + n * .069;
    const fold = y + 9 * Math.sin(along) + 3 * Math.sin(along * 1.81 + .3);
    const slab = Math.sin(fold * .68) * (.65 + .35 * joint);
    return scale * envelope * (.37 * tide + .52 * joint * Math.sin(y * .21 + n * .19) +
      smooth(y / 2) * (.88 * slab + .86 * tide - .65 * wave(toeDistance, 1.8, .86)));
  }
  if (rock === LIMESTONE || rock === MARL || rock === SANDSTONE) {
    const bed = Math.sin(y * 1.45 + e * 0.026 - n * 0.017);
    // Joint-bounded blocks on the Sagres plateau and western marl bluffs.
    // The western limestone shelves and softer Lagos beds keep their
    // continuous surveyed sections. Blend across the southern transition.
    const south = smooth((-n - 245000) / 40000);
    const relief = rock === MARL ? .85 * (1 - south) : rock === LIMESTONE ? south : 0;
    if (!relief) return scale * envelope * (0.71 * tide + 0.34 * bed + 0.25 * joint);
    const fault = Math.sin(.122 * e - .074 * n + .28 * joint);
    const block = smooth((fault + .34) * 1.65);
    const rubble = wave(toeDistance, 3.1, 1.45) * Math.max(0, -joint);
    const shoulder = wave(fraction, .76, .23);
    const cut = (.25 + block) * tide + (.8 - 1.7 * block) * shoulder - 1.65 * rubble;
    const step = Math.tanh(5 * Math.sin((y + .012 * e + .009 * n) * (2 * Math.PI / 2.45)));
    let shape = jointRelief(e,n,y,dry) - .31 * step;
    if (rock === LIMESTONE && south && dry > 8) {
      const reliefWeight = south * smooth((dry - 8) / 8) * smooth(y / 5);
      const planes = dolomitePlanes(e,n,y,dry) - .56 * step;
      shape += reliefWeight * (planes - shape);
      // A hard upper ledge can project past the lower slab, but must
      // not intersect the neighbouring face of a narrow cove.
      shape = Math.max(-5.65, shape);
    }
    const offset = envelope * (.71 * tide + .34 * bed + .25 * joint + smooth(y / 2) * cut * relief) +
      relief * shape;
    return scale * Math.max(-5.85,limitPocket(offset));
  }
  if (rock === BASALT) {
    const column = Math.sin(e * 0.97 - n * 0.75 + 0.18 * Math.sin(y * 0.11));
    return scale * envelope * limitPocket(0.43 * tide + 0.92 * Math.max(0, column) ** 4 -
      0.37 * Math.sin(e * 0.22 + n * 0.16) + 0.22 * Math.sin(y * 0.24) +
      smooth(y / 2) * (.78 * tide - .88 * Math.max(0, -column) ** 3) +
      .68 * jointRelief(e,n,y,dry));
  }
  return scale * envelope * (0.37 * tide + 0.52 * joint * Math.sin(y * 0.21 + n * 0.19));
}
