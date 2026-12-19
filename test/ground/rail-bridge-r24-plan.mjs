import { writeFileSync } from 'node:fs';
import { RF } from '../../shared/enums.js';
import { railwayCases, surveyCorridor } from './rail-bridge-r24-survey.mjs';

const specs = new Map([
  [88507534, { clearance: 4.12, floor: 111.5, ceiling: 115.6 }],
  [88507576, { clearance: 4.50, floor: 109.9, ceiling: 119.4, extendedBridge: true }],
  [98935720, { clearance: 4.12, floor: 52.3, ceiling: 55.2 }],
  [88508986, { clearance: 4.12, floor: 82.1, ceiling: 87.6 }],
  [493318801, { deck: [19.93, 18.52], clearance: 4.12 }],
]);
const maximumGrade = 0.045;
const round = value => Math.round(value * 10000) / 10000;
const cubic = (a, b, gradeA, gradeB, span, t) =>
  a + (b - a) * t * t * (3 - 2 * t) + span * t * (1 - t) * (gradeA * (1 - t) - gradeB * t);

function sampleRange(sample, lo, hi, step = 2) {
  const count = Math.ceil((hi - lo) / step);
  return Array.from({ length: count + 1 }, (_, i) => sample(lo + (hi - lo) * i / count));
}

function outerCandidates(sample, origin, side, length) {
  const options = [];
  for (let distance = 24; distance <= length; distance += 4) {
    const station = origin + side * distance;
    const data = sampleRange(sample, Math.min(origin, station), Math.max(origin, station));
    const anchor = sample(station), behind = sample(station + side * 4);
    if (anchor.track?.flags & (RF.BRIDGE | RF.TUNNEL) ||
        data.some(q => q.track?.flags & RF.TUNNEL || !(q.track?.gap < 0.025))) continue;
    const grade = (behind.track.h - anchor.track.h) / (side * 4);
    if (Math.abs(grade) > maximumGrade) continue;
    options.push({ distance, station, data, grade, h: anchor.track.h, side });
  }
  return options;
}

function directApproach(data, start, end, gradeA, gradeB) {
  const low = data.map((q, i) => {
    if (i === 0) return start;
    if (i === data.length - 1) return end;
    if (q.track.flags & RF.BRIDGE) return Math.max(q.surface + Math.min(4.12, q.track.h - q.surface), q.track.h - 1);
    if (q.surface > q.ground + 0.05) return q.surface + 0.12;
    return q.ground - 4.5;
  });
  const target = Array.from(data, q => q.track.h);
  target[0] = start;
  target[target.length - 1] = end;
  const origin = data[0].station, dest = data.at(-1).station;
  for (let i = 1; i < low.length - 1; i++) {
    const d = data[i].station - origin, remaining = dest - data[i].station;
    const blend = Math.min(d, remaining) / 12;
    if (blend >= 1) continue;
    const tangent = d < remaining ? start + gradeA * d : end - gradeB * remaining;
    target[i] = tangent * (1 - blend) + target[i] * blend;
  }
  const max = data.map((q, i) => (i === 0 ? start : i === data.length - 1 ? end :
    q.track.flags & RF.BRIDGE ? q.track.h + 5.2 : q.ground + 4.5));
  const grade = 0.044;
  for (let i = 1; i < data.length; i++) {
    const change = grade * (data[i].station - data[i - 1].station);
    low[i] = Math.max(low[i], low[i - 1] - change);
    max[i] = Math.min(max[i], max[i - 1] + change);
  }
  for (let i = data.length - 2; i >= 0; i--) {
    const change = grade * (data[i + 1].station - data[i].station);
    low[i] = Math.max(low[i], low[i + 1] - change);
    max[i] = Math.min(max[i], max[i + 1] + change);
  }
  if (low.some((h, i) => h > max[i] + 1e-6)) return;
  const values = [start];
  for (let i = 1; i < data.length; i++) {
    const change = grade * (data[i].station - data[i - 1].station);
    values.push(Math.max(low[i], values[i - 1] - change, Math.min(max[i], values[i - 1] + change, target[i])));
  }
  for (let k = 0; k < 15; k++) {
    for (let i = 1; i < values.length - 1; i++) {
      const a = grade * (data[i].station - data[i - 1].station);
      const b = grade * (data[i + 1].station - data[i].station);
      values[i] = Math.max(low[i], values[i - 1] - a, values[i + 1] - b,
        Math.min(max[i], values[i - 1] + a, values[i + 1] + b, (values[i - 1] + 2 * values[i] + values[i + 1]) / 4));
    }
  }
  return values;
}

