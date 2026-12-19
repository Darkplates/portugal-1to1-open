import {playGroup} from './shore-play.js';
import {SURF_REACH} from './surf-group.js';
import { submitActivities } from './context-runtime.js';
import { BEACH, OUTDOOR_STRIDE } from './outdoor-layout.js';
import { rainCrowdRank } from './crowd-weather.js';
import { bathingZones, inBathingZone } from './beach-access.js';

const REACH = {
  low: { animal: 215, animalNear: 27, beachNear: 16, mid: 72, caps: [10, 36, 650, 16] },
  medium: { animal: 340, animalNear: 47, beachNear: 24, mid: 105, caps: [18, 68, 1250, 32] },
  high: { animal: 460, animalNear: 64, beachNear: 36, mid: 160, caps: [32, 110, 2200, 64] },
  ultra: { animal: 600, animalNear: 92, beachNear: 48, mid: 200, caps: [40, 135, 3200, 96] },
};

const BAD_BEACH_PRESETS = new Set(['atlantic_front', 'fog_sintra', 'morning_mist_douro', 'levante', 'storm']);
export const COAST_REACH = 250;

export function beachOpen(month, hour, uniforms, weather) {
  return month >= 6 && month <= 9 && hour >= 10 && hour < 19 &&
    (uniforms?.uNight?.value ?? 0) < .35 && !BAD_BEACH_PRESETS.has(weather?.preset) &&
    (weather?.rain ?? 0) < .025 && (weather?.wind ?? uniforms?.uWindSpeed?.value ?? 0) <= 11 &&
    (weather?.cloudCover ?? 0) < .65;
}

export function beachTurnout(month, hour, uniforms, weather, crowdWeather) {
  if (!beachOpen(month, hour, uniforms, weather) || crowdWeather?.rain >= .025) return 0;
  const season = month === 6 || month === 9 ? .48 : 1;
  return season * Math.min(1, (hour - 8.5) / 2.5, (20 - hour) / 2.5);
}

// Include the landward neighbour when a large beach crosses a tile seam.
// Only recompute after streaming changes. Tall hotel blocks may be sparse
// in the building count but their surrounding food and shop POIs are not.
function beachDemand(tile, neighbourhood) {
  let buildings = 0, visits = 0;
  for (const other of neighbourhood.values()) {
    if (other.zone !== tile.zone) continue;
    for (const bin of other.activity) {
      const dx = other.originX + bin.e - tile.originX - tile.size / 2;
      const dy = other.originY + bin.n - tile.originY - tile.size / 2;
      if (dx * dx + dy * dy > 680 ** 2) continue;
      buildings += bin.buildings;
      visits += bin.visits;
    }
  }
  const urban = Math.min(1, buildings / 180 + visits / 35);
  return .025 + .975 * urban ** 2;
}

export class OutdoorLife {
  tiles = new Map();
  neighbourhood = new Map();
  demand = new Map();
  bands = [[], [], [], []];
  pool = [];
  ranks = new WeakMap();
  bathing = new WeakMap();
  histogram = new Uint32Array(256);
  pose = {};

  add(key, data, pavement) {
    this.remove(key);
    if (data?.activity) {
      const { activity, zone, originX, originY } = data;
      this.neighbourhood.set(key, { activity, zone, originX, originY });
    }
    if (data?.beach) {
      const ranks = new Float32Array(data.beach.length / OUTDOOR_STRIDE);
      for (let i = 0; i < ranks.length; i++) ranks[i] = rainCrowdRank(data.beach[i * OUTDOOR_STRIDE + 6]);
      this.ranks.set(data.beach, ranks);
      if (data.beach.some((v, i) => i % OUTDOOR_STRIDE === 5 && v === BEACH.SWIM)) {
        this.bathing.set(data.beach, bathingZones({ zone: data.zone, x: data.originX / data.size, y: data.originY / data.size }));
      }
    }
    if (data?.play || data?.activities || data?.gulls || data?.pigeons || data?.herds?.length || data?.beach?.length) this.tiles.set(key, data.activities && pavement ? { ...data, pavement } : data);
  }

  remove(key) {
    this.tiles.delete(key);
    this.neighbourhood.delete(key);
    this.demand.clear();
  }

  clear() {
    this.tiles.clear();
    this.neighbourhood.clear();
    this.demand.clear();
    this.pool.length = 0;
    for (const band of this.bands) band.length = 0;
  }

