import { scaleProfiles } from '../engine/quality-budgets.js';
// Geometry triangle counts are checked against the actual models in the tests.
export const TRIANGLES = Object.freeze({
  box: 12, cylinder: 32, cone: 16, leaves: 12, cloth: 8,
  dish: 36, pennant: 1, fish: 9, lamp: 12,
});

export const PRESETS = scaleProfiles({
  low: { triangles: 14000, detail: .35, distance: 80, labelRange: 80, labels: 48, cell: 112 },
  medium: { triangles: 33000, detail: .65, distance: 125, labelRange: 125, labels: 100, cell: 144 },
  high: { triangles: 60000, detail: 1, distance: 180, labelRange: 180, labels: 180, cell: 192 },
  ultra: { labelRange: 250, labels: 210, cell: 208 },
}, ['triangles', 'detail', 'distance']);

export function preset(quality) {
  return Object.hasOwn(PRESETS, quality) ? PRESETS[quality] : PRESETS.high;
}

export const box = (x, y, h, w, height, d, yaw, color) => ['box', x, y, h, w, height, d, yaw, color];

export function local(anchor, x, y, z) {
  const c = Math.cos(anchor.yaw), s = Math.sin(anchor.yaw);
  return [anchor.x + c * x + s * z, anchor.y + s * x - c * z, anchor.h + y];
}

export function piece(anchor, model, x, y, z, width, height, depth, color, angle = 0) {
  return [model, ...local(anchor, x, y, z), width, height, depth, anchor.yaw + angle, color];
}

export function beam(a, b, thickness, depth, color) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dh = b[2] - a[2];
  return ['box', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2,
    Math.hypot(dx, dy, dh), thickness, depth, Math.atan2(dy, dx), color, Math.atan2(dh, Math.hypot(dx, dy))];
}

export function matrix(array, index, spec) {
  const [, x, y, h, w, height, d, yaw, , roll = 0, pitch = 0] = spec;
  const c = Math.cos(yaw), s = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  array.set([(c * cr + s * sp * sr) * w, cp * sr * w, (-s * cr + c * sp * sr) * w, 0,
    (-c * sr + s * sp * cr) * height, cp * cr * height, (s * sr + c * sp * cr) * height, 0,
    s * cp * d, -sp * d, c * cp * d, 0, x, h, -y, 1], index);
}

export function collector(config) {
  const groups = new Map(), labels = [], counts = {};
  const placements = [];
  const labelCounts = new Map();
  const labelShares = { streetPlate: .39, market: .29, dining: .16, menu: .055, houseNumber: .055, manhole: .05, publicArt: .055 };
  let triangles = 0, budgetUsed = 0;
  const category = feature => Object.hasOwn(labelShares, feature) ? feature
    : ['cafe', 'restaurant', 'tasca'].includes(feature) ? 'dining' : 'market';
  function canLabel(feature) {
    const key = category(feature);
    return labels.length < config.labels && (labelCounts.get(key) ?? 0) < Math.floor(config.labels * labelShares[key]);
  }
  function add(feature, pieces, text = [], season = '', placement) {
    if (text.length && !canLabel(feature)) return false;
    const accepted = pieces.filter(spec => TRIANGLES[spec[0]] && spec.slice(1).every(Number.isFinite) &&
      spec[4] > 0 && spec[5] > 0 && spec[6] > 0);
    const named = text.filter(label => label.title && labels.length < config.labels &&
      [label.x, label.y, label.h, label.w, label.height, label.yaw].every(Number.isFinite))
      .slice(0, config.labels - labels.length);
    const cost = accepted.reduce((sum, spec) => sum + TRIANGLES[spec[0]], named.length * 2);
    const budget = Math.max(cost, placement?.budget ?? 0);
    if (!cost || budgetUsed + budget > config.triangles || placement && accepted.length !== pieces.length) return false;
    const keys = new Set(accepted.map(spec => `${season}:${spec[0]}`));
    for (const key of groups.keys()) keys.add(key);
    // Reserve one draw for the shared text atlas, including its labels from later passes.
    if (keys.size > 19) return false;
    triangles += cost;
    budgetUsed += budget;
    counts[feature] = (counts[feature] ?? 0) + 1;
    const labelStart = labels.length;
    labels.push(...named);
    if (named.length) {
      const key = category(feature);
      labelCounts.set(key, (labelCounts.get(key) ?? 0) + named.length);
    }
    const refs = placement && [];
    for (const spec of accepted) {
      const key = `${season}:${spec[0]}`;
      if (!groups.has(key)) groups.set(key, []);
      if (refs) refs.push([key, groups.get(key).length]);
      groups.get(key).push(spec);
    }
    if (refs) placements.push({ ...placement, refs, labelStart, labelCount: named.length });
    return true;
  }
  function finish() {
    const indices = new Map();
    const batches = Array.from(groups, ([key, specs], batch) => {
      indices.set(key, batch);
      const [season, model] = key.split(':');
      const matrices = new Float32Array(specs.length * 16);
      const colors = new Uint8Array(specs.length * 3);
      specs.forEach((spec, i) => {
        matrix(matrices, i * 16, spec);
        const color = spec[8];
        colors.set([color >>> 16, color >>> 8 & 255, color & 255], i * 3);
      });
      return { model, season, matrices, colors };
    });
    for (const placement of placements) placement.refs = placement.refs.map(([key, i]) => [indices.get(key), i]);
    return { batches, labels, counts, triangles, draws: batches.length + Number(labels.length > 0),
      ...(placements.length && { placements }) };
  }
  // Keep the existing admission order when a replacement uses fewer triangles.
  return { add, canLabel, canFit: cost => budgetUsed + cost <= config.triangles,
    reserve: cost => { budgetUsed += cost; }, finish };
}
