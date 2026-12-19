import { ARCH, BF, LC, MAT, STYLE, ZONE } from '../../shared/enums.js';
import { decodeAppearanceCode } from '../../shared/appearance-code.js';
import { hash32 } from '../../shared/hash.js';
import { project } from '../../shared/geo.js';
import { historicCentresNearTile, modernVernacularEra, yearFromStartDate } from '../../shared/style-data.js';
import { inlandSettlements } from './inland-towns.js';
import { cleanRing, signedArea } from './polygon.js';
import { mutedPortoColor, PORTO_WALL } from './porto.js';
import { surveyPlaces } from './regional-roofscapes.js';
import { settlementAnchors } from './settlement-anchors.js';
import { VILLA } from './north-fabric.js';

export const ROW_FINISH = 32768;
export const ROW_KIND = Object.freeze({ stone: 0, white: 1, plaster: 2, azulejo: 3 });
const { stone, white, plaster, azulejo } = ROW_KIND;
// Non-Porto walls use the high bits for the finish class, trim and ashlar base.
// The two dressing flags share Porto-only balcony bits on non-Porto walls.
const KIND_SHIFT = 12, TRIM_SHIFT = 9, ASHLAR_BASE = 16384;
export const ROW_GRANITE_CASING = PORTO_WALL.running;
export const ROW_MARBLE_CASING = PORTO_WALL.balcony;
// Porto's wall word already stores party-wall coverage. Family 3 of the
// motif word can carry the same choice without moving the historic wall bits.
const PORTO_ROW = 3 << 10;
const FAMILY_MASK = 15 << 10;
const GRANITE = 0, LIMESTONE = 1, BASALT = 2, LIME = 3, OCHRE = 4, BLUE = 5, OXIDE = 6, GREEN = 7;
const limewash = [0xf8f2e7, 0xeee7d7, 0xf3eddf, 0xe9e5db];
const granite = [0x9d9585, 0xa69b8a, 0x918877];
const limestone = [0xc6b89e, 0xb9a68d, 0xd1c4ad];
const basalt = [0x615a53, 0x5c5754, 0x716964];
const ceramic = [0xe3e5dc, 0xd5e1e4, 0xe9e1d0];
const finish = (mix, masonry, colours, trim, details) => ({ mix, masonry, colours, trim, ...details });

// Finish weights describe design intent for the unrecorded buildings in
// historic rows. See NOTES for the reference material and scope of the audit.
export const regionalRowPalettes = {
  minho: finish([30, 35, 29, 6], granite,
    [0xe0b758, 0xe9cb77, 0xd9a6a2, 0xaab99b, 0xa9bbc0], [[GRANITE, 100]],
    { ashlar: true, retainPaint: true }),
  douro: finish([25, 16, 29, 30], granite,
    [0xdcb98a, 0xd49d86, 0xc68572, 0xb9bd9a, 0xafc2c8], [[GRANITE, 100]], { ashlar: true }),
  trasOsMontes: finish([23, 40, 30, 7], granite,
    [0xe3b44e, 0xedcc79, 0xd9aa59, 0xd6ac91, 0xb5bda8], [[GRANITE, 100]],
    { ashlar: true, ceramicMaxAltitude: 850 }),
  beiras: finish([26, 56, 15, 3], granite,
    [0xd8b269, 0xe9d394, 0xd4aaa0, 0xbdc3ae], [[GRANITE, 100]], { ashlar: true }),
  estremadura: finish([8, 52, 29, 11], limestone,
    [0xe3ba75, 0xd19880, 0xdabca0, 0xb1bcb0], [[LIMESTONE, 64], [OCHRE, 17], [BLUE, 12], [OXIDE, 7]]),
  lisboa: finish([5, 26, 43, 26], limestone,
    [0xe9c575, 0xd8a5a1, 0xcbb295, 0xaebda6, 0xa9c0c9], [[LIMESTONE, 100]]),
  alentejo: finish([1, 87, 11, 1], limestone,
    [0xf0dfb8, 0xebd2a3, 0xeedcd3], [[LIME, 61], [OCHRE, 21], [BLUE, 14], [OXIDE, 4]]),
  algarve: finish([3, 73, 20, 4], limestone,
    [0xe7bf79, 0xe5cc8a, 0xdcb3a9, 0xb3c2b9], [[LIME, 46], [OCHRE, 23], [BLUE, 18], [OXIDE, 8], [GREEN, 5]],
    { whitewashInferredStone: true }),
  madeira: finish([11, 59, 26, 4], basalt,
    [0xe5c484, 0xd0a290, 0xe7d2ab, 0xb1b99d], [[BASALT, 90], [GREEN, 10]],
    { whitewashInferredStone: true }),
  azores: finish([14, 53, 31, 2], basalt,
    [0xe9c480, 0xcfa297, 0xb3c1a8, 0xaabdcb], [[BASALT, 85], [BLUE, 5], [OXIDE, 5], [GREEN, 5]]),
};

