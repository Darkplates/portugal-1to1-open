import { sampleWalkLane } from './graph.js';

// Distance between body centres on the same walking surface, in metres.
export const WALKER_SPACE = .5;
export const NARROW_WALKER_SPACE = .8;
const FLOOR_HEIGHT = .9;
const SEARCH_RADIUS = .55;
const CELL = NARROW_WALKER_SPACE;
const STRIDE = 4_194_304;
// High and Ultra tidy free-flowing plaza walkers who already fit the ordinary
// radius: when a nearby spot gives this much room they step aside for the
// frame, without recording an offset or dropping anyone.
const PREFERRED_SPACE = .6;
const MOVES = [.16, -.16, .32, -.32, .48, -.48, .56, -.56];
const QUEUE_STEPS = [-.4, .4, -.8, .8, -1.2, 1.2, -1.6, 1.6];

export class WalkerSpace {
  grid = new Map();
  slots = [];
  used = 0;
  history = [new Map(), new Map()];
  previous = [new Map(), new Map()];
  gap = {};
  hasQueues = false;
  preferred = 0;

  begin(quality) {
    this.preferred = quality === 'high' || quality === 'ultra' ? PREFERRED_SPACE : 0;
    this.grid.clear();
    this.used = 0;
    this.hasQueues = false;
    for (let group = 0; group < this.history.length; group++) {
      const reuse = this.previous[group];
      reuse.clear();
      this.previous[group] = this.history[group];
      this.history[group] = reuse;
    }
  }

  clearance(e, n, h, radius = SEARCH_RADIUS, queuesOnly = false) {
    const key = Math.floor(e / CELL) * STRIDE + Math.floor(n / CELL);
    let best = radius ** 2;
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let item = this.grid.get(key + x * STRIDE + y); item; item = item.next) {
          if (queuesOnly && !item.queued || Math.abs(item.h - h) > FLOOR_HEIGHT) continue;
          best = Math.min(best, (e - item.e) ** 2 + (n - item.n) ** 2);
        }
      }
    }
    return best;
  }

  place(at, yaw, seed, group, surface, canWalk, queue, plaza = false) {
    const { e, n, h } = at;
    const old = this.previous[group].get(seed) ?? 0;
    const rightE = queue?.dn ?? Math.cos(yaw), rightN = queue ? -queue.de : Math.sin(yaw);
    // Let the offset decay smoothly once there is room on the original line.
    let move = Math.abs(old) < .02 ? 0 : old * .82;
    let east = e + move * rightE, north = n + move * rightN;
    let height = move && surface ? surface(east, north, h) : h;
    if (move && (queue && Math.abs(queue.lateral + move) > queue.bound ||
        canWalk && !canWalk(east, north, height) ||
        this.canOccupy && !this.canOccupy(east, north, height))) {
      move = 0;
      east = e;
      north = n;
      height = h;
    }
    const strict = queue || this.hasQueues && this.clearance(east, north, height, NARROW_WALKER_SPACE, true) < NARROW_WALKER_SPACE ** 2;
    const radius = strict ? NARROW_WALKER_SPACE : SEARCH_RADIUS;
    const required = radius ** 2;
    let clearance = this.clearance(east, north, height, radius);
    if (clearance < required) {
      const sign = old < -.02 ? -1 : 1;
      for (let i = -1; i < MOVES.length; i++) {
        const candidate = i < 0 ? old : MOVES[i] * sign;
        if (!candidate || queue && Math.abs(queue.lateral + candidate) > queue.bound) continue;
        const x = e + candidate * rightE, y = n + candidate * rightN;
        const z = surface ? surface(x, y, h) : h;
        const score = this.clearance(x, y, z, radius);
        if (score > clearance && (strict || !this.hasQueues ||
            this.clearance(x, y, z, NARROW_WALKER_SPACE, true) >= NARROW_WALKER_SPACE ** 2) &&
            (!canWalk || canWalk(x, y, z)) &&
            (!this.canOccupy || this.canOccupy(x, y, z))) {
          move = candidate;
          clearance = score;
          east = x;
          north = y;
          height = z;
        }
        if (clearance >= required) break;
      }
    }
    if (plaza && this.preferred && !strict && !move && clearance >= required) {
      const wanted = this.preferred ** 2;
      if (this.clearance(east, north, height, this.preferred) < wanted) {
        for (const step of MOVES) {
          const x = e + step * rightE, y = n + step * rightN;
          const z = surface ? surface(x, y, h) : h;
          if (this.clearance(x, y, z, this.preferred) < wanted || this.hasQueues &&
              this.clearance(x, y, z, NARROW_WALKER_SPACE, true) < NARROW_WALKER_SPACE ** 2 ||
              canWalk && !canWalk(x, y, z) || this.canOccupy && !this.canOccupy(x, y, z)) continue;
          east = x;
          north = y;
          height = z;
          break;
        }
      }
    }
    // Keep a queued walker on the path when no lateral slot fits. Use the
    // same water and building checks as ordinary offsets on the pavement.
    if (strict && clearance < required) {
      const gap = queue && this.findGap(queue, move, required);
      if (!gap) return;
      ({ e: east, n: north, h: height } = gap);
    }
    const slot = this.slots[this.used] ??= {};
    this.used++;
    slot.e = east;
    slot.n = north;
    slot.h = height;
    slot.queued = Boolean(queue);
    this.hasQueues ||= slot.queued;
    const key = Math.floor(slot.e / CELL) * STRIDE + Math.floor(slot.n / CELL);
    slot.next = this.grid.get(key);
    this.grid.set(key, slot);
    if (move) this.history[group].set(seed, move);
    return slot;
  }

  findGap({ lane, distance, lateral, stop }, move, required) {
    for (const step of QUEUE_STEPS) {
      const s = distance + step;
      if (s < 0 || s > stop) continue;
      const at = sampleWalkLane(lane, s, this.gap, lateral + move);
      if (at && this.clearance(at.e, at.n, at.h, NARROW_WALKER_SPACE) >= required &&
          (!this.canOccupy || this.canOccupy(at.e, at.n, at.h))) return at;
    }
  }

  relocate(slot, { e, n, h }) {
    const key = Math.floor(slot.e / CELL) * STRIDE + Math.floor(slot.n / CELL);
    const head = this.grid.get(key);
    if (head === slot) {
      if (slot.next) this.grid.set(key, slot.next);
      else this.grid.delete(key);
    } else {
      for (let item = head; item; item = item.next) {
        if (item.next !== slot) continue;
        item.next = slot.next;
        break;
      }
    }
    const target = Math.floor(e / CELL) * STRIDE + Math.floor(n / CELL);
    Object.assign(slot, { e, n, h, next: this.grid.get(target) });
    this.grid.set(target, slot);
  }

  clear() {
    this.begin();
    for (const group of this.previous) group.clear();
  }
}
