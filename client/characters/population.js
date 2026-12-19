import { ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { normalizeAppearance, seededAppearance } from './appearance.js';

const formatters = new Map();
const defaultClock = Object.freeze({ month: 6, day: 15, hour: 15, weekday: 1 });
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function populationClock(date, zone) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return defaultClock;
  const timeZone = zone >= ZONE.AZORES_W ? 'Atlantic/Azores'
    : zone === ZONE.MADEIRA ? 'Atlantic/Madeira' : 'Europe/Lisbon';
  if (!formatters.has(timeZone)) formatters.set(timeZone, new Intl.DateTimeFormat('en-GB', {
    timeZone, month: 'numeric', day: 'numeric', weekday: 'short',
    hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }));
  const parts = Object.fromEntries(formatters.get(timeZone).formatToParts(date).map(({ type, value }) => [type, value]));
  return { month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour) + Number(parts.minute) / 60,
    weekday: days.indexOf(parts.weekday) };
}

export function inAcademicTerm({ month, day, weekday }) {
  return weekday > 0 && weekday < 6 && (month >= 10 && month <= 11 || month === 9 && day >= 12 ||
    month === 12 && day <= 18 || month === 1 && day >= 6 || month >= 2 && month <= 5 || month === 6 && day <= 12);
}

export function shoppingActivity({ hour, weekday }) {
  const peak = (at, width) => Math.exp(-(((hour - at) / width) ** 2));
  const weekdayWeight = weekday === 0 ? .7 : 1;
  return Math.min(1, .035 + weekdayWeight * (.86 * peak(13, 4.4) + .79 * peak(17.5, 3.15)));
}

// Relative art-direction weights, independent of physical traits. A costume only
// competes with nearby everyday looks in its relevant setting.
export function appearanceWeights(context = {}) {
  const { zone, metro, landmark, campus, beach, harbour, interior, wetness = 0, wind = 0 } = context;
  const { month, hour, weekday } = context.clock ?? populationClock(context.date, zone);
  const summer = month >= 6 && month <= 9;
  const winter = month >= 11 || month <= 2;
  const workingDay = weekday >= 1 && weekday <= 5;
  const daylight = hour >= 8 && hour < 20;
  const commute = workingDay && (hour >= 7 && hour < 10 || hour >= 16 && hour < 19);
  const wet = wetness >= 0.35;
  const cool = wet || winter || (metro === 'porto' && !summer) || hour < 8 || hour > 20;
  const weights = {
    casual: cool ? 21 : 28,
    layers: cool ? 30 : 17,
    linen: cool ? 18 : 24,
    [cool ? 'street-cool' : 'city-casual']: cool ? 21 : 16,
  };
  if (metro) weights[cool ? 'commuter-cool' : 'commuter-warm'] = commute ? 44 : workingDay ? 28 : 10;
  if (daylight) weights[cool ? 'tourist-cool' : 'tourist-warm'] = landmark ? (summer ? 43 : 24) : summer ? 9 : 2;
  if (interior && daylight) Object.assign(weights, { 'village-black': 6, 'village-cap': 13 });
  if (campus && daylight && inAcademicTerm(context.clock ?? populationClock(context.date, zone))) weights.academic = 20;
  if (beach && daylight) weights.nazare = weekday === 0 ? 14 : 6;
  if (harbour && hour >= 6 && hour < 17) weights.fisher = hour < 12 ? 42 : 27;
  if (zone >= ZONE.MADEIRA) {
    const azores = zone >= ZONE.AZORES_W;
    weights['island-light'] = azores ? 22 : summer && !wet ? 6 : 19;
    weights['island-wet'] = wet || wind >= 9 ? 48 : azores ? 15 : 4;
  }
  return weights;
}

const fallbackOutfit = Object.freeze({
  casual: 0, linen: 1, layers: 2, 'city-casual': 4, 'tourist-warm': 5, 'tourist-cool': 5,
  'street-cool': 2,
  'summer-dress': 3, 'summer-skirt': 3,
  'commuter-warm': 1, 'commuter-cool': 2, 'island-light': 2, 'island-wet': 2,
  'village-black': 3, 'village-cap': 2, academic: 2, nazare: 3, fisher: 8,
  varina: 8, shoeshine: 1, musician: 2,
});
const roleTraits = Object.freeze({
  'village-black': { age: 27, frame: 3, hair: 1, hairColor: 7 },
  'village-cap': { age: 26, frame: 12, hair: 1, hairColor: 6 },
  academic: { age: 2 }, nazare: { age: 24, frame: 4, hair: 1, hairColor: 6 },
  varina: { frame: 5, hair: 1 }, shoeshine: { age: 26, frame: 11, hair: 1, hairColor: 6 },
});

export function appearanceForLook(seed, look) {
  return normalizeAppearance({
    ...seededAppearance(seed, Object.hasOwn(fallbackOutfit, look) ? fallbackOutfit[look] : undefined),
    ...roleTraits[look], wardrobe: look,
  });
}

export function crowdHair(appearance, seed = appearance.seed) {
  const cut = hash32(seed, 452) % 100, variant = hash32(seed, 453);
  const { age, frame } = appearance;
  let hair;
  if (frame <= 6) hair = cut < 80 ? 4 + variant % 4 : 1 + variant % 3;
  else if (frame >= 10) hair = age >= 6 && cut < 7 ? 0 : cut < 94 ? 1 + variant % 3 : 4 + variant % 4;
  else hair = 1 + variant % 7;
  const hairColor = age > 19 && variant % 16 < age - 19 ? (age >= 25 ? 7 : 6) : appearance.hairColor;
  return { ...appearance, hair, hairColor };
}

export function regionalAppearance(seed, context = {}) {
  const clock = context.clock ?? populationClock(context.date, context.zone);
  const cold = clock.month >= 11 || clock.month <= 2 || context.wetness >= .35;
  const weights = Object.entries(appearanceWeights({ ...context, clock }));
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  let choice = hash32(seed, 46) / 2 ** 32 * total;
  let selected = 'casual';
  for (const [look, weight] of weights) {
    choice -= weight;
    if (choice < 0) { selected = look; break; }
  }
  let appearance = appearanceForLook(seed, selected);
  const style = hash32(seed, 451) % 100;
  const warm = !cold && clock.month >= 5 && clock.month <= 9 && clock.hour >= 8 && clock.hour < 21;
  if (warm && appearance.frame <= 6 && ['casual', 'linen', 'city-casual', 'tourist-warm'].includes(selected) &&
      style < 32) appearance = appearanceForLook(seed, style < 15 ? 'summer-dress' : 'summer-skirt');
  return crowdHair({ ...appearance, cold, rural: context.interior && appearance.age >= 20 }, seed);
}
