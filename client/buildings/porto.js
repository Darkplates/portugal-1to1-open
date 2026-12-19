import { ARCH, BF, LC, MAT, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { signedArea, turn } from './polygon.js';

const houses = new Set([ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE, ARCH.DETACHED_HOUSE, ARCH.GENERIC, ARCH.HOTEL]);
const blocks = new Set([ARCH.CIVIC, ARCH.MONASTERY, ARCH.PALACE, ARCH.SCHOOL, ARCH.HOSPITAL]);
const unsupportedFinish = new Set([MAT.GLASS, MAT.METAL]);
const cellSize = 16;
// PTT1 rounds footprints to centimetres. Probe close to the wall so an
// opposing frontage across a narrow lane does not count as a party wall.
const partyWallProbe = .16;
const fraction = (seed, salt) => hash32(seed, salt) / 4294967296;
const flatRing = ring => typeof ring[0] === 'number' ? ring : ring.flat();

// Packed above the three ceramic placement bits and below the facade depth bit.
export const PORTO_WALL = Object.freeze({ house: 8, frontage: 16, running: 32, balcony: 64, arcade: 128 });
// Seven bits above the depth-bias flag store the top of the party wall as a
// fraction of the facade height. Round up to keep the partly buried row shut.
export const PARTY_WALL_SHIFT = 9;
export const PARTY_WALL_STEPS = 127;
// Stored in the facade finish word, separate from the wall and depth bits.
export const PORTO_BLOCK_FINISH = 512;

export function portoHouse(building, profile) {
  const arch = building.archetype ?? ARCH.GENERIC;
  return building.style === STYLE.PORTO_HISTORIC && !building.landmark && !(building.flags & BF.LANDMARK) &&
    (houses.has(arch) || blocks.has(arch)) &&
    !unsupportedFinish.has(building.material) && profile.decoration.includes('porto-street-house');
}

export function mutedPortoColor(color) {
  const r = (color >> 16) & 255, g = (color >> 8) & 255, b = color & 255;
  const highest = Math.max(r, g, b), spread = highest - Math.min(r, g, b);
  if (spread <= highest * .33) return color;
  // Lift the low channels while keeping the channel order and hue of OSM paint.
  const tone = channel => Math.round(highest - (highest - channel) * highest * .33 / spread);
  return (tone(r) << 16) | (tone(g) << 8) | tone(b);
}

function crossings(ring, ox, oy, ux, uy, into) {
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ax = ring[j] - ox, ay = ring[j + 1] - oy;
    const bx = ring[i] - ox, by = ring[i + 1] - oy;
    const a = ux * ay - uy * ax, b = ux * by - uy * bx;
    if ((a > 0) === (b > 0)) continue;
    const t = a / (a - b);
    into.push(ux * (ax + (bx - ax) * t) + uy * (ay + (by - ay) * t));
  }
}