const styleRegions = new Map([
  [STYLE.MINHO_GRANITE, 'minho'], [STYLE.PORTO_HISTORIC, 'douro'], [STYLE.PORTO_MODERN, 'douro'],
  [STYLE.TRAS_OS_MONTES, 'trasOsMontes'], [STYLE.BEIRA_GRANITE, 'beiras'], [STYLE.BEIRA_SCHIST, 'beiras'],
  [STYLE.COIMBRA, 'beiras'], [STYLE.CENTRO_LITORAL, 'estremadura'], [STYLE.OESTE_RIBATEJO, 'estremadura'],
  [STYLE.SINTRA_ROMANTIC, 'estremadura'], [STYLE.AVEIRO_NOUVEAU, 'estremadura'],
  [STYLE.LISBOA_BAIXA_CHIADO, 'lisboa'], [STYLE.LISBOA_ALFAMA_MOURARIA, 'lisboa'],
  [STYLE.LISBOA_BAIRRO_ALTO, 'lisboa'], [STYLE.BELEM, 'lisboa'],
  [STYLE.ALENTEJO_WHITE, 'alentejo'], [STYLE.EVORA_HISTORIC, 'alentejo'], [STYLE.ALGARVE, 'algarve'],
  [STYLE.MADEIRA, 'madeira'], [STYLE.AZORES, 'azores'],
]);
const metropolitanStyles = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO, STYLE.PORTO_HISTORIC, STYLE.EVORA_HISTORIC]);
const northernFallback = new Set([STYLE.PORTO_MODERN, STYLE.CENTRO_LITORAL, STYLE.SUBURBAN_GENERIC, STYLE.DEFAULT]);
// Historic cores with a documented material or treatment shared across the
// ordinary plots. Anchors use metres, with CAOP guarding municipal borders.
const localFinishes = [
  ['marble', 'alentejo', '0714', -7.4188, 38.7794, 560],
  ['graniteCasing', 'minho', '1301', -8.0770, 41.2691, 415],
  ['paintedLime', 'alentejo', '0209', -7.6639, 37.6385, 385],
  ['paintedLime', 'alentejo', '0213', -7.5985, 37.9447, 500],
  ['paintedLime', 'alentejo', '0210', -7.4498, 38.1416, 480],
  ['dressedStone', 'alentejo', '0704', -7.5892, 38.8438, 520],
  ['dressedStone', 'alentejo', '1207', -7.1630, 38.8812, 590],
  ['dressedStone', 'alentejo', '1214', -7.4310, 39.2907, 525],
].map(([dressing, region, code, lon, lat, reach]) => {
  const [e, n] = project(ZONE.MAINLAND, lon, lat);
  return { dressing, region, code, e, n, reach };
});

const localChoices = {
  alfama: { mix: [0, 20, 68, 12], colours: [0xe3c38a, 0xe1b4a1, 0xe2c887, 0xcca49b, 0xb5c4ba],
    retainColouredLime: true },
  marble: { mix: [0, 96, 4, 0], trim: [[LIME, 71], [OCHRE, 18], [BLUE, 11]] },
  paintedLime: { mix: [0, 93, 7, 0], trim: [[LIME, 32], [OCHRE, 37], [BLUE, 28], [OXIDE, 3]],
    paintedShopfronts: true },
  dressedStone: { trim: [[LIMESTONE, 32], [LIME, 14], [OCHRE, 37], [BLUE, 15], [OXIDE, 2]],
    paintedHistoricFronts: true },
};
const homes = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE,
  ARCH.DETACHED_HOUSE, ARCH.POMBALINE_BLOCK, ARCH.RURAL_HOUSE]);
const residential = /^(yes|house|residential|detached|semidetached_house|terrace|apartments|mixed_use|villa)$/i;
const excluded = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const bins = 16, wallGap = .65;

