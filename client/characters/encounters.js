import { hash32 } from '../../shared/hash.js';
import { CAST_SITES, isVisitorLandmark, placeContext } from './cast-sites.js';
import { createPlaceWindow } from './place-window.js';
import { appearanceForLook, inAcademicTerm, populationClock, regionalAppearance } from './population.js';
import { eveningHour, outdoorDiningWeather, venueActivity, VenueIndex } from './venue-hours.js';

const limits = { low: 6, medium: 10, high: 16, ultra: 24 };
const reach = { low: 72, medium: 96, high: 124, ultra: 150 };
const propReach = { low: 28, medium: 42, high: 58, ultra: 74 };
const step = 0.35;
const outdoorLeisure = new Set(['bench', 'cards', 'shoeshine', 'guitar', 'visitors', 'academic', 'nets']);

const member = (x, z, yaw, look, sit = false, back = false) => ({ x, z, yaw, look, sit, back });
const one = look => [member(0, 0, 0, look)];
const seats = (count, distance, look, back) => Array.from({ length: count }, (_, i) => {
  const yaw = i * 2 * Math.PI / count;
  return member(Math.sin(yaw) * distance, Math.cos(yaw) * distance, yaw, look, true, back);
});

const scenes = {
  chestnuts: { hours: [10, 20], activity: 'chestnuts', members: one('village-cap'), prop: [0.05, -0.75, 0.52] },
  newspaper: { hours: [7, 18.5], activity: 'newspaper', members: one(), prop: [0, -0.65, 0.42], handheld: 'newspaper' },
  varina: { hours: [7, 15], activity: 'varina', members: one('varina'), prop: [0, -0.66, 0.34] },
  cards: { hours: [11, 20], activity: 'cards', members: seats(4, 0.77, 'village-cap', true), prop: [0, 0, 0.47], handheld: 'cards' },
  nets: { hours: [6, 17], activity: 'nets', members: [member(0, 0, 0, 'fisher', true)], prop: [0.11, -0.64, 0.43] },
  shoeshine: { hours: [9, 17.5], activity: 'shoeshine', members: [member(0, 0, 0, 'shoeshine', true)],
    prop: [0, -0.61, 0.22], handheld: 'brush' },
  guitar: { hours: [11, 20.5], activity: 'guitar', members: one('musician'), prop: [-0.52, -0.51, 0.37] },
  cafe: { hours: [8, 25.12], activity: 'cafe', members: seats(2, 0.72, undefined, true), prop: [0, 0, 0.40], handheld: 'cup' },
  night: { hours: [21.5, 26], activity: 'chat', members: [member(0, .52, -.24), member(0, -.52, Math.PI + .21),
    member(.73, 0, Math.PI / 2), member(-.73, 0, -Math.PI / 2)], handheld: 'cup' },
  academic: { hours: [8, 18], activity: 'chat', members: [member(-0.49, 0, -0.65, 'academic'),
    member(0.49, 0, 0.65, 'academic')] },
  nazare: { hours: [9, 18], activity: 'chat', members: one('nazare') },
  bench: { hours: [9, 19], activity: 'chat', members: [member(0, 0, 0, 'village-cap', true),
    member(0.94, -0.40, 0.70, 'village-black')] },
  commuter: { hours: [7, 19], activity: 'chat', members: one() },
  shelter: { hours: [7, 23], activity: 'chat', members: [member(-.48, -.27, -.16), member(.48, -.27, .16)] },
  visitors: { hours: [9, 20], activity: 'chat', members: one() },
};

export function encounterDefinition(role) {
  return Object.hasOwn(scenes, role) ? scenes[role] : undefined;
}

function seedOf(id) {
  let value = 0;
  for (const char of id) value = Math.imul(value, 31) + char.codePointAt(0) | 0;
  return hash32(value, 46);
}

function weekendNight({ hour, weekday }) {
  const nightDay = hour < 2 ? (weekday + 6) % 7 : weekday;
  return nightDay === 5 || nightDay === 6;
}

