import { hash32 } from '../../shared/hash.js';

const clamp01 = value => Math.max(0, Math.min(1, value));
const roll = (seed, salt) => hash32(seed, salt) / 2 ** 32;
const OPEN_RAIN = .20, STOP_RAIN = .10, DRY_DELAY = 3;

// Colours are packed into a float instance attribute. Repeated entries weight the palette.
const CANOPIES = [0x20232b, 0x20232b, 0x20232b, 0x28374e, 0x28374e, 0x3e4047,
  0x703949, 0x32605a, 0xa57b41, 0x3f506b];
const SHELLS = [0x384553, 0x565e68, 0x53655b, 0x62484c, 0x6a612e, 0x637980];

export function crowdRainDensity(rain) {
  return rain > .04 ? 1 - .60 * clamp01(rain) : 1;
}

export function rainCrowdSlot(seed, density) {
  return density >= 1 || rainCrowdRank(seed) < density;
}

export function rainCrowdRank(seed) {
  return roll(seed, 3198);
}

// A seed threshold preserves the turnout of a large crowd, but can remove
// an entire LOD when the camera sees only a few people. Give the close
// submissions a rounded quota and keep both bands represented if possible.
export function selectNearbyRainWalkers(near, mid, density) {
  const total = near.length + mid.length;
  if (!total) return [];
  const count = Math.max(1, Math.round(total * density));
  const both = count > 1 && near.length > 0 && mid.length > 0 ? 1 : 0;
  const nearCount = Math.min(near.length, count - both,
    Math.max(both, count - mid.length, Math.round(near.length * density)));
  const rank = (a, b) => a.rank - b.rank;
  near.sort(rank);
  mid.sort(rank);
  return [...near.slice(0, nearCount), ...mid.slice(0, count - nearCount)];
}

export function umbrellaColor(seed) {
  if (roll(seed, 1198) >= .80) return 0;
  const variant = hash32(seed, 2198);
  return CANOPIES[variant % CANOPIES.length] * (variant % 7 === 0 ? -1 : 1);
}

export function rainShellColor(seed) {
  return SHELLS[hash32(seed, 4198) % SHELLS.length];
}

export class CrowdWeather {
  rain = 0;
  density = 1;
  pace = 1;
  hunch = 0;
  opening = 0;
  windE = 0;
  windS = 0;
  dryTime = 0;
  deployed = false;

  update(dt, ctx) {
    const state = ctx.services?.weather?.getState?.();
    const amount = state?.rain;
    const rain = this.rain = Number.isFinite(amount) ? clamp01(amount) : 0;
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    this.density = crowdRainDensity(rain);
    this.pace = rain > .04 ? 1 + .26 * rain : 1;
    this.hunch = rain > .04 ? Math.min(.14, .16 * rain) : 0;
    // Surface wetness keeps benches closed elsewhere. It cannot deploy an umbrella.
    let activeTime = step;
    if (rain >= OPEN_RAIN) {
      this.deployed = true;
      this.dryTime = 0;
    } else if (rain > STOP_RAIN) {
      this.dryTime = 0;
    } else if (this.deployed) {
      this.dryTime += step;
      if (this.dryTime + 1e-8 >= DRY_DELAY) {
        this.deployed = false;
        activeTime = Math.max(0, this.dryTime - DRY_DELAY);
      }
    }
    this.opening = clamp01(this.opening + (this.deployed ? step * 2.5 : -activeTime * 1.5));
    const wind = state?.wind ?? ctx.uniforms?.uWindSpeed?.value;
    const tilt = this.opening > 0 && Number.isFinite(wind) ? Math.min(.30, Math.max(0, wind - 6) * .019) : 0;
    this.windE = Number.isFinite(state?.windDir?.[0]) ? state.windDir[0] * tilt : 0;
    this.windS = Number.isFinite(state?.windDir?.[1]) ? state.windDir[1] * tilt : 0;
    return this;
  }
}