function closeTo({ e, n, reach }, x, y) {
  return (e - x) ** 2 + (n - y) ** 2 <= reach ** 2;
}

function rowBounds(ring) {
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const [x, y] of ring) {
    west = Math.min(west, x); east = Math.max(east, x);
    south = Math.min(south, y); north = Math.max(north, y);
  }
  return { west, east, south, north };
}

function rowAt(b, source, location) {
  const tags = b.tags ?? {};
  if ((!styleRegions.has(b.style) && !northernFallback.has(b.style)) ||
      !homes.has(b.facadeArchetype ?? b.archetype) || b.flags & excluded || !(b.height >= 2.2) ||
      b.landmark || b.structureKind || b.userData?.synthetic || b.minHeight > .02 ||
      !(b.levels >= 1 && b.levels <= 5) || tags.historic || tags.amenity || tags.office ||
      (tags.building && !residential.test(tags.building))) return;
  const coded = b.appearanceCode && decodeAppearanceCode(b.appearanceCode);
  if (b.appearanceVariant || coded?.appearanceVariant || modernVernacularEra(coded?.appearanceEra ?? b.appearanceEra) ||
      yearFromStartDate(tags.start_date ?? tags['building:start_date']) >= 1960) return;

  const ring = cleanRing(b.ring);
  if (!ring || !(signedArea(ring) >= 18 && signedArea(ring) <= 460)) return;
  const box = rowBounds(ring);
  if (box.east - box.west > 75 || box.north - box.south > 75) return;
  const x = (box.west + box.east) * .5, y = (box.south + box.north) * .5;
  const e = source.originX + x, n = source.originY + y;
  const context = location(b, e, n);
  const region = context?.region ?? context;
  if (!region) return;
  const { landcover, size } = source;
  const i = Math.floor(x * landcover?.n / size), j = Math.floor(y * landcover?.n / size);
  const cover = landcover?.cls[j * landcover.n + i];
  if (cover === LC.FARMLAND || cover === LC.VINEYARD || cover === LC.FOREST_BROADLEAF || cover === LC.FOREST_CONIFER) return;
  if (b.archetype === ARCH.RURAL_HOUSE && cover !== LC.BUILTUP && cover !== LC.RESIDENTIAL &&
      cover !== LC.PLAZA && cover !== LC.ROAD_SURFACE) return;
  const seed = hash32(b.seed ?? b.id ?? 0, Math.round(e * 100), Math.round(n * 100));
  const rect = { west: box.west + source.originX, east: box.east + source.originX,
    south: box.south + source.originY, north: box.north + source.originY };
  return { b, seed, region, dressing: context?.dressing, rect, e, n,
    ring: ring.map(([x, y]) => [x + source.originX, y + source.originY]), links: [] };
}

function regionLookup(tile) {
  const { zone, originX, originY, size } = tile;
  const intersects = ({ e, n, reach }) => e + reach >= originX && n + reach >= originY &&
    e - reach <= originX + size && n - reach <= originY + size;
  const named = historicCentresNearTile(zone, originX, originY, size, true)
    .map(c => ({ ...c, reach: c.radius }));
  const northern = zone === ZONE.MAINLAND ? surveyPlaces.filter(p => !p.metro && intersects(p)) : [];
  const inland = zone === ZONE.MAINLAND ? inlandSettlements.filter(intersects) : [];
  const dressing = zone === ZONE.MAINLAND ? localFinishes.filter(intersects) : [];
  const generic = (settlementAnchors[zone] ?? []).filter(([, , rank]) => rank >= 1)
    .map(([e, n, rank]) => ({ e, n, reach: rank === 2 ? 500 : 385 })).filter(intersects);
  return (b, e, n) => {
    const region = styleRegions.get(b.style), code = b.caop?.municipalityCode;
    const local = dressing.find(p => p.code === code && p.region === region && closeTo(p, e, n));
    if (local) return local;
    if (northernFallback.has(b.style) && northern.some(p => (!code || p.code === code) && closeTo(p, e, n))) return 'minho';
    if (!region) return;
    if (metropolitanStyles.has(b.style) || named.some(c => c.style === b.style && closeTo(c, e, n)) ||
        northern.some(p => region === 'minho' && (!code || p.code === code) && closeTo(p, e, n)) ||
        inland.some(p => p.style === b.style && (!code || p.code === code) && closeTo(p, e, n)) ||
        generic.some(p => closeTo(p, e, n))) return region;
  };
}