function memberCount(site, clock, wetness, dry, seed) {
  const { role } = site;
  const { hour, month, weekday, day } = clock;
  const late = eveningHour(hour);
  if ((!dry || wetness >= .35) && outdoorLeisure.has(role)) return 0;
  const roll = hash32(seed, 186) / 2 ** 32;
  if (role === 'cafe') {
    if (!dry || late >= scenes.cafe.hours[1]) return 0;
    if (hour < 21 && hour >= 8) return 2;
    const turnout = 1 - .9 * Math.max(0, Math.min(1, (late - 21) / 3.5));
    const venueId = site.venueId ?? (site.feature ? Number(site.feature.split('/')[1]) : seed);
    return roll < turnout * venueActivity(venueId, hour) ? 2 : 0;
  }
  if (role === 'night') {
    if (!dry || late < scenes.night.hours[0] || late >= scenes.night.hours[1]) return 0;
    const weekend = weekendNight(clock);
    const turnout = (weekend ? 1 : .35) * Math.min(1, (26 - late) / 1.5);
    return roll < turnout ? (weekend ? 3 : 2) + (hash32(seed, 19) & 1) : 0;
  }
  const [start, end] = scenes[role].hours;
  if (hour < start || hour >= end || (role === 'chestnuts' && month > 2 && month < 11) ||
      (role === 'academic' && !inAcademicTerm({ month, day, weekday })) ||
      (role === 'commuter' && !(weekday > 0 && weekday < 6 && (hour < 10 || hour >= 16))) ||
      (role === 'visitors' && seed % 4 >= (month >= 6 && month <= 9 ? 4 : 1)) ||
      (role === 'nazare' && wetness >= .72)) return 0;
  return scenes[role].members.length;
}

function offset(site, x, z) {
  const cos = Math.cos(site.yaw), sin = Math.sin(site.yaw);
  return { e: site.e + x * cos + z * sin, n: site.n + x * sin - z * cos };
}

function safeGround(world, { e, n }, radius) {
  const sample = world.ground(e, n);
  if (!sample || sample.water || !Number.isFinite(sample.h) ||
      world.collideCircle?.(e, n, radius, sample.h, sample.h + 2.2)?.hit) return null;
  return { e, n, h: sample.h };
}

const adjustments = [[0, 0], [1.4, 0], [-1.4, 0], [0, -1.4], [0, 1.4], [2.4, 1.6], [-2.4, 1.6],
  [2.4, -1.6], [-2.4, -1.6], [0, 3.2], [0, -3.2]];
const visitorAdjustments = [[0, 0], ...[8, 16, 24].flatMap(radius => Array.from({ length: 8 }, (_, i) =>
  [radius * Math.cos(i * Math.PI / 4), radius * Math.sin(i * Math.PI / 4)]))];

export function settleEncounter(world, site, count) {
  const { members, prop } = scenes[site.role];
  const search = site.frontage || site.role === 'bench' ? [[0, 0]] : site.role === 'visitors' ? visitorAdjustments : adjustments;
  for (const [x, z] of search) {
    const shifted = { ...site, ...offset(site, x, z) };
    const center = safeGround(world, shifted, 0.28);
    if (!center) continue;
    const cast = members.slice(0, count ?? members.length).map(({ x, z }) => safeGround(world, offset(shifted, x, z), 0.36));
    if (cast.some(pose => !pose || Math.abs(center.h - pose.h) > 0.19)) continue;
    if (site.role === 'shelter') {
      if (cast.some(({ h }) => Math.abs(h - site.floor) > .25)) continue;
      for (const pose of cast) pose.h = site.floor;
    }
    const platform = prop ? safeGround(world, offset(shifted, prop[0], prop[1]), prop[2]) : center;
    if (!platform || Math.abs(platform.h - center.h) > 0.20) continue;
    const platformEdge = prop ? safeGround(world, offset(shifted, prop[0] + prop[2], prop[1]), 0.16) : center;
    if (platformEdge && Math.abs(platformEdge.h - center.h) <= 0.23) return { center, cast, platform };
  }
  return null;
}

function near(a, b, radius) {
  return (a.e - b.e) ** 2 + (a.n - b.n) ** 2 < radius ** 2;
}

