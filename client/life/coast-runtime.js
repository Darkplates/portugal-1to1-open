import { hash32 } from '../../shared/hash.js';
import { activityPose } from './context-runtime.js';
import { surferPose } from './surf-group.js';

const reach = 250;
const caps = { low: 1600, medium: 2900, high: 4500, ultra: 5600 };
const kit = [0x36797c,0x956127,0xa84344,0x6a506d,0x558066,0x8e566d];
const between = (hour, start, end) => hour >= start && hour < end;
const summer = month => month >= 6 && month <= 9;

export function coastalOpen(kind, month, hour, dry) {
  if (!dry && kind !== 'surf') return false;
  switch (kind) {
    case 'haul': return between(hour, 5.75, 8.5);
    case 'dry-fish': return between(hour, 8.5, 17.5);
    case 'guard': return summer(month) && between(hour, 10, 19);
    case 'surf': case 'board': return between(hour, 7, 19);
    case 'ice': return summer(month) && between(hour, 12, 19);
    default: return between(hour, 7, 20.5);
  }
}

export function haulPose(item, site, day, time) {
  const phase = (1 - Math.cos((time / 44 + hash32(site.id, day) / 2 ** 32) * 2 * Math.PI)) * .5;
  const at = phase * (item.heights.length - 1), i = Math.min(item.heights.length - 2, Math.floor(at));
  return { ...item, x: item.x + phase * item.dx, y: item.y + phase * item.dy,
    h: item.heights[i] + (item.heights[i + 1] - item.heights[i]) * (at - i),
    grade: item.grades ? item.grades[i] + (item.grades[i + 1] - item.grades[i]) * (at - i) : 0 };
}

export function haulRope(tractor, net) {
  const e = -Math.sin(tractor.yaw), n = Math.cos(tractor.yaw);
  const hitch = { x: tractor.x - 1.72 * e, y: tractor.y - 1.72 * n, h: tractor.h + .54 };
  const c = Math.cos(net.grade ?? 0), s = Math.sin(net.grade ?? 0), along = 2.05 * c - .038 * s;
  const lead = { x: net.x + along * e, y: net.y + along * n, h: net.h + .038 * c + 2.05 * s };
  const dx = hitch.x - lead.x, dy = hitch.y - lead.y, rise = hitch.h - lead.h;
  return { role: 'tow-rope', x: (hitch.x + lead.x) * .5, y: (hitch.y + lead.y) * .5,
    h: (hitch.h + lead.h) * .5, yaw: Math.atan2(-dx, dy), grade: Math.atan2(rise, Math.hypot(dx, dy)),
    length: Math.hypot(dx, dy, rise), hitch, lead };
}

function fixtures(payload) {
  const rescue = [], kiosks = [];
  for (const { model, matrices } of payload.instances ?? []) {
    const name = model.split('@')[0];
    const list = name === 'rescue-tower' || name === 'rescue-base' ? rescue : name.includes('kiosk') ? kiosks : undefined;
    if (!list) continue;
    for (let i = 0; i < matrices.length; i += 16) list.push({ name, x: matrices[i + 12], y: -matrices[i + 14] });
  }
  return { rescue, kiosks };
}

function mounted(site, supports) {
  if (site.kind === 'guard') {
    const duplicate = supports.rescue.find(p => Math.hypot(p.x - site.x, p.y - site.y) < 120);
    return duplicate ? { ...site, original: duplicate.name, role: 'flag' } : { ...site, role: 'tower' };
  }
  if (site.kind === 'ice' && site.kiosk && supports.kiosks.some(p => Math.hypot(p.x - site.x, p.y - site.y) < 5))
    return { ...site, kiosk: false };
  return site;
}