function approach(options, abutment, grade, extendedBridge) {
  let best;
  for (const { distance, data, h, grade: outer, side } of options) {
    if (Math.abs(h - abutment) > maximumGrade * distance) continue;
    const start = side === -1 ? h : abutment, end = side === -1 ? abutment : h;
    const gradeA = side === -1 ? outer : grade, gradeB = side === -1 ? grade : outer;
    const values = extendedBridge ? directApproach(data, start, end, gradeA, gradeB) :
      data.map((q, i) => cubic(start, end, gradeA, gradeB, distance, i / (data.length - 1)));
    if (!values) continue;
    let metric = distance * 0.04, cut = 0, fill = 0, slope = 0, bridgeLoss = 0;
    for (let i = 0; i < data.length; i++) {
      const { track, surface, ground } = data[i], z = values[i];
      if (i) slope = Math.max(slope, Math.abs(z - values[i - 1]) / (data[i].station - data[i - 1].station));
      if (track.flags & RF.BRIDGE) {
        bridgeLoss = Math.max(bridgeLoss, Math.min(4.12, track.h - surface) - (z - surface));
        if (extendedBridge) metric += (z - track.h) ** 2 * 1.5;
        continue;
      }
      cut = Math.max(cut, ground - z);
      fill = Math.max(fill, z - ground);
      metric += ((z - ground) ** 2) * (z < ground ? 1.5 : 1);
      if (surface > ground + 0.05 && z < surface + 0.12) bridgeLoss = Infinity;
    }
    if (slope > maximumGrade || bridgeLoss > 0.025) continue;
    metric += 55 * (cut * cut + fill * fill);
    if (!best || metric < best.metric) best = { data, values, distance, slope, metric, cut, fill, outerHeight: h };
  }
  return best;
}

function fitSpan(row, spec) {
  const { lo, hi, sample } = surveyCorridor(row);
  const deck = sampleRange(sample, lo, hi, 1.25);
  const reach = spec.extendedBridge ? 500 : 320;
  const negative = outerCandidates(sample, lo, -1, reach);
  const positive = outerCandidates(sample, hi, 1, reach);
  let best;
  const heights = spec.deck ? [] : Array.from({ length: Math.floor((spec.ceiling - spec.floor) * 10) + 1 },
    (_, i) => spec.floor + i / 10);
  for (const [a, b] of spec.deck ? [spec.deck] : heights.flatMap(a => heights.map(b => [a, b]))) {
    const grade = (b - a) / (hi - lo);
    if (Math.abs(grade) > maximumGrade) continue;
    const values = deck.map(q => a + (q.station - lo) * grade);
    const deficits = deck.map((q, i) => q.surface - values[i]);
    const peak = -Math.min(...deficits);
    if (peak < spec.clearance + 0.06 || deficits.some((v, i) => v > 0.25 && deck[i].surface > deck[i].ground + 0.05)) continue;
    const first = approach(negative, a, grade, spec.extendedBridge);
    const last = approach(positive, b, grade, spec.extendedBridge);
    if (!first || !last) continue;
    const metric = first.metric + last.metric + deck.reduce((total, q, i) => total + (q.track.h - values[i]) ** 2, 0) * 0.9;
    if (!best || metric < best.metric) best = { deck, values, a, b, peak, grade, first, last, metric };
  }
  return best;
}

function record(id, points, extra = {}) {
  const coords = points.map(point => point.map(round));
  const es = coords.map(p => p[0]), ns = coords.map(p => p[1]);
  return { zone: 0, id, points: coords, sampleStep: 1.5, approaches: [],
    bounds: [Math.min(...es), Math.min(...ns), Math.max(...es), Math.max(...ns)], ...extra };
}

function trackRecords(row, plan) {
  const shared = row.id === 493318801;
  const data = [...plan.first.data.slice(0, -1), ...plan.deck, ...(shared ? [] : plan.last.data.slice(1))];
  const heights = [...plan.first.values.slice(0, -1), ...plan.values, ...(shared ? [] : plan.last.values.slice(1))];
  const points = data.map((q, i) => [q.e, q.n, heights[i]]);
  const runningIds = [...new Set(data.map(q => q.track.id))];
  return runningIds.map(id => {
    const first = data.findIndex(q => q.track.id === id);
    const last = data.findLastIndex(q => q.track.id === id);
    const bridge = data[first].track.flags & RF.BRIDGE;
    const recorded = points.slice(Math.max(0, first - 1), last + 2);
    return record(id, recorded, { approachProfile: !bridge, corridor: row.id,
      ...(shared && [493318801, 378235192].includes(id) && { sharedRail: 1 }) });
  });
}

