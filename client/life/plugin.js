import {WalkerClearance,walkerFurniture} from './walker-clearance.js';
import {fitRanks} from './night.js';
import { submitHarbourTraffic } from './harbour-traffic.js';
import { departureSkin, pendularRoll, roadSkin } from './transport-variants.js';
﻿import { ZONE } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { outdoorDiningWeather } from '../characters/venue-hours.js';
import { WalkerLooks } from './appearance.js';
import { bridgeRoadFloor, usesBridgeRoadFit } from './bridge-road-contact.js';
import { CivicLife } from './civic-runtime.js';
import { GAIT_PER_METRE } from './crowd-gait.js';
import { CrowdWeather, rainCrowdRank, rainCrowdSlot, selectNearbyRainWalkers } from './crowd-weather.js';
import { FerryGuides, isFerry, GUIDE_MATCH_DISTANCE } from './ferries.js';
import { FishingFleet } from './fishing-fleet.js';
import { sampleLane, sampleWalkLane } from './graph.js';
import { laneSurface } from './lane-surface.js';
import { MarinaFleet } from './marina-fleet.js';
import { LifeModels, WALKER_MID_FULL, WALKER_NEAR_END } from './models.js';
import { beachTurnout, OutdoorLife } from './outdoor-runtime.js';
import { ParkedVehicles } from './parked-vehicles.js';
import { alignPortoTram, portoTramSurface } from './porto-tram-support.js';
import { RuralLife } from './rural-runtime.js';
import { CoastalLife } from './coast-runtime.js';
import { FestivalLife } from './festival-runtime.js';
import { fitShorePlay } from './shore-play.js';
import { LifeSimulation, QUALITY } from './simulation.js';
import { terraceSeats } from './terrace-seats.js';
import { collectTransit, createService, decodePath, localServiceSeconds } from './transit.js';
import { MountedRailCorridors } from './rail-corridors.js';
import { WalkerSpace } from './walker-space.js';

// Body and paint of the car the player drives.
const PLAYER_CAR = 18;
const TRAMS = new Set(['tram', 'portoTram', 'articulatedCab', 'articulatedCoach', 'funicular']);
const zoneClock = (instant, zone) => localServiceSeconds(instant,
  zone >= ZONE.AZORES_W ? 'Atlantic/Azores' : 'Europe/Lisbon');
const distanceSquared = (at, e, n) => (at.e - e) ** 2 + (at.n - n) ** 2;

class PreviewBell {
  constructor(target) {
    this.target = target;
    this.resume = () => {
      const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Context) return;
      try {
        this.audio ??= new Context();
        this.audio.resume().catch(() => {});
      } catch {
        // Audio can be disabled or unavailable. The timetable remains active.
      }
    };
    target?.addEventListener('pointerdown', this.resume);
    target?.addEventListener('keydown', this.resume);
  }

  play(distance, route) {
    const audio = this.audio;
    if (audio?.state !== 'running') return;
    for (const [frequency, amplitude, decay] of [[890, 0.045, 0.48], [1715, 0.030, 0.30], [2498, 0.014, 0.20]]) {
      const source = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
      source.frequency.value = frequency * (route === 'Gloria' ? 0.79 : 1);
      const volume = amplitude * Math.max(0.001, 1 - distance / 140);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.00001, now + decay);
      source.connect(gain); gain.connect(audio.destination);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start(now); source.stop(now + decay + 0.01);
    }
  }

  dispose() {
    this.target?.removeEventListener('pointerdown', this.resume);
    this.target?.removeEventListener('keydown', this.resume);
    this.audio?.close()?.catch(() => {});
  }
}

export class LifeRuntime {
  simulation = new LifeSimulation();
  parked = new ParkedVehicles();
  walkerSpace = new WalkerSpace();
  walkerClearance = new WalkerClearance();
  looks = new WalkerLooks();
  weather = new CrowdWeather();
  ferryGuides = new FerryGuides();
  portoPavement = new Map();
  bridgePavement = new Map();
  harbour = new Map();
  fishing = new FishingFleet();
  marina = new MarinaFleet();
  outdoor = new OutdoorLife();
  rural = new RuralLife();
  coastal = new CoastalLife();
  festivals = new FestivalLife();
  mountedRail = new MountedRailCorridors();
  civic = new CivicLife();
  transit = [];
  bells = new Map();
  density = { traffic: 1, crowd: 1 };
  elapsed = 0;
  fallbackClock = 1_782_050_400; // A stable daytime UTC seed for hosts with no civil clock.
  scratch = {};
  civicWarnings = new Set();