function weighted(entries, seed) {
  let pick = (seed / 0x100000000) * entries.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [value, weight] of entries) {
    pick -= weight;
    if (pick < 0) return value;
  }
  return entries.at(-1)[0];
}

function explicitKind(b) {
  const tags = b.tags ?? {}, material = tags['building:material'];
  if (b.material === MAT.AZULEJO || /^(azulejos?|tiles?|ceramic_tiles)$/i.test(material ?? '')) return azulejo;
  if ([MAT.GRANITE, MAT.SCHIST, MAT.STONE, MAT.BASALT, MAT.LIMESTONE].includes(b.material) ||
      /^(stone|granite|schist|slate|limestone|basalt|masonry)$/i.test(material ?? '')) return stone;
  if (b.facadeColor >= 0) return coloured(b.facadeColor) ? plaster : white;
  if (b.material === MAT.PLASTER || /^(plaster|render|stucco|whitewash)$/i.test(material ?? '')) return white;
}

function coloured(rgb) {
  const r = rgb >> 16 & 255, g = rgb >> 8 & 255, b = rgb & 255;
  return Math.max(r, g, b) - Math.min(r, g, b) >= 31;
}

function fixedFinish(b) {
  const tags = b.tags ?? {};
  return b.material > MAT.AUTO || b.facadeColor >= 0 || tags['building:material'] ||
    tags['building:colour'] || tags['building:color'] || tags.colour || tags.color;
}

function assignments(row) {
  const { b, region } = row;
  const regional = regionalRowPalettes[region];
  const local = localChoices[b.style === STYLE.LISBOA_ALFAMA_MOURARIA ? 'alfama' : row.dressing];
  const palette = local ? { ...regional, ...local } : regional;
  const fixed = explicitKind(b);
  const previous = fixedFinish(b);
  // High granite uplands have little tradition of domestic industrial tiles.
  const highUpland = b.groundZ >= (palette.ceramicMaxAltitude ?? Infinity);
  const mix = palette.mix.map((weight, kind) => [kind, kind === azulejo && highUpland ? 0 : weight]);
  const colours = [palette.masonry, limewash, palette.colours, ceramic];
  return { palette, previous, colours, fixed, mix };
}

function proposal(row, choices, attempt = 0) {
  const seed = hash32(row.seed, attempt, 0x7061696e);
  const kind = choices.fixed ?? weighted(choices.mix, seed);
  const hues = choices.colours[kind];
  const color = row.b.facadeColor >= 0 ? row.b.facadeColor : hues[hash32(seed, 0x68756573) % hues.length];
  let trim = weighted(choices.palette.trim, hash32(seed, 0x6672616d));
  if (trim === LIME) {
    // The local lime palette leaves quiet residential fronts in the row.
    // Keep an ochre option on inhabited commercial frontages and retain
    // the earlier blue/ochre distinction on identified historic fronts.
    if (choices.palette.paintedShopfronts && row.b.flags & BF.HAS_SHOPS) trim = OCHRE;
    if (choices.palette.paintedHistoricFronts && row.b.flags & BF.HISTORIC) {
      trim = (((row.b.seed ?? row.seed) >>> 8) & 65535) < .46 * 65536 ? BLUE : OCHRE;
    }
  }
  return { kind, color, trim, ashlar: choices.palette.ashlar && row.b.levels > 1 && kind !== stone };
}

function overlapsWall(a, b) {
  for (let i = 0; i < a.length; i++) {
    const [x, y] = a[i], [ex, ey] = a[(i + 1) % a.length];
    const span = Math.hypot(ex - x, ey - y);
    if (span < 1.4) continue;
    const ux = (ex - x) / span, uy = (ey - y) / span;
    for (let j = 0; j < b.length; j++) {
      const [x1, y1] = b[j], [x2, y2] = b[(j + 1) % b.length];
      // Both CCW rings have opposite wall normals on a shared side.
      const maxOffset = Math.max(Math.abs(ux * (y1 - y) - uy * (x1 - x)), Math.abs(ux * (y2 - y) - uy * (x2 - x)));
      if (maxOffset > wallGap) continue;
      const from = (x1 - x) * ux + (y1 - y) * uy, to = (x2 - x) * ux + (y2 - y) * uy;
      if (Math.min(from, span) - Math.max(to, 0) >= 1.4) return true;
    }
  }
  return false;
}