export function portoStreetContext(tile, neighbours = []) {
  const cells = new Map();
  function index(source, dx, dy) {
    for (const building of source.buildings ?? []) {
      if (!building.ring?.length || building.flags & (BF.UNDERGROUND | BF.OUTLINE_HAS_PARTS) ||
          building.archetype === ARCH.ROOF_ONLY || building.minHeight > 2.8) continue;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const ring = flatRing(building.ring);
      for (let i = 0; i < ring.length; i += 2) {
        minX = Math.min(minX, ring[i] + dx); maxX = Math.max(maxX, ring[i] + dx);
        minY = Math.min(minY, ring[i + 1] + dy); maxY = Math.max(maxY, ring[i + 1] + dy);
      }
      if (!Number.isFinite(minX + minY + maxX + maxY) || maxX - minX > 1024 || maxY - minY > 1024) continue;
      if (tile.size > 0 && (maxX < -32 || maxY < -32 || minX > tile.size + 32 || minY > tile.size + 32)) continue;
      const top = (building.groundZ ?? building.baseZ ?? 0) + building.height;
      const holes = building.holes?.filter(hole => hole?.length).map(flatRing);
      const record = { building, ring, holes, dx, dy, top, minX, minY, maxX, maxY };
      for (let y = Math.floor(minY / cellSize); y <= Math.floor(maxY / cellSize); y++) {
        for (let x = Math.floor(minX / cellSize); x <= Math.floor(maxX / cellSize); x++) {
          const key = `${x}/${y}`;
          const cell = cells.get(key);
          if (cell) cell.push(record);
          else cells.set(key, [record]);
        }
      }
    }
  }
  index(tile, 0, 0);
  for (const neighbour of neighbours) {
    const dx = neighbour.originX - tile.originX, dy = neighbour.originY - tile.originY;
    if (neighbour.zone === tile.zone && neighbour.level === 0 && (dx || dy) && Number.isFinite(dx + dy)) {
      index(neighbour, dx, dy);
    }
  }
  return {
    partyRanges(edge, base, building, offset = partyWallProbe) {
      const { a, ux, uy, len } = edge;
      const ox = a[0] + uy * offset, oy = a[1] - ux * offset;
      const endX = ox + ux * len, endY = oy + uy * len;
      const minX = Math.min(ox, endX), minY = Math.min(oy, endY);
      const maxX = Math.max(ox, endX), maxY = Math.max(oy, endY);
      const seen = new Set(), ranges = [];
      for (let j = Math.floor(minY / cellSize); j <= Math.floor(maxY / cellSize); j++) {
        for (let i = Math.floor(minX / cellSize); i <= Math.floor(maxX / cellSize); i++) {
          const cell = cells.get(`${i}/${j}`);
          if (!cell) continue;
          for (const p of cell) {
            if (p.building === building || !(p.top > base + .2) || seen.has(p) ||
                p.minX > maxX || p.maxX < minX || p.minY > maxY || p.maxY < minY) continue;
            seen.add(p);
            const cuts = [];
            crossings(p.ring, ox - p.dx, oy - p.dy, ux, uy, cuts);
            for (const hole of p.holes ?? []) crossings(hole, ox - p.dx, oy - p.dy, ux, uy, cuts);
            cuts.sort((a, b) => a - b);
            for (let k = 1; k < cuts.length; k += 2) {
              const start = Math.max(0, cuts[k - 1]), end = Math.min(len, cuts[k]);
              if (end - start > .28) ranges.push([start < .24 ? 0 : start, len - end < .24 ? len : end, p.top]);
            }
          }
        }
      }
      if (ranges.length < 2) return ranges;
      const cuts = [...new Set(ranges.flatMap(([start, end]) => [start, end]))].sort((a, b) => a - b);
      const spans = [];
      for (let k = 1; k < cuts.length; k++) {
        const start = cuts[k - 1], end = cuts[k];
        let top = -Infinity;
        for (const [from, to, height] of ranges) {
          if (from <= start && to >= end) top = Math.max(top, height);
        }
        if (top === -Infinity) continue;
        const last = spans.at(-1);
        if (last?.[2] === top && start <= last[1] + .24) last[1] = end;
        else spans.push([start, end, top]);
      }
      return spans;
    },
    plaza(x, y) {
      const grid = tile.landcover;
      if (!grid?.n || !tile.size) return false;
      const i = Math.floor(x * grid.n / tile.size), j = Math.floor(y * grid.n / tile.size);
      return i >= 0 && i < grid.n && j >= 0 && j < grid.n && grid.cls[j * grid.n + i] === LC.PLAZA;
    },
  };
}

export function portoBayCount(width) {
  if (width < 4.1) return 1;
  if (width < 6.35) return 2;
  if (width < 8.9) return 3;
  return Math.max(3, Math.round(width / 2.48));
}

export const PORTO_BALCONY = Object.freeze({ sill: .09, wallInset: -.035, railHeight: .84 });