  constructor(ctx, services) {
    this.ctx = ctx;
    const host = globalThis.location?.hostname;
    this.civicDiagnostics = ctx.settings?.lifeDiagnostics ?? (['localhost', '127.0.0.1', '[::1]'].includes(host) ||
      Boolean(import.meta.env?.DEV));
    this.routes = services;
    this.ferries = services.filter(service => isFerry(service.model));
    this.landTransit = services.filter(service => !isFerry(service.model));
    this.models = new LifeModels(ctx, { budgetWalkers: true });
    const T = ctx.THREE;
    this.frustum = new T.Frustum();
    this.projection = new T.Matrix4();
    this.sphere = new T.Sphere();
    if (ctx.settings?.lifePreview) this.audio = new PreviewBell(globalThis.document);
    this.isVisible = (at, radius) => this.visible(at, radius);
    this.sampleGround = ctx.world?.sampleGround?.bind(ctx.world);
    if (ctx.world?.collideCircle) {
      this.walkerSpace.canOccupy = (e, n, h) => !ctx.world.collideCircle(e, n, .24, h, h + 1.8).hit;
    }
    this.teleport = () => {
      this.simulation.reset();
      this.walkerSpace.clear();
      this.models.walkerLod.clear();
      this.transit = [];
      this.instant = undefined;
      this.bells.clear();
      this.previousClock = undefined;
    };
    ctx.events?.addEventListener('teleport', this.teleport);
  }

  reportCivic(issue, detail) {
    if (!this.civicDiagnostics || this.civicWarnings.has(issue)) return;
    this.civicWarnings.add(issue);
    console.error(`Life civic: ${issue}`, detail);
  }

  onTileAdded(key, payload, group) {
    this.mountedRail.add(key, payload);
    this.parked.add(key, group, payload);
    const data = payload?.plugins?.life;
    this.harbour.delete(key);
    if(data?.harbourTraffic) this.harbour.set(key,{zone:data.zone,items:data.harbourTraffic});
    this.fishing.add(key, data);
    this.marina.add(key, data);
    const surface = data && laneSurface(payload, this.ctx.world);
    this.outdoor.add(key, fitShorePlay(fitRanks(data,payload),payload), surface);
    this.coastal.add(key, data, payload, surface);
    this.festivals.remove(key);
    this.rural.remove(key);
    this.portoPavement.delete(key);
    this.bridgePavement.delete(key);
    if (data) {
      if (data.rural) this.rural.add(key, data, payload, surface);
      const bridge = bridgeRoadFloor(payload, data);
      if (bridge) this.bridgePavement.set(key, bridge);
      const furniture = this.ctx.services.streetFurniture;
      const fittedDecor = furniture?.decor(key);
      const decor = walkerFurniture(payload, fittedDecor);
      this.festivals.add(key, data, surface, fittedDecor??decor);
      this.walkerClearance.add(key, payload, decor);
      const terraces = data.squares?.length && terraceSeats(decor,
        this.ctx.settings?.quality);
      if (data.portoTramTrack) {
        const track = portoTramSurface(payload);
        if (track) this.portoPavement.set(key, track);
      }
      this.simulation.graph.add(key, data, surface, payload.terrain, terraces || undefined, this.sampleGround);
      this.ferryGuides.add(key, data);
      // A mounted tile uses Decor's accepted furniture. Headless adapters
      // without a scene tile can continue to fit the raw worker fixtures.
      this.civic.add(key, data, payload, group ? fittedDecor : decor, this.walkerClearance, surface);
    } else if (payload?.level === 0 && !payload.sea &&
      (payload.plugins?.decor || payload.plugins?.characters)) {
      // Initial render-only tiles may contain Ocean or Landscape only.
      // A loaded pedestrian extension without Life indicates a builder failure.
      this.reportCivic('L0 detail arrived without the Life worker payload', key);
    }
  }

  onTileRemoved(key) {
    this.mountedRail.remove(key);
    this.coastal.remove(key);
    this.festivals.remove(key);
    this.walkerClearance.remove(key);
    this.parked.remove(key);
    this.harbour.delete(key);
    this.fishing.tiles.delete(key);
    this.marina.tiles.delete(key);
    this.outdoor.remove(key);
    this.rural.remove(key);
    this.civic.tiles.delete(key);
    this.portoPavement.delete(key);
    this.bridgePavement.delete(key);
    this.simulation.graph.remove(key);
    this.ferryGuides.remove(key);
  }