function rowAdjacency(rows) {
  const cache = new Map();
  for (const row of rows) {
    const { west, east, south, north } = row.rect;
    const nearby = new Set();
    for (let x = Math.floor((west - wallGap) / bins); x <= Math.floor((east + wallGap) / bins); x++) {
      for (let y = Math.floor((south - wallGap) / bins); y <= Math.floor((north + wallGap) / bins); y++) {
        const key = `${x}/${y}`;
        const bin = cache.get(key);
        if (bin) {
          for (const other of bin) nearby.add(other);
          bin.push(row);
        } else cache.set(key, [row]);
      }
    }
    for (const other of nearby) {
      const rect = other.rect;
      if (rect.east + wallGap >= west && rect.west - wallGap <= east && rect.north + wallGap >= south &&
          rect.south - wallGap <= north && overlapsWall(row.ring, other.ring)) {
        row.links.push(other);
        other.links.push(row);
      }
    }
  }
}

function match(a, b) {
  if (a.kind !== b.kind) return 0;
  return 1 + Number(a.color === b.color && a.trim === b.trim) * 2;
}

export function regionalFacadeRows(tile, buildings, opts) {
  if (opts.historicRowFinishes === false || (tile.level ?? 0) !== 0 || opts.detail !== 1 ||
      (opts.quality !== 'high' && opts.quality !== 'medium') || !Number.isFinite(tile.originX + tile.originY)) return;
  const location = regionLookup(tile);
  const rows = buildings.map(b => rowAt(b, tile, location)).filter(Boolean);
  if (!rows.length) return;

  // Use only the owning tile's decoded records. Tiles may be rebuilt without
  // a complete neighbour response. A house never changes colour when its
  // neighbours stream in. Cross-tile pairs retain their independent draws.
  rows.sort((a, b) => a.seed - b.seed || a.e - b.e || a.n - b.n || (a.b.id ?? 0) - (b.b.id ?? 0));
  rowAdjacency(rows);
  for (const row of rows) row.options = assignments(row);
  for (const row of rows) row.choice = proposal(row, row.options);
  for (const row of rows) {
    if (row.options.previous || !row.links.length) continue;
    const score = candidate => row.links.reduce((total, other) => total + match(candidate, other.choice), 0);
    let best = score(row.choice);
    // Keep an acceptable weighted draw. Redraw close colour repeats against
    // both the resolved and the as-yet unresolved neighbouring buildings.
    if (best < 3) continue;
    for (let attempt = 1; attempt <= 8 && best >= 3; attempt++) {
      const candidate = proposal(row, row.options, attempt), value = score(candidate);
      if (value >= best) continue;
      row.choice = candidate;
      best = value;
    }
  }
  const lookup = new Map(rows.map(row => [row.b.ring, row]));
  return { lookup, adjacent: rows.flatMap(row => row.links.filter(other => other.seed < row.seed).map(other => [row, other])) };
}

