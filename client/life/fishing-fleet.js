import { BOAT_DIMENSIONS, BOAT_STRIDE, BOAT_TYPE } from './fishing-grounds.js';

const REACH = [460, 750, 300]; // High, metres.
const CLOSE = [115, 200, 80];
const QUALITY = { low: .60, medium: .80, high: 1, ultra: 1.15 };
const SAMPLE_INTERVAL = 1 / 8;

export class FishingFleet {
  tiles = new Map();
  pose = {};

  add(key, data) {
    const records = data?.fishingBoats;
    if (!records?.length) {
      this.tiles.delete(key);
      return;
    }
    const heights = new Float32Array(records.length / BOAT_STRIDE);
    const targets = new Float32Array(heights.length);
    const nextSample = new Float64Array(heights.length);
    for (let i = 0; i < heights.length; i++) {
      heights[i] = targets[i] = records[i * BOAT_STRIDE + 2];
      nextSample[i] = -Infinity;
    }
    this.tiles.set(key, { zone: data.zone, e: data.originX, n: data.originY, size: data.size, records,
      heights, targets, nextSample });
  }

  submit(models, player, quality, ocean, visible, elapsed, dt) {
    const { pose } = this, eye = models.observer ?? player;
    const factor = QUALITY[quality] ?? 1;
    const reach = REACH[BOAT_TYPE.SEINER] * factor;
    const smoothing = Math.min(1, dt * 12);
    for (const tile of this.tiles.values()) {
      if (tile.zone !== player.zone || eye.e < tile.e - reach || eye.e > tile.e + tile.size + reach ||
          eye.n < tile.n - reach || eye.n > tile.n + tile.size + reach) continue;
      const { records, heights, targets, nextSample } = tile;
      for (let i = 0, j = 0; i < records.length; i += BOAT_STRIDE, j++) {
        const type = records[i + 5], scale = records[i + 4];
        const dim = BOAT_DIMENSIONS[type], beached = records[i + 7];
        const e = tile.e + records[i], n = tile.n + records[i + 1], datum = records[i + 2];
        const d2 = (e - eye.e) ** 2 + (n - eye.n) ** 2 + ((eye.h ?? datum) - datum) ** 2;
        const range = beached && type === BOAT_TYPE.XAVEGA ? Math.min(250, REACH[type] * factor) : REACH[type] * factor;
        if (d2 > range ** 2) continue;
        pose.e = e; pose.n = n;
        pose.region = tile.zone===4 ? 'azores' : tile.zone===1 ? 'madeira' :
          n>150000 ? 'north' : n < -260000 ? 'algarve' : n < -100000 ? 'setubal' : 'central';
        pose.h = beached ? datum + dim.draft * scale : heights[j];
        if (!visible(pose, dim.length * scale / 2 + 1.5)) continue;
        if (!beached && ocean && elapsed >= nextSample[j]) {
          const sample = ocean.sampleSurface?.(e, n);
          const target = Number.isFinite(sample) ? sample : datum;
          if (nextSample[j] === -Infinity) heights[j] = target;
          targets[j] = target;
          // Use a stable phase so a harbour refresh does not land on one frame.
          const phase = (records[i + 6] & 15) * (SAMPLE_INTERVAL / 16);
          nextSample[j] = (Math.floor((elapsed - phase) / SAMPLE_INTERVAL) + 1) * SAMPLE_INTERVAL + phase;
        }
        if (!beached) pose.h = heights[j] += (targets[j] - heights[j]) * smoothing;
        models.putFishingBoat(type, d2 > (CLOSE[type] * factor) ** 2,
          pose, records[i + 3], scale, records[i + 6]);
      }
    }
  }
}