function plotCount(edge, ring, length) {
  if (length < 10) return 1;
  if (edge.len < 20) {
    const { a, ux, uy } = edge;
    let minU = 0, maxU = 0, minV = 0, maxV = 0;
    for (const [x, y] of ring) {
      const u = ux * (x - a[0]) + uy * (y - a[1]);
      const v = ux * (y - a[1]) - uy * (x - a[0]);
      minU = Math.min(minU, u); maxU = Math.max(maxU, u);
      minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    if (maxU - minU < 2.5 * (maxV - minV)) return 1;
  }
  return Math.min(Math.floor(length / 5), Math.max(Math.ceil(length / 8), Math.round(length / 6.5)));
}

export function portoFrontages(ring, building, finish, min, bottom, eave, ground, street, sampleGround, extras, area,
  courtyard = false) {
  const candidates = [];
  const edges = new Array(ring.length);
  const storey = ground + finish.ground;
  const sill = storey + PORTO_BALCONY.sill * finish.floor;
  const large = area > 240 || blocks.has(finish.arch);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    const edge = { a, b, ux, uy, len, spans: [] };
    edges[i] = edge;
    function span(start, end, cover = -Infinity, plots = 1) {
      const width = (end - start) / plots;
      const exposed = cover < eave - .35;
      const block = large || plots > 1 || width > 10 || (exposed && cover > ground && width >= 1.15);
      const streetFront = exposed && width >= 2.35 && !courtyard && cover <= ground;
      const plotSeed = plots > 1 ? hash32(finish.rawSeed, i, Math.round(start * 100), 0x706c6f74) : 0;
      for (let j = 0; j < plots; j++) {
        const from = start + width * j;
        const middle = from + width * .5;
        const x = a[0] + ux * middle, y = a[1] + uy * middle;
        const grade = (streetFront ? sampleGround?.(x + uy, y - ux) : undefined) ?? ground;
        const plaza = streetFront && (street.plaza(x + uy * 3, y - ux * 3) || street.plaza(x + uy * 6, y - ux * 6));
        const score = (plaza ? 2 : 0) - Math.abs(width - 5.6) * .19 - Math.max(0, grade - ground - 1) * .24;
        const plot = plots > 1 ? { seed: plotSeed, index: j } : undefined;
        const front = { edge, from, x, y, ux, uy, len: width, grade, plaza, score, sill, plot, block, cover,
          bits: exposed ? PORTO_WALL.frontage : 0 };
        edge.spans.push(front);
        if (streetFront) candidates.push(front);
      }
    }
    let start = 0;
    for (const [from, to, cover] of street.partyRanges(edge, Math.max(bottom, ground), building)) {
      if (from > start) span(start, from, -Infinity, courtyard ? 1 : plotCount(edge, ring, from - start));
      span(from, to, cover);
      start = to;
    }
    if (start < len) span(start, len, -Infinity, courtyard ? 1 : plotCount(edge, ring, len - start));
  }
  if (!candidates.length) return edges;
  const primary = candidates.reduce((best, front) => front.score > best.score ? front : best);
  const running = fraction(finish.rawSeed, 0x73616361) < .44;
  const hasUpper = sill > bottom + .12 && sill + 1.0 < eave;
  for (const front of candidates) {
    const { len, grade, plaza } = front;
    const opposite = front.ux * primary.ux + front.uy * primary.uy < -.85;
    if (extras && (finish.balcony || front.block) && hasUpper && sill - grade > 1.85 &&
        (front === primary || (opposite && front.score >= primary.score - 1.3)) &&
        !street.partyRanges(front.edge, sill - .15, building, .57)
          .some(([start, end]) => start < front.from + len && end > front.from)) {
      front.bits |= PORTO_WALL.balcony;
      if (running && portoBayCount(len) > 1) front.bits |= PORTO_WALL.running;
    }
    if (min === 0 && len >= 4.1 && len <= 14 && storey - grade > 2.2 &&
        (plaza || (front === primary && (building.flags & BF.HAS_SHOPS) && fraction(finish.rawSeed, 0x61726368) < .58))) {
      front.bits |= PORTO_WALL.arcade;
    }
  }
  return edges;
}

export function portoRoofFixture(ring, pitch, seed) {
  if (!pitch?.heightAt || ring.length > 32) return undefined;
  const choice = fraction(seed, 0x726f6f78);
  const kind = choice < .38 ? 'chimney' : choice < .61 ? 'dormer' : choice < .85 ? 'skylight' : null;
  if (!kind) return undefined;
  const clearance = kind === 'dormer' ? .85 : .52;
  let best, bestScore = 0;
  for (const face of pitch.faces) {
    const area = signedArea(face);
    if (area < clearance * clearance * 2) continue;
    const x = face.reduce((sum, p) => sum + p[0], 0) / face.length;
    const y = face.reduce((sum, p) => sum + p[1], 0) / face.length;
    if (!face.every((a, i) => {
      const b = face[(i + 1) % face.length];
      return turn(a, b, [x, y]) >= clearance * Math.hypot(b[0] - a[0], b[1] - a[1]);
    })) continue;
    const slopeX = pitch.heightAt([x + .15, y]) - pitch.heightAt([x - .15, y]);
    const slopeY = pitch.heightAt([x, y + .15]) - pitch.heightAt([x, y - .15]);
    const slope = Math.hypot(slopeX, slopeY);
    if (slope < .01) continue;
    const score = area * (.8 + .4 * fraction(seed, Math.round(x * 13 + y * 41)));
    if (score <= bestScore) continue;
    best = { x, y, ux: slopeY / slope, uy: -slopeX / slope, kind };
    bestScore = score;
  }
  return best;
}