function collectSites(zone, player, radius, tiles, places, late, venueIndex, raining) {
  const result = CAST_SITES.filter(site => site.zone === zone && near(site, player, radius));
  const seen = new Set();
  for (const tile of tiles.values()) {
    if (tile.zone !== zone || Math.abs(tile.e - player.e) > radius + 256 || Math.abs(tile.n - player.n) > radius + 256) continue;
    if (raining) {
      for (const site of tile.shelters) if (near(site, player, radius)) result.push(site);
    }
    for (const point of tile.points) {
      if (point.kind === 'village' || !near(point, player, radius)) continue;
      if (late && point.kind === 'cafe' && tile.venues.some(venue => venue.id === point.id && venue.front)) continue;
      const id = `${zone}/point/${point.kind}/${point.id}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const seed = seedOf(id);
      const context = placeContext(zone, point.e, point.n, places);
      let role = point.kind;
      if (role === 'bench') {
        if (!context.interior || seed % 3 !== 0) continue;
      } else if (role === 'stop') {
        if (raining || !context.metro || seed % 3 !== 0) continue;
        role = 'commuter';
      } else if (role === 'cafe') {
        if (!places.some(p => p.z === zone && p.k === 'square' && near({ e: p.x, n: p.y }, point, 45))) continue;
      }
      const yaw = Number.isFinite(point.dir) && point.dir >= 0 ? -(point.dir % 360) * Math.PI / 180
        : role === 'bench' ? 0 : seed / 2 ** 32 * 2 * Math.PI;
      const site = { ...point, id, zone, role, yaw, priority: role === 'commuter' ? 3 : 2, context };
      if (role === 'cafe' || role === 'newspaper') Object.assign(site, offset(site, 0, 2.1));
      if (role === 'cafe') site.venueId = point.id;
      result.push(site);
    }
    if (!late) continue;
    for (const { id, e, n, front } of tile.venues) {
      if (!front || !near(front, player, radius)) continue;
      const cafeId = `${zone}/point/cafe/${id}`;
      if (!seen.has(cafeId)) {
        seen.add(cafeId);
        result.push({ ...front, id: cafeId, venueId: id, zone, role: 'cafe', priority: 2, frontage: true });
      }
      const nightId = `${zone}/point/night/${id}`;
      if (front.night !== false && !seen.has(nightId) && venueIndex.count(e, n, 60) >= 4) {
        seen.add(nightId);
        result.push({ ...front, id: nightId, venueId: id, zone, role: 'night', priority: 3, frontage: true });
      }
    }
  }
  for (const place of places) {
    const { z, x: e, y: n, n: name } = place;
    if (z !== zone || !near({ e, n }, player, radius)) continue;
    let role;
    if (place.k === 'square' && placeContext(zone, e, n, places).interior) role = 'cards';
    else if (isVisitorLandmark(place)) role = 'visitors';
    else continue;
    const id = `${zone}/place/${role}/${e}/${n}/${name}`;
    const yaw = seedOf(id) / 2 ** 32 * 2 * Math.PI;
    const site = { id, role, zone, e, n, yaw, priority: role === 'cards' ? 1 : 4 };
    if (role === 'visitors') Object.assign(site, offset(site, 0, 4));
    result.push(site);
  }
  return result;
}

function shelterSites(key, { zone, originX, originY, instances }) {
  const batch = instances?.find(({ model }) => model === 'bus-shelter' || model === 'bus-shelter@far');
  if (!batch) return [];
  const result = [], { matrices } = batch;
  for (let i = 0; i + 15 < matrices.length; i += 16) {
    const e = originX + matrices[i + 12], n = originY - matrices[i + 14];
    const floor = matrices[i + 13] + .11 * matrices[i + 5];
    const yaw = Math.atan2(matrices[i + 8], matrices[i]);
    if (Number.isFinite(e + n + floor + yaw)) {
      result.push({ id: `${key}/shelter/${i / 16}`, role: 'shelter', zone, e, n, floor, yaw, priority: 2, frontage: true });
    }
  }
  return result;
}

export function createEncounters(ctx, spawn, createProps, spawnCrowd) {
  const { world, player, origin, uniforms, settings } = ctx;
  const placeWindow = createPlaceWindow(ctx.characterPlaceFetch ??
    (typeof window !== 'undefined' ? (...args) => globalThis.fetch(...args) : undefined));
  const tiles = new Map(), active = new Map();
  let elapsed = 0, next = 0, clockKey, clock, villages = [], venues, venueZone;
  function localClock(zone = player.zone) {
    const seconds = ctx.services?.clock?.unixSeconds?.() ?? settings?.date?.getTime() / 1000;
    const minute = Math.floor(seconds / 60);
    const key = `${zone}/${minute}`;
    if (key !== clockKey) {
      clockKey = key;
      clock = populationClock(new Date(minute * 60_000), zone);
    }
    return clock;
  }
  const wetness = () => uniforms?.uWetness?.value ?? 0;
  const wind = () => uniforms?.uWindSpeed?.value ?? 0;

  function looks(seed, site, requested, places) {
    if (requested) return appearanceForLook(seed, requested);
    const context = site.context ?? placeContext(site.zone, site.e, site.n, places);
    return regionalAppearance(seed, { ...context, clock: localClock(site.zone), wetness: wetness(), wind: wind() });
  }

  function remove(entry, key) {
    for (const actor of entry.actors) actor.dispose();
    entry.props?.dispose();
    active.delete(key);
  }

  function reconcile() {
    placeWindow.update(player, elapsed);
    const places = [...placeWindow.entries, ...villages];
    const quality = settings?.quality;
    const radius = reach[quality] ?? reach.high;
    const cap = limits[quality] ?? limits.high;
    const civil = localClock();
    const nightCap = weekendNight(civil) ? cap : Math.max(3, Math.floor(cap / 4));
    const evening = eveningHour(civil.hour);
    const late = evening >= 21 && evening < 26;
    const dry = outdoorDiningWeather(ctx);
    if (late && dry && (!venues || venueZone !== player.zone)) {
      venues = new VenueIndex();
      venueZone = player.zone;
      for (const tile of tiles.values()) if (tile.zone === venueZone) {
        for (const venue of tile.venues) venues.add(venue);
      }
    }
    const raining = !dry && ctx.services?.weather?.getState?.()?.rain >= .20;
    const candidates = collectSites(player.zone, player, radius + 12, tiles, places, late && dry, venues, raining);
    const distance = site => Math.hypot(site.e - player.e, site.n - player.n);
    candidates.sort((a, b) => a.priority - b.priority || distance(a) - distance(b) || (a.id < b.id ? -1 : 1));
    const keep = new Set(), occupied = [];
    let count = 0, lateCafeCount = 0, nightCount = 0;
    for (const site of candidates) {
      const entry = active.get(site.id);
      const d = distance(site);
      const rule = scenes[site.role];
      const seed = seedOf(site.id);
      const wanted = memberCount(site, civil, wetness(), dry, seed);
      const lateCafe = late && site.role === 'cafe';
      if (!wanted || d > radius + (entry ? 12 : 0) || count + wanted > cap ||
          (lateCafe && lateCafeCount + wanted > Math.ceil(cap / 4) * 2) ||
          (site.role === 'night' && nightCount + wanted > nightCap) ||
          occupied.some(other => near(other, site, site.frontage ? (site.role === 'night' && other.role === 'night' ? 13 : 4.5) :
            site.priority <= 1 ? 8 : 17))) continue;
      const batched = Boolean(spawnCrowd && (lateCafe || site.role === 'night'));
      const reuse = entry?.actors.length === wanted && entry.batched === batched && entry.site.yaw === site.yaw &&
        entry.site.e === site.e && entry.site.n === site.n;
      const layout = reuse ? entry.layout : settleEncounter(world, site, wanted);
      const sample = layout && world.ground(layout.center.e, layout.center.n);
      if (!sample || sample.water) continue;
      if (entry && !reuse) remove(entry, site.id);
      const wantedAppearance = rule.members.slice(0, wanted).map((member, index) => ({
        ...looks(hash32(seed, index), site, member.look, places), handheld: rule.handheld,
      }));
      const actors = reuse ? entry.actors : wantedAppearance.map((appearance, index) => batched
        ? spawnCrowd(appearance, hash32(seed, index), lateCafe ? (index === 0 ? 3 : 2) : 1)
        : spawn(appearance));
      const visibleProps = !batched && d <= (propReach[quality] ?? propReach.high) + (entry?.props ? 6 : 0);
      let props = reuse ? entry.props : undefined;
      if (props && !visibleProps) { props.dispose(); props = undefined; }
      if (!props && visibleProps && rule.prop) {
        props = createProps?.(site.role, rule.members.filter(member => member.sit), seed);
      }
      const oldLooks = reuse ? entry.looks : undefined;
      if (oldLooks) for (let i = 0; i < actors.length; i++) {
        if (oldLooks[i].wardrobe !== wantedAppearance[i].wardrobe || oldLooks[i].outfit !== wantedAppearance[i].outfit) {
          actors[i].setAppearance(wantedAppearance[i]);
        }
      }
      active.set(site.id, { site, layout, actors, seed, props, looks: wantedAppearance, batched });
      keep.add(site.id);
      occupied.push(site);
      count += actors.length;
      if (lateCafe) lateCafeCount += actors.length;
      if (site.role === 'night') nightCount += actors.length;
    }
    for (const [key, entry] of active) if (!keep.has(key)) remove(entry, key);
  }

  function refreshVillages() {
    villages = [];
    for (const { zone, points } of tiles.values()) {
      for (const point of points) if (point.kind === 'village') villages.push({ z: zone, k: 'village', x: point.e, y: point.n });
    }
  }

  return {
    addTile(key, payload) {
      if (payload.level !== 0) return;
      const points = payload.plugins?.characters?.points;
      const food = payload.plugins?.characters?.venues;
      const shelters = shelterSites(key, payload);
      if (points?.length || food?.length || shelters.length) tiles.set(key, { zone: payload.zone, e: payload.originX + 256, n: payload.originY + 256,
        points: points ?? [], venues: food ?? [], shelters });
      else tiles.delete(key);
      venues = undefined;
      refreshVillages();
      next = 0;
    },
    removeTile(key) {
      if (!tiles.delete(key)) return;
      venues = undefined;
      refreshVillages();
      next = 0;
    },
    appearanceAt(seed, { zone, e, n }) {
      return looks(seed, { zone, e, n }, undefined, [...placeWindow.entries, ...villages]);
    },
    update(dt) {
      if (!world?.ground || world.mock) return;
      elapsed += Number.isFinite(dt) ? Math.max(0, dt) : 0;
      for (const [key, entry] of active) {
        if (player.spawning || player.zone !== entry.site.zone) remove(entry, key);
      }
      if (player.spawning) { next = 0; return; }
      if (elapsed >= next) {
        next = elapsed + step;
        reconcile();
      }
      for (const { site, layout, actors, seed, props } of active.values()) {
        const { members, activity } = scenes[site.role];
        for (let i = 0; i < actors.length; i++) {
          const { yaw, sit } = members[i];
          actors[i].setPose({ ...layout.cast[i], zone: site.zone, yaw: site.yaw + yaw, mode: 'walk',
            speed: 0, grounded: true, sit, pitch: sit ? -0.24 : 0, activity,
            activityTime: elapsed, activitySeed: (seed + i * 29) & 4095 });
        }
        if (props) {
          const { e, n, h } = layout.center;
          props.object.position.set(...origin.local(e, n, h));
          props.object.rotation.y = site.yaw;
          const dir = uniforms?.uWindDir?.value;
          const strength = Math.min(1.7, Math.max(0, wind()) * 0.11);
          const cos = Math.cos(site.yaw), sin = Math.sin(site.yaw);
          const x = dir?.x ?? 0, z = -(dir?.y ?? 0);
          props.update(elapsed, (x * cos - z * sin) * strength, (x * sin + z * cos) * strength);
        }
      }
    },
    stats() {
      const result = { encounters: active.size, actors: 0, draws: 0, triangles: 0, bufferBytes: 0,
        tilePoints: 0, placeEntries: placeWindow.entries.length, near: 0, mid: 0, far: 0 };
      for (const tile of tiles.values()) result.tilePoints += tile.points.length;
      for (const { actors, props } of active.values()) {
        result.actors += actors.length;
        result.draws += props?.draws ?? 0;
        result.triangles += props?.triangles ?? 0;
        result.bufferBytes += props?.bufferBytes ?? 0;
        for (const actor of actors) {
          const cost = actor.renderCost;
          if (!cost?.lod) continue;
          result[cost.lod]++;
          result.draws++;
          result.triangles += cost.triangles;
          result.bufferBytes += cost.bufferBytes;
        }
      }
      return result;
    },
    dispose() {
      placeWindow.dispose();
      for (const [key, entry] of active) remove(entry, key);
      tiles.clear();
      villages = [];
    },
  };
}