function vougaPaving(profiles, plan, row, shoulders) {
  const roads = [];
  const adjust = points => points.map(([e, n, h]) => [e, n, h + 0.1]);
  const deck = profiles.find(row => row.id === 493318801);
  const south = profiles.find(row => row.id === 378235192);
  roads.push(record(99511376, adjust(deck.points), { corridor: 493318801, sharedRoad: true }));
  roads.push(record(1464306374, adjust(south.points), { corridor: 493318801, approachProfile: true, sharedRoad: true }));
  const [e, n] = [-27347.11, 111371.33];
  const { tile } = surveyCorridor(row).read(e, n);
  const nearest = plan.first.data.reduce((best, q, i) => {
    const distance = Math.hypot(q.e - e, q.n - n);
    return distance < best.distance ? { distance, i } : best;
  }, { distance: Infinity });
  const q = plan.first.data[nearest.i], r = plan.first.data[nearest.i + 1];
  const t = ((e - q.e) * q.de + (n - q.n) * q.dn) / (r.station - q.station);
  const tie = plan.first.values[nearest.i] + (plan.first.values[nearest.i + 1] - plan.first.values[nearest.i]) * t + 0.1;
  for (const id of [123020859, 559724243, 99511377]) {
    const road = tile.roads.find(road => road.id === id);
    const native = Array.from(road.z, (h, i) => [tile.originX + road.pts[2 * i], tile.originY + road.pts[2 * i + 1], h]);
    if (id !== 99511377) native.reverse();
    const shift = id === 99511377 ? 0.1 : tie - native[0][2];
    const reach = id === 99511377 ? 14 : id === 123020859 ? 112 : 61;
    let station = 0;
    const points = [native[0].map((v, i) => i === 2 ? v + shift : v)];
    for (let i = 1; i < native.length && station < reach; i++) {
      const [x, y, h] = native[i - 1], [ex, ny, nh] = native[i];
      const length = Math.hypot(ex - x, ny - y), steps = Math.ceil(length / 1.5);
      for (let k = 1; k <= steps; k++) {
        const dist = Math.min(reach, station + length * k / steps);
        const t = (dist - station) / length, u = 1 - dist / reach;
        points.push([x + (ex - x) * t, y + (ny - y) * t, h + (nh - h) * t + shift * u * u * (3 - 2 * u)]);
        if (dist === reach) break;
      }
      station += length;
    }
    if (id !== 99511377) {
      for (const point of points) {
        let closest = Infinity, alongside;
        const { data, values } = plan.first;
        for (let i = 1; i < data.length; i++) {
          const a = data[i - 1], b = data[i], dx = b.e - a.e, dy = b.n - a.n;
          const t = Math.max(0, Math.min(1, ((point[0] - a.e) * dx + (point[1] - a.n) * dy) / (dx * dx + dy * dy)));
          const distance = Math.hypot(point[0] - a.e - t * dx, point[1] - a.n - t * dy);
          if (distance >= closest) continue;
          closest = distance;
          alongside = values[i - 1] + t * (values[i] - values[i - 1]);
        }
        const weight = Math.max(0, Math.min(1, (8 - closest) / 3));
        point[2] -= weight * Math.max(0, point[2] - alongside - 0.1);
      }
    }
    roads.push(record(id, points, { corridor: 493318801, approachProfile: true }));
    if (id !== 99511377) shoulders.push({ points, half: road.width / 2, cut: -shift + 0.7 });
  }
  return roads;
}

if (import.meta.main) {
  const all = [];
  for (const row of railwayCases) {
    const spec = specs.get(row.id);
    if (!spec || (process.argv[2] && process.argv[2] !== 'all' && +process.argv[2] !== row.id)) continue;
    const plan = fitSpan(row, spec);
    if (!plan) { console.log(row.id, 'no fit'); continue; }
    const { a, b, peak, grade, first, last } = plan;
    console.log(row.id, [a, b, peak, grade * 100].map(round),
      [first, last].map(({ distance, values, slope, fill, cut }) =>
        [distance, values[0], values.at(-1), slope * 100, fill, cut].map(round)));
    all.push({ id: row.id, ...plan });
  }
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(all));
  if (process.argv[4]) {
    const profiles = [], shoulders = [];
    for (const row of railwayCases) {
      if (row.id === 88507572 || row.id === 88540343) {
        for (const { id, points } of row.profiles) {
          profiles.push(record(id, points, { approachProfile: id !== row.id, corridor: row.id }));
          shoulders.push({ points, half: 2.4, cut: 0.9 });
        }
        const { lo, hi, sample } = surveyCorridor(row);
        for (const [a, b] of [[lo - 20, lo], [hi, hi + 20]]) {
          const points = sampleRange(sample, a, b).map(q => [q.e, q.n, q.track.h]);
          shoulders.push({ points, half: 2.4, cut: 0.9 });
        }
      }
      const plan = all.find(p => p.id === row.id);
      if (!plan || row.id === 88507576) continue;
      const track = trackRecords(row, plan);
      profiles.push(...track);
      for (const a of row.id === 493318801 ? [plan.first] : [plan.first, plan.last]) {
        shoulders.push({ points: a.data.map((q, i) => [q.e, q.n, a.values[i]]), half: 2.4, cut: a.cut + 1.2 });
      }
      if (row.id === 493318801) {
        profiles.push(...vougaPaving(track, plan, row, shoulders));
        const south = track.find(p => p.id === 378235192);
        profiles.push(record(1490384254, south.points, { approachProfile: true, corridor: row.id, sharedRail: 2 }));
      }
    }
    const source = `// Profiles reconstructed from the v10 tile approaches and rail clearance surveys.
export const railBridgeProfiles = [
${profiles.map(row => '  ' + JSON.stringify(row)).join(',\n')}
];

export const railShoulders = [
${shoulders.map(row => '  ' + JSON.stringify(row)).join(',\n')}
];
`;
    writeFileSync(process.argv[4], source);
  }
}