  setDensity(traffic, crowd) {
    this.density.traffic = Number.isFinite(traffic) ? Math.min(3, Math.max(0, traffic)) : this.density.traffic;
    this.density.crowd = Number.isFinite(crowd) ? Math.min(3, Math.max(0, crowd)) : this.density.crowd;
  }

  getNearbyTrams(zone, e, n, radius = 155) {
    if (zone !== this.transitZone || !(radius > 0) || !Number.isFinite(e + n)) return [];
    const radius2 = radius ** 2, result = [], seen = new Set();
    for (const tram of this.transit) {
      if (!TRAMS.has(tram.model) || seen.has(tram.id) || distanceSquared(tram.at, e, n) > radius2) continue;
      const { id, route, model, at, speed } = tram;
      const bell = (this.bells.get(id) ?? -Infinity) > this.elapsed;
      seen.add(id);
      result.push({ id, route, zone, e: at.e, n: at.n, h: at.h, speed, bell, model });
    }
    return result;
  }

  ferryPoses(zone, e, n, radius) {
    // Let an admitted guide move a vessel across the query boundary without dropping it.
    const poses = collectTransit([...this.ferries, ...this.ferryGuides.services], zoneClock(this.instant, zone),
      { zone, e, n }, radius + GUIDE_MATCH_DISTANCE);
    return poses.map(pose => this.ferryGuides.follow(pose, zone)).filter(pose => distanceSquared(pose.at, e, n) <= radius ** 2);
  }

  getNearbyFerries(zone, e, n, radius = 850) {
    if (!Number.isFinite(this.instant) || ![zone, e, n, radius].every(Number.isFinite) || !(radius > 0)) return [];
    return this.ferryPoses(zone, e, n, radius).map(({ id, route, at, speed }) =>
      ({ id, route, zone, e: at.e, n: at.n, h: at.h, speed }));
  }

