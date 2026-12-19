import { hash32 } from '../../shared/hash.js';
import { crowdLook, WalkerLooks } from '../life/appearance.js';
import { GAIT_PER_METRE } from '../life/crowd-gait.js';
import { CrowdWeather, rainCrowdSlot } from '../life/crowd-weather.js';
import { crowdHair, populationClock, shoppingActivity } from './population.js';
import { walkShoppingLane } from './shopping-streets.js';
import { VenueCrowdModels } from './venue-crowd.js';

const presets = {
  low: [75, 20], medium: [110, 44], high: [155, 84], ultra: [190, 132],
};

export function shoppingSlots(lane, activity) {
  const expected = lane.density * lane.length * activity;
  const whole = Math.floor(expected);
  return whole + Number(hash32(lane.seed, 155) / 2 ** 32 < expected - whole);
}

export class ShoppingCrowd {
  tiles = new Map();
  looks = new WalkerLooks();
  pose = {};
  position = {};
  elapsed = 0; // Walking time integrates the pace so weather changes do not teleport shoppers.
  weather = new CrowdWeather();
  activity = 0;
  minute = NaN;
  people = [];
  guests = new Set();

  constructor(ctx) {
    this.ctx = ctx;
  }

  createGuest(appearance, seed, mode) {
    const resolveLook = value => value ? crowdLook(crowdHair(value, seed)) : undefined;
    const guest = { look: resolveLook(appearance), seed, mode };
    this.guests.add(guest);
    return {
      setPose(pose) { guest.pose = pose; },
      setAppearance(value) { guest.look = resolveLook(value); },
      dispose: () => this.guests.delete(guest),
    };
  }

  add(key, payload) {
    const lanes = payload?.plugins?.characters?.shopping;
    const { zone, originX, originY } = payload ?? {};
    if (!lanes?.length || ![zone, originX, originY].every(Number.isFinite)) {
      this.remove(key);
      return;
    }
    this.tiles.set(key, { zone, originX, originY, lanes });
    this.selection = undefined;
  }

  remove(key) {
    if (this.tiles.delete(key)) this.selection = undefined;
  }

  select(player, radius, limit) {
    const lanes = [], max = radius ** 2;
    for (const tile of this.tiles.values()) {
      if (tile.zone !== player.zone) continue;
      const e = player.e - tile.originX, n = player.n - tile.originY;
      if (e < -radius || e > 512 + radius || n < -radius || n > 512 + radius) continue;
      for (const lane of tile.lanes) {
        const distance = (lane.x - e) ** 2 + (lane.y - n) ** 2;
        if (distance <= max) lanes.push({ tile, lane, distance });
      }
    }
    lanes.sort((a, b) => a.distance - b.distance || a.lane.seed - b.lane.seed);
    this.people.length = 0;
    for (const { tile, lane } of lanes) {
      const slots = shoppingSlots(lane, this.activity);
      for (let i = 0; i < slots && this.people.length < limit; i++) {
        this.people.push({ tile, lane, index: i, slots, look: { seed: hash32(lane.seed, i), lane: { path: lane } } });
      }
      if (this.people.length === limit) break;
    }
    this.selection = { e: player.e, n: player.n, zone: player.zone, radius, limit };
  }

  update(dt) {
    const { player, services = {}, settings, uniforms } = this.ctx;
    if (!this.models && !this.tiles.size && !this.guests.size) return;
    if (![player?.e, player?.n, player?.zone].every(Number.isFinite)) return;
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    const weather = services.life?.weather ?? this.weather.update(step, this.ctx);
    this.elapsed += step * weather.pace;
    const seconds = services.clock?.unixSeconds?.() ?? settings?.date?.getTime() / 1000;
    const minute = Number.isFinite(seconds) ? Math.floor(seconds / 60) : -1;
    if (minute !== this.minute || player.zone !== this.clockZone) {
      this.minute = minute;
      this.clockZone = player.zone;
      this.clock = populationClock(minute < 0 ? undefined : new Date(minute * 60000), player.zone);
      const activity = shoppingActivity(this.clock);
      if (Math.abs(activity - this.activity) >= .02) {
        this.selection = undefined;
        this.activity = activity;
      }
    }
    const [radius, limit] = presets[settings?.quality] ?? presets.high;
    const scaledLimit = Math.round(limit * Math.min(1, services.life?.density?.crowd ?? 1));
    const last = this.selection;
    if (!last || last.radius !== radius || last.limit !== scaledLimit || last.zone !== player.zone ||
        (last.e - player.e) ** 2 + (last.n - player.n) ** 2 > 12 ** 2) this.select(player, radius, scaledLimit);
    if (!this.models && !this.people.length && !this.guests.size) return;
    if (!this.models) {
      this.models = new VenueCrowdModels(this.ctx, { walkerCapacity: presets.ultra[1] });
      this.models.group.name = 'Shopping street pedestrians';
    }
    this.models.begin(weather);
    for (const guest of this.guests) {
      const { pose } = guest;
      if (pose?.zone === player.zone && (!services.life?.visible || services.life.visible(pose, 2))) {
        this.models.putEncounter(guest);
      }
    }
    this.looks.begin(services.characters, player.zone, this.clock.hour * 3600, uniforms);
    const at = this.position;
    for (const person of this.people) {
      if (!rainCrowdSlot(person.look.seed, weather.density)) continue;
      const { lane, tile, index, slots } = person;
      const p = walkShoppingLane(lane, this.elapsed, index, slots, this.pose);
      at.e = tile.originX + p.x;
      at.n = tile.originY + p.y;
      at.h = p.h;
      const distance2 = (at.e - player.e) ** 2 + (at.n - player.n) ** 2;
      if (distance2 > radius ** 2 || (services.life?.visible && !services.life.visible(at, 2))) continue;
      this.models.putWalker(at, p.yaw, p.seed,
        this.elapsed * p.speed * GAIT_PER_METRE + index, p.speed * weather.pace, this.looks.at(person.look, at));
    }
    this.models.end();
  }

  stats() {
    return this.models?.stats() ?? { draws: 0, triangles: 0, instances: 0 };
  }

  dispose() {
    this.models?.dispose();
    this.models = undefined;
    this.people.length = 0;
    this.guests.clear();
    this.tiles.clear();
  }
}