export function regionalRowPaint(row, f, home, linearBytes) {
  if (!row || row.options.previous || f.key !== 'bld.facade' || f.variant || f.utility ||
      f.modern || f.metro || f.metroBelt || f.estate || f.schist || f.farm || f.village || f.coastalTown || home?.rural ||
      f.fabric && f.fabric !== VILLA) return;
  const { trim, ashlar } = row.choice;
  // Keep the original coloured limewash where the district profile has
  // already picked it. The row mix supplies the remaining neutral fronts.
  const inheritedLime = row.options.palette.retainColouredLime &&
    f.material === MAT.PLASTER && !(f.appearance[3] & 7) && coloured(f.color);
  // Keep the original adjacency picks and trim. Only the walls that
  // actually drew untagged masonry receive an inferred lime field.
  const whitewash = row.options.palette.whitewashInferredStone && row.choice.kind === stone;
  const kind = inheritedLime ? plaster : whitewash ? white : row.choice.kind;
  const color = inheritedLime ? f.color :
    whitewash ? limewash[hash32(row.seed,0x6c696d65) % limewash.length] : row.choice.color;
  const width = Math.min(row.rect.east - row.rect.west, row.rect.north - row.rect.south);
  const graniteCasing = row.dressing === 'graniteCasing' && !f.porto && row.b.levels > 1 &&
    (width < 10 || row.links.length > 0) && !(f.appearance[3] & 7) && f.material === MAT.PLASTER;
  if (row.options.palette.retainPaint) {
    // Retain the approved coloured render and its existing granite base, as
    // well as the existing VILLA shader's differently painted frontage bays.
    const tile = f.material === MAT.AZULEJO || (f.appearance[3] & 7) === 1;
    const render = f.material === MAT.PLASTER && !tile;
    const { west, east, south, north } = row.rect;
    // A wide footprint can contain several existing facade bays. Preserve
    // established render and tiles across the span of those multi-bay rows.
    const longRow = row.b.levels > 1 && Math.max(east - west, north - south) >= 24;
    if (!row.links.length || f.fabric === VILLA || longRow && (tile || render) ||
        render && (coloured(f.color) || kind === white) || tile && kind === azulejo)
      return graniteCasing ? { dressing: ROW_GRANITE_CASING } : undefined;
  }
  const dressing = row.dressing === 'marble' && trim === LIME ? ROW_MARBLE_CASING : 0;
  const word = (kind << KIND_SHIFT) | (trim << TRIM_SHIFT) | (ashlar ? ASHLAR_BASE : 0);
  const rgb = f.porto ? mutedPortoColor(color) : color;
  return {
    wall: f.porto ? undefined : ROW_FINISH | word | dressing,
    dressing: graniteCasing ? ROW_GRANITE_CASING : undefined,
    motif: f.porto ? PORTO_ROW | (word >> TRIM_SHIFT) : undefined,
    paint: [linearBytes[rgb >> 16 & 255], linearBytes[rgb >> 8 & 255], linearBytes[rgb & 255]],
  };
}

export function decodeRegionalRow(wall, motif = 0) {
  const porto = (wall & PORTO_WALL.house) !== 0;
  if (porto ? (motif & FAMILY_MASK) !== PORTO_ROW : !(wall & ROW_FINISH)) return;
  const word = porto ? motif << TRIM_SHIFT : wall;
  return { kind: (word >> KIND_SHIFT) & 3, trim: (word >> TRIM_SHIFT) & 7 };
}

const trimColours = [0x978c7a, 0xc3b496, 0x605850, 0xeae3d5, 0xd9a133, 0x4672a8, 0xa45449, 0x427553];
const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
export const linearTrim = rgb => [16,8,0].map(shift=>linear((rgb>>shift&255)/255));
export const rowTrimLinear = trim => linearTrim(trimColours[trim]);
const glslColour = rgb => `vec3(${[16, 8, 0].map(shift => linear((rgb >> shift & 255) / 255).toFixed(4)).join(',')})`;
const glslTrim = trimColours.map((rgb, i) => `rowTrim == ${i} ? ${glslColour(rgb)}`).join(' : ');