  update(dt) {
    const { ctx } = this, { player } = ctx;
    const camera = ctx.services.render?.photo?.camera ?? ctx.camera;
    if (![player?.e, player?.n, player?.zone].every(Number.isFinite)) return;
    const step = Number.isFinite(dt) ? Math.min(0.5, Math.max(0, dt)) : 0;
    const quality = ctx.settings?.quality, preset = QUALITY[quality] ?? QUALITY.high;
    const scale = Number.isFinite(ctx.settings?.timeScale) ? ctx.settings.timeScale : 1;
    this.elapsed += step;
    this.fallbackClock += step * scale;
    const utc = ctx.services.clock?.unixSeconds?.() ?? ctx.settings?.date?.getTime() / 1000;
    this.instant = Number.isFinite(utc) ? utc : this.fallbackClock;
    const clock = zoneClock(this.instant, player.zone);
    // Civil time seeds the departure. Run in real seconds even when the
    // sun is frozen or accelerated, re-anchoring after a teleport or seek.
    if(this.previousClock===undefined || this.transitZone!==player.zone ||
        Math.abs(clock-this.previousClock)>Math.max(1,dt*scale+1)) this.harbourTime=clock;
    this.harbourTime+=step;
    const hour = ((clock % 86400 + 86400) % 86400) / 3600;
    this.activityHour = hour;
    const day = Math.floor(clock / 86400);
    if (day !== this.civilDay) {
      const civilDate = new Date(day * 86_400_000);
      this.civilDay = day;
      this.weekday = civilDate.getUTCDay();
      this.month = civilDate.getUTCMonth() + 1;
      this.monthDay = 100 * this.month + civilDate.getUTCDate();
    }
    const weather = this.weather.update(step, ctx);
    const outdoor = outdoorDiningWeather(ctx);
    if (this.outdoor.tiles.size) this.beachActive = beachTurnout(this.month, hour, ctx.uniforms,
      ctx.services.weather?.getState?.(), weather);
    this.simulation.update(step, player, { ...this.density, share: ctx.load?.crowd, quality, clock: this.elapsed, hour,
      dry: (hour <= 20 && hour >= 1.12) || outdoor, outdoor: outdoor && (ctx.uniforms?.uWetness?.value ?? 0) < .35,
      benchClear: ctx.services.streetFurniture?.benchClear, weather, weekday: this.weekday, month: this.month });
    this.looks.begin(ctx.services.characters, player.zone, clock, ctx.uniforms);
    this.ferryGuides.refresh();
    const previousZone = this.transitZone;
    this.transitZone = player.zone;
    this.transit = collectTransit(this.landTransit, clock, player, preset.transit, this.mountedRail);
    if (this.portoPavement.size) for (const pose of this.transit) {
      if (pose.model !== 'portoTram') continue;
      const [x, y] = tileOf(0, pose.at.e, pose.at.n);
      alignPortoTram(pose, this.portoPavement.get(`${player.zone}/0/${x}/${y}`));
    }
    this.transit.push(...this.ferryPoses(player.zone, player.e, player.n, preset.transit));
    if (previousZone !== this.transitZone) this.bells.clear();
    if (previousZone === this.transitZone && clock > this.previousClock && clock - this.previousClock < 3) {
      for (const pose of this.transit) {
        const { bellAt, id, at, route } = pose;
        if (!(bellAt > this.previousClock && bellAt <= clock)) continue;
        this.bells.set(id, this.elapsed + 0.65);
        const distance = Math.hypot(at.e - player.e, at.n - player.n);
        if (distance < 140) {
          if (pose.model !== 'funicular') {
            ctx.events?.dispatchEvent(new CustomEvent('trambell', { detail: { id, route, zone: player.zone, ...at } }));
          }
          if (!ctx.services.audio) this.audio?.play(distance, route);
        }
      }
    }
    for (const [id, expiry] of this.bells) if (expiry <= this.elapsed) this.bells.delete(id);
    this.previousClock = clock;
    this.useFrustum = Boolean(camera?.matrixWorldInverse && camera?.projectionMatrix);
    if (this.useFrustum) {
      this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.projection);
    }
    this.updateModels(step);
  }

  visible(at, radius) {
    if (!this.useFrustum) return true;
    const { origin } = this.ctx;
    this.sphere.center.set(at.e - origin.e, at.h + radius * 0.4, origin.n - at.n);
    this.sphere.radius = radius;
    return this.frustum.intersectsSphere(this.sphere);
  }

  submitWalker(person, at, advance, look) {
    const { lane, s, lateral, holdAt } = person;
    const { surface, canWalk, length } = lane.path;
    // Narrow sidewalks and stalled walkers at converging plaza routes can
    // form queues. Free-flowing plaza pairs keep their planned formation.
    const queue = lane.offset || person.queued ? this.queuePose ??= {} : undefined;
    if (queue) Object.assign(queue, { lane, lateral, dn: at.dn, de: at.de, distance: s + advance,
      bound: lane.offset ? .47 : .65, stop: holdAt ?? length });
    this.models.putWalker(at, person.yaw ?? Math.atan2(-at.de, at.dn),
      person.seed, person.gait + advance * GAIT_PER_METRE, person.speed, look,
      at.authoredGrade ? undefined : surface, canWalk, undefined, queue,
      lane.plaza && !surface && !at.authoredGrade, lane.plaza && !lane.square);
  }

  submitGuest(person) {
    const { at, seed, lane } = person;
    if (!lane.live || !this.visible(at, 1.5) ||
        at.reach && this.models.walkerDistance2(at) > at.reach ** 2) return;
    const { surface, canWalk } = lane.path;
    const h = at.seat ? at.h : surface?.(at.e, at.n, at.h) ?? at.h;
    if (!canWalk(at.e, at.n, h) || this.walkerSpace.canOccupy && !this.walkerSpace.canOccupy(at.e, at.n, h)) return;
    const pose = this.guestPose ??= {};
    Object.assign(pose, at, { h });
    this.models.putWalker(pose, at.yaw, seed, 0, 0, this.looks.at(person, at), surface, canWalk, at.seat);
  }

  updateModels(dt = 0) {
    const { remainder, vehicles, walkers, squareGuests } = this.simulation;
    const models = this.models;
    models.begin(this.weather);
    this.walkerSpace.begin(this.ctx.settings?.quality);
    this.parked.submit(models, this.ctx.player, this.ctx.settings?.quality, this.isVisible);
    if(this.harbour.size) submitHarbourTraffic(this.harbour,models,this.ctx.player,this.isVisible,
      this.harbourTime,this.ctx.services.ocean);
    if (this.fishing.tiles.size) this.fishing.submit(models, this.ctx.player, this.ctx.settings?.quality,
      this.ctx.services.ocean, this.isVisible, this.elapsed, dt);
    if (this.marina.tiles.size) this.marina.submit(models, this.ctx.player, this.ctx.settings?.quality,
      this.ctx.services.ocean, this.isVisible, this.elapsed, dt);
    const civicCost = this.civic.submit(models, this.ctx.player, this.ctx.settings?.quality, this.isVisible, {
      day: this.civilDay, weekday: this.weekday, hour: this.activityHour, time: this.elapsed,
      dry: this.weather.rain < .07, density: this.density.crowd, ocean: this.ctx.services.ocean,
    }, squareGuests, this.ctx.services.streetFurniture?.benchClear);
    let remainingOutdoor = 25100 - civicCost;
    if (this.outdoor.tiles.size) {
      models.outdoorTime.value = this.elapsed;
      remainingOutdoor = this.outdoor.submit(models, this.ctx.player, this.ctx.settings?.quality, this.isVisible, this.beachActive,
        this.ctx.services.ocean,this.harbourTime,this.activityHour,this.monthDay,civicCost);
    }
    if (this.rural.tiles.size) this.rural.submit(models, this.ctx.player, this.ctx.settings?.quality, this.isVisible, {
      monthDay: this.monthDay, day: this.civilDay, hour: this.activityHour, time: this.elapsed,
      dry: this.weather.rain < .07, ocean: this.ctx.services.ocean,
    }, remainingOutdoor, this.civic.candidates, this.ctx.settings?.lifeDiagnostics);
    if (this.coastal.tiles.size) this.coastal.submit(models, this.ctx.player, this.ctx.settings?.quality, this.isVisible, {
      month: this.month, day: this.civilDay, hour: this.activityHour, time: this.elapsed,
      dry: this.weather.rain < .07, ocean: this.ctx.services.ocean,
    }, remainingOutdoor - (this.rural.tiles.size ? this.rural.triangles : 0), this.ctx.settings?.lifeDiagnostics);
    if (this.festivals.tiles.size) this.festivals.submit(models, this.ctx.player, this.ctx.settings?.quality, this.isVisible, {
      day:this.civilDay,hour:this.activityHour,time:this.elapsed,
    }, remainingOutdoor - (this.rural.tiles.size ? this.rural.triangles : 0) -
       (this.coastal.tiles.size ? this.coastal.triangles : 0), this.ctx.settings?.lifeDiagnostics);
    const driver = this.ctx.player;
    if (driver.mode === 'drive' && driver.chase && !driver.spawning && this.ctx.services.carPose) {
      const pose = this.ctx.services.carPose();
      models.put('car', pose, pose.yaw, pose.grade, PLAYER_CAR);
    }
    for (const car of vehicles) {
      const skin = roadSkin(car);
      if (!car.lane.live || car.ended || !this.visible(car.at, car.size * 0.65 + 1)) continue;
      const at = sampleLane(car.lane, car.s + Math.min(car.advance ?? 0, car.speed * remainder), this.scratch);
      const yaw = car.yaw ?? Math.atan2(-at.de, at.dn);
      const surface = car.lane.path.surface;
      at.roadSource = car.lane.path.source;
      at.roll = 0;
      if (surface && !at.authoredGrade) {
        const east = Math.cos(yaw), north = Math.sin(yaw), { e, n, h } = at;
        const forward = surface(e - north, n + east, h);
        const back = surface(e + north, n - east, h);
        const right = surface(e + east * .75, n + north * .75, h);
        const left = surface(e - east * .75, n - north * .75, h);
        at.grade = (forward - back) / 2;
        at.roll = Math.atan((right - left) / 1.5);
      }
      at.bridgeFloor = this.bridgePavement.size && usesBridgeRoadFit(at.roadSource, at, car.size)
        ? this.bridgePavement.get(car.lane.path.tileKey) : undefined;
      models.put(skin, at, yaw, Math.atan(at.grade), car.seed);
    }
    const { density } = this.weather;
    const rainBands = density < 1 ? { near: [], mid: [] } : undefined;
    for (const person of squareGuests) this.submitGuest(person);
    for (const person of walkers) {
      if (!person.lane.live || person.ended) continue;
      const visible = this.visible(person.at, 2);
      // Square reservations add walkers on nearby routes in every direction.
      // Resolve their wardrobe when the view can submit them.
      if (!visible && (person.lane.square || person.approach)) continue;
      const look = this.looks.at(person, person.at);
      if (!visible) continue;
      let advance = Math.min(person.lane.path.length - person.s, person.speed * remainder);
      if (person.holdAt !== undefined) advance = Math.min(advance, Math.max(0, person.holdAt - person.s));
      const at = sampleWalkLane(person.lane, person.s + advance, this.scratch, person.lateral);
      if (!at) continue;
      if (rainBands) {
        const distance2 = models.walkerDistance2(at);
        if (distance2 <= WALKER_MID_FULL ** 2) {
          const band = distance2 < WALKER_NEAR_END ** 2 ? rainBands.near : rainBands.mid;
          band.push({ person, at: { ...at }, advance, look, rank: rainCrowdRank(person.seed) });
          continue;
        }
        if (!rainCrowdSlot(person.seed, density)) continue;
      }
      this.submitWalker(person, at, advance, look);
    }
    if (rainBands) {
      for (const { person, at, advance, look } of selectNearbyRainWalkers(rainBands.near, rainBands.mid, density)) {
        this.submitWalker(person, at, advance, look);
      }
    }
    for (const [i, pose] of this.transit.entries()) {
      if (!this.visible(pose.at, 27)) continue;
      // The heritage batch reuses the seed slot for the actual line number.
      const line = pose.model === 'tram' || pose.model === 'portoTram'
        ? Number(/(\d+)E?$/.exec(pose.route)?.[1] ?? 0) : 0;
      const skin = departureSkin(pose);
      let at = skin === 'alfaCab' || skin === 'alfaCoach'
        ? { ...pose.at, tilt: pendularRoll(this.transit,i) } : pose.at;
      if (at.railCorridor) at={...at,e:at.railE,n:at.railN};
      models.put(skin, at, pose.yaw+(at.railTurn??0), pose.grade, line);
    }
    models.end();
    if (this.civicDiagnostics && this.civic.submission.attempts) {
      let published = 0;
      if (models.group.visible && models.group.parent) {
        for (const mesh of models.group.children) {
          if (mesh.visible && mesh.name.startsWith('Life civic-')) published += mesh.count;
        }
      }
      if (!published) this.reportCivic('eligible submissions produced no scene instances', {
        attempts: this.civic.submission.attempts, configuredInstances: this.civic.submission.instances, civicCost,
      });
    }
  }

  stats() {
    const { graph, vehicles, walkers, squareGuests } = this.simulation;
    return { tiles: graph.tiles.size, junctions: graph.nodes.size, roads: graph.edges.size,
      vehicles: vehicles.length, walkers: walkers.length,
      plazaGuests: squareGuests.length, transit: this.transit.length, ...this.models.stats() };
  }

  dispose() {
    this.ctx.events?.removeEventListener('teleport', this.teleport);
    this.models.dispose();
    this.parked.dispose();
    this.harbour.clear();
    this.fishing.tiles.clear();
    this.marina.tiles.clear();
    this.outdoor.clear();
    this.mountedRail.clear();
    this.rural.tiles.clear();
    this.rural.witnesses.length = 0;
    this.coastal.tiles.clear();
    this.coastal.existingTowers.clear();
    this.coastal.witnesses.length = 0;
    this.festivals.tiles.clear();
    this.festivals.witnesses.length = 0;
    this.civic.tiles.clear();
    this.civic.barriers.length = this.civic.candidates.length = 0;
    this.portoPavement.clear();
    this.walkerSpace.clear();
    this.walkerClearance.clear();
    this.audio?.dispose();
    this.simulation.graph.clear();
    this.ferryGuides.tiles.clear();
    this.ferryGuides.routes.clear();
    this.ferryGuides.services.length = 0;
    this.simulation.reset();
    this.transit.length = 0;
    this.bells.clear();
  }
}

export function createLifePlugin({ routes } = {}) {
  let runtime;
  return {
    id: 'life', order: 50,
    async init(ctx) {
      const services = routes ?? (await import('./routes.generated.js')).default.map(route =>
        createService(route, route.paths.map(decodePath)));
      runtime = new LifeRuntime(ctx, services);
      ctx.services.life = runtime;
    },
    onTileAdded(key, group, payload) { runtime?.onTileAdded(key, payload, group); },
    onTileRemoved(key) { runtime?.onTileRemoved(key); },
    update(dt) { runtime?.update(dt); },
    selftest() {
      if (!runtime) return { ok: false };
      const stats = runtime.stats();
      return { ok: runtime.routes.length > 0 && !runtime.civicWarnings.size && Object.values(stats).every(Number.isFinite),
        routes: runtime.routes.length, ...stats };
    },
    dispose() {
      if (!runtime) return;
      const { services } = runtime.ctx;
      if (services.life === runtime) delete services.life;
      runtime.dispose();
      runtime = undefined;
    },
  };
}

export default createLifePlugin();
