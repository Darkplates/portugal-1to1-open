import { scale } from '../engine/quality-budgets.js';
// Street-level greenery: window boxes, doorstep pots and climbing plants.
// Worker-safe. Uses only the existing box/cylinder/leaves batches and the
// shared hash, so no new draw call is added. Counts are capped per tile and
// the collector budget still applies.
import { ARCH, BF, ROAD, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { beam, local, piece } from './batches.js';
import { wallAt } from './sites.js';
import { styleProfile } from '../../shared/regions.js';

const RESID = new Set([ARCH.GENERIC, ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE,
  ARCH.ART_DECO_APARTMENT, ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY, ARCH.TOWER,
  ARCH.DETACHED_HOUSE, ARCH.TERRACED_HOUSE, ARCH.RURAL_HOUSE]);

// Believable, slightly muted flower colours (no neon saturation). Geranium
// heads carry red, pink, white and a deep crimson; petunias are purples.
export const FLOWERS = Object.freeze({
  geranium: [0xc2342c, 0xd65070, 0xe8e2d4, 0xa8283c],
  petunia: [0x8a4f92, 0xb56a8e, 0x6f5a9c],
  herbs: [0x5d8a46, 0x6d9a4e, 0x4e7a3c],
  bougainvillea: [0xa83a68, 0xc05a2e],
  jasmine: [0xe2ddc8, 0xd8dfc2],
  creeper: [0x7a5a34, 0x8e3a2e, 0x5d7a3a],
  ivy: [0x3f6a34, 0x4f7a3c],
});
export const TERRACOTTA = Object.freeze([0xa45239, 0xb0603e, 0x96502f]);
export const GLAZED = Object.freeze([0x2e5a6e, 0x3e6e52, 0x7a8a9a]);
// Leaf greens: a mid green, a brighter green and a deeper shade, so every
// planting can show two greens at once.
export const LEAF = Object.freeze([0x4f7a3c, 0x5d8a46, 0x3f6a34]);
// Window-box shells: terracotta, painted metal/wood in green and white.
export const WINDOW_BOX = Object.freeze([0xa95a3c, 0xc07a52, 0x4e7a5a, 0xdcd6c6, 0x8a4a30, 0x628a66]);
// Every colour the greenery parts can carry. Tests use it to recognise the
// planted instances inside the shared primitive batches, which carry no
// feature name per instance.
export const GREENERY_COLORS = Object.freeze([...new Set([
  ...Object.values(FLOWERS).flat(), ...TERRACOTTA, ...GLAZED, ...LEAF, ...WINDOW_BOX,
  0x5c4a34, 0x3e4a3e, 0x6e5138, 0x6b5138, 0xc9a83a, 0x6e7a3a])]);

function potParts(anchor, seed, size, tree, potColor) {
  const parts = [];
  const w = size, h = size * 1.02;
  parts.push(piece(anchor, 'cylinder', 0, h * .32, 0, w, h * .64, w, potColor));
  parts.push(piece(anchor, 'cylinder', 0, h * .68, 0, w * 1.16, h * .10, w * 1.16, potColor));
  parts.push(piece(anchor, 'box', 0, h * .04, 0, w * .9, h * .08, w * .9, 0x6e5138));
  if (tree) {
    // A potted olive or lemon: a forked trunk under a crown of small cards at
    // several heights and angles, never one ball on a stick.
    const trunk = 0x6b5138;
    parts.push(piece(anchor, 'cylinder', 0, h + .24, 0, .06, .48, .06, trunk));
    parts.push(piece(anchor, 'cylinder', .05, h + .42, .03, .04, .32, .04, trunk, .3));
    for (let i = 0; i < 7; i++) {
      const r = hash32(seed, i + 7);
      const scale = .18 + ((r >>> 24) & 63) / 63 * .16;
      parts.push(piece(anchor, 'leaves',
        ((r & 255) / 255 - .5) * size * 1.3, h + .34 + ((r >>> 16) & 255) / 255 * .52,
        (((r >>> 8) & 255) / 255 - .5) * size * .7,
        scale * 1.3, scale, scale, LEAF[(seed + i) % 3], ((r >>> 5) & 15) * .4));
    }
    if (seed % 3 === 0) {
      const fruit = (seed >>> 5) % 2 ? 0xc9a83a : 0x6e7a3a;
      for (const [x, y, z] of [[.12, h + .46, .10], [-.10, h + .64, -.08]]) {
        parts.push(piece(anchor, 'leaves', x, y, z, .10, .09, .10, fruit, x * 2));
      }
    }
  } else {
    // A doorstep shrub: several small cards in two greens, two flower heads
    // and, on half of them, a stem spilling over the rim.
    const flowers = seed % 3 === 2 ? FLOWERS.petunia : FLOWERS.geranium;
    for (let i = 0; i < 4; i++) {
      const r = hash32(seed, i + 3);
      const scale = w * (.7 + ((r >>> 24) & 63) / 63 * .5);
      parts.push(piece(anchor, 'leaves',
        ((r & 255) / 255 - .5) * w * 1.4, h * .9 + ((r >>> 16) & 255) / 255 * h * .5,
        (((r >>> 8) & 255) / 255 - .5) * w * .9,
        scale, scale * .8, scale * .7, LEAF[(seed + i) % 3], ((r >>> 5) & 15) * .4));
    }
    for (const [i, x] of [-.3, .26].entries()) {
      parts.push(piece(anchor, 'leaves', x * w, h * (1.04 + i * .12), w * .3, w * .5, h * .36, w * .45,
        flowers[(seed + i * 2) % flowers.length], i * .6));
    }
    if (seed % 2) {
      parts.push(piece(anchor, 'leaves', w * .38, h * .42, w * .28, w * .3, h * .52, w * .24,
        FLOWERS.ivy[seed % 2]));
    }
  }
  return parts;
}

function windowBoxParts(sill, seed, width, kind) {
  const w = Math.min(width, 1.3);
  const boxColor = WINDOW_BOX[(seed >>> 4) % WINDOW_BOX.length];
  const bed = { ...sill, h: sill.h + .10 };
  const flowers = FLOWERS[kind] ?? FLOWERS.geranium;
  const green = LEAF[seed % 3], shade = LEAF[(seed + 1) % 3];
  const parts = [
    piece(sill, 'box', 0, .06, .20, w, .12, .26, boxColor),
    // A green mass overflowing the box: the main mound spills past both ends
    // and over the front edge, and a second clump in another green breaks it.
    piece(bed, 'leaves', 0, .075, .22, w * 1.06, .21, .34, green),
    piece(bed, 'leaves', (seed & 1 ? .22 : -.22) * w, .145, .20, w * .58, .17, .25, shade),
  ];
  // Trailing ivy or geranium stems hang 20-40 cm below the box on most boxes.
  if (seed % 3 !== 2) {
    const trail = .30 + ((seed >>> 3) % 3) * .09;
    parts.push(piece(sill, 'leaves', ((seed >>> 5) % 3 - 1) * w * .28, .10 - trail / 2, .30,
      .11 + (seed & 1) * .03, trail, .09, seed % 2 ? FLOWERS.ivy[seed % 2] : shade));
  }
  // Flower clusters, not single dots: two or three 20-30 cm heads per box.
  const heads = 2 + (seed & 1);
  for (let i = 0; i < heads; i++) {
    const x = heads === 2 ? (i ? .24 : -.24) * w : (i - 1) * w * .28;
    parts.push(piece(bed, 'leaves', x, .18 + ((seed >>> (i + 2)) % 3) * .03, .28,
      .20 + (i & 1) * .07, .15 + (i & 1) * .04, .17,
      flowers[(seed + i * 3) % flowers.length]));
  }
  return parts;
}

// Regional density: share (0..100) of eligible residential bays with boxes.
export function windowBoxShare(style, archetype) {
  if ([ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY, ARCH.TOWER].includes(archetype)) return 6;
  switch (style) {
    case STYLE.LISBOA_ALFAMA_MOURARIA:
    case STYLE.LISBOA_BAIRRO_ALTO:
      return 82;
    case STYLE.PORTO_HISTORIC:
    case STYLE.MADEIRA:
    case STYLE.ALGARVE:
      return 58;
    case STYLE.AZORES:
    case STYLE.CENTRO_LITORAL:
    case STYLE.OESTE_RIBATEJO:
      return 34;
    case STYLE.LISBOA_BAIXA_CHIADO:
    case STYLE.COIMBRA:
    case STYLE.AVEIRO_NOUVEAU:
      return 28;
    case STYLE.ALENTEJO_WHITE:
    case STYLE.EVORA_HISTORIC:
      return 22;
    default:
      return 12;
  }
}

function boxKind(style, seed) {
  if (style === STYLE.MADEIRA || style === STYLE.AZORES) return seed % 4 === 0 ? 'herbs' : 'geranium';
  if (style === STYLE.ALGARVE || style === STYLE.ALENTEJO_WHITE) return seed % 3 === 0 ? 'petunia' : 'geranium';
  return seed % 5 === 3 ? 'herbs' : seed % 5 === 4 ? 'petunia' : 'geranium';
}

function climberKind(style) {
  if (style === STYLE.ALGARVE || style === STYLE.LISBOA_ALFAMA_MOURARIA ||
    style === STYLE.LISBOA_BAIRRO_ALTO || style === STYLE.LISBOA_BAIXA_CHIADO ||
    style === STYLE.MADEIRA) return 'bougainvillea';
  if (style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC) return 'jasmine';
  return 'climber';
}

function clearPavement(sites, anchor, half) {
  for (const [dx, dz] of [[0, 0], [half, 0], [-half, 0], [0, half]]) {
    const c = Math.cos(anchor.yaw), s = Math.sin(anchor.yaw);
    const x = anchor.x + c * dx + s * dz, y = anchor.y + s * dx - c * dz;
    if (!sites.inside(x, y, .02) || sites.buildingAt(x, y)) return false;
    const road = sites.roadAt(x, y, 14, route => route.cls < ROAD.PEDESTRIAN);
    // Keep the half-depth plus 12 cm out of traffic lanes.
    if (road && road.d2 < (road.segment.route.width / 2 + half + .12) ** 2) return false;
  }
  return true;
}

// No greenery part may end up under the street. On steep old-quarter slopes a
// footprint datum or a wall endpoint can sit metres away from the pavement
// under the actual piece, so every piece is checked where it is drawn.
function seated(sites, parts) {
  for (const spec of parts) {
    const [, x, y, h, width, , depth, yaw] = spec;
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    const dx = (width * c + depth * s) / 2, dy = (width * s + depth * c) / 2;
    if (!sites.inside(x - dx, y - dy) || !sites.inside(x + dx, y + dy) ||
        h < sites.ground(x, y, h) - .05) return false;
  }
  return true;
}

export function doorColumn(wall, style, seed) {
  const b = wall.model.building;
  if (b.flags & BF.HAS_SHOPS || b.minHeight > .05 || wall.length < 3 || wall.length > 16) return null;
  const spacing = styleProfile(style).bays.width;
  const count = Math.max(1, Math.round(wall.length / spacing));
  const frac = .34 + (((seed >>> 8) & 65535) / 65536) * .32;
  const at = (Math.floor(count * frac) + .5) * wall.length / count;
  if (at < 1 || at > wall.length - 1) return null;
  return at;
}

export function placeWindowBox(sites, out, wall, bay, style, seed) {
  if (seed % 100 >= windowBoxShare(style, wall.model.building.archetype)) return false;
  const sill = { ...wallAt(wall, bay.at, 0), h: bay.centre - bay.halfH - .04 };
  if (sill.h < wall.model.building.groundZ + 2.0) return false;
  const parts = windowBoxParts(sill, seed, Math.max(.62, bay.width * .9), boxKind(style, seed));
  if (!seated(sites, parts)) return false;
  return out.add('windowBox', parts);
}

export function placeDoorstepPots(sites, out, wall, seed) {
  const b = wall.model.building;
  const style = b.style || sites.localStyle(wall.x, wall.y);
  const at = doorColumn(wall, style, seed);
  if (at == null) return false;
  const side = at > wall.length / 2 ? -1 : 1;
  for (const dir of [side, -side]) {
    const offset = at + dir * 1.05;
    if (offset < .6 || offset > wall.length - .6) continue;
    const a = wallAt(wall, offset, .42);
    a.h = sites.ground(a.x, a.y, b.groundZ);
    if (Math.abs(a.h - b.groundZ) > .6) continue;
    if (!clearPavement(sites, a, .30)) continue;
    const kind = seed % 9 === 0 ? 'doorTree' : 'doorPot';
    const size = kind === 'doorTree' ? .42 : .28;
    const potColor = seed % 4 === 3 ? GLAZED[seed % GLAZED.length] : TERRACOTTA[seed % TERRACOTTA.length];
    const parts = potParts(a, seed + dir, size, kind === 'doorTree', potColor);
    if (seated(sites, parts) && out.add(kind, parts)) return true;
  }
  return false;
}

export function placeShopPot(sites, out, front, width, seed, h) {
  const { wall, offset } = front;
  for (const dir of seed % 2 ? [1, -1] : [-1, 1]) {
    const at = offset + dir * (width / 2 + .45);
    if (at < .5 || at > wall.length - .5) continue;
    const a = wallAt(wall, at, .40);
    a.h = sites.ground(a.x, a.y, h);
    if (Math.abs(a.h - h) > .6) continue;
    if (!clearPavement(sites, a, .30)) continue;
    const potColor = seed % 4 === 3 ? GLAZED[seed % GLAZED.length] : TERRACOTTA[seed % TERRACOTTA.length];
    const parts = potParts(a, seed + dir, .28, false, potColor);
    if (seated(sites, parts) && out.add('doorPot', parts)) return true;
  }
  return false;
}

// Bougainvillea: a dense climbing sheet, not a crown. One `leaves` instance is
// six crossed cards, so 70-90 bract instances are 420-540 bract cards, backed by
// a green leaf layer, clustered over 2-4 m of wall and along the balcony rail.
// Every card stays within 0.3 m of the facade and uses the existing batches.
function bougainvilleaParts(base, seed, span, height) {
  const parts = [];
  const wood = [0x6b5138, 0x5c4a34, 0x4e3f2c];
  const pot = TERRACOTTA[seed % TERRACOTTA.length];
  parts.push(piece(base, 'cylinder', 0, .14, .16, .26, .28, .24, pot));
  parts.push(piece(base, 'cylinder', 0, .30, .16, .33, .05, .30, pot));
  parts.push(piece(base, 'box', 0, .335, .16, .24, .03, .20, 0x3e4a3e));
  // A thick woody trunk that tapers as it climbs, then branches fanning out.
  parts.push(piece(base, 'cylinder', 0, .82, .11, .105, 1.06, .105, wood[0]));
  parts.push(piece(base, 'cylinder', .05, 1.62, .10, .075, .92, .075, wood[1]));
  parts.push(piece(base, 'cylinder', -.04, 2.32, .10, .058, 1.0, .058, wood[2]));
  const branches = 4 + seed % 3;
  for (let i = 0; i < branches; i++) {
    const r = hash32(seed, 40 + i);
    const x0 = ((r & 255) / 255 - .5) * .3;
    const x1 = ((r >>> 8 & 255) / 255 - .5) * span * .96;
    const y1 = .75 + ((r >>> 16 & 255) / 255) * (height - .95);
    parts.push(beam(local(base, x0, .55, .09), local(base, x1, y1, .08),
      .040 + ((r >>> 24) & 7) / 7 * .022, .040, wood[i % 3]));
  }
  const rail = Math.min(height - .35, 3.1);
  const top = Math.max(rail + .4, height - .3);
  const push = (x, y, z, w, h, d, color, angle) =>
    parts.push(piece(base, 'leaves', x, y, z, w, h, d, color, angle));
  // Bract mass in clusters, so the sheet is irregular and overlapping rather
  // than a uniform sprinkle.
  const clusters = 13 + seed % 5;
  for (let c = 0; c < clusters; c++) {
    const r = hash32(seed, 300 + c);
    const cx = ((r & 1023) / 1023 - .5) * span;
    const cy = .5 + ((r >>> 10 & 1023) / 1023) * (top - .5);
    const radius = .16 + ((r >>> 20 & 255) / 255) * .20;
    const n = 3 + ((r >>> 5) & 1) + ((r >>> 6) & 1);
    for (let i = 0; i < n; i++) {
      const q = hash32(seed, (c + 1) * 17 + i);
      push(cx + ((q & 255) / 255 - .5) * radius * 2,
        cy + ((q >>> 8 & 255) / 255 - .5) * radius * 1.7,
        .07 + ((q >>> 16 & 255) / 255) * .11,
        .20 + ((q >>> 24 & 63) / 63) * .17,
        .16 + ((q >>> 2 & 63) / 63) * .15,
        .045 + ((q >>> 12 & 15) / 15) * .035,
        ((q >>> 4) & 3) === 0 ? FLOWERS.bougainvillea[1] : FLOWERS.bougainvillea[0],
        ((q >>> 18) & 7) * .18);
    }
  }
  // A denser band spilling along the first-floor balcony rail.
  const railCards = 7 + seed % 4;
  for (let i = 0; i < railCards; i++) {
    const r = hash32(seed, 500 + i);
    push(((i + .5) / railCards - .5) * span * .96 + ((r & 63) / 63 - .5) * .2,
      rail + ((r >>> 8 & 63) / 63 - .5) * .30 + .12,
      .08 + ((r >>> 16 & 63) / 63) * .09,
      .22 + ((r >>> 22 & 31) / 31) * .16,
      .14 + ((r >>> 27 & 15) / 15) * .12,
      .05 + ((r >>> 4 & 7) / 7) * .03,
      i % 3 ? FLOWERS.bougainvillea[0] : FLOWERS.bougainvillea[1],
      ((r >>> 10) & 7) * .18);
  }
  // Green leaf layer behind the magenta, hugging the wall.
  const greens = 8 + seed % 4;
  for (let c = 0; c < greens; c++) {
    const r = hash32(seed, 700 + c);
    const cx = ((r & 1023) / 1023 - .5) * span;
    const cy = .45 + ((r >>> 10 & 1023) / 1023) * (top - .3);
    for (let i = 0; i < 2 + ((r >>> 6) & 1); i++) {
      const q = hash32(seed, c * 7 + i + 71);
      push(cx + ((q & 127) / 127 - .5) * .34,
        cy + ((q >>> 7 & 127) / 127 - .5) * .34,
        .02 + ((q >>> 14 & 63) / 63) * .04,
        .20 + ((q >>> 20 & 63) / 63) * .18,
        .16 + ((q >>> 26 & 31) / 31) * .14,
        .04 + ((q >>> 5 & 7) / 7) * .03,
        LEAF[(seed + i + c) % 3],
        ((q >>> 9) & 7) * .18);
    }
  }
  return parts;
}

function climberParts(base, seed, kind, span, height) {
  const parts = [];
  if (kind === 'bougainvillea') return bougainvilleaParts(base, seed, span, height);
  // A trellis upright under a card mass in the plant's own colours.
  parts.push(piece(base, 'box', 0, height / 2, 0, .035, height, .035, 0x5c4a34));
  const palette = kind === 'jasmine'
    ? [FLOWERS.jasmine[seed % 2], ...LEAF]
    : [FLOWERS.creeper[seed % 3], FLOWERS.ivy[seed % 2], ...LEAF];
  const n = 8 + seed % 4;
  for (let i = 0; i < n; i++) {
    const r = hash32(seed, i);
    const t = i / (n - 1);
    parts.push(piece(base, 'leaves', ((r & 255) / 255 * 2 - 1) * (.2 + .8 * t) * span * .5,
      .5 + t * (height - .5), .02 + ((r >>> 8) & 63) / 63 * .04,
      .16 + ((r >>> 14) & 63) / 63 * .22, .12 + ((r >>> 20) & 63) / 63 * .16,
      .04 + ((r >>> 26) & 7) / 7 * .05, palette[(seed + i) % palette.length],
      ((r >>> 12) & 3) * .12));
  }
  return parts;
}

export function startGreenery(config, tier) {
  const quality = tier ?? (config.detail >= 1.15 ? 'ultra' : config.detail >= .85 ? 'high'
    : config.detail >= .5 ? 'medium' : 'low');
  return {
    quality,
    boxes: 0, pots: 0, climbers: 0,
    maxBoxes: scale({ low: 20, medium: 140, high: 500 }, quality),
    maxPots: scale({ low: 10, medium: 40, high: 80 }, quality),
    maxClimbers: quality === 'low' ? 2 : quality === 'medium' ? 5 : 8,
    perRoad: new Map(),
  };
}

export function climberAllowed(style, quality) {
  void style;
  void quality;
  return true;
}

function frontWall(sites, model) {
  let best = null, score = Infinity;
  for (const wall of model.walls ?? []) {
    if (wall.length < 3.4) continue;
    const face = wallAt(wall, wall.length / 2, .4);
    if (!sites.inside(face.x, face.y)) continue;
    const road = sites.roadAt(face.x, face.y, 13);
    if (!road || (road.x - face.x) * wall.nx + (road.y - face.y) * wall.ny <= 0) continue;
    const distance = road.d2 + 9 / wall.length;
    if (distance < score) { best = { wall, road }; score = distance; }
  }
  return best;
}

// Wall climbers: one climbing wall per building at most, at most two per
// street, never on modern blocks.
export function placeWallGreenery(tile, sites, out, green) {
  if (!green.maxClimbers) return;
  for (const model of sites.buildings) {
    const b = model.building;
    if (!RESID.has(b.archetype) || (b.flags & (BF.LANDMARK | BF.UNDERGROUND))) continue;
    if ([ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY, ARCH.TOWER].includes(b.archetype)) continue;
    if (b.minHeight > .05 || b.levels === 1) continue;
    if (green.climbers >= green.maxClimbers) return;
    const style = b.style || sites.localStyle(model.minX, model.minY);
    if (!climberAllowed(style, green.quality)) continue;
    const seed = hash32(b.id);
    if (seed % 4 !== 0) continue;
    const front = frontWall(sites, model);
    if (!front) continue;
    const roadKey = front.road.segment.route.id ?? front.road.segment.route.name ?? '?';
    if ((green.perRoad.get(roadKey) ?? 0) >= 2) continue;
    const { wall } = front;
    const kind = climberKind(style);
    const span = kind === 'bougainvillea' ? Math.min(4.0, 2.0 + (seed % 7) * .3)
      : Math.min(3.0, 1.2 + (seed % 7) * .3);
    let at = wall.length / 2 + ((seed >>> 6) % 5 - 2) * .8;
    if (kind !== 'climber') {
      const door = doorColumn(wall, style, seed);
      if (door != null) at = door;
    }
    if (at - span / 2 < .5 || at + span / 2 > wall.length - .5) continue;
    const base = { ...wallAt(wall, at, kind === 'bougainvillea' ? .06 : .10) };
    base.h = sites.ground(base.x, base.y, b.groundZ);
    const height = Math.min(4.8, b.height * .7);
    if (height < 2) continue;
    const parts = climberParts(base, seed, kind, span, height);
    if (seated(sites, parts) && out.add(kind, parts)) {
      green.climbers++;
      green.perRoad.set(roadKey, (green.perRoad.get(roadKey) ?? 0) + 1);
    }
  }
  void tile;
}
