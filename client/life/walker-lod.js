import { scaleProfiles } from '../engine/quality-budgets.js';
// The High three-cascade envelope includes colour, shadows and shopping.
export const HIGH_WALKER_TRIANGLES = 151_098;
// Keep room for the separately submitted shopping and encounter models.
const PRESETS = scaleProfiles({
  low: { near: 6, triangles: 60_000, reserve: 15_000 },
  medium: { near: 12, triangles: 102_000, reserve: 17_000 },
  high: { near: 24, triangles: HIGH_WALKER_TRIANGLES, reserve: 31_098 },
  ultra: { near: 40, reserve: 55_000 },
}, ['triangles']);

export const WALKER_NEAR_END = 29;
export const WALKER_MID_FULL = 69;
export const WALKER_MID_END = 81;
export const WALKER_FAR = 1, WALKER_MID = 2, WALKER_NEAR = 3;
export const MAX_WALKER_SHADOWS = PRESETS.ultra.near / 2;
const RETAIN_DISTANCE = 1.10;
const REFERENCE_HEIGHT = 720;
const NEAR_PIXELS = 90;
const SHADOW_END = 25;

const bySize = (a, b) => a.rank - b.rank || a.seed - b.seed;
const byDistance = (a, b) => a.shadowRank - b.shadowRank || a.seed - b.seed;

export class WalkerLod {
  poses = [];
  slots = [];
  shadowOrder = [];
  history = new Map();
  frame = 0;
  count = 0;
  far = 0;

  begin(observer, camera, quality, castsShadows, primary) {
    this.frame++;
    this.shadowOrder.length = this.count = this.far = 0;
    this.eye = observer;
    this.preset = PRESETS[quality] ?? PRESETS.high;
    this.cascades = !castsShadows || quality === 'low' ? 0 : quality === 'ultra' ? 4 : 3;
    this.compactFar = this.preset === PRESETS.high || this.preset === PRESETS.ultra;
    const frameLimit = this.preset === PRESETS.high && this.cascades ? HIGH_WALKER_TRIANGLES : this.preset.triangles;
    this.triangleLimit = frameLimit - (primary?.triangles ?? this.preset.reserve);
    this.nearLimit = Math.max(0, this.preset.near - (primary?.near ?? 0));
    this.shadowLimit = Math.max(0, this.preset.near / 2 - (primary?.shadows ?? 0));
    const projection = camera?.projectionMatrix;
    const view = camera?.matrixWorldInverse?.elements;
    const verticalScale = projection?.elements?.[5] ?? 1 / (projection?.slopeY ?? Math.tan(67 * Math.PI / 360));
    this.largeDepth = verticalScale * REFERENCE_HEIGHT / 2 * (1.75 / NEAR_PIXELS);
    this.forward = view;
  }

  add(at, distance2, yaw, seed, gait, speed, look, surface, seat) {
    let pose = this.history.get(seed);
    const old = pose?.frame === this.frame - 1 ? pose.level : WALKER_FAR;
    const cast = pose?.frame === this.frame - 1 && pose.shadow;
    const keptMid = old >= WALKER_MID;
    const limit = WALKER_MID_END * (keptMid ? RETAIN_DISTANCE : 1);
    const farOnly = !(distance2 <= limit ** 2);
    if (farOnly && !this.compactFar) {
      this.far++;
      return false;
    }
    if (!pose || pose.frame === this.frame) {
      const first = !pose;
      pose = this.slots.pop() ?? {};
      if (first) this.history.set(seed, pose);
      this.poses.push(pose);
    }
    pose.frame = this.frame;
    this.count++;
    const { e, n, h } = at;
    const stature = look?.stature ?? 1;
    const view = this.forward, eye = this.eye;
    const depth = view ? (eye.e - e) * view[2] + ((eye.h ?? h) - h - .9 * stature) * view[6] +
      (n - eye.n) * view[10] : 0;
    const keptNear = old === WALKER_NEAR;
    const largeDepth = this.largeDepth * stature * (keptNear ? RETAIN_DISTANCE : 1);
    pose.e = e;
    pose.n = n;
    pose.h = h;
    pose.yaw = yaw;
    pose.seed = seed;
    pose.gait = gait;
    pose.speed = speed;
    pose.look = look;
    pose.surface = surface;
    pose.seat = seat;
    pose.level = WALKER_FAR;
    pose.farOnly = farOnly;
    pose.large = distance2 <= 60 ** 2 && (depth > 0 ? depth <= largeDepth : distance2 <= largeDepth ** 2);
    pose.close = distance2 <= (WALKER_NEAR_END * (keptNear ? RETAIN_DISTANCE : 1)) ** 2;
    // Rank the 90 px group first, then use ground distance with a 10% retention band.
    const retention = keptNear ? RETAIN_DISTANCE ** 2 : keptMid && !pose.close && !pose.large ? RETAIN_DISTANCE : 1;
    pose.rank = distance2 / retention - (pose.large ? 10_000 : 0);
    pose.shadow = false;
    if (this.cascades && distance2 <= (SHADOW_END * (cast ? RETAIN_DISTANCE : 1)) ** 2) {
      pose.shadowRank = distance2 / (cast ? RETAIN_DISTANCE ** 2 : 1);
      this.shadowOrder.push(pose);
    }
    return true;
  }

