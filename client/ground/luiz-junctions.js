import { bridgeLineParts } from '../landmarks/bridge-line-profile.js';

const PORTO_APPROACH = 31572903;
const GAIA_APPROACH = 98835848;
const portoBranches = [764079429, 1335691898];
const gaiaBranches = [683904567, 1079535361];

function isJunctionTile(tile) {
  return tile.zone === 0 && (tile.level ?? 0) === 0 && tile.x === -79 && tile.y === 319;
}

function close(x, y, a, b) {
  return Math.abs(x - a) <= 0.01 && Math.abs(y - b) <= 0.01;
}

export function isLuizGaiaBranch(tile, road) {
  return isJunctionTile(tile) && gaiaBranches.includes(road.id);
}

export function hasLuizPortoFork(tile) {
  return isJunctionTile(tile) && tile.roads?.some(road => road.id === PORTO_APPROACH);
}

// The lower ramp ends inside the authored bridge fade. Carry its terminal
// datum into the short split before blending back to the mapped branches.
export function luizGaiaGrade(tile, branch) {
  const approach = tile.roads?.find(road => road.id === GAIA_APPROACH);
  if (!(approach?.z?.length >= 2) || approach.pts?.length !== approach.z.length * 2 || branch.z.length < 2) return;
  const a = approach.pts, b = branch.pts;
  for (const i of [0, a.length - 2]) {
    for (const j of [0, b.length - 2]) {
      if (!close(a[i], a[i + 1], b[j], b[j + 1])) continue;
      const k = j === 0 ? 2 : j - 2;
      const dx = b[k] - b[j], dy = b[k + 1] - b[j + 1], length = Math.hypot(dx, dy);
      if (length < 0.01) continue;
      const parts = bridgeLineParts(tile, approach);
      const z = i === 0 ? parts[0].road.z[0] : parts.at(-1).road.z.at(-1);
      if (!Number.isFinite(z)) return;
      const e = (tile.originX ?? tile.x * tile.size) + b[j];
      const n = (tile.originY ?? tile.y * tile.size) + b[j + 1];
      return { axis: { e, n, de: dx / length, dn: dy / length }, range: [0, 4], blend: 16, height: z };
    }
  }
}

// The Porto fork already shares one baked elevation. Follow the rendered
// terrain across its short junction to avoid lifting whole spans off it.
export function drapeLuizPortoFork(tile, entries, ground) {
  if (!ground || !isJunctionTile(tile)) return false;
  const approach = entries.find(entry => entry.road.id === PORTO_APPROACH && !entry.graded);
  if (!approach || !entries.some(entry => entry.road.id === PORTO_APPROACH && entry.graded)) return false;
  const branches = portoBranches.map(id => entries.find(entry => entry.road.id === id && !entry.owner));
  if (branches.some(entry => !entry)) return false;
  const endpoints = entry => [entry.path.sections[0], entry.path.sections.at(-1)];
  for (const end of endpoints(approach)) {
    const matches = branches.map(entry => endpoints(entry).find(p => close(end.x, end.y, p.x, p.y) &&
      Math.abs(p.h - end.h) < 0.02));
    if (matches.some(p => !p)) continue;
    const roads = [approach, ...branches];
    for (const [i, entry] of roads.entries()) {
      const node = i === 0 ? end : matches[i - 1];
      const full = i === 0 ? 0 : 7, fade = i === 0 ? approach.path.length : 14;
      for (const p of entry.path.sections) {
        const distance = Math.abs(p.distance - node.distance);
        const weight = 1 - Math.min(1, Math.max(0, (distance - full) / (fade - full)));
        p.drape = Math.max(p.drape ?? 0, weight);
      }
      entry.drape = ground;
      entry.slopeDraped = true;
      const peers = entry.drapePeers ??= new Set();
      for (const other of roads) if (other !== entry) peers.add(other);
    }
    return true;
  }
  return false;
}
