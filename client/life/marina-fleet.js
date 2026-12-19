import { MARINA_BOAT_DIMENSIONS, MARINA_BOAT_STRIDE } from './marina-geometry.js';

const REACH = { low: 750, medium: 1000, high: 1350, ultra: 1500 };
const DETAIL = { low: 85, medium: 160, high: 235, ultra: 300 };
const INTERVAL = .32;

export class MarinaFleet {
  tiles = new Map();
  pose = {};

  add(key, data) {
    const records = data?.marinaBoats;
    if (!records?.length) {
      this.tiles.delete(key);
      return;
    }
    if (this.tiles.get(key)?.records === records) return;
    const count = records.length / MARINA_BOAT_STRIDE;
    const levels = new Float32Array(count), targets = new Float32Array(count);
    const due = new Float64Array(count).fill(-Infinity);
    this.tiles.set(key, { zone: data.zone, e: data.originX, n: data.originY, size: data.size, records, levels, targets, due });
  }

  submit(models, player, quality, ocean, visible, elapsed, dt) {
    const eye = models.observer ?? player, { pose } = this;
    const reach = REACH[quality] ?? REACH.high, detail = DETAIL[quality] ?? DETAIL.high;
    const blend = Math.min(1, dt * 8);
    for (const { zone, e, n, size, records, levels, targets, due } of this.tiles.values()) {
      if (zone !== player.zone || eye.e < e - reach || eye.e > e + size + reach ||
          eye.n < n - reach || eye.n > n + size + reach) continue;
      for (let i = 0, j = 0; i < records.length; i += MARINA_BOAT_STRIDE, j++) {
        const x = e + records[i], y = n + records[i + 1], datum = records[i + 2];
        const yaw = records[i + 3], length = records[i + 4], beam = records[i + 5];
        const type = records[i + 6], seed = records[i + 7], dim = MARINA_BOAT_DIMENSIONS[type];
        const d2 = (eye.e - x) ** 2 + (eye.n - y) ** 2 + ((eye.h ?? datum) - datum) ** 2;
        if (d2 > reach ** 2 || type === 2 && d2 > 650 ** 2) continue;
        const scale = length / dim.length;
        const halfHeight = dim.top * scale / 2;
        const radius = Math.hypot(length / 2, halfHeight + 1.4);
        pose.e = x; pose.n = y;
        // Life centres its frustum sphere 0.4 radii above the supplied point.
        pose.h = (due[j] === -Infinity ? datum : levels[j]) + halfHeight - .4 * radius;
        if (!visible(pose, radius)) continue;
        if (elapsed >= due[j]) {
          const sample = datum === 0 ? ocean?.sampleSurface?.(x, y) : datum;
          targets[j] = Number.isFinite(sample) ? sample : datum;
          if (due[j] === -Infinity) levels[j] = targets[j];
          const phase = (seed & 63) * INTERVAL / 64;
          due[j] = (Math.floor((elapsed - phase) / INTERVAL) + 1) * INTERVAL + phase;
        }
        levels[j] += (targets[j] - levels[j]) * blend;
        const period = 5.6 + (seed >>> 6 & 63) / 19;
        const cycle = elapsed * 2 * Math.PI / period + (seed & 255) * (2 * Math.PI / 256);
        pose.h = levels[j] + Math.sin(cycle) * .035;
        models.putMarinaBoat(type, d2 > detail ** 2, pose, yaw, scale, beam / dim.beam, seed,
          Math.cos(cycle) * .007, Math.sin(cycle + .8) * .012);
      }
    }
  }
}