  select({ near, mid, far, shadow }, fixedTriangles = 0, fixedNear = 0) {
    const { poses, shadowOrder } = this;
    // Keep last frame's ordering so a walking camera generally has little to re-sort.
    let count = 0;
    for (const pose of poses) {
      if (pose.frame === this.frame) {
        poses[count++] = pose;
      } else {
        if (this.history.get(pose.seed) === pose) this.history.delete(pose.seed);
        this.slots.push(pose);
      }
    }
    poses.length = count;
    shadowOrder.sort(byDistance);
    poses.sort(bySize);
    const capacity = Math.max(0, Math.floor((this.triangleLimit - fixedTriangles) / far));
    if (this.compactFar && count > capacity) {
      // Cull only the least prominent excess silhouettes.
      for (let i = capacity; i < count; i++) {
        const pose = poses[i];
        if (this.history.get(pose.seed) === pose) this.history.delete(pose.seed);
        pose.frame = 0;
        pose.look = pose.surface = undefined;
        this.slots.push(pose);
      }
      poses.length = capacity;
      let casters = 0;
      for (const pose of shadowOrder) if (pose.frame === this.frame) shadowOrder[casters++] = pose;
      shadowOrder.length = casters;
    }
    let remaining = this.triangleLimit - (poses.length + this.far) * far - fixedTriangles;
    const shadowCost = shadow * this.cascades;
    const midCost = mid - far, nearCost = near - mid;

    // Keep the near-distance crowd at least at mid before promoting individual walkers.
    for (const pose of poses) {
      if (!(pose.large || pose.close) || remaining < midCost) continue;
      pose.level = WALKER_MID;
      remaining -= midCost;
    }
    // Keep a contact shadow for the closest walker, then spend detail on large silhouettes.
    let casters = 0, promoted = fixedNear;
    if (this.shadowLimit && shadowOrder.length && remaining >= shadowCost) {
      shadowOrder[casters++].shadow = true;
      remaining -= shadowCost;
    }
    for (const pose of poses) {
      if (!pose.large || promoted >= this.nearLimit || remaining < nearCost) break;
      if (pose.level !== WALKER_MID) continue;
      pose.level = WALKER_NEAR;
      remaining -= nearCost;
      promoted++;
    }
    while (casters < this.shadowLimit && casters < shadowOrder.length && remaining >= shadowCost) {
      shadowOrder[casters++].shadow = true;
      remaining -= shadowCost;
    }
    for (const pose of poses) {
      if (promoted >= this.nearLimit || remaining < nearCost) break;
      if (!pose.close || pose.level !== WALKER_MID) continue;
      pose.level = WALKER_NEAR;
      remaining -= nearCost;
      promoted++;
    }
    for (const pose of poses) {
      if (!pose.farOnly && pose.level === WALKER_FAR && remaining >= midCost) {
        pose.level = WALKER_MID;
        remaining -= midCost;
      }
    }
    return poses;
  }

  clear() {
    this.history.clear();
    this.slots.push(...this.poses);
    this.poses.length = this.shadowOrder.length = this.count = 0;
  }
}