  submit(models, player, quality, visible, beachActive, ocean, time = 0, hour = 12, date, civicCost = 0) {
    const config = REACH[quality] ?? REACH.high;
    const observer = models.observer ?? player;
    for (const band of this.bands) band.length = 0;
    const play=[];
    let count = 0;
    for (const [key, tile] of this.tiles) {
      const { zone, originX, originY, size, herds, beach } = tile;
      if (zone !== player.zone) continue;
      const dx = Math.max(originX - observer.e, 0, observer.e - originX - size);
      const dy = Math.max(originY - observer.n, 0, observer.n - originY - size);
      const tileDistance = dx * dx + dy * dy;
      if (tile.activities && tileDistance <= SURF_REACH**2) submitActivities(tile,models,observer,visible,hour,time,ocean,date);
      if ((tile.gulls || tile.pigeons) && tileDistance < 325**2) submitBirds(tile,models,observer,visible,time);
      if (herds && tileDistance <= config.animal ** 2) {
        this.submitHerd(models, observer, visible, herds, originX, originY, config.animal, config.animalNear);
      }
      if (beachActive && (beach || tile.play) && tileDistance <= COAST_REACH ** 2) {
        if (!this.demand.has(key)) this.demand.set(key, tile.activity ? beachDemand(tile, this.neighbourhood) : 1);
        const turnout = Number(beachActive) * this.demand.get(key);
        if(tile.play && hour>=12 && hour<19 && tileDistance<82**2){
          for(const s of tile.play){
            if(s.afternoonRally&&(hour<14||hour>=17))continue;
            if(rainCrowdRank(s.id)>=turnout)continue;
            const p={e:originX+s.x,n:originY+s.y,h:s.heights[s.half]+1};
            const d2=(p.e-observer.e)**2+(p.n-observer.n)**2+((observer.h??p.h)-p.h)**2;
            if(d2<82**2 && visible(p,s.half+2))play.push({tile,s,d2});
          }
        }
        if(!beach)continue;
        const ranks = this.ranks.get(beach);
        const bathing = this.bathing.get(beach);
        for (let i = 0; i < beach.length; i += OUTDOOR_STRIDE) {
          const seed = beach[i + 6];
          if (ranks[i / OUTDOOR_STRIDE] >= turnout) continue;
          const pose = this.pose;
          pose.e = originX + beach[i];
          pose.n = originY + beach[i + 1];
          pose.h = beach[i + 2];
          const d2 = (pose.e - observer.e) ** 2 + (pose.n - observer.n) ** 2 + ((observer.h ?? pose.h) - pose.h) ** 2;
          const kind = beach[i + 5], swimmer = kind === BEACH.SWIM;
          if (swimmer && !inBathingZone(bathing ?? [], beach[i], beach[i + 1])) continue;
          if (d2 > COAST_REACH ** 2 ||
              !visible(pose, kind === BEACH.FLAG ? 3.9 : 2.5)) continue;
          const band = d2 <= config.beachNear ** 2 ? 0 : swimmer ? 3 : d2 <= config.mid ** 2 ? 1 : 2;
          if (band === 2 && (kind === BEACH.TOWEL || kind === BEACH.FLAG)) continue;
          const site = this.pool[count] ??= {};
          count++;
          site.e = pose.e; site.n = pose.n; site.h = pose.h;
          site.seed = seed; site.yaw = beach[i + 3]; site.scale = beach[i + 4];
          site.kind = kind;
          site.d2 = d2;
          this.bands[band].push(site);
        }
      }
    }
    // Preserve nearby figures first. Overflow moves down a level instead
    // of vanishing. A stable seed order distributes dots across all tiles.
    let remaining = 25100 - civicCost;
    if(play.length){
      play.sort((a,b)=>a.d2-b.d2||a.s.id-b.s.id);
      for(const {tile,s} of play.slice(0,4))remaining-=playGroup(s,tile,models,time,ocean);
    }
    for (const band of [0, 1, 3, 2]) {
      const sites = this.bands[band];
      const limit = Math.min(config.caps[band], Math.floor(remaining / [265,67,8,12][band]));
      if (sites.length > limit) {
        if (band === 2) thinCanopies(sites, limit, this.histogram);
        else sites.sort(byDistance);
      }
      let drawn = 0;
      for (const site of sites) {
        const swimmer = site.kind === BEACH.SWIM;
        if (drawn >= limit) {
          if (band === 0) this.bands[swimmer ? 3 : 1].push(site);
          else if (band === 1 && site.kind !== BEACH.FLAG && site.kind !== BEACH.TOWEL) this.bands[2].push(site);
          continue;
        }
        if (site.h < 3.2) {
          const water = ocean?.sampleSurface?.(site.e, site.n);
          if (swimmer) {
            if (!Number.isFinite(water)) continue;
            site.h = water;
          } else if (Number.isFinite(water) && water + .25 > site.h) continue;
        }
        if (band === 2 && models.putCanopies) sites[drawn] = site;
        else models.putOutdoor(false, band === 2 ? BEACH.DOT : site.kind, band !== 0,
          site, site.yaw, site.scale, site.seed, 0);
        drawn++;
      }
      if (band === 2 && drawn) models.putCanopies?.(sites, drawn);
      // Conservative triangle ceilings per detailed site, mid site and swimmer.
      remaining -= drawn * (band === 0 ? 265 : band === 1 ? 67 : band === 2 ? 8 : 12);
    }
    return Math.max(0, remaining);
  }