function siteMembers(site, tile, eye, visible, clock) {
  if (site.kind === 'surf') {
    const pose = surferPose(site, activityPose(site, clock.time), tile, eye, visible, clock.ocean, clock.time);
    return pose ? [{ ...pose, role: 'surf', d: Math.hypot(pose.at.e - eye.e, pose.at.n - eye.n) }] : [];
  }
  let members;
  if (site.line) members = [{ ...activityPose(site, clock.time), role: site.kind }];
  else if (site.kind === 'haul') {
    members = site.items.map(item => haulPose(item, site, clock.day, clock.time));
    members.push(haulRope(members[0], members[1]));
  }
  else if (site.kind === 'dry-fish') members = site.spots;
  else if (site.kind === 'ice') {
    members = site.spots.map(p => ({ ...p, role: 'ice-person' }));
    if (site.kiosk) members.unshift({ ...site, role: 'ice-kiosk' });
  } else members = [site];
  const accepted = [];
  for (const [i, p] of members.entries()) {
    const at = { e: p.x + tile.originX, n: p.y + tile.originY, h: p.h };
    if (tile.pavement && (site.line || site.kind === 'ice')) {
      const actual = tile.pavement(at.e, at.n, at.h);
      if (Math.abs(actual - at.h) <= .34) at.h = actual;
    }
    const d = Math.hypot(at.e - eye.e, at.n - eye.n, at.h - (eye.h ?? at.h));
    const water = at.h < 4 ? clock.ocean?.sampleSurface?.(at.e, at.n) : undefined;
    if (Number.isFinite(water) && water + .24 > at.h) {
      if (site.kind === 'haul') return [];
      continue;
    }
    if (d > reach || !visible(at, p.radius ?? (site.kind === 'guard' || p.role === 'rack' ? 3.2 : 1.4))) continue;
    const far = d > 74;
    const model = !far && ['run', 'ride'].includes(p.role) ? `local-${p.role}-${p.phase}` :
      'coast-' + p.role + (far ? '@far' : '');
    const seed = p.seed ?? hash32(site.id, clock.day, i);
    accepted.push({ role: p.role, p, at, d, model, yaw: p.yaw, pitch: p.grade ?? 0, seed });
  }
  return accepted;
}

export class CoastalLife {
  tiles = new Map();
  existingTowers = new Map();
  witnesses = [];
  triangles = 0;

  add(key, data, payload, pavement) {
    this.tiles.delete(key);
    this.existingTowers.delete(key);
    if (!data) return;
    const supports = fixtures(payload);
    if (supports.rescue.length) this.existingTowers.set(key, supports.rescue.map(p => ({ zone: data.zone,
      e: data.originX+p.x,n: data.originY+p.y })));
    if (!data.coastal?.length) return;
    this.tiles.set(key, { key, zone: data.zone, originX: data.originX, originY: data.originY, size: data.size,
      pavement, events: data.coastal.map(site => mounted(site, supports)) });
  }

  remove(key) {
    this.tiles.delete(key);
    this.existingTowers.delete(key);
  }

  submit(models, player, quality, visible, clock, remaining, audit) {
    this.witnesses.length = 0;
    this.triangles = 0;
    const eye = models.observer ?? player, candidates = [];
    for (const tile of this.tiles.values()) {
      if (tile.zone !== player.zone || Math.hypot(Math.max(tile.originX - eye.e, 0, eye.e - tile.originX - tile.size),
        Math.max(tile.originY - eye.n, 0, eye.n - tile.originY - tile.size)) > reach) continue;
      for (let site of tile.events) {
        if (!coastalOpen(site.kind, clock.month, clock.hour, clock.dry)) continue;
        if (site.role === 'tower' && [...this.existingTowers.values()].some(towers => towers.some(p =>
          p.zone === tile.zone && Math.hypot(p.e - site.x - tile.originX,p.n - site.y - tile.originY) < 120))) {
          site = { ...site, role:'flag' };
        }
        const members = siteMembers(site, tile, eye, visible, clock);
        if (members.length) candidates.push({ tile, site, members, d: Math.min(...members.map(p => p.d)) });
      }
    }
    let budget = Math.min(remaining, caps[quality] ?? caps.high);
    const local = new Map(), assigned = new Set();
    for (const { tile, site, members } of candidates.sort((a, b) => a.d - b.d || a.site.id - b.site.id)) {
      const unique = site.kind === 'guard' ? `guard/${site.source}` :
        ['haul','dry-fish','ice'].includes(site.kind) ? `${site.kind}/${site.place}` : undefined;
      if (unique && assigned.has(unique)) continue;
      const claimed = local.get(tile.key) ?? 0;
      const batches = members.map(({ model }) => models.batch(model));
      const proposed = batches.reduce((sum, p) => sum + p.triangles, 0);
      if (proposed > budget || claimed + proposed > 3200) continue;
      const count = new Map();
      for (const b of batches) count.set(b, (count.get(b) ?? 0) + 1);
      if ([...count].some(([b, n]) => b.used + n > b.max)) continue;
      let accepted = 0;
      for (const [i, p] of members.entries()) {
        const batch = batches[i], index = batch.used;
        const top = site.kind === 'guard' ? 0xede269 : kit[p.seed % kit.length];
        models.put(p.model, p.at, p.yaw, p.pitch, p.seed, 0, 0, { top, length: p.p?.length });
        if (batch.used > index) {
          accepted += batch.triangles;
          if (audit) this.witnesses.push({ ...p, tile: tile.key, site, index });
        }
      }
      budget -= accepted;
      this.triangles += accepted;
      local.set(tile.key, claimed + accepted);
      if (accepted && unique) assigned.add(unique);
    }
  }
}
