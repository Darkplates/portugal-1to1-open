import { LC, SURF, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { styleAt } from '../../shared/regions.js';
import { SOURCE } from './build.js';
import { AudioMixer, MAX_VOICES } from './mixer.js';
import { baixaCrowd, festivalAt } from './places.js';
import { BellClock, bellStrikes, bellTravel, birdVariant, fadoHours, localSoundTime, wildlife } from './schedule.js';
import { AudioTiles, terrainShadows } from './spatial.js';
import { SOUNDS } from './synthesis.js';

const PRESETS = Object.freeze({
  low: { voices: 12, scan: 0.43, churches: 1, occlusion: 3 },
  medium: { voices: 18, scan: 0.32, churches: 2, occlusion: 5 },
  high: { voices: 24, scan: 0.22, churches: 3, occlusion: 8 },
  ultra: { voices: MAX_VOICES, scan: 0.16, churches: 4, occlusion: 12 },
});
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const finite = Number.isFinite;
const number = (value, fallback) => finite(value) ? value : fallback;
const fade = (distance, range) => Math.max(0, 1 - distance / range) ** 1.35;
const dist = (a, b) => Math.hypot(a.e - b.e, a.n - b.n);
const unit = seed => seed / 0x100000000;
const point = (e, n, h) => ({ e, n, h });

function defaultContext() {
  const Constructor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  return Constructor ? new Constructor({ latencyHint: 'interactive' }) : null;
}

function defaultSampleWorker() {
  try { return new Worker(new URL('./synth-worker.js', import.meta.url), { type: 'module', name: 'Portugal audio synthesis' }); }
  catch { return undefined; }
}

function listenerPose(ctx, position, quaternion) {
  const { player, camera, origin } = ctx;
  const p = position && camera?.getWorldPosition ? camera.getWorldPosition(position) : camera?.position;
  const local = p && finite(p.x + p.y + p.z)
    ? [p.x, p.y, p.z] : origin.local(player.e, player.n, player.h + (player.eye ?? 1.7));
  const pose = origin.absolute ? point(...origin.absolute(...local)) : point(player.e, player.n, local[1]);
  const q = quaternion && camera?.getWorldQuaternion ? camera.getWorldQuaternion(quaternion) : camera?.quaternion;
  if (!q) return { local, pose, forward: [0, 0, -1], up: [0, 1, 0] };
  const { x, y, z, w } = q;
  return {
    local, pose,
    forward: [-2 * (x * z + w * y), -2 * (y * z - w * x), 2 * (x * x + y * y) - 1],
    up: [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
  };
}

export function weatherForAudio(services, uniforms = {}) {
  const service = services.weather;
  const weather = service?.getState?.() ?? service?.state ?? service;
  return {
    wind: Math.max(0, number(weather?.windSpeed, number(weather?.wind, number(uniforms.uWindSpeed?.value, 0)))),
    rain: clamp(number(weather?.rain, number(weather?.rainIntensity, 0))),
    storm: clamp(number(weather?.storm, weather?.storm === true || weather?.preset === 'storm' ? 1 : 0)),
    temperature: number(weather?.temperatureC ?? weather?.temperature, undefined),
    heat: number(weather?.heat, 0),
  };
}

export function oceanForAudio(service, player, sea, weather = { wind: 7.5, storm: 0 }) {
  const { zone } = player, { e, n } = sea ?? player;
  const ocean = service?.getSwell?.(zone, e, n) ?? service?.getWaveHeight?.(zone, e, n) ?? service?.getState?.() ?? service;
  const storm = number(weather.storm, 0), wind = number(weather.wind, 7.5);
  const fallback = 1.02 + 0.084 * wind + 0.85 * storm;
  const reported = [ocean?.height, ocean?.waveHeight, ocean?.swellHeight, ocean?.significantWaveHeight,
    ocean?.amplitude, ocean?.swell, ocean].find(finite);
  return {
    amplitude: clamp(number(reported, fallback), 0, 13),
    period: clamp(number(ocean?.period, (12 + 2 * storm) * number(ocean?.periodScale, 1)), 4, 25),
  };
}

const FUNICULARS = new Set(['Bica', 'Gloria', 'Lavra']);

function nearbyTrams(service, player) {
  const get = service?.getNearbyTrams ?? service?.getTrams;
  return typeof get === 'function' ? get.call(service, player.zone, player.e, player.n, 155) : service?.trams;
}

export function tramForAudio(service, player, sampledTrack, elapsed, trackAt) {
  const raw = nearbyTrams(service, player);
  if (Array.isArray(raw)) {
    let nearest;
    for (const tram of raw) {
      if (tram.zone !== undefined && tram.zone !== player.zone) continue;
      if (FUNICULARS.has(tram.route) || tram.model === 'funicular') continue;
      if (![tram.e, tram.n, tram.h].every(finite)) continue;
      const distance = dist(player, tram);
      if (distance > 155 || (nearest && distance >= nearest.distance)) continue;
      nearest = {
        ...point(tram.e, tram.n, tram.h + 1.2), distance, speed: Math.abs(number(tram.speed, 4)),
        curvature: finite(tram.curvature) ? Math.abs(tram.curvature) : undefined,
        bell: tram.bell === true || tram.bell === 1,
        key: tram.id ?? 'life-tram', route: tram.route,
      };
    }
    if (nearest && nearest.curvature === undefined) {
      nearest.curvature = trackAt ? trackAt(nearest)?.curvature ?? 0 : sampledTrack?.curvature ?? 0;
    }
    return nearest;
  }
  if (!sampledTrack) return null;
  const p = (elapsed + (hash32(player.zone, Math.floor(sampledTrack.e / 1024), Math.floor(sampledTrack.n / 1024)) % 33)) % 42;
  if (p >= 14) return null;
  const { dx, dy } = sampledTrack;
  const length = Math.hypot(dx, dy) || 1, offset = (p - 7) * 4.2;
  return {
    ...sampledTrack, e: sampledTrack.e + dx * offset / length, n: sampledTrack.n + dy * offset / length,
    speed: 4.2, key: 'track-tram', bell: false, distance: Math.sqrt(sampledTrack.distance2),
  };
}

function nearestTransit(poses, player, range, predicate) {
  let best, nearest = range;
  for (const pose of poses ?? []) {
    if (!predicate(pose) || pose.zone !== undefined && pose.zone !== player.zone) continue;
    const position = pose.at ?? pose;
    if (![position.e, position.n, position.h].every(finite)) continue;
    const distance = dist(player, position);
    if (distance >= nearest) continue;
    nearest = distance;
    best = { ...point(position.e, position.n, position.h + 1.8), distance,
      speed: Math.abs(number(pose.speed, 0)), key: pose.id ?? pose.route };
  }
  return best;
}

export function ferryForAudio(service, player) {
  if (player.zone !== ZONE.MAINLAND) return undefined;
  const ferries = service?.getNearbyFerries?.(player.zone, player.e, player.n, SOUNDS.ferryHorn.range)
    ?? service?.transit;
  return nearestTransit(ferries, player, SOUNDS.ferryHorn.range, pose => pose.route === 'Cacilhas');
}

export class Soundscape {
  #tiles = new AudioTiles();
  #bells = new BellClock();
  #queue = [];
  #timers = new Map();
  #loops = new Map();
  #oneShots = new Map();
  #fields = {};
  #elapsed = 0;
  #lastScan = -Infinity;
  #lastClockInstant;
  #walkDistance = 0;
  #lastStep = -Infinity;
  #serial = 0;
  #disposed = false;
  #volume;
  #muted;
  #mixer;
  #unlocking;
  #previous;
  #tram;
  #pose;
  #cameraPosition;
  #cameraQuaternion;
  #room;
  #roomCandidate;
  #roomSince = 0;
  #generation = 0;
  #lastTramBell = new Map();
  #lastFerries = new Set();
  #swell;

  constructor(ctx, { createContext = defaultContext, createSampleWorker = defaultSampleWorker, gestures = globalThis.window } = {}) {
    this.ctx = ctx;
    this.createContext = createContext;
    this.createSampleWorker = createSampleWorker;
    this.gestures = gestures;
    this.#volume = clamp(number(ctx.settings?.audioVolume, number(ctx.settings?.volume, 0.7)));
    this.#muted = Boolean(ctx.settings?.audioMuted ?? ctx.settings?.muted);
    if (ctx.THREE?.Vector3) this.#cameraPosition = new ctx.THREE.Vector3();
    if (ctx.THREE?.Quaternion) this.#cameraQuaternion = new ctx.THREE.Quaternion();
    gestures?.addEventListener('pointerdown', this.#gesture, true);
    gestures?.addEventListener('keydown', this.#gesture, true);
    ctx.events?.addEventListener('teleport', this.#teleport);
    ctx.events?.addEventListener('thunder', this.#thunder);
    ctx.events?.addEventListener('trambell', this.#trambell);
  }

  get volume() { return this.#volume; }
  get muted() { return this.#muted; }
  get state() { return this.#mixer?.context.state ?? 'locked'; }
  stats() {
    return {
      state: this.state, voices: this.#mixer?.count ?? 0, limit: this.#mixer?.limit ?? 0,
      activeVoices: this.#mixer?.activeVoices() ?? {}, room: this.#room ?? 'country',
      tiles: this.#tiles.size, surface: this.#fields.surface,
    };
  }

  #gesture = () => { void this.unlock(); };
  #teleport = () => { this.#reset(); };
  async unlock() {
    if (this.#disposed) return false;
    if (this.#unlocking) return this.#unlocking;
    let context = this.#mixer?.context;
    try {
      if (!context) {
        context = this.createContext();
        if (!context) return false;
        this.#mixer = new AudioMixer(context, { sampleWorker: this.createSampleWorker() });
        this.#mixer.setVolume(this.#volume);
        this.#mixer.setMuted(this.#muted);
      }
      if (context.state === 'running') return true;
      this.#unlocking = context.resume().then(() => !this.#disposed && context.state === 'running', () => false);
      return await this.#unlocking;
    } catch {
      if (context && !this.#mixer) void context.close().catch(() => {});
      return false;
    } finally {
      this.#unlocking = undefined;
    }
  }

  setVolume(value) {
    if (!finite(value)) return;
    this.#volume = clamp(value);
    this.#mixer?.setVolume(this.#volume);
  }

  setMuted(muted) {
    this.#muted = Boolean(muted);
    this.#mixer?.setMuted(this.#muted);
  }

  addTile(key, payload) { this.#tiles.add(key, payload); }
  removeTile(key) { this.#tiles.remove(key); }

  #reset() {
    this.#generation++;
    this.#previous = undefined;
    this.#walkDistance = 0;
    this.#lastStep = -Infinity;
    this.#lastScan = -Infinity;
    this.#lastClockInstant = undefined;
    this.#queue.length = 0;
    this.#fields = {};
    this.#timers.clear();
    this.#lastTramBell.clear();
    this.#lastFerries.clear();
    this.#swell = undefined;
    this.#loops.clear();
    this.#oneShots.clear();
    this.#bells.reset();
    this.#tram = undefined;
    this.#room = this.#roomCandidate = undefined;
    this.#mixer?.clear();
  }

  #thunder = (event) => {
    const { e, n, h, zone, gain } = event.detail ?? {};
    if (zone !== undefined && zone !== this.ctx.player.zone) return;
    const p = [e, n, h].every(finite) ? point(e, n, h) : this.#nearby(232, 210, 170);
    this.#timers.set('thunder', { next: this.#elapsed + 34, count: 0 });
    this.#play('thunder', p, { gain: clamp(number(gain, 0.8)) });
  };

  #trambell = (event) => {
    const { id = 'life-tram', e, n, h, zone, route } = event.detail ?? {};
    if (zone !== undefined && zone !== this.ctx.player.zone) return;
    if ([e, n, h].every(finite)) this.#ringTram(id, point(e, n, h + 1.2), route);
  };

  #ringTram(id, tram, route) {
    if (this.#elapsed - (this.#lastTramBell.get(id) ?? -Infinity) < 2) return;
    if (this.#play('tramBell', tram, { variant: route === '28E' ? 1 : 0 })) {
      this.#lastTramBell.set(id, this.#elapsed);
      if (this.#lastTramBell.size > 48) this.#lastTramBell.delete(this.#lastTramBell.keys().next().value);
    }
  }

  #nearby(seed, distance, height) {
    const { player } = this.ctx;
    const angle = unit(hash32(Math.floor(player.e / 48), Math.floor(player.n / 48), seed)) * Math.PI * 2;
    return point(player.e + Math.sin(angle) * distance, player.n + Math.cos(angle) * distance, player.h + height);
  }

  #options(position, occluded) {
    if (!position) return {};
    return { position: this.ctx.origin.local(position.e, position.n, position.h), occluded };
  }

  #occluded(position, name) {
    if (!position || !this.#pose) return false;
    const { world, player } = this.ctx;
    return this.#tiles.occluded(player.zone, this.#pose, position) ||
      (name === 'church' && typeof world?.sampleGround === 'function'
        && terrainShadows((e, n) => world.sampleGround(e, n), this.#pose, position));
  }

  #play(name, position, options = {}) {
    if (this.state !== 'running') return false;
    const pending = this.#mixer.prepare(name, options.variant, options.surface);
    if (pending) {
      const generation = this.#generation;
      void pending.then(() => {
        if (generation === this.#generation && this.state === 'running') this.#playReady(name, position, options);
      });
      return true;
    }
    return this.#playReady(name, position, options);
  }

  #playReady(name, position, options) {
    const inRange = !position || !SOUNDS[name].range ||
      Math.hypot(dist(this.ctx.player, position), (this.#pose?.h ?? this.ctx.player.h) - position.h) < SOUNDS[name].range;
    if (!inRange) return false;
    const cut = name !== 'footstep' && name !== 'thunder' && this.#occluded(position, name);
    const key = this.#mixer.play(name, { ...options, ...this.#options(position, cut) });
    if (key && position) this.#oneShots.set(key, { position, name });
    return key;
  }

  #loop(wanted, name, gain, position, { variant = 0, rate = 1, key = name } = {}) {
    if (gain < 0.013) return;
    wanted.add(key);
    if (this.#mixer.prepare(name, variant)) return;
    const options = { ...this.#options(position, this.#occluded(position)), gain, rate };
    if (this.#mixer.adjust(key, options) || this.#mixer.play(name, {
      ...options, key, variant, phase: unit(hash32(Math.floor(this.ctx.player.e / 32), Math.floor(this.ctx.player.n / 32), variant)),
    })) {
      this.#loops.set(key, position);
    }
  }

  #periodic(name, active, interval, seed, play) {
    if (!active) {
      this.#timers.delete(name);
      return;
    }
    let clock = this.#timers.get(name);
    if (!clock) {
      clock = { next: this.#elapsed + interval * (0.50 + 0.50 * unit(hash32(seed))), count: 0 };
      this.#timers.set(name, clock);
      return;
    }
    if (this.#elapsed < clock.next) return;
    const variant = hash32(seed, clock.count++);
    clock.next = this.#elapsed + interval * (0.72 + 0.62 * unit(variant));
    play(variant);
  }

  #groundSource(source, height) {
    const { e, n } = source;
    const ground = this.ctx.world?.sampleGround?.(e, n);
    return point(e, n, number(ground, source.h || this.ctx.player.h) + height);
  }

  #localBeds(wanted, time, nearGround, night, weather) {
    const { player } = this.ctx;
    const fields = this.#fields;
    const festival = festivalAt(player, time);
    const crowd = festival ?? baixaCrowd(player);
    if (crowd) {
      const position = this.#groundSource(crowd, 1.7);
      this.#loop(wanted, 'crowd', nearGround * fade(crowd.distance, crowd.range) * (festival ? 1 : 0.95 - night * 0.48),
        position, { key: `crowd/${crowd.seed}`, variant: Number(Boolean(festival)) });
      if (festival) {
        this.#loop(wanted, 'accordion', nearGround * fade(festival.distance, festival.range), position,
          { key: `accordion/${festival.seed}`, variant: festival.seed % 8 });
        const grill = { ...position, e: position.e - 7, n: position.n - 4, h: position.h - 0.6 };
        this.#loop(wanted, 'grill', nearGround * fade(dist(player, grill), SOUNDS.grill.range), grill);
      }
    }

    if (fields.harbour) this.#loop(wanted, 'rigging', nearGround * fade(Math.sqrt(fields.harbour.distance2), SOUNDS.rigging.range)
      * clamp(0.20 + weather.wind / 13), fields.harbour, { rate: clamp(0.8 + weather.wind / 35, 0.8, 1.45) });

    const pine = fields.pine, eucalyptus = fields.eucalyptus;
    const forest = !pine || eucalyptus?.distance2 < pine.distance2 ? eucalyptus : pine;
    if (forest) {
      const variant = Number(forest === eucalyptus);
      this.#loop(wanted, 'forestWind', nearGround * fade(Math.sqrt(forest.distance2), SOUNDS.forestWind.range)
        * clamp(0.13 + weather.wind / 11), this.#groundSource(forest, 6), { key: `forestWind/${variant}`, variant });
    }
    if (fields.levada) this.#loop(wanted, 'levada', nearGround * fade(Math.sqrt(fields.levada.distance2), SOUNDS.levada.range),
      fields.levada, { rate: 0.99 + weather.rain * 0.14 });
  }

  #ferryHorn(service, player, nearGround) {
    const ferry = ferryForAudio(service, player);
    if (!ferry || ferry.speed < 0.5 || nearGround < 0.12 || this.#lastFerries.has(ferry.key)) return ferry;
    const variant = hash32(Math.round(ferry.e), Math.round(ferry.n)) % 3;
    if (this.#play('ferryHorn', ferry, { variant, gain: nearGround * fade(ferry.distance, 1020) })) {
      this.#lastFerries.add(ferry.key);
      if (this.#lastFerries.size > 24) this.#lastFerries.delete(this.#lastFerries.keys().next().value);
    }
    return ferry;
  }

  #scan(preset) {
    const { ctx } = this;
    const { player, settings, services, uniforms } = ctx;
    const sceneStep = this.#elapsed - this.#lastScan;
    this.#lastScan = this.#elapsed;
    const fields = this.#tiles.probe(player);
    this.#fields = fields;
    const time = localSoundTime(settings?.date, player.zone);
    const timeScale = settings?.timeScale ?? 1;
    if (time && this.#lastClockInstant !== undefined) {
      const advance = time.ms - this.#lastClockInstant;
      if (advance < 0 || advance > Math.max(2200, (sceneStep + 0.1) * timeScale * 1000)) {
        this.#bells.reset();
        this.#queue.length = 0;
      }
    }
    this.#lastClockInstant = time?.ms;
    const solarNight = uniforms?.uNight?.value;
    const night = clamp(number(solarNight, time && (time.hour >= 21 || time.hour < 6) ? 1 : 0));
    const weather = weatherForAudio(services, uniforms);
    const ocean = oceanForAudio(services.ocean, player, fields.sea, weather);
    this.#swell = this.#swell === undefined ? ocean.amplitude
      : this.#swell + (ocean.amplitude - this.#swell) * -Math.expm1(-sceneStep / 1.1);
    const style = styleAt(player.zone, player.e, player.n);
    const nature = wildlife(time, night, fields.cover, style, weather.rain, weather.wind, weather);
    const wanted = new Set();
    const seed = hash32(player.zone, Math.floor(player.e / 512), Math.floor(player.n / 512));
    const metres = source => Math.sqrt(source?.distance2 ?? Infinity);
    const seaDistance = metres(fields.sea), freshDistance = metres(fields.fresh);
    const altitude = Math.max(0, player.h);
    const agl = Math.max(0, player.h - number(ctx.world?.sampleGround?.(player.e, player.n), 0));
    const nearGround = fade(agl, 210);

    const azores = player.zone >= ZONE.AZORES_W;
    this.#loop(wanted, 'wind', clamp(0.12 + weather.wind / 23 + altitude / 1900 + agl / 800 + (azores ? 0.24 : 0)), null,
      { rate: clamp(0.81 + weather.wind / 40, 0.8, 1.6) });
    this.#loop(wanted, 'rain', weather.rain ** 0.72, null, { rate: 0.9 + weather.rain * 0.34 });
    this.#loop(wanted, 'traffic', clamp(fields.traffic / 4600) * nearGround * (1 - 0.71 * night), fields.trafficSource);
    const afloat = seaDistance < 0.1;
    const shore = afloat && fields.dry ? fields.dry : fields.sea;
    if (shore) {
      const direction = dist(player, shore) < 3 ? this.#nearby(seed, 5, -player.h) : shore;
      const proximity = afloat ? (fields.dry ? fade(metres(shore), 335) * 0.7 : 0.08) : fade(seaDistance, 335);
      this.#loop(wanted, 'waves', nearGround * proximity * -Math.expm1(-this.#swell / 2.4),
        direction, { rate: clamp(12 / ocean.period, 0.5, 2.1) });
    }
    this.#loop(wanted, 'cicadas', nature.cicadas * nearGround);
    this.#loop(wanted, 'crickets', nature.crickets * nearGround);
    if (fields.food && fadoHours(time)) this.#loop(wanted, 'guitar', fade(metres(fields.food), 72) * nearGround,
      fields.food, { key: `guitar/${fields.food.seed}`, variant: fields.food.seed % 8 });

    this.#localBeds(wanted, time, nearGround, night, weather);
    const trams = nearbyTrams(services.life, player);
    const tram = tramForAudio({ trams }, player, fields.tram, this.#elapsed, p => this.#tiles.trackAt(player.zone, p));
    const cable = nearestTransit(trams, player, SOUNDS.funicularCable.range,
      pose => FUNICULARS.has(pose.route) || pose.model === 'funicular');
    if (cable) this.#loop(wanted, 'funicularCable', fade(cable.distance, 100) * nearGround * clamp(cable.speed / 1.8),
      cable, { rate: clamp(0.72 + cable.speed / 5, 0.72, 1.4) });
    if (tram && nearGround > 0) {
      this.#loop(wanted, 'tramMotor', fade(tram.distance, 125) * nearGround * (0.48 + clamp(tram.speed / 7) * 0.52), tram,
        { rate: clamp(0.63 + tram.speed / 13, 0.63, 1.65) });
      const nearStop = fields.stop && dist(tram, fields.stop) < 22 && tram.distance < 125;
      const prior = this.#tram?.key === tram.key ? this.#tram : {};
      if ((tram.bell && !prior.bell) || (tram.key === 'track-tram' && nearStop && !prior.nearStop)) {
        this.#ringTram(tram.key, tram, tram.route);
      }
      const squeal = tram.speed > 2 && tram.curvature > 0.022 && tram.distance < 100;
      if (squeal && this.#elapsed > (prior.lastCurve ?? -7) + 6) {
        if (this.#play('tramCurve', tram, { gain: clamp(tram.curvature * 12, 0.3, 1) })) prior.lastCurve = this.#elapsed;
      }
      this.#tram = { ...prior, key: tram.key, nearStop, bell: tram.bell };
    } else {
      this.#tram = undefined;
    }

    for (const [key] of this.#loops) {
      if (wanted.has(key)) continue;
      this.#mixer.stop(key);
      this.#loops.delete(key);
    }
    const room = this.#tiles.room(player.zone, this.#pose, fields.plaza || fields.cover === LC.PLAZA);
    if (room !== this.#roomCandidate) {
      this.#roomCandidate = room;
      this.#roomSince = this.#elapsed;
    }
    if (!this.#room || (room !== this.#room && this.#elapsed - this.#roomSince >= 0.45)) {
      this.#room = room;
      this.#mixer.setRoom(room);
    }

    const harbour = fields.harbour;
    const ferry = this.#ferryHorn(services.life, player, nearGround);
    this.#periodic('gull', (seaDistance < 195 || harbour) && nearGround > 0.28 && night < 0.8,
      harbour ? 11 : 18, seed, choice => {
        const water = harbour && dist(player, harbour) < 95 ? harbour : fields.sea ?? harbour;
        const offset = this.#nearby(choice, 14 + choice % 17, 0);
        const p = point(water.e + offset.e - player.e, water.n + offset.n - player.n, water.h + 12 + choice % 12);
        this.#play('gull', p, { variant: choice % 3, gain: nearGround * (0.9 - night * 0.55) });
      });
    this.#periodic('horn', !ferry && harbour && Math.min(seaDistance, freshDistance) < 340 && nearGround > 0.13, night > 0.65 ? 78 : 57,
      harbour?.seed ?? seed, choice => this.#play('horn', harbour, { variant: choice % 3, gain: nearGround }));
    this.#periodic('bird', nature.birds * nearGround > 0.12, 9.5 / (0.35 + nature.birds), seed,
      choice => this.#play('bird', this.#nearby(choice, 14 + choice % 49, 3 + choice % 8),
        { variant: birdVariant(fields.cover, time?.month, seaDistance < 180, choice), gain: nature.birds * nearGround }));
    const ricePaddy = metres(fields.rice) < 65 && (freshDistance < 125 || altitude < 16) ? fields.rice : undefined;
    const frogPool = metres(fields.wetland) < 105 ? fields.wetland
      : ricePaddy ?? (freshDistance < 105 && seaDistance > 90 ? fields.fresh : undefined);
    this.#periodic('frog', frogPool && nearGround > 0.4,
      13 / (0.43 + nature.frogs), seed, choice => {
        this.#play('frog', this.#groundSource(frogPool, 0.2),
          { variant: choice % 4, gain: nature.frogs * nearGround * fade(metres(frogPool), 150) });
      });
    const stock = azores ? 'cattle' : 'sheepBells';
    const pasture = fields.grazing;
    const urban = [LC.BUILTUP, LC.PLAZA, LC.RESIDENTIAL, LC.INDUSTRIAL].includes(fields.cover);
    this.#periodic(stock, pasture && !urban && nearGround > 0.35 && weather.rain < 0.55 && metres(pasture) < 190,
      (azores ? 21 : 18) * (1 + night * 1.15), seed, choice =>
        this.#play(stock, this.#groundSource(pasture, 1.3),
          { variant: choice % 4, gain: nearGround * fade(metres(pasture), 230) * (1 - 0.5 * night) }));
    this.#periodic('thunder', weather.storm > 0.25, 29 - 12 * weather.storm, seed ^ 231, choice =>
      this.#play('thunder', this.#nearby(choice, 140 + choice % 290, 100 + choice % 110), { gain: weather.storm }));
    const bells = this.#bells.poll(time, finite(sceneStep) ? sceneStep : 0, timeScale, fields.churches.length > 0);
    if (bells) {
      const used = new Set();
      for (const church of fields.churches) {
        if (used.has(church.seed)) continue;
        used.add(church.seed);
        const distance = Math.hypot(metres(church), this.#pose.h - church.h);
        const travel = bellTravel(distance, church.seed);
        if (travel.gain > 0) {
          for (const { delay, variant, gain } of bellStrikes(bells, church.seed, church.kind === SOURCE.CHAPEL)) {
            this.#queue.push({ due: this.#elapsed + delay + travel.delay, church, variant, gain: gain * travel.gain });
          }
        }
        if (used.size >= preset.churches) break;
      }
      this.#queue.sort((a, b) => a.due - b.due);
    }

    let rays = 0;
    for (const [key, { position, name }] of this.#oneShots) {
      const filter = name !== 'footstep' && name !== 'thunder' && rays++ < preset.occlusion
        ? { occluded: this.#occluded(position, name) } : {};
      if (!this.#mixer.adjust(key, filter)) this.#oneShots.delete(key);
    }
  }

  #step(player, distance) {
    if (player.mode !== 'walk' || player.spawning) { this.#walkDistance = 0; return; }
    if (distance <= 0.001) return;
    const speed = clamp(number(player.speed, 1.4), 0.5, 7);
    this.#walkDistance += distance;
    const stride = 0.58 + 0.165 * speed;
    if (this.#walkDistance < stride || this.#elapsed - this.#lastStep < 0.19) return;
    this.#walkDistance %= stride;
    this.#lastStep = this.#elapsed;
    const step = this.#serial++;
    const side = step % 2 ? -0.17 : 0.17;
    const heading = number(player.yaw, 0);
    const feet = point(player.e + Math.cos(heading) * side, player.n - Math.sin(heading) * side, player.h + 0.08);
    this.#play('footstep', feet, {
      surface: this.#fields.surface ?? SURF.GRASS, variant: step % 4,
      gain: clamp(0.42 + speed * 0.075), rate: 0.95 + speed * 0.025,
    });
  }

  update(dt, environment = true) {
    if (this.state !== 'running' || this.#disposed) return;
    const { ctx } = this;
    const { player, settings, origin } = ctx;
    if (!player || !origin || !finite(player.e + player.n + player.h)) return;
    const delta = clamp(number(dt, 0), 0, 0.5);
    this.#elapsed += delta;
    const moved = this.#previous ? dist(this.#previous, player) : 0;
    if (this.#previous && (this.#previous.zone !== player.zone || moved > Math.max(30, 2400 * delta))) this.#reset();
    const rebase = this.#previous && (origin.e !== this.#previous.originE || origin.n !== this.#previous.originN);
    const { local, pose, forward, up } = listenerPose(ctx, this.#cameraPosition, this.#cameraQuaternion);
    this.#pose = pose;
    this.#mixer.setListener(local, forward, up);
    if (rebase) {
      for (const [key, position] of this.#loops) if (position) this.#mixer.adjust(key, this.#options(position));
      for (const [key, { position }] of this.#oneShots) this.#mixer.adjust(key, this.#options(position));
    }
    const preset = PRESETS[settings?.quality] ?? PRESETS.high;
    if (preset.voices !== this.#mixer.limit) this.#mixer.setLimit(preset.voices);
    if (environment && this.#elapsed - this.#lastScan >= preset.scan) this.#scan(preset);
    if (environment && this.#previous && moved < 15) this.#step(player, moved);
    this.#previous = { e: player.e, n: player.n, zone: player.zone, originE: origin.e, originN: origin.n };
    for (let i = 0; i < 6 && this.#queue[0]?.due <= this.#elapsed; i++) {
      const { church, variant, gain } = this.#queue.shift();
      this.#play('church', church, { variant, gain });
    }
    this.#mixer.tick();
  }

  async audition(name, { surface, position, variant = 0, duration = 4, gain = 0.9 } = {}) {
    if (!Object.hasOwn(SOUNDS, name) || !await this.unlock()) return false;
    const generation = this.#generation;
    await this.#mixer.prepare(name, variant, surface);
    if (generation !== this.#generation || this.state !== 'running') return false;
    const spatial = this.#options(position, false);
    return Boolean(this.#mixer.play(name, { ...spatial, surface, variant, duration: SOUNDS[name].loop ? duration : undefined,
      gain, priority: 12, ambient: false }));
  }

  dispose() {
    if (this.#disposed) return;
    this.#disposed = true;
    this.gestures?.removeEventListener('pointerdown', this.#gesture, true);
    this.gestures?.removeEventListener('keydown', this.#gesture, true);
    this.ctx.events?.removeEventListener('teleport', this.#teleport);
    this.ctx.events?.removeEventListener('thunder', this.#thunder);
    this.ctx.events?.removeEventListener('trambell', this.#trambell);
    this.#reset();
    this.#tiles.clear();
    if (this.#mixer) {
      this.#mixer.dispose();
      void this.#mixer.context.close().catch(() => {});
      this.#mixer = undefined;
    }
  }
}

export async function selftest() {
  const Offline = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
  if (!Offline) throw new Error('OfflineAudioContext is unavailable');
  const context = new Offline(2, 22_050, 22_050);
  const mixer = new AudioMixer(context);
  mixer.setListener([0, 1.7, 0]);
  mixer.setRoom('alley');
  mixer.play('tramBell', { position: [-4, 1.3, -6] });
  mixer.play('footstep', { position: [0.2, 0, 0], surface: SURF.CALCADA, delay: 0.3 });
  try {
    const buffer = await context.startRendering();
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
    let peak = 0, stereoDifference = 0;
    for (let i = 0; i < buffer.length; i++) {
      if (!finite(left[i] + right[i])) throw new Error('Offline render contains non-finite samples');
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      stereoDifference += Math.abs(left[i] - right[i]);
    }
    if (peak < 0.002 || stereoDifference < 0.1) throw new Error('Spatial audio render is silent or mono');
    return { ok: true, frames: buffer.length, peak, stereoDifference };
  } finally { mixer.dispose(); }
}

let active;

export default {
  id: 'audio',
  order: 60,
  init(ctx) {
    active = new Soundscape(ctx);
    ctx.services.audio = active;
  },
  onTileAdded(key, group, payload) { active?.addTile(key, payload); },
  onTileRemoved(key) { active?.removeTile(key); },
  update(dt) { active?.update(dt); },
  selftest,
  dispose() {
    if (active && active.ctx.services.audio === active) delete active.ctx.services.audio;
    active?.dispose();
    active = undefined;
  },
};