export const regionalRowGLSL = {
  flags: `
  bool regionalRow = porto ? (metroWord & ${FAMILY_MASK}) == ${PORTO_ROW} : (wall & ${ROW_FINISH}) != 0;
  bool rowGraniteCasing = !porto && (wall & ${ROW_GRANITE_CASING}) != 0;
  bool rowMarbleCasing = regionalRow && !porto && (wall & ${ROW_MARBLE_CASING}) != 0;
  int rowWord = porto ? metroWord << ${TRIM_SHIFT} : wall;
  bool rowCeramic = regionalRow && ((rowWord >> ${KIND_SHIFT}) & 3) == ${azulejo};
  bool rowStone = regionalRow && ((rowWord >> ${KIND_SHIFT}) & 3) == ${stone};`,
  paint: `
  bool rowPaintedTrim = false;
  float rowDressingBaseHeight = rowMarbleCasing ? .49 + seed * .12 : .46;
  if (regionalRow) {
    int rowKind = (rowWord >> ${KIND_SHIFT}) & 3;
    int rowTrim = (rowWord >> ${TRIM_SHIFT}) & 7;
    trim = ${glslTrim} : vec3(.70);
    bool algarveRow = style == ${STYLE.ALGARVE};
    bool evoraDistrict = district && whiteTown;
    bool southernRow = algarveRow || whiteTown || style == ${STYLE.ALENTEJO_WHITE};
    // Keep established decorative pigments where the historic plans already
    // supply them. The row palette still selects the painted field.
    if (evoraDistrict) trim = localTrim;
    else if (algarveRow && southern) trim = localStone;
    else if (algarveRow && rowTrim == ${LIME} && (southernTown >= 2 || paintedBarra))
      trim = bldSouthernPigment(seed);
    if (rowMarbleCasing) {
      // Narrow diffuse veins in a matte, pale stone. The lime field remains
      // separate from the cut stone on each jamb and in the plinth.
      float curve = .21 * sin(v * 2.8 + seed * 9.0) + .11 * sin(u * 3.6 - v * 1.4);
      float vein = bldPeriodicLine((u + v * .58 + curve) / 1.1,.035,max(footprint.x,footprint.y) / 1.1);
      trim = mix(vec3(.79,.775,.731),vec3(.62,.605,.568),vein * .67);
    }
    rowPaintedTrim = southernRow && (evoraDistrict || rowTrim > ${LIME} ||
      (algarveRow && (southern || southernTown >= 2 || paintedBarra)));
    if (evoraDistrict) localTrim = trim;
    vec3 field = vBldColor * (.96 + .08 * seed);
    float wash = sin(1.47 * u + seed * 31.0) * sin(v * 2.69 - u * .43);
    paint = field * (.982 + .036 * wash * bldVisibility(max(footprint.x, footprint.y)));
    if (rowKind == ${stone}) {
      vec2 size = vec2(.74,.355);
      float stoneFace = bldBrick(vBldMetres,size,footprint);
      #ifndef BLD_MATERIAL_MAPS
        if (surfaceWeather > .001)
          stoneFace = mix(stoneFace,bldDressedStone(vBldMetres,size,footprint,seed),surfaceWeather);
      #endif
      paint *= mix(stoneFace,1.0,wallMapWeight);
    }
    if (rowKind == ${azulejo}) paint = bldAzulejo(field, vBldMetres, style, seed, footprint);
    bool ashlar = (rowWord & ${ASHLAR_BASE}) != 0;
    bool limeBarra = rowTrim >= ${LIME};
    float course = bldPeriodicLine(v / .69, .25, footprint.y / .69);
    float pier = bldLess(buildingEdge, min(buildingWidth * .12, limeBarra ? .075 : .22 + .16 * course), footprint.x);
    float baseHeight = ashlar ? groundH - .10 : limeBarra ? .34 + .15 * seed : .36;
    if (rowPaintedTrim) baseHeight = evoraDistrict ? .94 : max(street.x,.55) + .28 * seed;
    if (rowMarbleCasing) baseHeight = rowDressingBaseHeight;
    float plinth = bldLess(abovePavement, baseHeight, pavementPx);
    float frieze = bldLine(roofline - v - .17, .081, footprint.y) * float(!limeBarra);
    vec3 band = trim;
    if (!limeBarra) band *= bldBrick(vBldMetres, vec2(.74,.355), footprint);
    float rowBand = rowMarbleCasing ? plinth : max(plinth, max(pier, frieze));
    paint = mix(paint,band,rowBand);
    wallField *= 1.0-.72*rowBand;
    if (rowPaintedTrim) {
      float cap = bldLine(abovePavement-baseHeight-.081,.024,pavementPx);
      float crest = roofline-v;
      float ornament = algarveRow && roofline < 11.6 ? bldPlatibanda(crest,buildingU,footprint) : 0.0;
      paint = mix(paint,trim,max(cap,ornament));
    }
    paint *= mix(.80, 1.0, smoothstep(-.15,.42,abovePavement));
  }
  if (rowGraniteCasing) {
    trim = vec3(.32,.288,.238) * bldBrick(vBldMetres,vec2(.55,.29),footprint);
    paint = mix(paint,trim,bldLess(abovePavement,rowDressingBaseHeight,pavementPx));
  }`,
  casing: `
  if ((regionalRow || rowGraniteCasing) && !porto && !shop && !arcade) {
    if (rowMarbleCasing) surround = vec2(.143,.153) / baySize;
    else if (rowGraniteCasing) surround = (entry ? vec2(.212,.208) : vec2(.188,.191)) / baySize;
    else if (rowPaintedTrim) surround = (entry ? vec2(.195,.215) : vec2(.175,.191)) / baySize;
    else surround = (((rowWord >> ${TRIM_SHIFT}) & 7) >= ${LIME} ? vec2(.094,.112) : vec2(.153,.174)) / baySize;
  }`,
  openings: `if ((regionalRow || rowGraniteCasing) && !shop) surroundStone = trim;`,
};