  submitHerd(models, observer, visible, rows, ox, oy, reach, near) {
    const near2 = near * near, reach2 = reach * reach, { pose } = this;
    for (let i = 0; i < rows.length; i += OUTDOOR_STRIDE) {
      pose.e = ox + rows[i];
      pose.n = oy + rows[i + 1];
      pose.h = rows[i + 2];
      const distance2 = (pose.e - observer.e) ** 2 + (pose.n - observer.n) ** 2 +
        ((observer.h ?? pose.h) - pose.h) ** 2;
      const kind = rows[i + 5];
      if (distance2 > reach2 || !visible(pose, 2.4)) continue;
      models.putOutdoor(true, kind, distance2 > 150**2 ? 'card' : distance2 > near2, pose, rows[i + 3], rows[i + 4], rows[i + 6], rows[i + 7]);
    }
  }
}

const bySeed = (a, b) => a.seed - b.seed || a.e - b.e || a.n - b.n;
const byDistance = (a, b) => a.d2 - b.d2 || bySeed(a, b);

// Only sort the boundary bucket of the 24-bit seed distribution.
function thinCanopies(sites, limit, histogram) {
  histogram.fill(0);
  for (const site of sites) histogram[site.seed >>> 16]++;
  let boundary = 0, count = 0;
  while (count + histogram[boundary] < limit) count += histogram[boundary++];
  const ties = [];
  let used = 0;
  for (const site of sites) {
    const bucket = site.seed >>> 16;
    if (bucket < boundary) sites[used++] = site;
    else if (bucket === boundary) ties.push(site);
  }
  ties.sort(bySeed);
  for (let i = 0; used < limit; i++) sites[used++] = ties[i];
  sites.length = limit;
}

// Short flapping bursts between glides. Position and bank are continuous
// and independent of streaming order. Far gulls share a six-triangle card.
export function gullPose(site,i,time){
  const phase=((site.seed>>>8)%120)/120+i/site.count;
  const r=10+(site.seed+i*11)%16;
  const period=18+i%3*6;
  const a=2*Math.PI*(phase+(time%period)/period);
  const beat=Math.sin(15*time+17*i);
  const model=Math.sin(time*1.35+i)<.58?'gull':beat>.47?'gullUp':beat<-.47?'gullDown':'gull';
  return {x:site.x+r*Math.cos(a),y:site.y+.76*r*Math.sin(a),h:site.h+i*.54+1.3*Math.sin(a*2),
    yaw:Math.atan2(Math.sin(a),.76*Math.cos(a)),tilt:.19+.09*Math.sin(a),model};
}

function submitBirds(tile,models,eye,visible,time){
  const {originX:e,originY:n,gulls,pigeons}=tile;
  if(gulls && (gulls.x+e-eye.e)**2+(gulls.y+n-eye.n)**2<325**2) {
    for(let i=0;i<gulls.count;i++){
      const p=gullPose(gulls,i,time);
      p.e=e+p.x; p.n=n+p.y;
      const d=(p.e-eye.e)**2+(p.n-eye.n)**2+(p.h-(eye.h??p.h))**2;
      if(d<300**2 && visible(p,1))models.put(d>150**2?'gull@card':p.model,p,p.yaw,0);
    }
  }
  if(pigeons)for(const b of pigeons){
    const x=e+b.x,y=n+b.y;
    const d2=(x-eye.e)**2+(y-eye.n)**2+(b.h-(eye.h??b.h))**2;
    if(d2>190**2)continue;
    const p={e:x,n:y,h:b.h+.012};
    if(visible(p,.4))models.put(d2>150**2?'pigeon@card':'pigeon',p,b.yaw+.24*Math.sin(time+b.seed),0);
  }
}
